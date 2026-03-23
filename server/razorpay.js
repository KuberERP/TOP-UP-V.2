const Razorpay = require('razorpay');
const crypto   = require('crypto');

const razorpay = new Razorpay({
  key_id:     process.env.RAZORPAY_KEY_ID     || 'rzp_test_placeholder',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'placeholder',
});

const createOrder = ({ amount, currency='INR', receipt, notes={} }) =>
  razorpay.orders.create({ amount: Math.round(amount*100), currency, receipt, notes, payment_capture:1 });

const verifyPaymentSignature = ({ orderId, paymentId, signature }) => {
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET||'')
    .update(`${orderId}|${paymentId}`).digest('hex');
  return expected === signature;
};

const verifyWebhookSignature = (rawBody, signature) => {
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET||'')
    .update(rawBody).digest('hex');
  return expected === signature;
};

const initiateRefund = (paymentId, amount) =>
  razorpay.payments.refund(paymentId, { amount: Math.round(amount*100), notes:{ reason:'Delivery failure — auto refund' } });

module.exports = { createOrder, verifyPaymentSignature, verifyWebhookSignature, initiateRefund };
