const { DataTypes, Model } = require('sequelize');
const bcrypt = require('bcryptjs');
const { sequelize } = require('./db');

// ─── USER ────────────────────────────────────────────────────
class User extends Model {
  async comparePassword(c) { return bcrypt.compare(c, this.password); }
  updateTier() {
    const s = parseFloat(this.totalSpent) || 0;
    if      (s >= 10000) this.tier = 'diamond';
    else if (s >= 5000)  this.tier = 'gold';
    else if (s >= 1000)  this.tier = 'silver';
    else                 this.tier = 'bronze';
  }
  toSafeJSON() {
    const o = this.toJSON();
    delete o.password; delete o.emailOtp; delete o.emailOtpExp; delete o.smsOtp; delete o.smsOtpExp;
    return o;
  }
}
User.init({
  id:            { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  firstName:     { type: DataTypes.STRING(50),  allowNull: false },
  lastName:      { type: DataTypes.STRING(50),  allowNull: true  },
  email:         { type: DataTypes.STRING(150), allowNull: false, unique: true, validate: { isEmail: true } },
  phone:         { type: DataTypes.STRING(20),  allowNull: true  },
  password:      { type: DataTypes.STRING,      allowNull: false },
  isVerified:    { type: DataTypes.BOOLEAN, defaultValue: false },
  isActive:      { type: DataTypes.BOOLEAN, defaultValue: true  },
  role:          { type: DataTypes.ENUM('user','admin'), defaultValue: 'user' },
  twoFAEnabled:  { type: DataTypes.BOOLEAN, defaultValue: true  },
  otpOnPurchase: { type: DataTypes.BOOLEAN, defaultValue: true  },
  emailNotif:    { type: DataTypes.BOOLEAN, defaultValue: true  },
  smsNotif:      { type: DataTypes.BOOLEAN, defaultValue: true  },
  tier:          { type: DataTypes.ENUM('bronze','silver','gold','diamond'), defaultValue: 'bronze' },
  loyaltyPoints: { type: DataTypes.INTEGER,       defaultValue: 0 },
  totalSpent:    { type: DataTypes.DECIMAL(12,2), defaultValue: 0 },
  emailOtp:      { type: DataTypes.STRING(6), allowNull: true },
  emailOtpExp:   { type: DataTypes.DATE,      allowNull: true },
  smsOtp:        { type: DataTypes.STRING(6), allowNull: true },
  smsOtpExp:     { type: DataTypes.DATE,      allowNull: true },
  lastLogin:     { type: DataTypes.DATE,      allowNull: true },
}, {
  sequelize, modelName: 'User', tableName: 'users', timestamps: true,
  hooks: {
    beforeCreate: async (u) => { if (u.password) u.password = await bcrypt.hash(u.password, 12); },
    beforeUpdate: async (u) => { if (u.changed('password')) u.password = await bcrypt.hash(u.password, 12); },
  },
});

// ─── TRANSACTION ─────────────────────────────────────────────
class Transaction extends Model {}
Transaction.init({
  id:                { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  txnId:             { type: DataTypes.STRING(30),  allowNull: false, unique: true },
  userId:            { type: DataTypes.UUID,        allowNull: false },
  game:              { type: DataTypes.ENUM('mlbb','genshin'), allowNull: false },
  packageId:         { type: DataTypes.STRING(20),  allowNull: false },
  packageName:       { type: DataTypes.STRING(120), allowNull: false },
  gems:              { type: DataTypes.INTEGER,     allowNull: false },
  bonus:             { type: DataTypes.INTEGER,     defaultValue: 0  },
  playerId:          { type: DataTypes.STRING(30),  allowNull: false },
  zoneId:            { type: DataTypes.STRING(10),  allowNull: true  },
  playerName:        { type: DataTypes.STRING(60),  allowNull: true  },
  amountINR:         { type: DataTypes.DECIMAL(10,2), allowNull: false },
  gstAmount:         { type: DataTypes.DECIMAL(10,2), allowNull: false },
  discountAmount:    { type: DataTypes.DECIMAL(10,2), defaultValue: 0  },
  finalAmount:       { type: DataTypes.DECIMAL(10,2), allowNull: false },
  couponCode:        { type: DataTypes.STRING(30),  allowNull: true },
  paymentMethod:     { type: DataTypes.STRING(20),  allowNull: true },
  razorpayOrderId:   { type: DataTypes.STRING(50),  allowNull: true },
  razorpayPaymentId: { type: DataTypes.STRING(50),  allowNull: true },
  status:            { type: DataTypes.ENUM('pending','processing','success','failed','refunded'), defaultValue: 'pending' },
  deliveryStatus:    { type: DataTypes.ENUM('pending','delivered','failed'), defaultValue: 'pending' },
  gameApiOrderId:    { type: DataTypes.STRING(60), allowNull: true },
  gameApiResponse:   { type: DataTypes.JSONB,      allowNull: true },
  retryCount:        { type: DataTypes.INTEGER,    defaultValue: 0 },
  refundedAt:        { type: DataTypes.DATE,       allowNull: true },
}, {
  sequelize, modelName: 'Transaction', tableName: 'transactions', timestamps: true,
  indexes: [{ unique: true, fields: ['txnId'] }, { fields: ['userId'] }, { fields: ['razorpayOrderId'] }, { fields: ['status'] }],
});

// ─── COUPON ───────────────────────────────────────────────────
class Coupon extends Model {
  validate(userId, orderAmountINR, game) {
    if (!this.isActive) return { valid:false, reason:'Coupon inactive.' };
    if (this.validUntil && new Date() > new Date(this.validUntil)) return { valid:false, reason:'Coupon expired.' };
    if (this.maxUses !== null && this.usedCount >= this.maxUses) return { valid:false, reason:'Usage limit reached.' };
    if (parseFloat(orderAmountINR) < parseFloat(this.minOrderINR)) return { valid:false, reason:`Minimum order ₹${this.minOrderINR}.` };
    if (this.game !== 'all' && this.game !== game) return { valid:false, reason:`Only valid for ${this.game === 'mlbb' ? 'MLBB' : 'Genshin'}.` };
    if ((this.usedBy||[]).includes(userId.toString())) return { valid:false, reason:'Already used.' };
    return { valid:true };
  }
  calcDiscount(orderAmountINR) {
    const amt = parseFloat(orderAmountINR);
    let d = this.type === 'percent' ? amt * parseFloat(this.value) / 100 : parseFloat(this.value);
    if (this.maxDiscountINR) d = Math.min(d, parseFloat(this.maxDiscountINR));
    return Math.min(d, amt);
  }
}
Coupon.init({
  id:             { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  code:           { type: DataTypes.STRING(30),     allowNull: false, unique: true },
  type:           { type: DataTypes.ENUM('percent','flat'), defaultValue: 'percent' },
  value:          { type: DataTypes.DECIMAL(8,2),   allowNull: false },
  maxUses:        { type: DataTypes.INTEGER,        allowNull: true  },
  usedCount:      { type: DataTypes.INTEGER,        defaultValue: 0  },
  minOrderINR:    { type: DataTypes.DECIMAL(10,2),  defaultValue: 0  },
  maxDiscountINR: { type: DataTypes.DECIMAL(10,2),  allowNull: true  },
  validFrom:      { type: DataTypes.DATE,           defaultValue: DataTypes.NOW },
  validUntil:     { type: DataTypes.DATE,           allowNull: true  },
  game:           { type: DataTypes.ENUM('mlbb','genshin','all'), defaultValue: 'all' },
  isActive:       { type: DataTypes.BOOLEAN,        defaultValue: true },
  usedBy:         { type: DataTypes.JSON,           defaultValue: [] },
  createdBy:      { type: DataTypes.UUID,           allowNull: true  },
}, { sequelize, modelName: 'Coupon', tableName: 'coupons', timestamps: true });

// ─── SAVED GAME ID ────────────────────────────────────────────
class SavedGameId extends Model {}
SavedGameId.init({
  id:         { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId:     { type: DataTypes.UUID, allowNull: false },
  game:       { type: DataTypes.ENUM('mlbb','genshin'), allowNull: false },
  playerId:   { type: DataTypes.STRING(30), allowNull: false },
  zoneId:     { type: DataTypes.STRING(10), allowNull: true  },
  playerName: { type: DataTypes.STRING(60), allowNull: true  },
  label:      { type: DataTypes.STRING(40), defaultValue: 'My Account' },
}, { sequelize, modelName: 'SavedGameId', tableName: 'saved_game_ids', timestamps: true });

// ─── REFRESH TOKEN ────────────────────────────────────────────
class RefreshToken extends Model {}
RefreshToken.init({
  id:        { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  userId:    { type: DataTypes.UUID, allowNull: false },
  token:     { type: DataTypes.TEXT, allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
}, { sequelize, modelName: 'RefreshToken', tableName: 'refresh_tokens', timestamps: true });

// ─── ASSOCIATIONS ─────────────────────────────────────────────
User.hasMany(Transaction,  { foreignKey: 'userId', as: 'transactions',  onDelete: 'CASCADE' });
User.hasMany(SavedGameId,  { foreignKey: 'userId', as: 'savedGameIds',  onDelete: 'CASCADE' });
User.hasMany(RefreshToken, { foreignKey: 'userId', as: 'refreshTokens', onDelete: 'CASCADE' });
Transaction.belongsTo(User,  { foreignKey: 'userId', as: 'user' });
SavedGameId.belongsTo(User,  { foreignKey: 'userId', as: 'user' });
RefreshToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });

module.exports = { User, Transaction, Coupon, SavedGameId, RefreshToken };
