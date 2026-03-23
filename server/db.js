const { Sequelize } = require('sequelize');
const path = require('path');

// Using SQLite for easy setup in the development environment
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: path.join(__dirname, 'database.sqlite'),
  logging: process.env.NODE_ENV === 'development' ? (q) => console.log('[SQL]', q.slice(0, 100)) : false,
});

const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ SQLite connected');
    // Sync models
    await sequelize.sync({ alter: true });
    console.log('✅ Database schema synced');
  } catch (err) {
    console.error('❌ Database error:', err.message);
    process.exit(1);
  }
};

module.exports = { sequelize, connectDB };
