const axios = require('axios');

async function sendAlertEmail(user, latestValue, readings) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'AQI Alert <onboarding@resend.dev>';

  const subject = `⚠️ AQI Alert: ${user.pollutant_id} in ${user.city} has crossed your threshold`;
  const text = `Hi,

The ${user.pollutant_id} level in ${user.city} has stayed above your threshold of ${user.threshold} for the last 3 hourly updates.

Latest value (average across stations): ${latestValue}
Recent hourly averages (newest first): ${readings.join(', ')}

Stay safe and consider limiting outdoor activity.
You won't get another alert for 24 hours.

- AQI Alert System`;

  // Local development without a key: log instead of sending
  if (!apiKey) {
    console.log(`(no RESEND_API_KEY set) Would email ${user.email}: ${subject}`);
    return false;
  }

  try {
    const res = await axios.post(
      'https://api.resend.com/emails',
      { from, to: [user.email], subject, text },
      { headers: { Authorization: `Bearer ${apiKey}` }, timeout: 15000 }
    );
    console.log(`✅ Email sent to ${user.email} (id: ${res.data.id})`);
    return true;
  } catch (err) {
    console.error(`❌ Failed to send email to ${user.email}:`, err.response?.data || err.message);
    return false;
  }
}

module.exports = { sendAlertEmail };