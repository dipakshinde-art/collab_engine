const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');

const router = express.Router();

// 10 attempts per 15 minutes per IP — covers both login brute-force and register spam
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts, please try again in 15 minutes' },
});

// Include displayName so socket auth can skip a DB round-trip
const signAccessToken = (id, displayName) =>
  jwt.sign({ id, displayName }, process.env.JWT_SECRET, { expiresIn: '15m' });

const signRefreshToken = (id) =>
  jwt.sign({ id }, process.env.REFRESH_TOKEN_SECRET, { expiresIn: '7d' });

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: '/',
};

const sendTokens = (res, user) => {
  const accessToken = signAccessToken(user._id, user.displayName);
  const refreshToken = signRefreshToken(user._id);
  res.cookie('refreshToken', refreshToken, COOKIE_OPTS);
  return { token: accessToken, user: user.toPublic() };
};

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
  const { email, password, displayName } = req.body;
  if (!email || !password || !displayName)
    return res.status(400).json({ message: 'All fields required' });
  try {
    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ message: 'Email already in use' });
    const user = await User.create({ email, passwordHash: password, displayName });
    res.status(201).json(sendTokens(res, user));
  } catch {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'All fields required' });
  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });
    const match = await user.comparePassword(password);
    if (!match) return res.status(401).json({ message: 'Invalid credentials' });
    res.json(sendTokens(res, user));
  } catch {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/auth/refresh
router.post('/refresh', async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) return res.status(401).json({ message: 'No refresh token' });
  try {
    const { id } = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET);
    const user = await User.findById(id);
    if (!user) return res.status(401).json({ message: 'User not found' });
    const newAccessToken = signAccessToken(id, user.displayName);
    res.json({ token: newAccessToken, user: user.toPublic() });
  } catch {
    res.status(401).json({ message: 'Refresh token expired — please log in again' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  res.json({ message: 'Logged out' });
});

module.exports = router;
