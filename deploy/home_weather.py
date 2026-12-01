"""Server-side city weather for the homepage, cached with a stale fallback."""

import json
import math
import os
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone


API = "https://api.open-meteo.com/v1/forecast"
FIELDS = "temperature_2m,weather_code,is_day"
REFRESH_SECONDS = 600
TIMEOUT = 5
MAX_BODY = 64 * 1024


def read_config(value):
    if not value:
        return None
    try:
        config = json.loads(value)
        label = config["label"]
        latitude = float(config["latitude"])
        longitude = float(config["longitude"])
    except (KeyError, TypeError, ValueError):
        raise ValueError("Configure XIGUA_HOME_WEATHER as JSON with label, latitude and longitude.") from None
    if not isinstance(label, str) or not 0 < len(label) <= 80:
        raise ValueError("Configure XIGUA_HOME_WEATHER as JSON with label, latitude and longitude.")
    if not (math.isfinite(latitude) and -90 <= latitude <= 90) or not (math.isfinite(longitude) and -180 <= longitude <= 180):
        raise ValueError("Configure XIGUA_HOME_WEATHER as JSON with label, latitude and longitude.")
    return {"label": label, "latitude": latitude, "longitude": longitude}


def fetch_current(config):
    query = urllib.parse.urlencode({
        "latitude": config["latitude"],
        "longitude": config["longitude"],
        "current": FIELDS,
    })
    with urllib.request.urlopen(f"{API}?{query}", timeout=TIMEOUT) as response:
        current = json.loads(response.read(MAX_BODY))["current"]
    temperature = current.get("temperature_2m")
    code = current.get("weather_code")
    day = current.get("is_day")
    if type(temperature) not in (int, float) or type(code) is not int or day not in (0, 1):
        raise ValueError("Unexpected weather response.")
    return {
        "label": config["label"],
        "temperature_2m": temperature,
        "weather_code": code,
        "is_day": day,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }


class HomeWeather:
    def __init__(self, config):
        self.config = config
        self.current = None

    def start(self):
        if self.config:
            threading.Thread(target=self.refresh, name="home-weather", daemon=True).start()

    def refresh(self):
        while True:
            try:
                self.current = fetch_current(self.config)
            except (OSError, ValueError, KeyError):
                pass  # Keep serving the last good reading.
            time.sleep(REFRESH_SECONDS)

    def read(self):
        return self.current
