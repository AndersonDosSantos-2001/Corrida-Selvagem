import * as THREE from 'three';

const TMP_MATRIX = new THREE.Matrix4();
const TMP_QUAT = new THREE.Quaternion();
const TMP_POS = new THREE.Vector3();
const TMP_SCALE = new THREE.Vector3();
const TMP_EULER = new THREE.Euler();
const TMP_COLOR = new THREE.Color();

/**
 * Mescla várias BufferGeometries simples em uma única geometria com vertexColors,
 * reduzindo drasticamente a quantidade de draw calls sem perder riqueza visual.
 */
export function mergeColoredParts(parts) {
  let totalVertices = 0;
  const prepared = [];

  for (const part of parts) {
    const geom = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    TMP_POS.set(part.x || 0, part.y || 0, part.z || 0);
    TMP_EULER.set(part.rx || 0, part.ry || 0, part.rz || 0);
    TMP_QUAT.setFromEuler(TMP_EULER);
    TMP_SCALE.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    TMP_MATRIX.compose(TMP_POS, TMP_QUAT, TMP_SCALE);
    geom.applyMatrix4(TMP_MATRIX);

    const posAttr = geom.getAttribute('position');
    if (!geom.getAttribute('normal')) {
      geom.computeVertexNormals();
    }
    const normAttr = geom.getAttribute('normal');
    TMP_COLOR.set(part.color);

    prepared.push({
      pos: posAttr.array,
      norm: normAttr.array,
      count: posAttr.count,
      r: TMP_COLOR.r,
      g: TMP_COLOR.g,
      b: TMP_COLOR.b,
    });
    totalVertices += posAttr.count;
    geom.dispose();
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const colors = new Float32Array(totalVertices * 3);

  let offset = 0;
  for (const item of prepared) {
    positions.set(item.pos, offset * 3);
    normals.set(item.norm, offset * 3);
    for (let i = 0; i < item.count; i += 1) {
      const idx = (offset + i) * 3;
      colors[idx] = item.r;
      colors[idx + 1] = item.g;
      colors[idx + 2] = item.b;
    }
    offset += item.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}
