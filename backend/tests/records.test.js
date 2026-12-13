const { cleanRecords, removeDuplicates } = require('../utils/records');

const raw = (overrides = {}) => ({
  country: 'India',
  state: 'Delhi',
  city: 'Delhi',
  station: 'ITO, Delhi',
  latitude: '28.63',
  longitude: '77.24',
  pollutant_id: 'PM2.5',
  min_value: '80',
  max_value: '120',
  avg_value: '100',
  last_update: '13-12-2026 14:00:00',
  ...overrides,
});

describe('cleanRecords', () => {
  test('converts numeric strings from CPCB into real numbers', () => {
    const [doc] = cleanRecords([raw()]);
    expect(doc.avg_value).toBe(100);
    expect(doc.min_value).toBe(80);
    expect(doc.max_value).toBe(120);
  });

  test('drops records where avg_value is "NA"', () => {
    expect(cleanRecords([raw({ avg_value: 'NA' })])).toHaveLength(0);
  });

  test('drops records where avg_value is missing', () => {
    expect(cleanRecords([raw({ avg_value: undefined })])).toHaveLength(0);
  });

  test('keeps valid records and drops only the invalid ones', () => {
    const result = cleanRecords([
      raw(),
      raw({ avg_value: 'NA' }),
      raw({ pollutant_id: 'PM10', avg_value: '90' }),
    ]);
    expect(result).toHaveLength(2);
  });
});

describe('removeDuplicates', () => {
  const doc = (overrides) => cleanRecords([raw(overrides)])[0];
  const stored = (overrides = {}) => ({
    station: 'ITO, Delhi',
    pollutant_id: 'PM2.5',
    last_update: '13-12-2026 14:00:00',
    ...overrides,
  });

  test('removes a reading that is already stored', () => {
    expect(removeDuplicates([doc()], [stored()])).toHaveLength(0);
  });

  test('keeps a newer hour for the same station and pollutant', () => {
    const docs = [doc({ last_update: '13-12-2026 15:00:00' })];
    expect(removeDuplicates(docs, [stored()])).toHaveLength(1);
  });

  test('keeps a different pollutant from the same station and hour', () => {
    const docs = [doc({ pollutant_id: 'PM10' })];
    expect(removeDuplicates(docs, [stored()])).toHaveLength(1);
  });

  test('keeps everything when nothing is stored yet', () => {
    const docs = [doc(), doc({ pollutant_id: 'PM10' })];
    expect(removeDuplicates(docs, [])).toHaveLength(2);
  });
});