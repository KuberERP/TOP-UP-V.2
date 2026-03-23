const express   = require('express');
const { v4: uuid } = require('uuid');
const { protect } = require('../auth');
const { createOrder, verifyPaymentSignature, initiateRefund } = require('../razorpay');
const { deliverDiamonds, MLBB_PACKAGES, GENSHIN_PACKAGES } = require('../gameApi');
const { generateOtp, sendEmailOtp, sendSmsOtp, sendReceipt } = require('../otp');
const { User, Transaction, Coupon } = require('../models');
const router = express.Router();

const pkgs = (game) => game==='mlbb' ? MLBB_PACKAGES : GENSHIN_PACKAGES;

router.get('/key', (req, res) => res.json({ success:true, keyId:process.env.RAZORPAY_KEY_ID }));

router.post('/create-order', protect, async (req, res) => {
  try {
    const { game, packageId, playerId, zoneId, playerName, paymentMethod, coupon } = req.body;
    const pkg = pkgs(game).find(p => p.id===packageId);
    if (!pkg) return res.status(400).json({ success:false, message:'Invalid package.' });

    let discountAmount=0;
    if (coupon) {
      const c=await Coupon.findOne({ where:{ code:coupon.toUpperCase(), isActive:true } });
      if (c) { const chk=c.validate(req.user.id,pkg.priceINR,game); if (chk.valid) discountAmount=c.calcDiscount(pkg.priceINR); }
    }

    const gst=parseFloat((pkg.priceINR*0.18).toFixed(2));
    const final=parseFloat((pkg.priceINR+gst-discountAmount).toFixed(2));
    const txnId='NXT'+Date.now().toString(36).toUpperCase()+uuid().slice(0,4).toUpperCase();

    const order=await createOrder({ amount:final, receipt:txnId, notes:{ game, packageId, playerId, userId:req.user.id } });

    await Transaction.create({
      txnId, userId:req.user.id, game, packageId,
      packageName:pkg.label||`${pkg.gems}${pkg.bonus?' +'+pkg.bonus+' bonus':''} ${game==='mlbb'?'Diamonds':'Genesis Crystals'}`,
      gems:pkg.gems, bonus:pkg.bonus||0, playerId, zoneId, playerName,
      amountINR:pkg.priceINR, gstAmount:gst, discountAmount, finalAmount:final,
      couponCode:coupon?.toUpperCase()||null, paymentMethod, razorpayOrderId:order.id,
    });

    if (req.user.otpOnPurchase) {
      const otp=generateOtp(); await req.user.update({ smsOtp:otp, smsOtpExp:new Date(Date.now()+10*60*1000) });
      await sendEmailOtp(req.user.email, otp, 'payment');
      if (req.user.phone) sendSmsOtp(req.user.phone, otp, 'payment').catch(()=>{});
    }
    res.json({ success:true, orderId:order.id, amount:order.amount, currency:'INR', txnId, requiresOtp:req.user.otpOnPurchase, keyId:process.env.RAZORPAY_KEY_ID });
  } catch (err) { console.error('[CREATE-ORDER]',err); res.status(500).json({ success:false, message:err.message||'Failed to create order.' }); }
});

router.post('/verify-otp', protect, async (req, res) => {
  try {
    const user=await User.findByPk(req.user.id);
    if (!user.smsOtp || new Date() > new Date(user.smsOtpExp)) return res.status(400).json({ success:false, message:'OTP expired.' });
    if (user.smsOtp!==req.body.otp.toString()) return res.status(400).json({ success:false, message:'Incorrect OTP.' });
    await user.update({ smsOtp:null, smsOtpExp:null });
    res.json({ success:true, message:'OTP verified.' });
  } catch (err) { res.status(500).json({ success:false, message:'OTP verification failed.' }); }
});

router.post('/confirm', protect, async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, txnId } = req.body;
    if (!verifyPaymentSignature({ orderId:razorpayOrderId, paymentId:razorpayPaymentId, signature:razorpaySignature }))
      return res.status(400).json({ success:false, message:'Invalid payment signature.' });

    const txn=await Transaction.findOne({ where:{ txnId, userId:req.user.id } });
    if (!txn) return res.status(404).json({ success:false, message:'Transaction not found.' });
    if (txn.status==='success') return res.json({ success:true, txn });
    await txn.update({ razorpayPaymentId, status:'processing' });

    try {
      const pkg=pkgs(txn.game).find(p=>p.id===txn.packageId);
      const delivery=await deliverDiamonds(txn.game,{ userId:txn.playerId, uid:txn.playerId, zoneId:txn.zoneId, productCode:pkg?.productCode||txn.packageId, txnId:txn.txnId });
      await txn.update({ status:'success', deliveryStatus:'delivered', gameApiOrderId:delivery.gameOrderId, gameApiResponse:delivery });
      const user=await User.findByPk(req.user.id);
      user.totalSpent=parseFloat(user.totalSpent)+parseFloat(txn.finalAmount);
      user.loyaltyPoints=(user.loyaltyPoints||0)+Math.floor(parseFloat(txn.finalAmount)/10);
      user.updateTier(); await user.save();
      if (txn.couponCode) { const c=await Coupon.findOne({ where:{ code:txn.couponCode } }); if (c) await c.update({ usedCount:c.usedCount+1, usedBy:[...(c.usedBy||[]),req.user.id.toString()] }); }
      if (user.emailNotif) sendReceipt(user.email, txn).catch(()=>{});
      res.json({ success:true, message:'Payment successful! Diamonds credited.', txn });
    } catch (delivErr) {
      await txn.update({ status:'failed', deliveryStatus:'failed' });
      try { await initiateRefund(razorpayPaymentId, parseFloat(txn.finalAmount)); await txn.update({ status:'refunded', refundedAt:new Date() }); } catch {}
      res.status(500).json({ success:false, message:'Delivery failed. Refund initiated (5-7 days).', txnId });
    }
  } catch (err) { res.status(500).json({ success:false, message:'Confirmation failed.' }); }
});

router.get('/transactions', protect, async (req, res) => {
  try {
    const txns=await Transaction.findAll({ where:{ userId:req.user.id }, order:[['createdAt','DESC']], limit:50 });
    res.json({ success:true, transactions:txns });
  } catch (err) { res.status(500).json({ success:false, message:'Failed to fetch transactions.' }); }
});

module.exports = router;
