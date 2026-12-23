'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { usePlayverseStore, type GraphicsQuality } from '@/lib/store';
import { realtimeClient } from '@/lib/ws-client';
import { soundEngine } from '@/lib/audio';

interface TrackPoint2D {
  x: number;
  z: number;
}

interface KartEntity {
  id: string;
  displayName: string;
  color: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  drifting: boolean;
  driftCharge: number;
  boostActive: boolean;
  lap: number;
  position: number;
  finished: boolean;
  finishTimeMs: number | null;
}

interface NeonKartState {
  phase: 'countdown' | 'racing' | 'finished';
  trackId: string;
  trackHalfWidth: number;
  totalLaps: number;
  waypoints: TrackPoint2D[];
  checkpointWaypointIndices: number[];
  boostPads: TrackPoint2D[];
  countdownEndsTs: number;
  raceEndsTs: number;
  karts: KartEntity[];
  finished: boolean;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') return new THREE.CanvasTexture({} as HTMLCanvasElement);
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(6,182,212,0.9)');
    grad.addColorStop(0.65, 'rgba(139,92,246,0.35)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  return new THREE.CanvasTexture(canvas);
}

export default function NeonKart3DClient({
  state,
  myPlayerId,
}: {
  state: NeonKartState | null;
  myPlayerId: string;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniMapRef = useRef<HTMLCanvasElement | null>(null);
  const latestStateRef = useRef<NeonKartState | null>(state);
  latestStateRef.current = state;

  const quality = usePlayverseStore((s) => s.graphicsQuality);
  const setQuality = usePlayverseStore((s) => s.setGraphicsQuality);

  const [webglSupported, setWebglSupported] = useState(true);
  const keysRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef({ throttle: 0, steer: 0, drift: false, active: false });

  // Zero-Latency Local Kart Prediction & Reconciliation Ref
  const localKartPredRef = useRef<{
    x: number;
    z: number;
    heading: number;
    speed: number;
    drifting: boolean;
    driftCharge: number;
    initialized: boolean;
  }>({
    x: 0,
    z: 0,
    heading: 0,
    speed: 0,
    drifting: false,
    driftCharge: 0,
    initialized: false,
  });

  // Sound FX cues on race state changes (countdown, start, boost, victory/defeat)
  const prevCountdownSecRef = useRef<number>(-1);
  const prevPhaseRef = useRef<string>('');
  const prevBoostRef = useRef<boolean>(false);
  const prevFinishedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!state) return;
    const countdownSec = Math.max(0, Math.ceil((state.countdownEndsTs - Date.now()) / 1000));

    if (state.phase === 'countdown') {
      localKartPredRef.current.initialized = false;
      if (countdownSec > 0 && countdownSec !== prevCountdownSecRef.current) {
        soundEngine.play('countdown');
        prevCountdownSecRef.current = countdownSec;
      }
    }

    if (state.phase === 'racing' && prevPhaseRef.current === 'countdown') {
      soundEngine.play('matchStart');
    }

    const me = state.karts.find((k) => k.id === myPlayerId) || state.karts[0];
    if (me?.boostActive && !prevBoostRef.current) {
      soundEngine.play('boost');
    }
    prevBoostRef.current = Boolean(me?.boostActive);

    if ((state.finished || state.phase === 'finished') && !prevFinishedRef.current) {
      soundEngine.play(me?.position === 1 ? 'victory' : 'defeat');
      prevFinishedRef.current = true;
    }

    prevPhaseRef.current = state.phase;
  }, [state, myPlayerId]);

  // Input loop (20Hz)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      keysRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const timer = window.setInterval(() => {
      const st = latestStateRef.current;
      if (!st || st.finished) return;

      let throttle = 0;
      let steer = 0;
      let drift = false;

      if (touchInputRef.current.active) {
        throttle = touchInputRef.current.throttle;
        steer = touchInputRef.current.steer;
        drift = touchInputRef.current.drift;
      } else {
        const ks = keysRef.current;
        if (ks.has('w') || ks.has('arrowup')) throttle += 1;
        if (ks.has('s') || ks.has('arrowdown')) throttle -= 1;
        // Note: right-handed Y-up 3D coords: heading increases toward +Z (right turn from +X), so A/Left = -1, D/Right = +1
        if (ks.has('a') || ks.has('arrowleft')) steer -= 1;
        if (ks.has('d') || ks.has('arrowright')) steer += 1;
        drift = ks.has(' ') || ks.has('shift');
      }

      realtimeClient.sendGameAction('neon-kart-3d', 'input', {
        throttle,
        steer,
        drift,
      });
    }, 50);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.clearInterval(timer);
    };
  }, []);

  // Three.js 3D WebGL Scene Lifecycle + Complete Disposal
  useEffect(() => {
    const container = mountRef.current;
    const initialState = latestStateRef.current;
    if (!container || !initialState) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality === 'high',
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglSupported(false);
      return;
    }

    const dprCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 480);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050711);
    scene.fog = new THREE.FogExp2(0x050711, 0.003);

    const camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || 800) / (container.clientHeight || 480),
      0.5,
      550
    );

    const disposables: { dispose: () => void }[] = [];
    const trackGeo = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // Lighting
    const hemi = new THREE.HemisphereLight(0x67e8f9, 0x1e1b4b, 1.15);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(60, 120, 40);
    scene.add(dir);
    const violetPoint = new THREE.PointLight(0x8b5cf6, 2, 200);
    violetPoint.position.set(0, 50, 0);
    scene.add(violetPoint);
    const cyanPoint = new THREE.PointLight(0x06b6d4, 1.5, 150);
    cyanPoint.position.set(40, 35, 30);
    scene.add(cyanPoint);
    const hemiAccent = new THREE.HemisphereLight(0x8b5cf6, 0x050711, 0.3);
    scene.add(hemiAccent);

    // Ground Grid Plane
    const groundGeo = trackGeo(new THREE.PlaneGeometry(700, 700));
    const groundMat = trackGeo(
      new THREE.MeshStandardMaterial({
        color: 0x060a1c,
        roughness: 0.85,
        metalness: 0.2,
      })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.3;
    scene.add(ground);

    const gridHelper = new THREE.GridHelper(600, 60, 0x8b5cf6, 0x172042);
    gridHelper.position.y = -0.25;
    scene.add(gridHelper);

    // Build closed asphalt ribbon mesh from waypoints
    const wps = initialState.waypoints;
    const hw = initialState.trackHalfWidth;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= wps.length; i++) {
      const curr = wps[i % wps.length];
      const next = wps[(i + 1) % wps.length];
      const dx = next.x - curr.x;
      const dz = next.z - curr.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      positions.push(curr.x + nx * hw, 0, curr.z + nz * hw);
      positions.push(curr.x - nx * hw, 0, curr.z - nz * hw);

      if (i < wps.length) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const roadGeo = trackGeo(new THREE.BufferGeometry());
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();
    const roadMat = trackGeo(
      new THREE.MeshStandardMaterial({
        color: 0x161f3d,
        roughness: 0.7,
        metalness: 0.2,
        side: THREE.DoubleSide,
      })
    );
    scene.add(new THREE.Mesh(roadGeo, roadMat));

    // Neon center & edge guide lines
    const leftPts: THREE.Vector3[] = [];
    const rightPts: THREE.Vector3[] = [];
    for (let i = 0; i <= wps.length; i++) {
      const curr = wps[i % wps.length];
      const next = wps[(i + 1) % wps.length];
      const dx = next.x - curr.x;
      const dz = next.z - curr.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      leftPts.push(new THREE.Vector3(curr.x + nx * hw, 0.15, curr.z + nz * hw));
      rightPts.push(new THREE.Vector3(curr.x - nx * hw, 0.15, curr.z - nz * hw));
    }
    const leftGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(leftPts));
    const rightGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(rightPts));
    const cyanLineMat = trackGeo(new THREE.LineBasicMaterial({ color: 0x06b6d4 }));
    const pinkLineMat = trackGeo(new THREE.LineBasicMaterial({ color: 0xec4899 }));
    scene.add(new THREE.Line(leftGeo, cyanLineMat));
    scene.add(new THREE.Line(rightGeo, pinkLineMat));

    // Boost Pads & Start/Finish Arch
    const padGeo = trackGeo(new THREE.BoxGeometry(7, 0.25, 7));
    const padMat = trackGeo(
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.7,
      })
    );
    for (const pad of initialState.boostPads) {
      const m = new THREE.Mesh(padGeo, padMat);
      m.position.set(pad.x, 0.12, pad.z);
      scene.add(m);
    }

    // Start/Finish Gantry at waypoint 0
    const startWp = wps[0];
    const wp1 = wps[1];
    const startAng = Math.atan2(wp1.z - startWp.z, wp1.x - startWp.x);
    const gantryGroup = new THREE.Group();
    const pillarGeo = trackGeo(new THREE.BoxGeometry(1.4, 12, 1.4));
    const bannerGeo = trackGeo(new THREE.BoxGeometry(1.6, 2.4, hw * 2.1));
    const gantryMat = trackGeo(new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12 }));
    const pLeft = new THREE.Mesh(pillarGeo, gantryMat);
    pLeft.position.set(0, 6, -hw);
    const pRight = new THREE.Mesh(pillarGeo, gantryMat);
    pRight.position.set(0, 6, hw);
    const topBar = new THREE.Mesh(bannerGeo, gantryMat);
    topBar.position.set(0, 11.5, 0);
    gantryGroup.add(pLeft, pRight, topBar);
    gantryGroup.position.set(startWp.x, 0, startWp.z);
    gantryGroup.rotation.y = -startAng;
    scene.add(gantryGroup);

    // Instanced Cyber Monoliths around perimeter (single draw call!)
    const towerCount = quality === 'low' ? 16 : quality === 'medium' ? 32 : 48;
    const towerGeo = trackGeo(new THREE.BoxGeometry(6, 1, 6));
    const towerMat = trackGeo(
      new THREE.MeshStandardMaterial({ color: 0x111736, emissive: 0x1e1b4b })
    );
    const instancedTowers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2;
      const rad = 175 + (i % 3) * 28;
      const h = 18 + (i % 5) * 14;
      dummy.position.set(Math.cos(ang) * rad, h / 2, Math.sin(ang) * rad);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      instancedTowers.setMatrixAt(i, dummy.matrix);
    }
    scene.add(instancedTowers);

    // Reusable Kart Geometry Pool
    const bodyGeo = trackGeo(new THREE.BoxGeometry(4.2, 1.1, 2.5));
    const cabinGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.85, 1.7));
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.6, 0.6, 0.5, 10));
    wheelGeo.rotateX(Math.PI / 2);
    const flameGeo = trackGeo(new THREE.ConeGeometry(0.65, 2.2, 8));
    flameGeo.rotateZ(Math.PI / 2);

    const wheelMat = trackGeo(new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    const cabinMat = trackGeo(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2 }));
    const flameMat = trackGeo(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));

    // Particle Texture & Particle Systems (Sparks & Warp Streaks)
    const particleTexture = trackGeo(createSoftParticleTexture());

    // 1. Drift & Exhaust Sparks System
    const MAX_SPARKS = 140;
    const sparkGeo = trackGeo(new THREE.BufferGeometry());
    const sparkPositions = new Float32Array(MAX_SPARKS * 3);
    const sparkColors = new Float32Array(MAX_SPARKS * 3);
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
    const sparkMat = trackGeo(
      new THREE.PointsMaterial({
        size: 1.4,
        map: particleTexture,
        transparent: true,
        opacity: 0.9,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    scene.add(sparkPoints);

    interface SparkData {
      active: boolean;
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      life: number;
      maxLife: number;
      r: number;
      g: number;
      b: number;
    }
    const sparks: SparkData[] = Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      r: 1,
      g: 1,
      b: 1,
    }));

    // 2. Warp Speed Streak System (Turbo & high speed)
    const MAX_STREAKS = 100;
    const streakGeo = trackGeo(new THREE.BufferGeometry());
    const streakPositions = new Float32Array(MAX_STREAKS * 3);
    const streakColors = new Float32Array(MAX_STREAKS * 3);
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
    streakGeo.setAttribute('color', new THREE.BufferAttribute(streakColors, 3));
    const streakMat = trackGeo(
      new THREE.PointsMaterial({
        size: 1.8,
        map: particleTexture,
        transparent: true,
        opacity: 0.8,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const streakPoints = new THREE.Points(streakGeo, streakMat);
    scene.add(streakPoints);

    interface StreakData {
      active: boolean;
      x: number;
      y: number;
      z: number;
      speed: number;
      life: number;
    }
    const streaks: StreakData[] = Array.from({ length: MAX_STREAKS }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      speed: 0,
      life: 0,
    }));

    // 3. Dynamic Tire Skid Marks System (Burning neon tire tracks on drift)
    const MAX_SKID_SEGS = 120;
    const skidGeo = trackGeo(new THREE.BufferGeometry());
    const skidPositions = new Float32Array(MAX_SKID_SEGS * 2 * 3);
    const skidColors = new Float32Array(MAX_SKID_SEGS * 2 * 3);
    skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPositions, 3));
    skidGeo.setAttribute('color', new THREE.BufferAttribute(skidColors, 3));
    const skidMat = trackGeo(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const skidLines = new THREE.LineSegments(skidGeo, skidMat);
    scene.add(skidLines);

    interface SkidSegment {
      active: boolean;
      life: number;
      maxLife: number;
      p1: [number, number, number];
      p2: [number, number, number];
      r: number;
      g: number;
      b: number;
    }
    const skidSegments: SkidSegment[] = Array.from({ length: MAX_SKID_SEGS }, () => ({
      active: false,
      life: 0,
      maxLife: 2.4,
      p1: [0, -100, 0],
      p2: [0, -100, 0],
      r: 0.05,
      g: 0.75,
      b: 0.95,
    }));
    const prevWheelPos = new Map<string, { lw: [number, number]; rw: [number, number] }>();

    // 4. Boost Shockwave Rings Pool (Turbo expansion rings)
    const MAX_SHOCKWAVES = 6;
    const shockwaveGeo = trackGeo(new THREE.RingGeometry(0.8, 1.6, 24));
    shockwaveGeo.rotateX(-Math.PI / 2);
    const shockwaveMat = trackGeo(
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const shockwaves: { active: boolean; life: number; maxLife: number; mesh: THREE.Mesh }[] = [];
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const rm = new THREE.Mesh(shockwaveGeo, shockwaveMat.clone());
      trackGeo(rm.material);
      rm.position.set(0, -100, 0);
      scene.add(rm);
      shockwaves.push({ active: false, life: 0, maxLife: 0.42, mesh: rm });
    }
    let shockwaveCooldown = 0;

    // Precalculate track bounds for live radar mini-map
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const wp of initialState.waypoints) {
      if (wp.x < minX) minX = wp.x;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.z < minZ) minZ = wp.z;
      if (wp.z > maxZ) maxZ = wp.z;
    }
    const radarBounds = {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      scale: 86 / (Math.max(maxX - minX, maxZ - minZ) || 1),
    };

    const kartMeshes = new Map<
      string,
      { group: THREE.Group; flame: THREE.Mesh; rx: number; rz: number; rHeading: number }
    >();

    const getOrCreateKart = (k: KartEntity) => {
      const existing = kartMeshes.get(k.id);
      if (existing) return existing;

      const group = new THREE.Group();
      const kartColor = new THREE.Color(k.color || '#8b5cf6');
      const bodyMat = trackGeo(
        new THREE.MeshStandardMaterial({
          color: kartColor,
          emissive: kartColor,
          emissiveIntensity: 0.28,
          roughness: 0.28,
          metalness: 0.65,
        })
      );
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.85;
      const cabin = new THREE.Mesh(cabinGeo, cabinMat);
      cabin.position.set(-0.2, 1.65, 0);

      // Neon Underglow Ground Plane (creates authentic cyberpunk light puddle)
      const underglowGeo = trackGeo(new THREE.PlaneGeometry(4.8, 3.2));
      const underglowMat = trackGeo(
        new THREE.MeshBasicMaterial({
          color: kartColor,
          transparent: true,
          opacity: 0.6,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const underglow = new THREE.Mesh(underglowGeo, underglowMat);
      underglow.rotation.x = -Math.PI / 2;
      underglow.position.y = 0.05;
      group.add(underglow);

      for (const [wx, wz] of [
        [1.3, 1.35],
        [1.3, -1.35],
        [-1.3, 1.35],
        [-1.3, -1.35],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.6, wz);
        group.add(w);
      }

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(-2.9, 0.85, 0);
      flame.visible = false;

      group.add(body, cabin, flame);
      group.position.set(k.x, 0, k.z);
      scene.add(group);

      const entry = { group, flame, rx: k.x, rz: k.z, rHeading: k.heading };
      kartMeshes.set(k.id, entry);
      return entry;
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastFrameMs = performance.now();
    let camRoll = 0;
    const camDesiredVec = new THREE.Vector3();
    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.004, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      if (document.hidden) return;
      const st = latestStateRef.current;
      if (!st) return;

      // Start Gantry neon pulse
      gantryMat.emissiveIntensity = 0.55 + Math.sin(nowMs * 0.005) * 0.35;

      let myMeshEntry: { rx: number; rz: number; rHeading: number } | null = null;
      let myKart: KartEntity | null = null;

      for (const k of st.karts) {
        const entry = getOrCreateKart(k);
        const isMe = k.id === myPlayerId;

        if (isMe) {
          const pred = localKartPredRef.current;
          if (!pred.initialized) {
            pred.x = k.x;
            pred.z = k.z;
            pred.heading = k.heading;
            pred.speed = k.speed;
            pred.drifting = k.drifting;
            pred.driftCharge = k.driftCharge;
            pred.initialized = true;
          }

          if (st.phase === 'racing' && !k.finished) {
            let throttle = 0;
            let steer = 0;
            let drift = false;

            if (touchInputRef.current.active) {
              throttle = touchInputRef.current.throttle;
              steer = touchInputRef.current.steer;
              drift = touchInputRef.current.drift;
            } else {
              const ks = keysRef.current;
              if (ks.has('w') || ks.has('arrowup')) throttle += 1;
              if (ks.has('s') || ks.has('arrowdown')) throttle -= 1;
              if (ks.has('a') || ks.has('arrowleft')) steer -= 1;
              if (ks.has('d') || ks.has('arrowright')) steer += 1;
              drift = ks.has(' ') || ks.has('shift');
            }

            // Local drift prediction
            const wantsDrift = drift && Math.abs(steer) > 0.2 && pred.speed > 24;
            if (wantsDrift) {
              pred.drifting = true;
              pred.driftCharge = Math.min(100, pred.driftCharge + 55 * dt);
            } else {
              pred.drifting = false;
              pred.driftCharge = 0;
            }

            // Acceleration & braking
            const maxSpeed = k.boostActive ? 74 : 56;
            const accel = k.boostActive ? 68 : 44;
            if (throttle > 0) {
              pred.speed += throttle * accel * dt;
            } else if (throttle < 0) {
              pred.speed += throttle * 52 * dt;
            } else {
              pred.speed *= Math.pow(0.45, dt);
            }
            pred.speed = Math.max(-20, Math.min(maxSpeed, pred.speed));

            // Steering
            const turnRate = pred.drifting ? 2.65 : 2.05;
            const speedFactor = Math.min(1, Math.abs(pred.speed) / 14);
            const dirSign = pred.speed >= -0.5 ? 1 : -1;
            pred.heading += steer * turnRate * speedFactor * dirSign * dt;

            // Direct position integration
            pred.x += Math.cos(pred.heading) * pred.speed * dt;
            pred.z += Math.sin(pred.heading) * pred.speed * dt;

            // Authoritative server reconciliation (exponential error decay)
            const errX = k.x - pred.x;
            const errZ = k.z - pred.z;
            const errDist = Math.hypot(errX, errZ);
            if (errDist > 14.0) {
              pred.x = k.x;
              pred.z = k.z;
            } else if (errDist > 0.1) {
              pred.x += errX * 0.22;
              pred.z += errZ * 0.22;
            }

            let diffHead = k.heading - pred.heading;
            while (diffHead > Math.PI) diffHead -= Math.PI * 2;
            while (diffHead < -Math.PI) diffHead += Math.PI * 2;
            pred.heading += diffHead * 0.25;

            pred.speed += (k.speed - pred.speed) * 0.22;
          } else {
            pred.x = k.x;
            pred.z = k.z;
            pred.heading = k.heading;
            pred.speed = k.speed;
          }

          entry.rx = pred.x;
          entry.rz = pred.z;
          entry.rHeading = pred.heading;
        } else {
          // Opponents: smooth snapshot interpolation
          entry.rx += (k.x - entry.rx) * 0.32;
          entry.rz += (k.z - entry.rz) * 0.32;

          let diff = k.heading - entry.rHeading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          entry.rHeading += diff * 0.28;
        }

        entry.group.position.set(entry.rx, 0, entry.rz);
        // Three.js rotation.y rotates +X toward -Z, so negate heading!
        const driftVisualYaw = k.drifting ? 0.22 : 0;
        entry.group.rotation.y = -entry.rHeading + driftVisualYaw;
        entry.flame.visible = k.boostActive || k.driftCharge >= 42;

        if (isMe || (!myMeshEntry && st.karts[0]?.id === k.id)) {
          myMeshEntry = entry;
          myKart = k;
        }

        // Spawn drift & exhaust sparks
        if (k.drifting || k.boostActive) {
          const spawnCount = k.boostActive ? 3 : 2;
          for (let s = 0; s < spawnCount; s++) {
            const deadIdx = sparks.findIndex((p) => !p.active);
            if (deadIdx !== -1) {
              const sp = sparks[deadIdx];
              sp.active = true;
              sp.life = 0;
              sp.maxLife = k.boostActive ? 0.3 + Math.random() * 0.2 : 0.4 + Math.random() * 0.25;
              const angle = entry.rHeading;
              const offsetDist = -2.2;
              const spreadX = (Math.random() - 0.5) * 1.6;
              sp.x = entry.rx + Math.cos(angle) * offsetDist - Math.sin(angle) * spreadX;
              sp.y = 0.35 + Math.random() * 0.3;
              sp.z = entry.rz + Math.sin(angle) * offsetDist + Math.cos(angle) * spreadX;

              const speedVal = k.boostActive ? 7 : 3.5;
              sp.vx = -Math.cos(angle) * speedVal + (Math.random() - 0.5) * 2;
              sp.vy = 1.0 + Math.random() * 1.8;
              sp.vz = -Math.sin(angle) * speedVal + (Math.random() - 0.5) * 2;

              if (k.boostActive) {
                // Turbo boost flame sparks
                sp.r = 0.3 + Math.random() * 0.7;
                sp.g = 0.85 + Math.random() * 0.15;
                sp.b = 1.0;
              } else {
                // Multi-tier progressive drift sparks based on driftCharge
                if (k.driftCharge >= 45) {
                  // Tier 3: Blazing Gold/Amber
                  sp.r = 1.0;
                  sp.g = 0.65 + Math.random() * 0.25;
                  sp.b = 0.05;
                } else if (k.driftCharge >= 24) {
                  // Tier 2: Magenta/Violet
                  sp.r = 0.95;
                  sp.g = 0.18 + Math.random() * 0.2;
                  sp.b = 0.95;
                } else {
                  // Tier 1: Electric Cyan
                  sp.r = 0.1;
                  sp.g = 0.78 + Math.random() * 0.2;
                  sp.b = 1.0;
                }
              }
            }
          }
        }

        // Record and deposit tire skid marks on asphalt during drift
        const cosH = Math.cos(entry.rHeading);
        const sinH = Math.sin(entry.rHeading);
        const lwX = entry.rx + cosH * (-1.3) - sinH * (-1.35);
        const lwZ = entry.rz + sinH * (-1.3) + cosH * (-1.35);
        const rwX = entry.rx + cosH * (-1.3) - sinH * (1.35);
        const rwZ = entry.rz + sinH * (-1.3) + cosH * (1.35);

        const prevW = prevWheelPos.get(k.id);
        if (k.drifting && prevW) {
          const dL = Math.hypot(lwX - prevW.lw[0], lwZ - prevW.lw[1]);
          if (dL > 0.35 && dL < 8.0) {
            const skidPairs = [
              { p1: [prevW.lw[0], 0.04, prevW.lw[1]], p2: [lwX, 0.04, lwZ] },
              { p1: [prevW.rw[0], 0.04, prevW.rw[1]], p2: [rwX, 0.04, rwZ] },
            ];
            for (const sp of skidPairs) {
              const segIdx = skidSegments.findIndex((s) => !s.active);
              if (segIdx !== -1) {
                const seg = skidSegments[segIdx];
                seg.active = true;
                seg.life = 0;
                seg.maxLife = 2.4;
                seg.p1 = sp.p1 as [number, number, number];
                seg.p2 = sp.p2 as [number, number, number];
                if (k.driftCharge >= 45) {
                  seg.r = 1.0;
                  seg.g = 0.7;
                  seg.b = 0.1;
                } else if (k.driftCharge >= 24) {
                  seg.r = 0.9;
                  seg.g = 0.2;
                  seg.b = 0.9;
                } else {
                  seg.r = 0.05;
                  seg.g = 0.75;
                  seg.b = 0.95;
                }
              }
            }
          }
        }
        if (k.drifting) {
          prevWheelPos.set(k.id, { lw: [lwX, lwZ], rw: [rwX, rwZ] });
        } else {
          prevWheelPos.delete(k.id);
        }
      }

      // Update Sparks
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparks[i];
        if (sp.active) {
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            sp.active = false;
            sparkPositions[i * 3 + 1] = -100;
          } else {
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            sp.z += sp.vz * dt;
            sp.vy -= 4.2 * dt;
            const fade = 1 - (sp.life / sp.maxLife);
            sparkPositions[i * 3] = sp.x;
            sparkPositions[i * 3 + 1] = Math.max(0.05, sp.y);
            sparkPositions[i * 3 + 2] = sp.z;
            sparkColors[i * 3] = sp.r * fade;
            sparkColors[i * 3 + 1] = sp.g * fade;
            sparkColors[i * 3 + 2] = sp.b * fade;
          }
        }
      }
      (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // Update Skid Segments
      for (let i = 0; i < MAX_SKID_SEGS; i++) {
        const seg = skidSegments[i];
        const base = i * 6;
        if (seg.active) {
          seg.life += dt;
          if (seg.life >= seg.maxLife) {
            seg.active = false;
            skidPositions[base + 1] = -100;
            skidPositions[base + 4] = -100;
          } else {
            const alpha = 1 - (seg.life / seg.maxLife);
            skidPositions[base] = seg.p1[0];
            skidPositions[base + 1] = seg.p1[1];
            skidPositions[base + 2] = seg.p1[2];
            skidPositions[base + 3] = seg.p2[0];
            skidPositions[base + 4] = seg.p2[1];
            skidPositions[base + 5] = seg.p2[2];

            skidColors[base] = seg.r * alpha;
            skidColors[base + 1] = seg.g * alpha;
            skidColors[base + 2] = seg.b * alpha;
            skidColors[base + 3] = seg.r * alpha;
            skidColors[base + 4] = seg.g * alpha;
            skidColors[base + 5] = seg.b * alpha;
          }
        }
      }
      (skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (skidGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // Spawn and Update Warp Streaks during turbo / high speed
      const isPlayerBoosting = myKart?.boostActive || false;
      const playerSpeed = Math.abs(myKart?.speed || 0);

      if ((isPlayerBoosting || playerSpeed > 26) && myMeshEntry) {
        for (let s = 0; s < 2; s++) {
          const deadStreak = streaks.findIndex((stk) => !stk.active);
          if (deadStreak !== -1) {
            const stk = streaks[deadStreak];
            stk.active = true;
            stk.life = 0;
            const forwardDist = 18 + Math.random() * 32;
            const sideDist = (Math.random() - 0.5) * 24;
            const height = 1 + Math.random() * 10;
            const ang = myMeshEntry.rHeading;
            stk.x = myMeshEntry.rx + Math.cos(ang) * forwardDist - Math.sin(ang) * sideDist;
            stk.y = height;
            stk.z = myMeshEntry.rz + Math.sin(ang) * forwardDist + Math.cos(ang) * sideDist;
            stk.speed = -(35 + Math.random() * 25);
          }
        }
      }

      for (let i = 0; i < MAX_STREAKS; i++) {
        const stk = streaks[i];
        if (stk.active && myMeshEntry) {
          stk.life += dt;
          if (stk.life >= 0.45) {
            stk.active = false;
            streakPositions[i * 3 + 1] = -100;
          } else {
            const ang = myMeshEntry.rHeading;
            stk.x += Math.cos(ang) * stk.speed * dt;
            stk.z += Math.sin(ang) * stk.speed * dt;
            const fade = 1 - stk.life / 0.45;
            streakPositions[i * 3] = stk.x;
            streakPositions[i * 3 + 1] = stk.y;
            streakPositions[i * 3 + 2] = stk.z;
            streakColors[i * 3] = 0.2 * fade;
            streakColors[i * 3 + 1] = 0.85 * fade;
            streakColors[i * 3 + 2] = 1.0 * fade;
          }
        }
      }
      (streakGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (streakGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // Spawn & Update Boost Shockwaves
      shockwaveCooldown -= dt;
      if (myKart?.boostActive && shockwaveCooldown <= 0 && myMeshEntry) {
        shockwaveCooldown = 0.12;
        const ringIdx = shockwaves.findIndex((r) => !r.active);
        if (ringIdx !== -1) {
          const sw = shockwaves[ringIdx];
          sw.active = true;
          sw.life = 0;
          const ang = myMeshEntry.rHeading;
          sw.mesh.position.set(
            myMeshEntry.rx - Math.cos(ang) * 2.6,
            0.5,
            myMeshEntry.rz - Math.sin(ang) * 2.6
          );
          sw.mesh.rotation.y = -ang;
          sw.mesh.scale.set(1, 1, 1);
          (sw.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
        }
      }

      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        const sw = shockwaves[i];
        if (sw.active) {
          sw.life += dt;
          if (sw.life >= sw.maxLife) {
            sw.active = false;
            sw.mesh.position.y = -100;
          } else {
            const prog = sw.life / sw.maxLife;
            const sc = 1.0 + prog * 4.5;
            sw.mesh.scale.set(sc, sc, sc);
            (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.85;
          }
        }
      }

      // Dynamic Camera FX (FOV Zoom, Rumble, Banking)
      if (myMeshEntry) {
        const camDist = isPlayerBoosting ? 23 : 21;
        const camHeight = isPlayerBoosting ? 9.0 : 9.5;

        // Rumble on boost or heavy drift
        const rumble = isPlayerBoosting ? 0.2 : (myKart?.drifting ? 0.1 : 0);
        const shakeX = (Math.random() - 0.5) * rumble;
        const shakeZ = (Math.random() - 0.5) * rumble;

        const desiredX = myMeshEntry.rx - Math.cos(myMeshEntry.rHeading) * camDist + shakeX;
        const desiredZ = myMeshEntry.rz - Math.sin(myMeshEntry.rHeading) * camDist + shakeZ;
        camDesiredVec.set(desiredX, camHeight, desiredZ);
        camera.position.lerp(camDesiredVec, 1 - Math.exp(-11 * dt));
        camera.lookAt(
          myMeshEntry.rx + Math.cos(myMeshEntry.rHeading) * 12,
          1.8,
          myMeshEntry.rz + Math.sin(myMeshEntry.rHeading) * 12
        );

        // Dynamic FOV Warp
        const targetFov = isPlayerBoosting ? 75 : (62 + (playerSpeed / 40) * 6);
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5 * dt));

        // Camera banking into turns (applied in camera-local Z after lookAt)
        const targetRoll = myKart?.drifting
          ? (myKart.heading > myMeshEntry.rHeading ? -0.05 : 0.05)
          : 0;
        camRoll = THREE.MathUtils.lerp(camRoll, targetRoll, 1 - Math.exp(-6 * dt));
        camera.rotateZ(camRoll);
        camera.updateProjectionMatrix();
      }

      // Render Mini-Map Circuit Radar
      const miniMapCv = miniMapRef.current;
      if (miniMapCv && st.waypoints.length > 2) {
        const mctx = miniMapCv.getContext('2d');
        if (mctx) {
          const mw = miniMapCv.width;
          const mh = miniMapCv.height;
          mctx.clearRect(0, 0, mw, mh);

          // Radar background
          mctx.save();
          mctx.fillStyle = 'rgba(6, 10, 26, 0.82)';
          mctx.beginPath();
          mctx.arc(mw / 2, mh / 2, mw / 2 - 2, 0, Math.PI * 2);
          mctx.fill();
          mctx.strokeStyle = 'rgba(6, 182, 212, 0.5)';
          mctx.lineWidth = 1.5;
          mctx.stroke();

          const cx = radarBounds.cx;
          const cz = radarBounds.cz;
          const sc = radarBounds.scale;
          const toMapX = (wx: number) => mw / 2 + (wx - cx) * sc;
          const toMapY = (wz: number) => mh / 2 + (wz - cz) * sc;

          // Track circuit outline
          mctx.beginPath();
          st.waypoints.forEach((wp, idx) => {
            const mx = toMapX(wp.x);
            const my = toMapY(wp.z);
            if (idx === 0) mctx.moveTo(mx, my);
            else mctx.lineTo(mx, my);
          });
          mctx.closePath();
          mctx.strokeStyle = 'rgba(139, 92, 246, 0.75)';
          mctx.lineWidth = 3.5;
          mctx.stroke();

          // Boost Pads
          mctx.fillStyle = '#f59e0b';
          for (const bp of st.boostPads) {
            mctx.beginPath();
            mctx.arc(toMapX(bp.x), toMapY(bp.z), 2.2, 0, Math.PI * 2);
            mctx.fill();
          }

          // Start/Finish banner dot
          const sWp = st.waypoints[0];
          mctx.fillStyle = '#f97316';
          mctx.beginPath();
          mctx.arc(toMapX(sWp.x), toMapY(sWp.z), 3.2, 0, Math.PI * 2);
          mctx.fill();

          // All Karts
          for (const k of st.karts) {
            const isMe = k.id === myPlayerId;
            const kx = toMapX(k.x);
            const ky = toMapY(k.z);

            if (isMe) {
              mctx.beginPath();
              mctx.arc(kx, ky, 5.5, 0, Math.PI * 2);
              mctx.fillStyle = 'rgba(6, 182, 212, 0.4)';
              mctx.fill();
              mctx.beginPath();
              mctx.arc(kx, ky, 3.2, 0, Math.PI * 2);
              mctx.fillStyle = '#22d3ee';
              mctx.fill();
            } else {
              mctx.beginPath();
              mctx.arc(kx, ky, 2.6, 0, Math.PI * 2);
              mctx.fillStyle = k.color || '#ec4899';
              mctx.fill();
            }
          }
          mctx.restore();
        }
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      for (const item of disposables) item.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [Boolean(state), quality, myPlayerId]);

  // 2D Canvas Fallback if WebGL unavailable (e.g., restricted GPU-less browsers)
  useEffect(() => {
    if (webglSupported) return;
    let raf = 0;
    const drawFallback = () => {
      raf = window.requestAnimationFrame(drawFallback);
      const cvs = fallbackCanvasRef.current;
      const st = latestStateRef.current;
      if (!cvs || !st) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#050816';
      ctx.fillRect(0, 0, 640, 400);
      ctx.save();
      ctx.translate(320, 200);
      ctx.scale(1.8, 1.8);

      ctx.beginPath();
      st.waypoints.forEach((wp, idx) => {
        if (idx === 0) ctx.moveTo(wp.x, wp.z);
        else ctx.lineTo(wp.x, wp.z);
      });
      ctx.closePath();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = st.trackHalfWidth * 2;
      ctx.stroke();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      for (const k of st.karts) {
        ctx.fillStyle = k.color;
        ctx.beginPath();
        ctx.arc(k.x, k.z, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    raf = window.requestAnimationFrame(drawFallback);
    return () => window.cancelAnimationFrame(raf);
  }, [webglSupported]);

  if (!state) return <div className="p-8 text-center text-slate-400">Initializing 3D Circuit...</div>;

  const me = state.karts.find((k) => k.id === myPlayerId) || state.karts[0];
  const countdownSec = Math.max(0, Math.ceil((state.countdownEndsTs - Date.now()) / 1000));

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-3 py-2 px-2 select-none">
      {/* Race Telemetry Bar + Adaptive Graphics Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 rounded-2xl glass-strong border border-white/12 shadow-glow-lg text-xs">
        <div className="flex items-center gap-4">
          <span className="text-base font-black text-cyan-300 text-glow-cyan">
            POS #{me?.position ?? 1}/{state.karts.length}
          </span>
          <span className="font-mono font-bold text-violet-200 text-glow-violet">
            LAP {Math.min(state.totalLaps, me?.lap ?? 1)}/{state.totalLaps}
          </span>
          <span className="font-mono text-emerald-300 font-bold">
            {Math.round(Math.abs(me?.speed ?? 0) * 2.4)} KM/H
          </span>
          {me && me.driftCharge > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="w-14 h-2 rounded-full bg-slate-800 overflow-hidden border border-white/20">
                <div
                  className={`h-full transition-all duration-75 ${
                    me.driftCharge >= 45
                      ? 'bg-amber-400 shadow-neon-gold'
                      : me.driftCharge >= 24
                      ? 'bg-pink-500 shadow-neon-pink'
                      : 'bg-cyan-400 shadow-neon-cyan'
                  }`}
                  style={{ width: `${Math.min(100, (me.driftCharge / 50) * 100)}%` }}
                />
              </div>
              <span className="text-[10px] font-mono font-bold text-slate-300">MINI-TURBO</span>
            </div>
          )}
          {me?.boostActive && (
            <span className="px-2.5 py-1 rounded-lg bg-cyan-500/30 text-cyan-200 font-black tracking-wider animate-pulse border border-cyan-400/50 shadow-neon-cyan">
              TURBO!
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-400 mr-1 font-semibold">3D Quality:</span>
          {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuality(q)}
              className={`px-2.5 py-1 rounded-lg capitalize font-bold text-xs transition-all ${
                quality === q
                  ? 'bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-neon-violet border border-violet-400/40'
                  : 'bg-cosmos-950/80 hover:bg-cosmos-900 border border-white/10 text-slate-400'
              }`}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* 3D WebGL Viewport */}
      <div className="relative w-full h-[380px] sm:h-[470px] rounded-2xl overflow-hidden border-2 border-cyan-500/40 shadow-glow-lg shadow-neon-cyan/20 bg-cosmos-950">
        {webglSupported ? (
          <div ref={mountRef} data-testid="kart-3d-viewport" className="w-full h-full" />
        ) : (
          <canvas
            ref={fallbackCanvasRef}
            width={640}
            height={400}
            className="w-full h-full block"
          />
        )}

        {/* Warp Speed Tunnel / Boost Vignette */}
        {(me?.boostActive || Math.abs(me?.speed || 0) > 25) && (
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300 z-10"
            style={{
              background: me?.boostActive
                ? 'radial-gradient(circle at center, transparent 38%, rgba(6, 182, 212, 0.22) 75%, rgba(139, 92, 246, 0.4) 100%)'
                : 'radial-gradient(circle at center, transparent 55%, rgba(6, 182, 212, 0.14) 100%)',
              boxShadow: me?.boostActive ? 'inset 0 0 65px rgba(6, 182, 212, 0.45)' : undefined,
            }}
          >
            {me?.boostActive && (
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-transparent via-cyan-400/10 to-violet-500/25 animate-pulse" />
            )}
          </div>
        )}

        {/* Cyber Radar Mini-Map (Live track & kart tracking) */}
        <div className="absolute top-3 right-3 flex flex-col items-center gap-0.5 p-1.5 rounded-2xl glass-strong border border-cyan-400/30 shadow-neon-cyan/20 pointer-events-none select-none z-10">
          <canvas ref={miniMapRef} width={110} height={110} className="rounded-xl block" />
          <span className="text-[9px] font-mono font-black tracking-widest text-cyan-300">RADAR</span>
        </div>

        {/* Countdown Overlay */}
        {state.phase === 'countdown' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/45 pointer-events-none">
            <div className="text-6xl font-black text-cyan-300 drop-shadow-[0_0_24px_rgba(6,182,212,0.9)]">
              {countdownSec > 0 ? countdownSec : 'GO!'}
            </div>
          </div>
        )}

        {/* Mobile Touch Steering & Pedals */}
        <div className="sm:hidden absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={() => {
                touchInputRef.current.active = true;
                touchInputRef.current.steer = -1;
              }}
              onPointerUp={() => {
                touchInputRef.current.steer = 0;
              }}
              className="w-14 h-14 rounded-2xl bg-cosmos-900/85 border border-white/20 text-xl font-black text-white"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => {
                touchInputRef.current.active = true;
                touchInputRef.current.steer = 1;
              }}
              onPointerUp={() => {
                touchInputRef.current.steer = 0;
              }}
              className="w-14 h-14 rounded-2xl bg-cosmos-900/85 border border-white/20 text-xl font-black text-white"
            >
              ▶
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onPointerDown={() => {
                touchInputRef.current.active = true;
                touchInputRef.current.drift = true;
              }}
              onPointerUp={() => {
                touchInputRef.current.drift = false;
              }}
              className="px-3 h-14 rounded-2xl bg-violet-600/85 border border-violet-300 text-xs font-black text-white"
            >
              DRIFT
            </button>
            <button
              type="button"
              onPointerDown={() => {
                touchInputRef.current.active = true;
                touchInputRef.current.throttle = 1;
              }}
              onPointerUp={() => {
                touchInputRef.current.throttle = 0;
              }}
              className="px-4 h-14 rounded-2xl bg-emerald-500/90 border border-emerald-200 text-xs font-black text-cosmos-950"
            >
              GAS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
