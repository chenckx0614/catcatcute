import * as THREE from 'three';

export interface AnimaModelDescriptor {
  key: string;
  span: number;
  foot: number;
  anchors: {
    skin: number;
    hips: [number, number, number];
    chest: [number, number, number];
    neck: [number, number, number];
    head: [number, number, number];
    ears: [[number, number, number], [number, number, number]];
    eyes: [[number, number, number], [number, number, number]];
    jaw: [number, number, number];
    nose?: [number, number, number];
    tongue?: [number, number, number];
    tail: [number, number, number];
    tailLength: number;
    brush?: number;
    legs: [number, number, number][][];
    scale: number;
    tempo?: number;
    hockRadius?: number;
    haunchClearance?: number;
    chinDepth?: number;
  };
}

export interface CarnivoreFrameInput {
  seconds: number;
  gait?: 'idle' | 'sleep' | 'sit' | 'groom' | 'stalk' | 'walk' | 'pounce' | 'rise';
  heading?: number;
  strideWeight?: number;
  actionTime?: number;
  actionRemaining?: number;
  lookYaw?: number | null;
  lookDown?: number;
  bite?: number;
  blink?: number;
  headRoll?: number;
  headPitch?: number;
  earPull?: number;
  earFlick?: number;
}

export interface CarnivorePoseOutput {
  position: THREE.Vector3;
  up: THREE.Vector3;
  forward: THREE.Vector3;
  across: THREE.Vector3;
  skin: THREE.Matrix4[];
  blink?: number;
  state: string;
  action: string;
  paws: Array<{
    position: THREE.Vector3;
    toe: THREE.Vector3;
    up: THREE.Vector3;
    planted: boolean;
  }>;
}

export function makeCarnivore(options: {
  model: AnimaModelDescriptor;
  path?: (seconds: number, out: THREE.Vector2) => THREE.Vector2;
  activity?: string;
  phase?: number;
}): (frame: CarnivoreFrameInput) => CarnivorePoseOutput;
