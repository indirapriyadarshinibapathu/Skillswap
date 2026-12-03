const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    // ── mee existing fields (alane undanivvandi, mee asalu names ki marchandi) ──
    name:           { type: String, required: true },
    email:          { type: String, required: true, unique: true, lowercase: true },
    password:       { type: String, required: true },
    graduationYear: { type: String },

    // ── kotha fields (admin dashboard kosam) ──
    lastLogin: { type: Date, default: null },
    status:    { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active' },
    verified:  { type: Boolean, default: false },
    skills:    { type: [String], default: [] },
    interests: { type: [String], default: [] }
  },
  { timestamps: true }   // createdAt = "Joined" kosam
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);