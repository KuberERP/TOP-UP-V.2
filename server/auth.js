const jwt  = require('jsonwebtoken');
const { User } = require('./models');

const protect = async (req, res, next) => {
  try {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return res.status(401).json({ success:false, message:'Not authenticated.' });
    const decoded = jwt.verify(h.split(' ')[1], process.env.JWT_SECRET || 'super_secret_key_123');
    const user = await User.findByPk(decoded.id, {
      attributes: { exclude: ['password','emailOtp','emailOtpExp','smsOtp','smsOtpExp'] },
    });
    if (!user || !user.isActive) return res.status(401).json({ success:false, message:'User not found or suspended.' });
    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') return res.status(401).json({ success:false, message:'Session expired.', code:'TOKEN_EXPIRED' });
    res.status(401).json({ success:false, message:'Invalid token.' });
  }
};

const adminOnly = (req, res, next) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ success:false, message:'Admin access only.' });
  next();
};

const signToken        = (id) => jwt.sign({ id }, process.env.JWT_SECRET || 'super_secret_key_123',         { expiresIn: process.env.JWT_EXPIRES_IN         || '7d'  });
const signRefreshToken = (id) => jwt.sign({ id }, process.env.JWT_REFRESH_SECRET || 'super_refresh_secret_key_456', { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d' });

module.exports = { protect, adminOnly, signToken, signRefreshToken };
