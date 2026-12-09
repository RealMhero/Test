import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildCharacter,
  CharacterRig,
  updateCharacterAnimation,
} from './character';
import {
  createCharacterMaterials,
  createEnvironmentMaterials,
} from './textures';
import {
  buildWorld,
  groundHeightAt,
  Landmark,
  WATER_LEVEL,
  WORLD_RADIUS,
} from './world';
import { AmbientAudioEngine } from './audio';

export type ViewMode = 'explore' | 'inspect';
export type CameraPreset = 'front' | 'back' | 'face' | 'gear' | 'wide';
export type LightingPreset = 'golden' | 'midday' | 'dusk';

export interface ViewportHUDState {
  playerX: number;
  playerZ: number;
  headingDeg: number;
  nearestLandmark: Landmark | null;
  nearestDistance: number;
  discoveredIds: string[];
  landmarks: Landmark[];
}

export interface ViewportCommand {
  type: 'preset' | 'teleport';
  preset?: CameraPreset;
  landmarkId?: string;
  nonce: number;
}

interface Viewport3DProps {
  mode: ViewMode;
  lighting: LightingPreset;
  audioEnabled: boolean;
  command: ViewportCommand | null;
  joystickInput: { x: number; y: number; sprint: boolean; jumpNonce: number };
  onHudUpdate: (state: ViewportHUDState) => void;
}

const _camOffset = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _sunVec = new THREE.Vector3();

const LIGHTING_CONFIGS: Record<
  LightingPreset,
  {
    zenith: string;
    sky: string;
    fogDensity: number;
    sunColor: string;
    sunIntensity: number;
    sunPos: [number, number, number];
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    rimColor: string;
    rimIntensity: number;
    exposure: number;
  }
> = {
  golden: {
    zenith: '#4c7099',
    sky: '#c9a986',
    fogDensity: 0.0115,
    sunColor: '#ffd7a1',
    sunIntensity: 2.35,
    sunPos: [26, 22, 18],
    hemiSky: '#a8c6e0',
    hemiGround: '#544332',
    hemiIntensity: 0.95,
    rimColor: '#9bc4e8',
    rimIntensity: 0.85,
    exposure: 1.08,
  },
  midday: {
    zenith: '#4b86c4',
    sky: '#a7c6dc',
    fogDensity: 0.0095,
    sunColor: '#fff5e4',
    sunIntensity: 2.45,
    sunPos: [18, 36, 22],
    hemiSky: '#cbe4f8',
    hemiGround: '#50603e',
    hemiIntensity: 1.05,
    rimColor: '#dceeff',
    rimIntensity: 0.7,
    exposure: 1.05,
  },
  dusk: {
    zenith: '#161f33',
    sky: '#2d374c',
    fogDensity: 0.0145,
    sunColor: '#90a6d4',
    sunIntensity: 1.25,
    sunPos: [-22, 20, -18],
    hemiSky: '#4e638c',
    hemiGround: '#24201c',
    hemiIntensity: 0.75,
    rimColor: '#ffb578',
    rimIntensity: 1.05,
    exposure: 1.12,
  },
};

export const Viewport3D: React.FC<Viewport3DProps> = ({
  mode,
  lighting,
  audioEnabled,
  command,
  joystickInput,
  onHudUpdate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const modeRef = useRef<ViewMode>(mode);
  const lightingRef = useRef<LightingPreset>(lighting);
  const joystickRef = useRef(joystickInput);
  const onHudUpdateRef = useRef(onHudUpdate);
  const audioRef = useRef<AmbientAudioEngine | null>(null);

  modeRef.current = mode;
  lightingRef.current = lighting;
  joystickRef.current = joystickInput;
  onHudUpdateRef.current = onHudUpdate;

  const controllerRef = useRef<{
    applyPreset: (preset: CameraPreset) => void;
    teleportTo: (landmarkId: string) => void;
    applyLighting: (preset: LightingPreset) => void;
  } | null>(null);

  useEffect(() => {
    audioRef.current?.setEnabled(audioEnabled);
  }, [audioEnabled]);

  useEffect(() => {
    controllerRef.current?.applyLighting(lighting);
  }, [lighting]);

  useEffect(() => {
    if (!command) return;
    if (command.type === 'preset' && command.preset) {
      controllerRef.current?.applyPreset(command.preset);
    } else if (command.type === 'teleport' && command.landmarkId) {
      controllerRef.current?.teleportTo(command.landmarkId);
    }
  }, [command]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHTING_CONFIGS[lightingRef.current].exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    const scene = new THREE.Scene();
    const initLightCfg = LIGHTING_CONFIGS[lightingRef.current];
    scene.background = new THREE.Color(initLightCfg.sky);
    scene.fog = new THREE.FogExp2(initLightCfg.sky, initLightCfg.fogDensity);

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      250
    );

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(
      initLightCfg.hemiSky,
      initLightCfg.hemiGround,
      initLightCfg.hemiIntensity
    );
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      initLightCfg.sunColor,
      initLightCfg.sunIntensity
    );
    sunLight.position.set(...initLightCfg.sunPos);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 95;
    sunLight.shadow.camera.left = -22;
    sunLight.shadow.camera.right = 22;
    sunLight.shadow.camera.top = 22;
    sunLight.shadow.camera.bottom = -22;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(
      initLightCfg.rimColor,
      initLightCfg.rimIntensity
    );
    rimLight.position.set(-16, 12, -18);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const charMaterials = createCharacterMaterials(maxAniso);
    const envMaterials = createEnvironmentMaterials(maxAniso);

    const rig: CharacterRig = buildCharacter(charMaterials);
    scene.add(rig.root);

    const world = buildWorld(envMaterials);
    scene.add(world.group);

    _sunVec.set(...initLightCfg.sunPos);
    world.setSkyColors(
      initLightCfg.zenith,
      initLightCfg.sky,
      initLightCfg.sunColor,
      _sunVec
    );

    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      envMaterials.contactShadow
    );
    contactShadow.rotation.x = -Math.PI / 2;
    scene.add(contactShadow);

    const audio = new AmbientAudioEngine();
    audioRef.current = audio;

    const playerPos = new THREE.Vector3(0, groundHeightAt(0, 0), 0);
    let playerYaw = 0;
    let playerVelY = 0;
    let currentSpeed = 0;
    let isGrounded = true;
    let stridePhase = 0;
    let prevStepHalf = 0;
    let lastJumpNonce = joystickRef.current.jumpNonce;
    let prevPadJump = false;

    let camYaw = 0.34;
    let camPitch = 0.16;
    let camDist = 3.5;
    let camTargetYOffset = 1.02;

    let targetCamYaw = camYaw;
    let targetCamPitch = camPitch;
    let targetCamDist = camDist;
    let targetYOffset = camTargetYOffset;
    let camTransitionActive = false;

    const discovered = new Set<string>();
    const bridgeCenterX = 14 + Math.sin(6 * 0.075) * 4.5;

    const sampleWalkableHeight = (x: number, z: number): number => {
      let y = groundHeightAt(x, z);
      const bx = x - bridgeCenterX;
      const bz = z - 6;
      if (Math.abs(bx) <= 3.45 && Math.abs(bz) <= 1.25) {
        const t = bx / 6.6;
        const archH = (1 - 4 * t * t) * 0.42;
        const deckY = WATER_LEVEL + 0.62 + archH + 0.06;
        if (deckY > y) y = deckY;
      }
      return y;
    };

    const applyLighting = (preset: LightingPreset) => {
      const cfg = LIGHTING_CONFIGS[preset];
      scene.background = new THREE.Color(cfg.sky);
      scene.fog = new THREE.FogExp2(cfg.sky, cfg.fogDensity);
      sunLight.color.set(cfg.sunColor);
      sunLight.intensity = cfg.sunIntensity;
      hemiLight.color.set(cfg.hemiSky);
      hemiLight.groundColor.set(cfg.hemiGround);
      hemiLight.intensity = cfg.hemiIntensity;
      rimLight.color.set(cfg.rimColor);
      rimLight.intensity = cfg.rimIntensity;
      renderer.toneMappingExposure = cfg.exposure;
      _sunVec.set(...cfg.sunPos);
      world.setSkyColors(cfg.zenith, cfg.sky, cfg.sunColor, _sunVec);
    };

    const applyPreset = (preset: CameraPreset) => {
      camTransitionActive = true;
      if (preset === 'front') {
        targetCamYaw = playerYaw;
        targetCamPitch = 0.12;
        targetCamDist = 3.1;
        targetYOffset = 1.0;
      } else if (preset === 'back') {
        targetCamYaw = playerYaw + Math.PI;
        targetCamPitch = 0.14;
        targetCamDist = 3.1;
        targetYOffset = 1.0;
      } else if (preset === 'face') {
        targetCamYaw = playerYaw + 0.22;
        targetCamPitch = 0.08;
        targetCamDist = 1.28;
        targetYOffset = 1.54;
      } else if (preset === 'gear') {
        targetCamYaw = playerYaw - 0.55;
        targetCamPitch = 0.22;
        targetCamDist = 2.05;
        targetYOffset = 0.72;
      } else {
        targetCamYaw = playerYaw + 0.35;
        targetCamPitch = 0.24;
        targetCamDist = 5.4;
        targetYOffset = 1.05;
      }
    };

    const teleportTo = (landmarkId: string) => {
      const lm = world.landmarks.find((l) => l.id === landmarkId);
      if (!lm) return;
      const offsetX = landmarkId === 'bridge' ? -3.6 : 0;
      const offsetZ = landmarkId === 'bridge' ? 0 : 4.2;
      playerPos.set(lm.position.x + offsetX, 0, lm.position.z + offsetZ);
      playerPos.y = sampleWalkableHeight(playerPos.x, playerPos.z);
      playerVelY = 0;
      isGrounded = true;
      playerYaw = Math.atan2(
        lm.position.x - playerPos.x,
        lm.position.z - playerPos.z
      );
      targetCamYaw = playerYaw + Math.PI + 0.25;
      targetCamPitch = 0.22;
      targetCamDist = 4.5;
      targetYOffset = 1.05;
      camTransitionActive = true;
    };

    controllerRef.current = { applyPreset, teleportTo, applyLighting };

    rig.root.position.copy(playerPos);
    rig.root.rotation.y = playerYaw;
    _camTarget.set(playerPos.x, playerPos.y + camTargetYOffset, playerPos.z);
    camera.position.set(
      _camTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
      _camTarget.y + Math.sin(camPitch) * camDist,
      _camTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist
    );
    camera.lookAt(_camTarget);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'Space' && isGrounded && modeRef.current === 'explore') {
        playerVelY = 6.2;
        isGrounded = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      camTransitionActive = false;
      dom.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;

      targetCamYaw -= dx * 0.0072;
      targetCamPitch = THREE.MathUtils.clamp(
        targetCamPitch + dy * 0.0055,
        -0.25,
        1.15
      );
      camYaw = targetCamYaw;
      camPitch = targetCamPitch;
    };
    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      if (dom.hasPointerCapture(e.pointerId)) {
        dom.releasePointerCapture(e.pointerId);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camTransitionActive = false;
      targetCamDist = THREE.MathUtils.clamp(
        targetCamDist + e.deltaY * 0.0032,
        1.1,
        9.5
      );
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let hudTimer = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = clock.elapsedTime;

      const activeMode = modeRef.current;
      const joy = joystickRef.current;

      if (joy.jumpNonce !== lastJumpNonce) {
        lastJumpNonce = joy.jumpNonce;
        if (isGrounded && activeMode === 'explore') {
          playerVelY = 6.2;
          isGrounded = false;
        }
      }

      // Poll Physical Gamepad Joystick (if connected)
      let padX = 0;
      let padY = 0;
      let padSprint = false;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp) continue;
        const lx = Math.abs(gp.axes[0] ?? 0) > 0.14 ? gp.axes[0] : 0;
        const ly = Math.abs(gp.axes[1] ?? 0) > 0.14 ? -(gp.axes[1] ?? 0) : 0;
        padX += lx;
        padY += ly;
        if (gp.buttons[10]?.pressed || gp.buttons[4]?.pressed) {
          padSprint = true;
        }
        // Right analog stick camera orbit
        const rx = Math.abs(gp.axes[2] ?? 0) > 0.16 ? gp.axes[2] : 0;
        const ry = Math.abs(gp.axes[3] ?? 0) > 0.16 ? gp.axes[3] : 0;
        if (rx !== 0 || ry !== 0) {
          camTransitionActive = false;
          targetCamYaw -= rx * 2.1 * dt;
          targetCamPitch = THREE.MathUtils.clamp(
            targetCamPitch + ry * 1.4 * dt,
            -0.25,
            1.15
          );
        }
        const jumpPressed = Boolean(gp.buttons[0]?.pressed);
        if (jumpPressed && !prevPadJump && isGrounded && activeMode === 'explore') {
          playerVelY = 6.2;
          isGrounded = false;
        }
        prevPadJump = jumpPressed;
        break;
      }

      // Combine On-Screen Virtual Joystick + Hardware Gamepad + Keyboard
      let moveX = joy.x + padX;
      let moveY = joy.y + padY;
      if (activeMode === 'explore') {
        if (keys['KeyW'] || keys['ArrowUp']) moveY += 1;
        if (keys['KeyS'] || keys['ArrowDown']) moveY -= 1;
        if (keys['KeyA'] || keys['ArrowLeft']) moveX -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) moveX += 1;
      } else {
        moveX = 0;
        moveY = 0;
      }

      const inputLen = Math.hypot(moveX, moveY);
      const joyMag = Math.hypot(joy.x, joy.y);
      const autoSprintFromStick = joyMag > 0.84 || Math.hypot(padX, padY) > 0.86;
      const sprinting = Boolean(
        keys['ShiftLeft'] ||
          keys['ShiftRight'] ||
          joy.sprint ||
          padSprint ||
          autoSprintFromStick
      );
      const maxSpeed = sprinting ? 6.6 : 3.5;

      let turnRate = 0;
      if (inputLen > 0.05) {
        const nx = moveX / Math.max(1, inputLen);
        const ny = moveY / Math.max(1, inputLen);

        _forward.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
        _right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
        _moveDir
          .set(0, 0, 0)
          .addScaledVector(_forward, ny)
          .addScaledVector(_right, nx)
          .normalize();

        const desiredYaw = Math.atan2(_moveDir.x, _moveDir.z);
        let angleDiff = desiredYaw - playerYaw;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        const prevYaw = playerYaw;
        playerYaw += angleDiff * (1 - Math.exp(-11 * dt));
        turnRate = (playerYaw - prevYaw) / Math.max(0.001, dt);

        const targetSpeed = maxSpeed * Math.min(1, inputLen);
        currentSpeed = THREE.MathUtils.damp(currentSpeed, targetSpeed, 10, dt);
      } else {
        currentSpeed = THREE.MathUtils.damp(currentSpeed, 0, 12, dt);
      }

      if (currentSpeed > 0.02) {
        playerPos.x += Math.sin(playerYaw) * currentSpeed * dt;
        playerPos.z += Math.cos(playerYaw) * currentSpeed * dt;

        const playerRad = 0.36;
        for (let i = 0; i < world.colliders.length; i++) {
          const c = world.colliders[i];
          const dx = playerPos.x - c.x;
          const dz = playerPos.z - c.z;
          const minDist = c.radius + playerRad;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist && distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = minDist - dist;
            playerPos.x += (dx / dist) * push;
            playerPos.z += (dz / dist) * push;
          }
        }

        const rad = Math.hypot(playerPos.x, playerPos.z);
        if (rad > WORLD_RADIUS) {
          const s = WORLD_RADIUS / rad;
          playerPos.x *= s;
          playerPos.z *= s;
        }
      }

      const floorY = sampleWalkableHeight(playerPos.x, playerPos.z);
      if (!isGrounded) {
        playerVelY -= 17.5 * dt;
        playerPos.y += playerVelY * dt;
        if (playerPos.y <= floorY) {
          playerPos.y = floorY;
          playerVelY = 0;
          isGrounded = true;
          audio.playFootstep(true);
        }
      } else {
        playerPos.y = THREE.MathUtils.damp(playerPos.y, floorY, 22, dt);
      }

      if (currentSpeed > 0.12 && isGrounded) {
        stridePhase += currentSpeed * dt * 2.55;
        const stepHalf = Math.floor(stridePhase / Math.PI);
        if (stepHalf !== prevStepHalf) {
          prevStepHalf = stepHalf;
          audio.playFootstep(sprinting);
        }
      }

      rig.root.position.copy(playerPos);
      rig.root.rotation.y = playerYaw;
      updateCharacterAnimation(rig, {
        speed: currentSpeed,
        maxSpeed: 6.6,
        verticalVelocity: playerVelY,
        isGrounded,
        elapsed,
        stridePhase,
        turnRate,
        dt,
      });

      contactShadow.position.set(playerPos.x, floorY + 0.025, playerPos.z);
      const heightAboveFloor = Math.max(0, playerPos.y - floorY);
      contactShadow.scale.setScalar(Math.max(0.45, 1 - heightAboveFloor * 0.25));
      envMaterials.contactShadow.opacity = Math.max(
        0.15,
        0.8 - heightAboveFloor * 0.35
      );

      const lightCfg = LIGHTING_CONFIGS[lightingRef.current];
      sunLight.position.set(
        playerPos.x + lightCfg.sunPos[0],
        playerPos.y + lightCfg.sunPos[1],
        playerPos.z + lightCfg.sunPos[2]
      );
      sunLight.target.position.copy(playerPos);
      sunLight.target.updateMatrixWorld();

      world.update(elapsed, dt);

      const camLambda = camTransitionActive ? 7 : 14;
      camYaw = THREE.MathUtils.damp(camYaw, targetCamYaw, camLambda, dt);
      camPitch = THREE.MathUtils.damp(camPitch, targetCamPitch, camLambda, dt);
      camDist = THREE.MathUtils.damp(camDist, targetCamDist, camLambda, dt);
      camTargetYOffset = THREE.MathUtils.damp(
        camTargetYOffset,
        activeMode === 'inspect' ? targetYOffset : 1.05,
        camLambda,
        dt
      );

      // Subtle dynamic FOV widening when sprinting
      const targetFov = currentSpeed > 4.2 ? 50 : 46;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, dt);
        camera.updateProjectionMatrix();
      }

      _camTarget.set(playerPos.x, playerPos.y + camTargetYOffset, playerPos.z);
      _camOffset.set(
        Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        Math.sin(camPitch) * camDist,
        Math.cos(camYaw) * Math.cos(camPitch) * camDist
      );
      _desiredCamPos.copy(_camTarget).add(_camOffset);

      const camGround =
        groundHeightAt(_desiredCamPos.x, _desiredCamPos.z) + 0.38;
      if (_desiredCamPos.y < camGround) {
        _desiredCamPos.y = camGround;
      }

      camera.position.copy(_desiredCamPos);
      camera.lookAt(_camTarget);

      hudTimer += dt;
      if (hudTimer >= 0.12) {
        hudTimer = 0;
        let nearest: Landmark | null = null;
        let minDist = Infinity;
        for (const lm of world.landmarks) {
          const d = Math.hypot(
            playerPos.x - lm.position.x,
            playerPos.z - lm.position.z
          );
          if (d < minDist) {
            minDist = d;
            nearest = lm;
          }
          if (d <= lm.radius) {
            discovered.add(lm.id);
          }
        }
        const headingDeg =
          ((THREE.MathUtils.radToDeg(playerYaw) % 360) + 360) % 360;
        onHudUpdateRef.current({
          playerX: playerPos.x,
          playerZ: playerPos.z,
          headingDeg,
          nearestLandmark: nearest,
          nearestDistance: minDist,
          discoveredIds: Array.from(discovered),
          landmarks: world.landmarks,
        });
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('webglcontextlost', handleContextLost);
      dom.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );

      audio.dispose();
      rig.dispose();
      world.dispose();
      charMaterials.dispose();
      envMaterials.dispose();
      contactShadow.geometry.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (dom.parentElement === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#14171c] text-stone-200 z-30">
          <div className="text-center space-y-2 px-6">
            <p className="text-base font-medium">กำลังกู้คืนการแสดงผล 3 มิติ</p>
            <p className="text-sm text-stone-400">
              ระบบ WebGL ถูกรีเฟรชชั่วคราว กรุณารอสักครู่หรือรีโหลดหน้าเว็บ
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
