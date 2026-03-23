const express = require('express');
const { body, validationResult } = require('express-validator');
const { User, RefreshToken } = require('../models');
const { signToken, signRefreshToken } = require('../auth');
const { generateOtp, sendEmailOtp, sendSmsOtp } = require('../otp');
const router = express.Router();

const ok = (req, res, next) => { const e = validationResult(req); if (!e.isEmpty()) return res.status(400).json({ success:false, errors:e.array() }); next(); };

router.post('/register', [
  body('firstName').trim().notEmpty().withMessage('First name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Invalid email address'),
  body('password')
    .isLength({min:8}).withMessage('Password must be at least 8 characters long')
    .matches(/^(?=.*[A-Z])(?=.*[0-9])/).withMessage('Password must contain at least 1 uppercase letter and 1 number'),
  body('phone').optional({ checkFalsy: true }).matches(/^(\+91)?[6-9]\d{9}$/).withMessage('Invalid Indian phone number format'),
], ok, async (req, res) => {
  try {
    const { firstName, lastName, email, password, phone } = req.body;
    if (await User.findOne({ where:{ email } })) return res.status(409).json({ success:false, message:'Email already registered.' });
    const otp  = generateOtp();
    const user = await User.create({ firstName, lastName, email, password, phone, emailOtp:otp, emailOtpExp:new Date(Date.now()+10*60*1000) });
    await sendEmailOtp(email, otp, 'verification');
    if (phone) sendSmsOtp(phone, otp, 'verification').catch(()=>{});
    res.status(201).json({ success:true, message:'Check your email for OTP.', userId:user.id });
  } catch (err) {
    console.error('[REGISTRATION_ERROR]', err);
    res.status(500).json({ success:false, message: `Registration failed: ${err.message}` });
  }
});

router.post('/verify-email', async (req, res) => {
  try {
    const { userId, otp } = req.body;
    const user = await User.findByPk(userId);
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    if (user.isVerified) return res.status(400).json({ success:false, message:'Already verified.' });
    if (!user.emailOtp || new Date() > new Date(user.emailOtpExp)) return res.status(400).json({ success:false, message:'OTP expired.' });
    if (user.emailOtp !== otp.toString()) return res.status(400).json({ success:false, message:'Incorrect OTP.' });
    await user.update({ isVerified:true, emailOtp:null, emailOtpExp:null });
    const token=signToken(user.id), refresh=signRefreshToken(user.id);
    await RefreshToken.create({ userId:user.id, token:refresh, expiresAt:new Date(Date.now()+30*24*60*60*1000) });
    res.json({ success:true, token, refreshToken:refresh, user:user.toSafeJSON() });
  } catch (err) { res.status(500).json({ success:false, message:'Verification failed.' }); }
});

router.post('/login', [body('email').isEmail().normalizeEmail(), body('password').notEmpty()], ok, async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ where:{ email } });
    if (!user || !(await user.comparePassword(password))) return res.status(401).json({ success:false, message:'Invalid email or password.' });
    if (!user.isVerified) {
      const otp=generateOtp(); await user.update({ emailOtp:otp, emailOtpExp:new Date(Date.now()+10*60*1000) });
      await sendEmailOtp(email, otp, 'verification');
      return res.status(403).json({ success:false, message:'Email not verified. OTP resent.', requiresVerification:true, userId:user.id });
    }
    if (!user.isActive) return res.status(403).json({ success:false, message:'Account suspended.' });
    if (user.twoFAEnabled) {
      const otp=generateOtp(); await user.update({ emailOtp:otp, emailOtpExp:new Date(Date.now()+10*60*1000) });
      await sendEmailOtp(email, otp, 'login');
      if (user.phone) sendSmsOtp(user.phone, otp, 'login').catch(()=>{});
      return res.json({ success:true, requires2FA:true, userId:user.id, message:'OTP sent to your email.' });
    }
    await user.update({ lastLogin:new Date() });
    const token=signToken(user.id), refresh=signRefreshToken(user.id);
    await RefreshToken.create({ userId:user.id, token:refresh, expiresAt:new Date(Date.now()+30*24*60*60*1000) });
    res.json({ success:true, token, refreshToken:refresh, user:user.toSafeJSON() });
  } catch (err) { res.status(500).json({ success:false, message:'Login failed.' }); }
});

router.post('/verify-2fa', async (req, res) => {
  try {
    const { userId, otp } = req.body;
    const user = await User.findByPk(userId);
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    if (!user.emailOtp || new Date() > new Date(user.emailOtpExp)) return res.status(400).json({ success:false, message:'OTP expired.' });
    if (user.emailOtp !== otp.toString()) return res.status(400).json({ success:false, message:'Incorrect OTP.' });
    await user.update({ emailOtp:null, emailOtpExp:null, lastLogin:new Date() });
    const token=signToken(user.id), refresh=signRefreshToken(user.id);
    await RefreshToken.create({ userId:user.id, token:refresh, expiresAt:new Date(Date.now()+30*24*60*60*1000) });
    res.json({ success:true, token, refreshToken:refresh, user:user.toSafeJSON() });
  } catch (err) { res.status(500).json({ success:false, message:'2FA failed.' }); }
});

router.post('/refresh-token', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(401).json({ success:false, message:'No refresh token.' });
    const jwt=require('jsonwebtoken'), dec=jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET || 'super_refresh_secret_key_456');
    const saved=await RefreshToken.findOne({ where:{ token:refreshToken, userId:dec.id } });
    if (!saved || new Date() > saved.expiresAt) return res.status(401).json({ success:false, message:'Refresh token expired.' });
    res.json({ success:true, token:signToken(dec.id) });
  } catch (err) { res.status(401).json({ success:false, message:'Invalid refresh token.' }); }
});

router.post('/logout', require('../auth').protect, async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) await RefreshToken.destroy({ where:{ token:refreshToken, userId:req.user.id } });
    res.json({ success:true, message:'Logged out.' });
  } catch (err) { res.status(500).json({ success:false, message:'Logout failed.' }); }
});

router.post('/resend-otp', async (req, res) => {
  try {
    const user=await User.findByPk(req.body.userId);
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    const otp=generateOtp(); await user.update({ emailOtp:otp, emailOtpExp:new Date(Date.now()+10*60*1000) });
    await sendEmailOtp(user.email, otp, 'verification');
    res.json({ success:true, message:'OTP resent to '+user.email });
  } catch (err) { res.status(500).json({ success:false, message:'Resend failed.' }); }
});

module.exports = router;
