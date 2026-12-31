import * as THREE from 'three';
import type { CatModelId, CatModelPreset, CatSkinId, CatSkinPreset } from '../types';

const BASE_URL = import.meta.env.BASE_URL;

export const CAT_MODELS: CatModelPreset[] = [
  {
    id: 'clay_toon',
    name: '黏土手办猫',
    subtitle: '卡通圆脸 · 5 套花色',
    modelPath: `${BASE_URL}models/clay_cat_hd.glb`,
    renderer: 'clay',
    targetHeight: 1.62,
    swatchColors: ['#E69F58', '#F8DFC0', '#4E8573'],
    supportsClaySkins: true,
  },
  {
    id: 'kitten',
    name: '软萌橘幼猫',
    subtitle: '写实幼猫 · 绒毛虎斑',
    modelPath: `${BASE_URL}models/cat_kitten.glb`,
    renderer: 'anima',
    targetHeight: 1.44,
    swatchColors: ['#E69B4F', '#F7DAB0', '#BA6828'],
    supportsClaySkins: false,
  },
  {
    id: 'persian',
    name: '蓬松蓝波斯',
    subtitle: '写实波斯 · 圆润长毛',
    modelPath: `${BASE_URL}models/cat_persian.glb`,
    renderer: 'anima',
    targetHeight: 1.54,
    swatchColors: ['#9DA4AD', '#D4D9DF', '#6F7782'],
    supportsClaySkins: false,
  },
  {
    id: 'siamese',
    name: '优雅重点暹罗',
    subtitle: '写实暹罗 · 纤细优雅',
    modelPath: `${BASE_URL}models/cat_siamese.glb`,
    renderer: 'anima',
    targetHeight: 1.58,
    swatchColors: ['#EFE4D2', '#4F3A30', '#7BAAD4'],
    supportsClaySkins: false,
  },
];

export function getModelPreset(id: CatModelId): CatModelPreset {
  return CAT_MODELS.find((m) => m.id === id) ?? CAT_MODELS[0];
}

export const CAT_SKINS: CatSkinPreset[] = [
  {
    id: 'orange',
    name: '奶油橘猫',
    subtitle: '温暖虎斑 · 哑光陶土',
    swatchColors: ['#E69F58', '#F8DFC0', '#C47335'],
    baseColor: '#E8A561',
    bellyColor: '#FBEBD4',
    patchColorA: '#C97536',
    patchColorB: '#F8E6CC',
    irisColor: '#4E8573',
    noseEarColor: '#EE9E96',
    muzzleColor: '#FEF6EC',
    mouthColor: '#BC5C66',
    collarColor: '#7B9F8B',
    patternType: 0,
  },
  {
    id: 'cow',
    name: '奶牛团子',
    subtitle: '黑白拼色 · 柔雾瓷感',
    swatchColors: ['#2E3138', '#F4F1EC', '#EFA8AE'],
    baseColor: '#F5F2EC',
    bellyColor: '#FCFBF8',
    patchColorA: '#2D3038',
    patchColorB: '#3E424D',
    irisColor: '#69A866',
    noseEarColor: '#F0A7AE',
    muzzleColor: '#FBF9F5',
    mouthColor: '#C3636E',
    collarColor: '#D66D5A',
    patternType: 1,
  },
  {
    id: 'calico',
    name: '三花麻薯',
    subtitle: '橘黑奶白 · 黏土手办',
    swatchColors: ['#F6F1E8', '#E08B46', '#3A3636'],
    baseColor: '#F7F1E8',
    bellyColor: '#FDF9F3',
    patchColorA: '#E28B46',
    patchColorB: '#393435',
    irisColor: '#C89640',
    noseEarColor: '#F0A6A0',
    muzzleColor: '#FCF8F1',
    mouthColor: '#BC6069',
    collarColor: '#DC8E96',
    patternType: 2,
  },
  {
    id: 'blue',
    name: '雾蓝英短',
    subtitle: '灰蓝丝绒 · 哑光',
    swatchColors: ['#7E8B99', '#CED5DC', '#5D6875'],
    baseColor: '#84909E',
    bellyColor: '#DAE0E6',
    patchColorA: '#657280',
    patchColorB: '#E0E5EA',
    irisColor: '#D69D42',
    noseEarColor: '#CE9C9F',
    muzzleColor: '#E9ECF0',
    mouthColor: '#AC5E67',
    collarColor: '#DDC188',
    patternType: 3,
  },
  {
    id: 'siamese',
    name: '焦糖暹罗',
    subtitle: '奶咖重点 · 冰蓝眼',
    swatchColors: ['#F4E8D6', '#5B4034', '#79B4D9'],
    baseColor: '#F3E7D5',
    bellyColor: '#FAF3E8',
    patchColorA: '#4E372D',
    patchColorB: '#7E5E4E',
    irisColor: '#66AEE0',
    noseEarColor: '#694C42',
    muzzleColor: '#563D32',
    mouthColor: '#AE5B65',
    collarColor: '#6E95B5',
    patternType: 4,
  },
];

export function getSkinPreset(id: CatSkinId): CatSkinPreset {
  return CAT_SKINS.find((s) => s.id === id) ?? CAT_SKINS[0];
}

/**
 * Generates a 512x512 clay gradient palette matching clay_cat_hd.glb's UV strips.
 */
export function buildPaletteTexture(skin: CatSkinPreset): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skin.baseColor;
  ctx.fillRect(0, 0, size, size);

  // 1) Main fur gradient strip
  const furGrad = ctx.createLinearGradient(0, 0, 0, size);
  furGrad.addColorStop(0.0, skin.baseColor);
  furGrad.addColorStop(0.58, skin.baseColor);
  furGrad.addColorStop(1.0, skin.bellyColor);
  ctx.fillStyle = furGrad;
  ctx.fillRect(0, 0, size * 0.30, size);

  // 2) Iris strip
  ctx.fillStyle = skin.irisColor;
  ctx.fillRect(size * 0.30, size * 0.5, size * 0.26, size * 0.5);
  ctx.fillStyle = skin.noseEarColor;
  ctx.fillRect(size * 0.30, 0, size * 0.26, size * 0.5);

  // 3) Inner ears & nose strip
  const earGrad = ctx.createLinearGradient(0, 0, 0, size);
  earGrad.addColorStop(0, skin.noseEarColor);
  earGrad.addColorStop(0.62, skin.noseEarColor);
  earGrad.addColorStop(1, skin.bellyColor);
  ctx.fillStyle = earGrad;
  ctx.fillRect(size * 0.56, 0, size * 0.19, size);

  // 4) White muzzle / cheeks / whiskers
  ctx.fillStyle = skin.muzzleColor;
  ctx.fillRect(size * 0.75, 0, size * 0.14, size * 0.5);

  // 5) Inner mouth / tongue
  ctx.fillStyle = skin.mouthColor;
  ctx.fillRect(size * 0.75, size * 0.5, size * 0.14, size * 0.5);

  // 6) Deep glossy pupil / lashes
  ctx.fillStyle = '#19181D';
  ctx.fillRect(size * 0.89, 0, size * 0.11, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export interface ClayCoatUniforms {
  uPatternType: { value: number };
  uBaseColor: { value: THREE.Color };
  uBellyColor: { value: THREE.Color };
  uPatchA: { value: THREE.Color };
  uPatchB: { value: THREE.Color };
  uIrisColor: { value: THREE.Color };
  /** 0 = normal, 1 = deep rosy happy blush */
  uBlush: { value: number };
  /** 0 = eyes shut/squinted, 1 = fully open */
  uEyeOpen: { value: number };
  /** Pupil radius multiplier: 0.75 normal, 1.25 huge excited boba eyes, 0.55 alert */
  uPupilScale: { value: number };
  /** 0 = cute round pupil, 1 = vertical cat-slit angry/startled pupil */
  uPupilSlit: { value: number };
  /** 0 = soft round catchlights, 1 = twinkling 4-point starry eyes! */
  uStarEyes: { value: number };
  /** -1 = grumpy angled brow shadow (\ /), 0 = neutral, +1 = happy/curious soft brow */
  uBrowMood: { value: number };
}

/**
 * Boutique collectible clay figurine material with dynamic live facial expressions:
 * - Matte ceramic clay body (roughness 0.88) + satin pink nose/ears (0.46)
 * - Glossy crystal eyes (roughness 0.05) with dynamic pupil dilation, vertical cat-slits,
 *   twinkling 4-point star catchlights, and subtle grumpy brow-line shading!
 */
export function createClayCatMaterial(initialSkin: CatSkinPreset): {
  material: THREE.MeshPhysicalMaterial;
  uniforms: ClayCoatUniforms;
  applySkin: (skin: CatSkinPreset) => void;
  dispose: () => void;
} {
  let currentTex = buildPaletteTexture(initialSkin);

  const uniforms: ClayCoatUniforms = {
    uPatternType: { value: initialSkin.patternType },
    uBaseColor: { value: new THREE.Color(initialSkin.baseColor) },
    uBellyColor: { value: new THREE.Color(initialSkin.bellyColor) },
    uPatchA: { value: new THREE.Color(initialSkin.patchColorA) },
    uPatchB: { value: new THREE.Color(initialSkin.patchColorB) },
    uIrisColor: { value: new THREE.Color(initialSkin.irisColor) },
    uBlush: { value: 0 },
    uEyeOpen: { value: 1 },
    uPupilScale: { value: 0.88 },
    uPupilSlit: { value: 0 },
    uStarEyes: { value: 0 },
    uBrowMood: { value: 0 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    map: currentTex,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.34,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color('#fff4e8'),
    clearcoat: 0.03,
    clearcoatRoughness: 0.92,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPatternType = uniforms.uPatternType;
    shader.uniforms.uBaseColor = uniforms.uBaseColor;
    shader.uniforms.uBellyColor = uniforms.uBellyColor;
    shader.uniforms.uPatchA = uniforms.uPatchA;
    shader.uniforms.uPatchB = uniforms.uPatchB;
    shader.uniforms.uIrisColor = uniforms.uIrisColor;
    shader.uniforms.uBlush = uniforms.uBlush;
    shader.uniforms.uEyeOpen = uniforms.uEyeOpen;
    shader.uniforms.uPupilScale = uniforms.uPupilScale;
    shader.uniforms.uPupilSlit = uniforms.uPupilSlit;
    shader.uniforms.uStarEyes = uniforms.uStarEyes;
    shader.uniforms.uBrowMood = uniforms.uBrowMood;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBindPos;
        varying vec2 vCatUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBindPos = position;
        vCatUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBindPos;
        varying vec2 vCatUv;
        uniform float uPatternType;
        uniform vec3 uBaseColor;
        uniform vec3 uBellyColor;
        uniform vec3 uPatchA;
        uniform vec3 uPatchB;
        uniform vec3 uIrisColor;
        uniform float uBlush;
        uniform float uEyeOpen;
        uniform float uPupilScale;
        uniform float uPupilSlit;
        uniform float uStarEyes;
        uniform float uBrowMood;

        float clayBlob(vec3 p, vec3 center, vec3 radii) {
          vec3 q = (p - center) / radii;
          return 1.0 - smoothstep(0.68, 1.06, length(q));
        }

        // Crisp 4-point cute anime/figurine sparkle star shape
        float starSparkle(vec2 q, float size) {
          vec2 a = abs(q) / max(size, 0.001);
          float crossStar = exp(-3.4 * (pow(a.x, 0.65) + pow(a.y, 0.65)));
          float core = 1.0 - smoothstep(0.28, 0.52, length(a));
          return clamp(max(crossStar * 1.35, core), 0.0, 1.0);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 p = vBindPos;
        bool isEyeRegion = (vCatUv.x > 0.88) || (vCatUv.x > 0.30 && vCatUv.x < 0.56 && vCatUv.y > 0.48);

        if (vCatUv.x < 0.29) {
          vec3 col = uBaseColor;
          float softTone = 1.0 + (smoothstep(0.0, 3.6, p.y) - 0.5) * 0.045;

          if (uPatternType < 0.5) {
            // 0: Orange Tabby (奶油橘猫)
            float belly = smoothstep(1.42, 0.72, p.y) * smoothstep(-1.1, 1.3, p.z) * (1.0 - smoothstep(0.28, 0.70, abs(p.x)));
            float chestBib = clayBlob(p, vec3(0.0, 1.65, 1.25), vec3(0.55, 0.65, 0.55));
            float socks = smoothstep(0.46, 0.14, p.y);
            col = mix(col, uBellyColor, clamp(max(max(belly * 0.86, chestBib * 0.78), socks * 0.94), 0.0, 1.0));

            float backMask = smoothstep(1.55, 2.25, p.y) * smoothstep(1.35, -1.6, p.z);
            float stripeWave = smoothstep(0.32, 0.70, sin(p.z * 7.2 + abs(p.x) * 2.1));
            float tailMask = smoothstep(-1.35, -1.7, p.z);
            float tailStripe = smoothstep(0.22, 0.66, sin(p.z * 9.5));
            float forehead = clayBlob(p, vec3(0.0, 3.24, 1.84), vec3(0.52, 0.34, 0.44));
            float foreheadStripe = smoothstep(0.28, 0.74, cos(p.x * 16.0));
            float stripes = max(backMask * stripeWave * 0.58, max(tailMask * tailStripe * 0.62, forehead * foreheadStripe * 0.52));
            col = mix(col, uPatchA, stripes);
          } else if (uPatternType < 1.5) {
            // 1: Cow / Tuxedo Cat (奶牛团子)
            float capL = clayBlob(p, vec3(0.48, 3.22, 1.48), vec3(0.75, 0.62, 0.75));
            float capR = clayBlob(p, vec3(-0.46, 3.26, 1.38), vec3(0.68, 0.56, 0.72));
            float saddle = clayBlob(p, vec3(0.18, 1.98, -0.32), vec3(0.95, 0.72, 1.05));
            float hipPatch = clayBlob(p, vec3(-0.55, 1.45, -0.88), vec3(0.62, 0.58, 0.75));
            float tailDark = smoothstep(-1.45, -1.9, p.z);
            float cowPatch = clamp(max(max(capL, capR), max(saddle, max(hipPatch, tailDark))), 0.0, 1.0);
            col = mix(col, uPatchA, cowPatch);
          } else if (uPatternType < 2.5) {
            // 2: Calico (三花麻薯)
            float orangeHead = clayBlob(p, vec3(0.48, 3.16, 1.56), vec3(0.76, 0.65, 0.78));
            float orangeBack = clayBlob(p, vec3(-0.34, 1.95, 0.15), vec3(0.84, 0.66, 0.88));
            float orangeTail = clayBlob(p, vec3(0.0, 1.82, -2.1), vec3(0.65, 0.55, 0.72));
            float darkEar = clayBlob(p, vec3(-0.52, 3.28, 1.28), vec3(0.62, 0.58, 0.68));
            float darkRump = clayBlob(p, vec3(0.42, 1.82, -0.92), vec3(0.78, 0.68, 0.88));
            float darkTip = smoothstep(-2.45, -2.85, p.z);
            float orangeMask = clamp(max(orangeHead, max(orangeBack, orangeTail)), 0.0, 1.0);
            float darkMask = clamp(max(darkEar, max(darkRump, darkTip)), 0.0, 1.0);
            col = mix(col, uPatchA, orangeMask);
            col = mix(col, uPatchB, darkMask);
          } else if (uPatternType < 3.5) {
            // 3: Misty Blue British Shorthair (雾蓝英短)
            float chest = clayBlob(p, vec3(0.0, 1.62, 1.22), vec3(0.62, 0.68, 0.55));
            float socks = smoothstep(0.36, 0.12, p.y);
            float dorsal = smoothstep(1.9, 2.35, p.y) * smoothstep(1.0, -1.6, p.z);
            col = mix(col, uPatchA, dorsal * 0.42);
            col = mix(col, uBellyColor, clamp(max(chest * 0.75, socks * 0.85), 0.0, 1.0));
          } else {
            // 4: Caramel Siamese (焦糖暹罗) — warm cream body with toasted chocolate mask, ears, paws & tail!
            float faceMask = clayBlob(p, vec3(0.0, 2.66, 2.02), vec3(0.66, 0.52, 0.65));
            float earPoints = smoothstep(3.02, 3.45, p.y) * smoothstep(0.22, 0.46, abs(p.x));
            float pawPoints = smoothstep(0.68, 0.18, p.y);
            float tailPoints = smoothstep(-1.45, -2.25, p.z);
            float backToast = smoothstep(1.65, 2.32, p.y) * smoothstep(1.1, -1.4, p.z) * 0.34;
            col = mix(col, uPatchB, backToast);
            float darkPts = clamp(max(max(faceMask, earPoints), max(pawPoints * 0.92, tailPoints)), 0.0, 1.0);
            col = mix(col, uPatchA, darkPts);
          }

          // Expressive angled brow shadow when grumpy/protesting (uBrowMood < 0)
          if (uBrowMood < -0.05) {
            float gStr = clamp(-uBrowMood, 0.0, 1.0);
            vec2 bL = vec2(p.x - 0.34, p.y - 3.07);
            vec2 bR = vec2(p.x + 0.34, p.y - 3.07);
            // Slanted inward downward brows: \ /
            float lineL = abs(bL.y - bL.x * 0.48);
            float maskL = (1.0 - smoothstep(0.018, 0.044, lineL)) * (1.0 - smoothstep(0.11, 0.16, abs(bL.x)));
            float lineR = abs(bR.y + bR.x * 0.48);
            float maskR = (1.0 - smoothstep(0.018, 0.044, lineR)) * (1.0 - smoothstep(0.11, 0.16, abs(bR.x)));
            float browMask = max(maskL, maskR) * smoothstep(1.85, 2.02, p.z) * gStr;
            col = mix(col, col * 0.42, browMask * 0.85);
          }

          // Subtle warm clay cheek blush (blooms deeper rosy glow when petted, eating, or waving!)
          float baseCheekWarmth = 0.12 + uBlush * 0.46;
          float cheekL = clayBlob(p, vec3(0.56, 2.52, 1.86), vec3(0.30, 0.22, 0.30));
          float cheekR = clayBlob(p, vec3(-0.56, 2.52, 1.86), vec3(0.30, 0.22, 0.30));
          col = mix(col, vec3(0.92, 0.28, 0.32), max(cheekL, cheekR) * baseCheekWarmth);

          diffuseColor.rgb = clamp(col * softTone, 0.0, 1.0);
        } else if (isEyeRegion) {
          // Procedural dynamic crystal-resin cat eyes!
          vec3 eyeCenter = vec3(p.x >= 0.0 ? 0.35 : -0.35, 2.84, 1.98);
          vec3 rel = p - eyeCenter;

          // Rich colored iris base with subtle vertical shading
          vec3 irisCol = uIrisColor * mix(0.75, 1.28, smoothstep(0.12, -0.13, rel.y));

          // Dynamic pupil: supports normal round, huge excited boba eyes, and vertical grumpy slits!
          float pRad = 0.115 * uPupilScale;
          float slitStretch = mix(1.0, 3.3, uPupilSlit);
          vec2 pupilCoord = vec2(rel.x * slitStretch, rel.y * mix(1.0, 0.88, uPupilSlit));
          float pupilMask = 1.0 - smoothstep(pRad * 0.86, pRad * 1.06, length(pupilCoord));

          // Deep glossy obsidian pupil inside colored iris ring
          vec3 openEyeCol = mix(irisCol, vec3(0.015, 0.014, 0.020), pupilMask);
          // When eyes close/squint (uEyeOpen -> 0), render as warm espresso-dark closed lash arc (no recessed hollow!)
          vec3 closedLashCol = vec3(0.045, 0.032, 0.026);
          vec3 eyeCol = mix(closedLashCol, openEyeCol, smoothstep(0.05, 0.35, uEyeOpen));

          // Upper angry eyelid shadow trim when grumpy
          if (uBrowMood < -0.05) {
            float signX = p.x >= 0.0 ? 1.0 : -1.0;
            float lidLine = rel.y - rel.x * signX * 0.42;
            float lidShade = smoothstep(0.04, 0.11, lidLine) * clamp(-uBrowMood, 0.0, 1.0);
            eyeCol = mix(eyeCol, vec3(0.03, 0.025, 0.025), lidShade * 0.72);
          }

          // Twin catchlights (or twinkling 4-point star sparkles when excited/teaser/treat!)
          float frontFace = smoothstep(1.94, 1.99, p.z) * uEyeOpen;
          float dotMain = 1.0 - smoothstep(0.030, 0.048, length(rel.xy - vec2(0.046, 0.058)));
          float dotTiny = 1.0 - smoothstep(0.014, 0.025, length(rel.xy - vec2(-0.048, -0.044)));
          float starMain = starSparkle(rel.xy - vec2(0.042, 0.050), 0.088);
          float starSub = starSparkle(rel.xy - vec2(-0.046, -0.044), 0.048);

          float normalCatch = clamp(dotMain + dotTiny * 0.85, 0.0, 1.0);
          float starryCatch = clamp(starMain + starSub * 0.9, 0.0, 1.0);
          float catchlight = mix(normalCatch, starryCatch, uStarEyes) * frontFace;

          diffuseColor.rgb = mix(eyeCol, vec3(1.0, 0.99, 0.96), catchlight);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if ((vCatUv.x > 0.88) || (vCatUv.x > 0.30 && vCatUv.x < 0.56 && vCatUv.y > 0.48)) {
          roughnessFactor = 0.05;
        } else if (vCatUv.x > 0.56 && vCatUv.x < 0.75) {
          roughnessFactor = 0.46;
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if ((vCatUv.x > 0.88) || (vCatUv.x > 0.30 && vCatUv.x < 0.56 && vCatUv.y > 0.48)) {
          vec3 eC = vec3(vBindPos.x >= 0.0 ? 0.35 : -0.35, 2.84, 1.98);
          vec3 eR = vBindPos - eC;
          float frontF = smoothstep(1.94, 1.99, vBindPos.z) * uEyeOpen;
          float cMain = 1.0 - smoothstep(0.028, 0.046, length(eR.xy - vec2(0.046, 0.058)));
          float cTiny = 1.0 - smoothstep(0.013, 0.024, length(eR.xy - vec2(-0.048, -0.044)));
          float sMain = starSparkle(eR.xy - vec2(0.042, 0.050), 0.088);
          float sSub = starSparkle(eR.xy - vec2(-0.046, -0.044), 0.048);
          float cMask = mix(clamp(cMain + cTiny * 0.8, 0.0, 1.0), clamp(sMain + sSub * 0.9, 0.0, 1.0), uStarEyes) * frontF;
          vec3 glowTint = mix(vec3(0.96, 0.95, 0.92), vec3(1.0, 0.97, 0.84), uStarEyes);
          totalEmissiveRadiance += glowTint * cMask * (0.72 + uStarEyes * 0.38);
        }`
      );
  };

  material.customProgramCacheKey = () => 'clay-cat-coat-hd-expressions-v3';

  const applySkin = (skin: CatSkinPreset) => {
    uniforms.uPatternType.value = skin.patternType;
    uniforms.uBaseColor.value.set(skin.baseColor);
    uniforms.uBellyColor.value.set(skin.bellyColor);
    uniforms.uPatchA.value.set(skin.patchColorA);
    uniforms.uPatchB.value.set(skin.patchColorB);
    uniforms.uIrisColor.value.set(skin.irisColor);

    const nextTex = buildPaletteTexture(skin);
    const oldTex = currentTex;
    currentTex = nextTex;
    material.map = nextTex;
    material.needsUpdate = true;
    oldTex.dispose();
  };

  const dispose = () => {
    currentTex.dispose();
    material.dispose();
  };

  return { material, uniforms, applySkin, dispose };
}
