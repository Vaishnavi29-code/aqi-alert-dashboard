const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  city: { type: String, required: true },
  pollutant_id: { type: String, default: 'PM2.5' },
  threshold: { type: Number, required: true },
  sensitive_group: { type: Boolean, default: false },
  created_at: { type: Date, default: Date.now },
  last_alerted_at: { type: Date, default: null }, // for the alert cooldown
});

module.exports = mongoose.model('User', userSchema);
