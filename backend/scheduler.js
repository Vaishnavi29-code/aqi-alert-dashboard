require('dotenv').config();
const mongoose = require('mongoose');
const cron = require('node-cron');
const axios = require('axios');
const AQISnapshot = require('./models/AQISnapshot');
const { server, io } = require('./server');
const { cleanRecords, removeDuplicates } = require('./utils/records');
const { runAlertCycle } = require('./alertEngine');
const { app, server, io } = require('./server');

const API_KEY = process.env.CPCB_API_KEY;
const RESOURCE_ID = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';
const TARGET_CITIES = ['Delhi', 'Mumbai', 'Bengaluru', 'Kolkata', 'Chennai'];

// Prevents two fetches from overlapping if one runs slow
let isRunning = false;

async function fetchAndStore() {
  if (isRunning) {
    console.log('Previous fetch still running, skipping this cycle.');
    return;
  }
  isRunning = true;

  try {
    console.log(`\n[${new Date().toLocaleString()}] Fetching latest CPCB data...`);

    const response = await axios.get(
      `https://api.data.gov.in/resource/${RESOURCE_ID}`,
      { params: { 'api-key': API_KEY, format: 'json', limit: 2000 } }
    );

    const records = response.data.records || [];
    const matched = records.filter((r) => TARGET_CITIES.includes(r.city));
    const docs = cleanRecords(matched);

    if (docs.length === 0) {
      console.log('No valid records to store this run.');
      return;
    }

    // CPCB only updates hourly - skip readings we've already stored
    const existing = await AQISnapshot.find({
      last_update: { $in: [...new Set(docs.map((d) => d.last_update))] },
    }).select('station pollutant_id last_update');

    const freshDocs = removeDuplicates(docs, existing);

    if (freshDocs.length === 0) {
      console.log('No new data from CPCB since last fetch, skipping.');
      return;
    }

    await AQISnapshot.insertMany(freshDocs);
    console.log(
      `✅ Stored ${freshDocs.length} snapshots (skipped ${matched.length - docs.length} invalid, ${docs.length - freshDocs.length} duplicates).`
    );

    io.emit('aqi-update', {
      message: 'New AQI data available',
      count: freshDocs.length,
      timestamp: new Date(),
      sample: freshDocs.slice(0, 5),
    });
    console.log('📡 Broadcasted update to connected clients.');
    // New data arrived: check every user's threshold and send alerts
    try {
      const sent = await runAlertCycle();
      console.log(`📧 Alert cycle complete: ${sent} email(s) sent.`);
    } catch (err) {
      console.error('❌ Alert cycle failed:', err.message);
    }
  } catch (err) {
    console.error('❌ Error in fetchAndStore:', err.response?.data || err.message);
  } finally {
    isRunning = false; // always release the guard, even after an error
  }
}
// Called by an external scheduler (GitHub Actions), so the free Render instance can sleep between runs
app.post('/api/cron/refresh', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('x-cron-secret') !== secret) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  await fetchAndStore(); // handles its own errors and the overlap guard
  res.json({ ok: true });
});

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected. Scheduler starting...');

  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => {
    console.log(`Server (with Socket.io) running on http://localhost:${PORT}`);
  });

  await fetchAndStore();

  cron.schedule('*/30 * * * *', fetchAndStore);
  console.log('Scheduler active: fetching CPCB data every 30 minutes.');
}

start();