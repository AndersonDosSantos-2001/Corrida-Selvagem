import * as THREE from 'three';
import { mergeColoredParts } from './geometryUtils.js';
import { createHazardCrateTexture } from './ItemSystem.js';

function createDriverBadgeTexture(emoji, name) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(5, 13, 10, 0.72)';
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 48, 24);
  ctx.fill();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = `${emoji || '🏁'} ${(name || 'Piloto').slice(0, 11)}`;
  ctx.fillText(label, 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createBlobShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(4, 10, 8, 0.62)');
  grad.addColorStop(0.55, 'rgba(4, 10, 8, 0.34)');
  grad.addColorStop(1, 'rgba(4, 10, 8, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Cache compartilhado de Blob Shadow e efeitos de itens (Escudo, TNT, Máscara) entre todos os karts
const sharedBlobShadow = {
  geometry: null,
  texture: null,
  shieldGeo: null,
  tntGeo: null,
  tntTex: null,
  maskGeo: null,
  refCount: 0,
};

function acquireSharedBlobShadow() {
  if (!sharedBlobShadow.geometry) {
    const geo = new THREE.PlaneGeometry(2.5, 3.35);
    geo.rotateX(-Math.PI / 2);
    sharedBlobShadow.geometry = geo;
  }
  if (!sharedBlobShadow.texture) {
    sharedBlobShadow.texture = createBlobShadowTexture();
  }
  if (!sharedBlobShadow.shieldGeo) {
    sharedBlobShadow.shieldGeo = new THREE.SphereGeometry(1.85, 12, 10);
  }
  if (!sharedBlobShadow.tntGeo) {
    sharedBlobShadow.tntGeo = new THREE.BoxGeometry(0.86, 0.86, 0.86);
  }
  if (!sharedBlobShadow.tntTex) {
    sharedBlobShadow.tntTex = createHazardCrateTexture('tnt');
  }
  if (!sharedBlobShadow.maskGeo) {
    const ring = new THREE.TorusGeometry(1.52, 0.14, 6, 16);
    ring.rotateX(Math.PI / 2);
    sharedBlobShadow.maskGeo = ring;
  }
  sharedBlobShadow.refCount += 1;
  return sharedBlobShadow;
}

function releaseSharedBlobShadow() {
  sharedBlobShadow.refCount = Math.max(0, sharedBlobShadow.refCount - 1);
  if (sharedBlobShadow.refCount === 0) {
    sharedBlobShadow.geometry?.dispose();
    sharedBlobShadow.texture?.dispose();
    sharedBlobShadow.shieldGeo?.dispose();
    sharedBlobShadow.tntGeo?.dispose();
    sharedBlobShadow.tntTex?.dispose();
    sharedBlobShadow.maskGeo?.dispose();
    sharedBlobShadow.geometry = null;
    sharedBlobShadow.texture = null;
    sharedBlobShadow.shieldGeo = null;
    sharedBlobShadow.tntGeo = null;
    sharedBlobShadow.tntTex = null;
    sharedBlobShadow.maskGeo = null;
  }
}

export class KartMesh {
  constructor({ animal, kart, playerName = 'Piloto', qualityConfig = null, isRemote = false }) {
    this.animal = animal;
    this.kart = kart;
    this.isRemote = Boolean(isRemote);
    this.wheelSegments = qualityConfig?.wheelSegments || 10;
    this.sphereSegments = qualityConfig?.sphereSegments || 8;
    this._blobReleased = false;

    this.group = new THREE.Group();
    this.kartRigGroup = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.kartRigGroup.add(this.chassisGroup);
    this.group.add(this.kartRigGroup);

    this.disposables = { geometries: [], materials: [], textures: [] };
    this.shadowCasters = [];
    this.frontWheelPivots = [];
    this.wheelMeshes = [];
    this.boostFlameGroup = null;
    this.outerFlameMat = null;
    this.innerFlameMat = null;
    this._lastFlameLevel = 0;
    this.driftSparksMesh = null;
    this.driftSparksMat = null;
    this._lastSparkState = 0;
    this.steeringWheel = null;
    this.blobShadowMesh = null;
    this.blobShadowMat = null;
    this.shieldMesh = null;
    this.shieldMat = null;
    this._lastShieldState = 0;
    this.tntHeadMesh = null;
    this.tntHeadBaseY = 2.65;
    this.maskAuraMesh = null;
    this.maskAuraMat = null;
    this.useRealShadows = Boolean(qualityConfig?.shadows);
    this.flameTime = 0;

    this._buildBlobShadow();
    this._buildMergedBodyAndDriver(playerName);
    this._buildWheels();
    this._buildBoostFlames();
    this._buildDriftSparks();
    this._buildItemStatusEffects();
    this.setRealShadowsEnabled(this.useRealShadows);
  }

  _track(type, resource) {
    this.disposables[type].push(resource);
    return resource;
  }

  _buildBlobShadow() {
    const shared = acquireSharedBlobShadow();
    this.blobShadowMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        map: shared.texture,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    this.blobShadowMesh = new THREE.Mesh(shared.geometry, this.blobShadowMat);
    this.blobShadowMesh.position.set(0, 0.05, -0.05);
    this.group.add(this.blobShadowMesh);
  }

  _buildMergedBodyAndDriver(playerName) {
    const kartColor = this.kart?.color || '#10b981';
    const animalColor = this.animal?.color || '#f97316';
    const segS = this.sphereSegments;
    const tempGeos = [];
    const mk = (geo) => {
      tempGeos.push(geo);
      return geo;
    };

    // 1. Chassi pintado (1 draw call com MeshPhongMaterial para brilho arcade leve)
    const paintedParts = [
      { geometry: mk(new THREE.BoxGeometry(1.48, 0.38, 2.35)), x: 0, y: 0.5, z: 0.05, color: kartColor },
      { geometry: mk(new THREE.BoxGeometry(1.05, 0.3, 0.85)), x: 0, y: 0.48, z: -1.25, rx: 0.12, color: kartColor },
      { geometry: mk(new THREE.BoxGeometry(0.32, 0.32, 1.35)), x: -0.85, y: 0.45, z: 0.02, color: kartColor },
      { geometry: mk(new THREE.BoxGeometry(0.32, 0.32, 1.35)), x: 0.85, y: 0.45, z: 0.02, color: kartColor },
    ];
    const paintedGeo = this._track('geometries', mergeColoredParts(paintedParts));
    const paintedMat = this._track(
      'materials',
      new THREE.MeshPhongMaterial({
        vertexColors: true,
        shininess: 36,
        specular: 0x333333,
      })
    );
    const paintedMesh = new THREE.Mesh(paintedGeo, paintedMat);
    this.shadowCasters.push(paintedMesh);
    this.chassisGroup.add(paintedMesh);

    // 2. Detalhes do kart + escapamentos + piloto animal mesclados em 1 único MeshLambertMaterial (1 draw call)
    const detailParts = [
      // Faixa central + aerofólio
      { geometry: mk(new THREE.BoxGeometry(0.28, 0.04, 1.15)), x: 0, y: 0.68, z: -1.0, rx: 0.12, color: 0xfbbf24 },
      { geometry: mk(new THREE.BoxGeometry(1.56, 0.1, 0.36)), x: 0, y: 1.12, z: 1.12, rx: 0.14, color: 0xfbbf24 },
      // Para-choques, banco, encosto, coluna e hastes do aerofólio
      { geometry: mk(new THREE.BoxGeometry(1.68, 0.24, 0.28)), x: 0, y: 0.38, z: -1.66, color: 0x111827 },
      { geometry: mk(new THREE.BoxGeometry(1.52, 0.22, 0.22)), x: 0, y: 0.4, z: 1.28, color: 0x111827 },
      { geometry: mk(new THREE.BoxGeometry(0.92, 0.2, 0.82)), x: 0, y: 0.72, z: 0.25, color: 0x1e293b },
      { geometry: mk(new THREE.BoxGeometry(0.92, 0.65, 0.18)), x: 0, y: 1.02, z: 0.64, rx: -0.18, color: 0x1e293b },
      { geometry: mk(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 6)), x: 0, y: 0.86, z: -0.58, rx: 0.55, color: 0x1e293b },
      { geometry: mk(new THREE.BoxGeometry(0.1, 0.48, 0.18)), x: -0.52, y: 0.88, z: 1.06, color: 0x1e293b },
      { geometry: mk(new THREE.BoxGeometry(0.1, 0.48, 0.18)), x: 0.52, y: 0.88, z: 1.06, color: 0x1e293b },
      // Dois escapamentos traseiros
      { geometry: mk(new THREE.CylinderGeometry(0.11, 0.14, 0.68, 7)), x: -0.42, y: 0.76, z: 1.12, rx: Math.PI / 2 - 0.32, rz: 0.14, color: 0x94a3b8 },
      { geometry: mk(new THREE.CylinderGeometry(0.11, 0.14, 0.68, 7)), x: 0.42, y: 0.76, z: 1.12, rx: Math.PI / 2 - 0.32, rz: -0.14, color: 0x94a3b8 },
    ];

    // Piloto animal estilizado (base y = 0.82, z = 0.2)
    const driverBaseY = 0.82;
    const driverBaseZ = 0.2;
    const isGiraffe = this.animal?.id === 'girafa';
    const headY = driverBaseY + (isGiraffe ? 0.98 : 0.8);

    detailParts.push({
      geometry: mk(new THREE.CylinderGeometry(0.32, 0.38, 0.58, 7)),
      x: 0,
      y: driverBaseY + 0.28,
      z: driverBaseZ,
      color: 0x0f172a,
    });

    if (isGiraffe) {
      detailParts.push({
        geometry: mk(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 6)),
        x: 0,
        y: driverBaseY + 0.64,
        z: driverBaseZ,
        color: animalColor,
      });
    }

    detailParts.push(
      {
        geometry: mk(new THREE.SphereGeometry(0.34, segS, Math.max(5, segS - 2))),
        x: 0,
        y: headY,
        z: driverBaseZ - 0.02,
        color: animalColor,
      },
      {
        geometry: mk(new THREE.SphereGeometry(0.16, 6, 5)),
        x: 0,
        y: headY - 0.07,
        z: driverBaseZ - 0.28,
        sx: 1.15,
        sy: 0.82,
        sz: 0.9,
        color: 0xfde68a,
      },
      {
        geometry: mk(new THREE.SphereGeometry(0.055, 5, 5)),
        x: -0.14,
        y: headY + 0.08,
        z: driverBaseZ - 0.29,
        color: 0x09090b,
      },
      {
        geometry: mk(new THREE.SphereGeometry(0.055, 5, 5)),
        x: 0.14,
        y: headY + 0.08,
        z: driverBaseZ - 0.29,
        color: 0x09090b,
      }
    );

    const id = this.animal?.id;
    if (id === 'leao') {
      detailParts.push({
        geometry: mk(new THREE.TorusGeometry(0.34, 0.13, 6, 10)),
        x: 0,
        y: headY,
        z: driverBaseZ + 0.03,
        color: 0xb45309,
      });
    } else if (id === 'rinoceronte') {
      detailParts.push({
        geometry: mk(new THREE.ConeGeometry(0.09, 0.34, 6)),
        x: 0,
        y: headY + 0.06,
        z: driverBaseZ - 0.44,
        rx: -0.7,
        color: 0xffffff,
      });
    } else if (id === 'onca-pintada' || id === 'zebra') {
      const earColor = id === 'zebra' ? 0xffffff : animalColor;
      for (const side of [-1, 1]) {
        detailParts.push({
          geometry: mk(new THREE.ConeGeometry(0.11, 0.24, 5)),
          x: side * 0.22,
          y: headY + 0.32,
          z: driverBaseZ,
          rz: side * -0.28,
          color: earColor,
        });
      }
      if (id === 'zebra') {
        detailParts.push({
          geometry: mk(new THREE.BoxGeometry(0.08, 0.22, 0.36)),
          x: 0,
          y: headY + 0.32,
          z: driverBaseZ + 0.04,
          color: 0x09090b,
        });
      }
    } else if (id === 'girafa') {
      for (const side of [-1, 1]) {
        detailParts.push({
          geometry: mk(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 5)),
          x: side * 0.12,
          y: headY + 0.34,
          z: driverBaseZ,
          color: 0x92400e,
        });
      }
    } else {
      const earRadius = id === 'chimpanze' ? 0.14 : 0.11;
      for (const side of [-1, 1]) {
        detailParts.push({
          geometry: mk(new THREE.SphereGeometry(earRadius, 6, 5)),
          x: side * (id === 'chimpanze' ? 0.35 : 0.26),
          y: headY + (id === 'urso-pardo' ? 0.24 : 0.06),
          z: driverBaseZ + 0.02,
          color: animalColor,
        });
      }
    }

    const detailsGeo = this._track('geometries', mergeColoredParts(detailParts));
    const detailsMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    const detailsMesh = new THREE.Mesh(detailsGeo, detailsMat);
    this.shadowCasters.push(detailsMesh);
    this.chassisGroup.add(detailsMesh);

    // 3. Volante animado (1 draw call)
    const steerWheelGeo = this._track('geometries', new THREE.TorusGeometry(0.24, 0.055, 6, 12));
    const steerWheelMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    this.steeringWheel = new THREE.Mesh(steerWheelGeo, steerWheelMat);
    this.steeringWheel.position.set(0, 1.1, -0.38);
    this.steeringWheel.rotation.x = 0.55;
    this.chassisGroup.add(this.steeringWheel);

    // 4. Placa flutuante discreta acima do piloto (1 draw call)
    const badgeTex = this._track(
      'textures',
      createDriverBadgeTexture(this.animal?.emoji, playerName)
    );
    const badgeMat = this._track(
      'materials',
      new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false })
    );
    const badge = new THREE.Sprite(badgeMat);
    badge.position.set(0, headY + 0.78, driverBaseZ);
    badge.scale.set(2.05, 0.52, 1);
    this.chassisGroup.add(badge);

    tempGeos.forEach((g) => g.dispose());
  }

  _buildWheels() {
    // Mescla pneu+calota+raio em cada dianteira (2 DC) e une o par traseiro num único eixo (1 DC)
    const seg = this.wheelSegments;
    const wheelMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );

    const buildFrontWheelGeo = (radius, width, spokeScale) => {
      const tireGeo = new THREE.CylinderGeometry(radius, radius, width, seg);
      tireGeo.rotateZ(Math.PI / 2);
      const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, Math.max(6, seg - 2));
      rimGeo.rotateZ(Math.PI / 2);
      const spokeGeo = new THREE.BoxGeometry(0.38 * spokeScale, 0.09, width + 0.05);
      spokeGeo.rotateY(Math.PI / 2);

      const merged = mergeColoredParts([
        { geometry: tireGeo, color: 0x18181b },
        { geometry: rimGeo, color: 0xe2e8f0 },
        { geometry: spokeGeo, color: 0xf59e0b },
      ]);
      tireGeo.dispose();
      rimGeo.dispose();
      spokeGeo.dispose();
      return this._track('geometries', merged);
    };

    const buildRearAxleGeo = (radius, width, spokeScale) => {
      const tireGeo = new THREE.CylinderGeometry(radius, radius, width, seg);
      tireGeo.rotateZ(Math.PI / 2);
      const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, Math.max(6, seg - 2));
      rimGeo.rotateZ(Math.PI / 2);
      const spokeGeo = new THREE.BoxGeometry(0.38 * spokeScale, 0.09, width + 0.05);
      spokeGeo.rotateY(Math.PI / 2);

      const merged = mergeColoredParts([
        { geometry: tireGeo, x: -1.04, y: 0, z: 0, color: 0x18181b },
        { geometry: rimGeo, x: -1.04, y: 0, z: 0, color: 0xe2e8f0 },
        { geometry: spokeGeo, x: -1.04, y: 0, z: 0, color: 0xf59e0b },
        { geometry: tireGeo, x: 1.04, y: 0, z: 0, color: 0x18181b },
        { geometry: rimGeo, x: 1.04, y: 0, z: 0, color: 0xe2e8f0 },
        { geometry: spokeGeo, x: 1.04, y: 0, z: 0, color: 0xf59e0b },
      ]);
      tireGeo.dispose();
      rimGeo.dispose();
      spokeGeo.dispose();
      return this._track('geometries', merged);
    };

    const frontWheelGeo = buildFrontWheelGeo(0.36, 0.32, 0.78);
    const rearAxleGeo = buildRearAxleGeo(0.42, 0.42, 1.0);

    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.98, 0.36, -1.02);

      const wheelMesh = new THREE.Mesh(frontWheelGeo, wheelMat);
      this.shadowCasters.push(wheelMesh);
      pivot.add(wheelMesh);
      this.kartRigGroup.add(pivot);

      this.wheelMeshes.push({ mesh: wheelMesh, radius: 0.36 });
      this.frontWheelPivots.push(pivot);
    }

    const rearAxleMesh = new THREE.Mesh(rearAxleGeo, wheelMat);
    rearAxleMesh.position.set(0, 0.42, 0.88);
    this.shadowCasters.push(rearAxleMesh);
    this.kartRigGroup.add(rearAxleMesh);
    this.wheelMeshes.push({ mesh: rearAxleMesh, radius: 0.42 });
  }

  _buildBoostFlames() {
    // 2 camadas pré-alocadas (externa e interna) com cor dinâmica por nível (1=Laranja, 2=Dourado, 3=Fogo Azul)
    const outerGeo = new THREE.ConeGeometry(0.21, 1.05, 6);
    outerGeo.rotateX(Math.PI / 2);
    outerGeo.translate(0, 0, 0.52);

    const innerGeo = new THREE.ConeGeometry(0.11, 0.65, 6);
    innerGeo.rotateX(Math.PI / 2);
    innerGeo.translate(0, 0, 0.32);

    const mergedOuterGeo = this._track(
      'geometries',
      mergeColoredParts([
        { geometry: outerGeo, x: -0.46, y: 0, z: 0, rx: 0.25, color: 0xffffff },
        { geometry: outerGeo, x: 0.46, y: 0, z: 0, rx: 0.25, color: 0xffffff },
      ])
    );
    const mergedInnerGeo = this._track(
      'geometries',
      mergeColoredParts([
        { geometry: innerGeo, x: -0.46, y: 0, z: 0, rx: 0.25, color: 0xffffff },
        { geometry: innerGeo, x: 0.46, y: 0, z: 0, rx: 0.25, color: 0xffffff },
      ])
    );
    outerGeo.dispose();
    innerGeo.dispose();

    this.outerFlameMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.88,
      })
    );
    this.innerFlameMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.95,
      })
    );

    this.boostFlameGroup = new THREE.Group();
    this.boostFlameGroup.position.set(0, 0.86, 1.46);
    this.boostFlameGroup.visible = false;
    this.boostFlameGroup.add(
      new THREE.Mesh(mergedOuterGeo, this.outerFlameMat),
      new THREE.Mesh(mergedInnerGeo, this.innerFlameMat)
    );
    this.chassisGroup.add(this.boostFlameGroup);
  }

  _buildDriftSparks() {
    // 6 faíscas low-poly mescladas em 1 único Mesh sob os pneus traseiros (Zero-Allocation)
    const shardGeo = new THREE.ConeGeometry(0.08, 0.56, 4);
    shardGeo.rotateX(Math.PI / 2);

    const parts = [
      // Pneu traseiro esquerdo
      { geometry: shardGeo, x: -1.04, y: 0.22, z: 1.24, rx: -0.22, ry: -0.22, color: 0xffffff },
      { geometry: shardGeo, x: -0.92, y: 0.3, z: 1.32, rx: -0.36, ry: -0.05, sz: 0.85, color: 0xffffff },
      { geometry: shardGeo, x: -1.16, y: 0.16, z: 1.18, rx: -0.1, ry: -0.38, sz: 0.75, color: 0xffffff },
      // Pneu traseiro direito
      { geometry: shardGeo, x: 1.04, y: 0.22, z: 1.24, rx: -0.22, ry: 0.22, color: 0xffffff },
      { geometry: shardGeo, x: 0.92, y: 0.3, z: 1.32, rx: -0.36, ry: 0.05, sz: 0.85, color: 0xffffff },
      { geometry: shardGeo, x: 1.16, y: 0.16, z: 1.18, rx: -0.1, ry: 0.38, sz: 0.75, color: 0xffffff },
    ];

    const sparksGeo = this._track('geometries', mergeColoredParts(parts));
    shardGeo.dispose();

    this.driftSparksMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.driftSparksMesh = new THREE.Mesh(sparksGeo, this.driftSparksMat);
    this.driftSparksMesh.visible = false;
    this.chassisGroup.add(this.driftSparksMesh);
  }

  _buildItemStatusEffects() {
    // Pré-alocados com .visible = false (0 Draw Calls quando inativos, Zero-Allocation)
    this.shieldMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.shieldMesh = new THREE.Mesh(sharedBlobShadow.shieldGeo, this.shieldMat);
    this.shieldMesh.position.set(0, 0.95, 0.05);
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    const tntHeadMat = this._track(
      'materials',
      new THREE.MeshLambertMaterial({
        map: sharedBlobShadow.tntTex,
        emissive: 0x991b1b,
        emissiveIntensity: 0.35,
      })
    );
    this.tntHeadMesh = new THREE.Mesh(sharedBlobShadow.tntGeo, tntHeadMat);
    this.tntHeadBaseY = this.animal?.id === 'girafa' ? 2.85 : 2.55;
    this.tntHeadMesh.position.set(0, this.tntHeadBaseY, 0.2);
    this.tntHeadMesh.visible = false;
    this.chassisGroup.add(this.tntHeadMesh);

    this.maskAuraMat = this._track(
      'materials',
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.maskAuraMesh = new THREE.Mesh(sharedBlobShadow.maskGeo, this.maskAuraMat);
    this.maskAuraMesh.position.set(0, 0.72, 0.05);
    this.maskAuraMesh.visible = false;
    this.group.add(this.maskAuraMesh);
  }

  setRealShadowsEnabled(enabled) {
    this.useRealShadows = Boolean(enabled);
    for (let i = 0; i < this.shadowCasters.length; i += 1) {
      this.shadowCasters[i].castShadow = this.useRealShadows;
    }
    if (this.blobShadowMesh) {
      this.blobShadowMesh.visible = !this.useRealShadows;
    }
  }

  updateVisuals({
    speed,
    steerInput,
    bodyRoll,
    pitch,
    isBoosting,
    boostLevel = 0,
    driftVisualAngle = 0,
    driftSparkState = 0,
    spinVisualAngle = 0,
    shieldState = 0,
    hasMask = false,
    hasTnt = false,
    tntTimer = 0,
    airHeight = 0,
    dt,
  }) {
    // Rotação Y de derrapagem + giro 360° no kartRigGroup (chassi + piloto + 4 rodas giram juntos!)
    this.kartRigGroup.rotation.y = driftVisualAngle + spinVisualAngle;
    // Balanço natural da suspensão sobre as rodas permanece no chassisGroup
    this.chassisGroup.rotation.y = 0;
    this.chassisGroup.rotation.z = bodyRoll;
    this.chassisGroup.rotation.x = pitch;

    // Durante o Power Slide, as rodas dianteiras fazem leve contra-esterço realista
    const absDrift = Math.abs(driftVisualAngle);
    const driftBlend = absDrift > 0.02 ? Math.min(1, absDrift / 0.28) : 0;
    const rawWheelAngle =
      steerInput * (0.42 - 0.1 * driftBlend) -
      Math.sign(driftVisualAngle) * 0.3 * driftBlend;
    const wheelSteerAngle = Math.max(-0.52, Math.min(0.52, rawWheelAngle));
    for (let i = 0; i < this.frontWheelPivots.length; i += 1) {
      this.frontWheelPivots[i].rotation.y = wheelSteerAngle;
    }
    if (this.steeringWheel) {
      this.steeringWheel.rotation.z = steerInput * 0.55;
    }

    for (let i = 0; i < this.wheelMeshes.length; i += 1) {
      const wheel = this.wheelMeshes[i];
      wheel.mesh.rotation.x -= (speed * dt) / wheel.radius;
    }

    this.flameTime += dt * 34;

    // Chamas dinâmicas nos escapamentos por nível (1 = Laranja, 2 = Dourado, 3 = Fogo Azul)
    const effectiveLevel = boostLevel > 0 ? boostLevel : isBoosting ? 1 : 0;
    if (this.boostFlameGroup) {
      const showFlame = effectiveLevel > 0;
      this.boostFlameGroup.visible = showFlame;
      if (showFlame) {
        if (this._lastFlameLevel !== effectiveLevel) {
          this._lastFlameLevel = effectiveLevel;
          if (effectiveLevel >= 3) {
            this.outerFlameMat.color.setHex(0x38bdf8);
            this.innerFlameMat.color.setHex(0xe0f2fe);
          } else if (effectiveLevel === 2) {
            this.outerFlameMat.color.setHex(0xf59e0b);
            this.innerFlameMat.color.setHex(0xffffff);
          } else {
            this.outerFlameMat.color.setHex(0xf97316);
            this.innerFlameMat.color.setHex(0xfef08a);
          }
        }
        const flicker = 0.85 + Math.sin(this.flameTime) * 0.25;
        const xyScale = effectiveLevel >= 3 ? 1.28 : effectiveLevel === 2 ? 1.12 : 1.0;
        const zScale = effectiveLevel >= 3 ? 1.58 : effectiveLevel === 2 ? 1.3 : 1.08;
        this.boostFlameGroup.scale.set(xyScale, xyScale, flicker * zScale);
      }
    }

    // Faíscas nas rodas traseiras durante o Power Slide (1=Amarelo, 2=Laranja BOM, 3=Vermelho PERFEITO)
    if (this.driftSparksMesh) {
      const showSparks = driftSparkState > 0;
      this.driftSparksMesh.visible = showSparks;
      if (showSparks) {
        if (this._lastSparkState !== driftSparkState) {
          this._lastSparkState = driftSparkState;
          if (driftSparkState >= 3) {
            this.driftSparksMat.color.setHex(0xef4444);
          } else if (driftSparkState === 2) {
            this.driftSparksMat.color.setHex(0xf97316);
          } else {
            this.driftSparksMat.color.setHex(0xfef08a);
          }
        }
        const pulse = 0.82 + Math.abs(Math.sin(this.flameTime * 1.35)) * 0.45;
        const tierBoost = driftSparkState >= 3 ? 1.3 : driftSparkState === 2 ? 1.1 : 0.9;
        this.driftSparksMesh.scale.set(tierBoost, tierBoost, pulse * tierBoost);
      }
    }

    // Visuais de itens (Escudo Totem, TNT na cabeça, Aura da Máscara da Selva)
    if (this.shieldMesh) {
      const showShield = shieldState > 0;
      this.shieldMesh.visible = showShield;
      if (showShield) {
        if (this._lastShieldState !== shieldState) {
          this._lastShieldState = shieldState;
          this.shieldMat.color.setHex(shieldState >= 2 ? 0xfbbf24 : 0x34d399);
        }
        const s = 1 + Math.sin(this.flameTime * 0.35) * 0.04;
        this.shieldMesh.scale.set(s, s, s);
        this.shieldMesh.rotation.y += dt * 2.1;
      }
    }

    if (this.tntHeadMesh) {
      this.tntHeadMesh.visible = Boolean(hasTnt);
      if (hasTnt) {
        const urgency = tntTimer > 0 ? Math.max(1, 3.2 - tntTimer) : 2.0;
        const pulse = 1 + Math.abs(Math.sin(this.flameTime * 0.25 * urgency)) * 0.22;
        this.tntHeadMesh.scale.set(pulse, pulse, pulse);
        this.tntHeadMesh.position.y =
          this.tntHeadBaseY + Math.abs(Math.sin(this.flameTime * 0.2 * urgency)) * 0.22;
        this.tntHeadMesh.rotation.y += dt * 4.5;
      }
    }

    if (this.maskAuraMesh) {
      this.maskAuraMesh.visible = Boolean(hasMask);
      if (hasMask) {
        const hue = (this.flameTime * 0.04) % 1;
        this.maskAuraMat.color.setHSL(hue, 0.95, 0.58);
        this.maskAuraMesh.rotation.y += dt * 7.5;
        const ringPulse = 1 + Math.sin(this.flameTime * 0.5) * 0.08;
        this.maskAuraMesh.scale.set(ringPulse, 1, ringPulse);
      }
    }

    // Atualiza Blob Shadow acompanhando o chão e encolhendo/desvanecendo durante saltos
    if (this.blobShadowMesh && !this.useRealShadows) {
      const clampedAir = airHeight > 0 ? airHeight : 0;
      this.blobShadowMesh.position.y = -clampedAir + 0.05;
      const scale = Math.max(0.45, 1 - clampedAir * 0.085);
      this.blobShadowMesh.scale.set(scale, 1, scale);
      this.blobShadowMat.opacity = Math.max(0.16, 0.72 - clampedAir * 0.11);
    }
  }

  dispose() {
    this.disposables.geometries.forEach((g) => g.dispose());
    this.disposables.materials.forEach((m) => m.dispose());
    this.disposables.textures.forEach((t) => t.dispose());
    if (!this._blobReleased) {
      this._blobReleased = true;
      releaseSharedBlobShadow();
    }
  }
}
