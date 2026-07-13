const jwt = require('jsonwebtoken');
const User = require('../models/User'); // used by REST authMiddleware only

const authMiddleware = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided' });
  }

  const token = header.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select('-passwordHash');
    if (!req.user) return res.status(401).json({ message: 'User not found' });
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

// Used to verify JWT on Socket.IO handshake.
// Reads id + displayName directly from the token payload — no DB round-trip,
// which keeps the "Connecting to document..." delay to a minimum.
const socketAuthMiddleware = (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication error: no token'));

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = { _id: decoded.id, displayName: decoded.displayName };
    next();
  } catch {
    next(new Error('Authentication error: invalid token'));
  }
};

module.exports = { authMiddleware, socketAuthMiddleware };
