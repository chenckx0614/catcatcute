import * as THREE from 'three';

export interface BoneRestData {
  bone: THREE.Bone;
  bindLocalPos: THREE.Vector3;
  bindLocalQuat: THREE.Quaternion;
  bindLocalScale: THREE.Vector3;
  /** Inverse of bone's bind-pose rotation in Y-up, Z-forward cat model space */
  bindModelQuatInv: THREE.Quaternion;
}

export type BoneMap = Map<string, BoneRestData>;

/**
 * Normalizes glTF bone names by stripping punctuation (such as `.`),
 * because Three.js GLTFLoader sanitizes node names (e.g. `leg.upper.F.L_014` -> `legupperFL_014`).
 */
export function normalizeBoneKey(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
}

export function getBoneData(map: BoneMap, rawName: string): BoneRestData | undefined {
  return map.get(normalizeBoneKey(rawName));
}

const _mWorld = new THREE.Matrix4();
const _mLocal = new THREE.Matrix4();
const _mRigRotInv = new THREE.Matrix4().makeRotationX(Math.PI / 2);
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();
const _worldScale = new THREE.Vector3();

/**
 * Extracts the exact symmetrical artist bind-pose from SkinnedMesh.skeleton.boneInverses.
 *
 * Handles toon_cat_free.glb's Sketchfab FBX rig cleanly:
 * - Wrapper joints `_rootJoint` and `root_01` keep their original glTF transforms
 *   (because `root_01`'s unused inverseBindMatrix contains a 100x FBX scale artifact).
 * - `torso_02` (child of `root_01`) sits under `Rig` (R=-90deg X, S=100), so its exact
 *   symmetric local bind matrix is `R(+90deg X) * inv(boneInverses[torso_02])` with scale 1.
 * - All descendant bones (`spine`, `neck`, `head`, `ears`, `eyes`, `mouth`, `tail`, 4 legs)
 *   compute `boneInverses[parent] * inv(boneInverses[bone])`, yielding 100% exact mirror
 *   symmetry and scale 1.
 */
export function extractSymmetricBindPose(skinnedMesh: THREE.SkinnedMesh): BoneMap {
  const skeleton = skinnedMesh.skeleton;
  const boneIndexByUuid = new Map<string, number>();
  skeleton.bones.forEach((b, idx) => boneIndexByUuid.set(b.uuid, idx));

  const map: BoneMap = new Map();

  skeleton.bones.forEach((bone, i) => {
    const key = normalizeBoneKey(bone.name);
    if (key === '_rootjoint' || key === 'root_01') {
      return;
    }

    const invBind = skeleton.boneInverses[i];
    _mWorld.copy(invBind).invert();
    _mWorld.decompose(_worldPos, _worldQuat, _worldScale);

    const parent = bone.parent;
    const parentKey = parent ? normalizeBoneKey(parent.name) : '';
    const parentIdx = parent ? boneIndexByUuid.get(parent.uuid) : undefined;

    if (parentKey === 'root_01' || parentKey === '_rootjoint' || parentIdx === undefined) {
      _mLocal.copy(_mRigRotInv).multiply(_mWorld);
      _mLocal.decompose(_pos, _quat, _scale);
    } else {
      _mLocal.copy(skeleton.boneInverses[parentIdx]).multiply(_mWorld);
      _mLocal.decompose(_pos, _quat, _scale);
    }

    bone.position.copy(_pos);
    bone.quaternion.copy(_quat);
    bone.scale.set(1, 1, 1);

    map.set(key, {
      bone,
      bindLocalPos: _pos.clone(),
      bindLocalQuat: _quat.clone(),
      bindLocalScale: new THREE.Vector3(1, 1, 1),
      bindModelQuatInv: _worldQuat.clone().invert(),
    });
  });

  skinnedMesh.updateMatrixWorld(true);
  return map;
}

const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _localAxis = new THREE.Vector3();
const _qDelta = new THREE.Quaternion();
const _qStep = new THREE.Quaternion();

/**
 * Computes a target local quaternion for a bone by applying intuitive Y-up, Z-forward
 * model-space Euler angles:
 *  - pitchX (+ = nose/top tilts forward/down around +X)
 *  - yawY   (+ = turns toward cat's left around +Y)
 *  - rollZ  (+ = tilts top toward cat's right around +Z)
 */
export function computeModelSpaceBoneQuat(
  data: BoneRestData,
  pitchX: number,
  yawY: number,
  rollZ: number,
  out: THREE.Quaternion
): THREE.Quaternion {
  out.copy(data.bindLocalQuat);
  if (yawY !== 0) {
    _localAxis.copy(_axisY).applyQuaternion(data.bindModelQuatInv).normalize();
    _qStep.setFromAxisAngle(_localAxis, yawY);
    out.multiply(_qStep);
  }
  if (pitchX !== 0) {
    _localAxis.copy(_axisX).applyQuaternion(data.bindModelQuatInv).normalize();
    _qStep.setFromAxisAngle(_localAxis, pitchX);
    out.multiply(_qStep);
  }
  if (rollZ !== 0) {
    _localAxis.copy(_axisZ).applyQuaternion(data.bindModelQuatInv).normalize();
    _qStep.setFromAxisAngle(_localAxis, rollZ);
    out.multiply(_qStep);
  }
  return out;
}

/**
 * Computes a target local position offset specified in Y-up, Z-forward model-space units.
 */
export function computeModelSpaceBonePos(
  data: BoneRestData,
  dx: number,
  dy: number,
  dz: number,
  out: THREE.Vector3
): THREE.Vector3 {
  out.copy(data.bindLocalPos);
  if (dx === 0 && dy === 0 && dz === 0) return out;
  _qDelta.copy(data.bindLocalQuat).multiply(data.bindModelQuatInv);
  _localAxis.set(dx, dy, dz).applyQuaternion(_qDelta);
  out.add(_localAxis);
  return out;
}
