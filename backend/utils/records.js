// Convert raw CPCB records into our schema shape, dropping unusable ones
function cleanRecords(records) {
  return records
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
    // CPCB sometimes sends "NA" or blanks, which become NaN
    .filter((d) => !isNaN(d.avg_value));
}

// A reading is uniquely identified by station + pollutant + CPCB's own timestamp
function recordKey(d) {
  return `${d.station}|${d.pollutant_id}|${d.last_update}`;
}

// Drop readings we've already stored
function removeDuplicates(docs, existingRecords) {
  const seen = new Set(existingRecords.map(recordKey));
  return docs.filter((d) => !seen.has(recordKey(d)));
}

module.exports = { cleanRecords, removeDuplicates, recordKey };