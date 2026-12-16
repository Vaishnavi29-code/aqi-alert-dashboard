// Never send real emails from tests (also avoids loading emailer.js at all)
jest.mock('../emailer', () => ({ sendAlertEmail: jest.fn() }));

const db = require('./db');
const AQISnapshot = require('../models/AQISnapshot');
const User = require('../models/User');
const { shouldAlert, checkAllUsers } = require('../alertEngine');

beforeAll(db.connect);
afterEach(db.clear);
afterAll(db.close);

// values are listed oldest -> newest; the last one is the most recent reading
const addReadings = (values, city = 'Delhi', pollutant = 'PM2.5') =>
  AQISnapshot.insertMany(
    values.map((v, i) => ({
      state: 'Delhi',
      city,
      station: 'ITO',
      pollutant_id: pollutant,
      avg_value: v,
      fetched_at: new Date(Date.now() - (values.length - i) * 60 * 60 * 1000),
    }))
  );

describe('shouldAlert', () => {
  test('does not alert with fewer than 3 readings', async () => {
    await addReadings([200, 200]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
    expect(result.reason).toBe('not_enough_data');
  });

  test('alerts when the last 3 readings all exceed the threshold', async () => {
    await addReadings([150, 160, 170]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(true);
    expect(result.latest_value).toBe(170);
  });

  test('does not alert if one of the last 3 readings is below the threshold', async () => {
    await addReadings([150, 50, 170]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
    expect(result.reason).toBe('below_threshold');
  });

  test('only the 3 most recent readings count', async () => {
    await addReadings([500, 500, 50, 50, 50]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
  });

  test('a reading equal to the threshold does not count as exceeding it', async () => {
    await addReadings([100, 100, 100]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
  });

  test("ignores other cities' readings", async () => {
    await addReadings([50, 50, 50], 'Delhi');
    await addReadings([400, 400, 400], 'Mumbai');
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
  });
});

describe('checkAllUsers', () => {
  test('alerts only the users whose threshold is exceeded', async () => {
    await addReadings([150, 160, 170]);
    await User.create([
      { email: 'low@test.com', city: 'Delhi', threshold: 50 },
      { email: 'high@test.com', city: 'Delhi', threshold: 500 },
    ]);

    const alerts = await checkAllUsers();

    expect(alerts).toHaveLength(1);
    expect(alerts[0].user.email).toBe('low@test.com');
  });
});