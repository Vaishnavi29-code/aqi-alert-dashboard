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

    await AQISnapshot.insertMany(docs);
    console.log(`✅ Stored ${docs.length} snapshots (skipped ${filtered.length - docs.length} invalid).`);
    // Broadcast the fresh data to every connected browser, instantly
    io.emit('aqi-update', {
      message: 'New AQI data available',
      count: docs.length,
      timestamp: new Date(),
      sample: docs.slice(0, 5), // send a small sample, not all 288 records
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