import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';

interface TeaserWandProps {
  active: boolean;
  teaserPosRef: React.MutableRefObject<THREE.Vector3>;
}

/**
 * Minimalist matte clay cat teaser wand (逗猫棒) that smoothly tracks pointer
 * position in 3D space with spring-damped string & feather pom-pom sway.
 */
export const TeaserWand: React.FC<TeaserWandProps> = ({ active, teaserPosRef }) => {
  const { camera, pointer } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const pomGroupRef = useRef<THREE.Group>(null);

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.15), []);
  const hitPoint = useMemo(() => new THREE.Vector3(0.45, 1.35, 1.15), []);
  const currentTip = useRef(new THREE.Vector3(0.45, 1.35, 1.15));
  const velRef = useRef(new THREE.Vector3());
  const swayRef = useRef({ x: 0, z: 0 });

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (!groupRef.current) return;

    if (!active) {
      groupRef.current.visible = false;
      return;
    }
    groupRef.current.visible = true;

    // Intersect pointer ray with vertical interactive plane right in front of the cat
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(plane, hitPoint)) {
      hitPoint.x = THREE.MathUtils.clamp(hitPoint.x, -1.65, 1.65);
      hitPoint.y = THREE.MathUtils.clamp(hitPoint.y, 0.42, 2.05);
      hitPoint.z = 1.12;
    }

    const prevX = currentTip.current.x;
    const prevY = currentTip.current.y;
    const alpha = 1 - Math.exp(-12 * dt);
    currentTip.current.lerp(hitPoint, alpha);
    teaserPosRef.current.copy(currentTip.current);

    velRef.current.set(
      (currentTip.current.x - prevX) / Math.max(dt, 0.004),
      (currentTip.current.y - prevY) / Math.max(dt, 0.004),
      0
    );

    // Position wand handle angled naturally from upper-right edge toward tip
    groupRef.current.position.copy(currentTip.current);

    if (pomGroupRef.current) {
      const targetSwayZ = THREE.MathUtils.clamp(-velRef.current.x * 0.16, -0.75, 0.75);
      const targetSwayX = THREE.MathUtils.clamp(velRef.current.y * 0.12, -0.5, 0.5);
      swayRef.current.z = THREE.MathUtils.lerp(swayRef.current.z, targetSwayZ, 1 - Math.exp(-9 * dt));
      swayRef.current.x = THREE.MathUtils.lerp(swayRef.current.x, targetSwayX, 1 - Math.exp(-9 * dt));
      pomGroupRef.current.rotation.z = swayRef.current.z + Math.sin(state.clock.elapsedTime * 5.2) * 0.08;
      pomGroupRef.current.rotation.x = swayRef.current.x;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Matte warm-wood wand rod extending diagonally up-right */}
      <mesh position={[0.42, 0.48, 0.1]} rotation={[0.14, 0, -0.72]} castShadow>
        <cylinderGeometry args={[0.016, 0.022, 1.35, 12]} />
        <meshStandardMaterial color="#D8B899" roughness={0.86} metalness={0.02} />
      </mesh>

      {/* Dangling string + clay pom-pom & feathers */}
      <group ref={pomGroupRef}>
        {/* Soft cotton string */}
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.005, 0.005, 0.3, 8]} />
          <meshStandardMaterial color="#EAE3D8" roughness={0.9} />
        </mesh>

        {/* Tiny matte brass bell */}
        <mesh position={[0, -0.31, 0]} castShadow>
          <sphereGeometry args={[0.042, 14, 14]} />
          <meshStandardMaterial color="#E6BE6C" roughness={0.45} metalness={0.35} />
        </mesh>

        {/* Soft pastel coral clay pom-pom */}
        <mesh position={[0, -0.4, 0]} castShadow>
          <sphereGeometry args={[0.095, 18, 18]} />
          <meshStandardMaterial color="#E88B7D" roughness={0.9} metalness={0.01} />
        </mesh>

        {/* Three playful matte clay feathers */}
        {[-0.45, 0, 0.45].map((ang, i) => (
          <mesh
            key={i}
            position={[Math.sin(ang) * 0.06, -0.53, Math.cos(ang) * 0.02]}
            rotation={[0.1, 0, -ang * 0.7]}
            scale={[0.35, 1, 0.18]}
            castShadow
          >
            <sphereGeometry args={[0.095, 12, 12]} />
            <meshStandardMaterial
              color={i === 1 ? '#F7D89E' : '#F2ABA0'}
              roughness={0.88}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
};

interface DriedFishPropProps {
  feedTrigger: number;
}

/**
 * Adorable matte clay dried fish (小鱼干) that arcs smoothly onto the floor
 * in front of the cat and shrinks in 3 playful bites while the cat munches.
 */
export const DriedFishProp: React.FC<DriedFishPropProps> = ({ feedTrigger }) => {
  const groupRef = useRef<THREE.Group>(null);
  const timerRef = useRef<number>(0);
  const lastTriggerRef = useRef<number>(feedTrigger);

  useEffect(() => {
    if (feedTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = feedTrigger;
      timerRef.current = 2.85;
    }
  }, [feedTrigger]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (!groupRef.current) return;

    if (timerRef.current <= 0) {
      groupRef.current.visible = false;
      return;
    }

    timerRef.current = Math.max(0, timerRef.current - dt);
    const elapsed = 2.85 - timerRef.current;
    groupRef.current.visible = true;

    // 0 -> 0.42s: graceful parabolic toss from above into front of cat
    if (elapsed < 0.42) {
      const p = elapsed / 0.42;
      const y = (1 - p) * 1.1 + Math.sin(p * Math.PI) * 0.32 + 0.07;
      const z = 1.38 - p * 0.54;
      groupRef.current.position.set(0.04, y, z);
      groupRef.current.rotation.set(0.15, 0.4 + p * 0.5, (1 - p) * 0.8);
      groupRef.current.scale.setScalar(0.8 + p * 0.25);
    } else {
      // Resting on floor & shrinking in playful bites!
      const chewElapsed = elapsed - 0.42;
      const biteScale = Math.max(0.001, 1.05 - Math.floor(chewElapsed / 0.72) * 0.31);
      const wiggle = Math.sin(chewElapsed * 20) * 0.05;
      groupRef.current.position.set(0.04 + wiggle * 0.2, 0.065 * biteScale, 0.84);
      groupRef.current.rotation.set(0, 0.9 + wiggle, 0);
      const cur = groupRef.current.scale.x;
      const next = THREE.MathUtils.lerp(cur, biteScale, 1 - Math.exp(-12 * dt));
      groupRef.current.scale.setScalar(next);
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {/* Clay fish body */}
      <mesh scale={[1.35, 0.55, 0.42]} castShadow>
        <sphereGeometry args={[0.14, 18, 14]} />
        <meshStandardMaterial color="#D9A86C" roughness={0.88} metalness={0.02} />
      </mesh>
      {/* Lighter belly stripe */}
      <mesh position={[0.01, -0.02, 0.01]} scale={[1.1, 0.35, 0.4]} castShadow>
        <sphereGeometry args={[0.12, 14, 12]} />
        <meshStandardMaterial color="#F1DFC0" roughness={0.9} />
      </mesh>
      {/* Tail fin */}
      <mesh position={[-0.2, 0, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.7, 0.8, 0.25]} castShadow>
        <coneGeometry args={[0.11, 0.16, 12]} />
        <meshStandardMaterial color="#C59155" roughness={0.88} />
      </mesh>
      {/* Tiny clay eye */}
      <mesh position={[0.12, 0.02, 0.048]}>
        <sphereGeometry args={[0.016, 10, 10]} />
        <meshStandardMaterial color="#2C2A2E" roughness={0.5} />
      </mesh>
    </group>
  );
};

export interface EmoteParticle {
  id: number;
  kind: 'heart' | 'sparkle' | 'angry';
  origin: THREE.Vector3;
  bornAt: number;
  driftX: number;
  driftZ: number;
}

interface EmoteBurstLayerProps {
  particles: EmoteParticle[];
  sleepMode: boolean;
}

/**
 * Soft matte clay floating particles (pastel hearts on petting, sparkles, sleepy Z-bubbles).
 */
export const EmoteBurstLayer: React.FC<EmoteBurstLayerProps> = ({ particles, sleepMode }) => {
  const zzzGroupRef = useRef<THREE.Group>(null);
  const particleRefs = useRef<Map<number, THREE.Mesh>>(new Map());

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const now = performance.now();

    // Update burst particles
    particles.forEach((p) => {
      const mesh = particleRefs.current.get(p.id);
      if (!mesh) return;
      const age = (now - p.bornAt) / 1000;
      const life = 1.35;
      if (age >= life) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const u = age / life;
      mesh.position.set(
        p.origin.x + p.driftX * u + Math.sin(age * 4 + p.id) * 0.05,
        p.origin.y + u * 0.62,
        p.origin.z + p.driftZ * u
      );
      const pop = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
      mesh.scale.setScalar(Math.max(0.001, pop * (p.kind === 'heart' ? 0.075 : 0.06)));
      mesh.rotation.y = age * 1.8;
    });

    // Gentle floating matte clay sleep bubbles in Companion Mode
    if (zzzGroupRef.current) {
      zzzGroupRef.current.visible = sleepMode;
      if (sleepMode) {
        zzzGroupRef.current.children.forEach((child, idx) => {
          const cycle = ((t * 0.28 + idx * 0.33) % 1);
          child.position.set(
            0.22 + Math.sin(cycle * Math.PI * 2 + idx) * 0.08 + cycle * 0.16,
            0.92 + cycle * 0.65,
            0.48
          );
          const s = Math.sin(cycle * Math.PI) * (0.026 + idx * 0.01);
          child.scale.setScalar(Math.max(0.001, s));
        });
      }
    }
  });

  return (
    <group>
      {/* Sleepy soft floating clay dream bubbles */}
      <group ref={zzzGroupRef}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[1, 14, 14]} />
            <meshStandardMaterial color="#E7DFD3" roughness={0.85} transparent opacity={0.72} />
          </mesh>
        ))}
      </group>

      {/* Interactive burst particles */}
      {particles.map((p) => (
        <mesh
          key={p.id}
          ref={(el) => {
            if (el) particleRefs.current.set(p.id, el);
            else particleRefs.current.delete(p.id);
          }}
        >
          {p.kind === 'heart' ? (
            <dodecahedronGeometry args={[1, 1]} />
          ) : p.kind === 'angry' ? (
            <octahedronGeometry args={[1, 0]} />
          ) : (
            <icosahedronGeometry args={[1, 0]} />
          )}
          <meshStandardMaterial
            color={
              p.kind === 'heart'
                ? '#F08A95'
                : p.kind === 'angry'
                ? '#E89B5B'
                : '#F3D27A'
            }
            roughness={0.75}
            metalness={0.05}
          />
        </mesh>
      ))}
    </group>
  );
};
