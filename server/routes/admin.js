const express = require('express');
const { Op }  = require('sequelize');
const { protect, adminOnly } = require('../auth');
const { User, Transaction, Coupon } = require('../models');
const { initiateRefund } = require('../razorpay');
const { deliverDiamonds, MLBB_PACKAGES, GENSHIN_PACKAGES } = require('../gameApi');
const router  = express.Router();

router.use(protect, adminOnly);

router.get('/stats', async (req, res) => {
  try {
    const now=new Date(), today=new Date(now.getFullYear(),now.getMonth(),now.getDate()), thisMonth=new Date(now.getFullYear(),now.getMonth(),1);
    const [totalUsers,newToday,newMonth,verified]=await Promise.all([User.count(),User.count({where:{createdAt:{[Op.gte]:today}}}),User.count({where:{createdAt:{[Op.gte]:thisMonth}}}),User.count({where:{isVerified:true}})]);
    const [totalTxn,successTxn,failedTxn,pendingTxn]=await Promise.all([Transaction.count(),Transaction.count({where:{status:'success'}}),Transaction.count({where:{status:'failed'}}),Transaction.count({where:{status:'pending'}})]);
    const rows=await Transaction.findAll({ where:{status:'success'}, attributes:['finalAmount','game','createdAt'], raw:true });
    let totalRev=0,todayRev=0,monthRev=0,mlbbRev=0,giRev=0;
    rows.forEach(t => { const a=parseFloat(t.finalAmount); totalRev+=a; if(t.game==='mlbb')mlbbRev+=a; if(t.game==='genshin')giRev+=a; if(new Date(t.createdAt)>=today)todayRev+=a; if(new Date(t.createdAt)>=thisMonth)monthRev+=a; });
    res.json({ success:true, stats:{ users:{total:totalUsers,newToday,newMonth,verified}, revenue:{total:totalRev.toFixed(2),today:todayRev.toFixed(2),thisMonth:monthRev.toFixed(2),mlbb:mlbbRev.toFixed(2),genshin:giRev.toFixed(2)}, transactions:{total:totalTxn,success:successTxn,failed:failedTxn,pending:pendingTxn,successRate:totalTxn?((successTxn/totalTxn)*100).toFixed(1)+'%':'0%'} }});
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

router.get('/users', async (req, res) => {
  try {
    const { page=1, limit=20, search='', verified, tier } = req.query;
    const where={};
    if (search) where[Op.or]=[{email:{[Op.like]:`%${search}%`}},{firstName:{[Op.like]:`%${search}%`}}];
    if (verified!==undefined&&verified!=='') where.isVerified=verified==='true';
    if (tier) where.tier=tier;
    const { count, rows }=await User.findAndCountAll({ where, offset:(page-1)*parseInt(limit), limit:parseInt(limit), order:[['createdAt','DESC']], attributes:{exclude:['password','emailOtp','emailOtpExp','smsOtp','smsOtpExp']} });
    res.json({ success:true, users:rows, total:count, pages:Math.ceil(count/limit), page:parseInt(page) });
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

router.patch('/users/:id', async (req, res) => {
  try {
    const user=await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    const allowed=['isActive','role','tier','loyaltyPoints'], update={};
    allowed.forEach(f=>{ if(req.body[f]!==undefined) update[f]=req.body[f]; });
    await user.update(update); res.json({ success:true, user:user.toSafeJSON() });
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

router.get('/transactions', async (req, res) => {
  try {
    const { page=1, limit=20, game, status, search } = req.query;
    const where={};
    if (game) where.game=game; if (status) where.status=status;
    if (search) where[Op.or]=[{txnId:{[Op.like]:`%${search}%`}},{playerId:{[Op.like]:`%${search}%`}}];
    const { count, rows }=await Transaction.findAndCountAll({ where, offset:(page-1)*parseInt(limit), limit:parseInt(limit), order:[['createdAt','DESC']], include:[{model:User,as:'user',attributes:['firstName','lastName','email']}] });
    res.json({ success:true, transactions:rows, total:count, pages:Math.ceil(count/limit) });
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

router.post('/transactions/:txnId/refund', async (req, res) => {
  try {
    const txn=await Transaction.findOne({ where:{ txnId:req.params.txnId } });
    if (!txn) return res.status(404).json({ success:false, message:'Not found.' });
    if (txn.status==='refunded') return res.status(400).json({ success:false, message:'Already refunded.' });
    if (!txn.razorpayPaymentId) return res.status(400).json({ success:false, message:'No payment ID.' });
    await initiateRefund(txn.razorpayPaymentId, parseFloat(txn.finalAmount));
    await txn.update({ status:'refunded', refundedAt:new Date() });
    const user=await User.findByPk(txn.userId);
    if (user) { user.totalSpent=Math.max(0,parseFloat(user.totalSpent)-parseFloat(txn.finalAmount)); user.updateTier(); await user.save(); }
    res.json({ success:true, message:'Refund initiated.', txn });
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

router.post('/transactions/:txnId/redeliver', async (req, res) => {
  try {
    const txn=await Transaction.findOne({ where:{ txnId:req.params.txnId } });
    if (!txn) return res.status(404).json({ success:false, message:'Not found.' });
    await txn.update({ status:'processing', deliveryStatus:'pending', retryCount:txn.retryCount+1 });
    const pkg=(txn.game==='mlbb'?MLBB_PACKAGES:GENSHIN_PACKAGES).find(p=>p.id===txn.packageId);
    const delivery=await deliverDiamonds(txn.game,{ userId:txn.playerId,uid:txn.playerId,zoneId:txn.zoneId,productCode:pkg?.productCode||txn.packageId,txnId:txn.txnId });
    await txn.update({ status:'success', deliveryStatus:'delivered', gameApiResponse:delivery });
    res.json({ success:true, message:'Re-delivery successful.', txn });
  } catch (err) { await Transaction.update({ status:'failed' },{ where:{ txnId:req.params.txnId } }); res.status(500).json({ success:false, message:err.message }); }
});

router.get('/coupons', async (req, res) => { res.json({ success:true, coupons:await Coupon.findAll({ order:[['createdAt','DESC']] }) }); });
router.post('/coupons', async (req, res) => {
  try { res.status(201).json({ success:true, coupon:await Coupon.create({ ...req.body, createdBy:req.user.id }) }); }
  catch (err) { res.status(400).json({ success:false, message:err.message }); }
});
router.delete('/coupons/:id', async (req, res) => { await Coupon.destroy({ where:{ id:req.params.id } }); res.json({ success:true }); });

module.exports = router;
