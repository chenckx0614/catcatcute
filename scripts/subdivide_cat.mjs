/**
 * Offline Loop Subdivision Surface builder for rigged glTF/GLB meshes.
 *
 * Refines `public/models/toon_cat_free.glb` (1,810 verts / 2,636 tris) into
 * `public/models/clay_cat_hd.glb` (~33,000 smooth triangles) while preserving:
 * - Zero cracks across UV seams (subdivision runs on spatially welded topology)
 * - Crisp palette UV strips (UVs interpolate per-triangle without crossing seams)
 * - Smooth 4-bone linear skinning weights across all 36 joints
 * - Smooth area-weighted welded vertex normals
 * - Sleek un-bloated fangs & whiskers (subdivided gently or preserved cleanly)
 */
import fs from 'fs';
import path from 'path';

const INPUT_GLB = path.resolve('public/models/toon_cat_free.glb');
const OUTPUT_GLB = path.resolve('public/models/clay_cat_hd.glb');

const glb = fs.readFileSync(INPUT_GLB);
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
const binChunkHeaderOffset = 20 + jsonLen;
const binLen = glb.readUInt32LE(binChunkHeaderOffset);
const oldBin = glb.subarray(binChunkHeaderOffset + 8, binChunkHeaderOffset + 8 + binLen);

function readAccessor(idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const numComps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const stride = bv.byteStride || numComps * compSizes[acc.componentType];
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const base = offset + i * stride;
    if (numComps === 1) {
      out.push(readComp(oldBin, base, acc.componentType));
    } else {
      const arr = new Array(numComps);
      for (let c = 0; c < numComps; c++) {
        arr[c] = readComp(oldBin, base + c * compSizes[acc.componentType], acc.componentType);
      }
      out.push(arr);
    }
  }
  return out;
}

function readComp(buf, offset, compType) {
  if (compType === 5126) return buf.readFloatLE(offset);
  if (compType === 5123) return buf.readUInt16LE(offset);
  if (compType === 5125) return buf.readUInt32LE(offset);
  if (compType === 5121) return buf.readUInt8(offset);
  if (compType === 5122) return buf.readInt16LE(offset);
  return 0;
}

const prim = gltf.meshes[0].primitives[0];
const origPos = readAccessor(prim.attributes.POSITION);
const origUv = readAccessor(prim.attributes.TEXCOORD_0);
const origJoints = readAccessor(prim.attributes.JOINTS_0);
const origWeights = readAccessor(prim.attributes.WEIGHTS_0);
const origIndices = readAccessor(prim.indices);

console.log(`Original mesh: ${origPos.length} verts, ${origIndices.length / 3} tris`);

// 1. Identify connected components so we subdivide body & eyes 2x, fangs/whiskers 1x (keeping them crisp!)
function findComponents(pos, indices) {
  const posKey = (p) => `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`;
  const uMap = new Map();
  const vToU = pos.map((p) => {
    const k = posKey(p);
    if (!uMap.has(k)) uMap.set(k, uMap.size);
    return uMap.get(k);
  });
  const adj = Array.from({ length: uMap.size }, () => new Set());
  for (let i = 0; i < indices.length; i += 3) {
    const a = vToU[indices[i]], b = vToU[indices[i + 1]], c = vToU[indices[i + 2]];
    adj[a].add(b); adj[a].add(c);
    adj[b].add(a); adj[b].add(c);
    adj[c].add(a); adj[c].add(b);
  }
  const compOfU = new Int32Array(uMap.size).fill(-1);
  let cid = 0;
  for (let i = 0; i < uMap.size; i++) {
    if (compOfU[i] !== -1) continue;
    const q = [i];
    compOfU[i] = cid;
    while (q.length) {
      const u = q.pop();
      for (const nxt of adj[u]) {
        if (compOfU[nxt] === -1) {
          compOfU[nxt] = cid;
          q.push(nxt);
        }
      }
    }
    cid++;
  }
  const compTris = Array.from({ length: cid }, () => []);
  for (let i = 0; i < indices.length; i += 3) {
    const c = compOfU[vToU[indices[i]]];
    compTris[c].push([indices[i], indices[i + 1], indices[i + 2]]);
  }
  return compTris;
}

function blendSkin(jA, wA, jB, wB) {
  const acc = new Map();
  for (let k = 0; k < 4; k++) {
    if (wA[k] > 0) acc.set(jA[k], (acc.get(jA[k]) || 0) + wA[k] * 0.5);
    if (wB[k] > 0) acc.set(jB[k], (acc.get(jB[k]) || 0) + wB[k] * 0.5);
  }
  const sorted = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  let sum = sorted.reduce((s, e) => s + e[1], 0);
  if (sum <= 1e-8) sum = 1;
  const jOut = [0, 0, 0, 0];
  const wOut = [0, 0, 0, 0];
  for (let k = 0; k < sorted.length; k++) {
    jOut[k] = sorted[k][0];
    wOut[k] = sorted[k][1] / sum;
  }
  return { joints: jOut, weights: wOut };
}

/**
 * Performs one iteration of true Loop Subdivision Surface on a sub-mesh,
 * computing smooth positions on spatially-welded geometry (zero UV-seam cracks!)
 * while keeping per-corner UVs crisp across palette boundaries.
 */
function loopSubdivideOnce(mesh, smoothStrength = 1.0) {
  const { pos, uv, joints, weights, tris } = mesh;
  const posKey = (p) => `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`;

  // Weld spatial vertices
  const uKeyToId = new Map();
  const uPos = [];
  const vToU = new Int32Array(pos.length);
  for (let i = 0; i < pos.length; i++) {
    const k = posKey(pos[i]);
    let uid = uKeyToId.get(k);
    if (uid === undefined) {
      uid = uPos.length;
      uKeyToId.set(k, uid);
      uPos.push([...pos[i]]);
    }
    vToU[i] = uid;
  }

  // Build spatial edge adjacency (edge key = minU_maxU -> opposite spatial vertices)
  const spatialEdges = new Map(); // "a_b" -> { uA, uB, opp: [uOpp1, uOpp2?] }
  const neighbors = Array.from({ length: uPos.length }, () => new Set());
  const boundaryNeighbors = Array.from({ length: uPos.length }, () => new Set());

  const addSpatialEdge = (ua, ub, uOpp) => {
    const a = Math.min(ua, ub);
    const b = Math.max(ua, ub);
    const key = `${a}_${b}`;
    let e = spatialEdges.get(key);
    if (!e) {
      e = { uA: a, uB: b, opp: [] };
      spatialEdges.set(key, e);
    }
    e.opp.push(uOpp);
    neighbors[a].add(b);
    neighbors[b].add(a);
  };

  for (const [i0, i1, i2] of tris) {
    const u0 = vToU[i0], u1 = vToU[i1], u2 = vToU[i2];
    if (u0 === u1 || u1 === u2 || u2 === u0) continue;
    addSpatialEdge(u0, u1, u2);
    addSpatialEdge(u1, u2, u0);
    addSpatialEdge(u2, u0, u1);
  }

  // Mark spatial boundary edges (valence == 1)
  for (const e of spatialEdges.values()) {
    if (e.opp.length === 1) {
      boundaryNeighbors[e.uA].add(e.uB);
      boundaryNeighbors[e.uB].add(e.uA);
    }
  }

  // Compute Loop updated positions for even (original) spatial vertices
  const newUPos = uPos.map((p, u) => {
    const bSet = boundaryNeighbors[u];
    let target;
    if (bSet.size === 2) {
      const [b1, b2] = [...bSet];
      target = [
        0.75 * p[0] + 0.125 * (uPos[b1][0] + uPos[b2][0]),
        0.75 * p[1] + 0.125 * (uPos[b1][1] + uPos[b2][1]),
        0.75 * p[2] + 0.125 * (uPos[b1][2] + uPos[b2][2]),
      ];
    } else if (bSet.size > 0) {
      target = [...p];
    } else {
      const nSet = neighbors[u];
      const n = nSet.size;
      if (n < 3) {
        target = [...p];
      } else {
        const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
        let sx = 0, sy = 0, sz = 0;
        for (const nb of nSet) {
          sx += uPos[nb][0];
          sy += uPos[nb][1];
          sz += uPos[nb][2];
        }
        const selfW = 1 - n * beta;
        target = [selfW * p[0] + beta * sx, selfW * p[1] + beta * sy, selfW * p[2] + beta * sz];
      }
    }
    return [
      p[0] + (target[0] - p[0]) * smoothStrength,
      p[1] + (target[1] - p[1]) * smoothStrength,
      p[2] + (target[2] - p[2]) * smoothStrength,
    ];
  });

  // Compute Loop odd (midpoint) spatial positions per spatial edge
  const spatialMidPos = new Map();
  for (const [key, e] of spatialEdges.entries()) {
    const pA = uPos[e.uA];
    const pB = uPos[e.uB];
    const linearMid = [0.5 * (pA[0] + pB[0]), 0.5 * (pA[1] + pB[1]), 0.5 * (pA[2] + pB[2])];
    if (e.opp.length === 2) {
      const pL = uPos[e.opp[0]];
      const pR = uPos[e.opp[1]];
      const loopMid = [
        0.375 * (pA[0] + pB[0]) + 0.125 * (pL[0] + pR[0]),
        0.375 * (pA[1] + pB[1]) + 0.125 * (pL[1] + pR[1]),
        0.375 * (pA[2] + pB[2]) + 0.125 * (pL[2] + pR[2]),
      ];
      spatialMidPos.set(key, [
        linearMid[0] + (loopMid[0] - linearMid[0]) * smoothStrength,
        linearMid[1] + (loopMid[1] - linearMid[1]) * smoothStrength,
        linearMid[2] + (loopMid[2] - linearMid[2]) * smoothStrength,
      ]);
    } else {
      spatialMidPos.set(key, linearMid);
    }
  }

  // Build new vertex buffers: start with updated even vertices
  const outPos = pos.map((_, i) => [...newUPos[vToU[i]]]);
  const outUv = uv.map((u) => [...u]);
  const outJoints = joints.map((j) => [...j]);
  const outWeights = weights.map((w) => [...w]);
  const outTris = [];

  // Cache odd vertices by UV-vertex pair (so UV seams split cleanly while sharing exact welded 3D pos!)
  const cornerEdgeCache = new Map();
  const getMidVertex = (viA, viB) => {
    const a = Math.min(viA, viB);
    const b = Math.max(viA, viB);
    const cKey = `${a}_${b}`;
    let midIdx = cornerEdgeCache.get(cKey);
    if (midIdx !== undefined) return midIdx;

    const ua = Math.min(vToU[a], vToU[b]);
    const ub = Math.max(vToU[a], vToU[b]);
    const sKey = `${ua}_${ub}`;
    const mPos = spatialMidPos.get(sKey) || [
      0.5 * (outPos[a][0] + outPos[b][0]),
      0.5 * (outPos[a][1] + outPos[b][1]),
      0.5 * (outPos[a][2] + outPos[b][2]),
    ];
    const mUv = [0.5 * (uv[a][0] + uv[b][0]), 0.5 * (uv[a][1] + uv[b][1])];
    const blended = blendSkin(joints[a], weights[a], joints[b], weights[b]);

    midIdx = outPos.length;
    outPos.push([...mPos]);
    outUv.push(mUv);
    outJoints.push(blended.joints);
    outWeights.push(blended.weights);
    cornerEdgeCache.set(cKey, midIdx);
    return midIdx;
  };

  for (const [i0, i1, i2] of tris) {
    const m01 = getMidVertex(i0, i1);
    const m12 = getMidVertex(i1, i2);
    const m20 = getMidVertex(i2, i0);
    outTris.push([i0, m01, m20]);
    outTris.push([m01, i1, m12]);
    outTris.push([m20, m12, i2]);
    outTris.push([m01, m12, m20]);
  }

  return {
    pos: outPos,
    uv: outUv,
    joints: outJoints,
    weights: outWeights,
    tris: outTris,
  };
}

function extractSubMesh(triList) {
  const remap = new Map();
  const pos = [], uv = [], joints = [], weights = [], tris = [];
  const getV = (oldIdx) => {
    let ni = remap.get(oldIdx);
    if (ni === undefined) {
      ni = pos.length;
      remap.set(oldIdx, ni);
      pos.push([...origPos[oldIdx]]);
      uv.push([...origUv[oldIdx]]);
      joints.push([...origJoints[oldIdx]]);
      weights.push([...origWeights[oldIdx]]);
    }
    return ni;
  };
  for (const [a, b, c] of triList) {
    tris.push([getV(a), getV(b), getV(c)]);
  }
  return { pos, uv, joints, weights, tris };
}

function computeWeldedSmoothNormals(mesh) {
  const { pos, tris } = mesh;
  const posKey = (p) => `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`;
  const uMap = new Map();
  const vToU = pos.map((p) => {
    const k = posKey(p);
    if (!uMap.has(k)) uMap.set(k, uMap.size);
    return uMap.get(k);
  });
  const acc = Array.from({ length: uMap.size }, () => [0, 0, 0]);
  for (const [i0, i1, i2] of tris) {
    const p0 = pos[i0], p1 = pos[i1], p2 = pos[i2];
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const idx of [i0, i1, i2]) {
      const u = vToU[idx];
      acc[u][0] += nx;
      acc[u][1] += ny;
      acc[u][2] += nz;
    }
  }
  const uNorm = acc.map(([x, y, z]) => {
    const len = Math.hypot(x, y, z) || 1;
    return [x / len, y / len, z / len];
  });
  return pos.map((_, i) => [...uNorm[vToU[i]]]);
}

// Subdivide each component appropriately
const compTrisList = findComponents(origPos, origIndices);
const mergedPos = [];
const mergedNorm = [];
const mergedUv = [];
const mergedJoints = [];
const mergedWeights = [];
const mergedIndices = [];

for (let c = 0; c < compTrisList.length; c++) {
  const triList = compTrisList[c];
  let sub = extractSubMesh(triList);

  if (triList.length >= 500) {
    // Main cat body/head/ears/limbs/tail -> 2 full iterations of smooth Loop Subdivision (16x triangles!)
    sub = loopSubdivideOnce(sub, 1.0);
    sub = loopSubdivideOnce(sub, 0.92);
  } else if (triList.length >= 80) {
    // Left & Right eyeballs -> 2 iterations for ultra-round crystal bead silhouette
    sub = loopSubdivideOnce(sub, 0.95);
    sub = loopSubdivideOnce(sub, 0.85);
  } else {
    // Whiskers & tiny fangs -> 1 gentle subdivision so they stay slender and crisp
    sub = loopSubdivideOnce(sub, 0.45);
  }

  const normals = computeWeldedSmoothNormals(sub);
  const baseV = mergedPos.length;
  for (let i = 0; i < sub.pos.length; i++) {
    mergedPos.push(sub.pos[i]);
    mergedNorm.push(normals[i]);
    mergedUv.push(sub.uv[i]);
    mergedJoints.push(sub.joints[i]);
    mergedWeights.push(sub.weights[i]);
  }
  for (const [a, b, d] of sub.tris) {
    mergedIndices.push(baseV + a, baseV + b, baseV + d);
  }
}

console.log(`HD Subdivided mesh: ${mergedPos.length} verts, ${mergedIndices.length / 3} tris`);

// Append new buffers cleanly to the end of oldBin (keeping all skinning/animation/image bufferViews intact!)
function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

const chunks = [pad4(Buffer.from(oldBin))];
let byteOffset = chunks[0].length;

function appendBufferView(buf, target) {
  const aligned = pad4(buf);
  const bvIndex = gltf.bufferViews.length;
  const bv = { buffer: 0, byteOffset, byteLength: buf.length };
  if (target) bv.target = target;
  gltf.bufferViews.push(bv);
  chunks.push(aligned);
  byteOffset += aligned.length;
  return bvIndex;
}

function packFloatVec(arr, comps) {
  const buf = Buffer.allocUnsafe(arr.length * comps * 4);
  const min = new Array(comps).fill(Infinity);
  const max = new Array(comps).fill(-Infinity);
  let p = 0;
  for (let i = 0; i < arr.length; i++) {
    for (let c = 0; c < comps; c++) {
      const v = arr[i][c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
      buf.writeFloatLE(v, p);
      p += 4;
    }
  }
  return { buf, min, max };
}

function packUint8Vec4(arr) {
  const buf = Buffer.allocUnsafe(arr.length * 4);
  for (let i = 0; i < arr.length; i++) {
    buf[i * 4] = arr[i][0];
    buf[i * 4 + 1] = arr[i][1];
    buf[i * 4 + 2] = arr[i][2];
    buf[i * 4 + 3] = arr[i][3];
  }
  return buf;
}

function packUint32Indices(arr) {
  const buf = Buffer.allocUnsafe(arr.length * 4);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v < min) min = v;
    if (v > max) max = v;
    buf.writeUInt32LE(v, i * 4);
  }
  return { buf, min: [min], max: [max] };
}

const posPacked = packFloatVec(mergedPos, 3);
const normPacked = packFloatVec(mergedNorm, 3);
const uvPacked = packFloatVec(mergedUv, 2);
const weightsPacked = packFloatVec(mergedWeights, 4);
const jointsBuf = packUint8Vec4(mergedJoints);
const idxPacked = packUint32Indices(mergedIndices);

const posBv = appendBufferView(posPacked.buf, 34962);
const normBv = appendBufferView(normPacked.buf, 34962);
const uvBv = appendBufferView(uvPacked.buf, 34962);
const jointsBv = appendBufferView(jointsBuf, 34962);
const weightsBv = appendBufferView(weightsPacked.buf, 34962);
const idxBv = appendBufferView(idxPacked.buf, 34963);

function addAccessor(desc) {
  const idx = gltf.accessors.length;
  gltf.accessors.push(desc);
  return idx;
}

prim.attributes.POSITION = addAccessor({
  bufferView: posBv,
  componentType: 5126,
  count: mergedPos.length,
  type: 'VEC3',
  min: posPacked.min,
  max: posPacked.max,
});

prim.attributes.NORMAL = addAccessor({
  bufferView: normBv,
  componentType: 5126,
  count: mergedNorm.length,
  type: 'VEC3',
});

prim.attributes.TEXCOORD_0 = addAccessor({
  bufferView: uvBv,
  componentType: 5126,
  count: mergedUv.length,
  type: 'VEC2',
});

prim.attributes.JOINTS_0 = addAccessor({
  bufferView: jointsBv,
  componentType: 5121,
  count: mergedJoints.length,
  type: 'VEC4',
});

prim.attributes.WEIGHTS_0 = addAccessor({
  bufferView: weightsBv,
  componentType: 5126,
  count: mergedWeights.length,
  type: 'VEC4',
});

prim.indices = addAccessor({
  bufferView: idxBv,
  componentType: 5125,
  count: mergedIndices.length,
  type: 'SCALAR',
  min: idxPacked.min,
  max: idxPacked.max,
});

const newBin = Buffer.concat(chunks);
gltf.buffers[0].byteLength = newBin.length;

let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

const totalLen = 12 + 8 + jsonBuf.length + 8 + newBin.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // 'glTF'
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);

const jsonHdr = Buffer.alloc(8);
jsonHdr.writeUInt32LE(jsonBuf.length, 0);
jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

const binHdr = Buffer.alloc(8);
binHdr.writeUInt32LE(newBin.length, 0);
binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

const outGlb = Buffer.concat([header, jsonHdr, jsonBuf, binHdr, newBin]);
fs.writeFileSync(OUTPUT_GLB, outGlb);
console.log(`Wrote ${OUTPUT_GLB} (${(outGlb.length / 1024).toFixed(1)} KB)`);
