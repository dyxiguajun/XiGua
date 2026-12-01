"""Rate samples from the NAS default interface, using read-only Linux counters."""

from collections import deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from time import monotonic


MAX_SAMPLES = 90
MAX_AGE = timedelta(minutes=30)


def default_interface(routes):
    candidates = []
    for row in routes.splitlines()[1:]:
        fields = row.split()
        if len(fields) < 8 or fields[1] != "00000000" or fields[7] != "00000000":
            continue
        try:
            if int(fields[3], 16) & 1:
                candidates.append((int(fields[6]), fields[0]))
        except ValueError:
            continue
    return min(candidates)[1] if candidates else None


def counters(table, interface):
    for row in table.splitlines()[2:]:
        name, _, values = row.partition(":")
        fields = values.split()
        if name.strip() != interface or len(fields) < 16:
            continue
        try:
            rx, tx = int(fields[0]), int(fields[8])
        except ValueError:
            return None
        return (rx, tx) if min(rx, tx) >= 0 else None
    return None


class NetworkTimeline:
    def __init__(self, device_table=None, route_table=None, interface=None):
        self.device_table = Path(device_table) if device_table else None
        self.route_table = Path(route_table) if route_table else None
        self.interface = interface or None
        self.previous = None
        self.samples = deque(maxlen=MAX_SAMPLES)
        self.snapshot = {"interface": None, "history": []}

    def sample(self, now=None, tick=None):
        if not self.device_table:
            return
        now = now if now is not None else datetime.now(timezone.utc)
        tick = tick if tick is not None else monotonic()
        interface = self.interface
        try:
            if not interface and self.route_table:
                interface = default_interface(self.route_table.read_text())
            totals = counters(self.device_table.read_text(), interface) if interface else None
        except (OSError, ValueError):
            totals = None

        previous = self.previous
        self.previous = (interface, tick, *totals) if totals is not None else None
        if self.snapshot["interface"] != interface:
            self.samples.clear()
        if previous and totals is not None and previous[0] == interface:
            duration = tick - previous[1]
            rx, tx = totals[0] - previous[2], totals[1] - previous[3]
            if 0 < duration <= 90 and min(rx, tx) >= 0:
                self.samples.append((now, {
                    "at": now.isoformat(), "rxBps": round(rx / duration), "txBps": round(tx / duration),
                }))

        while self.samples and now - self.samples[0][0] > MAX_AGE:
            self.samples.popleft()
        self.snapshot = {"interface": interface, "history": [row for _, row in self.samples]}
