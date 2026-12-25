import * as THREE from 'three';
import { mergeColoredParts } from './geometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

const ROAD_HALF_WIDTH = 9.5;
const CURB_WIDTH = 1.6;
const TOTAL_HALF_WIDTH = ROAD_HALF_WIDTH + CURB_WIDTH;
const MAX_LATERAL = ROAD_HALF_WIDTH + 0.9;
const SPATIAL_CHUNKS = 2;
const LOCAL_SEARCH_RADIUS = 12;
const TELEPORT_FALLBACK_DIST_SQ = 34 * 34;

const TRACK_THEMES = {
  'selva-esmeralda': {
    sky: 0x3ec6ff,
    fog: 0x77dbff,
    sun: 0xfff5d6,
    hemiSky: 0xaef4ff,
    hemiGround: 0x267036,
    groundPrimary: '#2f9647',
    groundSecondary: '#27813c',
    roadBase: '#333a41',
    roadNoise: '#3d454d',
    centerLine: '#fbbf24',
    skirt: '#66482d',
    propStyle: 'jungle',
  },
  'pico-congelado': {
    sky: 0x6ab8ff,
    fog: 0xbde3ff,
    sun: 0xf4faff,
    hemiSky: 0xdff3ff,
    hemiGround: 0x76acd9,
    groundPrimary: '#e2f1fc',
    groundSecondary: '#cce4f6',
    roadBase: '#3a4d61',
    roadNoise: '#465d75',
    centerLine: '#38bdf8',
    skirt: '#84a9cc',
    propStyle: 'ice',
  },
  'desfiladeiro-solar': {
    sky: 0xff9442,
    fog: 0xffc680,
    sun: 0xffeca8,
    hemiSky: 0xffd796,
    hemiGround: 0x99421f,
    groundPrimary: '#de7b3b',
    groundSecondary: '#cc682b',
    roadBase: '#453833',
    roadNoise: '#54453f',
    centerLine: '#f59e0b',
    skirt: '#943e20',
    propStyle: 'canyon',
  },
};

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createRoadTexture(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.roadBase;
  ctx.fillRect(0, 0, 512, 512);

  const rand = createSeededRandom(1337);
  ctx.fillStyle = theme.roadNoise;
  for (let i = 0; i < 850; i += 1) {
    const x = 44 + rand() * 424;
    const y = rand() * 512;
    const w = 3 + rand() * 5;
    const h = 10 + rand() * 20;
    ctx.fillRect(x, y, w, h);
  }

  const curbPx = 38;
  const stripeCount = 8;
  const stripeH = 512 / stripeCount;
  for (let i = 0; i < stripeCount; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#f8fafc';
    ctx.fillRect(0, i * stripeH, curbPx, stripeH);
    ctx.fillRect(512 - curbPx, i * stripeH, curbPx, stripeH);
  }

  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(curbPx + 4, 0, 7, 512);
  ctx.fillRect(512 - curbPx - 11, 0, 7, 512);

  ctx.fillStyle = theme.centerLine;
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(250, i * 128 + 18, 12, 74);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function createGroundTexture(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = theme.groundPrimary;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = theme.groundSecondary;
  const cell = 64;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      if (((x + y) / cell) % 2 === 0) {
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(36, 36);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCheckerTexture(cols = 12, rows = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createBannerTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const sq = 32;
  for (let y = 0; y < 256; y += sq) {
    for (let x = 0; x < 1024; x += sq) {
      ctx.fillStyle = ((x + y) / sq) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, sq, sq);
    }
  }

  ctx.fillStyle = '#071510';
  ctx.fillRect(96, 36, 832, 184);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.strokeRect(96, 36, 832, 184);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 74px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CORRIDA SELVAGEM', 512, 114);

  ctx.fillStyle = '#34d399';
  ctx.font = '800 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LARGADA  •  CHEGADA', 512, 178);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createChevronTexture({ bg, primary, secondary }) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  for (let i = 0; i < 3; i += 1) {
    const baseY = 66 + i * 84;
    ctx.strokeStyle = i % 2 === 0 ? primary : secondary;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, baseY + 34);
    ctx.lineTo(128, baseY - 26);
    ctx.lineTo(210, baseY + 34);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Mescla dois planos frente e verso em 1 único draw call para a placa do arco de largada,
 * eliminando o array de 6 materiais do BoxGeometry.
 */
function createDoubleSidedBannerGeometry(width, height, depthOffset) {
  const hw = width / 2;
  const hh = height / 2;
  const z = depthOffset;

  const positions = new Float32Array([
    // Face frontal (+Z)
    -hw, -hh, z, hw, -hh, z, hw, hh, z,
    -hw, -hh, z, hw, hh, z, -hw, hh, z,
    // Face traseira (-Z)
    hw, -hh, -z, -hw, -hh, -z, -hw, hh, -z,
    hw, -hh, -z, -hw, hh, -z, hw, hh, -z,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function wrapDeltaU(uA, uB) {
  let d = uA - uB;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function createEmptyLookupSlot() {
  return {
    u: 0,
    distSq: 0,
    groundY: 0,
    lateralOffset: 0,
    centerX: 0,
    centerZ: 0,
    rightX: 1,
    rightZ: 0,
    tanX: 0,
    tanZ: -1,
    sampleIdx: 0,
  };
}

export class TrackBuilder {
  constructor(trackId = 'selva-esmeralda', qualityConfig = null) {
    const normalizedId = String(trackId || 'selva-esmeralda').replace(/_/g, '-');
    this.trackId = normalizedId;
    this.theme = TRACK_THEMES[normalizedId] || TRACK_THEMES['selva-esmeralda'];
    this.qualityConfig = qualityConfig || {
      shadows: true,
      propDensity: 1.0,
      trackSamples: 260,
      showSecondaryProps: true,
    };

    this.group = new THREE.Group();
    this.disposables = { geometries: [], materials: [], textures: [] };
    this.animatedTextures = [];
    this.surfaceTextures = [];

    this.shadowReceivers = [];
    this.shadowCasters = [];
    this.dynamicInstancedMeshes = [];

    // Estruturas pré-alocadas para Zero-Allocation por frame
    this._lastSampleIdx = -1;
    this._segA = createEmptyLookupSlot();
    this._segB = createEmptyLookupSlot();
    this._constraintResult = {
      hitWall: false,
      side: 0,
      groundY: 0,
      u: 0,
      lateralOffset: 0,
      sampleIdx: 0,
    };
    this._zonesResult = {
      u: 0,
      groundY: 0,
      onBoostPad: false,
      onRamp: false,
      rampLaunch: false,
      lapCompleted: false,
    };

    const controlPoints = [
      new THREE.Vector3(-85, 0.0, 55),
      new THREE.Vector3(-85, 0.0, 0),
      new THREE.Vector3(-85, 0.0, -60),
      new THREE.Vector3(-45, 1.5, -110),
      new THREE.Vector3(25, 2.6, -112),
      new THREE.Vector3(88, 1.5, -82),
      new THREE.Vector3(96, 0.6, -26),
      new THREE.Vector3(58, 0.2, 16),
      new THREE.Vector3(102, 0.0, 64),
      new THREE.Vector3(78, 0.0, 114),
      new THREE.Vector3(20, 0.0, 118),
      new THREE.Vector3(-42, 0.0, 116),
      new THREE.Vector3(-82, 0.0, 94),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.5);
    this.trackLength = this.curve.getLength();
    this.sampleCount = this.qualityConfig.trackSamples || 220;
    this.samples = this._buildSamples(this.sampleCount);

    this.startU = 0.055;
    this.rampZone = {
      uStart: 0.675,
      uEnd: 0.707,
      halfWidth: 6.2,
      height: 3.1,
    };
    this.boostZones = [
      { uStart: 0.125, uEnd: 0.143, lateralCenter: 0, halfWidth: 2.9 },
      { uStart: 0.768, uEnd: 0.786, lateralCenter: 0, halfWidth: 3.1 },
      { uStart: 0.945, uEnd: 0.963, lateralCenter: 0, halfWidth: 2.9 },
    ];

    this._buildGround();
    this._buildRoadRibbon();
    this._buildStartArch();
    this._buildJumpRamp();
    this._buildBoostPads();
    this._buildEdgeMarkers();
    this._buildChunkedScenery();

    this.applyQualityConfig(this.qualityConfig);
  }

  _trackDisposable(type, item) {
    this.disposables[type].push(item);
    return item;
  }

  _buildSamples(count) {
    const samples = [];
    for (let i = 0; i < count; i += 1) {
      const u = i / count;
      const point = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const flatTangent = new THREE.Vector3(tangent.x, 0, tangent.z).normalize();
      const right = new THREE.Vector3().crossVectors(flatTangent, UP).normalize();
      samples.push({
        u,
        x: point.x,
        y: point.y,
        z: point.z,
        tx: flatTangent.x,
        tz: flatTangent.z,
        rx: right.x,
        rz: right.z,
        point,
        flatTangent,
        right,
      });
    }
    return samples;
  }

  _sampleFrameAt(u) {
    const wrapped = ((u % 1) + 1) % 1;
    const point = this.curve.getPointAt(wrapped);
    const tangent = this.curve.getTangentAt(wrapped).normalize();
    const flatTangent = new THREE.Vector3(tangent.x, 0, tangent.z).normalize();
    const right = new THREE.Vector3().crossVectors(flatTangent, UP).normalize();
    return { u: wrapped, point, tangent, flatTangent, right };
  }

  _buildGround() {
    const groundTex = this._trackDisposable('textures', createGroundTexture(this.theme));
    const groundGeo = this._trackDisposable('geometries', new THREE.PlaneGeometry(900, 900));
    const groundMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ map: groundTex })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.35;
    this.shadowReceivers.push(ground);
    this.group.add(ground);
  }

  _buildRoadRibbon() {
    const count = this.samples.length;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const uvLengthScale = this.trackLength / 18;

    for (let i = 0; i <= count; i += 1) {
      const s = this.samples[i % count];
      const vCoord = (i / count) * uvLengthScale;

      const lx = s.x - s.rx * TOTAL_HALF_WIDTH;
      const lz = s.z - s.rz * TOTAL_HALF_WIDTH;
      const rx = s.x + s.rx * TOTAL_HALF_WIDTH;
      const rz = s.z + s.rz * TOTAL_HALF_WIDTH;

      positions.push(lx, s.y + 0.02, lz);
      positions.push(rx, s.y + 0.02, rz);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, vCoord, 1, vCoord);

      if (i < count) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = this._trackDisposable('geometries', new THREE.BufferGeometry());
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadTex = this._trackDisposable('textures', createRoadTexture(this.theme));
    const roadMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ map: roadTex })
    );
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.shadowReceivers.push(roadMesh);
    this.group.add(roadMesh);

    // Base lateral (talude) sob as bordas
    const skirtPositions = [];
    const skirtIndices = [];
    let vertOffset = 0;

    for (const side of [-1, 1]) {
      for (let i = 0; i <= count; i += 1) {
        const s = this.samples[i % count];
        const ex = s.x + s.rx * side * TOTAL_HALF_WIDTH;
        const ez = s.z + s.rz * side * TOTAL_HALF_WIDTH;
        const ox = s.x + s.rx * side * (TOTAL_HALF_WIDTH + 2.8);
        const oz = s.z + s.rz * side * (TOTAL_HALF_WIDTH + 2.8);

        skirtPositions.push(ex, s.y + 0.01, ez);
        skirtPositions.push(ox, -0.45, oz);

        if (i < count) {
          const a = vertOffset + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side === 1) {
            skirtIndices.push(a, b, c, b, d, c);
          } else {
            skirtIndices.push(a, c, b, b, c, d);
          }
        }
      }
      vertOffset += (count + 1) * 2;
    }

    const skirtGeo = this._trackDisposable('geometries', new THREE.BufferGeometry());
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
    skirtGeo.setIndex(skirtIndices);
    skirtGeo.computeVertexNormals();

    const skirtMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ color: this.theme.skirt })
    );
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    this.shadowReceivers.push(skirtMesh);
    this.group.add(skirtMesh);
  }

  _buildStartArch() {
    const frame = this._sampleFrameAt(this.startU);
    const rotY = Math.atan2(-frame.flatTangent.x, -frame.flatTangent.z);

    const archGroup = new THREE.Group();
    archGroup.position.copy(frame.point);
    archGroup.rotation.y = rotY;

    // 1. Faixa quadriculada no chão (1 DC)
    const checkerTex = this._trackDisposable('textures', createCheckerTexture(12, 2));
    const lineGeo = this._trackDisposable(
      'geometries',
      new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, 2.8)
    );
    const lineMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ map: checkerTex })
    );
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.y = 0.06;
    archGroup.add(lineMesh);

    // 2. Pilares + faixas esmeralda + estrutura do banner mesclados em 1 único Mesh (1 DC)
    const pillarX = TOTAL_HALF_WIDTH + 0.6;
    const bannerW = (TOTAL_HALF_WIDTH + 1.4) * 2;
    const tempGeos = [];
    const mk = (g) => {
      tempGeos.push(g);
      return g;
    };

    const structureGeo = this._trackDisposable(
      'geometries',
      mergeColoredParts([
        { geometry: mk(new THREE.BoxGeometry(1.4, 8.2, 1.4)), x: -pillarX, y: 4.1, z: 0, color: 0xf59e0b },
        { geometry: mk(new THREE.BoxGeometry(1.4, 8.2, 1.4)), x: pillarX, y: 4.1, z: 0, color: 0xf59e0b },
        { geometry: mk(new THREE.BoxGeometry(1.55, 1.2, 1.55)), x: -pillarX, y: 2.2, z: 0, color: 0x10b981 },
        { geometry: mk(new THREE.BoxGeometry(1.55, 1.2, 1.55)), x: pillarX, y: 2.2, z: 0, color: 0x10b981 },
        { geometry: mk(new THREE.BoxGeometry(bannerW, 2.4, 1.04)), x: 0, y: 7.6, z: 0, color: 0x0f172a },
      ])
    );
    tempGeos.forEach((g) => g.dispose());

    const structureMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    const structureMesh = new THREE.Mesh(structureGeo, structureMat);
    this.shadowCasters.push(structureMesh);
    archGroup.add(structureMesh);

    // 3. Placa frente/verso "CORRIDA SELVAGEM" em 1 único Mesh (1 DC, sem array de 6 materiais)
    const bannerTex = this._trackDisposable('textures', createBannerTexture());
    const bannerFacesGeo = this._trackDisposable(
      'geometries',
      createDoubleSidedBannerGeometry(bannerW, 2.4, 0.55)
    );
    const bannerFaceMat = this._trackDisposable(
      'materials',
      new THREE.MeshBasicMaterial({ map: bannerTex })
    );
    const bannerFacesMesh = new THREE.Mesh(bannerFacesGeo, bannerFaceMat);
    bannerFacesMesh.position.set(0, 7.6, 0);
    archGroup.add(bannerFacesMesh);

    this.group.add(archGroup);
  }

  _buildJumpRamp() {
    const { uStart, uEnd, halfWidth, height } = this.rampZone;
    const segs = 10;
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const u = uStart + (uEnd - uStart) * t;
      const f = this._sampleFrameAt(u);
      const yLift = Math.pow(t, 1.15) * height;

      const left = f.point.clone().addScaledVector(f.right, -halfWidth);
      const right = f.point.clone().addScaledVector(f.right, halfWidth);

      positions.push(left.x, left.y + yLift + 0.06, left.z);
      positions.push(right.x, right.y + yLift + 0.06, right.z);
      uvs.push(0, t * 2.2, 1, t * 2.2);

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const deckGeo = this._trackDisposable('geometries', new THREE.BufferGeometry());
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    deckGeo.setIndex(indices);
    deckGeo.computeVertexNormals();

    const rampTex = this._trackDisposable(
      'textures',
      createChevronTexture({ bg: '#7c2d12', primary: '#fbbf24', secondary: '#fb923c' })
    );
    this.animatedTextures.push({ texture: rampTex, speed: 1.5 });

    const deckMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({
        map: rampTex,
        emissive: 0xf59e0b,
        emissiveMap: rampTex,
        emissiveIntensity: 0.45,
      })
    );
    this.group.add(new THREE.Mesh(deckGeo, deckMat));

    const bodyPositions = [];
    const bodyIndices = [];
    let offset = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= segs; i += 1) {
        const t = i / segs;
        const u = uStart + (uEnd - uStart) * t;
        const f = this._sampleFrameAt(u);
        const yLift = Math.pow(t, 1.15) * height;
        const p = f.point.clone().addScaledVector(f.right, side * halfWidth);

        bodyPositions.push(p.x, p.y + yLift + 0.06, p.z);
        bodyPositions.push(p.x, p.y, p.z);

        if (i < segs) {
          const a = offset + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side === 1) {
            bodyIndices.push(a, c, b, b, c, d);
          } else {
            bodyIndices.push(a, b, c, b, d, c);
          }
        }
      }
      offset += (segs + 1) * 2;
    }

    const fEnd = this._sampleFrameAt(uEnd);
    const topL = fEnd.point.clone().addScaledVector(fEnd.right, -halfWidth);
    const topR = fEnd.point.clone().addScaledVector(fEnd.right, halfWidth);
    bodyPositions.push(
      topL.x, topL.y + height + 0.06, topL.z,
      topR.x, topR.y + height + 0.06, topR.z,
      topL.x, topL.y, topL.z,
      topR.x, topR.y, topR.z
    );
    bodyIndices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2);

    const bodyGeo = this._trackDisposable('geometries', new THREE.BufferGeometry());
    bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(bodyPositions, 3));
    bodyGeo.setIndex(bodyIndices);
    bodyGeo.computeVertexNormals();

    const bodyMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ color: 0x334155, side: THREE.DoubleSide })
    );
    this.group.add(new THREE.Mesh(bodyGeo, bodyMat));
  }

  _buildBoostPads() {
    const boostTex = this._trackDisposable(
      'textures',
      createChevronTexture({ bg: '#064e3b', primary: '#34d399', secondary: '#fde047' })
    );
    this.animatedTextures.push({ texture: boostTex, speed: 2.3 });

    const padMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({
        map: boostTex,
        emissive: 0x10b981,
        emissiveMap: boostTex,
        emissiveIntensity: 0.7,
      })
    );

    const segs = 5;
    const positions = [];
    const uvs = [];
    const indices = [];
    let vertBase = 0;

    for (const pad of this.boostZones) {
      for (let i = 0; i <= segs; i += 1) {
        const t = i / segs;
        const u = pad.uStart + (pad.uEnd - pad.uStart) * t;
        const f = this._sampleFrameAt(u);

        const left = f.point.clone().addScaledVector(f.right, pad.lateralCenter - pad.halfWidth);
        const right = f.point.clone().addScaledVector(f.right, pad.lateralCenter + pad.halfWidth);

        positions.push(left.x, left.y + 0.08, left.z);
        positions.push(right.x, right.y + 0.08, right.z);
        uvs.push(0, t * 1.5, 1, t * 1.5);

        if (i < segs) {
          const a = vertBase + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
      vertBase += (segs + 1) * 2;
    }

    const padGeo = this._trackDisposable('geometries', new THREE.BufferGeometry());
    padGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    padGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    padGeo.setIndex(indices);
    padGeo.computeVertexNormals();

    this.group.add(new THREE.Mesh(padGeo, padMat));
  }

  _createChunkedInstancedMesh(geometry, material, matrices, { secondary = false } = {}) {
    if (matrices.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    for (let i = 0; i < matrices.length; i += 1) {
      mesh.setMatrixAt(i, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    this.group.add(mesh);
    this.dynamicInstancedMeshes.push({
      mesh,
      fullCount: matrices.length,
      secondary,
    });
    return mesh;
  }

  _buildEdgeMarkers() {
    // Todos os postes laterais em 1 único InstancedMesh (1 DC no máximo)
    const matrices = [];
    const dummy = new THREE.Object3D();
    const step = Math.max(4, Math.round(this.samples.length / 44));

    for (let i = 0; i < this.samples.length; i += step) {
      const s = this.samples[i];
      if (Math.abs(wrapDeltaU(s.u, this.startU)) < 0.015) continue;

      for (const side of [-1, 1]) {
        const px = s.x + s.rx * side * (TOTAL_HALF_WIDTH + 0.65);
        const pz = s.z + s.rz * side * (TOTAL_HALF_WIDTH + 0.65);
        dummy.position.set(px, s.y + 0.65, pz);
        dummy.rotation.set(0, Math.atan2(-s.tx, -s.tz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
    }

    const postGeo = this._trackDisposable(
      'geometries',
      new THREE.CylinderGeometry(0.18, 0.24, 1.3, 5)
    );
    const postMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ color: 0xfef08a })
    );
    this._createChunkedInstancedMesh(postGeo, postMat, matrices);
  }

  _buildChunkedScenery() {
    const rand = createSeededRandom(this.trackId.length * 997 + 42);
    const minClearanceSq = (TOTAL_HALF_WIDTH + 7.5) ** 2;

    const findNearestSampleU = (x, z) => {
      let bestDistSq = Infinity;
      let bestU = 0;
      for (let i = 0; i < this.samples.length; i += 2) {
        const s = this.samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestU = s.u;
        }
      }
      return { bestDistSq, bestU };
    };

    const primaryChunks = Array.from({ length: SPATIAL_CHUNKS }, () => []);
    const secondaryChunks = Array.from({ length: SPATIAL_CHUNKS }, () => []);
    let primaryTotal = 0;
    let secondaryTotal = 0;

    for (let attempt = 0; attempt < 460 && primaryTotal < 128; attempt += 1) {
      const x = (rand() - 0.5) * 340;
      const z = (rand() - 0.5) * 340;
      const { bestDistSq, bestU } = findNearestSampleU(x, z);
      if (bestDistSq < minClearanceSq) continue;

      const chunkIdx = Math.min(SPATIAL_CHUNKS - 1, Math.floor(bestU * SPATIAL_CHUNKS));
      const spot = { x, z, scale: 0.8 + rand() * 1.1, rotY: rand() * Math.PI * 2 };

      if (attempt % 3 === 0 && secondaryTotal < 56) {
        secondaryChunks[chunkIdx].push(spot);
        secondaryTotal += 1;
      } else {
        primaryChunks[chunkIdx].push(spot);
        primaryTotal += 1;
      }
    }

    const dummy = new THREE.Object3D();

    if (this.theme.propStyle === 'jungle') {
      // Árvore completa (tronco + copa) mesclada em 1 única geometria com vertexColors (metade dos draw calls!)
      const trunkBase = new THREE.CylinderGeometry(0.35, 0.58, 4.6, 5);
      const canopyBase = new THREE.ConeGeometry(2.8, 5.2, 6);
      const mergedTreeGeo = this._trackDisposable(
        'geometries',
        mergeColoredParts([
          { geometry: trunkBase, x: 0, y: 2.3, z: 0, color: 0x6b4423 },
          { geometry: canopyBase, x: 0, y: 5.7, z: 0, color: 0x16a34a },
        ])
      );
      trunkBase.dispose();
      canopyBase.dispose();

      const treeMat = this._trackDisposable(
        'materials',
        new THREE.MeshLambertMaterial({ vertexColors: true })
      );

      for (let c = 0; c < SPATIAL_CHUNKS; c += 1) {
        const treeMats = [];
        for (const spot of primaryChunks[c]) {
          dummy.position.set(spot.x, -0.35, spot.z);
          dummy.rotation.set(0, spot.rotY, 0);
          dummy.scale.setScalar(spot.scale);
          dummy.updateMatrix();
          treeMats.push(dummy.matrix.clone());
        }
        this._createChunkedInstancedMesh(mergedTreeGeo, treeMat, treeMats);
      }
    } else if (this.theme.propStyle === 'ice') {
      const pineGeo = this._trackDisposable('geometries', new THREE.ConeGeometry(2.3, 6.8, 5));
      const pineMat = this._trackDisposable(
        'materials',
        new THREE.MeshLambertMaterial({ color: 0x1e6091 })
      );
      const crystalGeo = this._trackDisposable('geometries', new THREE.OctahedronGeometry(1.7, 0));
      const crystalMat = this._trackDisposable(
        'materials',
        new THREE.MeshLambertMaterial({
          color: 0x7dd3fc,
          emissive: 0x0284c7,
          emissiveIntensity: 0.35,
        })
      );

      for (let c = 0; c < SPATIAL_CHUNKS; c += 1) {
        const pineMats = [];
        for (const spot of primaryChunks[c]) {
          dummy.position.set(spot.x, 3.1 * spot.scale - 0.35, spot.z);
          dummy.rotation.set(0, spot.rotY, 0);
          dummy.scale.setScalar(spot.scale);
          dummy.updateMatrix();
          pineMats.push(dummy.matrix.clone());
        }
        this._createChunkedInstancedMesh(pineGeo, pineMat, pineMats);

        const crystalMats = [];
        for (const spot of secondaryChunks[c]) {
          dummy.position.set(spot.x, 1.8 * spot.scale - 0.35, spot.z);
          dummy.rotation.set(0.15, spot.rotY, 0.1);
          dummy.scale.set(spot.scale * 0.85, spot.scale * 1.9, spot.scale * 0.85);
          dummy.updateMatrix();
          crystalMats.push(dummy.matrix.clone());
        }
        this._createChunkedInstancedMesh(crystalGeo, crystalMat, crystalMats, { secondary: true });
      }
      return;
    } else {
      const cactusGeo = this._trackDisposable(
        'geometries',
        new THREE.CylinderGeometry(0.55, 0.65, 5.0, 5)
      );
      const cactusMat = this._trackDisposable(
        'materials',
        new THREE.MeshLambertMaterial({ color: 0x15803d })
      );

      for (let c = 0; c < SPATIAL_CHUNKS; c += 1) {
        const cactusMats = [];
        for (const spot of primaryChunks[c]) {
          dummy.position.set(spot.x, 2.2 * spot.scale - 0.35, spot.z);
          dummy.rotation.set(0, spot.rotY, 0);
          dummy.scale.setScalar(spot.scale);
          dummy.updateMatrix();
          cactusMats.push(dummy.matrix.clone());
        }
        this._createChunkedInstancedMesh(cactusGeo, cactusMat, cactusMats);
      }
    }

    // Rochas secundárias unificadas em 1 único InstancedMesh (selva e desfiladeiro)
    const rockGeo = this._trackDisposable('geometries', new THREE.DodecahedronGeometry(2.1, 0));
    const rockColor = this.theme.propStyle === 'canyon' ? 0xb45309 : 0x57636e;
    const rockMat = this._trackDisposable(
      'materials',
      new THREE.MeshLambertMaterial({ color: rockColor })
    );

    const rockMats = [];
    for (let c = 0; c < SPATIAL_CHUNKS; c += 1) {
      for (const spot of secondaryChunks[c]) {
        dummy.position.set(spot.x, 0.9 * spot.scale - 0.35, spot.z);
        dummy.rotation.set(spot.rotY * 0.5, spot.rotY, 0);
        dummy.scale.set(spot.scale * 1.3, spot.scale * 0.95, spot.scale * 1.1);
        dummy.updateMatrix();
        rockMats.push(dummy.matrix.clone());
      }
    }
    this._createChunkedInstancedMesh(rockGeo, rockMat, rockMats, { secondary: true });
  }

  setAnisotropy(level = 2) {
    const safeLevel = Math.max(1, Math.min(16, Math.floor(level) || 1));
    for (let i = 0; i < this.disposables.textures.length; i += 1) {
      const tex = this.disposables.textures[i];
      if (tex) {
        tex.anisotropy = safeLevel;
        tex.needsUpdate = true;
      }
    }
  }

  applyQualityConfig(config) {
    if (!config) return;
    this.qualityConfig = config;
    const shadowsEnabled = Boolean(config.shadows);
    const density = Math.max(0.35, Math.min(1, config.propDensity ?? 1));
    const showSecondary = config.showSecondaryProps !== false;

    for (const mesh of this.shadowReceivers) {
      mesh.receiveShadow = shadowsEnabled;
    }
    for (const mesh of this.shadowCasters) {
      mesh.castShadow = shadowsEnabled;
    }

    for (const entry of this.dynamicInstancedMeshes) {
      if (entry.secondary && !showSecondary) {
        entry.mesh.visible = false;
        entry.mesh.count = 0;
      } else {
        const nextCount = Math.max(1, Math.round(entry.fullCount * density));
        entry.mesh.visible = nextCount > 0;
        entry.mesh.count = nextCount;
      }
    }
  }

  getMaxLateral() {
    return MAX_LATERAL;
  }

  getTrackLength() {
    return this.trackLength;
  }

  /**
   * Amostragem O(1) Zero-Allocation de posição, tangente e vetor lateral para um parâmetro u em [0, 1).
   */
  sampleTrackPoint(u, lateralOffset = 0, outPos, outTan = null, outRight = null) {
    const samples = this.samples;
    const count = samples.length;
    const wrapped = ((u % 1) + 1) % 1;
    const fIdx = wrapped * count;
    const i0 = Math.floor(fIdx) % count;
    const i1 = (i0 + 1) % count;
    const t = fIdx - Math.floor(fIdx);

    const s0 = samples[i0];
    const s1 = samples[i1];

    const rx = s0.rx + (s1.rx - s0.rx) * t;
    const rz = s0.rz + (s1.rz - s0.rz) * t;
    const rLen = Math.hypot(rx, rz) || 1;
    const nrx = rx / rLen;
    const nrz = rz / rLen;

    const cx = s0.x + (s1.x - s0.x) * t;
    const cy = s0.y + (s1.y - s0.y) * t;
    const cz = s0.z + (s1.z - s0.z) * t;

    if (outPos) {
      outPos.set(cx + nrx * lateralOffset, cy, cz + nrz * lateralOffset);
    }
    if (outRight) {
      outRight.set(nrx, 0, nrz);
    }
    if (outTan) {
      const tx = s0.tx + (s1.tx - s0.tx) * t;
      const tz = s0.tz + (s1.tz - s0.tz) * t;
      const tLen = Math.hypot(tx, tz) || 1;
      outTan.set(tx / tLen, 0, tz / tLen);
    }
  }

  getStartTransform(slotIndex = 0, totalSlots = 1, updateLocalHint = true) {
    const safeSlot = Math.max(0, Math.min(7, Number(slotIndex) || 0));
    const row = Math.floor(safeSlot / 2);
    const colSide = totalSlots <= 1 ? 0 : safeSlot % 2 === 0 ? -1 : 1;
    const lateralOffset = colSide * 3.4;
    const spawnU = ((this.startU - 0.012 - row * 0.017) % 1 + 1) % 1;
    const frame = this._sampleFrameAt(spawnU);
    const rotationY = Math.atan2(-frame.flatTangent.x, -frame.flatTangent.z);

    if (updateLocalHint) {
      this._lastSampleIdx = Math.floor(spawnU * this.samples.length) % this.samples.length;
    }

    return {
      position: new THREE.Vector3(
        frame.point.x + frame.right.x * lateralOffset,
        frame.point.y,
        frame.point.z + frame.right.z * lateralOffset
      ),
      rotationY,
      tangent: frame.flatTangent.clone(),
      u: spawnU,
      slotIndex: safeSlot,
    };
  }

  /**
   * Calcula o progresso contínuo na corrida (lap + relU).
   * Corrige a largada (logo atrás da faixa) para valor negativo em relU,
   * evitando que quem não cruzou a largada apareça falsamente com 99% da volta.
   */
  computeRaceProgress(u, lap = 1, checkpointsSize = 0) {
    let relU = (((u - this.startU) % 1) + 1) % 1;
    if (checkpointsSize === 0 && relU > 0.85) {
      relU -= 1;
    }
    return lap + relU;
  }

  _projectOnSegment(posX, posZ, s0, s1, out) {
    const abX = s1.x - s0.x;
    const abZ = s1.z - s0.z;
    const apX = posX - s0.x;
    const apZ = posZ - s0.z;
    const abLenSq = abX * abX + abZ * abZ || 1;
    let t = (apX * abX + apZ * abZ) / abLenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;

    const px = s0.x + abX * t;
    const py = s0.y + (s1.y - s0.y) * t;
    const pz = s0.z + abZ * t;
    const dx = posX - px;
    const dz = posZ - pz;

    const rightX = s0.rx + (s1.rx - s0.rx) * t;
    const rightZ = s0.rz + (s1.rz - s0.rz) * t;
    const rLen = Math.hypot(rightX, rightZ) || 1;
    const rx = rightX / rLen;
    const rz = rightZ / rLen;

    const tanX = s0.tx + (s1.tx - s0.tx) * t;
    const tanZ = s0.tz + (s1.tz - s0.tz) * t;
    const tLen = Math.hypot(tanX, tanZ) || 1;

    let uDiff = s1.u - s0.u;
    if (uDiff < -0.5) uDiff += 1;
    const u = ((s0.u + uDiff * t) % 1 + 1) % 1;

    out.u = u;
    out.distSq = dx * dx + dz * dz;
    out.groundY = py;
    out.lateralOffset = dx * rx + dz * rz;
    out.centerX = px;
    out.centerZ = pz;
    out.rightX = rx;
    out.rightZ = rz;
    out.tanX = tanX / tLen;
    out.tanZ = tanZ / tLen;
    return out;
  }

  findClosestPoint(position, hintIdx = this._lastSampleIdx) {
    const samples = this.samples;
    const count = samples.length;
    const posX = position.x;
    const posZ = position.z;

    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0 && hintIdx < count) {
      for (let offset = -LOCAL_SEARCH_RADIUS; offset <= LOCAL_SEARCH_RADIUS; offset += 1) {
        const idx = (hintIdx + offset + count) % count;
        const s = samples[idx];
        const dx = posX - s.x;
        const dz = posZ - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > TELEPORT_FALLBACK_DIST_SQ) {
      bestDistSq = Infinity;
      for (let i = 0; i < count; i += 1) {
        const s = samples[i];
        const dx = posX - s.x;
        const dz = posZ - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    this._lastSampleIdx = bestIdx;

    const prevSample = samples[(bestIdx - 1 + count) % count];
    const currSample = samples[bestIdx];
    const nextSample = samples[(bestIdx + 1) % count];

    const segA = this._projectOnSegment(posX, posZ, prevSample, currSample, this._segA);
    const segB = this._projectOnSegment(posX, posZ, currSample, nextSample, this._segB);
    const chosen = segA.distSq <= segB.distSq ? segA : segB;
    chosen.sampleIdx = bestIdx;
    return chosen;
  }

  constrainToTrack(position, velocity) {
    const info = this.findClosestPoint(position);
    const absLat = Math.abs(info.lateralOffset);
    const out = this._constraintResult;

    out.groundY = info.groundY;
    out.u = info.u;
    out.sampleIdx = info.sampleIdx;

    if (absLat <= MAX_LATERAL) {
      out.hitWall = false;
      out.side = 0;
      out.lateralOffset = info.lateralOffset;
      return out;
    }

    const side = Math.sign(info.lateralOffset) || 1;
    position.x = info.centerX + info.rightX * side * MAX_LATERAL;
    position.z = info.centerZ + info.rightZ * side * MAX_LATERAL;

    if (velocity) {
      const outX = info.rightX * side;
      const outZ = info.rightZ * side;
      const outwardDot = velocity.x * outX + velocity.z * outZ;
      if (outwardDot > 0) {
        velocity.x -= outX * outwardDot;
        velocity.z -= outZ * outwardDot;
      }
      velocity.x *= 0.94;
      velocity.z *= 0.94;
    }

    out.hitWall = true;
    out.side = side;
    out.lateralOffset = side * MAX_LATERAL;
    return out;
  }

  checkSpecialZones(position, lapTracker, precomputedConstraint = null) {
    let u;
    let groundY;
    let lateralOffset;

    if (precomputedConstraint) {
      u = precomputedConstraint.u;
      groundY = precomputedConstraint.groundY;
      lateralOffset = precomputedConstraint.lateralOffset;
    } else {
      const info = this.findClosestPoint(position);
      u = info.u;
      groundY = info.groundY;
      lateralOffset = info.lateralOffset;
    }

    let onBoostPad = false;
    let onRamp = false;
    let rampLaunch = false;
    let lapCompleted = false;

    for (let i = 0; i < this.boostZones.length; i += 1) {
      const pad = this.boostZones[i];
      if (
        u >= pad.uStart &&
        u <= pad.uEnd &&
        Math.abs(lateralOffset - pad.lateralCenter) <= pad.halfWidth
      ) {
        onBoostPad = true;
        break;
      }
    }

    if (
      u >= this.rampZone.uStart &&
      u <= this.rampZone.uEnd &&
      Math.abs(lateralOffset) <= this.rampZone.halfWidth
    ) {
      const rampT = (u - this.rampZone.uStart) / (this.rampZone.uEnd - this.rampZone.uStart);
      onRamp = true;
      groundY += Math.pow(rampT, 1.15) * this.rampZone.height;
      if (rampT >= 0.78) {
        rampLaunch = true;
      }
    }

    if (lapTracker) {
      const prevU = lapTracker.lastU;
      if (u >= 0.25 && u <= 0.42) lapTracker.checkpoints.add(1);
      if (u >= 0.50 && u <= 0.67 && lapTracker.checkpoints.has(1)) {
        lapTracker.checkpoints.add(2);
      }
      if (u >= 0.74 && u <= 0.92 && lapTracker.checkpoints.has(2)) {
        lapTracker.checkpoints.add(3);
      }

      const crossedFinish =
        lapTracker.checkpoints.size >= 3 &&
        ((prevU < this.startU && u >= this.startU && u - prevU < 0.25) ||
          (prevU > 0.85 && u < 0.2 && u >= this.startU));

      if (crossedFinish) {
        lapTracker.checkpoints.clear();
        lapCompleted = true;
      }
      lapTracker.lastU = u;
    }

    const out = this._zonesResult;
    out.u = u;
    out.groundY = groundY;
    out.onBoostPad = onBoostPad;
    out.onRamp = onRamp;
    out.rampLaunch = rampLaunch;
    out.lapCompleted = lapCompleted;
    return out;
  }

  update(dt) {
    for (let i = 0; i < this.animatedTextures.length; i += 1) {
      const item = this.animatedTextures[i];
      item.texture.offset.y = (item.texture.offset.y - dt * item.speed) % 1;
    }
  }

  dispose() {
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
  }
}
