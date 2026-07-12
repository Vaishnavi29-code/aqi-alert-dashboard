const mongoose = require('mongoose');

const aqiSnapshotSchema = new mongoose.Schema({
  country: { type: String, default: 'India' },
  state: { type: String, required: true },
  city: { type: String, required: true, index: true },
  station: { type: String, required: true },
  latitude: { type: String },
  longitude: { type: String },
  pollutant_id: { type: String, required: true }, // e.g. PM2.5, CO, NO2
  min_value: { type: Number },
  max_value: { type: Number },
  avg_value: { type: Number, required: true },
  last_update: { type: String }, // raw timestamp from CPCB
  fetched_at: { type: Date, default: Date.now, index: true }, // when WE stored it
});

// Helpful compound index for querying latest readings per city+pollutant fast
aqiSnapshotSchema.index({ city: 1, pollutant_id: 1, fetched_at: -1 });

module.exports = mongoose.model('AQISnapshot', aqiSnapshotSchema);