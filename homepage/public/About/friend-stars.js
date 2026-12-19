import * as THREE from "three";

export function createFriendStars() {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const tones = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 1.8 + .025;
    positions.set([Math.cos(angle) * radius, Math.sin(angle) * radius, Math.random()], i * 3);
    tones[i] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("tone", new THREE.BufferAttribute(tones, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      clock: { value: 0 }, advance: { value: 0 }, rush: { value: 0 },
      intensity: { value: 0 }, aspect: { value: 1 }, resolution: { value: 1 },
      pan: { value: new THREE.Vector2() },
    },
    vertexShader: `
      uniform float clock, advance, rush, intensity, aspect, resolution;
      uniform vec2 pan;
      attribute float tone;
      varying vec2 direction;
      varying float streak, light, tint;
      void main() {
        float depth = fract(position.z - advance * (.78 + .44 * tone));
        float phase = clock * (.58 + tone * .26) + tone * 46.;
        vec2 drift = vec2(sin(phase), cos(phase * .79 + position.z * 6.28));
        vec2 local = mod(position.xy + drift * (.018 + tone * .026)
          + pan * (.27 + .58 * (1. - depth)) + 1.9, 3.8) - 1.9;
        vec2 projected = local / (.35 + depth * 2.65);
        projected.x /= max(1., aspect);
        direction = normalize(projected + vec2(.0001));
        streak = rush * (1. - depth) * (.7 + tone * .3);
        light = intensity * (.27 + .73 * tone)
          * smoothstep(0., .10, depth) * (1. - smoothstep(.62, 1., depth))
          * (.77 + .23 * sin(phase * 1.4));
        tint = tone;
        gl_Position = vec4(projected, .95, 1.);
        gl_PointSize = resolution * (3. + 5.25 * (1. - depth) * tone + streak * 26.);
      }
    `,
    fragmentShader: `
      varying vec2 direction;
      varying float streak, light, tint;
      void main() {
        vec2 p = gl_PointCoord - .5;
        vec2 axis = vec2(direction.x, -direction.y);
        float along = dot(p, axis);
        float across = dot(p, vec2(-axis.y, axis.x));
        float core = exp(-along * along * 39. - across * across * mix(39., 190., streak));
        float radius = length(p);
        float halo = exp(-radius * radius * 11.) * smoothstep(.54, .94, tint) * (1. - streak);
        float edges = 1. - smoothstep(.27, .5, radius);
        vec3 color = mix(vec3(.49, .63, 1.), vec3(.91, 1., .70), smoothstep(.36, .96, tint));
        gl_FragColor = vec4(color, (core * .74 + halo * .38) * edges * light);
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -10;

  function update(state, aspect, resolution) {
    points.visible = Boolean(state && state.opacity > .005);
    if (!points.visible) return;
    const { uniforms } = material;
    uniforms.clock.value = state.time;
    uniforms.advance.value = state.time * .047 + state.flight * .72;
    uniforms.rush.value = state.rush;
    uniforms.intensity.value = state.opacity;
    uniforms.aspect.value = aspect;
    uniforms.resolution.value = resolution;
    uniforms.pan.value.set(state.panX, state.panY);
  }

  return { points, update, dispose() { geometry.dispose(); material.dispose(); } };
}
