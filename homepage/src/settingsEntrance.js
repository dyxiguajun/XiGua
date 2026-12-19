const startX = 430;
const targetDuration = 180;
const simulationDuration = 650;
const playbackDuration = 1125;
const rowDelay = 45;
const mass = 1;
const stiffness = 810;
const damping = 30;
const stepMs = 1;

function targetAt(time) {
  const remaining = Math.max(0, 1 - time / targetDuration);
  return startX * remaining ** 2;
}

function acceleration(target, position, velocity) {
  return (stiffness * (target - position) - damping * velocity) / mass;
}

function sampleFollowThrough() {
  let position = startX;
  let velocity = 0;
  let time = 0;
  const dt = stepMs / 1000;
  const samples = [{ time, position }];

  while (time < simulationDuration || Math.abs(position) > 0.05 || Math.abs(velocity) > 1) {
    // Integrate both position and velocity using the target at the step midpoint.
    const midpointX = position + velocity * dt / 2;
    const midpointV = velocity + acceleration(targetAt(time), position, velocity) * dt / 2;
    position += midpointV * dt;
    velocity += acceleration(targetAt(time + stepMs / 2), midpointX, midpointV) * dt;
    time += stepMs;
    if (time % 4 === 0) samples.push({ time, position });
  }

  if (samples.at(-1).time === time) samples.pop();
  samples.push({ time, position: 0 });
  return {
    duration: playbackDuration * time / simulationDuration,
    samples: samples.map(sample => ({
      offset: sample.time / time,
      position: sample.position,
    })),
  };
}

let followThrough;
let defaultWave;

function createWave(distance) {
  followThrough ??= sampleFollowThrough();
  const scale = distance / startX;
  return {
    duration: followThrough.duration,
    keyframes: followThrough.samples.map(({ offset, position }) => ({
      offset,
      transform: `translateX(${position * scale}px)`,
    })),
  };
}

function animateRow(row, delay, { keyframes, duration }) {
  return row.animate(keyframes, {
    id: "settings-row-spring",
    duration,
    delay,
    fill: "backwards",
  });
}

export function playSettingsRow(row, delay = 0) {
  return animateRow(row, delay, defaultWave ??= createWave(startX));
}

export function playSettingsRows(surface, { distance = startX } = {}) {
  const wave = distance === startX ? (defaultWave ??= createWave(startX)) : createWave(distance);
  const seen = new WeakSet();
  const active = new Map();
  let nextStartAt = 0;

  function playNewRows() {
    for (const [row, movement] of active) {
      if (!surface.contains(row)) {
        movement.cancel();
        active.delete(row);
      }
    }
    const rows = [...surface.querySelectorAll("[data-settings-motion-row]")].filter(row => {
      const wave = row.closest("[data-settings-row-wave]");
      return !seen.has(row) && (!wave || wave === surface);
    });
    if (!rows.length) return;
    const now = performance.now();
    const initialDelay = Math.max(0, nextStartAt - now);
    nextStartAt = now + initialDelay + rows.length * rowDelay;
    rows.forEach((row, index) => {
      seen.add(row);
      const delay = initialDelay + index * rowDelay;
      const movement = animateRow(row, delay, wave);
      active.set(row, movement);
      movement.onfinish = () => {
        movement.cancel();
        active.delete(row);
      };
    });
  }

  const observer = new MutationObserver(playNewRows);
  observer.observe(surface, { childList: true, subtree: true });
  playNewRows();

  return {
    finish() {
      nextStartAt = 0;
      for (const movement of active.values()) movement.finish();
    },
    pause() {
      observer.disconnect();
      for (const movement of active.values()) movement.pause();
    },
    cancel() {
      observer.disconnect();
      for (const movement of active.values()) movement.cancel();
      active.clear();
    },
  };
}
