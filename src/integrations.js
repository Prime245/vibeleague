const { Worker } = require("node:worker_threads");
const path = require("node:path");
let worker,
  serial = 0;
const jobs = new Map();
function proof(bytes) {
  if (!worker) {
    worker = new Worker(path.join(__dirname, "worker.js"));
    worker.on("message", ({ key, result }) => {
      jobs.get(key)?.(result);
      jobs.delete(key);
    });
    worker.on("error", () => {
      worker = null;
      for (const done of jobs.values()) done(null);
      jobs.clear();
    });
  }
  return new Promise((resolve) => {
    const key = ++serial;
    const timer = setTimeout(() => {
      jobs.delete(key);
      resolve(null);
    }, 30000);
    jobs.set(key, (r) => {
      clearTimeout(timer);
      resolve(r);
    });
    worker.postMessage({ key, bytes });
  });
}
const conditions = new Map();
const pending = new Map();
// Return the fallback within 3 s. A slow background load may populate the cache for retry.
function weather(city) {
  if (!pending.has(city))
    pending.set(
      city,
      loadWeather(city).finally(() => pending.delete(city)),
    );
  return Promise.race([
    pending.get(city),
    new Promise((resolve) => {
      const timeout = setTimeout(() => resolve({ offline: true, city }), 2950);
      timeout.unref();
    }),
  ]);
}
async function loadWeather(city) {
  const key = city.trim().toLowerCase();
  const cached = conditions.get(key);
  if (cached?.until > Date.now()) return cached.result;
  const signal = AbortSignal.timeout(12000);
  try {
    const { results } =
      key === "islamabad"
        ? {
            results: [
              {
                latitude: 33.72148,
                longitude: 73.04329,
                name: "Islamabad",
                country: "Pakistan",
              },
            ],
          }
        : await (
            await fetch(
              "https://geocoding-api.open-meteo.com/v1/search?count=1&name=" +
                encodeURIComponent(city),
              { signal },
            )
          ).json();
    const { latitude, longitude, name, country } = results[0];
    const { current: c } = await (
      await fetch(
        "https://api.open-meteo.com/v1/forecast?latitude=" +
          latitude +
          "&longitude=" +
          longitude +
          "&current=temperature_2m,weather_code",
        { signal },
      )
    ).json();
    const t = c.temperature_2m,
      w = c.weather_code;
    const condition =
      w >= 95
        ? "Thunderstorms"
        : w >= 85
          ? "Snow"
          : w >= 80
            ? "Showers"
            : w >= 71
              ? "Snow"
              : w >= 51
                ? "Rain"
                : w >= 45
                  ? "Fog"
                  : w === 3
                    ? "Overcast"
                    : w
                      ? "Partly cloudy"
                      : "Clear";
    const result = {
      city: name + ", " + country,
      t,
      condition,
      tag:
        (w >= 71 && w <= 77) || w === 85 || w === 86
          ? "COLD"
          : w >= 51
            ? "RAINY"
            : t < 15
              ? "COLD"
              : t < 24
                ? "COOL"
                : "WARM",
    };
    if (conditions.size >= 100) conditions.clear();
    conditions.set(key, { result, until: Date.now() + 600000 });
    return result;
  } catch {
    return { offline: true, city };
  }
}
async function assist(type, items, topic) {
  const style = !!items;
  const fallback = style
    ? {
        tip:
          "Try " +
          items.map((x) => x.name).join(" with ") +
          ". " +
          (items.some((x) => x.category === "SHOES")
            ? "Repeat the shoe color in a small accessory."
            : "Add neutral shoes to balance the look."),
      }
    : type === "FITNESS"
      ? {
          title: "The daily mile",
          completion_rules:
            "Walk or run one mile on three different days. Log each date and time.",
        }
      : {
          title: "Two-tone remix",
          completion_rules:
            "Combine two colors using at least two closet items. Upload a flat lay.",
        };
  if (process.env.AI_API_KEY)
    try {
      const res = await fetch(
        process.env.AI_URL || "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + process.env.AI_API_KEY,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(3000),
          body: JSON.stringify({
            model: process.env.AI_MODEL || "gpt-4o-mini",
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  "Only discuss clothes or moderate exercise. Never judge bodies or award points. Return JSON. " +
                  (style
                    ? "Give a short styling tip for these clothes in key tip."
                    : "Draft a safe weekly " +
                      type +
                      " challenge. Keys title (under 50 chars), completion_rules (under 300 chars)."),
              },
              { role: "user", content: JSON.stringify(items || topic || type) },
            ],
          }),
        },
      );
      const data = JSON.parse((await res.json()).choices[0].message.content);
      if (
        Object.keys(fallback).every(
          (k) => typeof data[k] === "string" && data[k].trim(),
        )
      )
        return { ...data, source: "AI suggestion" };
    } catch {}
  return { ...fallback, source: "AI unavailable • Local suggestion" };
}
module.exports = { weather, assist, proof };
