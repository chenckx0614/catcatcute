import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { AppMode, CatAction, CatZone, InteractiveTool } from '../types';
import {
  AnimaModelDescriptor,
  CarnivoreFrameInput,
  makeCarnivore,
} from './anima/carnivores.js';

export interface AnimaCatProps {
  modelPath: string;
  targetHeight: number;
  mode: AppMode;
  activeTool: InteractiveTool;
  action: CatAction;
  teaserPosRef: React.MutableRefObject<THREE.Vector3>;
  teaserActive: boolean;
  feedTrigger: number;
  onZoneInteract: (zone: CatZone) => void;
  onPetStateChange: (petting: boolean) => void;
  onOrbitLockChange?: (locked: boolean) => void;
  onTeaserBat?: () => void;
  onActionSettled?: (next: CatAction) => void;
  onCompanionStatusChange?: (status: string) => void;
  onEmoteBurst?: (kind: 'heart' | 'sparkle' | 'angry', worldPos: THREE.Vector3) => void;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

const _vWorld = new THREE.Vector3();
const _vPos = new THREE.Vector3();
const _qRot = new THREE.Quaternion();
const _vScale = new THREE.Vector3();
const _vEyeTarget = new THREE.Vector3();
const _vEyeOffset = new THREE.Vector3();
const _qIdentity = new THREE.Quaternion();
const _mEyeLocal = new THREE.Matrix4();

/**
 * Realistic 38-bone cat component powered directly by animaJS's video-tracked feline
 * biomechanical solver (real 60fps cat loaf & forepaw stretch, real 30fps sit & floor rise,
 * real 50-frame face-washing groom, real feline stalk crouch, and gentle lifelike reactions).
 */
export const AnimaCat: React.FC<AnimaCatProps> = ({
  modelPath,
  targetHeight,
  mode,
  activeTool,
  action,
  teaserPosRef,
  teaserActive,
  feedTrigger,
  onZoneInteract,
  onPetStateChange,
  onOrbitLockChange,
  onTeaserBat,
  onActionSettled,
  onCompanionStatusChange,
  onEmoteBurst,
}) => {
  const { gl, camera } = useThree();
  const gltf = useGLTF(modelPath);

  const rootGroupRef = useRef<THREE.Group>(null);
  const meshGroupRef = useRef<THREE.Group>(null);

  // 6 live raycast colliders (synced every frame to real posed skull/ear/spine/tail anchors)
  const headHitRef = useRef<THREE.Mesh>(null);
  const chinHitRef = useRef<THREE.Mesh>(null);
  const earLHitRef = useRef<THREE.Mesh>(null);
  const earRHitRef = useRef<THREE.Mesh>(null);
  const bellyHitRef = useRef<THREE.Mesh>(null);
  const backHitRef = useRef<THREE.Mesh>(null);
  const tailHitRef = useRef<THREE.Mesh>(null);

  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());
  const pointerDownZoneRef = useRef<CatZone | null>(null);
  const pointerNdcRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPointerMoveRef = useRef<number>(0);
  const lastEmoteTimeRef = useRef<number>(0);

  // Build DetachedBindMode 38-bone SkinnedMesh + official makeCarnivore motion-tracked solver
  const rig = useMemo(() => {
    const nearScene = gltf.scenes[0] ?? gltf.scene;
    const meta = nearScene.userData as AnimaModelDescriptor;
    const srcMesh = nearScene.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    const anchors = meta.anchors;
    const boneCount = anchors.skin;

    const geo = srcMesh.geometry.clone();
    const ids = geo.getAttribute('_bones');
    const weights = geo.getAttribute('_blend');

    // Normalize vertex colors to float32 for smooth cross-GPU rendering
    const colors = geo.getAttribute('color');
    if (colors && colors.itemSize === 3 && colors.array.BYTES_PER_ELEMENT < 4) {
      const rgb = new THREE.Float32BufferAttribute(new Float32Array(colors.count * 3), 3);
      for (let i = 0; i < colors.count; i++) {
        rgb.setXYZ(i, colors.getX(i), colors.getY(i), colors.getZ(i));
      }
      geo.setAttribute('color', rgb);
    }

    const joints = new THREE.Uint16BufferAttribute(new Uint16Array(ids.count * 4), 4);
    const blend = new THREE.Float32BufferAttribute(new Float32Array(ids.count * 4), 4);
    for (let i = 0; i < ids.count; i++) {
      for (let j = 0; j < 4; j++) {
        joints.array[4 * i + j] = ids.getComponent(i, j);
        blend.array[4 * i + j] = weights.getComponent(i, j);
      }
    }
    geo.deleteAttribute('_bones');
    geo.deleteAttribute('_blend');
    geo.setAttribute('skinIndex', joints);
    geo.setAttribute('skinWeight', blend);
    geo.computeBoundingBox();

    const srcMat = srcMesh.material as THREE.MeshStandardMaterial;
    const mat = srcMat.clone();
    mat.roughness = 0.84;
    mat.metalness = 0.0;

    const bones = Array.from({ length: boneCount }, () => new THREE.Bone());
    const skeleton = new THREE.Skeleton(bones);
    const skinnedMesh = new THREE.SkinnedMesh(geo, mat);
    skinnedMesh.bindMode = THREE.DetachedBindMode;
    skinnedMesh.bind(skeleton, new THREE.Matrix4());
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;
    skinnedMesh.frustumCulled = false;

    const bbox = geo.boundingBox!;
    const rawHeight = Math.max(0.1, bbox.max.y - bbox.min.y);
    const scaleFactor = targetHeight / rawHeight;

    // Stationary path keeps cat gracefully centered at origin across all gaits (including stalk!)
    const sample = makeCarnivore({
      model: meta,
      path: (_t, out) => out.set(0, 0),
      activity: 'sleep',
      phase: 0,
    });

    const v = (p: [number, number, number]) => new THREE.Vector3(p[0], p[1], p[2]);
    const headAnchor = v(anchors.head);
    const hipsAnchor = v(anchors.hips);
    const chestAnchor = v(anchors.chest);
    const midAnchor = hipsAnchor.clone().lerp(chestAnchor, 0.5);
    const earAnchors: [THREE.Vector3, THREE.Vector3] = [
      v(anchors.ears[0]),
      v(anchors.ears[1]),
    ];
    const eyeAnchors: [THREE.Vector3, THREE.Vector3] = [
      v(anchors.eyes[0]),
      v(anchors.eyes[1]),
    ];
    const tailMidAnchor = new THREE.Vector3(
      anchors.tail[0] - (anchors.tailLength / 8) * 3.5,
      anchors.tail[1],
      anchors.tail[2]
    );

    // Per-bone decomposed buffers for silky exponential cross-fading between any two gaits
    const displayPos = Array.from({ length: boneCount }, () => new THREE.Vector3());
    const displayQuat = Array.from({ length: boneCount }, () => new THREE.Quaternion());
    const displayScale = Array.from({ length: boneCount }, () => new THREE.Vector3(1, 1, 1));

    return {
      key: meta.key,
      H: -meta.foot,
      modelScale: anchors.scale,
      scaleFactor,
      skinnedMesh,
      skeleton,
      geo,
      mat,
      sample,
      headAnchor,
      midAnchor,
      earAnchors,
      eyeAnchors,
      tailMidAnchor,
      displayPos,
      displayQuat,
      displayScale,
    };
  }, [gltf, targetHeight]);

  useEffect(() => {
    return () => {
      rig.skeleton.dispose();
      rig.geo.dispose();
      rig.mat.dispose();
    };
  }, [rig]);

  const headWorldRef = useRef(new THREE.Vector3(0, 1.05, 0.35));

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerNdcRef.current.x = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerNdcRef.current.y = -(e.clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
      lastPointerMoveRef.current = performance.now();
    };
    const onUp = () => {
      if (pointerDownZoneRef.current) {
        pointerDownZoneRef.current = null;
        onPetStateChange(false);
        onOrbitLockChange?.(false);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onPetStateChange, onOrbitLockChange]);

  const animRef = useRef({
    initialized: false,
    displayY: 0,
    displayBlink: 0,
    prevAction: action,
    actionTimer: 0,
    lyingClock: 0,
    wakingRemaining: 4.2,
    eatTimer: 0,
    lastFeedTrigger: feedTrigger,
    lookYaw: 0,
    lookDown: 0,
    happySquint: 0,
    petHeadBlend: 0,
    petChinBlend: 0,
    petBackBlend: 0,
    bellyBlend: 0,
    curiousBlend: 0,
    earFlickTimer: 0,
    lastTeaserBat: 0,
    sleepClockOffset: 0,
    lastCompanionStatus: '打盹陪伴中',
  });

  useEffect(() => {
    if (feedTrigger !== animRef.current.lastFeedTrigger) {
      animRef.current.lastFeedTrigger = feedTrigger;
      animRef.current.eatTimer = 2.95;
    }
  }, [feedTrigger]);

  const latestPropsRef = useRef({
    mode,
    activeTool,
    onZoneInteract,
    onPetStateChange,
    onOrbitLockChange,
    onTeaserBat,
    onActionSettled,
    onCompanionStatusChange,
    onEmoteBurst,
  });
  latestPropsRef.current = {
    mode,
    activeTool,
    onZoneInteract,
    onPetStateChange,
    onOrbitLockChange,
    onTeaserBat,
    onActionSettled,
    onCompanionStatusChange,
    onEmoteBurst,
  };

  const emitAtHead = (kind: 'heart' | 'sparkle' | 'angry') => {
    const { onEmoteBurst: burst } = latestPropsRef.current;
    if (!burst) return;
    const pos = headWorldRef.current.clone();
    pos.y += 0.28;
    burst(kind, pos);
  };

  useEffect(() => {
    const st = animRef.current;
    if (action !== st.prevAction) {
      st.prevAction = action;
      st.actionTimer = 0;
      if (action === 'lying_down') {
        st.lyingClock = 0;
      } else if (action === 'waking_up') {
        st.wakingRemaining = 4.2;
      } else if (action === 'ear_flick') {
        st.earFlickTimer = 1.0;
      }
      if (action === 'high_five' || action === 'roll_cute' || action === 'eat_fish') {
        emitAtHead('heart');
      } else if (action === 'bow_stretch' || action === 'ear_flick') {
        emitAtHead('sparkle');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  // Native capture-phase Three.js Raycaster on canvas for all 6 zones
  useEffect(() => {
    const dom = gl.domElement;

    const raycastZone = (clientX: number, clientY: number): CatZone | null => {
      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      ndcRef.current.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycasterRef.current.setFromCamera(ndcRef.current, camera);

      const targets: Array<{ zone: CatZone; mesh: THREE.Mesh }> = [];
      if (earLHitRef.current) targets.push({ zone: 'ears', mesh: earLHitRef.current });
      if (earRHitRef.current) targets.push({ zone: 'ears', mesh: earRHitRef.current });
      if (headHitRef.current) targets.push({ zone: 'head', mesh: headHitRef.current });
      if (chinHitRef.current) targets.push({ zone: 'chin', mesh: chinHitRef.current });
      if (bellyHitRef.current) targets.push({ zone: 'belly', mesh: bellyHitRef.current });
      if (backHitRef.current) targets.push({ zone: 'back', mesh: backHitRef.current });
      if (tailHitRef.current) targets.push({ zone: 'tail', mesh: tailHitRef.current });

      targets.forEach((t) => t.mesh.updateMatrixWorld(true));
      const hits = raycasterRef.current.intersectObjects(
        targets.map((t) => t.mesh),
        false
      );
      if (hits.length === 0) return null;

      const firstMesh = hits[0].object;
      const found = targets.find((t) => t.mesh === firstMesh);
      return found ? found.zone : null;
    };

    const onPointerDownCapture = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const {
        mode: curMode,
        activeTool: curTool,
        onZoneInteract: interact,
        onPetStateChange: setPet,
        onOrbitLockChange: setLock,
      } = latestPropsRef.current;
      if (curMode === 'interactive' && curTool === 'teaser') return;

      const zone = raycastZone(e.clientX, e.clientY);
      if (!zone) return;

      e.stopPropagation();
      pointerDownZoneRef.current = zone;
      setLock?.(true);
      interact(zone);

      if (zone === 'head' || zone === 'chin' || zone === 'back') {
        setPet(true);
        emitAtHead('heart');
      } else if (zone === 'ears' || zone === 'tail') {
        emitAtHead('sparkle');
      } else if (zone === 'belly') {
        emitAtHead(curMode === 'interactive' ? 'angry' : 'sparkle');
      }
    };

    const onPointerMoveCanvas = (e: PointerEvent) => {
      const activeZone = pointerDownZoneRef.current;
      if (!activeZone) return;
      if (activeZone === 'head' || activeZone === 'chin' || activeZone === 'back') {
        const now = performance.now();
        if (now - lastEmoteTimeRef.current > 680) {
          if (raycastZone(e.clientX, e.clientY)) {
            lastEmoteTimeRef.current = now;
            emitAtHead('heart');
          }
        }
      }
    };

    dom.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    dom.addEventListener('pointermove', onPointerMoveCanvas, { passive: true });
    return () => {
      dom.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      dom.removeEventListener('pointermove', onPointerMoveCanvas);
    };
  }, [gl, camera]);

  // Main frame loop driven by real video-tracked animaJS feline solver + silky cross-fading
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const st = animRef.current;
    st.actionTimer += dt;
    if (st.eatTimer > 0) st.eatTimer = Math.max(0, st.eatTimer - dt);
    if (st.earFlickTimer > 0) st.earFlickTimer = Math.max(0, st.earFlickTimer - dt * 1.4);

    const isPetHead = action === 'pet_head';
    const isPetChin = action === 'pet_chin';
    const isPetBack = action === 'pet_back';
    const isPetAny = isPetHead || isPetChin || isPetBack;
    const isBellyResist = action === 'belly_resist';
    const isTailSurprise = action === 'tail_surprise';
    const isEarFlick = action === 'ear_flick';
    const isCurious = action === 'curious_tilt' || isEarFlick;
    const isEating = action === 'eat_fish' || st.eatTimer > 0;
    const isTeaser = mode === 'interactive' && activeTool === 'teaser' && teaserActive;

    // Smooth micro-overlay weights
    st.happySquint = damp(st.happySquint, isPetAny ? 1 : isEating ? 0.35 : 0, 5.5, dt);
    st.petHeadBlend = damp(st.petHeadBlend, isPetHead ? 1 : 0, 6.0, dt);
    st.petChinBlend = damp(st.petChinBlend, isPetChin ? 1 : 0, 6.0, dt);
    st.petBackBlend = damp(st.petBackBlend, isPetBack ? 1 : 0, 5.5, dt);
    st.bellyBlend = damp(st.bellyBlend, isBellyResist ? 1 : 0, 8.0, dt);
    st.curiousBlend = damp(st.curiousBlend, isCurious ? 1 : 0, 6.5, dt);

    // Cursor / teaser gaze yaw (gentle natural range so the head never twists unnaturally)
    const pointerRecentlyActive = performance.now() - lastPointerMoveRef.current < 3200;
    let targetYaw: number | null = null;
    let targetLookDown = 0;

    if (isTeaser) {
      const tp = teaserPosRef.current;
      targetYaw = THREE.MathUtils.clamp(tp.x * 0.42, -0.58, 0.58);
      targetLookDown = THREE.MathUtils.clamp((1.22 - tp.y) * 0.55, 0.08, 0.65);
      const dist = Math.hypot(tp.x, tp.y - 0.92);
      if (dist < 1.05 && t - st.lastTeaserBat > 1.25) {
        st.lastTeaserBat = t;
        latestPropsRef.current.onTeaserBat?.();
      }
    } else if (isTailSurprise) {
      targetYaw = -0.64; // crisp natural glance back toward its tail
    } else if (isBellyResist) {
      targetYaw = 0.28 * Math.sin(t * 5.2);
      targetLookDown = 0.38;
    } else if (isEating) {
      targetYaw = 0;
      targetLookDown = 0.92;
    } else if (mode === 'interactive' && action === 'idle' && pointerRecentlyActive) {
      targetYaw = THREE.MathUtils.clamp(pointerNdcRef.current.x * 0.36, -0.44, 0.44);
    }

    if (targetYaw !== null) {
      st.lookYaw = damp(st.lookYaw, targetYaw, isTeaser ? 7.5 : 4.2, dt);
    } else {
      st.lookYaw = damp(st.lookYaw, 0, 3.0, dt);
    }
    st.lookDown = damp(st.lookDown, targetLookDown, 4.8, dt);

    // Build exact motion-tracked animaJS carnivore frame input with native bind-space
    // blink / head-tilt / ear controls (ZERO post-hoc world-space shear!)
    const subtleRoll =
      st.petHeadBlend * Math.sin(t * 1.9) * 0.08 +
      st.curiousBlend * 0.22;
    const subtlePitch =
      st.petChinBlend * 0.18 -
      st.petHeadBlend * 0.06;
    const earPull =
      st.bellyBlend * 0.44 +
      st.petHeadBlend * 0.12 +
      st.petChinBlend * 0.10 +
      st.petBackBlend * 0.08;
    const earFlick =
      st.earFlickTimer > 0
        ? Math.sin(st.earFlickTimer * Math.PI * 5) * st.earFlickTimer * 0.34
        : 0;

    const frame: CarnivoreFrameInput = {
      seconds: t,
      heading: 0,
      strideWeight: 0,
      gait: 'idle',
      lookDown: st.lookDown,
      bite: 0,
      blink: st.happySquint * 0.96,
      headRoll: subtleRoll,
      headPitch: subtlePitch,
      earPull,
      earFlick,
    };

    let blendLambda = 7.5;

    if (action === 'lying_down') {
      // Real 60fps two-stage cat lie-down: graceful sitDown -> catBed loaf descent!
      st.lyingClock += dt * 1.65;
      frame.gait = 'sleep';
      frame.actionTime = st.lyingClock;
      frame.actionRemaining = 999;
      blendLambda = 11.0;
      if (st.lyingClock >= 5.05) {
        latestPropsRef.current.onActionSettled?.('sleep');
      }
    } else if (action === 'waking_up') {
      // Real 60fps liftHead -> floorRise waking sequence!
      st.wakingRemaining = Math.max(0, st.wakingRemaining - dt * 1.85);
      frame.gait = 'sleep';
      frame.actionTime = 6.0;
      frame.actionRemaining = st.wakingRemaining;
      blendLambda = 11.0;
      if (st.wakingRemaining <= 0.02) {
        latestPropsRef.current.onActionSettled?.('idle');
      }
    } else if (mode === 'companion') {
      // Real 60fps cat loaf + periodic natural forepaw stretch (feline-rest.js!)
      frame.gait = 'sleep';
      frame.seconds = t + st.sleepClockOffset;
      blendLambda = 8.5;
    } else if (action === 'high_five') {
      // Real 30fps graceful cat sit (sitDown -> poised seated posture looking at user!)
      frame.gait = 'sit';
      frame.actionTime = st.actionTimer * 1.35;
      frame.actionRemaining = 999;
      frame.lookYaw = pointerRecentlyActive ? st.lookYaw * 0.7 : null;
      blendLambda = 8.5;
    } else if (action === 'roll_cute') {
      // Real 50-frame video-tracked seated cat face-washing groom!
      frame.gait = 'groom';
      frame.actionTime = st.actionTimer * 0.95;
      blendLambda = 8.0;
    } else if (action === 'bow_stretch') {
      // Real 60fps feline-rest.js lying forepaw stretch (f = 460 -> 817 over ~4.6s!)
      frame.gait = 'sleep';
      // In feline-rest.js: f = 515 + 30 * (mod(time, 34) - 22.0); f=470 at t=20.5, f=810 at t=31.8
      frame.seconds = 20.5 + Math.min(11.4, st.actionTimer * 2.4);
      blendLambda = 7.0;
    } else if (isTeaser) {
      // Real feline stalk hunting crouch locked onto the teaser wand!
      frame.gait = 'stalk';
      frame.strideWeight = 0;
      frame.actionTime = Math.min(2.4, st.actionTimer * 1.4);
      frame.lookYaw = st.lookYaw;
      blendLambda = 8.0;
    } else if (isBellyResist) {
      // Real protective feline crouch + annoyed meow jaw + airplane ears (zero goofy kicks!)
      frame.gait = 'stalk';
      frame.strideWeight = 0;
      frame.actionTime = Math.min(1.6, st.actionTimer * 2.2);
      frame.lookYaw = st.lookYaw;
      frame.bite = st.actionTimer < 0.55 ? 0.55 * Math.sin((st.actionTimer / 0.55) * Math.PI) : 0;
      blendLambda = 9.0;
    } else {
      // Real calm standing idle (with authentic listening ear swivels & gentle gaze!)
      frame.gait = 'idle';
      frame.lookYaw = targetYaw !== null ? st.lookYaw : null;
      if (isEating) {
        frame.bite = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 9.5));
      }
      blendLambda = 7.5;
    }

    // Solve all 38 motion-tracked skin matrices natively in bind space (zero matrix shear!)
    const pose = rig.sample(frame);

    // Update live Companion status badge from real motion state
    if (mode === 'companion' && action === 'sleep') {
      const nextStatus = pose.state === 'stretching' ? '舒服伸懒腰中' : '打盹陪伴中';
      if (nextStatus !== st.lastCompanionStatus) {
        st.lastCompanionStatus = nextStatus;
        latestPropsRef.current.onCompanionStatusChange?.(nextStatus);
      }
    }

    // Subtle welcoming back-stroke lift on mid-spine (pure translation, zero shear)
    if (st.petBackBlend > 0.01) {
      pose.skin[1].elements[13] += 0.025 * rig.H * st.petBackBlend;
    }

    // === SILKY PER-BONE EXPONENTIAL CROSS-FADE INTO DETACHED SKELETON ===
    const alpha = st.initialized ? 1 - Math.exp(-blendLambda * dt) : 1;
    const targetBlink = pose.blink ?? 0;
    st.displayY = st.initialized ? damp(st.displayY, pose.position.y, blendLambda, dt) : pose.position.y;
    st.displayBlink = st.initialized ? damp(st.displayBlink, targetBlink, 16, dt) : targetBlink;

    const count = pose.skin.length;
    for (let i = 0; i < count; i++) {
      // Eyes (bones 7 & 8) are recomputed cleanly from the smoothed skull matrix below
      // so near-zero blink scales NEVER decompose or lag behind head rotation!
      if (i === 7 || i === 8) continue;
      pose.skin[i].decompose(_vPos, _qRot, _vScale);
      if (!st.initialized) {
        rig.displayPos[i].copy(_vPos);
        rig.displayQuat[i].copy(_qRot);
        rig.displayScale[i].copy(_vScale);
      } else {
        rig.displayPos[i].lerp(_vPos, alpha);
        rig.displayQuat[i].slerp(_qRot, alpha);
        rig.displayScale[i].lerp(_vScale, alpha);
      }
      rig.skeleton.bones[i].matrixWorld.compose(
        rig.displayPos[i],
        rig.displayQuat[i],
        rig.displayScale[i]
      );
    }

    // Recompute eye bones (7 & 8) directly in bind space from the smoothed skull matrixWorld!
    // Matches animaJS's exact eyelid retraction with 100% rigid skull lock and ZERO shear.
    const smoothBlink = THREE.MathUtils.clamp(st.displayBlink, 0, 1);
    const skullMat = rig.skeleton.bones[4].matrixWorld;
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1;
      const eyeBind = rig.eyeAnchors[i];
      _vEyeTarget.set(
        eyeBind.x - 0.000776 * rig.modelScale * smoothBlink,
        eyeBind.y - 0.000794 * rig.modelScale * smoothBlink,
        eyeBind.z - side * 0.000438 * rig.modelScale * smoothBlink
      );
      _vScale.set(1, 1 - 0.981 * smoothBlink, 1);
      _vEyeOffset.copy(eyeBind).multiply(_vScale);
      _vEyeTarget.sub(_vEyeOffset);
      _mEyeLocal.compose(_vEyeTarget, _qIdentity, _vScale);
      rig.skeleton.bones[7 + i].matrixWorld.multiplyMatrices(skullMat, _mEyeLocal);
    }

    st.initialized = true;
    rig.skeleton.update();

    if (meshGroupRef.current) {
      meshGroupRef.current.position.y = st.displayY * rig.scaleFactor;
    }

    // Sync 6 live raycast hit colliders + floating emote origin from smoothed posed anchors
    if (meshGroupRef.current && rootGroupRef.current) {
      meshGroupRef.current.updateMatrixWorld(true);
      const toLocalHit = (anchor: THREE.Vector3, boneIdx: number, out: THREE.Vector3) => {
        out
          .copy(anchor)
          .applyMatrix4(rig.skeleton.bones[boneIdx].matrixWorld)
          .applyMatrix4(meshGroupRef.current!.matrixWorld);
        rootGroupRef.current!.worldToLocal(out);
      };

      // Head & Chin
      _vWorld
        .copy(rig.headAnchor)
        .applyMatrix4(rig.skeleton.bones[4].matrixWorld)
        .applyMatrix4(meshGroupRef.current.matrixWorld);
      headWorldRef.current.copy(_vWorld);

      if (headHitRef.current && chinHitRef.current) {
        rootGroupRef.current.worldToLocal(_vWorld);
        headHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.08, _vWorld.z + 0.08);
        chinHitRef.current.position.set(_vWorld.x, _vWorld.y - 0.15, _vWorld.z + 0.16);
      }

      if (earLHitRef.current) {
        toLocalHit(rig.earAnchors[0], 5, _vWorld);
        earLHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.05, _vWorld.z);
      }
      if (earRHitRef.current) {
        toLocalHit(rig.earAnchors[1], 6, _vWorld);
        earRHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.05, _vWorld.z);
      }
      if (backHitRef.current && bellyHitRef.current) {
        toLocalHit(rig.midAnchor, 1, _vWorld);
        backHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.18, _vWorld.z);
        bellyHitRef.current.position.set(_vWorld.x, Math.max(0.15, _vWorld.y - 0.22), _vWorld.z + 0.05);
      }
      if (tailHitRef.current) {
        toLocalHit(rig.tailMidAnchor, 13, _vWorld);
        tailHitRef.current.position.copy(_vWorld);
      }
    }
  });

  return (
    <group ref={rootGroupRef} name="AnimaCatRoot">
      {/* Rotate -90deg around Y so animal +X (anterior) faces world +Z (toward camera) */}
      <group
        ref={meshGroupRef}
        rotation={[0, -Math.PI / 2, 0]}
        position={[0, rig.H * rig.scaleFactor, -0.06]}
        scale={[rig.scaleFactor, rig.scaleFactor, rig.scaleFactor]}
      >
        <primitive object={rig.skinnedMesh} />
      </group>

      {/* 6 Live Bone-Synced Raycast Hit Colliders */}
      <mesh ref={earLHitRef} position={[0.18, 1.35, 0.48]}>
        <sphereGeometry args={[0.16, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={earRHitRef} position={[-0.18, 1.35, 0.48]}>
        <sphereGeometry args={[0.16, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={headHitRef} position={[0, 1.15, 0.56]}>
        <sphereGeometry args={[0.38, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={chinHitRef} position={[0, 0.85, 0.66]}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={bellyHitRef} position={[0, 0.44, 0.08]}>
        <sphereGeometry args={[0.36, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={backHitRef} position={[0, 0.92, -0.10]}>
        <boxGeometry args={[0.60, 0.34, 0.94]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={tailHitRef} position={[0, 0.72, -0.95]}>
        <sphereGeometry args={[0.28, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
};
