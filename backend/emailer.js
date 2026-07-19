const nodemailer = require('nodemailer');

// Ethereal test account - creates a fake inbox for testing, no real Gmail needed
// TODO: BEFORE DEPLOYMENT - switch this to a real Gmail (or other) SMTP account
let transporterPromise = nodemailer.createTestAccount().then((testAccount) => {
  console.log('Ethereal test account created:', testAccount.user);
  return nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
});

async function sendAlertEmail(user, latestValue, readings) {
  const transporter = await transporterPromise;

  const mailOptions = {
    from: `"AQI Alert" <alerts@aqiproject.test>`,
    to: user.email,
    subject: `⚠️ AQI Alert: ${user.pollutant_id} in ${user.city} has crossed your threshold`,
    text: `Hi,

The ${user.pollutant_id} level in ${user.city} has stayed above your threshold of ${user.threshold} for the last 3 readings.

Latest value: ${latestValue}
Recent readings: ${readings.join(', ')}

Stay safe and consider limiting outdoor activity.

- AQI Alert System`,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`✅ Email sent to ${user.email}: ${info.messageId}`);
    console.log(`   Preview URL: ${nodemailer.getTestMessageUrl(info)}`);
    return true;
  } catch (err) {
    console.error(`❌ Failed to send email to ${user.email}:`, err.message);
    return false;
  }
}

module.exports = { sendAlertEmail };