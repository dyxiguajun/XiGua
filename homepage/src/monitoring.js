const minute = 60_000;

export function monitoringRows(samples, keys) {
  if (!Array.isArray(samples)) return [];
  return samples.flatMap(sample => {
    const time = Date.parse(sample?.at);
    const values = keys.filter(key => Number.isFinite(sample?.[key]) && sample[key] >= 0);
    return Number.isFinite(time) && values.length
      ? [{ time, ...Object.fromEntries(values.map(key => [key, sample[key]])) }]
      : [];
  }).sort((left, right) => left.time - right.time);
}

export function latencyRows(services) {
  if (!Array.isArray(services)) return [];
  const buckets = new Map();
  for (const [id, key] of [["home-origin", "origin"], ["home", "home"]]) {
    const history = services.find(service => service.id === id)?.history;
    for (const point of history ?? []) {
      const actual = Date.parse(point.at);
      if (!Number.isFinite(actual)) continue;
      const time = Math.round(actual / minute) * minute;
      const bucket = buckets.get(time) ?? { time };
      bucket[key] = Number.isFinite(point.durationMs) && point.durationMs >= 0 ? point.durationMs : null;
      buckets.set(time, bucket);
    }
  }
  const rows = [...buckets.values()];
  return rows.some(row => Number.isFinite(row.origin) || Number.isFinite(row.home))
    ? rows.sort((left, right) => left.time - right.time)
    : [];
}
