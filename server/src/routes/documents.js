const express = require('express');
const Document = require('../models/Document');
const Operation = require('../models/Operation');
const User = require('../models/User');
const { authMiddleware } = require('../middleware/auth');
const { applyOperation } = require('../ot/engine');

const router = express.Router();
router.use(authMiddleware);

// GET /api/documents  — list all docs for logged-in user
router.get('/', async (req, res) => {
  try {
    const docs = await Document.find({
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }],
    })
      .populate('owner', 'displayName email')
      .populate('collaborators', 'displayName email')
      .sort({ updatedAt: -1 });
    res.json(docs);
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/documents  — create new document
router.post('/', async (req, res) => {
  try {
    const doc = await Document.create({
      title: req.body.title || 'Untitled Document',
      owner: req.user._id,
      content: '',
      revision: 0,
    });
    res.status(201).json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// GET /api/documents/:id  — get single document
router.get('/:id', async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id)
      .populate('owner', 'displayName email')
      .populate('collaborators', 'displayName email');
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    const hasAccess =
      doc.owner._id.toString() === req.user._id.toString() ||
      doc.collaborators.some((c) => c._id.toString() === req.user._id.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Forbidden' });

    res.json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// GET /api/documents/:id/history  — grouped operation log
// Consecutive inserts from the same user within 3 s are merged into one entry
// so the UI shows "typed 'Hello world'" instead of 11 separate rows.
router.get('/:id/history', async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    const hasAccess =
      doc.owner.toString() === req.user._id.toString() ||
      doc.collaborators.map(String).includes(req.user._id.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Forbidden' });

    const limit = Math.min(parseInt(req.query.limit) || 80, 200);

    // Fetch in chronological order so we can merge forward
    const ops = await Operation.find({ documentId: req.params.id })
      .populate('userId', 'displayName')
      .sort({ revision: 1 })
      .limit(limit * 5); // fetch extra to account for merging reducing count

    const MERGE_WINDOW_MS = 3000; // pause longer than this → new history entry

    const grouped = [];
    for (const op of ops) {
      const raw = op.toObject();
      const last = grouped[grouped.length - 1];

      const sameUser =
        last &&
        String(last.userId?._id ?? last.userId) === String(raw.userId?._id ?? raw.userId);
      const bothInserts = last && last.type === 'insert' && raw.type === 'insert';
      const withinWindow =
        last && new Date(raw.timestamp) - new Date(last.timestamp) < MERGE_WINDOW_MS;

      if (sameUser && bothInserts && withinWindow) {
        // Extend the existing group
        last.content = (last.content ?? '') + (raw.content ?? '');
        last.revision = raw.revision; // revert will target the LAST revision in the group
        last.timestamp = raw.timestamp; // keep updating so the 3 s window slides
      } else {
        grouped.push({ ...raw });
      }
    }

    // Return newest first, capped to requested limit
    res.json(grouped.reverse().slice(0, limit));
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/documents/:id/revert  — revert to a target revision (owner only)
router.post('/:id/revert', async (req, res) => {
  const { targetRevision } = req.body;
  if (targetRevision === undefined) {
    return res.status(400).json({ message: 'targetRevision required' });
  }
  try {
    const docCheck = await Document.findById(req.params.id);
    if (!docCheck) return res.status(404).json({ message: 'Document not found' });
    if (docCheck.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the document owner can revert' });
    }

    const ops = await Operation.find({
      documentId: req.params.id,
      revision: { $lte: targetRevision },
    }).sort({ revision: 1 });

    let content = '';
    for (const op of ops) {
      content = applyOperation(content, op);
    }

    const doc = await Document.findByIdAndUpdate(
      req.params.id,
      { content, revision: targetRevision },
      { new: true }
    );

    // Notify all clients in the room so every editor reloads the reverted state
    const io = req.app.get('io');
    if (io) {
      io.to(req.params.id).emit('document-reverted', {
        content: doc.content,
        revision: doc.revision,
      });
    }

    res.json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// DELETE /api/documents/:id  — owner only
router.delete('/:id', async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    if (doc.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the document owner can delete this document' });
    }
    await Document.findByIdAndDelete(req.params.id);
    await Operation.deleteMany({ documentId: req.params.id });
    res.json({ message: 'Document deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// PATCH /api/documents/:id  — update title (owner or collaborator)
router.patch('/:id', async (req, res) => {
  const { title } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ message: 'Title required' });
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    const hasAccess =
      doc.owner.toString() === req.user._id.toString() ||
      doc.collaborators.map(String).includes(req.user._id.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Forbidden' });

    doc.title = title.trim();
    await doc.save();
    res.json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

// POST /api/documents/:id/collaborators  — add a collaborator by email
router.post('/:id/collaborators', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ message: 'Email required' });
  try {
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    if (doc.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the document owner can add collaborators' });
    }

    const collaborator = await User.findOne({ email: email.toLowerCase().trim() });
    if (!collaborator) {
      return res.status(404).json({ message: 'No account found with that email address' });
    }
    if (collaborator._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot add yourself as a collaborator' });
    }
    if (doc.collaborators.map(String).includes(collaborator._id.toString())) {
      return res.status(400).json({ message: 'This user already has access' });
    }

    doc.collaborators.push(collaborator._id);
    await doc.save();

    res.json({ message: 'Collaborator added', collaborator: collaborator.toPublic() });
  } catch (err) {
    res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
