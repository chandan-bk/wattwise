const mongoose = require('mongoose');

const slabSchema = new mongoose.Schema(
  {
    upToUnits: { type: Number, default: null }, // null means unlimited top slab
    ratePerUnitINR: { type: Number, required: true },
  },
  { _id: false }
);

const tariffSchema = new mongoose.Schema(
  {
    state: { type: String, required: true, trim: true },
    provider: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true }, // e.g. 'Domestic' | 'Institutional'
    mode: { type: String, enum: ['home', 'institution'], required: true },
    slabs: { type: [slabSchema], required: true },
    fixedChargeINR: { type: Number, default: 120 },
    pfPenaltyThreshold: { type: Number, default: 0.9 },
    pfPenaltyRatePercent: { type: Number, default: 2.5 },
  },
  { timestamps: true }
);

tariffSchema.index({ mode: 1, state: 1, provider: 1 });

module.exports = mongoose.model('Tariff', tariffSchema);
