export const wheelIdleTime = 200;
export const wheelReleaseTime = 100;
export const wheelEdgeReleaseTime = 50;

const gestureTravel = 320;
const maximumWheelStep = 120;
const maximumReleaseSpeed = 7.2;

export function clampSearchProgress(progress) {
  return Math.max(0, Math.min(1, progress));
}

export function wheelDistance(deltaY, deltaMode, scrollHeight) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? scrollHeight : 1;
  return deltaY * unit;
}

export function searchWheelDelta(deltaY, deltaMode, viewportHeight) {
  const distance = Math.max(-maximumWheelStep, Math.min(maximumWheelStep, wheelDistance(deltaY, deltaMode, viewportHeight)));
  return -distance / gestureTravel;
}

export function dragSearchPosition(position, delta) {
  const next = position + delta;
  const edge = clampSearchProgress(next);
  const overflow = next - edge;
  const direction = Math.sign(overflow);
  const previousStretch = Math.max(0, (position - edge) * direction);
  const push = Math.abs(overflow) - previousStretch;
  if (push <= 0) return next;

  const limit = direction < 0 ? 0.10 : 0.13;
  const room = Math.max(0, limit - previousStretch);
  return edge + direction * (previousStretch + room * push / (limit + push));
}

export function sampleSearchWheelVelocity(delta, elapsed, previous) {
  const interval = elapsed < wheelReleaseTime ? Math.max(16, elapsed) : 45;
  const instant = Math.abs(delta) * 1000 / interval;
  const direction = Math.sign(delta);
  const carry = direction === Math.sign(previous) ? Math.abs(previous) * Math.exp(-elapsed / 72) : 0;
  return direction * Math.min(maximumReleaseSpeed, Math.max(instant, carry));
}

export function shouldOpenSearch(progress, wasOpen) {
  return wasOpen ? progress > 0.42 : progress >= 0.5;
}

// Velocity-driven, underdamped spring, following Motion's spring generator model.
export function createSearchSpring(from, target, velocity) {
  const decay = 17;
  const frequency = 18;
  const start = from - target;
  const coefficient = (velocity + decay * start) / frequency;
  const sineVelocity = -(frequency * start + decay * coefficient);

  return (elapsed) => {
    const time = elapsed / 1000;
    const sine = Math.sin(frequency * time);
    const cosine = Math.cos(frequency * time);
    const envelope = Math.exp(-decay * time);
    const offset = envelope * (start * cosine + coefficient * sine);
    const speed = envelope * (velocity * cosine + sineVelocity * sine);
    const done = elapsed >= 600 || (Math.abs(offset) <= 0.002 && Math.abs(speed) <= 0.04);
    return { position: done ? target : target + offset, done };
  };
}
