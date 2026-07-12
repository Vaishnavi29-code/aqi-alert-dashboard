require('dotenv').config();
const mongoose = require('mongoose');
const axios = require('axios');
const AQISnapshot = require('./models/AQISnapshot');

const API_KEY = process.env.CPCB_API_KEY;
const RESOURCE_ID = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';

// Cities we care about for now — expand later
const TARGET_CITIES = ['Delhi', 'Mumbai', 'Bangalore', 'Kolkata', 'Chennai'];

async function fetchAndStore() {
  try {
    console.log('Fetching latest CPCB data...');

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
    console.log(`Fetched ${records.length} total records from CPCB.`);

    const filtered = records.filter((r) => TARGET_CITIES.includes(r.city));
    console.log(`${filtered.length} records match target cities.`);

    if (filtered.length === 0) {
      console.log('No matching records found this run.');
      return;
    }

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
      // Drop any record where avg_value isn't a valid number (CPCB sometimes sends "NA" or blank)
      .filter((d) => !isNaN(d.avg_value));

    const skipped = filtered.length - docs.length;
    if (skipped > 0) {
      console.log(`Skipped ${skipped} records with missing/invalid avg_value.`);
    }

    if (docs.length === 0) {
      console.log('No valid records left to store after filtering.');
      return;
    }

    await AQISnapshot.insertMany(docs);
    console.log(`✅ Stored ${docs.length} snapshots in MongoDB.`);
  } catch (err) {
    console.error('❌ Error in fetchAndStore:', err.response?.data || err.message);
  }
}

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected.');

  await fetchAndStore();

  await mongoose.disconnect();
  console.log('Done. Disconnected.');
}

run();