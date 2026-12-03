const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'Zone', required: true },
    mode: { type: String, enum: ['home', 'institution'], default: 'home' },
    timestamp: { type: Date, default: Date.now },
    type: {
      type: String,
      enum: ['SPIKE', 'PHANTOM_NIGHT', 'AFTER_HOURS', 'LOW_PF', 'SLAB_CLIFF'],
      required: true,
    },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    expected_kWh: { type: Number, default: 0 },
    actual_kWh: { type: Number, default: 0 },
    estimatedLossINR: { type: Number, default: 0 },
    probableCause: { type: String, required: true },
    recommendation: { type: String, required: true },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

alertSchema.index({ userId: 1, mode: 1, resolved: 1, timestamp: -1 });

module.exports = mongoose.model('Alert', alertSchema);
