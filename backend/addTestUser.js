require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

async function addUsers() {
  await mongoose.connect(process.env.MONGO_URI);

  const user = await User.findOneAndUpdate(
    { email: 'test@example.com' },
    { email: 'test@example.com', city: 'Delhi', pollutant_id: 'PM2.5', threshold: 50 },
    { upsert: true, new: true }
  );

  const user2 = await User.findOneAndUpdate(
    { email: 'test2@example.com' },
    { email: 'test2@example.com', city: 'Delhi', pollutant_id: 'PM2.5', threshold: 500 },
    { upsert: true, new: true }
  );

  console.log('User 1:', user);
  console.log('User 2:', user2);

  await mongoose.disconnect();
}

addUsers();