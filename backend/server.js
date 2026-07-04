const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { initDb } = require('./database/db');

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({
  origin: '*', // For local dev flexibility, can be locked down
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// Routes
const authRouter = require('./routes/auth');
const adminRouter = require('./routes/admin');
const ordersRouter = require('./routes/orders');

app.use('/api/auth', authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/orders', ordersRouter);

// Root test route
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Last-Mile Delivery Tracker API is running' });
});

// Start DB and Express Server
async function startServer() {
  try {
    await initDb();
    app.listen(PORT, () => {
      console.log(`================================================`);
      console.log(` SERVER RUNNING ON PORT ${PORT}`);
      console.log(` Health check: http://localhost:${PORT}/api/health`);
      console.log(`================================================`);
    });
  } catch (err) {
    console.error('Failed to initialize database or start server', err);
    process.exit(1);
  }
}

startServer();
