const express = require('express');
const { protect } = require('../auth');
const router  = express.Router();

router.get('/profile',   protect, (req, res) => res.json({ success:true, user:req.user.toSafeJSON() }));
router.patch('/profile', protect, async (req, res) => {
  try {
    const allowed=['firstName','lastName','phone','emailNotif','smsNotif','twoFAEnabled','otpOnPurchase'];
    const update={}; allowed.forEach(f => { if (req.body[f]!==undefined) update[f]=req.body[f]; });
    await req.user.update(update);
    res.json({ success:true, user:req.user.toSafeJSON() });
  } catch (err) { res.status(500).json({ success:false, message:'Update failed.' }); }
});

module.exports = router;
