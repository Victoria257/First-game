import * as THREE from 'three';
import type { TimeOfDay } from '../types/sim';
import { RoadNetwork, ROAD_HALF_WIDTH } from './roadSystem';
import type { RoadTextures } from './textures';
import { createTrafficVehicle, type TrafficVehicleKind } from './vehicleModels';

function createSkyReflectionEnv(
  renderer: THREE.WebGLRenderer,
  tod: TimeOfDay,
): THREE.Texture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (tod === 'day') {
    grad.addColorStop(0.0, '#1e4e8c');
    grad.addColorStop(0.28, '#5ea1e0');
    grad.addColorStop(0.47, '#dbeafe');
    grad.addColorStop(0.505, '#ffffff');
    grad.addColorStop(0.53, '#475569');
    grad.addColorStop(0.7, '#262930');
    grad.addColorStop(1.0, '#111318');
  } else if (tod === 'sunset') {
    grad.addColorStop(0.0, '#1e294b');
    grad.addColorStop(0.3, '#6d4c7d');
    grad.addColorStop(0.47, '#f97316');
    grad.addColorStop(0.505, '#fef08a');
    grad.addColorStop(0.54, '#3f3038');
    grad.addColorStop(0.75, '#1e1922');
    grad.addColorStop(1.0, '#0f0d12');
  } else {
    grad.addColorStop(0.0, '#050814');
    grad.addColorStop(0.34, '#0f172a');
    grad.addColorStop(0.48, '#334155');
    grad.addColorStop(0.505, '#94a3b8');
    grad.addColorStop(0.54, '#18181b');
    grad.addColorStop(1.0, '#070709');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Studio-crisp sun & overhead specular highlights for metallic clearcoat reflection lines
  const sunX = tod === 'sunset' ? w * 0.25 : w * 0.72;
  const sunY = tod === 'sunset' ? h * 0.45 : h * 0.26;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 64);
  sunGlow.addColorStop(
    0,
    tod === 'night' ? 'rgba(186,210,255,0.75)' : 'rgba(255,252,240,1.0)',
  );
  sunGlow.addColorStop(
    0.35,
    tod === 'sunset' ? 'rgba(253,186,116,0.55)' : 'rgba(255,255,255,0.45)',
  );
  sunGlow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  if (tod === 'night') {
    // Crisp city-light specular streaks along horizon
    ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
    for (let x = 24; x < w; x += 58) {
      ctx.fillRect(x, h * 0.49, 10, 4);
    }
  }

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromEquirectangular(eqTex).texture;
  eqTex.dispose();
  pmrem.dispose();
  return envTex;
}

export interface TrafficLightVisual {
  nodeId: number;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

export type WorldObstacle =
  | { kind: 'circle'; x: number; z: number; radius: number; label: string }
  | {
      kind: 'box';
      x: number;
      z: number;
      halfW: number;
      halfD: number;
      cos: number;
      sin: number;
      label: string;
    };

export interface WorldEnvironment {
  trafficLightVisuals: TrafficLightVisual[];
  obstacles: WorldObstacle[];
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  lampBulbsMat: THREE.MeshStandardMaterial;
  trainWorldPos: THREE.Vector3;
  setTimeOfDay: (tod: TimeOfDay) => void;
  updateTrafficLightMeshes: () => void;
  updateRailwayMeshes: () => void;
  dispose: () => void;
}

function buildRoadRibbon(road: RoadNetwork, textures: RoadTextures): THREE.Mesh {
  const N = road.samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const cityIndices: number[] = [];
  const cityBreakIndices: number[] = [];
  const cityOpenIndices: number[] = [];
  const highwayIndices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const sample = road.samples[i % N];
    const pL = sample.pos.clone().addScaledVector(sample.right, -ROAD_HALF_WIDTH);
    const pR = sample.pos.clone().addScaledVector(sample.right, ROAD_HALF_WIDTH);

    positions.push(pL.x, pL.y + 0.1, pL.z);
    positions.push(pR.x, pR.y + 0.1, pR.z);
    normals.push(0, 1, 0, 0, 1, 0);

    const vCoord = (i / N) * (road.totalLength / 14);
    uvs.push(0, vCoord, 1, vCoord);
  }

  for (let i = 0; i < N; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    const samp = road.samples[i];
    let target = highwayIndices;
    if (road.trackId === 'city_highway' && samp.zone === 'city') {
      if (road.isIntersectionCoreAtS(samp.s)) {
        target = cityOpenIndices;
      } else if (road.isDoubleSolidExemptAtS(samp.s)) {
        target = cityBreakIndices;
      } else {
        target = cityIndices;
      }
    }
    target.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  const combinedIndices = [
    ...cityIndices,
    ...cityBreakIndices,
    ...cityOpenIndices,
    ...highwayIndices,
  ];
  geo.setIndex(combinedIndices);

  let offset = 0;
  geo.addGroup(offset, cityIndices.length, 0);
  offset += cityIndices.length;
  geo.addGroup(offset, cityBreakIndices.length, 1);
  offset += cityBreakIndices.length;
  geo.addGroup(offset, cityOpenIndices.length, 2);
  offset += cityOpenIndices.length;
  geo.addGroup(offset, highwayIndices.length, 3);

  const cityMat = new THREE.MeshStandardMaterial({
    map: road.trackId === 'speed_circuit' ? textures.asphaltTrack : textures.asphaltCity,
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const cityBreakMat = new THREE.MeshStandardMaterial({
    map: road.trackId === 'speed_circuit' ? textures.asphaltTrack : textures.asphaltCityBreak,
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const cityOpenMat = new THREE.MeshStandardMaterial({
    map: road.trackId === 'speed_circuit' ? textures.asphaltTrack : textures.asphaltCityOpen,
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    map: road.trackId === 'speed_circuit' ? textures.asphaltTrack : textures.asphaltHighway,
    roughness: road.trackId === 'speed_circuit' ? 0.8 : 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geo, [cityMat, cityBreakMat, cityOpenMat, highwayMat]);
  mesh.receiveShadow = true;
  return mesh;
}

function buildHighwayShoulders(road: RoadNetwork): THREE.Mesh {
  const N = road.samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const innerOffset = ROAD_HALF_WIDTH;
  const outerOffset = ROAD_HALF_WIDTH + 3.2;

  const buildShoulderSide = (sideSign: number) => {
    const baseVertex = positions.length / 3;
    for (let i = 0; i <= N; i++) {
      const s = road.samples[i % N];
      const inner = s.pos.clone().addScaledVector(s.right, sideSign * innerOffset);
      const outer = s.pos.clone().addScaledVector(s.right, sideSign * outerOffset);
      positions.push(inner.x, inner.y + 0.05, inner.z);
      positions.push(outer.x, outer.y - 0.72, outer.z);
      normals.push(0, 1, 0, 0, 1, 0);
    }
    for (let i = 0; i < N; i++) {
      if (road.samples[i].zone !== 'countryside') continue;
      const a = baseVertex + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (sideSign > 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  };

  buildShoulderSide(1);
  buildShoulderSide(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildSidewalks(road: RoadNetwork, textures: RoadTextures): THREE.Mesh {
  const N = road.samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const innerOffset = ROAD_HALF_WIDTH;
  const outerOffset = ROAD_HALF_WIDTH + 3.2;

  const buildStrip = (sideSign: number) => {
    const baseVertex = positions.length / 3;
    for (let i = 0; i <= N; i++) {
      const s = road.samples[i % N];
      const inner = s.pos.clone().addScaledVector(s.right, sideSign * innerOffset);
      const outer = s.pos.clone().addScaledVector(s.right, sideSign * outerOffset);
      positions.push(inner.x, inner.y + 0.14, inner.z);
      positions.push(outer.x, outer.y + 0.14, outer.z);
      normals.push(0, 1, 0, 0, 1, 0);
      const v = (i / N) * (road.totalLength / 6);
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < N; i++) {
      if (road.samples[i].zone !== 'city') continue;

      let nearIntersection = false;
      for (const tl of road.trafficLights) {
        if (Math.abs(road.signedDeltaS(road.samples[i].s, tl.s)) < 11.5) {
          nearIntersection = true;
          break;
        }
      }
      if (nearIntersection) continue;

      // Leave sidewalk open at intersections / parallel merge on left side
      if (sideSign === -1 && road.isSecondaryJunctionOnLeftAtS(road.samples[i].s)) {
        continue;
      }

      // Leave sidewalk open at parking zones / garage / courtyard / dead-end on right side
      if (sideSign === 1 && road.getParkingZoneAtS(road.samples[i].s) !== null) {
        continue;
      }
      if (sideSign === 1) {
        const sc = road.getSideCorridorAtS(road.samples[i].s);
        if (sc !== null) {
          if (sc.kind === 'courtyard') {
            if (Math.abs(road.signedDeltaS(road.samples[i].s, sc.centerS)) < 6.0) {
              continue;
            }
          } else {
            continue;
          }
        }
      }

      const a = baseVertex + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (sideSign > 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  };

  buildStrip(1);
  buildStrip(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildTerrain(road: RoadNetwork, textures: RoadTextures): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1600, 1300, 200, 165);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 70;
    pos.setZ(i, z);
    pos.setY(i, road.groundHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.96,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function createBuilding(
  width: number,
  depth: number,
  height: number,
  facadeTex: THREE.CanvasTexture,
): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.78,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.65,
    metalness: 0.15,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), baseMat);
  body.position.y = height * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.4, depth + 0.5), trimMat);
  plinth.position.y = 0.7;
  group.add(plinth);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.5, depth + 0.6), trimMat);
  cornice.position.y = height + 0.25;
  group.add(cornice);

  const penthouse = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.52, 2.2, depth * 0.52),
    roofMat,
  );
  penthouse.position.y = height + 1.5;
  penthouse.castShadow = true;
  group.add(penthouse);

  return group;
}

function createTrafficLightPole(
  nodeId: number,
  pos: THREE.Vector3,
  tangent: THREE.Vector3,
  right: THREE.Vector3,
): { group: THREE.Group; visual: TrafficLightVisual } {
  const group = new THREE.Group();
  const polePos = pos.clone().addScaledVector(right, ROAD_HALF_WIDTH + 0.85);
  group.position.copy(polePos);

  const angle = Math.atan2(-tangent.x, -tangent.z);
  group.rotation.y = angle;

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    roughness: 0.35,
    metalness: 0.78,
  });

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 7.1, 12), steelMat);
  mast.position.y = 3.55;
  mast.castShadow = true;
  group.add(mast);

  // Extended cantilever arm reaching across both forward lanes
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6.4, 10), steelMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-3.1, 6.75, 0);
  group.add(arm);

  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 1.98, 0.46),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 }),
  );
  housing.position.set(-4.35, 5.9, 0);
  group.add(housing);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xef4444,
    emissiveIntensity: 0.05,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0x422006,
    emissive: 0xfacc15,
    emissiveIntensity: 0.05,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x052e16,
    emissive: 0x22c55e,
    emissiveIntensity: 1.5,
  });

  const lensGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.07, 18);
  lensGeo.rotateX(Math.PI / 2);

  const redLens = new THREE.Mesh(lensGeo, redMat);
  redLens.position.set(-4.35, 6.52, 0.24);
  const yellowLens = new THREE.Mesh(lensGeo, yellowMat);
  yellowLens.position.set(-4.35, 5.9, 0.24);
  const greenLens = new THREE.Mesh(lensGeo, greenMat);
  greenLens.position.set(-4.35, 5.28, 0.24);
  group.add(redLens, yellowLens, greenLens);

  const sideHousing = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 1.5, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 }),
  );
  sideHousing.position.set(0, 3.55, 0.22);
  group.add(sideHousing);

  const sLensGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16);
  sLensGeo.rotateX(Math.PI / 2);
  const sRed = new THREE.Mesh(sLensGeo, redMat);
  sRed.position.set(0, 4.02, 0.41);
  const sYel = new THREE.Mesh(sLensGeo, yellowMat);
  sYel.position.set(0, 3.55, 0.41);
  const sGrn = new THREE.Mesh(sLensGeo, greenMat);
  sGrn.position.set(0, 3.08, 0.41);
  group.add(sRed, sYel, sGrn);

  return {
    group,
    visual: { nodeId, redMat, yellowMat, greenMat },
  };
}

function createRoadSign(
  road: RoadNetwork,
  placement: RoadNetwork['signPlacements'][number],
  textures: RoadTextures,
): THREE.Group {
  const sample = road.getSampleAtS(placement.s);
  const group = new THREE.Group();
  const worldPos = sample.pos.clone().addScaledVector(sample.right, placement.d);
  group.position.copy(worldPos);

  const dir = placement.facingOpposite
    ? sample.tangent.clone().negate()
    : sample.tangent.clone();
  group.rotation.y = Math.atan2(-dir.x, -dir.z);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.78,
    roughness: 0.32,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 3.35, 10), poleMat);
  pole.position.y = 1.675;
  pole.castShadow = true;
  group.add(pole);

  let tex = textures.signs.limit50;
  let w = 1.32;
  let h = 1.32;
  let isCircle = true;

  switch (placement.type) {
    case 'limit50':
      tex = textures.signs.limit50;
      break;
    case 'limit90':
      tex = textures.signs.limit90;
      break;
    case 'limit70':
      tex = textures.signs.limit70;
      break;
    case 'unlimited':
      tex = textures.signs.unlimited;
      break;
    case 'crosswalk':
      tex = textures.signs.crosswalk;
      isCircle = false;
      break;
    case 'trafficLight':
      tex = textures.signs.trafficLight;
      isCircle = false;
      break;
    case 'railway':
      tex = textures.signs.railway;
      isCircle = false;
      break;
    case 'narrowRight':
      tex = textures.signs.narrowRight;
      isCircle = false;
      break;
    case 'roadworks':
      tex = textures.signs.roadworks;
      isCircle = false;
      break;
    case 'parking':
      tex = textures.signs.parking;
      w = 1.24;
      h = 1.24;
      isCircle = false;
      break;
    case 'deadend':
      tex = textures.signs.deadend;
      w = 1.24;
      h = 1.24;
      isCircle = false;
      break;
    case 'courtyard':
      tex = textures.signs.courtyard;
      w = 1.4;
      h = 1.4;
      isCircle = false;
      break;
    case 'cityEnter':
      tex = textures.signs.cityEnter;
      w = 2.15;
      h = 0.8;
      isCircle = false;
      break;
    case 'cityExit':
      tex = textures.signs.cityExit;
      w = 2.15;
      h = 0.8;
      isCircle = false;
      break;
  }

  const faceGeo = isCircle
    ? new THREE.CircleGeometry(w * 0.5, 24)
    : new THREE.PlaneGeometry(w, h);
  const isTriangle =
    placement.type === 'crosswalk' ||
    placement.type === 'trafficLight' ||
    placement.type === 'railway' ||
    placement.type === 'narrowRight' ||
    placement.type === 'roadworks';

  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    metalness: 0.08,
    transparent: isTriangle,
    alphaTest: 0.1,
  });
  const frontFace = new THREE.Mesh(faceGeo, faceMat);
  frontFace.position.set(0, 2.88, 0.07);
  group.add(frontFace);

  const backMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.5 });
  const backPlate = new THREE.Mesh(faceGeo, backMat);
  backPlate.rotation.y = Math.PI;
  backPlate.position.set(0, 2.88, 0.06);
  group.add(backPlate);

  return group;
}

function addOrientedBoxObstacle(
  obstacles: WorldObstacle[],
  origin: THREE.Vector3,
  rotY: number,
  localOffsetX: number,
  localOffsetZ: number,
  halfW: number,
  halfD: number,
  label: string,
): void {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const wx = origin.x + localOffsetX * cos + localOffsetZ * sin;
  const wz = origin.z - localOffsetX * sin + localOffsetZ * cos;
  obstacles.push({
    kind: 'box',
    x: wx,
    z: wz,
    halfW,
    halfD,
    cos,
    sin,
    label,
  });
}

function buildHouseAndGarage(
  scene: THREE.Scene,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  const zone = road.parkingZones.find((z) => z.id === 'house_garage');
  if (!zone) return;

  const sample = road.getSampleAtS(zone.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  scene.add(group);

  // In local space: +X points along sample.right (+d), -Z points along sample.tangent (+s)
  // Paved asphalt/stone yard pad connecting seamlessly from road edge (x = +8.4 .. +30.6)
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x3f434a, roughness: 0.88 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.08, 36), apronMat);
  apron.position.set(19.4, 0.055, 0);
  apron.receiveShadow = true;
  group.add(apron);

  // Green lawn plot behind/around house
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.94 });
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 36), lawnMat);
  lawn.position.set(28, 0.04, 0);
  group.add(lawn);

  // 1. Cozy Private House (local x = +23.5, z = +7.5)
  const houseX = 23.5;
  const houseZ = 7.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd3, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8b3a2b, roughness: 0.72 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.5,
  });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.65 });

  const houseBody = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.4, 11.2), wallMat);
  houseBody.position.set(houseX, 2.7, houseZ);
  houseBody.castShadow = true;
  houseBody.receiveShadow = true;
  group.add(houseBody);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.9, 2.8, 4), roofMat);
  roof.position.set(houseX, 6.75, houseZ);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  // House door + glowing windows facing road (-X side)
  const frontDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 1.25), doorMat);
  frontDoor.position.set(houseX - 4.82, 1.15, houseZ);
  group.add(frontDoor);

  const winGeo = new THREE.BoxGeometry(0.12, 1.25, 1.5);
  for (const wz of [houseZ - 3.2, houseZ + 3.2]) {
    const w1 = new THREE.Mesh(winGeo, winMat);
    w1.position.set(houseX - 4.82, 1.85, wz);
    const w2 = new THREE.Mesh(winGeo, winMat);
    w2.position.set(houseX - 4.82, 4.05, wz);
    group.add(w1, w2);
  }

  addOrientedBoxObstacle(obstacles, sample.pos, rotY, houseX, houseZ, 4.95, 5.75, 'житловий будинок');

  // 2. Open Drive-In Garage (local x = +23.0, z = -5.0; entrance opens toward -X road side!)
  const garX = 23.0;
  const garZ = -5.0;
  const garHalfW = 4.6; // Interior X span: 9.2m (from +18.4 to +27.6)
  const garHalfD = 3.2; // Interior Z half-width: 3.2m (6.4m wide)
  const garH = 3.95;

  const wallT = 0.34;
  const innerHalfD = garHalfD - wallT * 0.5; // 3.03m clear interior half-width
  const innerFrontX = garX - garHalfW; // +18.4
  const innerBackX = garX + garHalfW - wallT; // +27.26

  const garageExtWallMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.78 });
  const garageTrimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.25 });
  const epoxyFloorMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.42,
    metalness: 0.08,
  });
  const dadoMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.65 });
  const plasterIntMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.75 });
  const accentStripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xdbe1e8, roughness: 0.8 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.55 });
  const ledFixtureMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfffbeb,
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });

  // Clean sealed epoxy garage slab (top at y = 0.125, cleanly above apron top 0.095 -> zero Z-fighting)
  const garFloor = new THREE.Mesh(
    new THREE.BoxGeometry(garHalfW * 2 + 0.1, 0.07, garHalfD * 2 + 0.2),
    epoxyFloorMat,
  );
  garFloor.position.set(garX, 0.09, garZ);
  garFloor.receiveShadow = true;
  group.add(garFloor);

  // Subtle floor drain grate in the middle + yellow wheel stop blocks & bay lines
  const drainGrate = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.012, 0.45),
    beamMat,
  );
  drainGrate.position.set(garX + 0.4, 0.126, garZ);
  group.add(drainGrate);

  const guideMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const gz of [garZ - 1.25, garZ + 1.25]) {
    const guideLine = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 0.12), guideMat);
    guideLine.rotation.x = -Math.PI / 2;
    guideLine.position.set(garX - 0.1, 0.128, gz);
    group.add(guideLine);
  }
  const wheelStopMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
  for (const sz of [garZ - 0.72, garZ + 0.72]) {
    const stopBlock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.65), wheelStopMat);
    stopBlock.position.set(garX + 2.35, 0.17, sz);
    group.add(stopBlock);
  }

  // Non-overlapping exterior walls: side walls span innerFrontX..innerBackX, back wall spans full width behind them
  const sideLen = innerBackX - innerFrontX;
  const sideCenterX = (innerFrontX + innerBackX) * 0.5;
  const sideWallGeo = new THREE.BoxGeometry(sideLen, garH, wallT);

  const gWallLeft = new THREE.Mesh(sideWallGeo, garageExtWallMat);
  gWallLeft.position.set(sideCenterX, garH * 0.5, garZ - garHalfD);
  gWallLeft.castShadow = true;
  gWallLeft.receiveShadow = true;

  const gWallRight = new THREE.Mesh(sideWallGeo, garageExtWallMat);
  gWallRight.position.set(sideCenterX, garH * 0.5, garZ + garHalfD);
  gWallRight.castShadow = true;
  gWallRight.receiveShadow = true;

  const backWallWidth = garHalfD * 2 + wallT;
  const gWallBack = new THREE.Mesh(
    new THREE.BoxGeometry(wallT, garH, backWallWidth),
    garageExtWallMat,
  );
  gWallBack.position.set(innerBackX + wallT * 0.5, garH * 0.5, garZ);
  gWallBack.castShadow = true;
  gWallBack.receiveShadow = true;

  group.add(gWallLeft, gWallRight, gWallBack);

  // Finished interior wall panels (lower slate dado + amber safety line + crisp light upper plaster)
  const addFinishedInteriorWall = (
    wLen: number,
    hTot: number,
    posX: number,
    posZ: number,
    rotWallY: number,
  ) => {
    const wGrp = new THREE.Group();
    wGrp.position.set(posX, 0.125, posZ);
    wGrp.rotation.y = rotWallY;

    const dado = new THREE.Mesh(new THREE.BoxGeometry(wLen, 1.12, 0.04), dadoMat);
    dado.position.y = 0.56;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(wLen, 0.08, 0.045), accentStripeMat);
    stripe.position.y = 1.16;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(wLen, hTot - 1.32, 0.04), plasterIntMat);
    upper.position.y = 1.2 + (hTot - 1.32) * 0.5;
    wGrp.add(dado, stripe, upper);
    group.add(wGrp);
  };

  // Left interior face (+Z normal), Right interior face (-Z normal), Back interior face (-X normal)
  addFinishedInteriorWall(sideLen - 0.04, garH, sideCenterX, garZ - innerHalfD + 0.02, 0);
  addFinishedInteriorWall(sideLen - 0.04, garH, sideCenterX, garZ + innerHalfD - 0.02, Math.PI);
  addFinishedInteriorWall(innerHalfD * 2 - 0.04, garH, innerBackX - 0.02, garZ, -Math.PI / 2);

  // Finished Ceiling Deck + Steel Rafters + 3 LED Tube Fixtures + Interior Warm PointLight
  const ceilingDeck = new THREE.Mesh(
    new THREE.BoxGeometry(garHalfW * 2, 0.08, innerHalfD * 2),
    ceilingMat,
  );
  ceilingDeck.position.set(garX - 0.1, garH - 0.04, garZ);
  group.add(ceilingDeck);

  for (let b = 0; b < 4; b++) {
    const bx = innerFrontX + 1.2 + b * 2.25;
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, innerHalfD * 2), beamMat);
    rafter.position.set(bx, garH - 0.14, garZ);
    group.add(rafter);
  }
  for (const lx of [garX - 2.1, garX + 0.4, garX + 2.8]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.22), beamMat);
    housing.position.set(lx, garH - 0.12, garZ);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.14), ledFixtureMat);
    tube.position.set(lx, garH - 0.16, garZ);
    group.add(housing, tube);
  }
  const garageInteriorLight = new THREE.PointLight(0xfff7ed, 2.2, 16, 1.4);
  garageInteriorLight.position.set(garX, garH - 0.45, garZ);
  group.add(garageInteriorLight);

  // Exterior Roof + Front Steel Portal Frame + Rolled Sectional Overhead Door
  const gRoof = new THREE.Mesh(
    new THREE.BoxGeometry(garHalfW * 2 + 0.7, 0.34, garHalfD * 2 + 0.8),
    roofMat,
  );
  gRoof.position.set(garX, garH + 0.17, garZ);
  gRoof.castShadow = true;
  group.add(gRoof);

  const jambGeo = new THREE.BoxGeometry(0.32, garH, 0.36);
  const jambL = new THREE.Mesh(jambGeo, garageTrimMat);
  jambL.position.set(innerFrontX, garH * 0.5, garZ - garHalfD + 0.12);
  const jambR = new THREE.Mesh(jambGeo, garageTrimMat);
  jambR.position.set(innerFrontX, garH * 0.5, garZ + garHalfD - 0.12);
  const doorHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.48, garHalfD * 2 + 0.34),
    garageTrimMat,
  );
  doorHeader.position.set(innerFrontX, garH - 0.24, garZ);
  group.add(jambL, jambR, doorHeader);

  // Rolled-up sectional door panels tucked under ceiling + side guide tracks
  const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.35 });
  const rolledDoor = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.12, innerHalfD * 2 - 0.24),
    doorPanelMat,
  );
  rolledDoor.position.set(innerFrontX + 1.5, garH - 0.32, garZ);
  group.add(rolledDoor);

  // Warm exterior sconces beside garage entrance
  const sconceGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.6,
  });
  for (const sz of [garZ - garHalfD + 0.12, garZ + garHalfD - 0.12]) {
    const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.18), sconceGlowMat);
    sconce.position.set(innerFrontX - 0.2, 2.55, sz);
    group.add(sconce);
  }

  // Workshop Workbench & Red Tool Cabinet tucked neatly against the rear wall (clear of parking bay!)
  const benchX = innerBackX - 0.42;
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.35 });
  const woodTopMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 });
  const workbench = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.9, 2.8), cabinetMat);
  workbench.position.set(benchX, 0.57, garZ);
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 2.9), woodTopMat);
  benchTop.position.set(benchX, 1.05, garZ);
  const pegboard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 2.6), beamMat);
  pegboard.position.set(innerBackX - 0.06, 1.72, garZ);
  group.add(workbench, benchTop, pegboard);

  // Wall-mounted spare tires on left interior wall
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.25, 14);
  for (let t = 0; t < 3; t++) {
    const tx = garX + 1.1 + t * 0.78;
    const tMesh = new THREE.Mesh(tireGeo, tireMat);
    tMesh.rotation.x = Math.PI / 2;
    tMesh.position.set(tx, 2.15, garZ - innerHalfD + 0.16);
    const rMesh = new THREE.Mesh(rimGeo, rimMat);
    rMesh.rotation.x = Math.PI / 2;
    rMesh.position.set(tx, 2.15, garZ - innerHalfD + 0.16);
    group.add(tMesh, rMesh);
  }

  // Garage wall colliders (ONLY sides & back so car drives freely in/out!)
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, garX, garZ - garHalfD, garHalfW, 0.25, 'стіна гаража');
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, garX, garZ + garHalfD, garHalfW, 0.25, 'стіна гаража');
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, garX + garHalfW, garZ, 0.28, garHalfD, 'задня стіна гаража');
}

function buildStreetParkingPocket(
  scene: THREE.Scene,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  const zone = road.parkingZones.find((z) => z.id === 'street_parking');
  if (!zone) return;

  const sample = road.getSampleAtS(zone.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  scene.add(group);

  // Realistic roadside parallel parking bay (d = 8.4 .. 11.9 -> 3.5m pocket depth)
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.86 });
  const bay = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 32), bayMat);
  bay.position.set(10.15, 0.058, 0);
  bay.receiveShadow = true;
  group.add(bay);

  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // 5 realistic parallel parking stalls: each 5.8m long x 2.5m wide (car is ~4.45m x 1.92m)
  const stallLen = 5.8;
  const stallWidth = 2.5;
  const stallCenterX = 8.45 + stallWidth * 0.5; // 9.70
  const halfSpanZ = (5 * stallLen) * 0.5; // 14.5

  for (let i = 0; i <= 5; i++) {
    const zLine = -halfSpanZ + i * stallLen;
    const divider = new THREE.Mesh(new THREE.PlaneGeometry(stallWidth, 0.12), lineMat);
    divider.rotation.x = -Math.PI / 2;
    divider.position.set(stallCenterX, 0.112, zLine);
    group.add(divider);
  }
  const outerBorder = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 5 * stallLen), lineMat);
  outerBorder.rotation.x = -Math.PI / 2;
  outerBorder.position.set(8.45 + stallWidth, 0.112, 0);
  group.add(outerBorder);

  // Concrete sidewalk curb behind the parallel bay
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
  const curb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 32), curbMat);
  curb.position.set(11.95, 0.14, 0);
  group.add(curb);

  // 1 reference parked hatchback in the first stall so stall proportions are immediately clear
  const refCar = createTrafficVehicle('hatchback', 2);
  refCar.root.position.set(stallCenterX, 0.1, -halfSpanZ + stallLen * 0.5);
  group.add(refCar.root);
  addOrientedBoxObstacle(
    obstacles,
    sample.pos,
    rotY,
    stallCenterX,
    -halfSpanZ + stallLen * 0.5,
    refCar.width * 0.5 + 0.08,
    refCar.length * 0.5 + 0.12,
    'припарковане авто',
  );
}

function buildShoppingMallAndParking(
  scene: THREE.Scene,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
): void {
  const zone = road.parkingZones.find((z) => z.id === 'mall_parking');
  if (!zone) return;

  const sample = road.getSampleAtS(zone.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  scene.add(group);

  // Large paved parking lot apron (local x = +8.4 .. +40.5, z = -37 .. +37)
  const lotMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.88 });
  const lot = new THREE.Mesh(new THREE.BoxGeometry(32.5, 0.09, 74), lotMat);
  lot.position.set(24.4, 0.055, 0);
  lot.receiveShadow = true;
  group.add(lot);

  // Real-world perpendicular parking stalls: 2.60m wide x 5.20m deep (car is ~1.92m x 4.45m!)
  const lineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const stopBarMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });

  const stallWidth = 2.6;
  const stallDepth = 5.2;
  const stallCount = 20;
  const startZ = -(stallCount * stallWidth) * 0.5; // -26.0 .. +26.0
  const stallCenterZs: number[] = [];
  for (let k = 0; k < stallCount; k++) {
    stallCenterZs.push(startZ + (k + 0.5) * stallWidth);
  }

  for (const rowCfg of [
    { rowX: 15.8, spineSide: -1, stopOffset: -1.85 },
    { rowX: 31.2, spineSide: 1, stopOffset: 1.85 },
  ]) {
    const spine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, stallCount * stallWidth),
      lineMat,
    );
    spine.rotation.x = -Math.PI / 2;
    spine.position.set(rowCfg.rowX + rowCfg.spineSide * (stallDepth * 0.5), 0.112, 0);
    group.add(spine);

    for (let k = 0; k <= stallCount; k++) {
      const zMark = startZ + k * stallWidth;
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(stallDepth, 0.11), lineMat);
      tick.rotation.x = -Math.PI / 2;
      tick.position.set(rowCfg.rowX, 0.112, zMark);
      group.add(tick);
    }

    for (let k = 0; k < stallCount; k++) {
      const zC = stallCenterZs[k];
      const wheelStop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.75), stopBarMat);
      wheelStop.position.set(rowCfg.rowX + rowCfg.stopOffset, 0.135, zC);
      group.add(wheelStop);
    }
  }

  // Place 3 realistic static parked cars squarely inside single 2.60m x 5.20m stalls
  const parkedSpecs: { kind: TrafficVehicleKind; colorIdx: number; x: number; z: number }[] = [
    { kind: 'suv', colorIdx: 4, x: 31.2, z: stallCenterZs[1] },
    { kind: 'sedan', colorIdx: 1, x: 31.2, z: stallCenterZs[13] },
    { kind: 'pickup', colorIdx: 3, x: 15.8, z: stallCenterZs[17] },
  ];
  for (const p of parkedSpecs) {
    const carRig = createTrafficVehicle(p.kind, p.colorIdx);
    carRig.root.position.set(p.x, 0.1, p.z);
    carRig.root.rotation.y = Math.PI / 2;
    group.add(carRig.root);
    addOrientedBoxObstacle(
      obstacles,
      sample.pos,
      rotY,
      p.x,
      p.z,
      carRig.length * 0.5 + 0.15,
      carRig.width * 0.5 + 0.1,
      'припарковане авто',
    );
  }

  // Shopping Mall Building ("ТРЦ АВТОМОЛ") at local x = +48.5
  const mallX = 48.5;
  const mallW = 15.5;
  const mallD = 62;
  const mallH = 11.5;

  const mallBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.62, metalness: 0.15 });
  const mallTrimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.25 });
  const mallGlassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.22,
    roughness: 0.15,
    metalness: 0.6,
  });

  const mallBody = new THREE.Mesh(new THREE.BoxGeometry(mallW, mallH, mallD), mallBodyMat);
  mallBody.position.set(mallX, mallH * 0.5, 0);
  mallBody.castShadow = true;
  mallBody.receiveShadow = true;
  group.add(mallBody);

  // Glass entrance atrium facing parking lot (-X side)
  const atrium = new THREE.Mesh(new THREE.BoxGeometry(1.8, 6.2, 18), mallGlassMat);
  atrium.position.set(mallX - mallW * 0.5 - 0.6, 3.1, 0);
  group.add(atrium);

  // Entrance canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 20), mallTrimMat);
  canopy.position.set(mallX - mallW * 0.5 - 1.8, 5.2, 0);
  group.add(canopy);

  // Rooftop glowing "ТРЦ АВТОМОЛ" sign facing the road (-X side)
  const signBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 5.2),
    new THREE.MeshBasicMaterial({ map: textures.mallSign }),
  );
  signBoard.rotation.y = -Math.PI / 2;
  signBoard.position.set(mallX - mallW * 0.5 - 0.2, mallH + 2.8, 0);
  group.add(signBoard);

  addOrientedBoxObstacle(
    obstacles,
    sample.pos,
    rotY,
    mallX,
    0,
    mallW * 0.5 + 0.5,
    mallD * 0.5 + 0.5,
    'будівля ТРЦ «АВТОМОЛ»',
  );
}

function buildCourtyardDriveIn(
  parent: THREE.Object3D,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
): void {
  const sc = road.sideCorridors.find((c) => c.id === 'courtyard');
  if (!sc) return;

  const sample = road.getSampleAtS(sc.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  parent.add(group);

  // Entry driveway throat connecting main road (x=8.4) into inner courtyard (x=13.0)
  const yardMat = new THREE.MeshStandardMaterial({ color: 0x373c44, roughness: 0.88 });
  const tileMat = new THREE.MeshStandardMaterial({ color: 0x525866, roughness: 0.84 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.82 });

  const throat = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.08, 11.4), yardMat);
  throat.position.set(10.8, 0.056, 0);
  throat.receiveShadow = true;
  group.add(throat);

  // Wide paved residential courtyard (x = 13.0 .. 38.0, z = -14.2 .. +14.2)
  const yardPad = new THREE.Mesh(new THREE.BoxGeometry(25.4, 0.08, 28.4), yardMat);
  yardPad.position.set(25.5, 0.056, 0);
  yardPad.receiveShadow = true;
  group.add(yardPad);

  // Subtle decorative inner paving perimeter
  const walkRing = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.015, 2.2), tileMat);
  walkRing.position.set(25.5, 0.1, -13.1);
  const walkRingOpp = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.015, 2.2), tileMat);
  walkRingOpp.position.set(25.5, 0.1, 13.1);
  group.add(walkRing, walkRingOpp);

  // Entrance stone archway posts flanking the gate (local x = 11.2, z = ±6.3)
  const archPostMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.72 });
  const archCapMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.45 });
  for (const pz of [-6.4, 6.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.9), archPostMat);
    post.position.set(11.4, 1.3, pz);
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.25, 1.06), archCapMat);
    cap.position.set(11.4, 2.7, pz);
    group.add(post, cap);
    addOrientedBoxObstacle(obstacles, sample.pos, rotY, 11.4, pz, 0.55, 0.55, 'ворота двору');
  }

  // Front courtyard perimeter curb walls beside entrance
  for (const wz of [-10.8, 10.8]) {
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.05, 8.2), curbMat);
    frontWall.position.set(12.2, 0.55, wz);
    group.add(frontWall);
    addOrientedBoxObstacle(obstacles, sample.pos, rotY, 12.2, wz, 0.45, 4.2, 'огорожа двору');
  }

  // U-shaped residential apartment buildings framing the courtyard
  const sideWingA = createBuilding(24, 9.2, 16, textures.buildingFacades[0]);
  sideWingA.position.set(26.5, -0.05, -19.2);
  group.add(sideWingA);
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 26.5, -19.2, 12.2, 4.8, 'житловий будинок двору');

  const sideWingB = createBuilding(24, 9.2, 18, textures.buildingFacades[2 % textures.buildingFacades.length]);
  sideWingB.position.set(26.5, -0.05, 19.2);
  group.add(sideWingB);
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 26.5, 19.2, 12.2, 4.8, 'житловий будинок двору');

  const backWing = createBuilding(11.5, 36, 21, textures.buildingFacades[1 % textures.buildingFacades.length]);
  backWing.position.set(44.2, -0.05, 0);
  group.add(backWing);
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 44.2, 0, 5.9, 18.2, 'будинок у дворі');

  // Courtyard green planter island + benches near far end (still leaving generous loop room!)
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x3f7d32, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 });
  const planter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 6.2), curbMat);
  planter.position.set(35.8, 0.18, 0);
  const planterSoil = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.38, 5.7), grassMat);
  planterSoil.position.set(35.8, 0.2, 0);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 2.2), woodMat);
  bench.position.set(33.4, 0.3, 0);
  group.add(planter, planterSoil, bench);
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 35.4, 0, 2.3, 3.2, 'клумба у дворі');

  // 2 parked cars on opposite edges of courtyard (central area completely open to turn around!)
  const yardCars: { kind: TrafficVehicleKind; cIdx: number; x: number; z: number }[] = [
    { kind: 'sedan', cIdx: 0, x: 24.5, z: -10.4 },
    { kind: 'suv', cIdx: 5, x: 28.0, z: 10.4 },
  ];
  for (const yc of yardCars) {
    const rig = createTrafficVehicle(yc.kind, yc.cIdx);
    rig.root.position.set(yc.x, 0.1, yc.z);
    rig.root.rotation.y = Math.PI / 2;
    group.add(rig.root);
    addOrientedBoxObstacle(
      obstacles,
      sample.pos,
      rotY,
      yc.x,
      yc.z,
      rig.length * 0.5 + 0.12,
      rig.width * 0.5 + 0.1,
      'авто у дворі',
    );
  }
}

function buildDeadEndStreet(
  parent: THREE.Object3D,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
): void {
  const sc = road.sideCorridors.find((c) => c.id === 'deadend');
  if (!sc) return;

  const sample = road.getSampleAtS(sc.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  parent.add(group);

  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.88 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.84 });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // 10.2m wide alley stem from x = 8.4 .. 39.0
  const stem = new THREE.Mesh(new THREE.BoxGeometry(31.2, 0.08, 10.2), asphaltMat);
  stem.position.set(23.8, 0.056, 0);
  stem.receiveShadow = true;
  group.add(stem);

  // Cul-de-sac circular turnaround pad at x = 41.5, radius = 9.2m
  const culGeo = new THREE.CylinderGeometry(9.2, 9.2, 0.08, 28);
  const culPad = new THREE.Mesh(culGeo, asphaltMat);
  culPad.position.set(41.5, 0.056, 0);
  culPad.receiveShadow = true;
  group.add(culPad);

  // Side curbs & sidewalk edges along stem
  for (const cz of [-5.5, 5.5]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(27.0, 0.18, 0.85), curbMat);
    curb.position.set(22.2, 0.12, cz);
    group.add(curb);
  }

  // Subtle dashed center guidance line
  for (let dx = 12; dx < 33; dx += 4.5) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.14), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(dx, 0.105, 0);
    group.add(dash);
  }

  // Flanking buildings/fences on both sides of the dead-end alley
  const leftBldg = createBuilding(22, 8.2, 13, textures.buildingFacades[1 % textures.buildingFacades.length]);
  leftBldg.position.set(23.5, -0.05, -10.8);
  const rightBldg = createBuilding(22, 8.2, 15, textures.buildingFacades[3 % textures.buildingFacades.length]);
  rightBldg.position.set(23.5, -0.05, 10.8);
  group.add(leftBldg, rightBldg);
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 23.5, -10.8, 11.2, 4.3, 'будівля провулку');
  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 23.5, 10.8, 11.2, 4.3, 'будівля провулку');

  // Red & white Dead-End Concrete Barricade + Chevrons at end of cul-de-sac (x = 49.6)
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

  const barrierWall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.15, 10.4), curbMat);
  barrierWall.position.set(49.6, 0.58, 0);
  barrierWall.castShadow = true;
  group.add(barrierWall);

  for (let b = 0; b < 8; b++) {
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.36, 1.25),
      b % 2 === 0 ? redMat : whiteMat,
    );
    seg.position.set(49.55, 1.32, -4.375 + b * 1.25);
    group.add(seg);
  }
  const deadEndSignBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.6),
    new THREE.MeshBasicMaterial({ map: textures.signs.deadend }),
  );
  deadEndSignBoard.rotation.y = -Math.PI / 2;
  deadEndSignBoard.position.set(49.15, 2.55, 0);
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.8, 8), darkMat);
  signPost.position.set(49.3, 1.4, 0);
  group.add(signPost, deadEndSignBoard);

  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 49.8, 0, 0.85, 6.2, 'огорожа тупика');
}

function buildSpeedCircuitFeatures(
  parent: THREE.Object3D,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
): void {
  // 1. Checkered Start/Finish Line + Overhead Gantry right at playerStartS
  const startSample = road.getSampleAtS(road.playerStartS);
  const rotY = Math.atan2(-startSample.tangent.x, -startSample.tangent.z);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.pos.x, startSample.pos.y, startSample.pos.z);
  gantryGroup.rotation.y = rotY;
  parent.add(gantryGroup);

  const checkerCanvas = document.createElement('canvas');
  checkerCanvas.width = 512;
  checkerCanvas.height = 128;
  const cCtx = checkerCanvas.getContext('2d')!;
  const sq = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      cCtx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#18181b';
      cCtx.fillRect(x * sq, y * sq, sq, sq);
    }
  }
  const checkerTex = new THREE.CanvasTexture(checkerCanvas);
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.userData.localWorldTex = true;

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(16.6, 2.6),
    new THREE.MeshBasicMaterial({ map: checkerTex, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.125, -4.8);
  gantryGroup.add(startLine);

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.35 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
  for (const gx of [-(ROAD_HALF_WIDTH + 1.35), ROAD_HALF_WIDTH + 1.35]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 0.9), steelMat);
    tower.position.set(gx, 3.8, -4.8);
    tower.castShadow = true;
    gantryGroup.add(tower);
    addOrientedBoxObstacle(obstacles, startSample.pos, rotY, gx, -4.8, 0.6, 0.6, 'арка старт-фініш');
  }

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 3.6, 2.35, 1.15), steelMat);
  bridge.position.set(0, 6.95, -4.8);
  bridge.castShadow = true;
  gantryGroup.add(bridge);

  const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 3.7, 0.18, 1.2), accentMat);
  trimStrip.position.set(0, 5.75, -4.8);
  gantryGroup.add(trimStrip);

  const bannerMat = new THREE.MeshBasicMaterial({ map: textures.gantrySign });
  const bannerFront = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 2.0), bannerMat);
  bannerFront.position.set(0, 6.95, -4.21);
  const bannerBack = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 2.0), bannerMat);
  bannerBack.rotation.y = Math.PI;
  bannerBack.position.set(0, 6.95, -5.39);
  gantryGroup.add(bannerFront, bannerBack);

  // 2. Spectator Grandstand overlooking main straight (+46m ahead on right side)
  const standSample = road.getSampleAtS(road.wrapS(road.playerStartS + 48));
  const standRotY = Math.atan2(-standSample.tangent.x, -standSample.tangent.z);
  const standGroup = new THREE.Group();
  standGroup.position.set(standSample.pos.x, standSample.pos.y, standSample.pos.z);
  standGroup.rotation.y = standRotY;
  parent.add(standGroup);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
  const seatMats = [
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.5 }),
  ];
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(11, 2.2, 54), concreteMat);
  standBase.position.set(20.5, 1.0, 0);
  standBase.castShadow = true;
  standGroup.add(standBase);

  for (let tier = 0; tier < 4; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 52), seatMats[tier % seatMats.length]);
    step.position.set(16.6 + tier * 1.9, 2.35 + tier * 0.75, 0);
    step.castShadow = true;
    standGroup.add(step);
  }
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.3, 55), steelMat);
  canopyRoof.position.set(19.8, 7.6, 0);
  canopyRoof.rotation.z = -0.14;
  standGroup.add(canopyRoof);
  addOrientedBoxObstacle(obstacles, standSample.pos, standRotY, 20.5, 0, 5.8, 27.5, 'трибуна треку');

  // 3. Instanced Red/White Racing Kerbs along curved corners + Armco barriers all around
  const kerbItems: { pos: THREE.Vector3; rotY: number; isRed: boolean }[] = [];
  const N = road.samples.length;
  for (let i = 0; i < N; i += 2) {
    const sPrev = road.samples[(i - 2 + N) % N];
    const sCurr = road.samples[i];
    const sNext = road.samples[(i + 2) % N];
    const cross =
      sPrev.tangent.x * sNext.tangent.z - sPrev.tangent.z * sNext.tangent.x;
    if (Math.abs(cross) > 0.014) {
      const kRotY = Math.atan2(-sCurr.tangent.x, -sCurr.tangent.z);
      for (const side of [-1, 1]) {
        const p = sCurr.pos.clone().addScaledVector(sCurr.right, side * (ROAD_HALF_WIDTH + 0.42));
        kerbItems.push({ pos: p, rotY: kRotY, isRed: Math.floor(i / 2) % 2 === 0 });
      }
    }
  }

  if (kerbItems.length > 0) {
    const kerbGeo = new THREE.BoxGeometry(0.95, 0.14, 3.8);
    const redKerbItems = kerbItems.filter((k) => k.isRed);
    const whiteKerbItems = kerbItems.filter((k) => !k.isRed);
    const dummy = new THREE.Object3D();

    const makeKerbInst = (items: typeof kerbItems, color: number) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(
        kerbGeo,
        new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
        items.length,
      );
      items.forEach((k, idx) => {
        dummy.position.set(k.pos.x, k.pos.y + 0.08, k.pos.z);
        dummy.rotation.set(0, k.rotY, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.computeBoundingSphere();
      parent.add(inst);
    };
    makeKerbInst(redKerbItems, 0xdc2626);
    makeKerbInst(whiteKerbItems, 0xf8fafc);
  }
}

function buildNarrowingZone(
  scene: THREE.Scene,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  const nz = road.narrowingZone;
  const totalSpan = road.wrapS(nz.endS - nz.startS);

  const conePositions: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let offset = 0; offset <= totalSpan; offset += 12) {
    const s = road.wrapS(nz.startS + offset);
    const factor = road.getNarrowingFactorAtS(s);
    if (factor <= 0.04) continue;

    const sample = road.getSampleAtS(s);
    const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    // Taper outer edge inward from 7.8m -> 4.05m (closing outer lane on both sides)
    const lateral = THREE.MathUtils.lerp(ROAD_HALF_WIDTH - 0.5, 4.05, factor);

    for (const side of [-1, 1]) {
      const p = sample.pos.clone().addScaledVector(sample.right, side * lateral);
      conePositions.push({ pos: p, rotY });
      obstacles.push({
        kind: 'circle',
        x: p.x,
        z: p.z,
        radius: 0.34,
        label: 'дорожній конус звуження',
      });
    }
  }

  if (conePositions.length > 0) {
    const baseGeo = new THREE.BoxGeometry(0.54, 0.08, 0.54);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
    const coneGeo = new THREE.ConeGeometry(0.24, 0.92, 12);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.18,
      roughness: 0.45,
    });
    const bandGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.22, 12);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xffffff,
      emissiveIntensity: 0.25,
    });

    const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, conePositions.length);
    const coneInst = new THREE.InstancedMesh(coneGeo, coneMat, conePositions.length);
    const bandInst = new THREE.InstancedMesh(bandGeo, bandMat, conePositions.length);
    const dummy = new THREE.Object3D();

    conePositions.forEach((cp, idx) => {
      dummy.position.set(cp.pos.x, cp.pos.y + 0.12, cp.pos.z);
      dummy.rotation.set(0, cp.rotY, 0);
      dummy.updateMatrix();
      baseInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(cp.pos.x, cp.pos.y + 0.56, cp.pos.z);
      dummy.updateMatrix();
      coneInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(cp.pos.x, cp.pos.y + 0.62, cp.pos.z);
      dummy.updateMatrix();
      bandInst.setMatrixAt(idx, dummy.matrix);
    });
    baseInst.computeBoundingSphere();
    coneInst.computeBoundingSphere();
    bandInst.computeBoundingSphere();
    scene.add(baseInst, coneInst, bandInst);
  }
}

function buildRailwayCrossing(
  scene: THREE.Scene,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): { updateRailwayMeshes: () => void; trainWorldPos: THREE.Vector3 } {
  const rc = road.railCrossing;
  const group = new THREE.Group();
  group.position.copy(rc.pos);
  const rotY = Math.atan2(-rc.tangent.x, -rc.tangent.z);
  group.rotation.y = rotY;
  scene.add(group);

  const trackHalfSpan = 96;
  const ballastMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.96 });
  const ballast = new THREE.Mesh(new THREE.BoxGeometry(trackHalfSpan * 2, 0.16, 4.8), ballastMat);
  ballast.position.y = 0.03;
  ballast.receiveShadow = true;
  group.add(ballast);

  // Twin steel rails perpendicular to road (along local X)
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.25 });
  for (const rz of [-0.78, 0.78]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(trackHalfSpan * 2, 0.11, 0.11), railMat);
    rail.position.set(0, 0.125, rz);
    group.add(rail);
  }

  // Wooden sleepers
  const sleeperGeo = new THREE.BoxGeometry(0.28, 0.09, 2.55);
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.92 });
  const sleeperCount = 96;
  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sleeperCount; i++) {
    const sx = -trackHalfSpan + 2 + i * ((trackHalfSpan * 2 - 4) / (sleeperCount - 1));
    dummy.position.set(sx, 0.09, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    sleeperInst.setMatrixAt(i, dummy.matrix);
  }
  sleeperInst.computeBoundingSphere();
  group.add(sleeperInst);

  // Crossing stop lines on the road
  const stopMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
  const stopFwd = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.48), stopMat);
  stopFwd.rotation.x = -Math.PI / 2;
  stopFwd.position.set(-4.2, 0.125, 11.5);
  const stopOpp = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.48), stopMat);
  stopOpp.rotation.x = -Math.PI / 2;
  stopOpp.position.set(4.2, 0.125, -11.5);
  group.add(stopFwd, stopOpp);

  // Animated Barrier Gates + Flashing Signals on both approach sides
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
  const redPaint = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const whitePaint = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const lampLeftMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xef4444,
    emissiveIntensity: 0.05,
  });
  const lampRightMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xef4444,
    emissiveIntensity: 0.05,
  });

  const makeGatePost = (localX: number, localZ: number, armDirX: number) => {
    const postGroup = new THREE.Group();
    postGroup.position.set(localX, 0, localZ);
    group.add(postGroup);

    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.3, 0.55), steelMat);
    ped.position.y = 0.65;
    postGroup.add(ped);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.6, 10), steelMat);
    mast.position.set(armDirX * -0.45, 1.8, 0);
    postGroup.add(mast);

    // St Andrew's Cross (Х)
    const crossGeo = new THREE.BoxGeometry(1.15, 0.18, 0.07);
    const c1 = new THREE.Mesh(crossGeo, redPaint);
    c1.position.set(armDirX * -0.45, 3.35, 0.1 * Math.sign(localZ));
    c1.rotation.z = Math.PI / 4;
    const c2 = new THREE.Mesh(crossGeo, whitePaint);
    c2.position.set(armDirX * -0.45, 3.35, 0.1 * Math.sign(localZ));
    c2.rotation.z = -Math.PI / 4;
    postGroup.add(c1, c2);

    // Flashing red dual lamps
    const lampGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14);
    lampGeo.rotateX(Math.PI / 2);
    const l1 = new THREE.Mesh(lampGeo, lampLeftMat);
    l1.position.set(armDirX * -0.45 - 0.24, 2.55, 0.12 * Math.sign(localZ));
    const l2 = new THREE.Mesh(lampGeo, lampRightMat);
    l2.position.set(armDirX * -0.45 + 0.24, 2.55, 0.12 * Math.sign(localZ));
    postGroup.add(l1, l2);

    // Pivoting barrier arm (7.8m long)
    const armPivot = new THREE.Group();
    armPivot.position.set(0, 1.05, 0);
    postGroup.add(armPivot);

    const segCount = 8;
    const segLen = 7.6 / segCount;
    for (let k = 0; k < segCount; k++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(segLen, 0.14, 0.1),
        k % 2 === 0 ? redPaint : whitePaint,
      );
      seg.position.set(armDirX * (k + 0.5) * segLen, 0, 0);
      armPivot.add(seg);
    }

    addOrientedBoxObstacle(obstacles, rc.pos, rotY, localX, localZ, 0.45, 0.45, 'опора шлагбаума');
    return armPivot;
  };

  // Note: in group local space, right side (+d) is -X, forward motion (+s) is -Z
  const armPivotFwd = makeGatePost(-8.9, 4.2, 1);
  const armPivotOpp = makeGatePost(8.9, -4.2, -1);

  // Animated 3D Train (Locomotive + 3 Cars) moving along local X
  const trainGroup = new THREE.Group();
  trainGroup.position.set(-90, 0.18, 0);
  trainGroup.visible = false;
  group.add(trainGroup);

  const locoMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4, metalness: 0.3 });
  const locoStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const carMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });

  // Locomotive (front at +X)
  const loco = new THREE.Mesh(new THREE.BoxGeometry(13.5, 3.6, 2.7), locoMat);
  loco.position.set(0, 2.1, 0);
  loco.castShadow = true;
  trainGroup.add(loco);

  const locoStripe = new THREE.Mesh(new THREE.BoxGeometry(13.56, 0.4, 2.74), locoStripeMat);
  locoStripe.position.set(0, 1.4, 0);
  trainGroup.add(locoStripe);

  const trainHeadlight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef08a, emissiveIntensity: 2.2 }),
  );
  trainHeadlight.rotation.z = Math.PI / 2;
  trainHeadlight.position.set(6.8, 2.5, 0);
  trainGroup.add(trainHeadlight);

  for (let c = 1; c <= 3; c++) {
    const cx = -c * 14.5;
    const wagon = new THREE.Mesh(new THREE.BoxGeometry(12.8, 3.35, 2.65), carMat);
    wagon.position.set(cx, 1.95, 0);
    wagon.castShadow = true;
    trainGroup.add(wagon);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.45, 2.5), darkMetal);
    chassis.position.set(cx, 0.42, 0);
    trainGroup.add(chassis);
  }

  const trainWorldPos = new THREE.Vector3();

  const updateRailwayMeshes = () => {
    const ratio = rc.barrierClosedRatio;
    // Open = rotated upward ~82 deg; Closed = horizontal (0)
    const openAngle = Math.PI * 0.46;
    armPivotFwd.rotation.z = (1 - ratio) * openAngle;
    armPivotOpp.rotation.z = -(1 - ratio) * openAngle;

    const blinking = rc.state === 'warning' || rc.state === 'closed';
    lampLeftMat.emissiveIntensity = blinking && rc.flashOn ? 2.6 : 0.05;
    lampRightMat.emissiveIntensity = blinking && !rc.flashOn ? 2.6 : 0.05;

    trainGroup.visible = rc.trainVisible;
    if (rc.trainVisible) {
      const localX = rc.trainProgress * 78;
      trainGroup.position.x = localX;
      trainGroup.getWorldPosition(trainWorldPos);
    }
  };

  return { updateRailwayMeshes, trainWorldPos };
}

function createTurnArrowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 256);

  ctx.strokeStyle = '#f8fafc';
  ctx.fillStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Vertical stem from bottom
  ctx.beginPath();
  ctx.moveTo(86, 232);
  ctx.lineTo(86, 86);
  ctx.stroke();

  // Left turn branch
  ctx.beginPath();
  ctx.moveTo(86, 118);
  ctx.quadraticCurveTo(86, 62, 30, 62);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(14, 62);
  ctx.lineTo(44, 42);
  ctx.lineTo(44, 82);
  ctx.closePath();
  ctx.fill();

  // U-turn arc looping down on the left side
  ctx.beginPath();
  ctx.moveTo(86, 140);
  ctx.bezierCurveTo(86, 108, 36, 108, 36, 146);
  ctx.lineTo(36, 198);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(36, 224);
  ctx.lineTo(18, 192);
  ctx.lineTo(54, 192);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.localWorldTex = true;
  tex.needsUpdate = true;
  return tex;
}

function buildWorldSignPost(
  parent: THREE.Object3D,
  x: number,
  z: number,
  travelDirX: number,
  travelDirZ: number,
  specs: { tex: THREE.CanvasTexture; w: number; h: number; isCircle: boolean; isTriangle: boolean }[],
  obstacles: WorldObstacle[],
): void {
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = Math.atan2(-travelDirX, -travelDirZ);
  parent.add(grp);

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.78,
    roughness: 0.32,
  });
  const totalH = specs.length > 1 ? 4.0 : 3.35;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, totalH, 10), poleMat);
  pole.position.y = totalH * 0.5;
  pole.castShadow = true;
  grp.add(pole);

  const backMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.5 });

  specs.forEach((sp, idx) => {
    const yPos = specs.length > 1 ? 3.55 - idx * 1.25 : 2.88;
    const faceGeo = sp.isCircle
      ? new THREE.CircleGeometry(sp.w * 0.5, 24)
      : new THREE.PlaneGeometry(sp.w, sp.h);
    const faceMat = new THREE.MeshStandardMaterial({
      map: sp.tex,
      roughness: 0.42,
      metalness: 0.08,
      transparent: sp.isTriangle,
      alphaTest: 0.1,
    });
    const front = new THREE.Mesh(faceGeo, faceMat);
    front.position.set(0, yPos, 0.07);
    const back = new THREE.Mesh(faceGeo, backMat);
    back.rotation.y = Math.PI;
    back.position.set(0, yPos, 0.06);
    grp.add(front, back);
  });

  obstacles.push({
    kind: 'circle',
    x,
    z,
    radius: 0.35,
    label: 'дорожній знак',
  });
}

function buildParallelStreetAndRoundabout(
  parent: THREE.Object3D,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
  lampPositions: { pos: THREE.Vector3; rotY: number; side: number }[],
): void {
  if (road.trackId !== 'city_highway') return;

  // 1. White Left-Turn & U-Turn pavement arrows on inner lanes before traffic lights
  const arrowTex = createTurnArrowTexture();
  const arrowMat = new THREE.MeshStandardMaterial({
    map: arrowTex,
    transparent: true,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (const tl of road.trafficLights) {
    const sFwd = road.getSampleAtS(road.wrapS(tl.s - 22));
    const arrFwd = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 4.1), arrowMat);
    arrFwd.rotation.x = -Math.PI / 2;
    arrFwd.rotation.z = -Math.atan2(sFwd.tangent.x, sFwd.tangent.z);
    arrFwd.position.copy(sFwd.pos).addScaledVector(sFwd.right, 2.1);
    arrFwd.position.y += 0.122;
    parent.add(arrFwd);

    const sOpp = road.getSampleAtS(road.wrapS(tl.s + 22));
    const arrOpp = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 4.1), arrowMat);
    arrOpp.rotation.x = -Math.PI / 2;
    arrOpp.rotation.z = -Math.atan2(-sOpp.tangent.x, -sOpp.tangent.z);
    arrOpp.position.copy(sOpp.pos).addScaledVector(sOpp.right, -2.1);
    arrOpp.position.y += 0.122;
    parent.add(arrOpp);
  }

  // 2. Textured 2-lane ribbons for all secondary street polylines
  const secRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltSecondary,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const poly of road.secondaryPolylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let accumLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) {
        accumLen += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      }
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      let tx = pNext.x - pPrev.x;
      let tz = pNext.z - pPrev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const rx = -tz;
      const rz = tx;

      // Tuck gently beneath main road (0.100m) near merge endpoints to prevent Z-fighting
      let ySurf = 0.095;
      if (p.z > 195) {
        const blend = Math.min(1, (p.z - 195) / 25);
        ySurf = THREE.MathUtils.lerp(0.095, 0.088, blend);
      }

      positions.push(p.x - rx * poly.halfWidth, ySurf, p.z - rz * poly.halfWidth);
      positions.push(p.x + rx * poly.halfWidth, ySurf, p.z + rz * poly.halfWidth);
      normals.push(0, 1, 0, 0, 1, 0);

      const v = accumLen / 12;
      uvs.push(0, v, 1, v);
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, secRoadMat);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  // Clean T-junction asphalt apron at (-90, 120) + crosswalks
  const plainAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2b2e33,
    roughness: 0.85,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const tJuncApron = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 15.6), plainAsphaltMat);
  tJuncApron.rotation.x = -Math.PI / 2;
  tJuncApron.position.set(-90, 0.099, 120);
  tJuncApron.receiveShadow = true;
  parent.add(tJuncApron);

  const cwMat = new THREE.MeshStandardMaterial({
    map: textures.crosswalk,
    transparent: true,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const cwT1 = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 3.2), cwMat);
  cwT1.rotation.x = -Math.PI / 2;
  cwT1.position.set(-90, 0.104, 129.8);
  const cwT2 = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.2), cwMat);
  cwT2.rotation.x = -Math.PI / 2;
  cwT2.rotation.z = Math.PI / 2;
  cwT2.position.set(-80.2, 0.104, 120);
  parent.add(cwT1, cwT2);

  // Sidewalks & concrete curbs along Cross-Street 1 North, Cross-Street 2 North, and Parallel Street West
  const swMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.9,
    metalness: 0.02,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.84 });

  const addSidewalkAndCurb = (cx: number, cz: number, w: number, d: number, curbX: number, curbZ: number, cw: number, cd: number) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), swMat);
    sw.position.set(cx, 0.085, cz);
    sw.receiveShadow = true;
    const cb = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.18, cd), curbMat);
    cb.position.set(curbX, 0.12, curbZ);
    parent.add(sw, cb);
  };

  // Cross-Street 1 North (x = -90, z = 128..208)
  addSidewalkAndCurb(-99.2, 168.5, 3.0, 77, -97.85, 168.5, 0.45, 77);
  addSidewalkAndCurb(-80.8, 168.5, 3.0, 77, -82.15, 168.5, 0.45, 77);

  // Cross-Street 2 North (x = 165, z = 144..208)
  addSidewalkAndCurb(155.8, 176.5, 3.0, 62, 157.15, 176.5, 0.45, 62);
  addSidewalkAndCurb(174.2, 176.5, 3.0, 62, 172.85, 176.5, 0.45, 62);

  // Parallel Street West (z = 120, x = -80..141)
  addSidewalkAndCurb(30.5, 111.2, 221, 3.0, 30.5, 112.55, 221, 0.45);
  addSidewalkAndCurb(30.5, 128.8, 221, 3.0, 30.5, 127.45, 221, 0.45);
  // Outer cap West end of T-junction (-98.8, z = 109..131)
  addSidewalkAndCurb(-99.2, 120, 3.0, 22, -97.85, 120, 0.45, 22);

  // 3. Full 2-Lane Roundabout at (165, 120)
  const rb = road.roundabout;
  if (rb) {
    const rbRingGeo = new THREE.RingGeometry(rb.innerRadius - 0.15, rb.outerRadius + 0.35, 64);
    rbRingGeo.rotateX(-Math.PI / 2);
    const rbRing = new THREE.Mesh(rbRingGeo, plainAsphaltMat);
    rbRing.position.set(rb.x, 0.098, rb.z);
    rbRing.receiveShadow = true;
    parent.add(rbRing);

    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const innerLineGeo = new THREE.RingGeometry(rb.innerRadius + 0.15, rb.innerRadius + 0.34, 64);
    innerLineGeo.rotateX(-Math.PI / 2);
    const innerLine = new THREE.Mesh(innerLineGeo, lineMat);
    innerLine.position.set(rb.x, 0.105, rb.z);
    parent.add(innerLine);

    // Dashed lane divider at mid-radius R = 16.5m
    const dashCount = 32;
    const dashGeo = new THREE.BoxGeometry(0.18, 0.012, 1.75);
    const dashInst = new THREE.InstancedMesh(dashGeo, lineMat, dashCount);
    const dummy = new THREE.Object3D();
    const midR = (rb.innerRadius + rb.outerRadius) * 0.5;
    for (let k = 0; k < dashCount; k++) {
      const a = (k / dashCount) * Math.PI * 2;
      dummy.position.set(rb.x + Math.cos(a) * midR, 0.105, rb.z + Math.sin(a) * midR);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      dashInst.setMatrixAt(k, dummy.matrix);
    }
    dashInst.computeBoundingSphere();
    parent.add(dashInst);

    // Central Landscaped Island + Curb + Monument + Trees + Collider
    const islandCurb = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.innerRadius, rb.innerRadius + 0.35, 0.28, 48),
      curbMat,
    );
    islandCurb.position.set(rb.x, 0.14, rb.z);
    islandCurb.receiveShadow = true;

    const grassIslandMat = new THREE.MeshStandardMaterial({ color: 0x3b7a32, roughness: 0.92 });
    const islandGrass = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.innerRadius - 0.32, rb.innerRadius - 0.1, 0.42, 48),
      grassIslandMat,
    );
    islandGrass.position.set(rb.x, 0.24, rb.z);
    islandGrass.receiveShadow = true;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      metalness: 0.5,
      roughness: 0.25,
    });
    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.7, 0.9, 24), stoneMat);
    ped1.position.set(rb.x, 0.85, rb.z);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 3.8, 16), stoneMat);
    column.position.set(rb.x, 3.1, rb.z);
    column.castShadow = true;
    const crownOrb = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), goldMat);
    crownOrb.position.set(rb.x, 5.4, rb.z);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x2d6a2e, roughness: 0.85 });
    for (let t = 0; t < 4; t++) {
      const ta = t * (Math.PI * 0.5) + Math.PI * 0.25;
      const tx = rb.x + Math.cos(ta) * 6.0;
      const tz = rb.z + Math.sin(ta) * 6.0;
      const trk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.1, 7), trunkMat);
      trk.position.set(tx, 1.3, tz);
      const crn = new THREE.Mesh(new THREE.ConeGeometry(1.45, 4.0, 8), treeMat);
      crn.position.set(tx, 3.6, tz);
      crn.castShadow = true;
      parent.add(trk, crn);
    }

    parent.add(islandCurb, islandGrass, ped1, column, crownOrb);

    obstacles.push({
      kind: 'circle',
      x: rb.x,
      z: rb.z,
      radius: rb.innerRadius - 0.1,
      label: 'центральний острівець кругового руху',
    });

    // Outer curb + sidewalk blocks around the 3 closed arcs (open at East 0, South PI/2, West PI)
    const arcRanges: [number, number][] = [
      [0.37, Math.PI * 0.5 - 0.37],
      [Math.PI * 0.5 + 0.37, Math.PI - 0.37],
      [Math.PI + 0.37, Math.PI * 2 - 0.37],
    ];
    const outerCurbPts: number[] = [];
    for (const [aStart, aEnd] of arcRanges) {
      const steps = Math.max(4, Math.round((aEnd - aStart) / 0.085));
      for (let s = 0; s <= steps; s++) {
        outerCurbPts.push(aStart + (s / steps) * (aEnd - aStart));
      }
    }
    const oCurbGeo = new THREE.BoxGeometry(0.55, 0.22, 2.1);
    const oWalkGeo = new THREE.BoxGeometry(2.6, 0.12, 2.3);
    const oCurbInst = new THREE.InstancedMesh(oCurbGeo, curbMat, outerCurbPts.length);
    const oWalkInst = new THREE.InstancedMesh(oWalkGeo, swMat, outerCurbPts.length);
    outerCurbPts.forEach((ang, idx) => {
      dummy.position.set(
        rb.x + Math.cos(ang) * (rb.outerRadius + 0.35),
        0.13,
        rb.z + Math.sin(ang) * (rb.outerRadius + 0.35),
      );
      dummy.rotation.set(0, -ang, 0);
      dummy.updateMatrix();
      oCurbInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(
        rb.x + Math.cos(ang) * (rb.outerRadius + 1.85),
        0.09,
        rb.z + Math.sin(ang) * (rb.outerRadius + 1.85),
      );
      dummy.updateMatrix();
      oWalkInst.setMatrixAt(idx, dummy.matrix);
    });
    oCurbInst.computeBoundingSphere();
    oWalkInst.computeBoundingSphere();
    parent.add(oCurbInst, oWalkInst);

    // Crosswalks at all 3 roundabout entrances
    const cwSouth = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 3.2), cwMat);
    cwSouth.rotation.x = -Math.PI / 2;
    cwSouth.position.set(rb.x, 0.104, rb.z + rb.outerRadius + 1.8);

    const cwWest = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.2), cwMat);
    cwWest.rotation.x = -Math.PI / 2;
    cwWest.rotation.z = Math.PI / 2;
    cwWest.position.set(rb.x - rb.outerRadius - 1.8, 0.104, rb.z);

    const cwEast = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.2), cwMat);
    cwEast.rotation.x = -Math.PI / 2;
    cwEast.rotation.z = Math.PI / 2;
    cwEast.position.set(rb.x + rb.outerRadius + 1.8, 0.104, rb.z);

    parent.add(cwSouth, cwWest, cwEast);

    // Signs: 4.10 Roundabout + 2.1 Yield at all 3 roundabout approaches
    const rbSignSpecs = [
      { tex: textures.signs.roundabout, w: 1.32, h: 1.32, isCircle: true, isTriangle: false },
      { tex: textures.signs.yield, w: 1.32, h: 1.32, isCircle: false, isTriangle: true },
    ];
    // South approach (heading North: 0, -1)
    buildWorldSignPost(parent, rb.x + 8.3, rb.z + rb.outerRadius + 5.0, 0, -1, rbSignSpecs, obstacles);
    // West approach (heading East: +1, 0)
    buildWorldSignPost(parent, rb.x - rb.outerRadius - 5.0, rb.z + 8.0, 1, 0, rbSignSpecs, obstacles);
    // East approach (heading West: -1, 0)
    buildWorldSignPost(parent, rb.x + rb.outerRadius + 5.0, rb.z - 8.0, -1, 0, rbSignSpecs, obstacles);
  }

  // Yield sign where Parallel Street merges back onto the main road (heading South-East)
  buildWorldSignPost(
    parent,
    349,
    182,
    0.5,
    0.86,
    [{ tex: textures.signs.yield, w: 1.32, h: 1.32, isCircle: false, isTriangle: true }],
    obstacles,
  );

  // 4. City Buildings flanking Parallel Street (North side z=94 and South side z=152)
  const northBldgXs = [-122, -55, -20, 15, 50, 85, 120, 212, 250];
  northBldgXs.forEach((bx, idx) => {
    const bw = 16 + ((idx * 7) % 6);
    const bd = 13 + ((idx * 5) % 5);
    const bh = 12 + ((idx * 11) % 18);
    const tex = textures.buildingFacades[idx % textures.buildingFacades.length];
    const bldg = createBuilding(bw, bd, bh, tex);
    bldg.position.set(bx, -0.1, 95);
    bldg.rotation.y = Math.PI;
    parent.add(bldg);
    obstacles.push({
      kind: 'box',
      x: bx,
      z: 95,
      halfW: bw * 0.5 + 0.3,
      halfD: bd * 0.5 + 0.3,
      cos: -1,
      sin: 0,
      label: 'будівля',
    });
  });

  const southBldgXs = [-48, -10, 28, 66, 106, 215];
  southBldgXs.forEach((bx, idx) => {
    const bw = 15 + ((idx * 9) % 6);
    const bd = 13 + ((idx * 3) % 4);
    const bh = 11 + ((idx * 13) % 16);
    const tex = textures.buildingFacades[(idx + 2) % textures.buildingFacades.length];
    const bldg = createBuilding(bw, bd, bh, tex);
    bldg.position.set(bx, -0.1, 151);
    bldg.rotation.y = 0;
    parent.add(bldg);
    obstacles.push({
      kind: 'box',
      x: bx,
      z: 151,
      halfW: bw * 0.5 + 0.3,
      halfD: bd * 0.5 + 0.3,
      cos: 1,
      sin: 0,
      label: 'будівля',
    });
  });

  // 5. Street Lamps along Parallel Street, Cross Streets & Roundabout
  const addSecLamp = (lx: number, lz: number, rotY: number, side: number) => {
    lampPositions.push({ pos: new THREE.Vector3(lx, 0, lz), rotY, side });
    obstacles.push({ kind: 'circle', x: lx, z: lz, radius: 0.35, label: 'ліхтарний стовп' });
  };
  for (let x = -65; x <= 130; x += 38) {
    addSecLamp(x, 111.5, Math.PI * 0.5, 1);
    addSecLamp(x, 128.5, -Math.PI * 0.5, 1);
  }
  for (let z = 142; z <= 198; z += 28) {
    addSecLamp(-98.5, z, Math.PI, 1);
    addSecLamp(-81.5, z, 0, 1);
  }
  for (let z = 152; z <= 198; z += 26) {
    addSecLamp(156.5, z, Math.PI, 1);
    addSecLamp(173.5, z, 0, 1);
  }
  if (rb) {
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      addSecLamp(
        rb.x + Math.cos(ang) * (rb.outerRadius + 1.4),
        rb.z + Math.sin(ang) * (rb.outerRadius + 1.4),
        -ang + Math.PI * 0.5,
        1,
      );
    }
  }
}

export function buildWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  road: RoadNetwork,
  textures: RoadTextures,
  isSoftwareGl: boolean,
): WorldEnvironment {
  let envTex = createSkyReflectionEnv(renderer, 'day');
  scene.environment = envTex;

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x3f4d36, 0.72);
  worldGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
  sunLight.position.set(160, 220, 140);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 20;
    sunLight.shadow.camera.far = 750;
    const d = 180;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.03;
  }
  worldGroup.add(sunLight);
  worldGroup.add(sunLight.target);

  const skyColor = new THREE.Color(0x9ec5e8);
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(0x9ec5e8, 0.0022);

  const obstacles: WorldObstacle[] = [];

  // 1. Terrain, 4-lane Road, Shoulders & Sidewalks
  worldGroup.add(buildTerrain(road, textures));
  worldGroup.add(buildRoadRibbon(road, textures));
  if (road.trackId === 'city_highway') {
    worldGroup.add(buildHighwayShoulders(road));
    worldGroup.add(buildSidewalks(road, textures));
  }

  // 2. Drivable Cross-streets at signalized intersections (South dead-end arm +58m; North arm open to Parallel Street!)
  if (road.trafficLights.length > 0) {
    const crossStreetMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltCityOpen,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const crossCurbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
    const endBarrierRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const endBarrierWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

    for (const tl of road.trafficLights) {
      const cGroup = new THREE.Group();
      cGroup.position.set(tl.pos.x, tl.pos.y, tl.pos.z);
      const rotY = Math.atan2(-tl.tangent.x, -tl.tangent.z);
      cGroup.rotation.y = rotY;
      worldGroup.add(cGroup);

      // Local +X = South (+d), -X = North (-d). Cross-street spans intersection core & South arm (-11..+58)
      const crossMesh = new THREE.Mesh(new THREE.BoxGeometry(69, 0.08, 15.6), crossStreetMat);
      crossMesh.position.set(23.5, 0.056, 0);
      crossMesh.receiveShadow = true;
      cGroup.add(crossMesh);

      // Curbs & turnaround barrier ONLY on South arm (+X); North arm (-X) connects through to Parallel Street
      for (const edgeZ of [-8.2, 8.2]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(47.5, 0.18, 0.85), crossCurbMat);
        curb.position.set(34.2, 0.12, edgeZ);
        cGroup.add(curb);
      }
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.05, 16.0), crossCurbMat);
      endWall.position.set(56.8, 0.52, 0);
      cGroup.add(endWall);
      for (let b = 0; b < 10; b++) {
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.34, 1.56),
          b % 2 === 0 ? endBarrierRed : endBarrierWhite,
        );
        seg.position.set(56.75, 1.2, -7.02 + b * 1.56);
        cGroup.add(seg);
      }
      addOrientedBoxObstacle(
        obstacles,
        tl.pos,
        rotY,
        57.0,
        0,
        0.7,
        8.2,
        'кінець бічної вулиці',
      );
    }
  }

  // 3. Widened Crosswalk markings & 2-lane stop lines
  if (road.crosswalkPositionsS.length > 0 || road.trafficLights.length > 0) {
    const crossMat = new THREE.MeshStandardMaterial({
      map: textures.crosswalk,
      transparent: true,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stopLineMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    for (const sPos of road.crosswalkPositionsS) {
      const sample = road.getSampleAtS(sPos);
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(15.8, 3.8), crossMat);
      cw.rotation.x = -Math.PI / 2;
      cw.rotation.z = -Math.atan2(sample.tangent.x, sample.tangent.z);
      cw.position.copy(sample.pos).setY(sample.pos.y + 0.118);
      worldGroup.add(cw);
    }

    for (const tl of road.trafficLights) {
      const sFwd = road.getSampleAtS(tl.stopLineS);
      const lineFwd = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.5), stopLineMat);
      lineFwd.rotation.x = -Math.PI / 2;
      lineFwd.rotation.z = -Math.atan2(sFwd.tangent.x, sFwd.tangent.z);
      lineFwd.position.copy(sFwd.pos).addScaledVector(sFwd.right, 4.1);
      lineFwd.position.y += 0.122;
      worldGroup.add(lineFwd);

      const sOpp = road.getSampleAtS(tl.oppStopLineS);
      const lineOpp = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.5), stopLineMat);
      lineOpp.rotation.x = -Math.PI / 2;
      lineOpp.rotation.z = -Math.atan2(sOpp.tangent.x, sOpp.tangent.z);
      lineOpp.position.copy(sOpp.pos).addScaledVector(sOpp.right, -4.1);
      lineOpp.position.y += 0.122;
      worldGroup.add(lineOpp);
    }
  }

  // 4. Traffic Light Poles
  const trafficLightVisuals: TrafficLightVisual[] = [];
  for (const tl of road.trafficLights) {
    const fwdSample = road.getSampleAtS(road.wrapS(tl.s + 10.5));
    const fwdRig = createTrafficLightPole(tl.id, fwdSample.pos, fwdSample.tangent, fwdSample.right);
    worldGroup.add(fwdRig.group);
    trafficLightVisuals.push(fwdRig.visual);
    obstacles.push({
      kind: 'circle',
      x: fwdRig.group.position.x,
      z: fwdRig.group.position.z,
      radius: 0.45,
      label: 'опора світлофора',
    });

    const oppSample = road.getSampleAtS(road.wrapS(tl.s - 10.5));
    const oppRig = createTrafficLightPole(
      tl.id,
      oppSample.pos,
      oppSample.tangent.clone().negate(),
      oppSample.right.clone().negate(),
    );
    worldGroup.add(oppRig.group);
    trafficLightVisuals.push(oppRig.visual);
    obstacles.push({
      kind: 'circle',
      x: oppRig.group.position.x,
      z: oppRig.group.position.z,
      radius: 0.45,
      label: 'опора світлофора',
    });
  }

  // 5. Road Signs
  for (const sp of road.signPlacements) {
    const signGroup = createRoadSign(road, sp, textures);
    worldGroup.add(signGroup);
    obstacles.push({
      kind: 'circle',
      x: signGroup.position.x,
      z: signGroup.position.z,
      radius: 0.35,
      label: 'дорожній знак',
    });
  }

  // 6. City Buildings (skipping intersections AND right-side drive-in zones & side corridors!)
  if (road.trackId === 'city_highway') {
    for (let i = 0; i < road.samples.length; i += 9) {
      const sample = road.samples[i];
      if (sample.zone !== 'city') continue;

      let nearCross = false;
      for (const tl of road.trafficLights) {
        if (Math.abs(road.signedDeltaS(sample.s, tl.s)) < 28) {
          nearCross = true;
          break;
        }
      }
      if (nearCross) continue;

      for (const side of [-1, 1]) {
        if (side === -1 && Math.abs(road.signedDeltaS(sample.s, road.parallelMergeS)) < 28) {
          continue;
        }
        if (side === 1) {
          const hasRightFeature =
            road.getParkingZoneAtS(sample.s) !== null ||
            road.getParkingZoneAtS(road.wrapS(sample.s - 14)) !== null ||
            road.getParkingZoneAtS(road.wrapS(sample.s + 14)) !== null ||
            road.getSideCorridorAtS(sample.s) !== null ||
            road.getSideCorridorAtS(road.wrapS(sample.s - 14)) !== null ||
            road.getSideCorridorAtS(road.wrapS(sample.s + 14)) !== null;
          if (hasRightFeature) continue;
        }

        const seed = i * 3 + side;
        const bw = 14 + ((seed * 17) % 10);
        const bd = 13 + ((seed * 23) % 8);
        const bh = 11 + ((seed * 31) % 24);
        const tex = textures.buildingFacades[Math.abs(seed) % textures.buildingFacades.length];
        const bldg = createBuilding(bw, bd, bh, tex);
        const offsetDist = ROAD_HALF_WIDTH + 9.8 + bd * 0.5;
        const bPos = sample.pos.clone().addScaledVector(sample.right, side * offsetDist);
        if (road.isNearSecondaryRoad(bPos.x, bPos.z, 10)) continue;
        const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
        bldg.position.set(bPos.x, sample.pos.y - 0.1, bPos.z);
        bldg.rotation.y = rotY;
        worldGroup.add(bldg);
        obstacles.push({
          kind: 'box',
          x: bPos.x,
          z: bPos.z,
          halfW: bw * 0.5 + 0.3,
          halfD: bd * 0.5 + 0.3,
          cos: Math.cos(rotY),
          sin: Math.sin(rotY),
          label: 'будівля',
        });
      }
    }

    // 6b. Special Drive-In Landmarks: House+Garage, Courtyard, Street Parking, Dead-End, Shopping Mall
    buildHouseAndGarage(worldGroup as unknown as THREE.Scene, road, obstacles);
    buildCourtyardDriveIn(worldGroup, road, textures, obstacles);
    buildStreetParkingPocket(worldGroup as unknown as THREE.Scene, road, obstacles);
    buildDeadEndStreet(worldGroup, road, textures, obstacles);
    buildShoppingMallAndParking(worldGroup as unknown as THREE.Scene, road, textures, obstacles);
  } else {
    buildSpeedCircuitFeatures(worldGroup, road, textures, obstacles);
  }

  // 6c. Countryside Road Narrowing Zone (2 -> 1 -> 2) & Animated Railway Crossing
  if (road.hasNarrowingZone) {
    buildNarrowingZone(worldGroup as unknown as THREE.Scene, road, obstacles);
  }
  let updateRailwayMeshes = () => {};
  const trainWorldPos = new THREE.Vector3(0, -100, 0);
  if (road.hasRailCrossing) {
    const railRes = buildRailwayCrossing(worldGroup as unknown as THREE.Scene, road, obstacles);
    updateRailwayMeshes = railRes.updateRailwayMeshes;
    trainWorldPos.copy(railRes.trainWorldPos);
  }

  // 7. Street Lamps (skipping intersections & right-side drive-ins)
  const lampBulbsMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const lampPoleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.35,
  });
  const lampPositions: { pos: THREE.Vector3; rotY: number; side: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 14) {
    const s = road.samples[i];
    if (s.zone !== 'city') continue;
    let nearTl = false;
    for (const tl of road.trafficLights) {
      if (Math.abs(road.signedDeltaS(s.s, tl.s)) < 12.5) {
        nearTl = true;
        break;
      }
    }
    if (nearTl) continue;

    for (const side of [-1, 1]) {
      if (side === -1 && road.isSecondaryJunctionOnLeftAtS(s.s)) {
        continue;
      }
      if (
        side === 1 &&
        (road.getParkingZoneAtS(s.s) !== null || road.getSideCorridorAtS(s.s) !== null)
      ) {
        continue;
      }

      const p = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 1.15));
      lampPositions.push({
        pos: p,
        rotY: Math.atan2(-s.tangent.x, -s.tangent.z) + (side === 1 ? 0 : Math.PI),
        side,
      });
      obstacles.push({
        kind: 'circle',
        x: p.x,
        z: p.z,
        radius: 0.35,
        label: 'ліхтарний стовп',
      });
    }
  }
  buildParallelStreetAndRoundabout(worldGroup, road, textures, obstacles, lampPositions);
  if (lampPositions.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.8, 8);
    const poleInst = new THREE.InstancedMesh(poleGeo, lampPoleMat, lampPositions.length);
    const bulbGeo = new THREE.BoxGeometry(0.65, 0.14, 0.28);
    const bulbInst = new THREE.InstancedMesh(bulbGeo, lampBulbsMat, lampPositions.length);
    const dummy = new THREE.Object3D();

    lampPositions.forEach((lp, idx) => {
      dummy.position.set(lp.pos.x, lp.pos.y + 2.9, lp.pos.z);
      dummy.rotation.set(0, lp.rotY, 0);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lp.pos.x, lp.pos.y + 5.75, lp.pos.z);
      dummy.translateX(-0.45 * lp.side);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(idx, dummy.matrix);
    });
    poleInst.computeBoundingSphere();
    bulbInst.computeBoundingSphere();
    worldGroup.add(poleInst, bulbInst);
  }

  // 8. Instanced Guardrail Posts along Countryside Curves / Speed Circuit (keep open at Railway Crossing)
  const guardrailPosts: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 4) {
    const s = road.samples[i];
    if (road.trackId === 'city_highway' && s.zone !== 'countryside') continue;
    if (road.hasRailCrossing && Math.abs(road.signedDeltaS(s.s, road.railCrossing.s)) < 12) continue;

    for (const side of [-1, 1]) {
      const dist = road.trackId === 'speed_circuit' ? ROAD_HALF_WIDTH + 1.05 : ROAD_HALF_WIDTH + 0.65;
      const p = s.pos.clone().addScaledVector(s.right, side * dist);
      guardrailPosts.push({
        pos: p,
        rotY: Math.atan2(-s.tangent.x, -s.tangent.z),
      });
    }
  }
  if (guardrailPosts.length > 0) {
    const postGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.65,
      roughness: 0.45,
    });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, guardrailPosts.length);
    const railGeo = new THREE.BoxGeometry(0.08, 0.24, 3.05);
    const railInst = new THREE.InstancedMesh(railGeo, postMat, guardrailPosts.length);

    const dummy = new THREE.Object3D();
    guardrailPosts.forEach((gp, idx) => {
      dummy.position.set(gp.pos.x, gp.pos.y + 0.36, gp.pos.z);
      dummy.rotation.set(0, gp.rotY, 0);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(gp.pos.x, gp.pos.y + 0.56, gp.pos.z);
      dummy.updateMatrix();
      railInst.setMatrixAt(idx, dummy.matrix);
    });
    postInst.computeBoundingSphere();
    railInst.computeBoundingSphere();
    worldGroup.add(postInst, railInst);
  }

  // 8b. Highway Reflective Delineator Posts
  const delineators: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 10) {
    const s = road.samples[i];
    if (road.trackId !== 'city_highway' || s.zone !== 'countryside') continue;
    if (road.hasRailCrossing && Math.abs(road.signedDeltaS(s.s, road.railCrossing.s)) < 14) continue;
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 0.48));
      delineators.push({
        pos: p,
        rotY: Math.atan2(-s.tangent.x, -s.tangent.z),
      });
    }
  }
  if (delineators.length > 0) {
    const delGeo = new THREE.BoxGeometry(0.11, 0.96, 0.06);
    const delMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const refGeo = new THREE.BoxGeometry(0.12, 0.16, 0.07);
    const refMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const delInst = new THREE.InstancedMesh(delGeo, delMat, delineators.length);
    const refInst = new THREE.InstancedMesh(refGeo, refMat, delineators.length);
    const dummy = new THREE.Object3D();
    delineators.forEach((d, idx) => {
      dummy.position.set(d.pos.x, d.pos.y + 0.48, d.pos.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.updateMatrix();
      delInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(d.pos.x, d.pos.y + 0.82, d.pos.z);
      dummy.updateMatrix();
      refInst.setMatrixAt(idx, dummy.matrix);
    });
    delInst.computeBoundingSphere();
    refInst.computeBoundingSphere();
    worldGroup.add(delInst, refInst);
  }

  // 9. Instanced Trees (clear of widened road, Mall lot, Courtyard, Dead-End, Grandstand & Railway)
  const treeCoords: { x: number; y: number; z: number; scale: number; tint: THREE.Color }[] = [];
  for (let i = 0; i < 480; i++) {
    const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const rz = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const x = (Math.abs(rx) - 0.5) * 1400;
    const z = (Math.abs(rz) - 0.5) * 1100 - 70;

    const sd = road.worldToTrackSD(x, z);
    const minMargin =
      road.trackId === 'speed_circuit' ? 28 : sd.sample.zone === 'city' ? 64 : 18.0;
    if (Math.abs(sd.d) < minMargin) continue;
    if (
      road.trackId === 'city_highway' &&
      sd.sample.zone === 'city' &&
      (Math.abs(x + 90) < 22 ||
        Math.abs(x - 165) < 22 ||
        Math.abs(x + 152) < 24 ||
        Math.abs(x - 102) < 20)
    ) {
      continue;
    }
    if (road.isNearSecondaryRoad(x, z, 22)) continue;
    if (road.hasRailCrossing && Math.abs(road.signedDeltaS(sd.s, road.railCrossing.s)) < 18) continue;

    const y = road.groundHeightAt(x, z);
    const scale = 0.8 + Math.abs(Math.sin(i * 3.1)) * 0.65;
    const greenShift = 0.85 + Math.abs(Math.cos(i * 5.7)) * 0.3;
    const tint = new THREE.Color(0.18 * greenShift, 0.38 * greenShift, 0.16 * greenShift);
    treeCoords.push({ x, y, z, scale, tint });
  }

  if (treeCoords.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.8, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.92 });
    const crownGeo = new THREE.ConeGeometry(1.9, 5.4, 8);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCoords.length);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;

    const dummy = new THREE.Object3D();
    treeCoords.forEach((tc, idx) => {
      dummy.position.set(tc.x, tc.y + 1.35 * tc.scale, tc.z);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.scale.setScalar(tc.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tc.x, tc.y + 4.3 * tc.scale, tc.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
      crowns.setColorAt(idx, tc.tint);

      obstacles.push({
        kind: 'circle',
        x: tc.x,
        z: tc.z,
        radius: 0.6 * tc.scale,
        label: 'дерево',
      });
    });
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    worldGroup.add(trunks, crowns);
  }

  let currentTod: TimeOfDay = 'day';
  const setTimeOfDay = (tod: TimeOfDay) => {
    if (tod !== currentTod) {
      currentTod = tod;
      const nextEnv = createSkyReflectionEnv(renderer, tod);
      scene.environment = nextEnv;
      envTex.dispose();
      envTex = nextEnv;
    }

    if (tod === 'day') {
      scene.background = new THREE.Color(0x9ec5e8);
      (scene.fog as THREE.FogExp2).color.setHex(0x9ec5e8);
      (scene.fog as THREE.FogExp2).density = 0.002;
      sunLight.color.setHex(0xfff4dc);
      sunLight.intensity = 1.95;
      sunLight.position.set(160, 220, 140);
      hemiLight.color.setHex(0x93c5fd);
      hemiLight.groundColor.setHex(0x3f4d36);
      hemiLight.intensity = 0.72;
      lampBulbsMat.emissiveIntensity = 0.15;
    } else if (tod === 'sunset') {
      scene.background = new THREE.Color(0xd98a5f);
      (scene.fog as THREE.FogExp2).color.setHex(0xd98a5f);
      (scene.fog as THREE.FogExp2).density = 0.0026;
      sunLight.color.setHex(0xff9e5e);
      sunLight.intensity = 1.55;
      sunLight.position.set(-280, 65, 90);
      hemiLight.color.setHex(0xfdba74);
      hemiLight.groundColor.setHex(0x2d2438);
      hemiLight.intensity = 0.55;
      lampBulbsMat.emissiveIntensity = 1.4;
    } else {
      scene.background = new THREE.Color(0x0b1021);
      (scene.fog as THREE.FogExp2).color.setHex(0x0b1021);
      (scene.fog as THREE.FogExp2).density = 0.0038;
      sunLight.color.setHex(0x7c97c7);
      sunLight.intensity = 0.32;
      sunLight.position.set(-100, 180, -120);
      hemiLight.color.setHex(0x1e293b);
      hemiLight.groundColor.setHex(0x090d16);
      hemiLight.intensity = 0.32;
      lampBulbsMat.emissiveIntensity = 2.6;
    }
  };

  const updateTrafficLightMeshes = () => {
    for (const vis of trafficLightVisuals) {
      const node = road.trafficLights.find((n) => n.id === vis.nodeId);
      if (!node) continue;
      vis.redMat.emissiveIntensity = node.state === 'red' ? 2.4 : 0.05;
      vis.yellowMat.emissiveIntensity = node.state === 'yellow' ? 2.4 : 0.05;
      vis.greenMat.emissiveIntensity = node.state === 'green' ? 2.4 : 0.05;
    }
  };

  const dispose = () => {
    scene.remove(worldGroup);
    worldGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const val of Object.values(m)) {
            if (val instanceof THREE.Texture && val.userData?.localWorldTex) {
              val.dispose();
            }
          }
          m.dispose();
        }
      }
    });
    if (scene.environment === envTex) {
      scene.environment = null;
    }
    envTex.dispose();
  };

  return {
    trafficLightVisuals,
    obstacles,
    sunLight,
    hemiLight,
    lampBulbsMat,
    trainWorldPos,
    setTimeOfDay,
    updateTrafficLightMeshes,
    updateRailwayMeshes,
    dispose,
  };
}
