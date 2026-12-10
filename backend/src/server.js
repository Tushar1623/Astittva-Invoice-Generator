const express = require('express');
const cors = require('cors');
const path = require('path');

// 1. Load environment variables before dependent services initialize
require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config({ path: path.join(process.cwd(), '.env') });

// 2. Validate environment configuration before dependent routes and services load
const { validateSigningEnvironment } = require('./services/signingSecrets');

try {
  require('./config/env');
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
const teamLookupRoutes = require('./routes/teamRoutes');
const teamManagementRoutes = require('./team');
const incentiveRoutes = require('./routes/incentiveRoutes');
const quarterlyIncentiveRoutes = require('./routes/quarterlyIncentiveRoutes');
const templateRoutes = require('./routes/templateRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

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
    service: 'ASTITTVA MARKETING Unified Server',
    modules: ['Tax Invoice Generator', 'Team Management System'],
    timestamp: new Date().toISOString()
  });
});

// Unified API Routes:
// 1. Team Management System (Native in-process mount)
app.use('/api/v1', teamManagementRoutes);
app.use('/api/team-management', teamManagementRoutes);

// 2. Invoice Generator API Routes
app.use('/api/auth', authRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/imports', importRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/team', teamLookupRoutes);
app.use('/api/incentives', incentiveRoutes);
app.use('/api/v1/incentives/quarterly', quarterlyIncentiveRoutes);
app.use('/api/v1/incentives', incentiveRoutes);
app.use('/api/v1/invoicing', templateRoutes);
app.use('/api/v1', templateRoutes);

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
    console.log(`[ASTITTVA Unified Server] Running on http://localhost:${PORT}`);
    console.log(`  + Tax Invoice Generator: http://localhost:${PORT}/api/invoices`);
    console.log(`  + Team Management System: http://localhost:${PORT}/api/v1/employees`);
  });

  try {
    await connectToDatabase();
  } catch (err) {
    console.warn('[Server] Database connection deferred:', err.message);
  }
}

if (require.main === module) {
  startServer();
}

app.startServer = startServer;
module.exports = app;
