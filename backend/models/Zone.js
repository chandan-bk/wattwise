const mongoose = require('mongoose');

const zoneSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mode: { type: String, enum: ['home', 'institution'], required: true },
    buildingName: { type: String, required: true, trim: true },
    zoneName: { type: String, required: true, trim: true },
    zoneType: { type: String, required: true, trim: true },
    operatingHours: {
      start: { type: String, default: '09:00' },
      end: { type: String, default: '17:00' },
      activeDays: { type: [Number], default: [1, 2, 3, 4, 5] }, // 0=Sun .. 6=Sat
    },
    ratedCapacityKW: { type: Number, default: 5.0 },
  },
  { timestamps: true }
);

zoneSchema.index({ userId: 1, mode: 1 });

module.exports = mongoose.model('Zone', zoneSchema);
