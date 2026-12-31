import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { AppMode, CatAction, CatModelId, CatSkinId, CatZone, InteractiveTool } from '../types';
import { RiggedCat } from './RiggedCat';
import { AnimaCat } from './AnimaCat';
import { getModelPreset } from './catSkins';
import { DriedFishProp, EmoteBurstLayer, EmoteParticle, TeaserWand } from './InteractiveProps';
import { CatLoaderOverlay } from '../components/CatLoaderOverlay';

interface CatSceneProps {
  mode: AppMode;
  activeTool: InteractiveTool;
  modelId: CatModelId;
  skinId: CatSkinId;
  action: CatAction;
  feedTrigger: number;
  isDark: boolean;
  reducedMotion: boolean;
  onZoneInteract: (zone: CatZone) => void;
  onPetStateChange: (petting: boolean) => void;
  onTeaserBat: () => void;
  onActionSettled: (next: CatAction) => void;
  onCompanionStatusChange: (status: string) => void;
}

/**
 * Smoothly interpolates camera framing between Companion Mode (cat ~42% viewport height)
 * and Interactive Mode (cat ~58% viewport height), with responsive portrait width clamping
 * so the cat and tail are never clipped on narrow mobile screens.
 */
const ResponsiveCameraRig: React.FC<{
  mode: AppMode;
  activeTool: InteractiveTool;
  reducedMotion: boolean;
  orbitLocked: boolean;
}> = ({ mode, activeTool, reducedMotion, orbitLocked }) => {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const initializedRef = useRef(false);
  const userDraggingRef = useRef(false);
  const currentTarget = useRef(new THREE.Vector3(0, 0.38, 0.02));
  const desiredPos = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const lastModeRef = useRef<AppMode>(mode);
  const lastAspectRef = useRef<number>(0);
  const snapTimerRef = useRef<number>(0);

  // When mode changes, trigger smooth camera glide even if user orbited slightly
  useEffect(() => {
    if (lastModeRef.current !== mode) {
      lastModeRef.current = mode;
      snapTimerRef.current = 1.6;
    }
  }, [mode]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const aspect = size.width / Math.max(size.height, 1);

    // Trigger smooth re-framing whenever viewport aspect changes significantly (e.g. mobile rotation)
    if (Math.abs(aspect - lastAspectRef.current) > 0.08) {
      lastAspectRef.current = aspect;
      snapTimerRef.current = Math.max(snapTimerRef.current, 1.0);
    }

    // Base distances tuned for fov=34deg:
    // Companion loaf height ~1.18 -> D=5.05 gives ~41-44% viewport height with serene breathing room
    // Interactive upright height ~1.62 -> D=5.28 keeps ~55-58% viewport height with tall ears & high-five clear of top capsule
    const baseDist = mode === 'companion' ? 5.05 : 5.28;

    // Mobile portrait width safety: ensure both nose/cheeks AND tail stay well inside horizontal margins
    const isPortrait = aspect < 0.85;
    const portraitBoost = isPortrait ? Math.max(1, (0.96 / Math.max(aspect, 0.40)) * 0.96) : 1;
    const dist = baseDist * portraitBoost;

    // Charming 3/4 cozy angle on desktop; slightly gentler azimuth on narrow portrait to avoid horizontal clipping
    const azimuth = isPortrait
      ? mode === 'companion'
        ? 0.24
        : 0.14
      : mode === 'companion'
      ? 0.42
      : 0.24;
    const elevation = mode === 'companion' ? 0.26 : 0.21;

    // Frame cat cleanly inside central safe zone (well clear of top 10% and bottom 12% controls)
    const targetY = mode === 'companion' ? 0.36 : 0.72;
    desiredTarget.current.set(0, targetY, 0.02);

    desiredPos.current.set(
      Math.sin(azimuth) * Math.cos(elevation) * dist,
      targetY + Math.sin(elevation) * dist,
      Math.cos(azimuth) * Math.cos(elevation) * dist
    );

    if (!initializedRef.current) {
      camera.position.copy(desiredPos.current);
      currentTarget.current.copy(desiredTarget.current);
      camera.lookAt(currentTarget.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(currentTarget.current);
        controlsRef.current.update();
      }
      initializedRef.current = true;
      return;
    }

    if (snapTimerRef.current > 0) {
      snapTimerRef.current = Math.max(0, snapTimerRef.current - dt);
    }

    const speed = reducedMotion ? 10 : 3.8;
    const alpha = 1 - Math.exp(-speed * dt);

    // Smoothly guide camera on mode change or when idle; let OrbitControls rotate freely when dragging
    if (!userDraggingRef.current && (snapTimerRef.current > 0 || activeTool === 'teaser')) {
      camera.position.lerp(desiredPos.current, alpha);
      currentTarget.current.lerp(desiredTarget.current, alpha);
      if (controlsRef.current) {
        controlsRef.current.target.copy(currentTarget.current);
        controlsRef.current.update();
      }
    } else if (!userDraggingRef.current && controlsRef.current) {
      // Gently keep vertical target aligned with cat posture
      controlsRef.current.target.y = THREE.MathUtils.lerp(
        controlsRef.current.target.y,
        desiredTarget.current.y,
        alpha * 0.6
      );
      controlsRef.current.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom={true}
      enableRotate={activeTool !== 'teaser' && !orbitLocked}
      minDistance={3.2}
      maxDistance={8.5}
      minPolarAngle={Math.PI * 0.2}
      maxPolarAngle={Math.PI * 0.49}
      enableDamping
      dampingFactor={0.07}
      onStart={() => {
        userDraggingRef.current = true;
        snapTimerRef.current = 0;
      }}
      onEnd={() => {
        userDraggingRef.current = false;
      }}
    />
  );
};

export const CatScene: React.FC<CatSceneProps> = ({
  mode,
  activeTool,
  modelId,
  skinId,
  action,
  feedTrigger,
  isDark,
  reducedMotion,
  onZoneInteract,
  onPetStateChange,
  onTeaserBat,
  onActionSettled,
  onCompanionStatusChange,
}) => {
  const teaserPosRef = useRef(new THREE.Vector3(0.45, 1.35, 1.12));
  const [particles, setParticles] = useState<EmoteParticle[]>([]);
  const [orbitLocked, setOrbitLocked] = useState<boolean>(false);
  const [sceneReady, setSceneReady] = useState<boolean>(false);
  const nextParticleId = useRef(1);

  const isMobile =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);

  const handleEmoteBurst = useCallback(
    (kind: 'heart' | 'sparkle' | 'angry', worldPos: THREE.Vector3) => {
      const now = performance.now();
      const count = kind === 'heart' ? 3 : 2;
      const batch: EmoteParticle[] = Array.from({ length: count }, (_, idx) => ({
        id: nextParticleId.current++,
        kind,
        origin: worldPos.clone().add(new THREE.Vector3((idx - 1) * 0.14, 0, 0)),
        bornAt: now + idx * 90,
        driftX: (Math.random() - 0.5) * 0.45,
        driftZ: (Math.random() - 0.5) * 0.25,
      }));
      setParticles((prev) => [...prev.slice(-14), ...batch]);
    },
    []
  );

  const teaserActive = mode === 'interactive' && activeTool === 'teaser';
  const modelPreset = getModelPreset(modelId);

  return (
    <div
      className={`canvas-stage ${teaserActive ? 'cursor-teaser' : mode === 'interactive' ? 'cursor-pet' : ''}`}
      aria-label="3D 陪伴猫咪交互画布"
    >
      <Canvas
        shadows
        dpr={isMobile ? [1, 1.5] : [1, 2]}
        camera={{ fov: 34, near: 0.1, far: 40, position: [2.1, 1.9, 4.6] }}
        onCreated={() => setSceneReady(true)}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: isDark ? 0.96 : 1.04,
          powerPreference: 'high-performance',
        }}
      >
        {/* Soft matte clay studio lighting rig — tuned for Light vs Dark mode (no harsh glare in Dark Mode) */}
        <ambientLight intensity={isDark ? 0.52 : 0.68} color={isDark ? '#d9dff0' : '#fff8f0'} />
        <hemisphereLight
          intensity={isDark ? 0.48 : 0.62}
          color={isDark ? '#cdd8f0' : '#fffaf2'}
          groundColor={isDark ? '#25262e' : '#dcd2c4'}
        />

        {/* Warm key light casting ultra-soft clay shadows */}
        <directionalLight
          position={[3.6, 5.8, 4.2]}
          intensity={isDark ? 1.18 : 1.48}
          color={isDark ? '#f2e8dc' : '#fff6eb'}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0004}
          shadow-radius={5}
          shadow-camera-near={1}
          shadow-camera-far={16}
          shadow-camera-left={-3}
          shadow-camera-right={3}
          shadow-camera-top={3}
          shadow-camera-bottom={-3}
        />

        {/* Cool-soft rim & fill light to separate clay silhouette gracefully */}
        <directionalLight
          position={[-4.2, 3.2, -3.5]}
          intensity={isDark ? 0.62 : 0.52}
          color={isDark ? '#a8bce0' : '#e6eef8'}
        />

        {/* Procedural HDRI Softbox Studio Environment (zero external HDRI fetch failures!) */}
        <Environment resolution={256} frames={1} environmentIntensity={isDark ? 0.42 : 0.58}>
          <Lightformer
            form="ring"
            intensity={isDark ? 1.3 : 1.8}
            color="#fff6ec"
            position={[0, 6, 2]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={8}
          />
          <Lightformer
            form="rect"
            intensity={isDark ? 0.9 : 1.35}
            color="#e7effc"
            position={[-6, 3, 2]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={isDark ? 1.0 : 1.4}
            color="#ffeedb"
            position={[6, 4, 3]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
        </Environment>

        {/* Real soft cast-shadow floor + subtle ambient contact shadow for studio clay grounding */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]} receiveShadow>
          <planeGeometry args={[18, 18]} />
          <shadowMaterial
            transparent
            opacity={isDark ? 0.38 : 0.16}
            color={isDark ? '#06070b' : '#5e4e3e'}
          />
        </mesh>

        <ContactShadows
          position={[0, 0.004, 0]}
          opacity={isDark ? 0.56 : 0.38}
          scale={5.4}
          blur={2.4}
          far={2.2}
          resolution={isMobile ? 256 : 512}
          frames={1}
          color={isDark ? '#05060a' : '#5a4c3d'}
        />

        <Suspense fallback={null}>
          {modelPreset.renderer === 'clay' ? (
            <RiggedCat
              mode={mode}
              activeTool={activeTool}
              skinId={skinId}
              action={action}
              teaserPosRef={teaserPosRef}
              teaserActive={teaserActive}
              feedTrigger={feedTrigger}
              onZoneInteract={onZoneInteract}
              onPetStateChange={onPetStateChange}
              onOrbitLockChange={setOrbitLocked}
              onTeaserBat={onTeaserBat}
              onActionSettled={onActionSettled}
              onCompanionStatusChange={onCompanionStatusChange}
              onEmoteBurst={handleEmoteBurst}
            />
          ) : (
            <AnimaCat
              key={modelPreset.id}
              modelPath={modelPreset.modelPath}
              targetHeight={modelPreset.targetHeight}
              mode={mode}
              activeTool={activeTool}
              action={action}
              teaserPosRef={teaserPosRef}
              teaserActive={teaserActive}
              feedTrigger={feedTrigger}
              onZoneInteract={onZoneInteract}
              onPetStateChange={onPetStateChange}
              onOrbitLockChange={setOrbitLocked}
              onTeaserBat={onTeaserBat}
              onActionSettled={onActionSettled}
              onCompanionStatusChange={onCompanionStatusChange}
              onEmoteBurst={handleEmoteBurst}
            />
          )}
        </Suspense>

        <TeaserWand active={teaserActive} teaserPosRef={teaserPosRef} />
        <DriedFishProp feedTrigger={feedTrigger} />
        <EmoteBurstLayer particles={particles} sleepMode={mode === 'companion'} />

        <ResponsiveCameraRig
          mode={mode}
          activeTool={activeTool}
          reducedMotion={reducedMotion}
          orbitLocked={orbitLocked}
        />
      </Canvas>

      <CatLoaderOverlay modelName={modelPreset.name} sceneReady={sceneReady} />
    </div>
  );
};
