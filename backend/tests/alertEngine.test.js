jest.mock('../emailer', () => ({ sendAlertEmail: jest.fn() }));

const db = require('./db');
const AQISnapshot = require('../models/AQISnapshot');
const User = require('../models/User');
const { sendAlertEmail } = require('../emailer');
const { shouldAlert, checkAllUsers, runAlertCycle } = require('../alertEngine');

beforeAll(db.connect);
beforeEach(() => {
  jest.clearAllMocks();
  sendAlertEmail.mockResolvedValue(true);
});
afterEach(db.clear);
afterAll(db.close);

const HOUR = 60 * 60 * 1000;

// One station, one reading per hour. Values are oldest -> newest.
const addReadings = (values, city = 'Delhi', pollutant = 'PM2.5') =>
  AQISnapshot.insertMany(
    values.map((v, i) => ({
      state: 'Delhi',
      city,
      station: 'ITO',
      pollutant_id: pollutant,
      avg_value: v,
      last_update: `hour-${i}`,
      fetched_at: new Date(Date.now() - (values.length - i) * HOUR),
    }))
  );

describe('shouldAlert', () => {
  test('does not alert with fewer than 3 hourly readings', async () => {
    await addReadings([200, 200]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
    expect(result.reason).toBe('not_enough_data');
  });

  test('alerts when the last 3 hours all exceed the threshold', async () => {
    await addReadings([150, 160, 170]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(true);
    expect(result.latest_value).toBe(170);
  });

  test('does not alert if one of the last 3 hours is below the threshold', async () => {
    await addReadings([150, 50, 170]);
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
    expect(result.reason).toBe('below_threshold');
  });

  test('only the 3 most recent hours count', async () => {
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

  test('several stations in the same hour count as one reading', async () => {
    const fetchedAt = new Date();
    await AQISnapshot.insertMany(
      ['A', 'B', 'C'].map((station) => ({
        state: 'Delhi',
        city: 'Delhi',
        station,
        pollutant_id: 'PM2.5',
        avg_value: 200,
        last_update: '13-12-2026 14:00:00',
        fetched_at: fetchedAt,
      }))
    );
    const result = await shouldAlert('Delhi', 'PM2.5', 100);
    expect(result.alert).toBe(false);
    expect(result.reason).toBe('not_enough_data');
  });

  test('averages all stations within each hour', async () => {
    const docs = [];
    for (let h = 0; h < 3; h++) {
      for (const [station, v] of [['A', 100], ['B', 200]]) {
        docs.push({
          state: 'Delhi',
          city: 'Delhi',
          station,
          pollutant_id: 'PM2.5',
          avg_value: v,
          last_update: `hour-${h}`,
          fetched_at: new Date(Date.now() - (3 - h) * HOUR),
        });
      }
    }
    await AQISnapshot.insertMany(docs);
    const result = await shouldAlert('Delhi', 'PM2.5', 120);
    expect(result.alert).toBe(true);
    expect(result.latest_value).toBe(150);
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

describe('runAlertCycle', () => {
  const setup = async (userOverrides = {}) => {
    await addReadings([150, 160, 170]);
    return User.create({ email: 'a@test.com', city: 'Delhi', threshold: 50, ...userOverrides });
  };

  test('sends an email and records when the user was alerted', async () => {
    await setup();
    const sent = await runAlertCycle();
    expect(sent).toBe(1);
    expect(sendAlertEmail).toHaveBeenCalledTimes(1);
    const user = await User.findOne({ email: 'a@test.com' });
    expect(user.last_alerted_at).toBeInstanceOf(Date);
  });

  test('does not email again during the cooldown', async () => {
    await setup({ last_alerted_at: new Date(Date.now() - 2 * HOUR) });
    expect(await runAlertCycle()).toBe(0);
    expect(sendAlertEmail).not.toHaveBeenCalled();
  });

  test('emails again once the cooldown has passed', async () => {
    await setup({ last_alerted_at: new Date(Date.now() - 25 * HOUR) });
    expect(await runAlertCycle()).toBe(1);
  });

  test('does not start the cooldown when sending fails', async () => {
    await setup();
    sendAlertEmail.mockResolvedValue(false);
    expect(await runAlertCycle()).toBe(0);
    const user = await User.findOne({ email: 'a@test.com' });
    expect(user.last_alerted_at).toBeNull();
  });
});