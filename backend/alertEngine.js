require('dotenv').config();
const mongoose = require('mongoose');
const AQISnapshot = require('./models/AQISnapshot');
const User = require('./models/User');
const { sendAlertEmail } = require('./emailer');

const CONSECUTIVE_READINGS_REQUIRED = 3; // avoid false alarms from one noisy reading

// Check the last N readings for a city+pollutant, return true only if ALL exceed threshold
async function shouldAlert(city, pollutant, threshold) {
  const recentReadings = await AQISnapshot.find({ city, pollutant_id: pollutant })
    .sort({ fetched_at: -1 })
    .limit(CONSECUTIVE_READINGS_REQUIRED);

  if (recentReadings.length < CONSECUTIVE_READINGS_REQUIRED) {
    return { alert: false, reason: 'not_enough_data', readings: recentReadings };
  }

  const allExceed = recentReadings.every((r) => r.avg_value > threshold);

  return {
    alert: allExceed,
    reason: allExceed ? 'threshold_exceeded' : 'below_threshold',
    readings: recentReadings.map((r) => r.avg_value),
    latest_value: recentReadings[0].avg_value,
  };
}

// Go through every user, check their personal threshold, and collect who needs alerting
async function checkAllUsers() {
  const users = await User.find();
  const alertsToSend = [];

  for (const user of users) {
    const result = await shouldAlert(user.city, user.pollutant_id, user.threshold);

    console.log(
      `${user.email} (${user.city}, ${user.pollutant_id}, threshold ${user.threshold}): ${result.reason}`
    );

    if (result.alert) {
      alertsToSend.push({
        user,
        latest_value: result.latest_value,
        readings: result.readings,
      });
    }
  }

  return alertsToSend;
}

// --- Demo runner ---
async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected.\n');

  const alerts = await checkAllUsers();

  console.log('\n--- Users who should be alerted ---');
  console.log(alerts);

  console.log('\n--- Sending emails ---');
  for (const alert of alerts) {
    await sendAlertEmail(alert.user, alert.latest_value, alert.readings);
  }

  await mongoose.disconnect();
  console.log('\nDone.');
}

module.exports = { shouldAlert, checkAllUsers };

// Only run the demo when executed directly (node alertEngine.js), not when imported by tests
if (require.main === module) {
  run();
}