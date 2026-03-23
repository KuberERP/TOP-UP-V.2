const express = require('express');
const { protect } = require('../auth');
const { Coupon } = require('../models');
const router  = express.Router();

router.post('/validate', protect, async (req, res) => {
  try {
    const { code, game, orderAmountINR } = req.body;
    if (!code) return res.status(400).json({ success:false, message:'Coupon code required.' });
    const coupon=await Coupon.findOne({ where:{ code:code.toUpperCase() } });
    if (!coupon) return res.status(404).json({ success:false, message:'Coupon not found.' });
    const check=coupon.validate(req.user.id, orderAmountINR||0, game);
    if (!check.valid) return res.status(400).json({ success:false, message:check.reason });
    const discountAmount=coupon.calcDiscount(orderAmountINR||0);
    res.json({ success:true, coupon:{ code:coupon.code, type:coupon.type, value:parseFloat(coupon.value), game:coupon.game }, discountAmount:parseFloat(discountAmount.toFixed(2)), discountRate:coupon.type==='percent'?parseFloat(coupon.value)/100:null });
  } catch (err) { res.status(500).json({ success:false, message:err.message }); }
});

module.exports = router;
