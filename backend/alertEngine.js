require('dotenv').config();
const mongoose = require('mongoose');
const AQISnapshot = require('./models/AQISnapshot');
const User = require('./models/User');
const { sendAlertEmail } = require('./emailer');

const CONSECUTIVE_READINGS_REQUIRED = 3; // distinct hourly updates, not rows
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // at most one alert email per user per 24h

// Average all stations within each CPCB hourly update, then check the newest 3 hours
async function shouldAlert(city, pollutant, threshold) {
  const hourly = await AQISnapshot.aggregate([
    { $match: { city, pollutant_id: pollutant } },
    {
      $group: {
        _id: '$last_update', // one group per hourly CPCB update
        avg: { $avg: '$avg_value' },
        at: { $max: '$fetched_at' },
      },
    },
    { $sort: { at: -1 } },
    { $limit: CONSECUTIVE_READINGS_REQUIRED },
  ]);

  const readings = hourly.map((h) => Math.round(h.avg * 10) / 10); // newest first

  if (readings.length < CONSECUTIVE_READINGS_REQUIRED) {
    return { alert: false, reason: 'not_enough_data', readings };
  }

  const allExceed = readings.every((v) => v > threshold);

  return {
    alert: allExceed,
    reason: allExceed ? 'threshold_exceeded' : 'below_threshold',
    readings,
    latest_value: readings[0],
  };
}

async function checkAllUsers() {
  const users = await User.find();
  const alertsToSend = [];

  for (const user of users) {
    const result = await shouldAlert(user.city, user.pollutant_id, user.threshold);

    console.log(
      `${user.email} (${user.city}, ${user.pollutant_id}, threshold ${user.threshold}): ${result.reason}`
    );

    if (result.alert) {
      alertsToSend.push({ user, latest_value: result.latest_value, readings: result.readings });
    }
  }

  return alertsToSend;
}

function inCooldown(user, now = Date.now()) {
  return Boolean(user.last_alerted_at) && now - user.last_alerted_at.getTime() < COOLDOWN_MS;
}

// Check every user, email the ones who need it (respecting the cooldown), return how many were sent
async function runAlertCycle() {
  const alerts = await checkAllUsers();
  let sent = 0;

  for (const { user, latest_value, readings } of alerts) {
    if (inCooldown(user)) {
      console.log(`Skipping ${user.email}: already alerted in the last 24h.`);
      continue;
    }

    const ok = await sendAlertEmail(user, latest_value, readings);
    if (ok) {
      // Only start the cooldown if the email actually went out
      await User.updateOne({ _id: user._id }, { last_alerted_at: new Date() });
      sent++;
    }
  }

  return sent;
}

module.exports = { shouldAlert, checkAllUsers, runAlertCycle, inCooldown };

// Manual run: node alertEngine.js
async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected.\n');
  const sent = await runAlertCycle();
  console.log(`\nDone. ${sent} email(s) sent.`);
  await mongoose.disconnect();
}

if (require.main === module) {
  run();
}