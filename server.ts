require('dotenv').config();
const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const morgan      = require('morgan');
const compression = require('compression');
const rateLimit   = require('express-rate-limit');
const path        = require('path');
const { createServer: createViteServer } = require('vite');

const { connectDB } = require('./server/db');
require('./server/models');

async function startServer() {
  const app = express();

  // Database connection
  await connectDB();

  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(cors({
    origin: true,
    credentials: true,
  }));

  app.use('/api/webhook', express.raw({ type: 'application/json' }));
  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: true, limit: '10kb' }));
  app.use(compression());
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

  const globalLimit = rateLimit({ windowMs: 15*60*1000, max: 150 });
  app.use('/api', globalLimit);

  // API Routes
  app.use('/api/auth',     require('./server/routes/auth'));
  app.use('/api/password', require('./server/routes/passwordReset'));
  app.use('/api/payment',  require('./server/routes/payment'));
  app.use('/api/topup',    require('./server/routes/topup'));
  app.use('/api/user',     require('./server/routes/user'));
  app.use('/api/webhook',  require('./server/routes/webhook'));
  app.use('/api/admin',    require('./server/routes/admin'));
  app.use('/api/coupon',   require('./server/routes/coupon'));

  app.get('/api/health', (req, res) => res.json({ success:true, status:'NexusTop API Online', ts: new Date().toISOString() }));

  // Serve static files from public directory
  app.use(express.static(path.join(__dirname, 'public')));

  // Admin route
  app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
  });

  // Vite integration for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 NexusTop running on http://localhost:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
});
