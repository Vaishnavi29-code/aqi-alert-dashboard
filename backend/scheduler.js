require('dotenv').config();
const mongoose = require('mongoose');
const cron = require('node-cron');
const axios = require('axios');
const AQISnapshot = require('./models/AQISnapshot');
const { server, io } = require('./server'); // shared Express + Socket.io instance

const API_KEY = process.env.CPCB_API_KEY;
const RESOURCE_ID = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';
const TARGET_CITIES = ['Delhi', 'Mumbai', 'Bangalore', 'Kolkata', 'Chennai'];

async function fetchAndStore() {
  try {
    console.log(`\n[${new Date().toLocaleString()}] Fetching latest CPCB data...`);

    const response = await axios.get(
      `https://api.data.gov.in/resource/${RESOURCE_ID}`,
      {
        params: {
          'api-key': API_KEY,
          format: 'json',
          limit: 2000,
        },
      }
    );

    const records = response.data.records || [];
    const filtered = records.filter((r) => TARGET_CITIES.includes(r.city));

    const docs = filtered
      .map((r) => ({
        country: r.country,
        state: r.state,
        city: r.city,
        station: r.station,
        latitude: r.latitude,
        longitude: r.longitude,
        pollutant_id: r.pollutant_id,
        min_value: parseFloat(r.min_value),
        max_value: parseFloat(r.max_value),
        avg_value: parseFloat(r.avg_value),
        last_update: r.last_update,
      }))
      .filter((d) => !isNaN(d.avg_value));

    if (docs.length === 0) {
      console.log('No valid records to store this run.');
      return;
    }

        // Skip records we've already stored (CPCB only updates hourly)
    const existing = await AQISnapshot.find({
      last_update: { $in: [...new Set(docs.map((d) => d.last_update))] },
    }).select('station pollutant_id last_update');

    const seen = new Set(existing.map((e) => `${e.station}|${e.pollutant_id}|${e.last_update}`));
    const freshDocs = docs.filter((d) => !seen.has(`${d.station}|${d.pollutant_id}|${d.last_update}`));

    if (freshDocs.length === 0) {
      console.log('No new data from CPCB since last fetch, skipping.');
      return;
    }

    await AQISnapshot.insertMany(freshDocs);
    console.log(`✅ Stored ${freshDocs.length} snapshots (skipped ${filtered.length - docs.length} invalid, ${docs.length - freshDocs.length} duplicates).`);

    // Broadcast the fresh data to every connected browser, instantly
    io.emit('aqi-update', {
      message: 'New AQI data available',
      count: freshDocs.length,
      timestamp: new Date(),
      sample: freshDocs.slice(0, 5),
    });
    console.log('📡 Broadcasted update to connected clients.');
  } catch (err) {
    console.error('❌ Error in fetchAndStore:', err.response?.data || err.message);
  }
}

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected. Scheduler starting...');

  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => {
    console.log(`Server (with Socket.io) running on http://localhost:${PORT}`);
  });

  // Run once immediately on startup
  await fetchAndStore();

  // Then run every 30 minutes
  cron.schedule('*/30 * * * *', fetchAndStore);
  console.log('Scheduler active: fetching CPCB data every 30 minutes.');
}

start();