import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { AppMode, CatAction, CatSkinId, CatZone, InteractiveTool } from '../types';
import {
  BoneMap,
  computeModelSpaceBonePos,
  computeModelSpaceBoneQuat,
  extractSymmetricBindPose,
  getBoneData,
} from './catRigHelper';
import { createClayCatMaterial, getSkinPreset } from './catSkins';

export interface RiggedCatProps {
  mode: AppMode;
  activeTool: InteractiveTool;
  skinId: CatSkinId;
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

const TARGET_CAT_HEIGHT = 1.62;
const CLAY_CAT_MODEL_PATH = `${import.meta.env.BASE_URL}models/clay_cat_hd.glb`;

const _qTarget = new THREE.Quaternion();
const _vTarget = new THREE.Vector3();
const _vWorld = new THREE.Vector3();

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export const RiggedCat: React.FC<RiggedCatProps> = ({
  mode,
  activeTool,
  skinId,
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
  const gltf = useGLTF(CLAY_CAT_MODEL_PATH);

  const rootGroupRef = useRef<THREE.Group>(null);
  const boneMapRef = useRef<BoneMap>(new Map());
  const headBoneRef = useRef<THREE.Bone | null>(null);
  const spine1BoneRef = useRef<THREE.Bone | null>(null);
  const earLBoneRef = useRef<THREE.Bone | null>(null);
  const earRBoneRef = useRef<THREE.Bone | null>(null);
  const tailMidBoneRef = useRef<THREE.Bone | null>(null);

  // 6 anatomical raycast colliders (synced live to skeleton bones!)
  const headHitRef = useRef<THREE.Mesh>(null);
  const chinHitRef = useRef<THREE.Mesh>(null);
  const earLHitRef = useRef<THREE.Mesh>(null);
  const earRHitRef = useRef<THREE.Mesh>(null);
  const bellyHitRef = useRef<THREE.Mesh>(null);
  const backHitRef = useRef<THREE.Mesh>(null);
  const tailHitRef = useRef<THREE.Mesh>(null);

  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());

  // Clone cleanly with SkeletonUtils whenever the chosen 3D breed model changes
  const { clonedScene, skinnedMesh } = useMemo(() => {
    const scene = SkeletonUtils.clone(gltf.scene);
    let foundMesh: THREE.SkinnedMesh | null = null;
    scene.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        sm.castShadow = true;
        sm.receiveShadow = true;
        sm.frustumCulled = false;
        foundMesh = sm;
      }
    });
    return { clonedScene: scene, skinnedMesh: foundMesh as THREE.SkinnedMesh | null };
  }, [gltf.scene]);

  // Create matte clay + live facial expression PBR material
  const clayMatBundle = useMemo(
    () => createClayCatMaterial(getSkinPreset(skinId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    clayMatBundle.applySkin(getSkinPreset(skinId));
  }, [skinId, clayMatBundle]);

  useEffect(() => {
    return () => clayMatBundle.dispose();
  }, [clayMatBundle]);

  // Uniform normalized scale (zero stretching; feet rest cleanly at Y = 0)
  const normTransform = useMemo(() => {
    const baseScale = TARGET_CAT_HEIGHT / 370.6;
    return {
      scale: [baseScale, baseScale, baseScale] as [number, number, number],
      offset: [0, 0.006 * 100 * baseScale, -0.14] as [number, number, number],
    };
  }, []);

  useEffect(() => {
    if (!skinnedMesh) return;
    skinnedMesh.material = clayMatBundle.material;

    const map = extractSymmetricBindPose(skinnedMesh);
    boneMapRef.current = map;
    headBoneRef.current = getBoneData(map, 'head_018')?.bone ?? null;
    spine1BoneRef.current = getBoneData(map, 'spine.01_012')?.bone ?? null;
    earLBoneRef.current = getBoneData(map, 'ear.L_019')?.bone ?? null;
    earRBoneRef.current = getBoneData(map, 'ear.R_020')?.bone ?? null;
    tailMidBoneRef.current = getBoneData(map, 'tail.02_09')?.bone ?? null;
  }, [clonedScene, skinnedMesh, clayMatBundle]);

  const pointerDownZoneRef = useRef<CatZone | null>(null);
  const pointerNdcRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastEmoteTimeRef = useRef<number>(0);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerNdcRef.current.x = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      pointerNdcRef.current.y = -(e.clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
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
    sleepFactor: mode === 'companion' ? 1 : 0,
    transitionProgress: 1,
    blinkTimer: 2.8,
    // Autonomous companion micro-behaviors
    autoSleepTimer: 8.5,
    autoSleepKind: 'none' as 'none' | 'groom' | 'yawn' | 'peek',
    autoSleepRemaining: 0,
    // Autonomous interactive curious tilt
    autoIdleTimer: 7.0,
    autoIdleTiltRemaining: 0,
    autoIdleTiltDir: 1,
    earTwitchTimer: 4.0,
    earTwitchPhase: 0,
    actionTimer: 0,
    prevAction: action,
    lookYaw: 0,
    lookPitch: 0,
    pawBatSide: 1,
    pawBatPhase: 0,
    // Smooth expression shader channels
    blush: 0,
    pupilScale: 0.88,
    pupilSlit: 0,
    starEyes: 0,
    browMood: 0,
    eatTimer: 0,
    lastFeedTrigger: feedTrigger,
    lastCompanionStatus: '打盹陪伴中',
  });

  useEffect(() => {
    if (feedTrigger !== animRef.current.lastFeedTrigger) {
      animRef.current.lastFeedTrigger = feedTrigger;
      animRef.current.eatTimer = 2.9;
    }
  }, [feedTrigger]);

  useEffect(() => {
    if (action !== animRef.current.prevAction) {
      animRef.current.prevAction = action;
      animRef.current.actionTimer = 0;
      if (action === 'waking_up' || action === 'lying_down') {
        animRef.current.transitionProgress = 0;
      }
      if (action === 'high_five' || action === 'roll_cute' || action === 'eat_fish') {
        emitAtHead('heart');
      } else if (action === 'bow_stretch' || action === 'ear_flick') {
        emitAtHead('sparkle');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  const latestPropsRef = useRef({
    mode,
    activeTool,
    onZoneInteract,
    onPetStateChange,
    onOrbitLockChange,
    onTeaserBat,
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
    onCompanionStatusChange,
    onEmoteBurst,
  };

  const emitAtHead = (kind: 'heart' | 'sparkle' | 'angry') => {
    const { onEmoteBurst: burst } = latestPropsRef.current;
    if (!burst || !rootGroupRef.current) return;
    if (headBoneRef.current) {
      headBoneRef.current.getWorldPosition(_vWorld);
      _vWorld.y += 0.34;
    } else {
      _vWorld.set(0, 1.35, 0.35);
    }
    burst(kind, _vWorld.clone());
  };

  // Capture-phase native Three.js Raycaster on canvas for all 6 zones:
  // ears, head, chin, belly, back, tail — intercepts before OrbitControls!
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

  // Main skeletal state machine + real cat loaf anatomy + live facial expressions
  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const bones = boneMapRef.current;
    if (bones.size === 0) return;

    const st = animRef.current;
    st.actionTimer += dt;

    // 1. Companion <-> Interactive sleepFactor transition
    const targetSleep = mode === 'companion' ? 1 : 0;
    if (action === 'waking_up' || action === 'lying_down') {
      st.transitionProgress = Math.min(1, st.transitionProgress + dt / 1.05);
      const p = st.transitionProgress;
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      st.sleepFactor = action === 'waking_up' ? 1 - eased : eased;
      if (st.transitionProgress >= 1) {
        onActionSettled?.(action === 'waking_up' ? 'idle' : 'sleep');
      }
    } else {
      st.sleepFactor = damp(st.sleepFactor, targetSleep, 4.4, dt);
    }

    const sf = st.sleepFactor;
    const af = 1 - sf;
    const stretchBell =
      action === 'waking_up' ? Math.sin(st.transitionProgress * Math.PI) * 0.9 : 0;

    // 2. Natural blinking
    st.blinkTimer -= dt;
    if (st.blinkTimer <= 0) st.blinkTimer = 2.6 + Math.random() * 3.8;
    const blinkCycle = st.blinkTimer < 0.16 ? Math.sin((st.blinkTimer / 0.16) * Math.PI) : 0;

    // 3. Autonomous Companion Micro-Behaviors (groom / yawn / drowsy peek)
    if (mode === 'companion' && action === 'sleep') {
      if (st.autoSleepRemaining > 0) {
        st.autoSleepRemaining = Math.max(0, st.autoSleepRemaining - dt);
        if (st.autoSleepRemaining === 0) {
          st.autoSleepKind = 'none';
          if (st.lastCompanionStatus !== '打盹陪伴中') {
            st.lastCompanionStatus = '打盹陪伴中';
            latestPropsRef.current.onCompanionStatusChange?.('打盹陪伴中');
          }
        }
      } else {
        st.autoSleepTimer -= dt;
        if (st.autoSleepTimer <= 0) {
          const r = Math.random();
          if (r < 0.36) {
            st.autoSleepKind = 'groom';
            st.autoSleepRemaining = 3.4;
            st.lastCompanionStatus = '舔爪洗脸中';
          } else if (r < 0.72) {
            st.autoSleepKind = 'yawn';
            st.autoSleepRemaining = 2.6;
            st.lastCompanionStatus = '打了个大哈欠';
          } else {
            st.autoSleepKind = 'peek';
            st.autoSleepRemaining = 2.8;
            st.lastCompanionStatus = '迷糊偷看你';
          }
          latestPropsRef.current.onCompanionStatusChange?.(st.lastCompanionStatus);
          st.autoSleepTimer = 11 + Math.random() * 9;
        }
      }
    } else {
      st.autoSleepRemaining = 0;
      st.autoSleepKind = 'none';
    }

    const envOf = (rem: number, total: number, fade = 0.45) =>
      rem > 0 ? Math.min(1, rem / fade, (total - rem) / fade) : 0;

    const groomBlend = st.autoSleepKind === 'groom' ? envOf(st.autoSleepRemaining, 3.4) * sf : 0;
    const autoYawnBlend = st.autoSleepKind === 'yawn' ? envOf(st.autoSleepRemaining, 2.6, 0.5) * sf : 0;
    const peekBlend = st.autoSleepKind === 'peek' ? envOf(st.autoSleepRemaining, 2.8, 0.5) * sf : 0;

    // 4. Autonomous Interactive Curious Head Tilt
    if (mode === 'interactive' && action === 'idle' && activeTool === 'pet') {
      if (st.autoIdleTiltRemaining > 0) {
        st.autoIdleTiltRemaining = Math.max(0, st.autoIdleTiltRemaining - dt);
      } else {
        st.autoIdleTimer -= dt;
        if (st.autoIdleTimer <= 0) {
          st.autoIdleTiltRemaining = 2.6;
          st.autoIdleTiltDir = Math.random() > 0.5 ? 1 : -1;
          st.autoIdleTimer = 8.5 + Math.random() * 7;
        }
      }
    } else {
      st.autoIdleTiltRemaining = 0;
    }
    const autoTiltBlend = envOf(st.autoIdleTiltRemaining, 2.6, 0.45) * af;

    // 5. Ear twitch
    st.earTwitchTimer -= dt;
    if (st.earTwitchTimer <= 0) {
      st.earTwitchPhase = 1;
      st.earTwitchTimer = 3.2 + Math.random() * 4.5;
    }
    if (st.earTwitchPhase > 0) st.earTwitchPhase = Math.max(0, st.earTwitchPhase - dt * 4.5);
    const earTwitch = Math.sin(st.earTwitchPhase * Math.PI * 2) * st.earTwitchPhase * 0.22;

    // 6. Active action states
    const isPettingHead = action === 'pet_head';
    const isPettingChin = action === 'pet_chin';
    const isPettingBack = action === 'pet_back';
    const isPettingAny = isPettingHead || isPettingChin || isPettingBack;
    const isEarFlick = action === 'ear_flick';
    const isTailSurprise = action === 'tail_surprise';
    const isBellyResist = action === 'belly_resist';
    const isTeaser = mode === 'interactive' && activeTool === 'teaser' && teaserActive;
    const isEating = action === 'eat_fish' || st.eatTimer > 0;
    const isHighFive = action === 'high_five';
    const isBowStretch = action === 'bow_stretch';
    const isRollCute = action === 'roll_cute';
    const isCurious = action === 'curious_tilt' || isEarFlick || autoTiltBlend > 0.25;

    if (st.eatTimer > 0) st.eatTimer = Math.max(0, st.eatTimer - dt);

    // Smooth action envelopes for trick poses (so they enter and exit like organic clay animation)
    const highFiveEnv = isHighFive ? Math.min(1, st.actionTimer / 0.35) : 0;
    const bowStretchEnv = isBowStretch
      ? Math.min(1, st.actionTimer / 0.55, Math.max(0, (2.75 - st.actionTimer) / 0.55))
      : 0;
    const rollCuteEnv = isRollCute
      ? Math.min(1, st.actionTimer / 0.45, Math.max(0, (2.75 - st.actionTimer) / 0.45))
      : 0;

    // 7. LIVE FACIAL EXPRESSION UNIFORMS (Blush, Pupil Dilation, Slit, Starry Eyes, Angry Brows!)
    const targetBlush = isPettingAny || isEating || isHighFive || isRollCute ? 1.0 : 0.0;
    const targetStarEyes = isTeaser || isEating || isHighFive ? 1.0 : 0.0;
    const targetPupilSlit = isBellyResist ? 1.0 : 0.0;
    const targetPupilScale = isTeaser || isEating || isHighFive
      ? 1.24
      : isBellyResist
      ? 0.72
      : isTailSurprise || isCurious
      ? 1.08
      : 0.88;
    const targetBrowMood = isBellyResist ? -1.0 : isCurious ? 0.5 : 0.0;

    st.blush = damp(st.blush, targetBlush, 5.5, dt);
    st.starEyes = damp(st.starEyes, targetStarEyes, 7.0, dt);
    st.pupilSlit = damp(st.pupilSlit, targetPupilSlit, 9.0, dt);
    st.pupilScale = damp(st.pupilScale, targetPupilScale, 8.0, dt);
    st.browMood = damp(st.browMood, targetBrowMood, 8.5, dt);

    clayMatBundle.uniforms.uBlush.value = st.blush;
    clayMatBundle.uniforms.uStarEyes.value = st.starEyes;
    clayMatBundle.uniforms.uPupilSlit.value = st.pupilSlit;
    clayMatBundle.uniforms.uPupilScale.value = st.pupilScale;
    clayMatBundle.uniforms.uBrowMood.value = st.browMood;

    // 8. Look-at tracking
    let desiredYaw = 0;
    let desiredPitch = 0;
    if (isTeaser) {
      const tp = teaserPosRef.current;
      desiredYaw = THREE.MathUtils.clamp(tp.x * 0.58, -0.78, 0.78);
      desiredPitch = THREE.MathUtils.clamp((1.05 - tp.y) * 0.48, -0.58, 0.45);
      const dist = Math.hypot(tp.x, tp.y - 0.95);
      if (dist < 1.15 && st.pawBatPhase <= 0.05) {
        st.pawBatSide = tp.x >= 0 ? 1 : -1;
        st.pawBatPhase = 1;
        latestPropsRef.current.onTeaserBat?.();
      }
    } else if (
      af > 0.3 &&
      !isEating &&
      !isBellyResist &&
      !isBowStretch &&
      !isRollCute &&
      !isTailSurprise
    ) {
      desiredYaw = THREE.MathUtils.clamp(pointerNdcRef.current.x * 0.42, -0.52, 0.52);
      desiredPitch = THREE.MathUtils.clamp(-pointerNdcRef.current.y * 0.24, -0.32, 0.28);
    }
    st.lookYaw = damp(st.lookYaw, desiredYaw, isTeaser ? 9.5 : 4.2, dt);
    st.lookPitch = damp(st.lookPitch, desiredPitch, isTeaser ? 9.5 : 4.2, dt);

    if (st.pawBatPhase > 0) st.pawBatPhase = Math.max(0, st.pawBatPhase - dt * 2.6);
    const pawBat = Math.sin(st.pawBatPhase * Math.PI);

    // Breathing rhythm
    const breathRate = THREE.MathUtils.lerp(2.2, 1.35, sf);
    const breath = Math.sin(t * breathRate);
    const purrVibe = isPettingAny ? Math.sin(t * 42) * 0.012 : 0;

    const poseBone = (
      name: string,
      pitch: number,
      yaw: number,
      roll: number,
      speed = 7.5,
      posOffset?: [number, number, number],
      scaleMul?: [number, number, number]
    ) => {
      const data = getBoneData(bones, name);
      if (!data) return;
      computeModelSpaceBoneQuat(data, pitch, yaw, roll, _qTarget);
      const alpha = 1 - Math.exp(-speed * dt);
      data.bone.quaternion.slerp(_qTarget, alpha);

      if (posOffset) {
        computeModelSpaceBonePos(data, posOffset[0], posOffset[1], posOffset[2], _vTarget);
        data.bone.position.lerp(_vTarget, alpha);
      } else {
        data.bone.position.lerp(data.bindLocalPos, alpha);
      }

      if (scaleMul) {
        _vTarget.set(
          data.bindLocalScale.x * scaleMul[0],
          data.bindLocalScale.y * scaleMul[1],
          data.bindLocalScale.z * scaleMul[2]
        );
        data.bone.scale.lerp(_vTarget, alpha);
      } else {
        data.bone.scale.lerp(data.bindLocalScale, alpha);
      }
    };

    // === TORSO & SPINE ===
    const resistWiggle = isBellyResist ? Math.sin(t * 18) * 0.12 : 0;
    const teaserCrouch = isTeaser ? 0.22 : 0;
    const teaserWiggle = isTeaser ? Math.sin(t * 11) * 0.07 : 0;
    const surpriseHop = isTailSurprise ? Math.sin(Math.min(1, st.actionTimer * 3.5) * Math.PI) * 0.28 : 0;

    // REALISTIC LOAF TORSO HEIGHT: midline belly minY=0.739, so -0.68 sits flush on Y=0 tabletop!
    const torsoDy =
      -0.68 * sf +
      -teaserCrouch * af +
      -0.44 * highFiveEnv +
      -0.66 * rollCuteEnv +
      0.04 * bowStretchEnv +
      surpriseHop +
      (isPettingBack ? 0.05 * af : 0) +
      stretchBell * 0.12 +
      breath * (0.016 * sf + 0.01 * af);

    const torsoPitch =
      0.04 * sf +
      -0.54 * highFiveEnv +
      0.46 * bowStretchEnv +
      (isTeaser ? 0.12 * af : 0) +
      (isBellyResist ? -0.14 * af : 0) +
      (isEating ? 0.14 * af : 0) -
      stretchBell * 0.18;

    const torsoRoll =
      resistWiggle +
      teaserWiggle +
      1.18 * rollCuteEnv +
      (isRollCute ? Math.sin(t * 4.2) * 0.14 * rollCuteEnv : 0) +
      (isPettingHead ? Math.sin(t * 3.2) * 0.04 : 0);

    poseBone('torso_02', torsoPitch, teaserWiggle * 0.5 - (isTailSurprise ? 0.25 : 0), torsoRoll, 7.5, [0, torsoDy, 0]);

    const spine1Pitch =
      -0.02 * sf +
      -0.28 * highFiveEnv +
      -0.28 * bowStretchEnv +
      0.14 * rollCuteEnv +
      breath * (0.03 * sf + 0.015 * af) +
      (isBellyResist ? -0.26 : 0) +
      (isPettingBack ? -0.16 : 0) +
      (isEating ? 0.18 : 0) +
      stretchBell * 0.22;

    const spineScale = 1 + breath * (0.026 * sf + 0.012 * af) + purrVibe;
    poseBone(
      'spine.01_012',
      spine1Pitch,
      st.lookYaw * 0.14 * af - (isTailSurprise ? 0.32 : 0),
      resistWiggle * 0.5 + 0.18 * rollCuteEnv,
      8,
      undefined,
      [spineScale, 1, spineScale]
    );

    const spine2Pitch =
      0.04 * sf +
      -0.18 * highFiveEnv +
      -0.12 * bowStretchEnv +
      breath * 0.018 +
      (isPettingBack ? -0.12 : 0) +
      (isEating ? 0.22 : 0) -
      stretchBell * 0.16;
    poseBone('spine.02_013', spine2Pitch, st.lookYaw * 0.18 * af - (isTailSurprise ? 0.36 : 0), 0, 8);

    // === NECK & HEAD ===
    const groomHeadBob = groomBlend * (Math.sin(t * 6.5) * 0.14 + 0.32);
    const petNuzzleRoll = isPettingHead
      ? Math.sin(t * 3.6) * 0.22
      : isPettingChin
      ? Math.sin(t * 4.2) * 0.12
      : 0;
    const eatBob = isEating ? Math.sin(t * 11.5) * 0.1 : 0;
    const curiousHeadRoll =
      (isEarFlick ? 0.54 : 0) +
      (action === 'curious_tilt' ? 0.52 : 0) +
      autoTiltBlend * 0.42 * st.autoIdleTiltDir;

    const neckPitch =
      (0.24 - peekBlend * 0.34 - autoYawnBlend * 0.28) * sf +
      groomHeadBob * 0.35 +
      st.lookPitch * 0.45 * af +
      0.38 * highFiveEnv +
      -0.28 * bowStretchEnv +
      (isPettingChin ? -0.34 : 0) +
      (isPettingHead ? 0.14 : 0) +
      (isEating ? 0.56 + eatBob * 0.5 : 0) -
      stretchBell * 0.22;

    const neckYaw =
      0.12 * sf -
      groomBlend * 0.34 +
      st.lookYaw * 0.42 * af -
      (isTailSurprise ? 0.55 : 0) -
      0.35 * rollCuteEnv;
    poseBone('neck_017', neckPitch, neckYaw, -0.05 * sf, 9);

    const headPitch =
      (0.22 - peekBlend * 0.38 - autoYawnBlend * 0.22) * sf +
      groomHeadBob +
      st.lookPitch * 0.65 * af +
      0.36 * highFiveEnv +
      -0.22 * bowStretchEnv +
      (isPettingChin ? -0.32 : 0) +
      (isPettingHead ? 0.16 + Math.sin(t * 3.6) * 0.07 : 0) +
      (isBellyResist ? 0.18 : 0) +
      (isEating ? 0.46 + eatBob : 0) -
      stretchBell * 0.14;

    const headYaw =
      0.14 * sf -
      groomBlend * 0.38 +
      st.lookYaw * 0.65 * af -
      (isTailSurprise ? 0.68 : 0) -
      0.42 * rollCuteEnv +
      (isBellyResist ? Math.sin(t * 15) * 0.22 : 0);

    const headRoll =
      -0.14 * sf +
      groomBlend * 0.2 +
      petNuzzleRoll +
      curiousHeadRoll -
      0.62 * rollCuteEnv +
      st.lookYaw * 0.12 * af +
      (isEating ? Math.sin(t * 5.5) * 0.08 : 0);

    poseBone('head_018', headPitch, headYaw, headRoll, 10);

    // === EARS (Airplane ears, rapid ear flick, asymmetric curious cock, yawn pin-back!) ===
    const airplane = isBellyResist ? 0.66 : 0;
    const happyEarSoft = isPettingAny || isRollCute ? 0.24 : 0;
    const sleepEarRelax = (0.16 + autoYawnBlend * 0.24) * sf;
    const perkForward = isTeaser || isHighFive || isTailSurprise ? -0.24 : 0;
    const eatEarWiggle = isEating ? Math.sin(t * 11.5) * 0.12 : 0;
    const flickWave = isEarFlick ? Math.sin(t * 28) * Math.max(0, 1 - st.actionTimer * 0.8) * 0.48 : 0;
    const curiousEarAsym = isCurious ? 0.22 : 0;

    poseBone(
      'ear.L_019',
      perkForward + sleepEarRelax * 0.5 + bowStretchEnv * 0.22,
      0,
      -(airplane + happyEarSoft + sleepEarRelax) + earTwitch + eatEarWiggle + flickWave + curiousEarAsym,
      14
    );
    poseBone(
      'ear.R_020',
      perkForward + sleepEarRelax * 0.5 + bowStretchEnv * 0.22,
      0,
      airplane + happyEarSoft + sleepEarRelax - earTwitch * 0.4 - eatEarWiggle - flickWave * 0.7 + curiousEarAsym * 0.5,
      14
    );

    // === EYES (keep >= 0.15 scaleY when shut so dark sleeping lash arc stays crisp and visible!) ===
    const eyeSquintSleep = sf * (1 - groomBlend * 0.35 - peekBlend * 0.62) * 0.85;
    const eyeSquintHappy = isPettingAny || isRollCute ? 0.83 : isEating ? 0.55 : 0;
    const eyeSquintYawn = Math.max(autoYawnBlend, bowStretchEnv * 0.85) * 0.84;
    const eyeClose = Math.min(
      0.86,
      Math.max(eyeSquintSleep, eyeSquintHappy, eyeSquintYawn, blinkCycle * 0.86)
    );
    const eyeScaleY = Math.max(0.14, 1 - eyeClose);
    const eyeWide = isTeaser || isTailSurprise || isHighFive ? 1.12 : 1;

    clayMatBundle.uniforms.uEyeOpen.value = THREE.MathUtils.clamp((eyeScaleY - 0.24) / 0.45, 0, 1);

    poseBone('eye.L_022', 0, 0, 0, 18, undefined, [eyeWide, eyeScaleY, 1]);
    poseBone('eye.R_023', 0, 0, 0, 18, undefined, [eyeWide, eyeScaleY, 1]);

    // === MOUTH (cleanly closed at rest; opens for yawn, bow stretch, eating, belly protest!) ===
    const mouthActive =
      (isEating ? (Math.sin(t * 14) * 0.5 + 0.5) * 0.46 : 0) +
      (groomBlend > 0.2 ? (Math.sin(t * 9) * 0.5 + 0.5) * 0.22 * groomBlend : 0) +
      autoYawnBlend * 0.62 +
      bowStretchEnv * 0.52 +
      (stretchBell > 0.35 ? (stretchBell - 0.35) * 0.72 : 0) +
      (isHighFive && st.actionTimer < 0.6 ? 0.28 : 0) +
      (isTailSurprise && st.actionTimer < 0.5 ? 0.32 : 0) +
      (isBellyResist && st.actionTimer < 0.55 ? 0.42 : 0);
    const mouthOpen = mouthActive > 0.01 ? mouthActive : -0.09;
    poseBone('mouth_021', mouthOpen, 0, 0, 16);

    // === FRONT LEGS — 100% REALISTIC FELINE LOAF ANATOMY ===
    // Shoulder Y=0.50 -> elbow rests flush at Y=0.145 -> forearm flat forward -> paw flat on Y=0.094 under chin!
    const batL = isTeaser && st.pawBatSide > 0 ? pawBat : 0;
    const batR = isTeaser && st.pawBatSide < 0 ? pawBat : 0;
    const resistSwatR = isBellyResist ? (Math.sin(t * 20) * 0.5 + 0.5) * 0.85 : 0;

    // High-five waving paws (招财猫举爪!)
    const waveL = highFiveEnv * (-1.38 + Math.sin(t * 9.5) * 0.32);
    const waveR = highFiveEnv * (-1.38 + Math.sin(t * 9.5 + Math.PI) * 0.32);

    // Playful air-biscuit paws when rolling on side!
    const rollKneadL = rollCuteEnv * (-0.85 + Math.sin(t * 7.2) * 0.24);
    const rollKneadR = rollCuteEnv * (-0.85 + Math.sin(t * 7.2 + Math.PI) * 0.24);

    // Front Left
    const fUpperLPitch =
      0.94 * sf +
      waveL +
      rollKneadL +
      -1.08 * bowStretchEnv -
      batL * 1.15 -
      stretchBell * 0.42 +
      (isTeaser ? -0.18 : 0);
    const fLowerLPitch =
      -2.14 * sf +
      0.65 * highFiveEnv +
      0.95 * rollCuteEnv +
      -0.38 * bowStretchEnv -
      batL * 0.35 +
      (isTeaser ? 0.28 : 0);
    const fFootLPitch =
      1.16 * sf +
      0.42 * highFiveEnv +
      0.55 * rollCuteEnv +
      1.35 * bowStretchEnv +
      batL * 0.45;

    poseBone('leg.upper.F.L_014', fUpperLPitch, batL * 0.2, 0.12 * sf - 0.18 * highFiveEnv, 9);
    poseBone('leg.lower.FL_015', fLowerLPitch, -0.28 * sf, 0, 10);
    poseBone('foot.F.L_016', fFootLPitch, -0.18 * sf, 0, 10);

    // Front Right (also raises smoothly during sleep paw-licking groom!)
    const fUpperRPitch =
      0.94 * sf * (1 - groomBlend * 0.85) -
      groomBlend * 0.72 +
      waveR +
      rollKneadR +
      -1.08 * bowStretchEnv -
      batR * 1.15 -
      resistSwatR * 0.95 -
      stretchBell * 0.42 +
      (isTeaser ? -0.18 : 0);
    const fLowerRPitch =
      -2.14 * sf * (1 - groomBlend * 0.75) -
      groomBlend * 0.55 +
      0.65 * highFiveEnv +
      0.95 * rollCuteEnv +
      -0.38 * bowStretchEnv -
      batR * 0.35 -
      resistSwatR * 0.3 +
      (isTeaser ? 0.28 : 0);
    const fFootRPitch =
      1.16 * sf * (1 - groomBlend * 0.5) +
      0.42 * highFiveEnv +
      0.55 * rollCuteEnv +
      1.35 * bowStretchEnv +
      batR * 0.45;

    poseBone(
      'leg.upper.F.R_024',
      fUpperRPitch,
      -batR * 0.2 - groomBlend * 0.24,
      -0.12 * sf + 0.18 * highFiveEnv,
      9
    );
    poseBone('leg.lower.F.R_00', fLowerRPitch, 0.28 * sf * (1 - groomBlend), 0, 10);
    poseBone('foot.F.R_025', fFootRPitch, 0.18 * sf * (1 - groomBlend), 0, 10);

    // === HIND LEGS — TRUE REALISTIC CAT LOAF FOLD (ZERO FROG SQUAT / ZERO UNDERGROUND FEET!) ===
    // Bone anatomy: thigh.B (femur: hip->knee), leg.upper.B (tibia: knee->hock),
    // leg.lower.B (metatarsus: hock->paw), foot.B (paw).
    // When loafing: femur swings forward (-0.88), tibia folds tightly BACKWARD (+1.08) so hock rests
    // right on the tabletop under the haunch (Y=0.18), metatarsus lies FLAT FORWARD (-1.60) along floor
    // tucked beside the belly, and paw (+1.36) sits flat on floor (Y=0.105, cum=0)!
    const kickL = isBellyResist ? Math.sin(t * 22) * 0.58 : 0;
    const kickR = isBellyResist ? Math.sin(t * 22 + Math.PI) * 0.58 : 0;
    const sitFold = Math.max(sf, highFiveEnv * 0.72, rollCuteEnv * 0.58);

    poseBone('thigh.B.L_03', -0.88 * sitFold + kickL * 0.45, 0, 0.24 * sf, 9);
    poseBone(
      'leg.upper.B.L_04',
      1.08 * sitFold + kickL * 0.55 - 0.18 * bowStretchEnv + (isTeaser ? -0.2 : 0),
      0,
      0,
      10
    );
    poseBone(
      'leg.lower.B.L_05',
      -1.60 * sitFold - kickL * 0.55 + (isTeaser ? 0.34 : 0),
      0,
      0,
      10
    );
    poseBone('foot.B.L_06', 1.36 * sitFold, 0, 0, 10);

    poseBone('thigh.B.R_026', -0.88 * sitFold + kickR * 0.45, 0, -0.24 * sf, 9);
    poseBone(
      'leg.upper.B.R_027',
      1.08 * sitFold + kickR * 0.55 - 0.18 * bowStretchEnv + (isTeaser ? -0.2 : 0),
      0,
      0,
      10
    );
    poseBone(
      'leg.lower.B.R_028',
      -1.60 * sitFold - kickR * 0.55 + (isTeaser ? 0.34 : 0),
      0,
      0,
      10
    );
    poseBone('foot.B.R_029', 1.36 * sitFold, 0, 0, 10);

    // === 5-SEGMENT EXPRESSIVE TAIL (Slopes down & rests cleanly on tabletop around left flank!) ===
    const tailFreq = isBellyResist || isTailSurprise
      ? 10.5
      : isTeaser || isHighFive
      ? 6.0
      : isPettingAny || isRollCute
      ? 3.4
      : sf > 0.5
      ? 0.85
      : 2.1;
    const tailAmp = isBellyResist || isTailSurprise
      ? 0.42
      : isTeaser || isHighFive
      ? 0.28
      : isPettingAny || isRollCute
      ? 0.18
      : sf > 0.5
      ? 0.04
      : 0.18;

    const tailNames = ['tail_07', 'tail.01_08', 'tail.02_09', 'tail.03_010', 'tail.end_011'];
    const segPitchSleep = [-1.04, -0.16, 0.94, 0.26, 0.04];
    const segYawSleep = [-0.28, -0.44, -0.58, -0.58, -0.42];
    const segPitchAwake = [0.46, 0.34, 0.16, -0.18, -0.24];

    tailNames.forEach((name, idx) => {
      const wave = Math.sin(t * tailFreq - idx * 0.72) * tailAmp * (0.55 + idx * 0.22);
      const happyLift = (isPettingAny || isHighFive || isBowStretch) && idx <= 2 ? 0.18 : 0;
      const pitch = segPitchSleep[idx] * sf + (segPitchAwake[idx] + happyLift) * af;
      const yaw = segYawSleep[idx] * sf + wave;
      poseBone(name, pitch, yaw, 0, 7.5);
    });

    // === LIVE HIT COLLIDERS SYNC ===
    if (rootGroupRef.current) {
      if (headBoneRef.current && headHitRef.current && chinHitRef.current) {
        headBoneRef.current.getWorldPosition(_vWorld);
        rootGroupRef.current.worldToLocal(_vWorld);
        headHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.16, _vWorld.z + 0.10);
        chinHitRef.current.position.set(_vWorld.x, _vWorld.y - 0.18, _vWorld.z + 0.24);
      }
      if (earLBoneRef.current && earLHitRef.current) {
        earLBoneRef.current.getWorldPosition(_vWorld);
        rootGroupRef.current.worldToLocal(_vWorld);
        earLHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.08, _vWorld.z);
      }
      if (earRBoneRef.current && earRHitRef.current) {
        earRBoneRef.current.getWorldPosition(_vWorld);
        rootGroupRef.current.worldToLocal(_vWorld);
        earRHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.08, _vWorld.z);
      }
      if (spine1BoneRef.current && bellyHitRef.current && backHitRef.current) {
        spine1BoneRef.current.getWorldPosition(_vWorld);
        rootGroupRef.current.worldToLocal(_vWorld);
        bellyHitRef.current.position.set(_vWorld.x, Math.max(0.18, _vWorld.y - 0.24), _vWorld.z + 0.12);
        backHitRef.current.position.set(_vWorld.x, _vWorld.y + 0.22, _vWorld.z - 0.14);
      }
      if (tailMidBoneRef.current && tailHitRef.current) {
        tailMidBoneRef.current.getWorldPosition(_vWorld);
        rootGroupRef.current.worldToLocal(_vWorld);
        tailHitRef.current.position.copy(_vWorld);
      }
    }
  });

  return (
    <group ref={rootGroupRef} name="ClayCatRoot">
      <group scale={normTransform.scale} position={normTransform.offset}>
        <primitive object={clonedScene} />
      </group>

      {/* 6 Live Bone-Synced Raycast Hit Colliders */}
      <mesh ref={earLHitRef} position={[0.24, 1.48, 0.42]}>
        <sphereGeometry args={[0.17, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={earRHitRef} position={[-0.24, 1.48, 0.42]}>
        <sphereGeometry args={[0.17, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={headHitRef} position={[0, 1.22, 0.52]}>
        <sphereGeometry args={[0.42, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={chinHitRef} position={[0, 0.88, 0.66]}>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={bellyHitRef} position={[0, 0.44, 0.12]}>
        <sphereGeometry args={[0.36, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={backHitRef} position={[0, 0.92, -0.14]}>
        <boxGeometry args={[0.62, 0.36, 0.92]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={tailHitRef} position={[0, 0.72, -1.1]}>
        <sphereGeometry args={[0.28, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
};

useGLTF.preload(CLAY_CAT_MODEL_PATH);
