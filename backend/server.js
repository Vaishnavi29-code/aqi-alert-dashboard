require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json()); // lets Express read JSON data sent from the frontend

const User = require('./models/User');

// Socket.io needs a raw HTTP server to attach to (not just the Express app)
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*', // allow any frontend to connect for now (we'll restrict this later before deployment)
  },
});

// Simple test route - just to confirm the server itself is alive
app.get('/', (req, res) => {
  res.send('AQI Alert backend is running.');
});
// Manual trigger for testing - broadcasts a fake update immediately
app.get('/test-broadcast', (req, res) => {
  io.emit('aqi-update', {
    message: 'Manual test broadcast',
    count: 5,
    timestamp: new Date(),
    sample: [{ city: 'Delhi', pollutant_id: 'PM2.5', avg_value: 999 }],
  });
  res.send('Broadcast sent!');
});
// Save or update a user's alert preferences (called by the frontend settings form)
app.post('/api/users', async (req, res) => {
  try {
    const { email, city, pollutant_id, threshold, sensitive_group } = req.body;

    if (!email || !city || threshold === undefined) {
      return res.status(400).json({ error: 'email, city, and threshold are required' });
    }

    const user = await User.findOneAndUpdate(
      { email },
      { email, city, pollutant_id: pollutant_id || 'PM2.5', threshold, sensitive_group: !!sensitive_group },
      { upsert: true, new: true }
    );

    res.json({ success: true, user });
  } catch (err) {
    console.error('Error saving user:', err.message);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

// Fetch a user's existing preferences by email (so the form can pre-fill on return visits)
app.get('/api/users/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// This runs every time a new browser connects via Socket.io
io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`❌ Client disconnected: ${socket.id}`);
  });
});

// Export io so other files (like scheduler.js) can use it to broadcast
module.exports = { app, server, io };

// Only start listening if this file is run directly (not imported elsewhere)
if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}