export type AppMode = 'companion' | 'interactive';

export type InteractiveTool = 'pet' | 'teaser' | 'treat';

export type CatModelId = 'clay_toon' | 'kitten' | 'persian' | 'siamese';

export type CatSkinId = 'orange' | 'cow' | 'calico' | 'blue' | 'siamese';

export type CatZone = 'head' | 'chin' | 'belly' | 'back' | 'ears' | 'tail';

export type CatAction =
  | 'sleep'
  | 'groom'
  | 'yawn'
  | 'sleep_peek'
  | 'waking_up'
  | 'lying_down'
  | 'idle'
  | 'curious_tilt'
  | 'pet_head'
  | 'pet_chin'
  | 'pet_back'
  | 'ear_flick'
  | 'tail_surprise'
  | 'belly_resist'
  | 'teaser_chase'
  | 'eat_fish'
  | 'high_five'
  | 'bow_stretch'
  | 'roll_cute';

export type AmbientSoundId = 'purr' | 'rain' | 'fireplace';

export interface CatModelPreset {
  id: CatModelId;
  name: string;
  subtitle: string;
  modelPath: string;
  renderer: 'clay' | 'anima';
  targetHeight: number;
  swatchColors: [string, string, string];
  supportsClaySkins: boolean;
}

export interface CatSkinPreset {
  id: CatSkinId;
  name: string;
  subtitle: string;
  swatchColors: [string, string, string];
  baseColor: string;
  bellyColor: string;
  patchColorA: string;
  patchColorB: string;
  irisColor: string;
  noseEarColor: string;
  muzzleColor: string;
  mouthColor: string;
  collarColor: string;
  patternType: number; // 0 = orange tabby, 1 = cow, 2 = calico, 3 = blue, 4 = siamese
}

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  ambient: Record<AmbientSoundId, boolean>;
  ambientVolumes: Record<AmbientSoundId, number>;
  sfxEnabled: boolean;
}

export interface PomodoroState {
  running: boolean;
  durationMinutes: number;
  remainingSeconds: number;
  completedCount: number;
}

export interface InteractionFeedback {
  id: number;
  text: string;
  kind: 'love' | 'play' | 'resist' | 'treat' | 'calm';
}
