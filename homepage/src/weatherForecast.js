const HOUR = 3600;

export function readHourlyForecast({ hourly, timezone } = {}) {
  const times = hourly?.time;
  if (typeof timezone !== "string" || !Array.isArray(times) || !times.length ||
    !times.every((time, i) => Number.isSafeInteger(time) && (i === 0 || time - times[i - 1] === HOUR))) return null;

  let date, time, shortDate;
  try {
    date = new Intl.DateTimeFormat("zh-CN", { timeZone: timezone, year: "numeric", month: "numeric", day: "numeric" });
    time = new Intl.DateTimeFormat("zh-CN", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    shortDate = new Intl.DateTimeFormat("zh-CN", { timeZone: timezone, month: "numeric", day: "numeric" });
  } catch {
    return null;
  }

  const points = times.map((seconds, i) => {
    const rain = hourly.rain?.[i];
    const showers = hourly.showers?.[i];
    const probability = hourly.precipitation_probability?.[i];
    const stamp = seconds * 1000;
    return {
      stamp,
      date: date.format(stamp - 1),
      shortDate: shortDate.format(stamp - 1),
      dayEnds: date.format(stamp - 1) !== date.format(stamp),
      hour: time.format(stamp),
      temperature: Number.isFinite(hourly.temperature_2m?.[i]) ? hourly.temperature_2m[i] : null,
      probability: Number.isFinite(probability) && probability >= 0 && probability <= 100 ? probability : null,
      rainfall: Number.isFinite(rain) && rain >= 0 && Number.isFinite(showers) && showers >= 0 ? rain + showers : null,
    };
  });

  return { points, localDate: stamp => date.format(stamp) };
}

export function forecastWindow(forecast, now, todayOnly) {
  if (!forecast) return [];
  const today = forecast.localDate(now);
  return forecast.points
    .filter(point => point.stamp > now && (!todayOnly || point.date === today))
    .slice(0, 24);
}
