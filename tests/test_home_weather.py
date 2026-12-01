import base64
import io
import json
import threading
import urllib.request
from http.client import HTTPConnection

import pytest

from deploy.home_auth import HomeAuth, password_digest
from deploy.home_weather import HomeWeather, fetch_current, read_config


CONFIG = {"label": "科瓦利斯", "latitude": 44.56457, "longitude": -123.26204}
PASSWORD = "local test password"


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, limit=-1):
        return self.payload


def test_read_config_accepts_valid_json_and_rejects_bad_values():
    assert read_config("") is None
    assert read_config(None) is None
    assert read_config(json.dumps(CONFIG)) == CONFIG
    for bad in (
        "not json",
        json.dumps({"label": "科瓦利斯"}),
        json.dumps({**CONFIG, "label": ""}),
        json.dumps({**CONFIG, "label": 3}),
        json.dumps({**CONFIG, "latitude": 91}),
        json.dumps({**CONFIG, "longitude": -181}),
        json.dumps({**CONFIG, "latitude": "north"}),
    ):
        with pytest.raises(ValueError):
            read_config(bad)


def test_fetch_current_maps_the_upstream_payload(monkeypatch):
    seen = {}

    def fake_urlopen(url, timeout):
        seen["url"] = url
        seen["timeout"] = timeout
        return FakeResponse(json.dumps({"current": {"temperature_2m": 10.1, "weather_code": 1, "is_day": 1}}))

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    current = fetch_current(CONFIG)
    assert current["label"] == "科瓦利斯"
    assert current["temperature_2m"] == 10.1
    assert current["weather_code"] == 1
    assert current["is_day"] == 1
    assert current["updatedAt"]
    assert "latitude=44.56457" in seen["url"] and "longitude=-123.26204" in seen["url"]
    assert seen["timeout"] > 0


@pytest.mark.parametrize("current", [
    {"temperature_2m": "10.1", "weather_code": 1, "is_day": 1},
    {"temperature_2m": 10.1, "weather_code": "1", "is_day": 1},
    {"temperature_2m": 10.1, "weather_code": 1, "is_day": 2},
    {"weather_code": 1, "is_day": 1},
])
def test_fetch_current_rejects_unexpected_payloads(monkeypatch, current):
    monkeypatch.setattr(urllib.request, "urlopen", lambda url, timeout: FakeResponse(json.dumps({"current": current})))
    with pytest.raises(ValueError):
        fetch_current(CONFIG)


@pytest.fixture()
def service(monkeypatch):
    salt = b"0123456789abcdef"
    digest = password_digest(PASSWORD, salt)
    encoded_hash = ":".join(base64.b64encode(value).decode() for value in (salt, digest))
    monkeypatch.setenv("XIGUA_HOME_AUTH_ORIGIN", "https://home.example.test")
    monkeypatch.setenv("XIGUA_HOME_ADMIN_USERNAME", "admin")
    monkeypatch.setenv("XIGUA_HOME_ADMIN_HASH", encoded_hash)
    monkeypatch.setenv("XIGUA_HOME_WEATHER", json.dumps(CONFIG))
    with HomeAuth(("127.0.0.1", 0)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def get(service, endpoint):
    client = HTTPConnection("127.0.0.1", service.server_port, timeout=3)
    try:
        client.request("GET", endpoint)
        response = client.getresponse()
        payload = response.read()
        return response.status, json.loads(payload) if payload else None
    finally:
        client.close()


def test_weather_endpoint_reports_unavailable_until_the_first_reading(service):
    assert service.weather.config == CONFIG
    assert get(service, "/api/weather") == (503, {"error": "unavailable"})

    service.weather.current = {"label": "科瓦利斯", "temperature_2m": 10.1, "weather_code": 1, "is_day": 1}
    status, payload = get(service, "/api/weather")
    assert status == 200
    assert payload["temperature_2m"] == 10.1
    assert payload["label"] == "科瓦利斯"


def test_weather_keeps_the_last_good_reading(monkeypatch):
    weather = HomeWeather(CONFIG)
    good = {"label": "科瓦利斯", "temperature_2m": 10.1, "weather_code": 1, "is_day": 1}
    monkeypatch.setattr("deploy.home_weather.fetch_current", lambda config: good)
    monkeypatch.setattr("deploy.home_weather.time.sleep", lambda seconds: (_ for _ in ()).throw(StopIteration))
    with pytest.raises(StopIteration):
        weather.refresh()
    assert weather.read() == good

    def failing(config):
        raise OSError("network down")

    monkeypatch.setattr("deploy.home_weather.fetch_current", failing)
    with pytest.raises(StopIteration):
        weather.refresh()
    assert weather.read() == good
