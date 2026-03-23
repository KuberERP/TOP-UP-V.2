const express    = require('express');
const { verifyWebhookSignature } = require('../razorpay');
const { deliverDiamonds, MLBB_PACKAGES, GENSHIN_PACKAGES, verifyGenshinCallback } = require('../gameApi');
const { User, Transaction } = require('../models');
const { sendReceipt } = require('../otp');
const router     = express.Router();

router.post('/razorpay', async (req, res) => {
  try {
    const sig=req.headers['x-razorpay-signature'];
    if (!verifyWebhookSignature(req.body, sig)) return res.status(400).json({ success:false });
    const event=JSON.parse(req.body.toString());
    if (event.event==='payment.captured') {
      const pay=event.payload.payment.entity;
      const txn=await Transaction.findOne({ where:{ razorpayOrderId:pay.order_id } });
      if (!txn||txn.status==='success') return res.json({ success:true });
      await txn.update({ razorpayPaymentId:pay.id, status:'processing' });
      try {
        const pkg=(txn.game==='mlbb'?MLBB_PACKAGES:GENSHIN_PACKAGES).find(p=>p.id===txn.packageId);
        const delivery=await deliverDiamonds(txn.game,{ userId:txn.playerId,uid:txn.playerId,zoneId:txn.zoneId,productCode:pkg?.productCode||txn.packageId,txnId:txn.txnId });
        await txn.update({ status:'success', deliveryStatus:'delivered', gameApiResponse:delivery });
        const user=await User.findByPk(txn.userId);
        if (user) { user.totalSpent=parseFloat(user.totalSpent)+parseFloat(txn.finalAmount); user.loyaltyPoints=(user.loyaltyPoints||0)+Math.floor(parseFloat(txn.finalAmount)/10); user.updateTier(); await user.save(); if (user.emailNotif) sendReceipt(user.email,txn).catch(()=>{}); }
      } catch (e) { await txn.update({ status:'failed', deliveryStatus:'failed' }); }
    }
    if (event.event==='payment.failed') {
      const pay=event.payload.payment.entity;
      const txn=await Transaction.findOne({ where:{ razorpayOrderId:pay.order_id } });
      if (txn) await txn.update({ status:'failed' });
    }
    res.json({ success:true });
  } catch (err) { res.status(500).json({ success:false }); }
});

router.post('/mlbb', async (req, res) => {
  try {
    const { order_id, status } = req.body;
    if (!order_id) return res.json({ code:1, message:'Missing order_id' });
    const txn=await Transaction.findOne({ where:{ txnId:order_id } });
    if (txn) { if (status==='success') await txn.update({ deliveryStatus:'delivered',status:'success' }); if (status==='failed') await txn.update({ deliveryStatus:'failed',status:'failed' }); }
    res.json({ code:0, message:'ok' });
  } catch (err) { res.json({ code:1, message:err.message }); }
});

router.post('/genshin', async (req, res) => {
  try {
    const { order_id, deliver_status, sign, ...rest } = req.body;
    if (!order_id) return res.json({ retcode:1, message:'Missing order_id' });
    if (sign&&!verifyGenshinCallback({ order_id, deliver_status, ...rest }, sign)) return res.status(400).json({ retcode:1, message:'Invalid signature' });
    const txn=await Transaction.findOne({ where:{ txnId:order_id } });
    if (txn) { if (deliver_status==='2') await txn.update({ deliveryStatus:'delivered',status:'success' }); if (deliver_status==='3') await txn.update({ deliveryStatus:'failed',status:'failed' }); }
    res.json({ retcode:0, message:'ok' });
  } catch (err) { res.json({ retcode:1, message:err.message }); }
});

module.exports = router;
