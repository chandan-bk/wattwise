const mongoose = require('mongoose');

const readingSchema = new mongoose.Schema(
  {
    timestamp: { type: Date, required: true },
    metadata: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'Zone', required: true },
      mode: { type: String, enum: ['home', 'institution'], required: true },
    },
    power_kW: { type: Number, required: true },
    reactive_kVAR: { type: Number, required: true, default: 0 },
    voltage_V: { type: Number, required: true, default: 230 },
    current_A: { type: Number, required: true, default: 0 },
    powerFactor: { type: Number, required: true, default: 0.95 },
    energy_kWh: { type: Number, required: true },
    isSimulatedAnomaly: { type: Boolean, default: false },
  },
  {
    timeseries: {
      timeField: 'timestamp',
      metaField: 'metadata',
      granularity: 'seconds',
    },
    versionKey: false,
  }
);

readingSchema.index({ 'metadata.userId': 1, 'metadata.mode': 1, timestamp: -1 });
readingSchema.index({ 'metadata.zoneId': 1, timestamp: -1 });

module.exports = mongoose.model('Reading', readingSchema);
