from datetime import datetime, timedelta, timezone

from deploy.home_network import NetworkTimeline, default_interface


ROUTES = """Iface Destination Gateway Flags RefCnt Use Metric Mask
eth0 00000000 A0A0A0A0 0003 0 0 100 00000000
bond0 00000000 A0A0A0A0 0003 0 0 25 00000000
docker0 00000000 A0A0A0A0 0000 0 0 0 00000000
"""


def table(received, sent):
    return (
        "Inter-| Receive | Transmit\n face | bytes packets | bytes packets\n"
        "lo: 90000 0 0 0 0 0 0 0 90000 0 0 0 0 0 0 0\n"
        f"bond0: {received} 0 0 0 0 0 0 0 {sent} 0 0 0 0 0 0 0\n"
    )


def test_host_rates_use_default_route_and_skip_resets(tmp_path):
    route = tmp_path / "route"
    device = tmp_path / "dev"
    route.write_text(ROUTES)
    monitor = NetworkTimeline(device, route)
    now = datetime(2026, 12, 1, tzinfo=timezone.utc)

    assert default_interface(ROUTES) == "bond0"
    device.write_text(table(1000, 5000))
    monitor.sample(now, 100)
    assert monitor.snapshot == {"interface": "bond0", "history": []}

    device.write_text(table(1400, 7000))
    monitor.sample(now + timedelta(seconds=20), 120)
    assert monitor.snapshot["history"] == [
        {"at": (now + timedelta(seconds=20)).isoformat(), "rxBps": 20, "txBps": 100},
    ]

    device.write_text(table(250, 300))
    monitor.sample(now + timedelta(seconds=40), 140)
    assert len(monitor.snapshot["history"]) == 1
    monitor.sample(now + timedelta(minutes=31), 31 * 60 + 100)
    assert monitor.snapshot["history"] == []
