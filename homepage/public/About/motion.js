export const MAX_SHARD_FLIGHT_SPEED = 1.09;

export function randomFlightTiming() {
  return { delay: Math.random() * .064, speed: .91 + Math.random() * (MAX_SHARD_FLIGHT_SPEED - .91) };
}

export function stepSpring(state, target, dt, stiffness = 170, damping = 19) {
  const steps = Math.max(1, Math.ceil(dt * 120));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    state.velocity += (stiffness * (target - state.value) - damping * state.velocity) * step;
    state.value += state.velocity * step;
  }
  return state.value;
}
