import * as THREE from "three";

function bakeGlass() {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 108;
  const context = canvas.getContext("2d");
  context.beginPath();
  context.roundRect(2, 2, 188, 104, 10);
  context.save();
  context.clip();
  const face = context.createLinearGradient(18, 0, 170, 108);
  face.addColorStop(0, "#39364d");
  face.addColorStop(.35, "#242630");
  face.addColorStop(.72, "#21242c");
  face.addColorStop(1, "#323944");
  context.fillStyle = face;
  context.fillRect(0, 0, 192, 108);
  const sheen = context.createRadialGradient(45, 0, 0, 45, 0, 126);
  sheen.addColorStop(0, "#b9adef51");
  sheen.addColorStop(1, "#b9adef00");
  context.fillStyle = sheen;
  context.fillRect(0, 0, 192, 108);
  context.restore();
  context.strokeStyle = "#d2c9ed73";
  context.lineWidth = 1.3;
  context.stroke();
  context.beginPath();
  context.roundRect(4, 4, 184, 100, 8);
  context.strokeStyle = "#aaa5c22b";
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createFriendBillboards(capacity) {
  const texture = bakeGlass();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  const depth = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("plateOpacity", opacity);
  geometry.setAttribute("plateDepth", depth);
  const material = new THREE.ShaderMaterial({
    uniforms: { plate: { value: texture } },
    transparent: true, side: THREE.DoubleSide, depthWrite: true,
    vertexShader: `
      attribute float plateOpacity, plateDepth;
      varying vec2 coords;
      varying float alpha, band;
      void main() {
        coords = uv;
        alpha = plateOpacity;
        band = plateDepth;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D plate;
      varying vec2 coords;
      varying float alpha, band;
      void main() {
        vec4 color = texture2D(plate, coords);
        color.a *= alpha;
        if (color.a < .02) discard;
        gl_FragColor = color;
        gl_FragDepth = band;
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = -6;
  mesh.count = 0;
  mesh.visible = false;
  const pose = new THREE.Object3D();
  const radians = Math.PI / 180;
  let count = 0;

  function add(card, band, viewWidth, viewHeight, cameraZ) {
    if (count >= capacity) return;
    const zoom = 1 - card.lift / cameraZ;
    pose.position.set((card.x - viewWidth / 2) * zoom, (viewHeight / 2 - card.y) * zoom, card.lift);
    pose.rotation.set(-card.pitch * radians, card.yaw * radians, -card.roll * radians);
    pose.scale.set(card.w * zoom, card.h * zoom, 1);
    pose.updateMatrix();
    mesh.setMatrixAt(count, pose.matrix);
    opacity.setX(count, card.opacity * (1 - card.detail));
    depth.setX(count, band);
    count++;
  }

  function flush() {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = opacity.needsUpdate = depth.needsUpdate = true;
    count = 0;
  }

  return { mesh, add, flush, dispose() { geometry.dispose(); material.dispose(); texture.dispose(); mesh.dispose(); } };
}
