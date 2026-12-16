const request = require('supertest');
const db = require('./db');
const AQISnapshot = require('../models/AQISnapshot');
const User = require('../models/User');
const { app } = require('../server');

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

const hoursAgo = (n) => new Date(Date.now() - n * 60 * 60 * 1000);

const reading = (overrides) => ({
  state: 'Delhi',
  city: 'Delhi',
  station: 'ITO',
  pollutant_id: 'PM2.5',
  avg_value: 100,
  fetched_at: new Date(),
  ...overrides,
});

describe('POST /api/users', () => {
  test('returns 400 when email is missing', async () => {
    const res = await request(app).post('/api/users').send({ city: 'Delhi', threshold: 100 });
    expect(res.status).toBe(400);
  });

  test('returns 400 when threshold is missing', async () => {
    const res = await request(app).post('/api/users').send({ email: 'a@test.com', city: 'Delhi' });
    expect(res.status).toBe(400);
  });

  test('creates a user with PM2.5 as the default pollutant', async () => {
    const res = await request(app)
      .post('/api/users')
      .send({ email: 'a@test.com', city: 'Delhi', threshold: 100 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.pollutant_id).toBe('PM2.5');
  });

  test('saving the same email twice updates the user instead of duplicating', async () => {
    await request(app).post('/api/users').send({ email: 'a@test.com', city: 'Delhi', threshold: 100 });
    await request(app).post('/api/users').send({ email: 'a@test.com', city: 'Delhi', threshold: 200 });

    expect(await User.countDocuments()).toBe(1);
    const user = await User.findOne({ email: 'a@test.com' });
    expect(user.threshold).toBe(200);
  });
});

describe('GET /api/users/:email', () => {
  test('returns 404 for an unknown email', async () => {
    const res = await request(app).get('/api/users/nobody@test.com');
    expect(res.status).toBe(404);
  });

  test('returns the saved user', async () => {
    await User.create({ email: 'a@test.com', city: 'Mumbai', threshold: 80 });
    const res = await request(app).get('/api/users/a@test.com');
    expect(res.status).toBe(200);
    expect(res.body.user.city).toBe('Mumbai');
  });
});

describe('GET /api/latest', () => {
  test('returns only the newest reading per city and pollutant', async () => {
    await AQISnapshot.insertMany([
      reading({ avg_value: 50, fetched_at: hoursAgo(3) }),
      reading({ avg_value: 150, fetched_at: hoursAgo(0) }),
      reading({ city: 'Mumbai', avg_value: 80 }),
    ]);

    const res = await request(app).get('/api/latest');

    expect(res.body.latest).toHaveLength(2);
    const delhi = res.body.latest.find(
      (r) => r._id.city === 'Delhi' && r._id.pollutant_id === 'PM2.5'
    );
    expect(delhi.latest_value).toBe(150);
  });
});

describe('GET /api/dominant/:city', () => {
  test('returns the pollutant with the highest latest value', async () => {
    await AQISnapshot.insertMany([
      reading({ pollutant_id: 'PM2.5', avg_value: 144 }),
      reading({ pollutant_id: 'PM10', avg_value: 93 }),
      reading({ pollutant_id: 'CO', avg_value: 52 }),
    ]);

    const res = await request(app).get('/api/dominant/Delhi');
    expect(res.body.dominant._id).toBe('PM2.5');
  });

  test('returns null for a city with no data', async () => {
    const res = await request(app).get('/api/dominant/Atlantis');
    expect(res.body.dominant).toBeNull();
  });
});

describe('GET /api/history/:city/:pollutant', () => {
  test('returns readings oldest first', async () => {
    await AQISnapshot.insertMany([
      reading({ avg_value: 30, fetched_at: hoursAgo(1) }),
      reading({ avg_value: 10, fetched_at: hoursAgo(3) }),
      reading({ avg_value: 20, fetched_at: hoursAgo(2) }),
    ]);

    const res = await request(app).get('/api/history/Delhi/PM2.5?hours=24');
    expect(res.body.history.map((h) => h.avg_value)).toEqual([10, 20, 30]);
  });

  test('excludes readings outside the requested window', async () => {
    await AQISnapshot.insertMany([
      reading({ avg_value: 10, fetched_at: hoursAgo(48) }),
      reading({ avg_value: 20, fetched_at: hoursAgo(1) }),
    ]);

    const res = await request(app).get('/api/history/Delhi/PM2.5?hours=24');
    expect(res.body.history).toHaveLength(1);
    expect(res.body.history[0].avg_value).toBe(20);
  });
});