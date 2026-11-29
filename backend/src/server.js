const express = require('express');
const cors = require('cors');
const path = require('path');

// 1. Load environment variables before dependent services initialize
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(process.cwd(), '.env') });

// 2. Validate environment configuration before dependent routes and services load
const { validateSigningEnvironment } = require('./services/signingSecrets');

try {
  validateSigningEnvironment();
} catch (err) {
  console.error('\n' + '='.repeat(80));
  console.error('❌ RENDER / BACKEND STARTUP CONFIGURATION ERROR:');
  console.error(err.message);
  console.error('='.repeat(80) + '\n');
  process.exit(1);
}

const { connectToDatabase } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const invoiceRoutes = require('./routes/invoiceRoutes');
const importRoutes = require('./routes/importRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const teamRoutes = require('./routes/teamRoutes');
const http = require('http');
const { fork } = require('child_process');

const app = express();
const PORT = process.env.PORT || 5000;
const TEAM_MGMT_PORT = process.env.TEAM_PORT || 5001;

// Forward /api/v1 requests to Team Management backend (port 5001)
function proxyToTeamBackend(req, res) {
  const options = {
    hostname: '127.0.0.1',
    port: TEAM_MGMT_PORT,
    path: req.originalUrl || req.url,
    method: req.method,
    headers: {
      ...req.headers,
      host: `127.0.0.1:${TEAM_MGMT_PORT}`
    }
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error('[Proxy Error to Team Backend]:', err.message);
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        error: 'Team Management Service is currently unavailable. Please verify port 5001.'
      });
    }
  });

  if (req.body && Object.keys(req.body).length > 0) {
    const bodyData = JSON.stringify(req.body);
    proxyReq.setHeader('Content-Type', 'application/json');
    proxyReq.setHeader('Content-Length', Buffer.byteLength(bodyData));
    proxyReq.write(bodyData);
    proxyReq.end();
  } else {
    req.pipe(proxyReq, { end: true });
  }
}

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ASTITTVA MARKETING Invoice API',
    timestamp: new Date().toISOString()
  });
});

// Team Management System Route Proxy
app.use('/api/v1', proxyToTeamBackend);

// Invoice API Routes
app.use('/api/auth', authRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/imports', importRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/team', teamRoutes);

// Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('[Server Error]', err.stack || err.message);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
});

// Start Server & Connect to Database
async function startServer() {
  app.listen(PORT, () => {
    console.log(`[ASTITTVA Invoice Backend] Server running on http://localhost:${PORT}`);
    ensureTeamService();
  });

  try {
    await connectToDatabase();
  } catch (err) {
    console.warn('[Server] Database connection deferred:', err.message);
  }
}

function ensureTeamService() {
  const checkReq = http.get(`http://127.0.0.1:${TEAM_MGMT_PORT}/api/v1/health`, (res) => {
    if (res.statusCode === 200) {
      console.log(`[Team Management] Service is verified active on port ${TEAM_MGMT_PORT}`);
    }
  });
  checkReq.on('error', () => {
    const teamServerPath = path.join(__dirname, '../../Team Management System/backend/src/server.js');
    try {
      if (require('fs').existsSync(teamServerPath)) {
        console.log(`[Team Management] Spawning team server on port ${TEAM_MGMT_PORT}...`);
        const child = fork(teamServerPath, {
          env: { ...process.env, PORT: TEAM_MGMT_PORT },
          stdio: 'inherit'
        });
        child.on('error', (e) => console.error('[Team Management Child Error]:', e.message));
      }
    } catch (e) {
      console.warn('[Team Management] Could not auto-spawn team server:', e.message);
    }
  });
}

startServer();

module.exports = app;
