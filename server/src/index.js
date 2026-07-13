require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const authRoutes = require('./routes/auth');
const documentRoutes = require('./routes/documents');
const registerDocSocket = require('./sockets/docSocket');

// Fail fast in production if required secrets are missing
const REQUIRED_ENV = ['MONGO_URI', 'JWT_SECRET', 'REFRESH_TOKEN_SECRET'];
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    if (process.env.NODE_ENV === 'production') process.exit(1);
  }
}

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173'; // Vite default

const app = express();
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_URL,
    methods: ['GET', 'POST'],
  },
});

connectDB();

app.use(helmet());
app.use(cors({ origin: CLIENT_URL, credentials: true }));
app.use(cookieParser());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);

app.set('io', io);

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

registerDocSocket(io);

// Global error handler — catches any error passed via next(err) or unhandled throws
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err.stack);
  res.status(500).json({ message: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
