const express    = require('express');
const crypto     = require('crypto');
const nodemailer = require('nodemailer');
const { User }   = require('../models');
const { protect } = require('../auth');
const router     = express.Router();

const resetTokens = new Map();
const mailer = nodemailer.createTransport({ service:'gmail', auth:{ user:process.env.EMAIL_USER, pass:process.env.EMAIL_PASS } });

router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success:false, message:'Email required.' });
    const user=await User.findOne({ where:{ email:email.toLowerCase().trim() } });
    if (!user) return res.json({ success:true, message:'If that email exists, a reset link was sent.' });
    const token=crypto.randomBytes(32).toString('hex');
    resetTokens.set(token, { userId:user.id, exp:Date.now()+15*60*1000 });
    const link=`${process.env.APP_URL || 'http://localhost:3000'}/reset-password?token=${token}`;
    if (!process.env.EMAIL_USER) { console.log('[RESET-SIM]', link); }
    else await mailer.sendMail({ from:process.env.EMAIL_FROM, to:user.email, subject:'NexusTop — Password Reset',
      html:`<div style="font-family:sans-serif;max-width:460px;margin:40px auto;padding:32px;background:#0d0f1a;border-radius:16px;text-align:center;"><h2 style="color:#f5c842;">NexusTop Password Reset</h2><p style="color:#8b90b8;">Click below to reset your password. Expires in 15 minutes.</p><a href="${link}" style="display:inline-block;padding:12px 28px;background:#f5c842;color:#1a1000;border-radius:8px;font-weight:700;text-decoration:none;margin-top:16px;">Reset Password</a></div>` });
    res.json({ success:true, message:'Password reset link sent to your email.' });
  } catch (err) { res.status(500).json({ success:false, message:'Failed to send reset email.' }); }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token||!newPassword) return res.status(400).json({ success:false, message:'Token and password required.' });
    if (newPassword.length<8) return res.status(400).json({ success:false, message:'Min 8 characters.' });
    const rec=resetTokens.get(token);
    if (!rec||Date.now()>rec.exp) { resetTokens.delete(token); return res.status(400).json({ success:false, message:'Reset link expired.' }); }
    const user=await User.findByPk(rec.userId);
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    await user.update({ password:newPassword }); resetTokens.delete(token);
    res.json({ success:true, message:'Password reset successfully.' });
  } catch (err) { res.status(500).json({ success:false, message:'Reset failed.' }); }
});

router.post('/change-password', protect, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user=await User.findByPk(req.user.id);
    if (!(await user.comparePassword(currentPassword))) return res.status(401).json({ success:false, message:'Current password incorrect.' });
    if (newPassword.length<8) return res.status(400).json({ success:false, message:'Min 8 characters.' });
    await user.update({ password:newPassword });
    res.json({ success:true, message:'Password changed.' });
  } catch (err) { res.status(500).json({ success:false, message:'Change failed.' }); }
});

module.exports = router;
