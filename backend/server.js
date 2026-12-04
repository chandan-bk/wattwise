require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const mongoose = require('mongoose');
const { connectDB } = require('./config/db');
const meterSimulator = require('./simulators/meterSimulator');

const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const readingsRoutes = require('./routes/readings');
const zonesRoutes = require('./routes/zones');
const alertsRoutes = require('./routes/alerts');
const tariffsRoutes = require('./routes/tariffs');
const simulatorRoutes = require('./routes/simulator');

function createApp() {
  const app = express();
  const origin = process.env.FRONTEND_ORIGIN || '*';

  app.use(cors({ origin, credentials: true }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'wattwise-backend', timestamp: new Date().toISOString() });
  });

  // Ensure MongoDB connection on serverless cold starts (Vercel Functions)
  app.use(async (req, res, next) => {
    if (mongoose.connection.readyState !== 1 && process.env.MONGODB_URI) {
      try {
        await connectDB();
      } catch (err) {
        return next(err);
      }
    }
    return next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/readings', readingsRoutes);
  app.use('/api/zones', zonesRoutes);
  app.use('/api/alerts', alertsRoutes);
  app.use('/api/tariffs', tariffsRoutes);
  app.use('/api/simulator', simulatorRoutes);

  app.use((err, req, res, next) => {
    console.error('[API Error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  });

  return app;
}

async function startServer() {
  await connectDB();
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_ORIGIN || '*',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
  });

  io.on('connection', (socket) => {
    socket.emit('simulator:status', meterSimulator.getStatus());
  });

  meterSimulator.init(io);

  const port = Number(process.env.PORT || 5000);
  server.listen(port, () => {
    console.log(`[WattWise Backend] Running on http://localhost:${port}`);
  });

  return { app, server, io };
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Startup Failed]', err);
    process.exit(1);
  });
}

const serverlessApp = createApp();
serverlessApp.createApp = createApp;
serverlessApp.startServer = startServer;

module.exports = serverlessApp;
