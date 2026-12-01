import assert from "node:assert/strict";
import test from "node:test";
import { latencyRows, monitoringRows } from "../src/monitoring.js";

test("monitoring discards invalid values without inventing samples", () => {
  const at = "2026-12-01T20:12:00Z";
  assert.deepEqual(monitoringRows([
    { at, cpuPct: 0 },
    { at, cpuPct: -1 },
    { at: "invalid", cpuPct: 70 },
  ], ["cpuPct"]), [{ time: Date.parse(at), cpuPct: 0 }]);
});

test("latency aligns Gatus checks and retains gaps for failed probes", () => {
  const time = Date.parse("2026-12-01T20:12:00Z");
  assert.deepEqual(latencyRows([
    { id: "home-origin", history: [{ at: "2026-12-01T20:12:01Z", durationMs: 5 }] },
    { id: "home", history: [
      { at: "2026-12-01T20:12:04Z", durationMs: 250 },
      { at: "2026-12-01T20:13:04Z", status: "down" },
    ] },
    { id: "unrelated", history: [{ at: "2026-12-01T20:12:00Z", durationMs: 10 }] },
  ]), [{ time, origin: 5, home: 250 }, { time: time + 60000, home: null }]);
});
