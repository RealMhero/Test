import * as THREE from 'three';
import { EnvironmentMaterialSet } from './textures';

export interface Landmark {
  id: string;
  nameTh: string;
  nameEn: string;
  descriptionTh: string;
  position: THREE.Vector3;
  radius: number;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface WorldHandles {
  group: THREE.Group;
  landmarks: Landmark[];
  colliders: CircleCollider[];
  campfireLight: THREE.PointLight;
  waterMesh: THREE.Mesh;
  motes: THREE.Points;
  setSkyColors: (
    zenith: string,
    horizon: string,
    sunColor: string,
    sunDir: THREE.Vector3
  ) => void;
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

export const WORLD_RADIUS = 54;

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  let h =
    Math.sin(x * 0.055) * Math.cos(z * 0.055) * 1.15 +
    Math.sin(x * 0.12 + 1.1) * Math.sin(z * 0.11 - 0.5) * 0.42 +
    Math.cos((x + z) * 0.035) * 0.6;

  const startDist = Math.hypot(x, z + 3);
  const plazaFlat = THREE.MathUtils.smoothstep(startDist, 3.5, 11);
  h *= plazaFlat;

  const overlookDist = Math.hypot(x + 22, z - 18);
  h += (1 - THREE.MathUtils.smoothstep(overlookDist, 4, 15)) * 2.6;

  const towerDist = Math.hypot(x + 20, z + 18);
  h += (1 - THREE.MathUtils.smoothstep(towerDist, 4, 13)) * 1.8;

  const streamCenterX = 14 + Math.sin(z * 0.075) * 4.5;
  const streamDist = Math.abs(x - streamCenterX);
  const streamCarve = (1 - THREE.MathUtils.smoothstep(streamDist, 1.8, 5.2)) * 1.35;
  h -= streamCarve;

  const rim = THREE.MathUtils.smoothstep(dist, 44, 78);
  h += rim * rim * 16.5;

  return h;
}

export const WATER_LEVEL = -0.58;

export function buildWorld(materials: EnvironmentMaterialSet): WorldHandles {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const colliders: CircleCollider[] = [];

  // 0. Atmospheric Procedural Sky Dome (Rayleigh-inspired gradient + sun halo)
  const skyUniforms = {
    uZenith: { value: new THREE.Color('#5a7ba3') },
    uHorizon: { value: new THREE.Color('#c9a986') },
    uSunColor: { value: new THREE.Color('#ffe2b0') },
    uSunDir: { value: new THREE.Vector3(26, 22, 18).normalize() },
  };
  const skyGeo = trackGeo(new THREE.SphereGeometry(190, 32, 24));
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 12.0) * 0.28;
        col += uSunColor * smoothstep(0.996, 0.9994, sunAmt) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 1. Undulating Terrain Mesh
  const terrainSize = 176;
  const segs = 136;
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs)
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const colGrass = new THREE.Color('#4a6337');
  const colLush = new THREE.Color('#374d28');
  const colTrail = new THREE.Color('#78654e');
  const colSand = new THREE.Color('#645a48');
  const colCliff = new THREE.Color('#575a55');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    const dist = Math.hypot(x, z);
    const dToSpawnTrail = Math.abs(x - Math.sin(z * 0.14) * 1.8);
    const onMainTrail =
      z > -16 && z < 10 ? 1 - THREE.MathUtils.smoothstep(dToSpawnTrail, 1.4, 3.6) : 0;
    const dToBridgePath = Math.hypot(x - THREE.MathUtils.clamp(x, 0, 16), z - 5.5);
    const onBridgePath = 1 - THREE.MathUtils.smoothstep(dToBridgePath, 1.3, 3.2);
    const trailFactor = Math.max(onMainTrail, onBridgePath);

    const noiseMix = 0.5 + 0.5 * Math.sin(x * 0.19) * Math.cos(z * 0.21);
    tmpColor.copy(colGrass).lerp(colLush, noiseMix);
    if (trailFactor > 0.01) {
      tmpColor.lerp(colTrail, trailFactor * 0.78);
    }
    if (y < WATER_LEVEL + 0.25) {
      tmpColor.lerp(colSand, 0.82);
    }
    if (dist > 44) {
      tmpColor.lerp(colCliff, THREE.MathUtils.smoothstep(dist, 44, 62) * 0.9);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeo, materials.terrain);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Winding Woodland Stream with Custom Animated PBR Ripple Shader
  const waterUniforms = { uTime: { value: 0 } };
  materials.water.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.y += sin(position.z * 1.8 + uTime * 2.4) * 0.02 + cos(position.x * 2.5 - uTime * 1.9) * 0.015;`
      );
  };
  materials.water.needsUpdate = true;

  const waterGeo = trackGeo(new THREE.PlaneGeometry(18, 120, 20, 56));
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const lx = wPos.getX(i);
    const lz = wPos.getZ(i);
    wPos.setX(i, lx + 14 + Math.sin(lz * 0.075) * 4.5);
  }
  waterGeo.computeVertexNormals();
  const waterMesh = new THREE.Mesh(waterGeo, materials.water);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 3. Landmark 1: Ancient Archway Sanctuary at (0, -10)
  const archGroup = new THREE.Group();
  const archY = groundHeightAt(0, -10);
  archGroup.position.set(0, archY, -10);

  const paverGeo = trackGeo(new THREE.CylinderGeometry(1.1, 1.2, 0.08, 7));
  const rng = prng(12345);
  for (let p = 0; p < 18; p++) {
    const ang = (p / 18) * Math.PI * 2;
    const rad = 1.6 + (p % 3) * 1.4;
    const px = Math.cos(ang) * rad;
    const pz = Math.sin(ang) * rad + 5.5;
    const py = groundHeightAt(px, pz - 10);
    const paver = new THREE.Mesh(paverGeo, materials.stoneMossy);
    paver.scale.set(0.7 + rng() * 0.5, 1, 0.6 + rng() * 0.5);
    paver.position.set(px, py - archY + 0.02, pz);
    paver.rotation.y = rng() * Math.PI;
    paver.receiveShadow = true;
    archGroup.add(paver);
  }

  const pillarBaseGeo = trackGeo(new THREE.BoxGeometry(1.38, 0.48, 1.38));
  const pillarShaftGeo = trackGeo(new THREE.BoxGeometry(0.95, 3.8, 0.95));
  const pillarCapGeo = trackGeo(new THREE.BoxGeometry(1.28, 0.36, 1.28));
  [-2.1, 2.1].forEach((px) => {
    const base = new THREE.Mesh(pillarBaseGeo, materials.stoneMossy);
    base.position.set(px, 0.22, 0);
    base.castShadow = true;
    base.receiveShadow = true;

    const shaft = new THREE.Mesh(pillarShaftGeo, materials.stone);
    shaft.position.set(px, 2.3, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;

    const cap = new THREE.Mesh(pillarCapGeo, materials.stoneMossy);
    cap.position.set(px, 4.35, 0);
    cap.castShadow = true;
    cap.receiveShadow = true;

    archGroup.add(base, shaft, cap);
    colliders.push({ x: px, z: -10, radius: 0.72 });
  });

  const lintel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.9, 0.68, 1.22)),
    materials.stoneMossy
  );
  lintel.position.set(0, 4.86, 0);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  const crown = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.6, 0.48, 0.95)),
    materials.stone
  );
  crown.position.set(0, 5.42, 0);
  crown.castShadow = true;
  archGroup.add(lintel, crown);

  [-3.4, 3.4].forEach((bx) => {
    const brazierBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.28, 0.38, 0.85, 8)),
      materials.stone
    );
    brazierBase.position.set(bx, 0.42, 1.1);
    brazierBase.castShadow = true;
    const bowl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.42, 0.2, 0.24, 10)),
      materials.stoneMossy
    );
    bowl.position.set(bx, 0.92, 1.1);
    const emberCore = new THREE.Mesh(
      trackGeo(new THREE.DodecahedronGeometry(0.22, 0)),
      materials.ember
    );
    emberCore.position.set(bx, 1.02, 1.1);
    archGroup.add(brazierBase, bowl, emberCore);
    colliders.push({ x: bx, z: -8.9, radius: 0.45 });
  });
  group.add(archGroup);

  // 4. Landmark 2: Timber Footbridge
  const bridgeGroup = new THREE.Group();
  const bridgeX = 14 + Math.sin(6 * 0.075) * 4.5;
  bridgeGroup.position.set(bridgeX, WATER_LEVEL + 0.62, 6);
  bridgeGroup.rotation.y = -0.15;

  const plankGeo = trackGeo(new THREE.BoxGeometry(0.44, 0.1, 2.35));
  const bridgeSpan = 6.6;
  const plankCount = 13;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1) - 0.5;
    const archH = (1 - 4 * t * t) * 0.42;
    const plank = new THREE.Mesh(plankGeo, materials.wood);
    plank.position.set(t * bridgeSpan, archH, 0);
    plank.rotation.z = -t * 0.24;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridgeGroup.add(plank);
  }
  const railPostGeo = trackGeo(new THREE.BoxGeometry(0.14, 1.15, 0.14));
  const railBeamGeo = trackGeo(new THREE.BoxGeometry(6.8, 0.1, 0.1));
  [-1.08, 1.08].forEach((rz) => {
    const beam = new THREE.Mesh(railBeamGeo, materials.wood);
    beam.position.set(0, 0.92, rz);
    beam.castShadow = true;
    bridgeGroup.add(beam);
    [-3.1, -1.0, 1.0, 3.1].forEach((rx) => {
      const post = new THREE.Mesh(railPostGeo, materials.wood);
      const t = rx / bridgeSpan;
      const archH = (1 - 4 * t * t) * 0.42;
      post.position.set(rx, archH + 0.4, rz);
      post.castShadow = true;
      bridgeGroup.add(post);
    });
  });
  group.add(bridgeGroup);

  // 5. Landmark 3: Cliffside Watchtower Ruin
  const towerGroup = new THREE.Group();
  const towerY = groundHeightAt(-20, -18);
  towerGroup.position.set(-20, towerY, -18);

  const towerPlinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.4, 3.8, 0.7, 14)),
    materials.stoneMossy
  );
  towerPlinth.position.y = 0.35;
  towerPlinth.receiveShadow = true;
  towerGroup.add(towerPlinth);

  const wallSegGeo = trackGeo(new THREE.BoxGeometry(1.4, 4.2, 0.85));
  for (let s = 0; s < 10; s++) {
    if (s === 2 || s === 3) continue;
    const ang = (s / 10) * Math.PI * 2;
    const segH = s % 3 === 0 ? 0.75 : s % 2 === 0 ? 1.05 : 0.9;
    const wall = new THREE.Mesh(
      wallSegGeo,
      s % 2 === 0 ? materials.stone : materials.stoneMossy
    );
    wall.scale.y = segH;
    wall.position.set(Math.cos(ang) * 2.65, 0.5 + 2.1 * segH, Math.sin(ang) * 2.65);
    wall.rotation.y = -ang + Math.PI / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    towerGroup.add(wall);
    colliders.push({
      x: -20 + Math.cos(ang) * 2.65,
      z: -18 + Math.sin(ang) * 2.65,
      radius: 0.75,
    });
  }
  const towerBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.2, 0.24, 0.28)),
    materials.wood
  );
  towerBeam.position.set(0, 3.2, 0);
  towerBeam.rotation.y = 0.65;
  towerBeam.castShadow = true;
  towerGroup.add(towerBeam);
  group.add(towerGroup);

  // 6. Landmark 4: Traveler's Campfire Clearing + Rising Ember Sparks
  const campGroup = new THREE.Group();
  const campY = groundHeightAt(11, -18);
  campGroup.position.set(11, campY, -18);

  const stoneRingGeo = trackGeo(new THREE.DodecahedronGeometry(0.24, 0));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const s = new THREE.Mesh(stoneRingGeo, materials.stoneMossy);
    s.position.set(Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75);
    s.scale.set(1.2, 0.65, 1.0);
    s.castShadow = true;
    campGroup.add(s);
  }
  const logGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 1.05, 8));
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(logGeo, materials.wood);
    const a = (i / 4) * Math.PI + 0.3;
    log.position.set(Math.cos(a) * 0.12, 0.16, Math.sin(a) * 0.12);
    log.rotation.set(Math.PI / 2 - 0.32, a, 0);
    log.castShadow = true;
    campGroup.add(log);
  }
  const emberBed = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.36, 10, 8)),
    materials.ember
  );
  emberBed.scale.set(1, 0.35, 1);
  emberBed.position.y = 0.1;
  campGroup.add(emberBed);

  const bench = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.25, 2.2, 10)),
    materials.bark
  );
  bench.rotation.z = Math.PI / 2;
  bench.rotation.y = 0.45;
  bench.position.set(-1.6, 0.24, 1.7);
  bench.castShadow = true;
  bench.receiveShadow = true;
  campGroup.add(bench);
  colliders.push({ x: 11 - 1.6, z: -18 + 1.7, radius: 0.55 });

  const crate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.72, 0.56, 0.65)),
    materials.wood
  );
  crate.position.set(1.85, 0.28, -1.25);
  crate.rotation.y = -0.35;
  crate.castShadow = true;
  crate.receiveShadow = true;
  campGroup.add(crate);
  colliders.push({ x: 11 + 1.85, z: -18 - 1.25, radius: 0.55 });

  const campfireLight = new THREE.PointLight('#ff8c38', 5.5, 18, 1.8);
  campfireLight.position.set(0, 0.85, 0);
  campGroup.add(campfireLight);

  // Rising campfire sparks
  const sparkCount = 28;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVel = new Float32Array(sparkCount);
  const sparkRng = prng(8888);
  for (let i = 0; i < sparkCount; i++) {
    sparkPos[i * 3] = (sparkRng() - 0.5) * 0.5;
    sparkPos[i * 3 + 1] = sparkRng() * 2.2;
    sparkPos[i * 3 + 2] = (sparkRng() - 0.5) * 0.5;
    sparkVel[i] = 0.55 + sparkRng() * 0.75;
  }
  const sparkGeo = trackGeo(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: new THREE.Color('#ff9d42'),
    size: 0.08,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  campGroup.add(sparks);
  group.add(campGroup);

  // 7. Landmark 5: Highland Overlook Monoliths
  const monoGroup = new THREE.Group();
  const monoY = groundHeightAt(-22, 18);
  monoGroup.position.set(-22, monoY, 18);

  [
    { x: 0, z: 0, w: 1.1, h: 4.4, d: 0.65, tilt: 0.05 },
    { x: -1.9, z: 1.1, w: 0.85, h: 3.1, d: 0.55, tilt: -0.09 },
    { x: 1.8, z: 1.3, w: 0.75, h: 2.6, d: 0.5, tilt: 0.12 },
  ].forEach((m) => {
    const stone = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(m.w, m.h, m.d)),
      materials.stoneMossy
    );
    stone.position.set(m.x, m.h * 0.45, m.z);
    stone.rotation.z = m.tilt;
    stone.rotation.y = m.x * 0.2;
    stone.castShadow = true;
    stone.receiveShadow = true;
    monoGroup.add(stone);
    colliders.push({ x: -22 + m.x, z: 18 + m.z, radius: 0.72 });
  });
  group.add(monoGroup);

  // 8. Instanced Organic Multi-Bough Highland Pine Trees
  const treePositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const treeRng = prng(2026);
  let attempts = 0;
  while (treePositions.length < 82 && attempts < 650) {
    attempts++;
    const angle = treeRng() * Math.PI * 2;
    const rad = 11 + treeRng() * 44;
    const tx = Math.cos(angle) * rad;
    const tz = Math.sin(angle) * rad;

    const streamX = 14 + Math.sin(tz * 0.075) * 4.5;
    if (Math.abs(tx - streamX) < 5.5) continue;
    if (Math.hypot(tx, tz + 3) < 10) continue;
    if (Math.hypot(tx, tz + 10) < 6) continue;
    if (Math.hypot(tx + 20, tz + 18) < 6.5) continue;
    if (Math.hypot(tx - 11, tz + 18) < 5.5) continue;
    if (Math.hypot(tx + 22, tz - 18) < 5.5) continue;
    if (Math.hypot(tx - bridgeX, tz - 6) < 6) continue;
    if (treePositions.some((tp) => Math.hypot(tp.x - tx, tp.z - tz) < 4.1)) continue;

    treePositions.push({
      x: tx,
      z: tz,
      scale: 0.85 + treeRng() * 0.35,
      rot: treeRng() * Math.PI * 2,
    });
  }

  // Organic trunk with root flare + 3-tier irregular foliage boughs
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.36, 3.4, 9));
  trunkGeo.translate(0, 1.7, 0);

  const warpCone = (radius: number, height: number, yOffset: number) => {
    const g = new THREE.ConeGeometry(radius, height, 11, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const ang = Math.atan2(vz, vx);
      const ruff = 0.84 + 0.24 * Math.sin(ang * 5.0 + vy * 2.5);
      p.setXYZ(i, vx * ruff, vy + yOffset, vz * ruff);
    }
    g.computeVertexNormals();
    return trackGeo(g);
  };

  const crownLowGeo = warpCone(1.85, 2.7, 2.9);
  const crownMidGeo = warpCone(1.45, 2.5, 4.3);
  const crownTopGeo = warpCone(0.95, 2.2, 5.6);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.bark, treePositions.length);
  const crownLowInst = new THREE.InstancedMesh(crownLowGeo, materials.foliage, treePositions.length);
  const crownMidInst = new THREE.InstancedMesh(crownMidGeo, materials.foliage, treePositions.length);
  const crownTopInst = new THREE.InstancedMesh(crownTopGeo, materials.foliage, treePositions.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  crownLowInst.castShadow = true;
  crownLowInst.receiveShadow = true;
  crownMidInst.castShadow = true;
  crownMidInst.receiveShadow = true;
  crownTopInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const pinePal = [
    new THREE.Color('#2b4525'),
    new THREE.Color('#34502b'),
    new THREE.Color('#253b21'),
    new THREE.Color('#3e5a30'),
  ];

  treePositions.forEach((tp, idx) => {
    const ty = groundHeightAt(tp.x, tp.z) - 0.15;
    dummy.position.set(tp.x, ty, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    crownLowInst.setMatrixAt(idx, dummy.matrix);
    crownMidInst.setMatrixAt(idx, dummy.matrix);
    crownTopInst.setMatrixAt(idx, dummy.matrix);

    const col = pinePal[idx % pinePal.length];
    crownLowInst.setColorAt(idx, col);
    crownMidInst.setColorAt(idx, col.clone().offsetHSL(0.01, 0.02, 0.02));
    crownTopInst.setColorAt(idx, col.clone().offsetHSL(0.01, 0.02, 0.05));

    colliders.push({ x: tp.x, z: tp.z, radius: 0.42 * tp.scale });
  });

  [trunkInst, crownLowInst, crownMidInst, crownTopInst].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  });
  group.add(trunkInst, crownLowInst, crownMidInst, crownTopInst);

  // 9. Instanced Mossy Boulders & Riverbank Pebbles
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.9, 1));
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const warp = 0.85 + 0.25 * Math.sin(vx * 3.1 + vy * 2.7 + vz * 1.9);
    rPos.setXYZ(i, vx * warp, vy * warp * 0.72, vz * warp);
  }
  rockGeo.computeVertexNormals();

  const rockCount = 96;
  const rockInst = new THREE.InstancedMesh(rockGeo, materials.stoneMossy, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  const rockRng = prng(4040);

  let rPlaced = 0;
  let rTries = 0;
  // First ~54 valley boulders
  while (rPlaced < 54 && rTries < 400) {
    rTries++;
    const a = rockRng() * Math.PI * 2;
    const rad = 7 + rockRng() * 42;
    const rx = Math.cos(a) * rad;
    const rz = Math.sin(a) * rad;
    if (Math.hypot(rx, rz + 2) < 6) continue;
    if (Math.hypot(rx - bridgeX, rz - 6) < 4.5) continue;

    const ry = groundHeightAt(rx, rz);
    const sc = 0.65 + rockRng() * 1.15;
    dummy.position.set(rx, ry + sc * 0.15, rz);
    dummy.rotation.set(rockRng() * 0.5, rockRng() * Math.PI * 2, rockRng() * 0.5);
    dummy.scale.set(sc * (0.9 + rockRng() * 0.3), sc * (0.7 + rockRng() * 0.3), sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced, dummy.matrix);

    const shade = 0.82 + rockRng() * 0.28;
    rockInst.setColorAt(rPlaced, new THREE.Color(shade, shade, shade * 0.96));
    if (sc > 0.9) {
      colliders.push({ x: rx, z: rz, radius: sc * 0.75 });
    }
    rPlaced++;
  }
  // Remaining ~42 riverbank stones lining the winding stream
  while (rPlaced < rockCount && rTries < 700) {
    rTries++;
    const rz = (rockRng() - 0.5) * 72;
    if (Math.abs(rz - 6) < 2.8) continue; // leave bridge ends clear
    const streamX = 14 + Math.sin(rz * 0.075) * 4.5;
    const side = rockRng() > 0.5 ? 1 : -1;
    const rx = streamX + side * (2.2 + rockRng() * 1.6);
    const ry = groundHeightAt(rx, rz);
    const sc = 0.25 + rockRng() * 0.45;
    dummy.position.set(rx, ry + sc * 0.1, rz);
    dummy.rotation.set(rockRng() * 0.4, rockRng() * Math.PI * 2, rockRng() * 0.4);
    dummy.scale.set(sc * 1.2, sc * 0.6, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rPlaced, dummy.matrix);
    const shade = 0.76 + rockRng() * 0.26;
    rockInst.setColorAt(rPlaced, new THREE.Color(shade, shade * 0.98, shade * 0.94));
    rPlaced++;
  }
  rockInst.count = rPlaced;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 10. Instanced Grass & Fern Tufts
  const tuftGeo = trackGeo(new THREE.ConeGeometry(0.14, 0.42, 4));
  tuftGeo.translate(0, 0.21, 0);
  const tuftCount = 360;
  const tuftInst = new THREE.InstancedMesh(tuftGeo, materials.foliage, tuftCount);
  tuftInst.receiveShadow = true;
  const tuftRng = prng(5150);
  const grassPal = [
    new THREE.Color('#536e36'),
    new THREE.Color('#647d3d'),
    new THREE.Color('#475f2e'),
    new THREE.Color('#778a44'),
  ];

  for (let i = 0; i < tuftCount; i++) {
    const a = tuftRng() * Math.PI * 2;
    const rad = 2.5 + tuftRng() * 42;
    const gx = Math.cos(a) * rad;
    const gz = Math.sin(a) * rad;
    const gy = groundHeightAt(gx, gz);
    if (gy < WATER_LEVEL + 0.15) {
      dummy.scale.setScalar(0.001);
    } else {
      dummy.position.set(gx, gy - 0.04, gz);
      dummy.rotation.set(
        (tuftRng() - 0.5) * 0.25,
        tuftRng() * Math.PI * 2,
        (tuftRng() - 0.5) * 0.25
      );
      dummy.scale.set(
        0.8 + tuftRng() * 0.8,
        0.7 + tuftRng() * 0.9,
        0.8 + tuftRng() * 0.8
      );
    }
    dummy.updateMatrix();
    tuftInst.setMatrixAt(i, dummy.matrix);
    tuftInst.setColorAt(i, grassPal[i % grassPal.length]);
  }
  tuftInst.instanceMatrix.needsUpdate = true;
  if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  // 11. Sunlit Floating Dust Motes
  const moteCount = 170;
  const motePos = new Float32Array(moteCount * 3);
  const moteRng = prng(7777);
  for (let i = 0; i < moteCount; i++) {
    const mx = (moteRng() - 0.5) * 68;
    const mz = (moteRng() - 0.5) * 68;
    const my = groundHeightAt(mx, mz) + 0.6 + moteRng() * 4.5;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = my;
    motePos[i * 3 + 2] = mz;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: new THREE.Color('#ffe8b6'),
    size: 0.085,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  const landmarks: Landmark[] = [
    {
      id: 'archway',
      nameTh: 'ซุ้มหินโบราณ',
      nameEn: 'Ancient Stone Archway',
      descriptionTh: 'ซุ้มประตูหินโบราณกลางหุบเขา พร้อมกระถางคบเพลิงคู่ที่ยังคงคุกรุ่น',
      position: new THREE.Vector3(0, groundHeightAt(0, -10), -10),
      radius: 5.5,
    },
    {
      id: 'bridge',
      nameTh: 'สะพานไม้ข้ามลำธาร',
      nameEn: 'Woodland Timber Bridge',
      descriptionTh: 'สะพานไม้เก่าแก่ทอดข้ามลำธารใสที่ไหลผ่านหุบเขาด้านตะวันออก',
      position: new THREE.Vector3(bridgeX, WATER_LEVEL + 0.8, 6),
      radius: 5.5,
    },
    {
      id: 'campfire',
      nameTh: 'แคมป์ไฟนักเดินทาง',
      nameEn: "Traveler's Campfire",
      descriptionTh: 'จุดพักแรมริมป่าพร้อมกองไฟอุ่น ขอนไม้นั่งพัก และลังเสบียง',
      position: new THREE.Vector3(11, groundHeightAt(11, -18), -18),
      radius: 5.5,
    },
    {
      id: 'watchtower',
      nameTh: 'หอสังเกตการณ์ร้าง',
      nameEn: 'Ruined Watchtower',
      descriptionTh: 'ซากหอคอยหินทรงกลมบนเนินทิศตะวันตกเฉียงเหนือ',
      position: new THREE.Vector3(-20, groundHeightAt(-20, -18), -18),
      radius: 6.0,
    },
    {
      id: 'overlook',
      nameTh: 'แท่นศิลาชมวิวผาสูง',
      nameEn: 'Highland Monoliths',
      descriptionTh: 'หมู่เสาหินโบราณบนสันเขาสูงที่มองเห็นทิวทัศน์หุบเขาได้รอบทิศ',
      position: new THREE.Vector3(-22, groundHeightAt(-22, 18), 18),
      radius: 6.0,
    },
  ];

  const setSkyColors = (
    zenith: string,
    horizon: string,
    sunColor: string,
    sunDir: THREE.Vector3
  ) => {
    skyUniforms.uZenith.value.set(zenith);
    skyUniforms.uHorizon.value.set(horizon);
    skyUniforms.uSunColor.value.set(sunColor);
    skyUniforms.uSunDir.value.copy(sunDir).normalize();
  };

  const update = (elapsed: number, dt: number) => {
    waterUniforms.uTime.value = elapsed;
    campfireLight.intensity =
      5.2 + Math.sin(elapsed * 11) * 0.7 + Math.cos(elapsed * 17) * 0.4;
    waterMesh.position.y = WATER_LEVEL + Math.sin(elapsed * 1.4) * 0.015;
    motes.rotation.y = elapsed * 0.015;
    motes.position.y = Math.sin(elapsed * 0.7) * 0.14;

    // Animate rising campfire sparks
    const sAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sparkCount; i++) {
      let sy = sAttr.getY(i) + sparkVel[i] * dt;
      let sx = sAttr.getX(i) + Math.sin(elapsed * 3.5 + i) * 0.004;
      let sz = sAttr.getZ(i) + Math.cos(elapsed * 3.1 + i) * 0.004;
      if (sy > 2.4) {
        sy = 0.08;
        sx = (Math.sin(i * 12.7 + elapsed) * 0.22);
        sz = (Math.cos(i * 9.3 + elapsed) * 0.22);
      }
      sAttr.setXYZ(i, sx, sy, sz);
    }
    sAttr.needsUpdate = true;
  };

  return {
    group,
    landmarks,
    colliders,
    campfireLight,
    waterMesh,
    motes,
    setSkyColors,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      skyMat.dispose();
      moteMat.dispose();
      sparkMat.dispose();
    },
  };
}
