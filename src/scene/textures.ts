import * as THREE from 'three';

export interface CharacterMaterialSet {
  skinFace: THREE.MeshPhysicalMaterial;
  skinTorso: THREE.MeshPhysicalMaterial;
  skinLimbs: THREE.MeshPhysicalMaterial;
  hair: THREE.MeshStandardMaterial;
  eyebrow: THREE.MeshStandardMaterial;
  sclera: THREE.MeshPhysicalMaterial;
  iris: THREE.MeshPhysicalMaterial;
  pupil: THREE.MeshBasicMaterial;
  lips: THREE.MeshPhysicalMaterial;
  linen: THREE.MeshStandardMaterial;
  leatherDark: THREE.MeshStandardMaterial;
  leatherStrap: THREE.MeshStandardMaterial;
  leatherCord: THREE.MeshStandardMaterial;
  metalBuckle: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export interface EnvironmentMaterialSet {
  terrain: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneMossy: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  ember: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createPrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a true tangent-space RGB Normal Map
 * for realistic micro-surface specular and shadow relief.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return finalizeTexture(outCanvas, false, anisotropy, repeatX, repeatY);
}

export function createCharacterMaterials(
  maxAnisotropy: number
): CharacterMaterialSet {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (t: THREE.Texture) => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Skin micro-pore height -> tangent-space normal map + roughness map
  const skinHeightC = makeCanvas(256, 256);
  const skinRoughC = makeCanvas(256, 256);
  {
    const rng = createPrng(101);
    skinHeightC.ctx.fillStyle = '#808080';
    skinHeightC.ctx.fillRect(0, 0, 256, 256);
    skinRoughC.ctx.fillStyle = '#8e8e8e'; // ~0.55 roughness base
    skinRoughC.ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 9500; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const v = Math.floor(104 + rng() * 44);
      skinHeightC.ctx.fillStyle = `rgb(${v},${v},${v})`;
      skinHeightC.ctx.fillRect(x, y, 1.4, 1.4);

      const rv = Math.floor(118 + rng() * 45);
      skinRoughC.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      skinRoughC.ctx.fillRect(x, y, 2, 2);
    }
  }
  const skinNormalTex = trackTex(
    heightCanvasToNormalTexture(skinHeightC.canvas, 1.15, maxAnisotropy, 5, 5)
  );
  const skinRoughTex = trackTex(
    finalizeTexture(skinRoughC.canvas, false, maxAnisotropy, 5, 5)
  );

  // Shared unified skin base color across face, torso, neck, and limbs so joints have zero color seam
  const SKIN_BASE = '#d5a27f';

  // 2. High-res Anatomical Torso Texture (1024x1024)
  const torsoC = makeCanvas(1024, 1024);
  {
    const { ctx } = torsoC;
    const rng = createPrng(202);

    ctx.fillStyle = SKIN_BASE;
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle organic epidermal variation (kept gentle near top collar & sides for seamless joint tie-in)
    for (let i = 0; i < 3200; i++) {
      const x = rng() * 1024;
      const y = rng() * 1024;
      const r = 3 + rng() * 14;
      ctx.fillStyle =
        rng() > 0.5
          ? 'rgba(232, 184, 150, 0.038)'
          : 'rgba(170, 114, 82, 0.035)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const softEllipse = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      colorInner: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      g.addColorStop(0, colorInner);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Sternum hollow & clavicular warmth
    softEllipse(512, 178, 22, 20, 'rgba(136, 82, 54, 0.34)');
    softEllipse(432, 195, 92, 20, 'rgba(248, 212, 186, 0.28)');
    softEllipse(592, 195, 92, 20, 'rgba(248, 212, 186, 0.28)');
    softEllipse(436, 218, 80, 16, 'rgba(138, 84, 56, 0.2)');
    softEllipse(588, 218, 80, 16, 'rgba(138, 84, 56, 0.2)');

    // Sternum groove & Pectoralis major
    softEllipse(512, 316, 14, 108, 'rgba(140, 84, 54, 0.34)');
    softEllipse(428, 308, 86, 60, 'rgba(248, 214, 188, 0.24)');
    softEllipse(596, 308, 86, 60, 'rgba(248, 214, 188, 0.24)');
    softEllipse(428, 370, 84, 20, 'rgba(128, 74, 48, 0.32)');
    softEllipse(596, 370, 84, 20, 'rgba(128, 74, 48, 0.32)');

    // Realistic muted rose-terracotta areolae & nipples
    const drawNipple = (nx: number, ny: number) => {
      softEllipse(nx, ny, 15, 12, 'rgba(164, 102, 78, 0.78)');
      softEllipse(nx, ny, 5.5, 5, 'rgba(135, 76, 58, 0.9)');
    };
    drawNipple(402, 344);
    drawNipple(622, 344);

    // Linea alba & 8-pack rectus abdominis
    softEllipse(512, 665, 10, 215, 'rgba(134, 80, 52, 0.32)');
    const abRows = [475, 568, 665, 780];
    abRows.forEach((y, idx) => {
      const h = idx === 3 ? 54 : 38;
      softEllipse(474, y, 36, h, 'rgba(246, 208, 180, 0.24)');
      softEllipse(550, y, 36, h, 'rgba(246, 208, 180, 0.24)');
      if (idx < 3) {
        softEllipse(474, y + 44, 38, 10, 'rgba(128, 74, 48, 0.3)');
        softEllipse(550, y + 44, 38, 10, 'rgba(128, 74, 48, 0.3)');
      }
    });

    // Linea semilunaris & external obliques (V-taper)
    softEllipse(418, 650, 18, 195, 'rgba(130, 78, 50, 0.28)');
    softEllipse(606, 650, 18, 195, 'rgba(130, 78, 50, 0.28)');
    softEllipse(382, 735, 32, 95, 'rgba(242, 200, 172, 0.16)');
    softEllipse(642, 735, 32, 95, 'rgba(242, 200, 172, 0.16)');

    // Serratus anterior ribs
    for (let r = 0; r < 4; r++) {
      softEllipse(364, 425 + r * 40, 34, 13, 'rgba(245, 204, 176, 0.2)');
      softEllipse(660, 425 + r * 40, 34, 13, 'rgba(245, 204, 176, 0.2)');
    }

    // Navel
    softEllipse(512, 742, 9, 12, 'rgba(98, 54, 34, 0.78)');
    softEllipse(512, 748, 6, 4, 'rgba(238, 198, 170, 0.3)');

    // BACK TORSO (x=0 / x=1024)
    const drawBackAt = (bx: number) => {
      softEllipse(bx, 470, 17, 290, 'rgba(124, 74, 48, 0.38)');
      softEllipse(bx, 200, 118, 60, 'rgba(245, 206, 178, 0.22)');
      softEllipse(bx - 92, 300, 68, 72, 'rgba(246, 208, 180, 0.25)');
      softEllipse(bx + 92, 300, 68, 72, 'rgba(246, 208, 180, 0.25)');
      softEllipse(bx - 108, 354, 58, 20, 'rgba(130, 78, 52, 0.24)');
      softEllipse(bx + 108, 354, 58, 20, 'rgba(130, 78, 52, 0.24)');
      softEllipse(bx - 38, 565, 28, 165, 'rgba(242, 200, 172, 0.2)');
      softEllipse(bx + 38, 565, 28, 165, 'rgba(242, 200, 172, 0.2)');
      softEllipse(bx - 42, 745, 12, 12, 'rgba(128, 76, 52, 0.26)');
      softEllipse(bx + 42, 745, 12, 12, 'rgba(128, 76, 52, 0.26)');
    };
    drawBackAt(0);
    drawBackAt(1024);

    // Softly feather the top neck collar ring (y=0..56) back to exact SKIN_BASE for an invisible torso-to-neck seam
    const collarFade = ctx.createLinearGradient(0, 0, 0, 64);
    collarFade.addColorStop(0, 'rgba(213, 162, 127, 1)');
    collarFade.addColorStop(0.55, 'rgba(213, 162, 127, 0.45)');
    collarFade.addColorStop(1, 'rgba(213, 162, 127, 0)');
    ctx.fillStyle = collarFade;
    ctx.fillRect(0, 0, 1024, 64);
  }
  const torsoTex = trackTex(
    finalizeTexture(torsoC.canvas, true, maxAnisotropy, 1, 1)
  );

  // 3. UV-Calibrated Detailed Facial Albedo Texture (1024x1024)
  const faceC = makeCanvas(1024, 1024);
  {
    const { ctx } = faceC;
    const rng = createPrng(303);

    ctx.fillStyle = SKIN_BASE;
    ctx.fillRect(0, 0, 1024, 1024);

    // Natural skin tone mottling & fine freckles
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(232,186,154,0.04)' : 'rgba(166,112,82,0.038)';
      ctx.beginPath();
      ctx.arc(rng() * 1024, rng() * 1024, 2 + rng() * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    const soft = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      c: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
      g.addColorStop(0, c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Forehead highlight, bridge of nose, zygomatic warmth & subsurface cheek flush
    soft(512, 365, 98, 42, 'rgba(248, 214, 188, 0.24)');
    soft(512, 520, 13, 62, 'rgba(248, 214, 188, 0.25)'); // nose dorsum light
    soft(512, 573, 18, 13, 'rgba(218, 138, 110, 0.22)'); // warm nose tip
    soft(430, 548, 52, 36, 'rgba(202, 116, 92, 0.22)'); // right malar flush
    soft(594, 548, 52, 36, 'rgba(202, 116, 92, 0.22)'); // left malar flush
    soft(402, 608, 40, 48, 'rgba(132, 82, 58, 0.16)'); // hollow below cheekbone
    soft(622, 608, 40, 48, 'rgba(132, 82, 58, 0.16)');

    // Orbital sockets (eyes sit exactly around x=458 / 566, y=486)
    soft(458, 486, 36, 22, 'rgba(116, 68, 50, 0.34)');
    soft(566, 486, 36, 22, 'rgba(116, 68, 50, 0.34)');
    // Subtle lower-lid tear trough & warm inner eye corner
    soft(458, 504, 28, 10, 'rgba(128, 82, 68, 0.22)');
    soft(566, 504, 28, 10, 'rgba(128, 82, 68, 0.22)');
    soft(480, 489, 8, 6, 'rgba(182, 108, 92, 0.35)');
    soft(544, 489, 8, 6, 'rgba(182, 108, 92, 0.35)');

    // Soft feathered eyebrow underpainting (brows at y=432..446)
    const drawBrowBase = (side: -1 | 1) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(42, 28, 19, 0.45)';
      ctx.lineCap = 'round';
      for (let h = 0; h < 38; h++) {
        const t = h / 37;
        const bx = 512 + side * (22 + t * 56);
        const by = 442 - Math.sin(t * Math.PI) * 9 + t * 4;
        ctx.lineWidth = 1.6 - t * 0.6;
        ctx.beginPath();
        ctx.moveTo(bx, by + 4);
        ctx.lineTo(bx + side * 4, by - 5);
        ctx.stroke();
      }
      ctx.restore();
    };
    drawBrowBase(-1);
    drawBrowBase(1);

    // Nose lateral shadows & shaded nostril recesses (nostrils at x=498, 526, y=589)
    soft(487, 546, 11, 44, 'rgba(134, 82, 58, 0.24)');
    soft(537, 546, 11, 44, 'rgba(134, 82, 58, 0.24)');
    soft(498, 591, 9, 6, 'rgba(64, 34, 24, 0.72)');
    soft(526, 591, 9, 6, 'rgba(64, 34, 24, 0.72)');
    soft(512, 600, 18, 7, 'rgba(124, 72, 50, 0.24)'); // columella underside shadow

    // Subtle nasolabial folds & philtrum (y=614)
    soft(478, 628, 14, 34, 'rgba(138, 86, 62, 0.14)');
    soft(546, 628, 14, 34, 'rgba(138, 86, 62, 0.14)');
    soft(512, 616, 7, 16, 'rgba(128, 78, 56, 0.24)');
    soft(505, 616, 3, 15, 'rgba(246, 212, 188, 0.22)');
    soft(519, 616, 3, 15, 'rgba(246, 212, 188, 0.22)');

    // Sculpted Integrated Lips (Cupid's bow y=633, mouth line y=653, lower lip bottom y=677, corners x=474..550)
    // Soft outer vermilion warmth so lips blend organically into skin
    soft(512, 655, 42, 22, 'rgba(182, 110, 94, 0.38)');
    // Upper lip with Cupid's bow M-shape
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(474, 653);
    ctx.quadraticCurveTo(494, 634, 504, 634);
    ctx.quadraticCurveTo(512, 640, 520, 634);
    ctx.quadraticCurveTo(530, 634, 550, 653);
    ctx.quadraticCurveTo(512, 657, 474, 653);
    ctx.closePath();
    const upperLipGrad = ctx.createLinearGradient(0, 632, 0, 656);
    upperLipGrad.addColorStop(0, 'rgba(168, 96, 84, 0.72)');
    upperLipGrad.addColorStop(1, 'rgba(142, 74, 64, 0.85)');
    ctx.fillStyle = upperLipGrad;
    ctx.fill();

    // Lower lip pillow
    ctx.beginPath();
    ctx.moveTo(476, 654);
    ctx.quadraticCurveTo(512, 656, 548, 654);
    ctx.quadraticCurveTo(534, 677, 512, 678);
    ctx.quadraticCurveTo(490, 677, 476, 654);
    ctx.closePath();
    const lowerLipGrad = ctx.createLinearGradient(0, 654, 0, 678);
    lowerLipGrad.addColorStop(0, 'rgba(176, 102, 90, 0.78)');
    lowerLipGrad.addColorStop(0.55, 'rgba(196, 124, 110, 0.68)');
    lowerLipGrad.addColorStop(1, 'rgba(182, 114, 96, 0.15)');
    ctx.fillStyle = lowerLipGrad;
    ctx.fill();

    // Crisp Cupid's bow & lower-lip center specular sheen
    soft(512, 635, 13, 4, 'rgba(250, 218, 194, 0.28)');
    soft(512, 665, 16, 6, 'rgba(246, 196, 178, 0.30)');

    // Dark mouth parting line & subtle corner shadows
    ctx.strokeStyle = 'rgba(78, 36, 30, 0.88)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(473, 654);
    ctx.quadraticCurveTo(498, 652, 512, 654.5);
    ctx.quadraticCurveTo(526, 652, 551, 654);
    ctx.stroke();
    soft(473, 654, 7, 5, 'rgba(84, 42, 34, 0.55)');
    soft(551, 654, 7, 5, 'rgba(84, 42, 34, 0.55)');
    ctx.restore();

    // Mentolabial groove below lower lip & sculpted chin highlight (y=706..785)
    soft(512, 704, 24, 10, 'rgba(116, 68, 48, 0.28)');
    soft(512, 762, 26, 20, 'rgba(246, 212, 186, 0.22)');

    // Realistic masculine 5-o'clock stubble mapped cleanly onto upper lip, chin & jaw (y=612..875)
    soft(512, 762, 82, 74, 'rgba(92, 68, 56, 0.19)');
    soft(422, 728, 48, 62, 'rgba(92, 68, 56, 0.17)');
    soft(602, 728, 48, 62, 'rgba(92, 68, 56, 0.17)');
    soft(512, 622, 38, 14, 'rgba(92, 68, 56, 0.15)');

    for (let i = 0; i < 4200; i++) {
      const sx = 376 + rng() * 272;
      const sy = 608 + rng() * 268;
      // Exclude lip vermilion center
      if (sx > 470 && sx < 554 && sy > 630 && sy < 684) continue;
      // Jaw/beard mask
      const dx = (sx - 512) / 132;
      const dy = (sy - 742) / 128;
      const dist = dx * dx + dy * dy;
      const inMoustache = Math.abs(sx - 512) < 42 && sy >= 608 && sy <= 632;
      if (dist < 1 || inMoustache) {
        const edgeFade = inMoustache ? 0.85 : Math.max(0, 1 - dist);
        if (rng() < edgeFade * 0.92) {
          ctx.fillStyle = `rgba(48, 34, 26, ${(0.14 + rng() * 0.16) * Math.min(1, edgeFade * 1.4)})`;
          ctx.fillRect(sx, sy, 1.3, 1.8);
        }
      }
    }

    // Submental jaw shadow tapering cleanly back to exact SKIN_BASE for neck seam
    soft(512, 875, 130, 32, 'rgba(116, 72, 52, 0.16)');
    const neckBlend = ctx.createLinearGradient(0, 880, 0, 1024);
    neckBlend.addColorStop(0, 'rgba(213, 162, 127, 0)');
    neckBlend.addColorStop(0.55, 'rgba(213, 162, 127, 0.75)');
    neckBlend.addColorStop(1, 'rgba(213, 162, 127, 1)');
    ctx.fillStyle = neckBlend;
    ctx.fillRect(0, 880, 1024, 144);
  }
  const faceTex = trackTex(
    finalizeTexture(faceC.canvas, true, maxAnisotropy, 1, 1)
  );

  // 4. Realistic Radial Hazel-Olive Iris Texture (256x256)
  const irisC = makeCanvas(256, 256);
  {
    const { ctx } = irisC;
    const rng = createPrng(355);
    ctx.fillStyle = '#4e5838';
    ctx.fillRect(0, 0, 256, 256);

    const g = ctx.createRadialGradient(128, 128, 22, 128, 128, 126);
    g.addColorStop(0, '#8d7442'); // warm amber inner ring
    g.addColorStop(0.35, '#5c6642'); // hazel olive mid
    g.addColorStop(0.82, '#3a442d'); // outer slate-green
    g.addColorStop(1, '#1b2016'); // dark limbal ring
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Radial iris stroma fibers
    for (let i = 0; i < 220; i++) {
      const ang = (i / 220) * Math.PI * 2 + (rng() - 0.5) * 0.03;
      ctx.strokeStyle =
        rng() > 0.5
          ? 'rgba(168, 152, 92, 0.25)'
          : 'rgba(32, 40, 24, 0.28)';
      ctx.lineWidth = 1 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(ang) * 28, 128 + Math.sin(ang) * 28);
      ctx.lineTo(128 + Math.cos(ang) * 114, 128 + Math.sin(ang) * 114);
      ctx.stroke();
    }
  }
  const irisTex = trackTex(
    finalizeTexture(irisC.canvas, true, maxAnisotropy, 1, 1)
  );

  // 5. Dark Espresso Hair Albedo + Normal Map
  const hairC = makeCanvas(512, 512);
  const hairHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(404);
    hairC.ctx.fillStyle = '#2b1f17';
    hairC.ctx.fillRect(0, 0, 512, 512);
    hairHeightC.ctx.fillStyle = '#747474';
    hairHeightC.ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 2100; i++) {
      const x = rng() * 512;
      const w = 1 + rng() * 2.4;
      const tone = rng();
      hairC.ctx.strokeStyle =
        tone > 0.74
          ? '#4e3929'
          : tone > 0.36
            ? '#32241a'
            : '#1c130d';
      hairC.ctx.lineWidth = w;
      hairC.ctx.beginPath();
      hairC.ctx.moveTo(x, 0);
      hairC.ctx.bezierCurveTo(
        x + (rng() - 0.5) * 26,
        170,
        x + (rng() - 0.5) * 26,
        340,
        x + (rng() - 0.5) * 14,
        512
      );
      hairC.ctx.stroke();

      const bv = Math.floor(82 + rng() * 140);
      hairHeightC.ctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      hairHeightC.ctx.lineWidth = w;
      hairHeightC.ctx.beginPath();
      hairHeightC.ctx.moveTo(x, 0);
      hairHeightC.ctx.lineTo(x + (rng() - 0.5) * 10, 512);
      hairHeightC.ctx.stroke();
    }
  }
  const hairTex = trackTex(
    finalizeTexture(hairC.canvas, true, maxAnisotropy, 2, 2)
  );
  const hairNormalTex = trackTex(
    heightCanvasToNormalTexture(hairHeightC.canvas, 1.8, maxAnisotropy, 2, 2)
  );

  // 6. Coarse Woven Oatmeal Linen Albedo + Normal Map
  const linenC = makeCanvas(512, 512);
  const linenHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(505);
    linenC.ctx.fillStyle = '#a8977d';
    linenC.ctx.fillRect(0, 0, 512, 512);
    linenHeightC.ctx.fillStyle = '#808080';
    linenHeightC.ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 4) {
      const shade = Math.floor(150 + rng() * 28);
      linenC.ctx.fillStyle = `rgba(${shade}, ${shade - 14}, ${shade - 36}, 0.48)`;
      linenC.ctx.fillRect(0, y, 512, 2);
      const bv = Math.floor(110 + rng() * 52);
      linenHeightC.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      linenHeightC.ctx.fillRect(0, y, 512, 2);
    }
    for (let x = 0; x < 512; x += 4) {
      const shade = Math.floor(146 + rng() * 32);
      linenC.ctx.fillStyle = `rgba(${shade}, ${shade - 12}, ${shade - 34}, 0.45)`;
      linenC.ctx.fillRect(x, 0, 2, 512);
      const bv = Math.floor(114 + rng() * 50);
      linenHeightC.ctx.fillStyle = `rgba(${bv},${bv},${bv},0.7)`;
      linenHeightC.ctx.fillRect(x, 0, 2, 512);
    }
    for (let i = 0; i < 450; i++) {
      linenC.ctx.fillStyle = 'rgba(78, 65, 48, 0.05)';
      linenC.ctx.beginPath();
      linenC.ctx.arc(rng() * 512, rng() * 512, 5 + rng() * 16, 0, Math.PI * 2);
      linenC.ctx.fill();
    }
  }
  const linenTex = trackTex(
    finalizeTexture(linenC.canvas, true, maxAnisotropy, 3, 3)
  );
  const linenNormalTex = trackTex(
    heightCanvasToNormalTexture(linenHeightC.canvas, 2.0, maxAnisotropy, 3, 3)
  );

  // 7. Distressed Pebbled Leather Albedo + True Normal + Roughness Map
  const leatherC = makeCanvas(512, 512);
  const leatherHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(606);
    leatherC.ctx.fillStyle = '#533b2a';
    leatherC.ctx.fillRect(0, 0, 512, 512);
    leatherHeightC.ctx.fillStyle = '#808080';
    leatherHeightC.ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 1000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 4 + rng() * 20;
      leatherC.ctx.fillStyle =
        rng() > 0.45
          ? 'rgba(108, 78, 54, 0.14)'
          : 'rgba(42, 28, 19, 0.18)';
      leatherC.ctx.beginPath();
      leatherC.ctx.arc(x, y, r, 0, Math.PI * 2);
      leatherC.ctx.fill();
    }
    for (let i = 0; i < 5200; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 1 + rng() * 2.5;
      const bv = Math.floor(88 + rng() * 88);
      leatherHeightC.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      leatherHeightC.ctx.beginPath();
      leatherHeightC.ctx.arc(x, y, r, 0, Math.PI * 2);
      leatherHeightC.ctx.fill();
    }
    for (let i = 0; i < 85; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      leatherC.ctx.strokeStyle = 'rgba(134, 102, 74, 0.28)';
      leatherC.ctx.lineWidth = 1;
      leatherC.ctx.beginPath();
      leatherC.ctx.moveTo(x, y);
      leatherC.ctx.lineTo(x + (rng() - 0.5) * 42, y + (rng() - 0.5) * 30);
      leatherC.ctx.stroke();

      leatherHeightC.ctx.strokeStyle = 'rgba(65,65,65,0.45)';
      leatherHeightC.ctx.lineWidth = 1;
      leatherHeightC.ctx.beginPath();
      leatherHeightC.ctx.moveTo(x, y);
      leatherHeightC.ctx.lineTo(x + (rng() - 0.5) * 42, y + (rng() - 0.5) * 30);
      leatherHeightC.ctx.stroke();
    }
  }
  const leatherTex = trackTex(
    finalizeTexture(leatherC.canvas, true, maxAnisotropy, 2, 2)
  );
  const leatherNormalTex = trackTex(
    heightCanvasToNormalTexture(leatherHeightC.canvas, 2.2, maxAnisotropy, 2, 2)
  );

  // Unified Skin PBR Materials (identical surface response so joints blend seamlessly)
  const sharedSkinPbr = {
    normalMap: skinNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: skinRoughTex,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.26,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color('#f4c2a4'),
    clearcoat: 0.07,
    clearcoatRoughness: 0.65,
  };

  const skinFace = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: faceTex,
      ...sharedSkinPbr,
    })
  );

  const skinTorso = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: torsoTex,
      ...sharedSkinPbr,
    })
  );

  // 7b. Seamless Isotropic Limb Skin Texture (exact same SKIN_BASE tone & no directional seam stripes)
  const limbC = makeCanvas(512, 512);
  {
    const { ctx } = limbC;
    const rng = createPrng(288);
    ctx.fillStyle = SKIN_BASE;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(235, 188, 156, 0.032)' : 'rgba(155, 98, 68, 0.032)';
      ctx.beginPath();
      ctx.arc(rng() * 512, rng() * 512, 3 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const limbTex = trackTex(
    finalizeTexture(limbC.canvas, true, maxAnisotropy, 2, 2)
  );

  const skinLimbs = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: limbTex,
      ...sharedSkinPbr,
    })
  );

  const hair = trackMat(
    new THREE.MeshStandardMaterial({
      map: hairTex,
      normalMap: hairNormalTex,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.62,
      metalness: 0.06,
    })
  );

  const eyebrow = trackMat(
    new THREE.MeshStandardMaterial({
      map: hairTex,
      normalMap: hairNormalTex,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: new THREE.Color('#8a7262'),
      roughness: 0.68,
      metalness: 0.02,
    })
  );

  const sclera = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f4efe9'),
      roughness: 0.16,
      metalness: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
    })
  );

  const iris = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
    })
  );

  const pupil = trackMat(new THREE.MeshBasicMaterial({ color: 0x09090b }));

  const lips = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#b47566'),
      normalMap: skinNormalTex,
      normalScale: new THREE.Vector2(0.2, 0.2),
      roughness: 0.38,
      metalness: 0.0,
      clearcoat: 0.24,
      clearcoatRoughness: 0.42,
    })
  );

  const linen = trackMat(
    new THREE.MeshStandardMaterial({
      map: linenTex,
      normalMap: linenNormalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.9,
      metalness: 0.0,
    })
  );

  const leatherDark = trackMat(
    new THREE.MeshStandardMaterial({
      map: leatherTex,
      normalMap: leatherNormalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.58,
      metalness: 0.04,
    })
  );

  const leatherStrap = trackMat(
    new THREE.MeshStandardMaterial({
      map: leatherTex,
      normalMap: leatherNormalTex,
      normalScale: new THREE.Vector2(0.7, 0.7),
      color: new THREE.Color('#cca98f'),
      roughness: 0.52,
      metalness: 0.05,
    })
  );

  const leatherCord = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#775d48'),
      roughness: 0.76,
      metalness: 0.02,
    })
  );

  const metalBuckle = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#72757a'),
      roughness: 0.3,
      metalness: 0.9,
    })
  );

  return {
    skinFace,
    skinTorso,
    skinLimbs,
    hair,
    eyebrow,
    sclera,
    iris,
    pupil,
    lips,
    linen,
    leatherDark,
    leatherStrap,
    leatherCord,
    metalBuckle,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createEnvironmentMaterials(
  maxAnisotropy: number
): EnvironmentMaterialSet {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = (t: THREE.Texture) => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Terrain grass/earth detail map + real Normal Map
  const grassC = makeCanvas(512, 512);
  const grassHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(707);
    grassC.ctx.fillStyle = '#cfcfcf';
    grassC.ctx.fillRect(0, 0, 512, 512);
    grassHeightC.ctx.fillStyle = '#808080';
    grassHeightC.ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 8500; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const v = Math.floor(168 + rng() * 82);
      grassC.ctx.fillStyle = `rgb(${v},${v},${v})`;
      grassC.ctx.fillRect(x, y, 2, 4);
      const bv = Math.floor(75 + rng() * 110);
      grassHeightC.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      grassHeightC.ctx.fillRect(x, y, 2, 4);
    }
  }
  const terrainTex = trackTex(
    finalizeTexture(grassC.canvas, true, maxAnisotropy, 34, 34)
  );
  const terrainNormal = trackTex(
    heightCanvasToNormalTexture(grassHeightC.canvas, 1.8, maxAnisotropy, 34, 34)
  );

  // Ancient granite stone texture + normal map
  const stoneC = makeCanvas(512, 512);
  const stoneHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(808);
    stoneC.ctx.fillStyle = '#818582';
    stoneC.ctx.fillRect(0, 0, 512, 512);
    stoneHeightC.ctx.fillStyle = '#808080';
    stoneHeightC.ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 2000; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 3 + rng() * 18;
      const v = Math.floor(94 + rng() * 60);
      stoneC.ctx.fillStyle = `rgba(${v},${v + 2},${v - 1},0.22)`;
      stoneC.ctx.beginPath();
      stoneC.ctx.arc(x, y, r, 0, Math.PI * 2);
      stoneC.ctx.fill();

      const bv = Math.floor(70 + rng() * 115);
      stoneHeightC.ctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      stoneHeightC.ctx.beginPath();
      stoneHeightC.ctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
      stoneHeightC.ctx.fill();
    }
    for (let i = 0; i < 40; i++) {
      let cx = rng() * 512;
      let cy = rng() * 512;
      stoneC.ctx.strokeStyle = 'rgba(40,44,42,0.45)';
      stoneC.ctx.lineWidth = 1.5;
      stoneC.ctx.beginPath();
      stoneC.ctx.moveTo(cx, cy);
      stoneHeightC.ctx.strokeStyle = 'rgba(30,30,30,0.6)';
      stoneHeightC.ctx.lineWidth = 1.8;
      stoneHeightC.ctx.beginPath();
      stoneHeightC.ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rng() - 0.5) * 45;
        cy += (rng() - 0.5) * 45;
        stoneC.ctx.lineTo(cx, cy);
        stoneHeightC.ctx.lineTo(cx, cy);
      }
      stoneC.ctx.stroke();
      stoneHeightC.ctx.stroke();
    }
  }
  const stoneTex = trackTex(
    finalizeTexture(stoneC.canvas, true, maxAnisotropy, 2, 2)
  );
  const stoneNormal = trackTex(
    heightCanvasToNormalTexture(stoneHeightC.canvas, 2.2, maxAnisotropy, 2, 2)
  );

  // Mossy stone variation
  const stoneMossC = makeCanvas(512, 512);
  stoneMossC.ctx.drawImage(stoneC.canvas, 0, 0);
  {
    const rng = createPrng(909);
    for (let i = 0; i < 420; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const r = 6 + rng() * 24;
      stoneMossC.ctx.fillStyle = 'rgba(64, 90, 46, 0.3)';
      stoneMossC.ctx.beginPath();
      stoneMossC.ctx.arc(x, y, r, 0, Math.PI * 2);
      stoneMossC.ctx.fill();
    }
  }
  const stoneMossTex = trackTex(
    finalizeTexture(stoneMossC.canvas, true, maxAnisotropy, 2, 2)
  );

  // Weathered timber wood + normal map
  const woodC = makeCanvas(512, 512);
  const woodHeightC = makeCanvas(512, 512);
  {
    const rng = createPrng(1010);
    woodC.ctx.fillStyle = '#5c422c';
    woodC.ctx.fillRect(0, 0, 512, 512);
    woodHeightC.ctx.fillStyle = '#808080';
    woodHeightC.ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 3) {
      const v = Math.floor(65 + rng() * 35);
      woodC.ctx.fillStyle = `rgba(${v + 25}, ${v + 8}, ${v - 10}, 0.45)`;
      woodC.ctx.fillRect(0, y, 512, 2);
      const bv = Math.floor(95 + rng() * 75);
      woodHeightC.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      woodHeightC.ctx.fillRect(0, y, 512, 2);
    }
  }
  const woodTex = trackTex(
    finalizeTexture(woodC.canvas, true, maxAnisotropy, 2, 2)
  );
  const woodNormal = trackTex(
    heightCanvasToNormalTexture(woodHeightC.canvas, 1.8, maxAnisotropy, 2, 2)
  );

  // Soft radial contact shadow
  const shadowC = makeCanvas(128, 128);
  {
    const g = shadowC.ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(10, 12, 10, 0.56)');
    g.addColorStop(0.55, 'rgba(10, 12, 10, 0.24)');
    g.addColorStop(1, 'rgba(10, 12, 10, 0)');
    shadowC.ctx.fillStyle = g;
    shadowC.ctx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = trackTex(
    finalizeTexture(shadowC.canvas, true, maxAnisotropy, 1, 1)
  );

  const terrain = trackMat(
    new THREE.MeshStandardMaterial({
      map: terrainTex,
      normalMap: terrainNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const stone = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneTex,
      normalMap: stoneNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.86,
      metalness: 0.03,
    })
  );

  const stoneMossy = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneMossTex,
      normalMap: stoneNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const wood = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodTex,
      normalMap: woodNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.84,
      metalness: 0.02,
    })
  );

  const bark = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodTex,
      normalMap: woodNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      color: new THREE.Color('#7a6552'),
      roughness: 0.95,
      metalness: 0.0,
    })
  );

  const foliage = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.82,
      metalness: 0.0,
    })
  );

  const water = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#2c5c63'),
      roughness: 0.1,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.82,
    })
  );

  const ember = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ff8424'),
      emissive: new THREE.Color('#ff5500'),
      emissiveIntensity: 2.3,
      roughness: 0.5,
    })
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.8,
    })
  );

  return {
    terrain,
    stone,
    stoneMossy,
    wood,
    bark,
    foliage,
    water,
    ember,
    contactShadow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
