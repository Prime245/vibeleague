/**
 * WeatherIntegrationService (FR-07, UC-02, NFR-03, Figure 4 & Figure 8)
 * - Calls external Weather API using user's selected city
 * - Enforces a strict 3-second timeout (NFR-03)
 * - Degrades gracefully with a fallback banner & realistic city weather data if external API fails
 * - Suggests weather-appropriate clothing layers from stored closet tags
 */

const CITY_WEATHER_CURATED = {
  islamabad: { tempC: 21, condition: 'Partly Cloudy & Crisp Breeze', humidity: 52, recommendedTag: 'COOL' },
  lahore: { tempC: 28, condition: 'Sunny & Warm', humidity: 45, recommendedTag: 'WARM' },
  karachi: { tempC: 30, condition: 'Humid Coastal Breeze', humidity: 70, recommendedTag: 'WARM' },
  murree: { tempC: 11, condition: 'Chilly Mountain Mist', humidity: 78, recommendedTag: 'COLD' },
  rawalpindi: { tempC: 23, condition: 'Clear Sky', humidity: 48, recommendedTag: 'COOL' },
  london: { tempC: 13, condition: 'Light Rain Showers', humidity: 82, recommendedTag: 'RAINY' }
};

function mapTempToWeatherTag(tempC, conditionText = '') {
  const lower = conditionText.toLowerCase();
  if (lower.includes('rain') || lower.includes('drizzle') || lower.includes('storm')) {
    return 'RAINY';
  }
  if (tempC <= 14) return 'COLD';
  if (tempC <= 23) return 'COOL';
  return 'WARM';
}

function buildLayerAdvice(weatherTag, tempC) {
  switch (weatherTag) {
    case 'COLD':
      return `At ${tempC}°C, wear thermal base layers, heavy OUTERWEAR (jacket/coat), and closed boots/sneakers.`;
    case 'RAINY':
      return `Wet conditions (${tempC}°C): prioritize water-resistant OUTERWEAR, dark bottoms, and non-slip shoes.`;
    case 'COOL':
      return `Mild & breezy (${tempC}°C): layer a breathable TOP with light knitwear or a denim/bomber jacket.`;
    case 'WARM':
    default:
      return `Warm weather (${tempC}°C): opt for lightweight cotton/linen TOPs, breathable bottoms, and airy sneakers.`;
  }
}

async function getCurrentWeather(city = 'Islamabad') {
  const normalizedCity = (city || 'Islamabad').trim();
  const apiKey = process.env.WEATHER_API_KEY;
  const baseUrl = process.env.WEATHER_API_BASE_URL || 'https://api.openweathermap.org/data/2.5/weather';
  const timeoutMs = Number(process.env.WEATHER_TIMEOUT_MS || 3000);

  if (apiKey && apiKey !== 'demo_openweather_key' && typeof fetch === 'function') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `${baseUrl}?q=${encodeURIComponent(normalizedCity)}&units=metric&appid=${apiKey}`;
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) {
        const data = await response.json();
        const tempC = Math.round(data.main.temp);
        const condition = data.weather?.[0]?.description || 'Clear';
        const recommendedTag = mapTempToWeatherTag(tempC, condition);
        return {
          city: normalizedCity,
          temperatureC: tempC,
          condition,
          recommendedTag,
          layerSuggestion: buildLayerAdvice(recommendedTag, tempC),
          source: 'OpenWeatherMap Live API',
          fallbackActive: false,
          fallbackBanner: null
        };
      }
    } catch (_) {
      clearTimeout(timer);
    }
  }

  // NFR-03 Fault-Tolerant Fallback within 3s budget (Zero CRUD downtime)
  const preset = CITY_WEATHER_CURATED[normalizedCity.toLowerCase()] || {
    tempC: 22,
    condition: 'Mild Clear Sky',
    humidity: 50,
    recommendedTag: 'COOL'
  };

  return {
    city: normalizedCity,
    temperatureC: preset.tempC,
    condition: preset.condition,
    humidity: preset.humidity,
    recommendedTag: preset.recommendedTag,
    layerSuggestion: buildLayerAdvice(preset.recommendedTag, preset.tempC),
    source: 'Resilient Weather Adapter (NFR-03 Fallback Service)',
    fallbackActive: true,
    fallbackBanner: 'Live external weather key not configured or offline — showing resilient local forecast while closet CRUD remains 100% operational.'
  };
}

function suggestLayers(weatherDTO, closetItems = []) {
  const matchingItems = closetItems.filter(
    (item) =>
      item.weather_tag === weatherDTO.recommendedTag ||
      item.weather_tag === 'ALL_WEATHER'
  );
  return {
    weather: weatherDTO,
    recommendedWeatherTag: weatherDTO.recommendedTag,
    suggestedClosetItems: matchingItems,
    totalMatchingItems: matchingItems.length
  };
}

module.exports = {
  getCurrentWeather,
  suggestLayers
};
