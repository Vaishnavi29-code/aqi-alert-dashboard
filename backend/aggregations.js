require('dotenv').config();
const mongoose = require('mongoose');
const AQISnapshot = require('./models/AQISnapshot');

// Helper: get a Date object for "N hours ago" from right now
function hoursAgo(n) {
  return new Date(Date.now() - n * 60 * 60 * 1000);
}

// 1. Latest reading per city + pollutant (what's happening RIGHT NOW)
async function getLatestReadings() {
  return AQISnapshot.aggregate([
    { $sort: { fetched_at: -1 } }, // newest first
    {
      $group: {
        _id: { city: '$city', pollutant_id: '$pollutant_id' },
        latest_value: { $first: '$avg_value' },
        last_update: { $first: '$last_update' },
        fetched_at: { $first: '$fetched_at' },
      },
    },
  ]);
}

// 2. Rolling average for a city + pollutant over the last N hours
async function getRollingAverage(city, pollutant, hours = 24) {
  return AQISnapshot.aggregate([
    {
      $match: {
        city: city,
        pollutant_id: pollutant,
        fetched_at: { $gt: hoursAgo(hours) },
      },
    },
    {
      $group: {
        _id: null,
        avg_reading: { $avg: '$avg_value' },
        min_reading: { $min: '$avg_value' },
        max_reading: { $max: '$avg_value' },
        reading_count: { $sum: 1 },
      },
    },
  ]);
}

// 3. Dominant (worst) pollutant per city, based on latest readings
async function getDominantPollutant(city) {
  const latest = await AQISnapshot.aggregate([
    { $match: { city: city } },
    { $sort: { fetched_at: -1 } },
    {
      $group: {
        _id: '$pollutant_id',
        latest_value: { $first: '$avg_value' },
      },
    },
    { $sort: { latest_value: -1 } }, // highest value first = worst pollutant
    { $limit: 1 },
  ]);
  return latest[0];
}

// 4. % change: compare latest reading to the reading ~1 hour ago
async function getPercentChange(city, pollutant) {
  const latestArr = await AQISnapshot.find({ city, pollutant_id: pollutant })
    .sort({ fetched_at: -1 })
    .limit(1);

  const pastArr = await AQISnapshot.find({
    city,
    pollutant_id: pollutant,
    fetched_at: { $lte: hoursAgo(1) },
  })
    .sort({ fetched_at: -1 })
    .limit(1);

  if (!latestArr[0] || !pastArr[0]) return null;

  const latestVal = latestArr[0].avg_value;
  const pastVal = pastArr[0].avg_value;
  const percentChange = ((latestVal - pastVal) / pastVal) * 100;

  return {
    latest: latestVal,
    past: pastVal,
    percent_change: percentChange.toFixed(1),
  };
}

// --- Run all of this as a demo ---
async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('MongoDB connected.\n');

  console.log('--- Latest Readings (all cities/pollutants) ---');
  const latest = await getLatestReadings();
  console.log(latest);

  console.log('\n--- Rolling Average: Delhi PM2.5, last 24h ---');
  const rolling = await getRollingAverage('Delhi', 'PM2.5', 240);
  console.log(rolling);

  console.log('\n--- Dominant Pollutant: Delhi ---');
  const dominant = await getDominantPollutant('Delhi');
  console.log(dominant);

  console.log('\n--- % Change: Delhi PM2.5 vs 1hr ago ---');
  const change = await getPercentChange('Delhi', 'PM2.5');
  console.log(change);

  await mongoose.disconnect();
  console.log('\nDone.');
}

run();