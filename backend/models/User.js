const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin', 'auditor'], default: 'user' },
    activeMode: { type: String, enum: ['home', 'institution'], default: 'home' },
    monthlyBudgetINR: { type: Number, default: 3500 },
    stateTariffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tariff', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
