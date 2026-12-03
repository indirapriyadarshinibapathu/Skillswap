const router = require('express').Router();
const mongoose = require('mongoose');
const User = require('../models/User');

// Skills / matches / resources / posts / reports / notifications ki generic collection
const TYPES = ['skills', 'matches', 'resources', 'posts', 'reports', 'notifications'];
const Record = mongoose.models.AdminRecord || mongoose.model('AdminRecord', new mongoose.Schema(
  { type: { type: String, index: true }, data: { type: mongoose.Schema.Types.Mixed, default: {} } },
  { timestamps: true }
));
const out = (r) => ({ id: r._id, ...r.data, createdAt: r.createdAt });

// ───────── USERS (real data from MongoDB) ─────────
router.get('/users', async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 }).lean();
    res.json({ users });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.put('/users/:id', async (req, res) => {
  try {
    const { name, email, status, verified } = req.body;
    const set = {};
    if (name !== undefined) set.name = name;
    if (email !== undefined) set.email = email;
    if (verified !== undefined) set.verified = verified;
    if (status !== undefined) { set.status = status; set.isActive = status === 'active'; }
    const u = await User.findByIdAndUpdate(req.params.id, { $set: set }, { new: true, strict: false }).select('-password').lean();
    if (!u) return res.status(404).json({ message: 'User not found' });
    res.json(u);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

router.delete('/users/:id', async (req, res) => {
  try { await User.findByIdAndDelete(req.params.id); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ message: e.message }); }
});

// ───────── Other collections ─────────
router.param('type', (req, res, next, type) =>
  TYPES.includes(type) ? next() : res.status(404).json({ message: 'Unknown collection' }));

router.get('/:type', async (req, res) => {
  const rows = await Record.find({ type: req.params.type }).sort({ createdAt: -1 });
  res.json(rows.map(out));
});

router.post('/:type', async (req, res) => {
  const r = await Record.create({ type: req.params.type, data: req.body });
  res.json(out(r));
});

router.put('/:type/:id', async (req, res) => {
  const r = await Record.findById(req.params.id);
  if (!r) return res.status(404).json({ message: 'Not found' });
  r.data = { ...r.data, ...req.body };
  r.markModified('data');
  await r.save();
  res.json(out(r));
});

router.delete('/:type/:id', async (req, res) => {
  await Record.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
