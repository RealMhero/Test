import * as THREE from 'three';
import { CharacterMaterialSet } from './textures';

export interface CharacterRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftWrist: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightWrist: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  beltTongue: THREE.Group;
  cords: THREE.Group[];
  dispose: () => void;
}

export interface CharacterAnimInput {
  speed: number;
  maxSpeed: number;
  verticalVelocity: number;
  isGrounded: boolean;
  elapsed: number;
  stridePhase: number;
  turnRate: number;
  dt: number;
}

function finalizeGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeVertexNormals();
  if (geo.index && geo.attributes.uv && geo.attributes.normal) {
    geo.computeTangents();
  }
  return geo;
}

function createAnatomicalLimbGeometry(
  length: number,
  radii: Array<{ t: number; rx: number; rz: number }>,
  radialSegs = 24,
  capTopHeight = 0,
  capBottomHeight = 0
): THREE.BufferGeometry {
  const bodySegs = Math.max(12, (radii.length - 1) * 4);
  const topCapSegs = capTopHeight > 0 ? 5 : 0;
  const botCapSegs = capBottomHeight > 0 ? 5 : 0;
  const totalSegs = topCapSegs + bodySegs + botCapSegs;

  const totalLen = capTopHeight + length + capBottomHeight;
  const geo = new THREE.CylinderGeometry(
    1,
    1,
    totalLen,
    radialSegs,
    totalSegs,
    false
  );
  // Shift so body spans y = 0 (top pivot) down to y = -length (bottom pivot)
  geo.translate(0, -totalLen / 2 + capTopHeight, 0);

  const sampleBodyRadius = (t: number) => {
    const ct = THREE.MathUtils.clamp(t, 0, 1);
    let idx = 0;
    while (idx < radii.length - 2 && ct > radii[idx + 1].t) {
      idx++;
    }
    const r0 = radii[idx];
    const r1 = radii[idx + 1];
    const span = Math.max(1e-5, r1.t - r0.t);
    const alpha = THREE.MathUtils.smoothstep((ct - r0.t) / span, 0, 1);
    return {
      rx: THREE.MathUtils.lerp(r0.rx, r1.rx, alpha),
      rz: THREE.MathUtils.lerp(r0.rz, r1.rz, alpha),
    };
  };

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let newY = y;
    let rx: number;
    let rz: number;

    if (capTopHeight > 0 && y > 0) {
      // Spherical joint dome centered at (0, 0, 0)
      const frac = THREE.MathUtils.clamp(y / capTopHeight, 0, 1);
      const ang = frac * (Math.PI / 2);
      newY = Math.sin(ang) * capTopHeight;
      const domeScale = Math.max(0.002, Math.cos(ang));
      rx = radii[0].rx * domeScale;
      rz = radii[0].rz * domeScale;
    } else if (capBottomHeight > 0 && y < -length) {
      // Spherical joint dome centered at (0, -length, 0)
      const frac = THREE.MathUtils.clamp((-length - y) / capBottomHeight, 0, 1);
      const ang = frac * (Math.PI / 2);
      newY = -length - Math.sin(ang) * capBottomHeight;
      const domeScale = Math.max(0.002, Math.cos(ang));
      const last = radii[radii.length - 1];
      rx = last.rx * domeScale;
      rz = last.rz * domeScale;
    } else {
      const t = THREE.MathUtils.clamp(-y / length, 0, 1);
      const r = sampleBodyRadius(t);
      rx = r.rx;
      rz = r.rz;
    }

    pos.setXYZ(i, x * rx, newY, z * rz);
  }

  return finalizeGeo(geo);
}

function createTorsoGeometry(): THREE.BufferGeometry {
  // Dense vertical profile with integrated trapezius collar, clavicles, pecs, and 3D sculpted 8-pack abs
  const profile: THREE.Vector2[] = [];
  const steps = 42;
  const controlPts: Array<[number, number]> = [
    [0.0, 0.001],
    [0.015, 0.152],
    [0.08, 0.145],
    [0.16, 0.153],
    [0.25, 0.168],
    [0.34, 0.184],
    [0.415, 0.192],
    [0.462, 0.175],
    [0.494, 0.105],
    [0.514, 0.068],
    [0.528, 0.062],
    [0.532, 0.001],
  ];

  for (let s = 0; s <= steps; s++) {
    const y = (s / steps) * 0.532;
    let idx = 0;
    while (idx < controlPts.length - 2 && y > controlPts[idx + 1][0]) {
      idx++;
    }
    const [y0, r0] = controlPts[idx];
    const [y1, r1] = controlPts[idx + 1];
    const a = THREE.MathUtils.smoothstep(
      (y - y0) / Math.max(1e-5, y1 - y0),
      0,
      1
    );
    profile.push(new THREE.Vector2(THREE.MathUtils.lerp(r0, r1, a), y));
  }

  const geo = new THREE.LatheGeometry(profile, 64, -Math.PI / 2, Math.PI * 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const t = THREE.MathUtils.clamp(y / 0.53, 0, 1);
    const collarRelax = THREE.MathUtils.smoothstep(t, 0.86, 0.98);
    const widthScale = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(
        1.04,
        1.2,
        THREE.MathUtils.smoothstep(t, 0.14, 0.8)
      ),
      0.98,
      collarRelax
    );
    const depthScale = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(
        0.77,
        0.73,
        THREE.MathUtils.smoothstep(t, 0.2, 0.84)
      ),
      0.95,
      collarRelax
    );

    x *= widthScale;
    z *= depthScale;

    // Integrated Trapezius & Clavicle Shoulder Slope (seamless torso-to-neck-to-shoulder bridge)
    if (t > 0.76 && t < 0.96) {
      const trapBand = Math.sin(((t - 0.76) / 0.2) * Math.PI);
      const trapX = Math.exp(-Math.pow((Math.abs(x) - 0.105) / 0.055, 2));
      if (z < 0.03) {
        y += trapBand * trapX * 0.022;
      }
      // Sculpted Clavicle collarbone ridge & suprasternal notch
      if (z > 0.02) {
        const notch = Math.exp(-Math.pow(x / 0.02, 2)) * Math.exp(-Math.pow((t - 0.89) / 0.03, 2));
        const clavBar =
          Math.exp(-Math.pow((t - 0.875 + Math.abs(x) * 0.08) / 0.022, 2)) *
          THREE.MathUtils.smoothstep(Math.abs(x), 0.022, 0.06) *
          (1 - THREE.MathUtils.smoothstep(Math.abs(x), 0.13, 0.19));
        z += clavBar * 0.008 - notch * 0.011;
      }
    }

    // Front anatomical sculpting: Pectorals + 8-pack Rectus Abdominis + Obliques + Serratus
    if (z > 0) {
      // Pectoralis major & sternum dip (t = 0.48..0.84)
      if (t > 0.47 && t < 0.85) {
        const pecY = Math.sin(((t - 0.47) / 0.38) * Math.PI);
        const sternumDip = Math.exp(-Math.pow(x / 0.025, 2)) * 0.017;
        const pecLobe = Math.exp(-Math.pow((Math.abs(x) - 0.084) / 0.085, 2));
        z += pecY * 0.031 * pecLobe - sternumDip;
      }

      // Rectus Abdominis (4 pairs of sculpted ab blocks + horizontal tendinous grooves)
      if (t > 0.05 && t < 0.52) {
        const abBand = Math.exp(-Math.pow((Math.abs(x) - 0.038) / 0.036, 2));
        const lineaAlba = Math.exp(-Math.pow(x / 0.015, 2)) * 0.011;
        const semilunaris =
          Math.exp(-Math.pow((Math.abs(x) - 0.086) / 0.016, 2)) * 0.008;

        const abCenters = [0.44, 0.35, 0.26, 0.15];
        let abLift = 0;
        for (let b = 0; b < abCenters.length; b++) {
          const widthT = b === 3 ? 0.058 : 0.038;
          const d = (t - abCenters[b]) / widthT;
          abLift += Math.exp(-d * d) * (b === 3 ? 0.013 : 0.015);
        }

        const navelD = Math.hypot(x / 0.011, (t - 0.225) / 0.018);
        const navelIndent = Math.exp(-navelD * navelD) * 0.008;

        z += abBand * abLift - lineaAlba - semilunaris - navelIndent;
      }

      // External Obliques (V-taper flanking the lower abdomen)
      if (t > 0.04 && t < 0.42) {
        const obT = Math.sin(((t - 0.04) / 0.38) * Math.PI);
        const obX = Math.exp(-Math.pow((Math.abs(x) - 0.125) / 0.042, 2));
        z += obT * obX * 0.012;
      }

      // Serratus Anterior rib ridges along outer chest
      if (t > 0.38 && t < 0.62) {
        const serX = Math.exp(-Math.pow((Math.abs(x) - 0.152) / 0.03, 2));
        const serWave = 0.5 + 0.5 * Math.sin(t * 72);
        z += serX * serWave * 0.007;
      }
    }

    // Back spinal furrow + shoulder blade / latissimus relief
    if (z < 0) {
      const lumbar =
        Math.sin(THREE.MathUtils.clamp(t * 1.45, 0, 1) * Math.PI) * 0.018;
      const spineGroove = Math.exp(-Math.pow(x / 0.024, 2)) * 0.019;
      const scapula =
        t > 0.48 && t < 0.84
          ? Math.sin(((t - 0.48) / 0.36) * Math.PI) *
            0.017 *
            Math.exp(-Math.pow((Math.abs(x) - 0.09) / 0.06, 2))
          : 0;
      z += lumbar + spineGroove - scapula;
    }

    pos.setXYZ(i, x, y, z);
  }

  return finalizeGeo(geo);
}

function createHeartShieldTipGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.026);
  s.bezierCurveTo(0.016, -0.012, 0.019, 0.006, 0.012, 0.015);
  s.bezierCurveTo(0.006, 0.02, 0.002, 0.014, 0, 0.01);
  s.bezierCurveTo(-0.002, 0.014, -0.006, 0.02, -0.012, 0.015);
  s.bezierCurveTo(-0.019, 0.006, -0.016, -0.012, 0, -0.026);

  return new THREE.ExtrudeGeometry(s, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
}

function createHairLock(
  pts: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  geometries: THREE.BufferGeometry[]
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.TubeGeometry(curve, 16, radius, 8, false);
  const pos = tube.attributes.position;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ringIdx = Math.floor(i / 9);
    const t = Math.min(1, ringIdx / 16);
    const taper = 1 - Math.pow(t, 1.7) * 0.82;
    curve.getPoint(t, center);
    v.fromBufferAttribute(pos, i).sub(center).multiplyScalar(taper).add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  tube.computeVertexNormals();
  geometries.push(tube);
  const mesh = new THREE.Mesh(tube, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCharacter(materials: CharacterMaterialSet): CharacterRig {
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = 'HighlandWanderer';

  const hips = new THREE.Group();
  hips.position.set(0, 0.93, 0);
  root.add(hips);

  // --- PELVIS & MEDIEVAL SHORTS ---
  const pelvisGeo = trackGeo(
    createAnatomicalLimbGeometry(
      0.21,
      [
        { t: 0.0, rx: 0.168, rz: 0.118 },
        { t: 0.4, rx: 0.178, rz: 0.128 },
        { t: 0.78, rx: 0.175, rz: 0.124 },
        { t: 1.0, rx: 0.15, rz: 0.105 },
      ],
      32
    )
  );
  pelvisGeo.translate(0, 0.12, 0);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, materials.linen);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  hips.add(pelvisMesh);

  const gluteGeo = trackGeo(new THREE.SphereGeometry(0.088, 18, 16));
  gluteGeo.scale(1.05, 0.95, 0.85);
  [-0.068, 0.068].forEach((gx) => {
    const glute = new THREE.Mesh(gluteGeo, materials.linen);
    glute.position.set(gx, -0.02, -0.045);
    glute.castShadow = true;
    glute.receiveShadow = true;
    hips.add(glute);
  });

  // Main Thick Waist Belt
  const beltGeo = trackGeo(
    createAnatomicalLimbGeometry(
      0.068,
      [
        { t: 0.0, rx: 0.176, rz: 0.126 },
        { t: 0.5, rx: 0.181, rz: 0.13 },
        { t: 1.0, rx: 0.178, rz: 0.128 },
      ],
      36
    )
  );
  beltGeo.translate(0, 0.125, 0);
  const beltMesh = new THREE.Mesh(beltGeo, materials.leatherDark);
  beltMesh.castShadow = true;
  beltMesh.receiveShadow = true;
  hips.add(beltMesh);

  const beltTrimGeo = trackGeo(new THREE.TorusGeometry(0.15, 0.0055, 8, 36));
  beltTrimGeo.rotateX(Math.PI / 2);
  beltTrimGeo.scale(1.18, 1, 0.85);
  [-0.004, 0.048].forEach((ty) => {
    const trim = new THREE.Mesh(beltTrimGeo, materials.leatherStrap);
    trim.position.y = 0.072 + ty;
    hips.add(trim);
  });

  // 6 Vertical Belt Loops
  const loopGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.078, 0.014));
  [0.22, 1.1, 2.2, Math.PI, -2.2, -1.1].forEach((ang) => {
    const loop = new THREE.Mesh(loopGeo, materials.leatherStrap);
    loop.position.set(Math.sin(ang) * 0.179, 0.092, Math.cos(ang) * 0.129);
    loop.rotation.y = ang;
    loop.castShadow = true;
    hips.add(loop);
  });

  // Forged Iron Belt Buckle
  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(-0.012, 0.092, 0.132);
  const buckleTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.052, 0.009, 0.011)),
    materials.metalBuckle
  );
  buckleTop.position.y = 0.024;
  const buckleBot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.052, 0.009, 0.011)),
    materials.metalBuckle
  );
  buckleBot.position.y = -0.024;
  const buckleLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.009, 0.056, 0.011)),
    materials.metalBuckle
  );
  buckleLeft.position.x = -0.022;
  const buckleRight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.009, 0.056, 0.011)),
    materials.metalBuckle
  );
  buckleRight.position.x = 0.022;
  const bucklePin = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 8)),
    materials.metalBuckle
  );
  bucklePin.rotation.z = Math.PI / 2;
  bucklePin.position.set(0.006, 0, 0.002);
  buckleGroup.add(buckleTop, buckleBot, buckleLeft, buckleRight, bucklePin);
  hips.add(buckleGroup);

  // Hanging Front Belt Tongue with Heart-Shield Tip
  const beltTongue = new THREE.Group();
  beltTongue.position.set(0.032, 0.078, 0.132);
  const tongueStrap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.21, 0.009)),
    materials.leatherStrap
  );
  tongueStrap.position.set(0, -0.102, 0);
  tongueStrap.castShadow = true;
  const tipMesh = new THREE.Mesh(
    trackGeo(createHeartShieldTipGeometry()),
    materials.metalBuckle
  );
  tipMesh.position.set(0, -0.212, -0.002);
  beltTongue.add(tongueStrap, tipMesh);
  hips.add(beltTongue);

  // Front Laced Fly
  const flyStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.054, 0.125, 0.012)),
    materials.leatherDark
  );
  flyStrip.position.set(0, -0.01, 0.124);
  hips.add(flyStrip);

  const eyeletGeo = trackGeo(new THREE.TorusGeometry(0.0046, 0.0016, 6, 12));
  const cordSegGeo = trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.038, 6));
  for (let row = 0; row < 4; row++) {
    const ey = 0.036 - row * 0.025;
    [-0.014, 0.014].forEach((ex) => {
      const eyelet = new THREE.Mesh(eyeletGeo, materials.metalBuckle);
      eyelet.position.set(ex, ey, 0.131);
      hips.add(eyelet);
    });
    if (row < 3) {
      const c1 = new THREE.Mesh(cordSegGeo, materials.leatherCord);
      c1.position.set(0, ey - 0.012, 0.132);
      c1.rotation.z = 0.72;
      const c2 = new THREE.Mesh(cordSegGeo, materials.leatherCord);
      c2.position.set(0, ey - 0.012, 0.132);
      c2.rotation.z = -0.72;
      hips.add(c1, c2);
    }
  }

  // Secondary Criss-Cross Diagonal Hip Straps
  const backStrap1 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.35, 0.022, 0.01)),
    materials.leatherStrap
  );
  backStrap1.position.set(0, 0.03, -0.128);
  backStrap1.rotation.z = 0.22;
  const backStrap2 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.35, 0.022, 0.01)),
    materials.leatherStrap
  );
  backStrap2.position.set(0, 0.03, -0.129);
  backStrap2.rotation.z = -0.22;
  hips.add(backStrap1, backStrap2);

  const frontHipStrapL = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.022, 0.01)),
    materials.leatherStrap
  );
  frontHipStrapL.position.set(-0.09, 0.035, 0.115);
  frontHipStrapL.rotation.set(0, 0.45, -0.2);
  const frontHipStrapR = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.19, 0.022, 0.01)),
    materials.leatherStrap
  );
  frontHipStrapR.position.set(0.09, 0.035, 0.115);
  frontHipStrapR.rotation.set(0, -0.45, 0.2);
  hips.add(frontHipStrapL, frontHipStrapR);

  // Hanging Knotted Cords
  const cords: THREE.Group[] = [];
  [
    { x: -0.078, y: 0.055, z: 0.128 },
    { x: -0.072, y: 0.05, z: -0.13 },
  ].forEach((cp) => {
    const cg = new THREE.Group();
    cg.position.set(cp.x, cp.y, cp.z);
    const knot = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.008, 8, 8)),
      materials.leatherCord
    );
    const tail1 = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0025, 0.002, 0.12, 6)),
      materials.leatherCord
    );
    tail1.position.set(-0.006, -0.06, 0);
    tail1.rotation.z = -0.08;
    const tail2 = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0025, 0.002, 0.1, 6)),
      materials.leatherCord
    );
    tail2.position.set(0.006, -0.05, 0);
    tail2.rotation.z = 0.1;
    cg.add(knot, tail1, tail2);
    hips.add(cg);
    cords.push(cg);
  });

  // Two Side Hip Pouches
  const buildHipPouch = (side: -1 | 1) => {
    const pouch = new THREE.Group();
    pouch.position.set(side * 0.205, 0.01, 0.005);
    pouch.rotation.z = side * -0.08;

    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.052, 0.105, 0.092)),
      materials.leatherDark
    );
    body.castShadow = true;
    body.receiveShadow = true;

    const flap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.058, 0.062, 0.096)),
      materials.leatherStrap
    );
    flap.position.set(side * 0.003, 0.026, 0);
    flap.castShadow = true;

    const strap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.062, 0.058, 0.018)),
      materials.leatherDark
    );
    strap.position.set(side * 0.005, -0.005, 0);

    const pBuckle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.01, 0.02, 0.022)),
      materials.metalBuckle
    );
    pBuckle.position.set(side * 0.032, -0.025, 0);

    const hangerLoop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, 0.04, 0.05)),
      materials.leatherDark
    );
    hangerLoop.position.set(side * -0.015, 0.065, 0);

    pouch.add(body, flap, strap, pBuckle, hangerLoop);
    hips.add(pouch);
  };
  buildHipPouch(-1);
  buildHipPouch(1);

  // --- TORSO (SPINE + CHEST WITH INTEGRATED CLAVICLES & TRAPEZIUS) ---
  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const chest = new THREE.Group();
  chest.position.set(0, 0.03, 0);
  spine.add(chest);

  const torsoMesh = new THREE.Mesh(
    trackGeo(createTorsoGeometry()),
    materials.skinTorso
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  chest.add(torsoMesh);

  // --- SEAMLESS NECK & HIGH-DETAIL SCULPTED HEAD ---
  const neck = new THREE.Group();
  neck.position.set(0, 0.495, 0.005);
  chest.add(neck);

  // Neck built with bottom collar dome + top cranial dome so head & chest rotations never expose seams
  const neckGeo = createAnatomicalLimbGeometry(
    0.116,
    [
      { t: 0, rx: 0.055, rz: 0.057 },
      { t: 0.52, rx: 0.057, rz: 0.058 },
      { t: 1, rx: 0.068, rz: 0.064 },
    ],
    28,
    0.026,
    0.028
  );
  neckGeo.translate(0, 0.116, 0);
  // Sculpt sternocleidomastoid V-muscles & subtle Adam's apple directly into neck mesh
  {
    const nPos = neckGeo.attributes.position;
    for (let i = 0; i < nPos.count; i++) {
      const nx = nPos.getX(i);
      const ny = nPos.getY(i);
      let nz = nPos.getZ(i);
      const t = THREE.MathUtils.clamp(ny / 0.116, 0, 1);
      if (nz > 0.01) {
        const scmX = 0.044 - t * 0.022;
        const scm = Math.exp(-Math.pow((Math.abs(nx) - scmX) / 0.011, 2));
        const adamsApple =
          Math.exp(-Math.pow(nx / 0.011, 2)) *
          Math.exp(-Math.pow((t - 0.56) / 0.14, 2));
        nz += scm * Math.sin(t * Math.PI) * 0.0045 + adamsApple * 0.0045;
      }
      nPos.setXYZ(i, nx, ny, nz);
    }
    finalizeGeo(neckGeo);
  }
  trackGeo(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, materials.skinLimbs);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.114, 0.007);
  neck.add(head);

  // High-detail sculpted cranium + integrated nose, philtrum, Cupid's bow lips, brow ridge & chiseled jaw
  const headGeo = trackGeo(
    new THREE.SphereGeometry(0.105, 72, 54, -Math.PI / 2, Math.PI * 2)
  );
  const hPos = headGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i);
    let y = hPos.getY(i);
    let z = hPos.getZ(i);

    x *= 0.84;
    y *= 1.18;
    z *= 0.98;

    // Subtle temporal narrowing at temples
    if (Math.abs(x) > 0.056 && y > 0.005 && z > 0.0) {
      x *= 0.95;
    }

    // Chiseled masculine jawline, angular gonial corners & strong chin
    if (y < -0.012) {
      const jawT = THREE.MathUtils.clamp((-y - 0.012) / 0.108, 0, 1);
      if (z > 0) {
        const gonial =
          Math.exp(-Math.pow((y + 0.052) / 0.022, 2)) *
          Math.exp(-Math.pow((Math.abs(x) - 0.052) / 0.016, 2));
        const chinFocus = Math.exp(-Math.pow(x / 0.036, 2));
        const chinCleft =
          Math.exp(-Math.pow(x / 0.0045, 2)) *
          Math.exp(-Math.pow((y + 0.088) / 0.012, 2));
        z += jawT * (0.019 * chinFocus - 0.005) - chinCleft * 0.002;
        x *= THREE.MathUtils.lerp(0.96, 0.72, jawT * 0.85);
        x += Math.sign(x) * gonial * 0.005;
      } else {
        x *= THREE.MathUtils.lerp(0.96, 0.68, jawT);
        z *= THREE.MathUtils.lerp(0.98, 0.74, jawT);
      }
    }

    // Brow ridge & deep orbital eye sockets
    if (z > 0.05 && y > -0.012 && y < 0.048) {
      const brow =
        Math.exp(-Math.pow((y - 0.029) / 0.011, 2)) *
        Math.exp(-Math.pow(x / 0.062, 2));
      const socket =
        Math.exp(-Math.pow((y - 0.01) / 0.012, 2)) *
        (Math.exp(-Math.pow((x - 0.0305) / 0.014, 2)) +
          Math.exp(-Math.pow((x + 0.0305) / 0.014, 2)));
      z += brow * 0.0095 - socket * 0.0135;
    }

    // Zygomatic cheekbones & subtle lean submalar cheek hollow
    if (z > 0.03 && y > -0.058 && y < 0.012) {
      const cheek =
        Math.exp(-Math.pow((y + 0.009) / 0.016, 2)) *
        Math.exp(-Math.pow((Math.abs(x) - 0.051) / 0.017, 2));
      const hollow =
        Math.exp(-Math.pow((y + 0.038) / 0.014, 2)) *
        Math.exp(-Math.pow((Math.abs(x) - 0.044) / 0.013, 2));
      z += cheek * 0.009 - hollow * 0.0045;
      x += Math.sign(x) * cheek * 0.0045;
    }

    // Integrated Sculpted Nose (bridge, supratip, tip, alar wings & subtle nostril recesses)
    if (z > 0.055 && y > -0.036 && y < 0.028) {
      const tNose = THREE.MathUtils.clamp((0.026 - y) / 0.05, 0, 1);
      const bridgeW = THREE.MathUtils.lerp(0.01, 0.0125, tNose);
      const dorsalEnv =
        THREE.MathUtils.smoothstep(y, -0.034, -0.021) *
        (1 - THREE.MathUtils.smoothstep(y, 0.014, 0.027));
      const dorsal = Math.exp(-Math.pow(x / bridgeW, 2)) * dorsalEnv;
      const tipDome =
        Math.exp(-Math.pow(x / 0.011, 2)) *
        Math.exp(-Math.pow((y + 0.021) / 0.0085, 2));
      const alar =
        Math.exp(-Math.pow((Math.abs(x) - 0.0125) / 0.0055, 2)) *
        Math.exp(-Math.pow((y + 0.025) / 0.006, 2));
      const nostrilRecess =
        Math.exp(-Math.pow((Math.abs(x) - 0.0072) / 0.0032, 2)) *
        Math.exp(-Math.pow((y + 0.0305) / 0.0035, 2));

      z += dorsal * (0.011 + tNose * 0.007) + tipDome * 0.007 + alar * 0.0075 - nostrilRecess * 0.0045;
    }

    // Integrated Philtrum, Cupid's Bow Lips, Mouth Furrow & Mentolabial Sulcus
    if (z > 0.055 && y > -0.078 && y < -0.03) {
      const philtrumDip =
        Math.exp(-Math.pow(x / 0.0042, 2)) *
        Math.exp(-Math.pow((y + 0.0385) / 0.006, 2));
      const philtrumRidge =
        Math.exp(-Math.pow((Math.abs(x) - 0.0065) / 0.0028, 2)) *
        Math.exp(-Math.pow((y + 0.0385) / 0.006, 2));

      const bowOffset =
        0.0014 * Math.cos(THREE.MathUtils.clamp(x / 0.0085, -1, 1) * Math.PI);
      const upperLipProfile =
        Math.exp(-Math.pow((y + 0.0465 - bowOffset) / 0.0048, 2)) *
        Math.exp(-Math.pow(x / 0.021, 2));
      const mouthParting =
        Math.exp(-Math.pow((y + 0.0525) / 0.0023, 2)) *
        Math.exp(-Math.pow(x / 0.021, 2));
      const lowerLipProfile =
        Math.exp(-Math.pow((y + 0.0575) / 0.0054, 2)) *
        Math.exp(-Math.pow(x / 0.019, 2));
      const mentoDip =
        Math.exp(-Math.pow((y + 0.0695) / 0.006, 2)) *
        Math.exp(-Math.pow(x / 0.024, 2));

      z +=
        philtrumRidge * 0.0018 -
        philtrumDip * 0.0026 +
        upperLipProfile * 0.0085 -
        mouthParting * 0.0048 +
        lowerLipProfile * 0.0095 -
        mentoDip * 0.005;
    }

    hPos.setXYZ(i, x, y, z);
  }
  finalizeGeo(headGeo);

  const headMesh = new THREE.Mesh(headGeo, materials.skinFace);
  headMesh.position.set(0, 0.095, 0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Subtle recessed mouth shadow slit tucked inside the sculpted mouth furrow
  const mouthCreaseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.018, 0.0425, 0.093),
    new THREE.Vector3(-0.007, 0.0432, 0.0985),
    new THREE.Vector3(0.0, 0.0425, 0.0992),
    new THREE.Vector3(0.007, 0.0432, 0.0985),
    new THREE.Vector3(0.018, 0.0425, 0.093),
  ]);
  const mouthCrease = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(mouthCreaseCurve, 14, 0.0009, 6, false)),
    materials.lips
  );
  head.add(mouthCrease);

  // Expressive Eyes with Fitted Face-Skin Eyelids, Lash Lines, Feathered Eyebrows & Multi-Part Ears
  [-1, 1].forEach((side) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.0305, 0.105, 0.083);
    eyeGroup.rotation.y = side * 0.13;

    const sclera = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0128, 20, 16)),
      materials.sclera
    );
    sclera.scale.set(1.04, 0.88, 0.92);

    const iris = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.006, 22)),
      materials.iris
    );
    iris.position.set(0, 0, 0.0117);

    const pupil = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.0025, 14)),
      materials.pupil
    );
    pupil.position.set(0, 0, 0.0119);

    // Tear-duct caruncle at inner nasal corner
    const caruncle = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.002, 8, 8)),
      materials.lips
    );
    caruncle.position.set(-side * 0.0115, -0.0008, 0.005);

    // Fitted anatomical upper eyelid hood & lower lid using unified skinFace (almond contour)
    const upperLidGeo = trackGeo(
      new THREE.SphereGeometry(0.0137, 20, 12, 0, Math.PI, 0.14, Math.PI * 0.355)
    );
    upperLidGeo.scale(1.06, 0.92, 0.96);
    {
      const ulPos = upperLidGeo.attributes.position;
      for (let k = 0; k < ulPos.count; k++) {
        const ux = ulPos.getX(k);
        const uy = ulPos.getY(k);
        const uz = ulPos.getZ(k);
        const cornerDrop = 0.0048 * Math.pow(ux / 0.014, 2);
        ulPos.setXYZ(k, ux, uy - cornerDrop, uz);
      }
      finalizeGeo(upperLidGeo);
    }
    const upperLid = new THREE.Mesh(upperLidGeo, materials.skinFace);

    const lowerLidGeo = trackGeo(
      new THREE.SphereGeometry(0.0135, 18, 10, 0, Math.PI, Math.PI * 0.6, Math.PI * 0.25)
    );
    lowerLidGeo.scale(1.06, 0.9, 0.94);
    {
      const llPos = lowerLidGeo.attributes.position;
      for (let k = 0; k < llPos.count; k++) {
        const lx = llPos.getX(k);
        const ly = llPos.getY(k);
        const lz = llPos.getZ(k);
        const cornerLift = 0.0038 * Math.pow(lx / 0.014, 2);
        llPos.setXYZ(k, lx, ly + cornerLift, lz);
      }
      finalizeGeo(lowerLidGeo);
    }
    const lowerLid = new THREE.Mesh(lowerLidGeo, materials.skinFace);

    // Fine natural upper lash line matching the almond lid rim
    const lashPts = [
      new THREE.Vector3(-side * 0.0122, -0.0003, 0.0055),
      new THREE.Vector3(-side * 0.004, 0.0036, 0.0118),
      new THREE.Vector3(side * 0.004, 0.0036, 0.0118),
      new THREE.Vector3(side * 0.0122, -0.0002, 0.0055),
    ];
    const lashMesh = new THREE.Mesh(
      trackGeo(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lashPts), 12, 0.00095, 5, false)
      ),
      materials.eyebrow
    );

    eyeGroup.add(sclera, iris, pupil, caruncle, upperLid, lowerLid, lashMesh);
    head.add(eyeGroup);

    // Feathered Multi-Strand Eyebrows hugging the brow ridge
    const browOffsets = [
      { dy: -0.0012, dz: 0.0, r: 0.0021, scaleX: 1.0 },
      { dy: 0.0014, dz: -0.0008, r: 0.0019, scaleX: 0.94 },
      { dy: 0.0004, dz: 0.0006, r: 0.0017, scaleX: 0.85 },
    ];
    browOffsets.forEach((bo) => {
      const browPts = [
        new THREE.Vector3(side * 0.013, 0.119 + bo.dy, 0.095 + bo.dz),
        new THREE.Vector3(side * 0.026, 0.1235 + bo.dy, 0.0965 + bo.dz),
        new THREE.Vector3(side * 0.039, 0.123 + bo.dy, 0.091 + bo.dz),
        new THREE.Vector3(side * (0.013 + 0.038 * bo.scaleX), 0.1175 + bo.dy, 0.081 + bo.dz),
      ];
      head.add(
        createHairLock(browPts, bo.r, materials.eyebrow, geometries)
      );
    });

    // Multi-Part Sculpted Ear using unified skinFace
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.085, 0.088, -0.006);
    earGroup.rotation.y = side * -0.28;
    const earBase = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0165, 14, 12)),
      materials.skinFace
    );
    earBase.scale.set(0.38, 1.32, 0.78);
    earBase.castShadow = true;
    const earHelix = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0128, 0.0034, 8, 16, Math.PI * 1.45)),
      materials.skinFace
    );
    earHelix.rotation.y = Math.PI / 2;
    earHelix.scale.set(0.76, 1.32, 1);
    const earLobe = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0068, 10, 8)),
      materials.skinFace
    );
    earLobe.position.set(0, -0.018, 0.002);
    earLobe.scale.set(0.65, 1.0, 0.9);
    earGroup.add(earBase, earHelix, earLobe);
    head.add(earGroup);
  });

  // --- LAYERED HAIR VOLUME & SIGNATURE BRAID ---
  const hairCapGeo = trackGeo(
    new THREE.SphereGeometry(0.111, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.65)
  );
  hairCapGeo.scale(0.88, 1.13, 1.02);
  const hairCap = new THREE.Mesh(hairCapGeo, materials.hair);
  hairCap.position.set(0, 0.104, -0.008);
  hairCap.rotation.x = -0.32;
  hairCap.castShadow = true;
  head.add(hairCap);

  const lockSpecs: Array<{ pts: [number, number, number][]; r: number }> = [
    // Swept front volume & crown waves
    { pts: [[-0.018, 0.186, 0.075], [-0.044, 0.214, 0.03], [-0.068, 0.194, -0.05], [-0.068, 0.11, -0.106]], r: 0.022 },
    { pts: [[0.018, 0.188, 0.075], [0.048, 0.214, 0.025], [0.07, 0.192, -0.05], [0.068, 0.11, -0.106]], r: 0.022 },
    { pts: [[0.0, 0.193, 0.074], [0.006, 0.224, 0.015], [0.0, 0.198, -0.07], [0.0, 0.115, -0.116]], r: 0.025 },
    { pts: [[-0.038, 0.18, 0.065], [-0.065, 0.195, 0.005], [-0.082, 0.155, -0.068], [-0.074, 0.07, -0.102]], r: 0.019 },
    { pts: [[0.038, 0.18, 0.065], [0.065, 0.195, 0.005], [0.082, 0.155, -0.068], [0.074, 0.07, -0.102]], r: 0.019 },
    // Side framing locks behind ears
    { pts: [[-0.065, 0.165, 0.05], [-0.088, 0.145, 0.01], [-0.094, 0.095, -0.036], [-0.078, 0.036, -0.068]], r: 0.017 },
    { pts: [[0.065, 0.165, 0.05], [0.088, 0.145, 0.01], [0.094, 0.095, -0.036], [0.078, 0.036, -0.068]], r: 0.017 },
    // Tousled layered nape locks
    { pts: [[-0.048, 0.16, -0.074], [-0.054, 0.1, -0.109], [-0.05, 0.034, -0.102], [-0.044, -0.005, -0.086]], r: 0.019 },
    { pts: [[0.048, 0.16, -0.074], [0.054, 0.1, -0.109], [0.05, 0.034, -0.102], [0.044, -0.005, -0.086]], r: 0.019 },
    { pts: [[-0.02, 0.166, -0.084], [-0.022, 0.095, -0.116], [-0.02, 0.03, -0.106], [-0.016, -0.008, -0.088]], r: 0.02 },
    { pts: [[0.02, 0.166, -0.084], [0.022, 0.095, -0.116], [0.02, 0.03, -0.106], [0.016, -0.008, -0.088]], r: 0.02 },
    { pts: [[0.0, 0.155, -0.094], [0.0, 0.085, -0.119], [0.0, 0.022, -0.106], [0.0, -0.014, -0.086]], r: 0.018 },
    // Wispy stray tips around nape & sides
    { pts: [[-0.062, 0.1, -0.085], [-0.072, 0.045, -0.092], [-0.065, 0.0, -0.076]], r: 0.012 },
    { pts: [[0.062, 0.1, -0.085], [0.072, 0.045, -0.092], [0.065, 0.0, -0.076]], r: 0.012 },
  ];
  lockSpecs.forEach((spec) => {
    head.add(
      createHairLock(
        spec.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
        spec.r,
        materials.hair,
        geometries
      )
    );
  });

  // Helical Interlaced Side Braid on Right Temple (matching rear-right reference!)
  const braidCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.072, 0.15, 0.036),
    new THREE.Vector3(-0.092, 0.126, -0.005),
    new THREE.Vector3(-0.09, 0.092, -0.046),
    new THREE.Vector3(-0.076, 0.05, -0.076),
  ]);
  const braidBeadGeo = trackGeo(new THREE.SphereGeometry(0.0065, 8, 6));
  for (let b = 0; b <= 16; b++) {
    const t = b / 16;
    const pt = braidCurve.getPoint(t);
    const beadL = new THREE.Mesh(braidBeadGeo, materials.hair);
    beadL.position.copy(pt);
    beadL.position.y += Math.sin(t * Math.PI * 7) * 0.0025;
    beadL.position.x -= 0.002;
    beadL.scale.set(0.8, 1.15, 1.1);
    head.add(beadL);
  }

  // --- SEAMLESS ARMS, WRIST BRACERS & SCULPTED HANDS ---
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    // Anchored smoothly into sculpted torso acromion socket
    shoulder.position.set(side * 0.228, 0.436, -0.008);
    chest.add(shoulder);

    // Continuous Deltoid + Upper Arm mesh with spherical shoulder cap & elbow dome (zero seam!)
    const upperArmGeo = createAnatomicalLimbGeometry(
      0.295,
      [
        { t: 0, rx: 0.064, rz: 0.065 },
        { t: 0.18, rx: 0.062, rz: 0.065 },
        { t: 0.42, rx: 0.054, rz: 0.062 },
        { t: 0.72, rx: 0.048, rz: 0.051 },
        { t: 1, rx: 0.041, rz: 0.042 },
      ],
      28,
      0.054,
      0.038
    );
    const uaPos = upperArmGeo.attributes.position;
    for (let i = 0; i < uaPos.count; i++) {
      let ux = uaPos.getX(i);
      const uy = uaPos.getY(i);
      let uz = uaPos.getZ(i);
      const t = THREE.MathUtils.clamp(-uy / 0.295, 0, 1);
      if (uy < 0 && uy > -0.295) {
        if (uz > 0) {
          const bicep = Math.sin(
            THREE.MathUtils.clamp((t - 0.18) / 0.65, 0, 1) * Math.PI
          );
          uz += bicep * 0.0075;
        } else {
          const tricep = Math.sin(
            THREE.MathUtils.clamp((t - 0.12) / 0.55, 0, 1) * Math.PI
          );
          uz -= tricep * 0.0065;
        }
        // Smooth medial-to-lateral deltoid flare at top of arm
        const deltV =
          Math.exp(-Math.pow((t - 0.34) / 0.1, 2)) *
          (side * ux > 0.02 ? 0.0035 : 0);
        ux -= side * deltV;
      }
      // Pull inner upper shoulder dome slightly inward toward pec/trap tie-in
      if (uy > -0.06 && side * ux < 0) {
        ux -= side * 0.012 * Math.exp(-Math.pow((uy + 0.01) / 0.04, 2));
      }
      uaPos.setXYZ(i, ux, uy, uz);
    }
    trackGeo(finalizeGeo(upperArmGeo));
    const upperArm = new THREE.Mesh(upperArmGeo, materials.skinLimbs);
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.295, 0);
    shoulder.add(elbow);

    // Continuous Forearm with concentric elbow dome + distal wrist dome
    const forearmGeo = createAnatomicalLimbGeometry(
      0.265,
      [
        { t: 0, rx: 0.041, rz: 0.042 },
        { t: 0.22, rx: 0.049, rz: 0.05 },
        { t: 0.55, rx: 0.04, rz: 0.039 },
        { t: 0.85, rx: 0.032, rz: 0.031 },
        { t: 1, rx: 0.026, rz: 0.031 },
      ],
      26,
      0.038,
      0.024
    );
    const faPos = forearmGeo.attributes.position;
    for (let i = 0; i < faPos.count; i++) {
      let fx = faPos.getX(i);
      const fy = faPos.getY(i);
      let fz = faPos.getZ(i);
      if (fy < 0 && fy > -0.265) {
        const t = THREE.MathUtils.clamp(-fy / 0.265, 0, 1);
        const brach = Math.sin(THREE.MathUtils.clamp(t / 0.55, 0, 1) * Math.PI);
        if (fz > 0 && side * fx > 0) {
          fx += side * brach * 0.0048;
          fz += brach * 0.0048;
        }
      }
      faPos.setXYZ(i, fx, fy, fz);
    }
    trackGeo(finalizeGeo(forearmGeo));
    const forearm = new THREE.Mesh(forearmGeo, materials.skinLimbs);
    forearm.castShadow = true;
    forearm.receiveShadow = true;
    elbow.add(forearm);

    const bracer = new THREE.Mesh(
      trackGeo(
        createAnatomicalLimbGeometry(
          0.118,
          [
            { t: 0, rx: 0.041, rz: 0.041 },
            { t: 0.5, rx: 0.036, rz: 0.037 },
            { t: 1, rx: 0.031, rz: 0.035 },
          ],
          22
        )
      ),
      materials.leatherDark
    );
    bracer.position.y = -0.145;
    bracer.castShadow = true;
    elbow.add(bracer);

    const bandGeo = trackGeo(new THREE.TorusGeometry(0.038, 0.005, 6, 22));
    bandGeo.rotateX(Math.PI / 2);
    for (let b = 0; b < 5; b++) {
      const band = new THREE.Mesh(bandGeo, materials.leatherStrap);
      const t = b / 4;
      band.position.y = -0.155 - b * 0.024;
      band.rotation.z = (b % 2 === 0 ? 1 : -1) * 0.11;
      band.scale.set(1 - t * 0.16, 1, 0.96 - t * 0.08);
      elbow.add(band);
    }

    const bracerBuckle = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.012, 0.016, 0.008)),
      materials.metalBuckle
    );
    bracerBuckle.position.set(side * 0.035, -0.23, 0);
    elbow.add(bracerBuckle);

    const wrist = new THREE.Group();
    wrist.position.set(0, -0.265, 0);
    elbow.add(wrist);

    // Sculpted Organic Hand/Palm (continuous rounded wrist cap, palm hollow & thenar pad)
    const palmGeo = createAnatomicalLimbGeometry(
      0.078,
      [
        { t: 0, rx: 0.023, rz: 0.029 },
        { t: 0.35, rx: 0.016, rz: 0.034 },
        { t: 0.78, rx: 0.014, rz: 0.033 },
        { t: 1, rx: 0.01, rz: 0.028 },
      ],
      22,
      0.02,
      0.012
    );
    const pPos = palmGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      let px = pPos.getX(i);
      const py = pPos.getY(i);
      let pz = pPos.getZ(i);
      const t = THREE.MathUtils.clamp(-py / 0.078, 0, 1);
      if (py < 0) {
        // Integrated thenar thumb pad on anterior-inner palm
        const thenar =
          Math.exp(-Math.pow((t - 0.38) / 0.25, 2)) *
          Math.exp(-Math.pow((pz - 0.02) / 0.016, 2));
        if (side * px < 0) {
          px -= side * thenar * 0.007;
        }
        pz += thenar * 0.004;
        // Subtle palm concavity
        if (side * px < -0.004 && t > 0.25 && t < 0.85 && Math.abs(pz) < 0.016) {
          px += side * 0.003;
        }
      }
      pPos.setXYZ(i, px, py, pz);
    }
    trackGeo(finalizeGeo(palmGeo));
    const palm = new THREE.Mesh(palmGeo, materials.skinLimbs);
    palm.castShadow = true;
    palm.receiveShadow = true;
    wrist.add(palm);

    // Articulated 2-segment Thumb (forward & naturally opposed toward palm)
    const thumbGroup = new THREE.Group();
    thumbGroup.position.set(side * -0.012, -0.024, 0.032);
    thumbGroup.rotation.set(0.42, 0, -side * 0.14);
    const thumbProx = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.0082, 0.024, 4, 10)),
      materials.skinLimbs
    );
    thumbProx.position.y = -0.015;
    const thumbDist = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.007, 0.02, 4, 10)),
      materials.skinLimbs
    );
    thumbDist.position.set(side * -0.003, -0.037, 0.004);
    thumbDist.rotation.z = -side * 0.26;
    thumbGroup.add(thumbProx, thumbDist);
    wrist.add(thumbGroup);

    // 4 Articulated 2-Segment Fingers with seamless knuckle caps
    const fingerSpecs = [
      { z: 0.022, len: 0.032, len2: 0.026, r: 0.0068, curl1: 0.22, curl2: 0.34 },
      { z: 0.007, len: 0.036, len2: 0.03, r: 0.0072, curl1: 0.3, curl2: 0.42 },
      { z: -0.008, len: 0.033, len2: 0.027, r: 0.0068, curl1: 0.38, curl2: 0.5 },
      { z: -0.022, len: 0.027, len2: 0.022, r: 0.006, curl1: 0.46, curl2: 0.56 },
    ];
    fingerSpecs.forEach((f) => {
      const fg = new THREE.Group();
      fg.position.set(side * -0.002, -0.076, f.z);
      fg.rotation.z = -side * f.curl1;

      const mcp = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(f.r * 1.05, 8, 8)),
        materials.skinLimbs
      );
      const prox = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(f.r, f.len * 0.65, 4, 8)),
        materials.skinLimbs
      );
      prox.position.y = -f.len * 0.5;
      prox.castShadow = true;

      const distJoint = new THREE.Group();
      distJoint.position.y = -f.len;
      distJoint.rotation.z = -side * f.curl2;
      const pip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(f.r * 0.94, 8, 8)),
        materials.skinLimbs
      );
      const dist = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(f.r * 0.85, f.len2 * 0.65, 4, 8)),
        materials.skinLimbs
      );
      dist.position.y = -f.len2 * 0.5;
      dist.castShadow = true;
      distJoint.add(pip, dist);

      fg.add(mcp, prox, distJoint);
      wrist.add(fg);
    });

    return { shoulder, elbow, wrist };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- LEGS, TWO-TONE SHORTS OVERLAYS, CALF WRAPS & SCULPTED BARE FEET ---
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, -0.03, 0);
    hips.add(hip);

    // Thigh with smooth hip cap & distal knee condyle dome
    const thigh = new THREE.Mesh(
      trackGeo(
        createAnatomicalLimbGeometry(
          0.43,
          [
            { t: 0, rx: 0.095, rz: 0.096 },
            { t: 0.35, rx: 0.09, rz: 0.092 },
            { t: 0.72, rx: 0.074, rz: 0.076 },
            { t: 1, rx: 0.056, rz: 0.058 },
          ],
          26,
          0.058,
          0.048
        )
      ),
      materials.skinLimbs
    );
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    // Shorts Upper Thigh Linen Sleeve
    const shortLinen = new THREE.Mesh(
      trackGeo(
        createAnatomicalLimbGeometry(
          0.31,
          [
            { t: 0, rx: 0.104, rz: 0.105 },
            { t: 0.45, rx: 0.098, rz: 0.1 },
            { t: 1, rx: 0.088, rz: 0.09 },
          ],
          24
        )
      ),
      materials.linen
    );
    shortLinen.position.y = 0.015;
    shortLinen.castShadow = true;
    shortLinen.receiveShadow = true;
    hip.add(shortLinen);

    // Curved Two-Tone Leather Thigh Overlay (cleanly pulled underneath linen on upper inner thigh)
    const shortLeatherGeo = createAnatomicalLimbGeometry(
      0.305,
      [
        { t: 0, rx: 0.107, rz: 0.107 },
        { t: 0.5, rx: 0.102, rz: 0.103 },
        { t: 1, rx: 0.092, rz: 0.093 },
      ],
      28
    );
    const slPos = shortLeatherGeo.attributes.position;
    for (let i = 0; i < slPos.count; i++) {
      const vx = slPos.getX(i);
      const vy = slPos.getY(i);
      const vz = slPos.getZ(i);
      const t = THREE.MathUtils.clamp(-vy / 0.305, 0, 1);
      const curveCutoff = 0.72 - Math.max(0, side * vx) * 2.1;
      if (t < curveCutoff && side * vx < 0.045) {
        slPos.setXYZ(i, vx * 0.86, vy, vz * 0.86);
      }
    }
    trackGeo(finalizeGeo(shortLeatherGeo));
    const shortLeather = new THREE.Mesh(shortLeatherGeo, materials.leatherDark);
    shortLeather.position.y = 0.014;
    shortLeather.castShadow = true;
    shortLeather.receiveShadow = true;
    hip.add(shortLeather);

    // Outer Thigh Side Lacing + Metallic Eyelets + Dangling Lace Tails
    const seamStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.012, 0.25, 0.028)),
      materials.leatherStrap
    );
    seamStrip.position.set(side * 0.097, -0.145, 0);
    hip.add(seamStrip);

    const sideEyeletGeo = trackGeo(new THREE.TorusGeometry(0.004, 0.0014, 6, 10));
    sideEyeletGeo.rotateY(Math.PI / 2);
    for (let r = 0; r < 5; r++) {
      const ey = -0.055 - r * 0.045;
      [-0.01, 0.01].forEach((ez) => {
        const eyMesh = new THREE.Mesh(sideEyeletGeo, materials.metalBuckle);
        eyMesh.position.set(side * 0.104, ey, ez);
        hip.add(eyMesh);
      });
      const laceCross1 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.036, 6)),
        materials.leatherCord
      );
      laceCross1.position.set(side * 0.105, ey, 0);
      laceCross1.rotation.x = 0.72;
      const laceCross2 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.036, 6)),
        materials.leatherCord
      );
      laceCross2.position.set(side * 0.105, ey, 0);
      laceCross2.rotation.x = -0.72;
      hip.add(laceCross1, laceCross2);
    }

    const thighTail1 = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0022, 0.0018, 0.095, 6)),
      materials.leatherCord
    );
    thighTail1.position.set(side * 0.103, -0.315, 0.012);
    thighTail1.rotation.z = side * 0.08;
    const thighTail2 = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0022, 0.0018, 0.085, 6)),
      materials.leatherCord
    );
    thighTail2.position.set(side * 0.103, -0.31, -0.012);
    thighTail2.rotation.z = side * 0.12;
    hip.add(thighTail1, thighTail2);

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    // Shin with integrated proximal knee dome (sculpted patella) & distal ankle dome
    const shinGeo = createAnatomicalLimbGeometry(
      0.415,
      [
        { t: 0, rx: 0.055, rz: 0.058 },
        { t: 0.28, rx: 0.063, rz: 0.067 },
        { t: 0.68, rx: 0.044, rz: 0.048 },
        { t: 1, rx: 0.035, rz: 0.039 },
      ],
      24,
      0.048,
      0.032
    );
    const shPos = shinGeo.attributes.position;
    for (let i = 0; i < shPos.count; i++) {
      const sx = shPos.getX(i);
      const sy = shPos.getY(i);
      let sz = shPos.getZ(i);
      // Integrated subtle patella contour on anterior knee dome
      if (sz > 0.02 && sy > -0.035 && sy < 0.035) {
        const pat =
          Math.exp(-Math.pow(sx / 0.028, 2)) *
          Math.exp(-Math.pow(sy / 0.022, 2));
        sz += pat * 0.008;
      }
      shPos.setXYZ(i, sx, sy, sz);
    }
    trackGeo(finalizeGeo(shinGeo));
    const shin = new THREE.Mesh(shinGeo, materials.skinLimbs);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    const shinWrap = new THREE.Mesh(
      trackGeo(
        createAnatomicalLimbGeometry(
          0.295,
          [
            { t: 0, rx: 0.066, rz: 0.069 },
            { t: 0.2, rx: 0.067, rz: 0.07 },
            { t: 0.6, rx: 0.05, rz: 0.053 },
            { t: 1, rx: 0.042, rz: 0.045 },
          ],
          22
        )
      ),
      materials.leatherDark
    );
    shinWrap.position.y = -0.115;
    shinWrap.castShadow = true;
    shinWrap.receiveShadow = true;
    knee.add(shinWrap);

    for (let w = 0; w < 7; w++) {
      const t = w / 6;
      const rad = THREE.MathUtils.lerp(0.068, 0.044, t);
      const strapRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(rad, 0.0055, 6, 22)),
        materials.leatherStrap
      );
      strapRing.rotation.x = Math.PI / 2 + (w % 2 === 0 ? 0.12 : -0.12);
      strapRing.position.y = -0.13 - w * 0.043;
      knee.add(strapRing);
    }

    const calfTab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.01, 0.038, 0.014)),
      materials.leatherStrap
    );
    calfTab.position.set(side * 0.068, -0.145, 0);
    calfTab.rotation.z = side * -0.18;
    knee.add(calfTab);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.415, 0);
    knee.add(ankle);

    // Sculpted Continuous Foot (seamless ankle dome, rounded heel, medial arch & metatarsal bed)
    const footGeo = new THREE.CylinderGeometry(1, 1, 0.182, 24, 18, false);
    footGeo.rotateX(Math.PI / 2);
    footGeo.translate(0, -0.032, 0.051);
    const ftPos = footGeo.attributes.position;
    for (let i = 0; i < ftPos.count; i++) {
      let fx = ftPos.getX(i);
      let fy = ftPos.getY(i);
      const fz = ftPos.getZ(i);
      const tZ = THREE.MathUtils.clamp((fz + 0.04) / 0.182, 0, 1);

      const heelRound =
        tZ < 0.14 ? Math.sqrt(Math.max(0.06, tZ / 0.14)) : 1.0;
      const width =
        THREE.MathUtils.lerp(
          0.033,
          0.041,
          THREE.MathUtils.smoothstep(tZ, 0.15, 0.85)
        ) * heelRound;
      const height =
        THREE.MathUtils.lerp(
          0.032,
          0.015,
          THREE.MathUtils.smoothstep(tZ, 0.22, 0.92)
        ) * heelRound;
      const yCenter = THREE.MathUtils.lerp(
        -0.022,
        -0.041,
        THREE.MathUtils.smoothstep(tZ, 0.18, 0.85)
      );

      fx *= width;
      fy = yCenter + (fy + 0.032) * height;

      // Grounded plantar sole flat bottom + raised medial arch
      if (fy < -0.054) fy = -0.054;
      if (tZ > 0.25 && tZ < 0.65 && side * fx < 0 && fy < -0.044) {
        const archT = Math.sin(((tZ - 0.25) / 0.4) * Math.PI);
        fy += archT * 0.008 * Math.min(1, (-side * fx) / 0.025);
      }
      // Smooth talus/ankle rise at z ~ 0 to fuse seamlessly with distal shin ankle dome
      if (tZ > 0.08 && tZ < 0.38 && fy > yCenter) {
        const talus = Math.sin(((tZ - 0.08) / 0.3) * Math.PI);
        fy += talus * 0.018;
      }

      ftPos.setXYZ(i, fx, fy, fz);
    }
    trackGeo(finalizeGeo(footGeo));
    const footMesh = new THREE.Mesh(footGeo, materials.skinLimbs);
    footMesh.castShadow = true;
    footMesh.receiveShadow = true;
    ankle.add(footMesh);

    const footWrap1 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.045, 0.008, 6, 18)),
      materials.leatherDark
    );
    footWrap1.scale.set(0.86, 0.65, 1.3);
    footWrap1.position.set(0, -0.026, 0.042);
    footWrap1.rotation.x = 0.35;
    const footWrap2 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.044, 0.0075, 6, 18)),
      materials.leatherStrap
    );
    footWrap2.scale.set(0.88, 0.62, 1.25);
    footWrap2.position.set(0, -0.03, 0.068);
    footWrap2.rotation.x = 0.25;
    ankle.add(footWrap1, footWrap2);

    const toeOffsets = [
      { x: -side * 0.026, r: 0.011, len: 0.032 },
      { x: -side * 0.01, r: 0.0088, len: 0.032 },
      { x: side * 0.005, r: 0.0082, len: 0.029 },
      { x: side * 0.018, r: 0.0075, len: 0.025 },
      { x: side * 0.03, r: 0.0068, len: 0.021 },
    ];
    toeOffsets.forEach((toe) => {
      const toeMesh = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(toe.r, toe.len * 0.55, 4, 8)),
        materials.skinLimbs
      );
      toeMesh.rotation.x = Math.PI / 2;
      toeMesh.position.set(toe.x, -0.045, 0.14 + toe.len * 0.18);
      toeMesh.castShadow = true;
      ankle.add(toeMesh);
    });

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftWrist: leftArm.wrist,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightWrist: rightArm.wrist,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    beltTongue,
    cords,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
    },
  };
}

export function updateCharacterAnimation(
  rig: CharacterRig,
  input: CharacterAnimInput
) {
  const {
    speed,
    maxSpeed,
    verticalVelocity,
    isGrounded,
    elapsed,
    stridePhase,
    turnRate,
    dt,
  } = input;

  const moveBlend = THREE.MathUtils.clamp(
    speed / Math.max(0.01, maxSpeed * 0.6),
    0,
    1
  );
  const runBlend = THREE.MathUtils.clamp(
    (speed - maxSpeed * 0.55) / (maxSpeed * 0.45),
    0,
    1
  );

  const breath = Math.sin(elapsed * 1.9);
  const idleSway = Math.sin(elapsed * 0.9);

  let hipY = 0.93;
  let hipRoll = 0;
  let hipYaw = 0;
  let spinePitch = 0.02 + breath * 0.012;
  let spineYaw = 0;

  let lHipPitch = 0;
  let rHipPitch = 0;
  let lKneePitch = 0;
  let rKneePitch = 0;
  let lAnklePitch = 0;
  let rAnklePitch = 0;

  let lShoulderPitch = 0.04;
  let rShoulderPitch = 0.04;
  // Outward abduction: negative Z pushes Left (-X) outward, positive Z pushes Right (+X) outward
  let lShoulderRoll = -0.17;
  let rShoulderRoll = 0.17;
  // Slight inward forearm pronation toward body centerline
  let lShoulderYaw = 0.12;
  let rShoulderYaw = -0.12;
  let lElbowPitch = -0.24;
  let rElbowPitch = -0.24;
  let lWristPitch = 0.04;
  let rWristPitch = 0.04;
  let lWristRoll = 0.07;
  let rWristRoll = -0.07;

  if (!isGrounded) {
    const lift = THREE.MathUtils.clamp(verticalVelocity / 6, -1, 1);
    hipY = 0.96;
    spinePitch = 0.12 - lift * 0.08;
    lHipPitch = -0.55;
    lKneePitch = 0.85;
    rHipPitch = -0.22;
    rKneePitch = 0.45;
    lShoulderPitch = -0.48 - lift * 0.25;
    rShoulderPitch = -0.36 - lift * 0.2;
    lShoulderRoll = -0.42;
    rShoulderRoll = 0.42;
    lShoulderYaw = 0.22;
    rShoulderYaw = -0.22;
    lElbowPitch = -0.58;
    rElbowPitch = -0.52;
    lWristPitch = -0.15;
    rWristPitch = -0.15;
  } else if (moveBlend > 0.03) {
    const s = Math.sin(stridePhase);
    const c = Math.cos(stridePhase);
    const legAmp = THREE.MathUtils.lerp(0.42, 0.72, runBlend) * moveBlend;
    const armAmp = THREE.MathUtils.lerp(0.36, 0.74, runBlend) * moveBlend;

    hipY = 0.93 - Math.abs(c) * (0.025 + runBlend * 0.025) * moveBlend;
    hipRoll = s * 0.055 * moveBlend;
    hipYaw = s * 0.085 * moveBlend;

    spinePitch = (0.06 + runBlend * 0.14) * moveBlend;
    spineYaw = -s * 0.14 * moveBlend;

    lHipPitch = -s * legAmp;
    rHipPitch = s * legAmp;

    lKneePitch = Math.max(0, c * (0.55 + runBlend * 0.45) + 0.12) * moveBlend;
    rKneePitch = Math.max(0, -c * (0.55 + runBlend * 0.45) + 0.12) * moveBlend;

    lAnklePitch = -lHipPitch * 0.25 - lKneePitch * 0.25;
    rAnklePitch = -rHipPitch * 0.25 - rKneePitch * 0.25;

    // Fluid multi-axis arm swing
    lShoulderPitch = s * armAmp + 0.04;
    rShoulderPitch = -s * armAmp + 0.04;

    // Arm abducts cleanly outward to clear hips/pouches and lifts slightly at swing peaks
    lShoulderRoll = -0.2 - (0.04 + Math.abs(s) * 0.05) * moveBlend - runBlend * 0.05;
    rShoulderRoll = 0.2 + (0.04 + Math.abs(s) * 0.05) * moveBlend + runBlend * 0.05;

    // Natural cross-body inward arc on forward swing
    const lForward = Math.max(0, -s);
    const rForward = Math.max(0, s);
    lShoulderYaw = 0.12 + lForward * (0.22 + runBlend * 0.18) * moveBlend;
    rShoulderYaw = -0.12 - rForward * (0.22 + runBlend * 0.18) * moveBlend;

    lElbowPitch =
      -0.22 -
      lForward * (0.38 + runBlend * 0.55) * moveBlend -
      runBlend * 0.42;
    rElbowPitch =
      -0.22 -
      rForward * (0.38 + runBlend * 0.55) * moveBlend -
      runBlend * 0.42;

    // Lagging secondary wrist follow-through
    const lLag = Math.sin(stridePhase - 0.55);
    const rLag = -lLag;
    lWristPitch = lLag * (0.16 + runBlend * 0.12) * moveBlend;
    rWristPitch = rLag * (0.16 + runBlend * 0.12) * moveBlend;
    lWristRoll = 0.07 - Math.cos(stridePhase - 0.4) * 0.1 * moveBlend;
    rWristRoll = -0.07 + Math.cos(stridePhase - 0.4) * 0.1 * moveBlend;
  } else {
    // Organic relaxed idle micro-motion
    const armIdleL = Math.sin(elapsed * 1.15);
    const armIdleR = Math.sin(elapsed * 1.15 + 0.7);
    const wristIdleL = Math.sin(elapsed * 1.15 - 0.65);
    const wristIdleR = Math.sin(elapsed * 1.15 + 0.05);

    hipRoll = idleSway * 0.013;
    lShoulderPitch = 0.04 + armIdleL * 0.025;
    rShoulderPitch = 0.04 + armIdleR * 0.022;
    lShoulderRoll = -0.17 - breath * 0.016;
    rShoulderRoll = 0.17 + breath * 0.016;
    lShoulderYaw = 0.12 + armIdleL * 0.03;
    rShoulderYaw = -0.12 - armIdleR * 0.03;
    lElbowPitch = -0.24 + breath * 0.022 + armIdleL * 0.03;
    rElbowPitch = -0.24 + breath * 0.022 + armIdleR * 0.03;
    lWristPitch = 0.04 + wristIdleL * 0.045;
    rWristPitch = 0.04 + wristIdleR * 0.045;
    lWristRoll = 0.07 + wristIdleL * 0.03;
    rWristRoll = -0.07 - wristIdleR * 0.03;
  }

  const damp = (curr: number, target: number, lambda = 12) =>
    THREE.MathUtils.damp(curr, target, lambda, dt);

  rig.hips.position.y = damp(rig.hips.position.y, hipY, 14);
  rig.hips.rotation.z = damp(rig.hips.rotation.z, hipRoll, 12);
  rig.hips.rotation.y = damp(rig.hips.rotation.y, hipYaw, 12);

  rig.spine.rotation.x = damp(rig.spine.rotation.x, spinePitch, 10);
  rig.spine.rotation.y = damp(rig.spine.rotation.y, spineYaw, 10);
  rig.spine.rotation.z = damp(
    rig.spine.rotation.z,
    THREE.MathUtils.clamp(-turnRate * 0.06, -0.12, 0.12),
    8
  );

  const chestBreathScale = 1 + breath * 0.011 * (1 - moveBlend * 0.5);
  rig.chest.scale.set(chestBreathScale, 1, chestBreathScale);

  // Subtle shoulder breathing lift
  const shoulderLift = 0.436 + breath * 0.0045 * (1 - moveBlend * 0.4);
  rig.leftShoulder.position.y = damp(rig.leftShoulder.position.y, shoulderLift, 10);
  rig.rightShoulder.position.y = damp(rig.rightShoulder.position.y, shoulderLift, 10);

  rig.head.rotation.y = damp(
    rig.head.rotation.y,
    THREE.MathUtils.clamp(turnRate * 0.12, -0.35, 0.35) +
      idleSway * 0.04 * (1 - moveBlend),
    8
  );
  rig.head.rotation.x = damp(
    rig.head.rotation.x,
    -spinePitch * 0.35 + breath * 0.01,
    8
  );

  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, lHipPitch, 16);
  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, rHipPitch, 16);
  rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, lKneePitch, 16);
  rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, rKneePitch, 16);
  rig.leftAnkle.rotation.x = damp(rig.leftAnkle.rotation.x, lAnklePitch, 16);
  rig.rightAnkle.rotation.x = damp(rig.rightAnkle.rotation.x, rAnklePitch, 16);

  rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, lShoulderPitch, 13);
  rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, rShoulderPitch, 13);
  rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, lShoulderRoll, 11);
  rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, rShoulderRoll, 11);
  rig.leftShoulder.rotation.y = damp(rig.leftShoulder.rotation.y, lShoulderYaw, 11);
  rig.rightShoulder.rotation.y = damp(rig.rightShoulder.rotation.y, rShoulderYaw, 11);

  rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, lElbowPitch, 13);
  rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, rElbowPitch, 13);

  rig.leftWrist.rotation.x = damp(rig.leftWrist.rotation.x, lWristPitch, 14);
  rig.rightWrist.rotation.x = damp(rig.rightWrist.rotation.x, rWristPitch, 14);
  rig.leftWrist.rotation.z = damp(rig.leftWrist.rotation.z, lWristRoll, 12);
  rig.rightWrist.rotation.z = damp(rig.rightWrist.rotation.z, rWristRoll, 12);

  const strideBounce = Math.sin(stridePhase * 2) * moveBlend;
  rig.beltTongue.rotation.x = damp(
    rig.beltTongue.rotation.x,
    -0.08 - moveBlend * 0.22 - strideBounce * 0.12,
    12
  );
  rig.beltTongue.rotation.z = damp(
    rig.beltTongue.rotation.z,
    Math.sin(stridePhase) * 0.14 * moveBlend + Math.sin(elapsed * 2.3) * 0.02,
    12
  );

  rig.cords.forEach((cord, idx) => {
    cord.rotation.x = damp(
      cord.rotation.x,
      -0.06 - moveBlend * 0.25 + Math.sin(stridePhase + idx) * 0.15 * moveBlend,
      12
    );
  });
}
