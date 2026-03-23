const crypto     = require('crypto');
const nodemailer = require('nodemailer');

const generateOtp = () => crypto.randomInt(100000, 999999).toString();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

const otpHtml = (otp, heading, sub) => `
<div style="max-width:460px;margin:40px auto;background:#0d0f1a;border:1px solid rgba(255,255,255,0.08);border-radius:16px;font-family:sans-serif;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#1a0a00,#131629);padding:28px;text-align:center;">
    <h1 style="color:#f5c842;font-size:1.3rem;letter-spacing:3px;margin:0;">NEXUSTOP</h1>
  </div>
  <div style="padding:28px;text-align:center;">
    <h2 style="color:#f0f2ff;font-size:1rem;margin:0 0 10px;">${heading}</h2>
    <p style="color:#8b90b8;font-size:0.85rem;margin:0 0 24px;">${sub}</p>
    <div style="background:#131629;border:2px solid rgba(245,200,66,0.3);border-radius:12px;padding:20px;display:inline-block;">
      <div style="font-size:2.2rem;font-weight:700;letter-spacing:10px;color:#f5c842;font-family:monospace;">${otp}</div>
    </div>
    <p style="color:#555a80;font-size:0.75rem;margin-top:20px;">Expires in 10 minutes. Never share this OTP.</p>
  </div>
</div>`;

const receiptHtml = (txn) => `
<div style="max-width:460px;margin:40px auto;background:#0d0f1a;border:1px solid rgba(255,255,255,0.08);border-radius:16px;font-family:sans-serif;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#052010,#0d1a13);padding:28px;text-align:center;">
    <h1 style="color:#2ecc71;font-size:1.1rem;margin:0;">Payment Successful!</h1>
  </div>
  <div style="padding:28px;">
    <table style="width:100%;border-collapse:collapse;font-size:0.85rem;">
      <tr><td style="color:#8b90b8;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.04);">Transaction ID</td><td style="color:#f0f2ff;text-align:right;font-family:monospace;">${txn.txnId}</td></tr>
      <tr><td style="color:#8b90b8;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.04);">Game</td><td style="color:#f0f2ff;text-align:right;">${txn.game === 'mlbb' ? 'Mobile Legends' : 'Genshin Impact'}</td></tr>
      <tr><td style="color:#8b90b8;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.04);">Package</td><td style="color:#f0f2ff;text-align:right;">${txn.packageName}</td></tr>
      <tr><td style="color:#8b90b8;padding:7px 0;">Amount Paid</td><td style="color:#f5c842;text-align:right;font-weight:700;">₹${parseFloat(txn.finalAmount).toFixed(2)}</td></tr>
    </table>
  </div>
</div>`;

const sendEmailOtp = async (email, otp, type = 'login') => {
  const cfg = {
    verification: { subject:'NexusTop — Verify Email',  heading:'Email Verification', sub:'Enter this OTP to verify your account.' },
    login:        { subject:'NexusTop — Login OTP',     heading:'Login OTP',           sub:'Enter this OTP to complete your login.' },
    payment:      { subject:'NexusTop — Payment OTP',   heading:'Authorise Payment',   sub:'Enter this OTP to confirm your payment. Never share it.' },
  };
  const c = cfg[type] || cfg.login;
  if (!process.env.EMAIL_USER) { console.log(`[OTP-SIM] ${email} → ${otp}`); return; }
  await transporter.sendMail({ from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to: email, subject: c.subject, html: otpHtml(otp, c.heading, c.sub) });
};

const sendSmsOtp = async (phone, otp, type = 'login') => {
  if (!process.env.TWILIO_ACCOUNT_SID || process.env.TWILIO_ACCOUNT_SID.startsWith('ACxxx')) {
    console.log(`[SMS-SIM] ${phone} → ${otp}`); return;
  }
  const twilio = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const msgs = { verification:`NexusTop OTP: ${otp}. Valid 10 min.`, login:`NexusTop Login OTP: ${otp}. Valid 10 min.`, payment:`NexusTop Payment OTP: ${otp}. Never share. Valid 10 min.` };
  await twilio.messages.create({ body: msgs[type]||msgs.login, from: process.env.TWILIO_PHONE, to: phone.startsWith('+')?phone:'+91'+phone });
};

const sendReceipt = async (email, txn) => {
  if (!process.env.EMAIL_USER) return;
  await transporter.sendMail({ from: process.env.EMAIL_FROM, to: email, subject:`NexusTop — Receipt #${txn.txnId}`, html: receiptHtml(txn) }).catch(e => console.error('[RECEIPT]', e.message));
};

module.exports = { generateOtp, sendEmailOtp, sendSmsOtp, sendReceipt };
