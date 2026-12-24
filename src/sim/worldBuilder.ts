import * as THREE from 'three';
import type { TimeOfDay } from '../types/sim';
import { RoadNetwork, ROAD_HALF_WIDTH, SECONDARY_HALF_WIDTH } from './roadSystem';
import type { RoadTextures } from './textures';
import { createTrafficVehicle, type TrafficVehicleKind } from './vehicleModels';
import {
  createCityPedestrians,
  updatePedestrians,
  type PedestrianInstance,
} from './characterAndPedestrians';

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
  useCrossState?: boolean;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

export const PRISON_CELL_CENTER = { x: 196, y: 0, z: 268 };

export type WorldObstacle =
  | {
      kind: 'circle';
      x: number;
      z: number;
      radius: number;
      label: string;
      minY?: number;
      maxY?: number;
    }
  | {
      kind: 'box';
      x: number;
      z: number;
      halfW: number;
      halfD: number;
      cos: number;
      sin: number;
      label: string;
      minY?: number;
      maxY?: number;
    };

export interface BenchSpot {
  id: string;
  label: string;
  x: number;
  yBase: number;
  z: number;
  rotY: number;
}

export interface WorldEnvironment {
  trafficLightVisuals: TrafficLightVisual[];
  obstacles: WorldObstacle[];
  benches: BenchSpot[];
  pedestrians: PedestrianInstance[];
  prisonCellPos: THREE.Vector3;
  prisonBedPos: THREE.Vector3;
  prisonExitPos: THREE.Vector3;
  impoundSpotPos: { x: number; y: number; z: number; heading: number };
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  lampBulbsMat: THREE.MeshStandardMaterial;
  trainWorldPos: THREE.Vector3;
  setTimeOfDay: (tod: TimeOfDay) => void;
  updateTrafficLightMeshes: () => void;
  updateRailwayMeshes: () => void;
  updatePedestrians: (dt: number) => void;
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
  const highwayBreakIndices: number[] = [];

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
    if (road.trackId === 'city_highway') {
      if (samp.zone === 'city') {
        if (road.isIntersectionCoreAtS(samp.s)) {
          target = cityOpenIndices;
        } else if (road.isDoubleSolidExemptAtS(samp.s)) {
          target = cityBreakIndices;
        } else {
          target = cityIndices;
        }
      } else if (road.isDoubleSolidExemptAtS(samp.s)) {
        target = highwayBreakIndices;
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
    ...highwayBreakIndices,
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
  offset += highwayIndices.length;
  geo.addGroup(offset, highwayBreakIndices.length, 4);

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
  const highwayBreakMat = new THREE.MeshStandardMaterial({
    map: road.trackId === 'speed_circuit' ? textures.asphaltTrack : textures.asphaltHighwayBreak,
    roughness: road.trackId === 'speed_circuit' ? 0.8 : 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geo, [cityMat, cityBreakMat, cityOpenMat, highwayMat, highwayBreakMat]);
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

      // Leave sidewalk open at intersections / parallel merge / secondary cross-streets on left side
      if (sideSign === -1 && road.isSecondaryJunctionOnLeftAtS(road.samples[i].s)) {
        continue;
      }

      // Leave sidewalk open at West Blvd south & East St south crossings, parking zones, underground ramp, courtyard, dead-end on right side
      if (
        sideSign === 1 &&
        (Math.abs(road.signedDeltaS(road.samples[i].s, road.westBoulevardS)) < 11.5 ||
          (road.eastSouthStreetS >= 0 &&
            Math.abs(road.signedDeltaS(road.samples[i].s, road.eastSouthStreetS)) < 11.5))
      ) {
        continue;
      }
      if (sideSign === 1 && road.getParkingZoneAtS(road.samples[i].s) !== null) {
        continue;
      }
      if (sideSign === 1 && road.undergroundParking) {
        const ug = road.undergroundParking;
        if (Math.abs(road.signedDeltaS(road.samples[i].s, ug.centerS)) < 6.0) {
          continue;
        }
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
  roadHalfWidth = ROAD_HALF_WIDTH,
  useCrossState = false,
): { group: THREE.Group; visual: TrafficLightVisual } {
  const group = new THREE.Group();
  const polePos = pos.clone().addScaledVector(right, roadHalfWidth + 0.85);
  group.position.copy(polePos);

  const angle = Math.atan2(-tangent.x, -tangent.z);
  group.rotation.y = angle;

  const isCompact = roadHalfWidth < 7.8;
  const mastH = isCompact ? 6.4 : 7.1;
  const armLen = isCompact ? 4.8 : 6.4;
  const armCenterX = isCompact ? -2.35 : -3.1;
  const housingX = isCompact ? -3.45 : -4.35;
  const armY = isCompact ? 6.05 : 6.75;
  const housingY = isCompact ? 5.22 : 5.9;

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    roughness: 0.35,
    metalness: 0.78,
  });

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, mastH, 12), steelMat);
  mast.position.y = mastH * 0.5;
  mast.castShadow = true;
  group.add(mast);

  // Extended cantilever arm reaching across approaching lanes
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, armLen, 10), steelMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(armCenterX, armY, 0);
  group.add(arm);

  const housing = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 1.98, 0.46),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 }),
  );
  housing.position.set(housingX, housingY, 0);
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
  redLens.position.set(housingX, housingY + 0.62, 0.24);
  const yellowLens = new THREE.Mesh(lensGeo, yellowMat);
  yellowLens.position.set(housingX, housingY, 0.24);
  const greenLens = new THREE.Mesh(lensGeo, greenMat);
  greenLens.position.set(housingX, housingY - 0.62, 0.24);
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
    visual: { nodeId, useCrossState, redMat, yellowMat, greenMat },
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
  minY?: number,
  maxY?: number,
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
    minY,
    maxY,
  });
}

function buildHouseAndGarage(
  scene: THREE.Scene,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
  benches: BenchSpot[],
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

  // Cozy wooden porch bench beside the front door facing the yard & road (-X local)
  const hBenchLocalX = houseX - 5.95; // 17.55 (right in front of house wall 18.7, beside door z=7.5)
  const hBenchLocalZ = houseZ + 3.2; // 10.7 (beside front door step)
  const hBenchLocalRot = -Math.PI * 0.5;
  const hBenchWoodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
  const hBenchIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.4 });
  const hBench = new THREE.Group();
  hBench.position.set(hBenchLocalX, 0.095, hBenchLocalZ);
  hBench.rotation.y = hBenchLocalRot;
  const hSeat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.62), hBenchWoodMat);
  hSeat.position.y = 0.44;
  hSeat.castShadow = true;
  const hBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.1), hBenchWoodMat);
  hBack.position.set(0, 0.72, -0.26);
  hBack.castShadow = true;
  for (const lx of [-0.85, 0.85]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), hBenchIronMat);
    leg.position.set(lx, 0.22, 0);
    hBench.add(leg);
  }
  hBench.add(hSeat, hBack);
  group.add(hBench);

  const hbWorldPos = new THREE.Vector3(hBenchLocalX, 0, hBenchLocalZ)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
    .add(sample.pos);
  const hbWorldRotY = rotY + hBenchLocalRot;
  obstacles.push({
    kind: 'box',
    x: hbWorldPos.x,
    z: hbWorldPos.z,
    halfW: 1.05,
    halfD: 0.35,
    cos: Math.cos(hbWorldRotY),
    sin: Math.sin(hbWorldRotY),
    label: 'лавка біля будинку',
  });
  benches.push({
    id: 'house_bench',
    label: 'Лавка біля будинку',
    x: hbWorldPos.x,
    yBase: sample.pos.y + 0.095,
    z: hbWorldPos.z,
    rotY: hbWorldRotY,
  });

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

  // Workshop Workbench & Orange Tool Cabinet tucked neatly against the rear wall (clear of parking bay!)
  const benchX = innerBackX - 0.42;
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42, metalness: 0.35 });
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

  // Yellow Taxi bay border inside open middle stall #3 (local z = 0)
  const taxiPocketMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const taxiBayOuter = new THREE.Mesh(new THREE.PlaneGeometry(stallWidth - 0.1, stallLen - 0.2), taxiPocketMat);
  taxiBayOuter.rotation.x = -Math.PI / 2;
  taxiBayOuter.position.set(stallCenterX, 0.113, 0);
  const taxiBayInner = new THREE.Mesh(new THREE.PlaneGeometry(stallWidth - 0.48, stallLen - 0.6), bayMat);
  taxiBayInner.rotation.x = -Math.PI / 2;
  taxiBayInner.position.set(stallCenterX, 0.115, 0);
  group.add(taxiBayOuter, taxiBayInner);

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

  // Yellow Taxi parking stall highlight on row 2, stall #10 right in front of Mall atrium
  const mallTaxiMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mallTaxiBox = new THREE.Mesh(new THREE.PlaneGeometry(stallDepth - 0.2, stallWidth - 0.12), mallTaxiMat);
  mallTaxiBox.rotation.x = -Math.PI / 2;
  mallTaxiBox.position.set(31.2, 0.113, stallCenterZs[10]);
  const mallTaxiInner = new THREE.Mesh(new THREE.PlaneGeometry(stallDepth - 0.62, stallWidth - 0.5), lotMat);
  mallTaxiInner.rotation.x = -Math.PI / 2;
  mallTaxiInner.position.set(31.2, 0.115, stallCenterZs[10]);
  group.add(mallTaxiBox, mallTaxiInner);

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

function createGaragePortalSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = '#2563eb';
  ctx.fillRect(16, 20, 88, 88);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 60, 66);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ПІДЗЕМНИЙ ПАРКІНГ -1', 124, 46);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('ЖК «ПАРКОВИЙ» · МАКС. H 2.8 м  ↓', 124, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.localWorldTex = true;
  tex.needsUpdate = true;
  return tex;
}

function buildUndergroundParkingAndBuilding(
  parent: THREE.Object3D,
  road: RoadNetwork,
  textures: RoadTextures,
  obstacles: WorldObstacle[],
): void {
  const ug = road.undergroundParking;
  if (!ug) return;

  const group = new THREE.Group();
  parent.add(group);

  const centerX = (ug.xMin + ug.xMax) * 0.5; // 54
  const hallW = ug.xMax - ug.xMin; // 32
  const hallD = ug.hallZEnd - ug.rampZEnd; // 34
  const hallCenterZ = (ug.rampZEnd + ug.hallZEnd) * 0.5; // 271
  const rampW = ug.rampXMax - ug.rampXMin; // 11.4
  const rampLenZ = ug.rampZEnd - ug.rampZStart; // 21
  const rampDrop = ug.surfaceY - ug.floorY; // 4.18

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x3f4550, roughness: 0.85 });
  const epoxyFloorMat = new THREE.MeshStandardMaterial({
    color: 0x2f3540,
    roughness: 0.48,
    metalness: 0.08,
  });
  const hazardYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const ceilingLightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfffbeb,
    emissiveIntensity: 1.9,
  });
  const plazaMat = new THREE.MeshStandardMaterial({ map: textures.sidewalk, roughness: 0.9 });

  // 1. Entry throat connecting street edge (z=228.4) to ramp start (z=233.0)
  const throat = new THREE.Mesh(
    new THREE.BoxGeometry(rampW, 0.16, ug.rampZStart - ug.throatZStart + 0.6),
    darkConcreteMat,
  );
  throat.position.set(centerX, ug.surfaceY - 0.08, (ug.throatZStart + ug.rampZStart) * 0.5);
  throat.receiveShadow = true;
  group.add(throat);

  // 2. Smoothly sloped descending ramp slab (z=233 -> 254, y=0.08 -> -4.10)
  const rampHypot = Math.hypot(rampLenZ, rampDrop);
  const rampPitch = Math.atan2(rampDrop, rampLenZ);
  const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.36, rampHypot + 0.25), darkConcreteMat);
  rampSlab.position.set(
    centerX,
    (ug.surfaceY + ug.floorY) * 0.5 - 0.18 * Math.cos(rampPitch),
    (ug.rampZStart + ug.rampZEnd) * 0.5 - 0.18 * Math.sin(rampPitch),
  );
  rampSlab.rotation.x = rampPitch;
  rampSlab.receiveShadow = true;
  group.add(rampSlab);

  // Ramp side grip stripes
  for (const sx of [ug.rampXMin + 0.35, ug.rampXMax - 0.35]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, rampHypot), hazardYellowMat);
    stripe.position.set(
      sx,
      (ug.surfaceY + ug.floorY) * 0.5 + 0.015,
      (ug.rampZStart + ug.rampZEnd) * 0.5,
    );
    stripe.rotation.x = rampPitch;
    group.add(stripe);
  }

  // Ramp retaining concrete side walls + safety parapets
  const rampWallH = ug.surfaceY - ug.floorY + 1.1;
  const rampWallCenterY = (ug.floorY + ug.surfaceY + 1.1) * 0.5;
  for (const wallX of [ug.rampXMin - 0.25, ug.rampXMax + 0.25]) {
    const rWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, rampWallH, rampLenZ + 1.2),
      concreteMat,
    );
    rWall.position.set(wallX, rampWallCenterY, (ug.rampZStart + ug.rampZEnd) * 0.5);
    rWall.castShadow = true;
    rWall.receiveShadow = true;
    group.add(rWall);

    const coping = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.12, rampLenZ + 1.2),
      hazardYellowMat,
    );
    coping.position.set(wallX, ug.surfaceY + 1.12, (ug.rampZStart + ug.rampZEnd) * 0.5);
    group.add(coping);

    obstacles.push({
      kind: 'box',
      x: wallX,
      z: (ug.rampZStart + ug.rampZEnd) * 0.5,
      halfW: 0.4,
      halfD: rampLenZ * 0.5 + 0.6,
      cos: 1,
      sin: 0,
      label: 'стіна спуску у паркінг',
      minY: ug.floorY - 0.8,
      maxY: 2.2,
    });
  }

  // 3. Overhead Portal Sign Arch at top of ramp (z=233.2)
  const portalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.4 });
  for (const px of [ug.rampXMin - 0.25, ug.rampXMax + 0.25]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.3, 0.45), portalMat);
    pillar.position.set(px, 1.65, ug.rampZStart + 0.2);
    group.add(pillar);
  }
  const portalBeam = new THREE.Mesh(new THREE.BoxGeometry(rampW + 1.0, 0.95, 0.48), portalMat);
  portalBeam.position.set(centerX, 3.1, ug.rampZStart + 0.2);
  group.add(portalBeam);

  const portalSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.75),
    new THREE.MeshBasicMaterial({ map: createGaragePortalSignTexture() }),
  );
  portalSign.rotation.y = Math.PI;
  portalSign.position.set(centerX, 3.1, ug.rampZStart - 0.06);
  group.add(portalSign);

  // 4. Underground Basement Hall (x=38..70, z=254..288, floor y=-4.10, ceiling y=-0.38)
  const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(hallW + 0.8, 0.3, hallD + 0.8), epoxyFloorMat);
  floorSlab.position.set(centerX, ug.floorY - 0.15, hallCenterZ);
  floorSlab.receiveShadow = true;
  group.add(floorSlab);

  const clearH = ug.ceilingY - ug.floorY; // 3.72m
  const wallCenterY = ug.floorY + clearH * 0.5;

  // Perimeter underground walls + colliders
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, clearH + 0.5, hallD + 0.6), concreteMat);
  westWall.position.set(ug.xMin - 0.3, wallCenterY, hallCenterZ);
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, clearH + 0.5, hallD + 0.6), concreteMat);
  eastWall.position.set(ug.xMax + 0.3, wallCenterY, hallCenterZ);
  const southWall = new THREE.Mesh(new THREE.BoxGeometry(hallW + 1.2, clearH + 0.5, 0.6), concreteMat);
  southWall.position.set(centerX, wallCenterY, ug.hallZEnd + 0.3);
  group.add(westWall, eastWall, southWall);

  // Front underground walls flanking the ramp mouth (x=38..48.3 and x=59.7..70)
  const leftFrontW = ug.rampXMin - ug.xMin;
  const rightFrontW = ug.xMax - ug.rampXMax;
  const frontWallL = new THREE.Mesh(new THREE.BoxGeometry(leftFrontW + 0.4, clearH + 0.5, 0.6), concreteMat);
  frontWallL.position.set(ug.xMin + leftFrontW * 0.5 - 0.1, wallCenterY, ug.rampZEnd);
  const frontWallR = new THREE.Mesh(new THREE.BoxGeometry(rightFrontW + 0.4, clearH + 0.5, 0.6), concreteMat);
  frontWallR.position.set(ug.rampXMax + rightFrontW * 0.5 + 0.1, wallCenterY, ug.rampZEnd);
  group.add(frontWallL, frontWallR);

  const ugMinY = ug.floorY - 0.8;
  const ugMaxY = ug.ceilingY + 0.2;
  obstacles.push(
    { kind: 'box', x: ug.xMin - 0.3, z: hallCenterZ, halfW: 0.45, halfD: hallD * 0.5 + 0.4, cos: 1, sin: 0, label: 'стіна підземного паркінгу', minY: ugMinY, maxY: ugMaxY },
    { kind: 'box', x: ug.xMax + 0.3, z: hallCenterZ, halfW: 0.45, halfD: hallD * 0.5 + 0.4, cos: 1, sin: 0, label: 'стіна підземного паркінгу', minY: ugMinY, maxY: ugMaxY },
    { kind: 'box', x: centerX, z: ug.hallZEnd + 0.3, halfW: hallW * 0.5 + 0.5, halfD: 0.45, cos: 1, sin: 0, label: 'стіна підземного паркінгу', minY: ugMinY, maxY: ugMaxY },
    { kind: 'box', x: ug.xMin + leftFrontW * 0.5, z: ug.rampZEnd, halfW: leftFrontW * 0.5 + 0.2, halfD: 0.45, cos: 1, sin: 0, label: 'стіна підземного паркінгу', minY: ugMinY, maxY: ugMaxY },
    { kind: 'box', x: ug.rampXMax + rightFrontW * 0.5, z: ug.rampZEnd, halfW: rightFrontW * 0.5 + 0.2, halfD: 0.45, cos: 1, sin: 0, label: 'стіна підземного паркінгу', minY: ugMinY, maxY: ugMaxY },
  );

  // Structural Concrete Support Pillars (4 pillars supporting the multi-story apartment building above)
  const pillarCoords = [
    { x: 47.4, z: 263.5 },
    { x: 60.6, z: 263.5 },
    { x: 47.4, z: 277.5 },
    { x: 60.6, z: 277.5 },
  ];
  for (const pc of pillarCoords) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.85, clearH, 0.85), concreteMat);
    col.position.set(pc.x, wallCenterY, pc.z);
    group.add(col);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), hazardYellowMat);
    band.position.set(pc.x, ug.floorY + 0.95, pc.z);
    group.add(band);

    obstacles.push({
      kind: 'box',
      x: pc.x,
      z: pc.z,
      halfW: 0.55,
      halfD: 0.55,
      cos: 1,
      sin: 0,
      label: 'колона паркінгу',
      minY: ugMinY,
      maxY: ugMaxY,
    });
  }

  // Painted underground parking stalls + yellow wheel stops + 2 parked cars
  const bayWidth = 2.9;
  const bayDepth = 5.4;
  for (const sideCfg of [
    { x: ug.xMin + bayDepth * 0.5 + 0.4, stopX: ug.xMin + 1.15, dir: 1 },
    { x: ug.xMax - bayDepth * 0.5 - 0.4, stopX: ug.xMax - 1.15, dir: -1 },
  ]) {
    for (let s = 0; s <= 5; s++) {
      const zLine = 259.5 + s * bayWidth;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(bayDepth, 0.12), whiteLineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(sideCfg.x, ug.floorY + 0.015, zLine);
      group.add(line);
      if (s < 5) {
        const stop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 1.85), hazardYellowMat);
        stop.position.set(sideCfg.stopX, ug.floorY + 0.045, zLine + bayWidth * 0.5);
        group.add(stop);
      }
    }
  }
  for (let b = 0; b <= 4; b++) {
    const xLine = 46.5 + b * 3.2;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 5.4), whiteLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(xLine, ug.floorY + 0.015, ug.hallZEnd - 2.9);
    group.add(line);
  }

  // Two static parked cars underground
  for (const pc of [
    { kind: 'sedan' as TrafficVehicleKind, color: 0, x: ug.xMin + 3.1, z: 259.5 + bayWidth * 1.5, rotY: Math.PI / 2 },
    { kind: 'suv' as TrafficVehicleKind, color: 3, x: ug.xMax - 3.1, z: 259.5 + bayWidth * 3.5, rotY: -Math.PI / 2 },
  ]) {
    const rig = createTrafficVehicle(pc.kind, pc.color);
    rig.root.position.set(pc.x, ug.floorY + 0.01, pc.z);
    rig.root.rotation.y = pc.rotY;
    group.add(rig.root);
    obstacles.push({
      kind: 'box',
      x: pc.x,
      z: pc.z,
      halfW: rig.length * 0.5 + 0.14,
      halfD: rig.width * 0.5 + 0.1,
      cos: 1,
      sin: 0,
      label: 'припарковане авто у підземному паркінгу',
      minY: ugMinY,
      maxY: ugMaxY,
    });
  }

  // Concrete Ceiling Slab (separates underground hall from building above) + Overhead LEDs
  const ceilingSlab = new THREE.Mesh(new THREE.BoxGeometry(hallW + 1.4, 0.44, hallD + 1.2), concreteMat);
  ceilingSlab.position.set(centerX, ug.ceilingY + 0.22, hallCenterZ);
  ceilingSlab.receiveShadow = true;
  group.add(ceilingSlab);

  for (const lz of [261, 271, 281]) {
    for (const lx of [46, 54, 62]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.28), ceilingLightMat);
      strip.position.set(lx, ug.ceilingY - 0.03, lz);
      group.add(strip);
    }
  }
  const ugLight1 = new THREE.PointLight(0xfffbeb, 2.5, 34, 1.3);
  ugLight1.position.set(centerX, ug.ceilingY - 0.4, 263);
  const ugLight2 = new THREE.PointLight(0xfffbeb, 2.5, 34, 1.3);
  ugLight2.position.set(centerX, ug.ceilingY - 0.4, 279);
  group.add(ugLight1, ugLight2);

  // 5. Surface Plaza Decks flanking the ramp pit (covering terrain pit edges cleanly)
  const deckLeftW = ug.rampXMin - 35.0; // 13.3m
  const deckRightW = 73.0 - ug.rampXMax; // 13.3m
  const deckL = new THREE.Mesh(new THREE.BoxGeometry(deckLeftW, 0.14, 62.0), plazaMat);
  deckL.position.set(35.0 + deckLeftW * 0.5 - 0.15, 0.02, 259.5);
  deckL.receiveShadow = true;
  const deckR = new THREE.Mesh(new THREE.BoxGeometry(deckRightW, 0.14, 62.0), plazaMat);
  deckR.position.set(ug.rampXMax + deckRightW * 0.5 + 0.15, 0.02, 259.5);
  deckR.receiveShadow = true;
  group.add(deckL, deckR);

  // 6. Multi-Story Residential Apartment Building DIRECTLY ABOVE the Underground Parking!
  const bldgW = 28.5;
  const bldgD = 25.0;
  const bldgH = 22.0;
  const bldg = createBuilding(bldgW, bldgD, bldgH, textures.buildingFacades[1]);
  bldg.position.set(centerX, 0.05, 271.5);
  bldg.rotation.y = Math.PI;
  group.add(bldg);

  // Surface-only collider so underground cars pass underneath cleanly!
  obstacles.push({
    kind: 'box',
    x: centerX,
    z: 271.5,
    halfW: bldgW * 0.5 + 0.35,
    halfD: bldgD * 0.5 + 0.35,
    cos: 1,
    sin: 0,
    label: 'житловий будинок над паркінгом',
    minY: -0.2,
    maxY: 26,
  });
}

function createPrisonPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = '#fca5a5';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('КАМЕРА №1 · ТЮРМА', 256, 52);
  ctx.fillStyle = '#e5e7eb';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('ПОРУШЕННЯ ПДР · СТ. 286 ККУ', 256, 94);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.localWorldTex = true;
  tex.needsUpdate = true;
  return tex;
}

function createBannerSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  titleHex: string,
  subHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = titleHex;
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 56);
  ctx.fillStyle = subHex;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(subtitle, 256, 96);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.localWorldTex = true;
  tex.needsUpdate = true;
  return tex;
}

function buildPrisonCell(
  parent: THREE.Object3D,
  obstacles: WorldObstacle[],
): { spawnPos: THREE.Vector3; bedPos: THREE.Vector3; exitPos: THREE.Vector3 } {
  const cx = PRISON_CELL_CENTER.x;
  const cy = PRISON_CELL_CENTER.y;
  const cz = PRISON_CELL_CENTER.z;
  const halfSpan = 3.3; // 6.6m x 6.6m cell
  const wallH = 3.6;

  const group = new THREE.Group();
  group.position.set(cx, cy, cz);
  parent.add(group);

  const floorMat = new THREE.MeshStandardMaterial({ color: 0x333942, roughness: 0.85 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
  const extBrickMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
  const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.82, roughness: 0.32 });
  const bunkWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 });
  const mattressMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });

  // Interior Floor & Ceiling
  const floor = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.6, 0.2, halfSpan * 2 + 0.6), floorMat);
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.6, 0.25, halfSpan * 2 + 0.6), wallMat);
  ceiling.position.y = wallH + 0.12;
  group.add(floor, ceiling);

  // Back wall (+Z), Left wall (-X), Right wall (+X)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.6, wallH, 0.35), wallMat);
  backWall.position.set(0, wallH * 0.5, halfSpan);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, halfSpan * 2 + 0.2), wallMat);
  leftWall.position.set(-halfSpan, wallH * 0.5, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, halfSpan * 2 + 0.2), wallMat);
  rightWall.position.set(halfSpan, wallH * 0.5, 0);
  group.add(backWall, leftWall, rightWall);

  // Front wall (-Z) with iron bars
  const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.6, 0.55, 0.35), wallMat);
  frontLintel.position.set(0, wallH - 0.27, -halfSpan);
  const frontCurb = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.6, 0.22, 0.35), wallMat);
  frontCurb.position.set(0, 0.11, -halfSpan);
  group.add(frontLintel, frontCurb);

  for (let bx = -3.0; bx <= 3.0; bx += 0.38) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, wallH - 0.6, 10), ironMat);
    bar.position.set(bx, wallH * 0.5 - 0.08, -halfSpan);
    group.add(bar);
  }
  for (const hy of [1.1, 2.2]) {
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2, 0.055, 0.07), ironMat);
    crossBar.position.set(0, hy, -halfSpan);
    group.add(crossBar);
  }

  // City Prison Precinct Exterior Shell & Roof (south entrance faces southern_avenue at z=291)
  const extRoof = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.3, 10.6), extBrickMat);
  extRoof.position.set(0, wallH + 0.85, 0);
  extRoof.castShadow = true;
  const extLeft = new THREE.Mesh(new THREE.BoxGeometry(2.1, wallH + 0.4, 10.4), extBrickMat);
  extLeft.position.set(-4.65, wallH * 0.5, 0);
  const extRight = new THREE.Mesh(new THREE.BoxGeometry(2.1, wallH + 0.4, 10.4), extBrickMat);
  extRight.position.set(4.65, wallH * 0.5, 0);
  const extNorth = new THREE.Mesh(new THREE.BoxGeometry(11.4, wallH + 0.4, 1.6), extBrickMat);
  extNorth.position.set(0, wallH * 0.5, -4.4);
  const extSouthTop = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.8, 1.4), roofTrimMat);
  extSouthTop.position.set(0, wallH + 0.6, 4.5);
  group.add(extRoof, extLeft, extRight, extNorth, extSouthTop);

  // Exterior paved plaza connecting south facade (z=+5..+27 -> world z=273..295) to southern_avenue sidewalk
  const precinctPlaza = new THREE.Mesh(
    new THREE.BoxGeometry(14.5, 0.08, 22.0),
    new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.9 }),
  );
  precinctPlaza.position.set(0, 0.055, 16.0);
  precinctPlaza.receiveShadow = true;
  group.add(precinctPlaza);

  const prisonSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.65),
    new THREE.MeshBasicMaterial({
      map: createBannerSignTexture(
        'МІСЬКА В’ЯЗНИЦЯ',
        'ІЗОЛЯТОР ТИМЧАСОВОГО ТРИМАННЯ',
        '#111827',
        '#ef4444',
        '#fca5a5',
        '#e5e7eb',
      ),
    }),
  );
  prisonSignMesh.position.set(0, wallH + 0.65, 5.24);
  group.add(prisonSignMesh);

  // Metal bunk bed on East wall
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 2.2), ironMat);
  bedFrame.position.set(halfSpan - 0.78, 0.5, 1.3);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 2.1), mattressMat);
  mattress.position.set(halfSpan - 0.78, 0.64, 1.3);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.42), pillowMat);
  pillow.position.set(halfSpan - 0.78, 0.75, 2.08);
  group.add(bedFrame, mattress, pillow);

  // Small bench on West wall
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 1.5), bunkWoodMat);
  bench.position.set(-halfSpan + 0.55, 0.225, 0.4);
  group.add(bench);

  // Plaque on back wall
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.6),
    new THREE.MeshBasicMaterial({ map: createPrisonPlaqueTexture() }),
  );
  plaque.rotation.y = Math.PI;
  plaque.position.set(0, 2.35, halfSpan - 0.19);
  group.add(plaque);

  // Overhead cell lamp & point light
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.08, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 2.0 }),
  );
  bulb.position.set(0, wallH - 0.06, 0);
  const cellLight = new THREE.PointLight(0xe0f2fe, 2.4, 16, 1.2);
  cellLight.position.set(0, wallH - 0.35, 0);
  group.add(bulb, cellLight);

  // Containment obstacles inside & exterior precinct walls
  obstacles.push(
    { kind: 'box', x: cx, z: cz + halfSpan, halfW: halfSpan + 2.2, halfD: 0.45, cos: 1, sin: 0, label: 'стіна в’язниці', minY: -1, maxY: 6 },
    { kind: 'box', x: cx, z: cz - halfSpan, halfW: halfSpan + 2.2, halfD: 0.55, cos: 1, sin: 0, label: 'ґрати в’язниці', minY: -1, maxY: 6 },
    { kind: 'box', x: cx - halfSpan, z: cz, halfW: 0.45, halfD: halfSpan + 1.8, cos: 1, sin: 0, label: 'стіна в’язниці', minY: -1, maxY: 6 },
    { kind: 'box', x: cx + halfSpan, z: cz, halfW: 0.45, halfD: halfSpan + 1.8, cos: 1, sin: 0, label: 'стіна в’язниці', minY: -1, maxY: 6 },
    { kind: 'box', x: cx + halfSpan - 0.78, z: cz + 1.3, halfW: 0.65, halfD: 1.15, cos: 1, sin: 0, label: 'ліжко в камері', minY: -1, maxY: 4 },
  );

  return {
    spawnPos: new THREE.Vector3(cx - 0.5, cy, cz - 0.3),
    bedPos: new THREE.Vector3(cx + halfSpan - 0.78, cy + 0.72, cz + 1.3),
    exitPos: new THREE.Vector3(cx, cy + 0.12, cz + 23.0),
  };
}

function buildImpoundLot(
  parent: THREE.Object3D,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): { x: number; y: number; z: number; heading: number } {
  const impoundSpot = { x: 121, y: 0.1, z: 274, heading: Math.PI };
  if (road.trackId !== 'city_highway') return impoundSpot;

  const group = new THREE.Group();
  parent.add(group);

  const lotMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.88 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const fencePostMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.38 });
  const fenceMeshMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.5,
    roughness: 0.5,
    transparent: true,
    opacity: 0.68,
  });

  // Main lot pad + driveway neck connecting cleanly to southern_avenue (z=258..305)
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(32.5, 47.0), lotMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(121, 0.092, 281.5);
  pad.receiveShadow = true;
  group.add(pad);

  // Yellow parking bay lines (center stall at x=121, z=274)
  for (const bx of [112, 118.2, 123.8, 130]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 6.2), stripeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(bx, 0.105, 274);
    group.add(line);
  }
  const backStopBar = new THREE.Mesh(new THREE.PlaneGeometry(18.2, 0.25), stripeMat);
  backStopBar.rotation.x = -Math.PI / 2;
  backStopBar.position.set(121, 0.105, 270.9);
  group.add(backStopBar);

  // Perimeter Chain-Link Fence (West x=104.8, East x=137.2, North z=257.8, South wings leaving gate x=113..129 open)
  const addFenceSeg = (x: number, z: number, lenX: number, lenZ: number) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(lenX, 0.1, lenZ), fencePostMat);
    rail.position.set(x, 2.0, z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(lenX, 1.9, lenZ * 0.45), fenceMeshMat);
    panel.position.set(x, 1.0, z);
    group.add(rail, panel);
    obstacles.push({
      kind: 'box',
      x,
      z,
      halfW: lenX * 0.5 + 0.25,
      halfD: lenZ * 0.5 + 0.25,
      cos: 1,
      sin: 0,
      label: 'огорожа штрафмайданчика',
    });
  };
  addFenceSeg(121, 257.8, 32.6, 0.35);
  addFenceSeg(104.8, 276.5, 0.35, 37.5);
  addFenceSeg(137.2, 276.5, 0.35, 37.5);
  addFenceSeg(108.8, 295.0, 8.2, 0.35);
  addFenceSeg(133.2, 295.0, 8.2, 0.35);

  // Entrance Gate Arch & Sign ("ШТРАФМАЙДАНЧИК")
  for (const gx of [112.8, 129.2]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 4.3, 0.65), fencePostMat);
    col.position.set(gx, 2.15, 295.0);
    col.castShadow = true;
    group.add(col);
    obstacles.push({ kind: 'circle', x: gx, z: 295.0, radius: 0.45, label: 'стійка воріт штрафмайданчика' });
  }
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(17.2, 1.5, 0.45), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 }));
  archBeam.position.set(121, 4.2, 295.0);
  const archSign = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 1.35),
    new THREE.MeshBasicMaterial({
      map: createBannerSignTexture(
        'ШТРАФМАЙДАНЧИК',
        'ВИДАЧА ЕВАКУЙОВАНИХ АВТО · 24/7',
        '#0f172a',
        '#facc15',
        '#fef08a',
        '#e2e8f0',
      ),
    }),
  );
  archSign.position.set(121, 4.2, 295.25);
  group.add(archBeam, archSign);

  // Security guard booth inside left corner
  const booth = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.7, 3.0),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.68 }),
  );
  booth.position.set(108.5, 1.35, 290.5);
  booth.castShadow = true;
  const boothRoof = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.25, 3.4),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 }),
  );
  boothRoof.position.set(108.5, 2.8, 290.5);
  group.add(booth, boothRoof);
  obstacles.push({ kind: 'box', x: 108.5, z: 290.5, halfW: 1.8, halfD: 1.7, cos: 1, sin: 0, label: 'пост охорони штрафмайданчика' });

  return impoundSpot;
}

function buildAirportZone(
  parent: THREE.Object3D,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  if (road.trackId !== 'city_highway') return;
  const group = new THREE.Group();
  parent.add(group);

  const apronMat = new THREE.MeshStandardMaterial({ color: 0x31363f, roughness: 0.86 });
  const runwayMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.88 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.65,
    roughness: 0.16,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.35,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.78 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Drivable Terminal Dropoff Apron (x: -212..-82, z: 345..400)
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(130, 56), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(-147, 0.092, 372.5);
  apron.receiveShadow = true;
  group.add(apron);

  // Taxi pickup & dropoff parking bay at (-168, 386) right in front of Terminal A
  const bayBoxOuter = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), yellowMat);
  bayBoxOuter.rotation.x = -Math.PI / 2;
  bayBoxOuter.position.set(-168, 0.104, 386);
  const bayBoxInner = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.0), apronMat);
  bayBoxInner.rotation.x = -Math.PI / 2;
  bayBoxInner.position.set(-168, 0.106, 386);
  const bayRing = new THREE.Mesh(new THREE.RingGeometry(4.4, 4.9, 32), yellowMat);
  bayRing.rotation.x = -Math.PI / 2;
  bayRing.position.set(-168, 0.108, 386);
  group.add(bayBoxOuter, bayBoxInner, bayRing);

  // Marked passenger parking stalls along Terminal canopy (east & west of taxi bay)
  for (const px of [-184, -179, -157, -152, -147]) {
    const pTick = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 5.2), whiteMat);
    pTick.rotation.x = -Math.PI / 2;
    pTick.position.set(px, 0.105, 386);
    group.add(pTick);
  }

  // Airport Terminal Building (z = 408.5)
  const termBase = new THREE.Mesh(new THREE.BoxGeometry(66, 9.5, 16), concreteMat);
  termBase.position.set(-158, 4.75, 409);
  termBase.castShadow = true;
  termBase.receiveShadow = true;
  const termGlass = new THREE.Mesh(new THREE.BoxGeometry(60, 6.4, 16.3), glassMat);
  termGlass.position.set(-158, 4.6, 409);
  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(72, 1.2, 22), darkTrimMat);
  termRoof.position.set(-158, 10.1, 407.5);
  termRoof.castShadow = true;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(44, 0.55, 7.5), concreteMat);
  canopy.position.set(-164, 4.6, 398.5);
  group.add(termBase, termGlass, termRoof, canopy);

  for (const px of [-180, -168, -156, -144]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.6, 10), darkTrimMat);
    col.position.set(px, 2.3, 396.2);
    group.add(col);
    obstacles.push({ kind: 'circle', x: px, z: 396.2, radius: 0.45, label: 'колона терміналу аеропорту' });
  }

  const airportSign = new THREE.Mesh(
    new THREE.PlaneGeometry(18.0, 3.2),
    new THREE.MeshBasicMaterial({
      map: createBannerSignTexture(
        'АЕРОПОРТ · TERMINAL A',
        'ВИЛІТ / ПРИЛІТ · ЗОНА ТАКСІ',
        '#0f172a',
        '#38bdf8',
        '#f8fafc',
        '#7dd3fc',
      ),
    }),
  );
  airportSign.rotation.y = Math.PI;
  airportSign.position.set(-164, 7.2, 400.75);
  group.add(airportSign);

  obstacles.push({
    kind: 'box',
    x: -158,
    z: 409,
    halfW: 33.5,
    halfD: 8.5,
    cos: 1,
    sin: 0,
    label: 'термінал аеропорту',
  });

  // Air Traffic Control (ATC) Tower at (-202, 408)
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.8, 22, 16), concreteMat);
  shaft.position.set(-202, 11, 408);
  shaft.castShadow = true;
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 3.4, 3.6, 16), glassMat);
  cab.position.set(-202, 23.5, 408);
  const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.1, 0.8, 16), darkTrimMat);
  cabRoof.position.set(-202, 25.6, 408);
  const radar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.4), whiteMat);
  radar.position.set(-202, 27.1, 408);
  group.add(shaft, cab, cabRoof, radar);
  obstacles.push({ kind: 'circle', x: -202, z: 408, radius: 4.0, label: 'диспетчерська вежа аеропорту' });

  // Runway & Parked Passenger Jetliner (z = 442)
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(250, 32), runwayMat);
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(-170, 0.095, 442);
  runway.receiveShadow = true;
  group.add(runway);
  for (let rx = -282; rx <= -58; rx += 16) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 0.45), whiteMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(rx, 0.108, 442);
    group.add(dash);
  }

  // Parked Jetliner at (-136, 439)
  const jet = new THREE.Group();
  jet.position.set(-136, 0.1, 439);
  jet.rotation.y = Math.PI * 0.12;
  group.add(jet);
  const jetBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.3, roughness: 0.28 });
  const jetBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 24, 18), jetBodyMat);
  fuselage.rotation.z = Math.PI / 2;
  fuselage.position.y = 3.1;
  fuselage.castShadow = true;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.75, 4.8, 18), jetBodyMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(14.4, 3.1, 0);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 26), jetBodyMat);
  wing.position.set(1.5, 2.75, 0);
  wing.castShadow = true;
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.2, 0.35), jetBlueMat);
  tailFin.position.set(-10.2, 6.2, 0);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 8.8), jetBlueMat);
  hStab.position.set(-10.8, 4.1, 0);
  for (const ez of [-5.2, 5.2]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 3.2, 12), darkTrimMat);
    eng.rotation.z = Math.PI / 2;
    eng.position.set(2.2, 1.9, ez);
    jet.add(eng);
  }
  jet.add(fuselage, nose, wing, tailFin, hStab);
}

function buildFerryTerminal(
  parent: THREE.Object3D,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  if (road.trackId !== 'city_highway') return;
  const group = new THREE.Group();
  parent.add(group);

  const pierMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.85 });
  const quayWallMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e7490,
    roughness: 0.18,
    metalness: 0.12,
    clearcoat: 0.85,
  });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });

  // Harbor water sheet north of the pier
  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 148), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(-90, -0.22, -166);
  group.add(water);

  // Concrete Pier Apron (x: -116..-64, z: -90..-48)
  const pierPad = new THREE.Mesh(new THREE.PlaneGeometry(52, 42), pierMat);
  pierPad.rotation.x = -Math.PI / 2;
  pierPad.position.set(-90, 0.092, -69);
  pierPad.receiveShadow = true;
  group.add(pierPad);

  const quayEdge = new THREE.Mesh(new THREE.BoxGeometry(58, 0.7, 1.6), quayWallMat);
  quayEdge.position.set(-90, -0.05, -91.2);
  group.add(quayEdge);

  // Safety bollards & collider along water edge so player cannot drive into sea
  for (let bx = -114; bx <= -66; bx += 4) {
    const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.75, 10), bollardMat);
    bol.position.set(bx, 0.45, -90.6);
    group.add(bol);
  }
  obstacles.push({
    kind: 'box',
    x: -90,
    z: -91.4,
    halfW: 28,
    halfD: 0.9,
    cos: 1,
    sin: 0,
    label: 'причальна стінка парому',
  });

  // Ticket Pavilion & Ferry Entrance Arch Sign
  const kiosk = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 3.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 }),
  );
  kiosk.position.set(-109, 1.6, -64);
  kiosk.castShadow = true;
  const kioskRoof = new THREE.Mesh(
    new THREE.BoxGeometry(7.4, 0.4, 5.2),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 }),
  );
  kioskRoof.position.set(-109, 3.35, -64);
  group.add(kiosk, kioskRoof);
  obstacles.push({ kind: 'box', x: -109, z: -64, halfW: 3.4, halfD: 2.3, cos: 1, sin: 0, label: 'каса парому' });

  const ferrySign = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 2.2),
    new THREE.MeshBasicMaterial({
      map: createBannerSignTexture(
        'ПАРОМ · ПРИЧАЛ №1',
        'МОРСЬКА ПЕРЕПРАВА · ВИСАДКА ПАСАЖИРІВ',
        '#0c4a6e',
        '#38bdf8',
        '#f8fafc',
        '#bae6fd',
      ),
    }),
  );
  ferrySign.position.set(-90, 4.4, -89.8);
  for (const fx of [-96.2, -83.8]) {
    const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 5.6, 10), quayWallMat);
    pCol.position.set(fx, 2.8, -89.8);
    group.add(pCol);
  }
  group.add(ferrySign);

  // Taxi stopping circle at (-90, -76)
  const bay = new THREE.Mesh(
    new THREE.RingGeometry(4.8, 5.3, 28),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 }),
  );
  bay.rotation.x = -Math.PI / 2;
  bay.position.set(-90, 0.106, -76);
  group.add(bay);

  // Moored 3D Ferry Ship at (-90, -108)
  const ship = new THREE.Group();
  ship.position.set(-90, -0.2, -108);
  group.add(ship);

  const hullMat = new THREE.MeshStandardMaterial({ color: 0x0f3b6c, roughness: 0.48 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xfef08a,
    emissiveIntensity: 0.35,
  });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(34, 4.2, 13.5), hullMat);
  hull.position.y = 2.0;
  hull.castShadow = true;
  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(26, 3.8, 11.2), deckMat);
  upperDeck.position.set(-1.5, 6.0, 0);
  upperDeck.castShadow = true;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.6, 9.6), deckMat);
  bridge.position.set(5.5, 9.2, 0);
  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(7.35, 1.1, 8.8), winMat);
  bridgeGlass.position.set(5.55, 9.3, 0);
  const funnel = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.45, 3.6, 14),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }),
  );
  funnel.position.set(-6.0, 9.6, 0);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 7.6), quayWallMat);
  ramp.position.set(0, 1.1, 9.4);
  ramp.rotation.x = 0.16;
  ship.add(hull, upperDeck, bridge, bridgeGlass, funnel, ramp);
}

function buildTrainStation(
  parent: THREE.Object3D,
  road: RoadNetwork,
  obstacles: WorldObstacle[],
): void {
  const sc = road.sideCorridors.find((c) => c.id === 'train_station');
  if (!sc) return;

  const sample = road.getSampleAtS(sc.centerS);
  const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
  const group = new THREE.Group();
  group.position.set(sample.pos.x, sample.pos.y, sample.pos.z);
  group.rotation.y = rotY;
  parent.add(group);

  // Local +X = right (+d away from road), -Z = forward (+s)
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.86 });
  const platMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 });
  const facadeMat = new THREE.MeshStandardMaterial({ color: 0xf1e6d2, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.58 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.5,
    roughness: 0.2,
    emissive: 0xfef08a,
    emissiveIntensity: 0.22,
  });

  // Dropoff plaza asphalt connecting road edge (d=8.4) to d=25.0
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.09, 40.0), plazaMat);
  plaza.position.set(16.6, 0.056, 0);
  plaza.receiveShadow = true;
  group.add(plaza);

  // Dashed turn-in boundary stripe at d = 8.4 + yellow taxi drop-off bay outline on plaza
  const dashWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowBayMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Cover solid road edge line along station throat & replace with clear dashed entrance line
  const throatOverlay = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 38.0), plazaMat);
  throatOverlay.rotation.x = -Math.PI / 2;
  throatOverlay.position.set(8.2, 0.105, 0);
  group.add(throatOverlay);
  for (let dz = -16.5; dz <= 16.5; dz += 3.8) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.0), dashWhiteMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(8.4, 0.112, dz);
    group.add(dash);
  }
  const taxiBayBox = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 11.0), yellowBayMat);
  taxiBayBox.rotation.x = -Math.PI / 2;
  taxiBayBox.position.set(19.5, 0.104, 0);
  const taxiBayInner = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 10.4), plazaMat);
  taxiBayInner.rotation.x = -Math.PI / 2;
  taxiBayInner.position.set(19.5, 0.107, 0);
  group.add(taxiBayBox, taxiBayInner);

  // Double-sided directional approach signs at North & South corners of the station plaza
  const entryBannerTex = createBannerSignTexture(
    'ЖД ВОКЗАЛ ⇄ ЗАЇЗД',
    'РОЗРИВ РОЗМІТКИ · ДОЗВОЛЕНО ПОВОРОТ',
    '#0f172a',
    '#fb923c',
    '#f8fafc',
    '#fed7aa',
  );
  const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.4 });
  for (const sz of [-20.5, 20.5]) {
    const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.6, 8), postMat);
    pMesh.position.set(9.4, 1.8, sz);
    const boardFront = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.05), new THREE.MeshBasicMaterial({ map: entryBannerTex }));
    boardFront.position.set(9.4, 3.2, sz + 0.1);
    const boardBack = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.05), new THREE.MeshBasicMaterial({ map: entryBannerTex }));
    boardBack.rotation.y = Math.PI;
    boardBack.position.set(9.4, 3.2, sz - 0.1);
    group.add(pMesh, boardFront, boardBack);
  }

  // Raised concrete station platform (d = 24.8..28.5)
  const platform = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.42, 40.0), platMat);
  platform.position.set(26.6, 0.22, 0);
  platform.receiveShadow = true;
  group.add(platform);

  // Station Main Hall + Canopy + Clock Tower
  const hall = new THREE.Mesh(new THREE.BoxGeometry(9.0, 7.6, 28.0), facadeMat);
  hall.position.set(31.8, 3.8, 0);
  hall.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.0, 29.6), roofMat);
  roof.position.set(31.8, 8.1, 0);
  const entranceCanopy = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.35, 16.0), roofMat);
  entranceCanopy.position.set(25.4, 4.1, 0);
  const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 14.0), glassMat);
  winPane.position.set(27.25, 2.7, 0);
  const clockTower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 12.2, 3.8), facadeMat);
  clockTower.position.set(29.8, 6.1, 0);
  clockTower.castShadow = true;
  const clockFace = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 20),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef3c7, emissiveIntensity: 0.45 }),
  );
  clockFace.rotation.y = -Math.PI / 2;
  clockFace.position.set(27.88, 10.2, 0);
  group.add(hall, roof, entranceCanopy, winPane, clockTower, clockFace);

  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(11.0, 2.2),
    new THREE.MeshBasicMaterial({
      map: createBannerSignTexture(
        'ЖД ВОКЗАЛ',
        'ЗАЛІЗНИЧНА СТАНЦІЯ · ПОСАДКА ТАКСІ',
        '#1e293b',
        '#facc15',
        '#fef08a',
        '#f1f5f9',
      ),
    }),
  );
  stationSign.rotation.y = -Math.PI / 2;
  stationSign.position.set(23.1, 4.85, 0);
  group.add(stationSign);

  addOrientedBoxObstacle(obstacles, sample.pos, rotY, 30.2, 0, 5.2, 14.8, 'будівля ЖД вокзалу');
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
  benches: BenchSpot[],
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

  const plainAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2b2e33,
    roughness: 0.85,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Junction asphalt aprons for all 3-way & 4-way intersections
  const junctionCoords: [number, number][] = [
    [-260, 120],
    [-260, 45],
    [-180, 120],
    [-180, 45],
    [-180, 305],
    [-90, 120],
    [-90, 45],
    [-18, 120],
    [-18, 45],
    [165, 45],
    [250, 45],
    [250, 120],
    [202, 120],
    [202, 305],
    [-90, 305],
    [165, 305],
    [-90, 368],
  ];
  for (const [jx, jz] of junctionCoords) {
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(15.8, 15.8), plainAsphaltMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(jx, 0.099, jz);
    apron.receiveShadow = true;
    parent.add(apron);
  }

  const cwMat = new THREE.MeshStandardMaterial({
    map: textures.crosswalk,
    transparent: true,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const addSecondaryCrosswalk = (cx: number, cz: number, rotatedZ: boolean) => {
    const cw = new THREE.Mesh(new THREE.PlaneGeometry(14.0, 3.0), cwMat);
    cw.rotation.x = -Math.PI / 2;
    if (rotatedZ) cw.rotation.z = Math.PI / 2;
    cw.position.set(cx, 0.105, cz);
    parent.add(cw);
  };
  // Crosswalks matching RoadNetwork.crosswalks
  addSecondaryCrosswalk(-180, 207, false);
  addSecondaryCrosswalk(-76, 120, true);
  addSecondaryCrosswalk(-90, 129.8, false);
  addSecondaryCrosswalk(30, 45, true);
  addSecondaryCrosswalk(35, 305, true);

  // Sidewalks & concrete curbs along all expanded city streets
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

  // West Boulevard (x = -180, North z = 53..112, 128..210 & South z = 230..297)
  for (const [zStart, zEnd] of [[53, 112], [128, 210], [230, 297]]) {
    const len = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    addSidewalkAndCurb(-189.0, zMid, 3.0, len, -187.65, zMid, 0.45, len);
    addSidewalkAndCurb(-171.0, zMid, 3.0, len, -172.35, zMid, 0.45, len);
  }

  // Far West Street (x = -260, z = 53..112)
  addSidewalkAndCurb(-269.0, 82.5, 3.0, 59, -267.65, 82.5, 0.45, 59);
  addSidewalkAndCurb(-251.0, 82.5, 3.0, 59, -252.35, 82.5, 0.45, 59);

  // Central Street (x = -18, z = 53..112)
  addSidewalkAndCurb(-27.0, 82.5, 3.0, 59, -25.65, 82.5, 0.45, 59);
  addSidewalkAndCurb(-9.0, 82.5, 3.0, 59, -10.35, 82.5, 0.45, 59);

  // Cross-Street 1 North (x = -90, z = 53..112 and z = 128..208)
  for (const [zStart, zEnd] of [[53, 112], [128, 208]]) {
    const len = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    addSidewalkAndCurb(-99.2, zMid, 3.0, len, -97.85, zMid, 0.45, len);
    addSidewalkAndCurb(-80.8, zMid, 3.0, len, -82.15, zMid, 0.45, len);
  }

  // Cross-Street 2 North (x = 165, z = 144..208) & Far North (z = 53..97)
  addSidewalkAndCurb(155.8, 176.5, 3.0, 62, 157.15, 176.5, 0.45, 62);
  addSidewalkAndCurb(174.2, 176.5, 3.0, 62, 172.85, 176.5, 0.45, 62);
  addSidewalkAndCurb(155.8, 75, 3.0, 44, 157.15, 75, 0.45, 44);
  addSidewalkAndCurb(174.2, 75, 3.0, 44, 172.85, 75, 0.45, 44);

  // East Street (x = 202, North z = 128..210 & South z = 230..297)
  for (const [zStart, zEnd] of [[128, 210], [230, 297]]) {
    const len = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    addSidewalkAndCurb(193.0, zMid, 3.0, len, 194.35, zMid, 0.45, len);
    addSidewalkAndCurb(211.0, zMid, 3.0, len, 209.65, zMid, 0.45, len);
  }

  // Middle Parallel Street (z = 120): north sidewalk open at cross-streets & Park Parking (x = 72..104)
  for (const [xStart, xEnd] of [[-251, -189], [-171, -99], [-81, -27], [-9, 72], [104, 141]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 111.2, len, 3.0, xMid, 112.55, len, 0.45);
  }
  for (const [xStart, xEnd] of [[-251, -189], [-171, -99], [-81, 141]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 128.8, len, 3.0, xMid, 127.45, len, 0.45);
  }

  // Northern Parallel Avenue (z = 45): south sidewalk open at cross-streets & Park Parking (x = 72..104)
  for (const [xStart, xEnd] of [[-267, -99], [-81, 257]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 36.2, len, 3.0, xMid, 37.55, len, 0.45);
  }
  for (const [xStart, xEnd] of [[-251, -189], [-171, -99], [-81, -27], [-9, 72], [104, 156], [174, 241]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 53.8, len, 3.0, xMid, 52.45, len, 0.45);
  }

  // Ferry Road sidewalks (x = -90, z = -48..36)
  addSidewalkAndCurb(-99.2, -6, 3.0, 84, -97.85, -6, 0.45, 84);
  addSidewalkAndCurb(-80.8, -6, 3.0, 84, -82.15, -6, 0.45, 84);

  // Airport Road curbs (x = -90, z = 313..360)
  addSidewalkAndCurb(-99.2, 336, 3.0, 46, -97.85, 336, 0.45, 46);
  addSidewalkAndCurb(-80.8, 336, 3.0, 46, -82.15, 336, 0.45, 46);

  // East Connector Street (x = 250, z = 53..112)
  addSidewalkAndCurb(241.0, 82.5, 3.0, 59, 242.35, 82.5, 0.45, 59);
  addSidewalkAndCurb(259.0, 82.5, 3.0, 59, 257.65, 82.5, 0.45, 59);

  // Southern Parallel Avenue (z = 305): north broken at -180, -90, Impound (113..129), inter_2 (156..174), East St (193..211)
  for (const [xStart, xEnd] of [[-171, -99], [-81, 113], [129, 156], [174, 193], [211, 232]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 296.2, len, 3.0, xMid, 297.55, len, 0.45);
  }
  for (const [xStart, xEnd] of [[-187, -99], [-81, 232]]) {
    const len = xEnd - xStart;
    const xMid = (xStart + xEnd) * 0.5;
    addSidewalkAndCurb(xMid, 313.8, len, 3.0, xMid, 312.45, len, 0.45);
  }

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

    // Outer curb + sidewalk blocks around all 4 quadrants (open at East 0, South PI/2, West PI, North 3PI/2)
    const arcRanges: [number, number][] = [
      [0.37, Math.PI * 0.5 - 0.37],
      [Math.PI * 0.5 + 0.37, Math.PI - 0.37],
      [Math.PI + 0.37, Math.PI * 1.5 - 0.37],
      [Math.PI * 1.5 + 0.37, Math.PI * 2 - 0.37],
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

    // Crosswalks at all 4 roundabout entrances
    const cwSouth = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 3.2), cwMat);
    cwSouth.rotation.x = -Math.PI / 2;
    cwSouth.position.set(rb.x, 0.104, rb.z + rb.outerRadius + 1.8);

    const cwNorth = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 3.2), cwMat);
    cwNorth.rotation.x = -Math.PI / 2;
    cwNorth.position.set(rb.x, 0.104, rb.z - rb.outerRadius - 1.8);

    const cwWest = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.2), cwMat);
    cwWest.rotation.x = -Math.PI / 2;
    cwWest.rotation.z = Math.PI / 2;
    cwWest.position.set(rb.x - rb.outerRadius - 1.8, 0.104, rb.z);

    const cwEast = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 3.2), cwMat);
    cwEast.rotation.x = -Math.PI / 2;
    cwEast.rotation.z = Math.PI / 2;
    cwEast.position.set(rb.x + rb.outerRadius + 1.8, 0.104, rb.z);

    parent.add(cwSouth, cwNorth, cwWest, cwEast);

    // Signs: 4.10 Roundabout + 2.1 Yield at all 4 roundabout approaches
    const rbSignSpecs = [
      { tex: textures.signs.roundabout, w: 1.32, h: 1.32, isCircle: true, isTriangle: false },
      { tex: textures.signs.yield, w: 1.32, h: 1.32, isCircle: false, isTriangle: true },
    ];
    buildWorldSignPost(parent, rb.x + 8.3, rb.z + rb.outerRadius + 5.0, 0, -1, rbSignSpecs, obstacles);
    buildWorldSignPost(parent, rb.x - 8.3, rb.z - rb.outerRadius - 5.0, 0, 1, rbSignSpecs, obstacles);
    buildWorldSignPost(parent, rb.x - rb.outerRadius - 5.0, rb.z + 8.0, 1, 0, rbSignSpecs, obstacles);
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

  // 4. City Buildings flanking Parallel Streets, Northern Avenue, West Blvd & Southern Avenue
  const addUrbanBlockBuilding = (bx: number, bz: number, bw: number, bd: number, bh: number, rotY: number, texIdx: number) => {
    if (road.isNearSecondaryRoad(bx, bz, 11.5)) return;
    const tex = textures.buildingFacades[texIdx % textures.buildingFacades.length];
    const bldg = createBuilding(bw, bd, bh, tex);
    bldg.position.set(bx, -0.1, bz);
    bldg.rotation.y = rotY;
    parent.add(bldg);
    obstacles.push({
      kind: 'box',
      x: bx,
      z: bz,
      halfW: bw * 0.5 + 0.3,
      halfD: bd * 0.5 + 0.3,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      label: 'будівля',
    });
  };

  // Middle Parallel street buildings (North side z=86 skips x=6..104 where City Park + Parking sit)
  [-132, -52, -16, 128, 212].forEach((bx, idx) => {
    addUrbanBlockBuilding(bx, 86, 16 + ((idx * 7) % 6), 13 + ((idx * 5) % 4), 12 + ((idx * 11) % 16), Math.PI, idx);
  });
  [-132, -48, -10, 28, 66, 106, 215].forEach((bx, idx) => {
    addUrbanBlockBuilding(bx, 151, 15 + ((idx * 9) % 6), 13 + ((idx * 3) % 4), 11 + ((idx * 13) % 16), 0, idx + 2);
  });

  // Northern Parallel Avenue buildings (North side z=21)
  [-142, -52, -14, 24, 62, 100, 134, 205].forEach((bx, idx) => {
    addUrbanBlockBuilding(bx, 21, 18, 13, 14 + ((idx * 7) % 14), 0, idx + 1);
  });

  // West Boulevard, Far West Street & South-West outer buildings
  [78, 158, 272].forEach((bz, idx) => {
    addUrbanBlockBuilding(-206, bz, 15, 16, 15 + idx * 4, Math.PI * 0.5, idx + 3);
  });
  [68, 102].forEach((bz, idx) => {
    addUrbanBlockBuilding(-286, bz, 15, 15, 13 + idx * 5, Math.PI * 0.5, idx + 1);
  });
  [-234, -206].forEach((bx, idx) => {
    addUrbanBlockBuilding(bx, 21, 17, 13, 14 + idx * 3, 0, idx + 2);
  });
  addUrbanBlockBuilding(-135, 276, 18, 13, 14, Math.PI, 2);

  // East Connector outer buildings (x=276)
  [72, 104].forEach((bz, idx) => {
    addUrbanBlockBuilding(276, bz, 15, 14, 14 + idx * 4, -Math.PI * 0.5, idx + 2);
  });

  // Southern Parallel Avenue outer buildings (z=329)
  [-142, -62, -24, 14, 52, 90, 128].forEach((bx, idx) => {
    addUrbanBlockBuilding(bx, 329, 17, 14, 13 + ((idx * 9) % 14), Math.PI, idx + 4);
  });

  // 4b. City Park (x=6..72, z=55.5..109.5) + Adjacent Park Parking Lot (x=73..103, z=52..113)
  if (road.cityPark) {
    const pk = road.cityPark;
    const parkW = pk.xMax - pk.xMin;
    const parkD = pk.zMax - pk.zMin;
    const parkGroup = new THREE.Group();
    parent.add(parkGroup);

    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x3b7d31, roughness: 0.92 });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85 });
    const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.78 });
    const waterPoolMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      emissive: 0x0369a1,
      emissiveIntensity: 0.35,
      roughness: 0.14,
      clearcoat: 0.9,
    });
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.4 });
    const canopyLightMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.84 });
    const canopyPineMat = new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.86 });
    const trunkParkMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.9 });

    // Park grass lawn
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(parkW, 0.12, parkD), lawnMat);
    lawn.position.set(pk.centerX, 0.04, pk.centerZ);
    lawn.receiveShadow = true;
    parkGroup.add(lawn);

    // Pedestrian stone pathways (N-S, E-W axes + central circular plaza)
    const walkNS = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.03, parkD - 1.5), pathMat);
    walkNS.position.set(pk.centerX, 0.11, pk.centerZ);
    walkNS.receiveShadow = true;
    const walkEW = new THREE.Mesh(new THREE.BoxGeometry(parkW - 1.5, 0.03, 4.0), pathMat);
    walkEW.position.set(pk.centerX, 0.11, pk.centerZ);
    walkEW.receiveShadow = true;
    const plazaDisk = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 0.035, 36), pathMat);
    plazaDisk.position.set(pk.centerX, 0.112, pk.centerZ);
    plazaDisk.receiveShadow = true;
    parkGroup.add(walkNS, walkEW, plazaDisk);

    // Central Water Fountain
    const ftnRim = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.8, 0.55, 28), stoneTrimMat);
    ftnRim.position.set(pk.centerX, 0.35, pk.centerZ);
    ftnRim.castShadow = true;
    const ftnWater = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 0.45, 28), waterPoolMat);
    ftnWater.position.set(pk.centerX, 0.44, pk.centerZ);
    const ftnPed = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 1.75, 18), stoneTrimMat);
    ftnPed.position.set(pk.centerX, 1.1, pk.centerZ);
    const ftnBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 0.7, 0.35, 20), stoneTrimMat);
    ftnBowl.position.set(pk.centerX, 2.0, pk.centerZ);
    const ftnJet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.42, 1.25, 12),
      waterPoolMat,
    );
    ftnJet.position.set(pk.centerX, 2.75, pk.centerZ);
    parkGroup.add(ftnRim, ftnWater, ftnPed, ftnBowl, ftnJet);
    obstacles.push({
      kind: 'circle',
      x: pk.centerX,
      z: pk.centerZ,
      radius: 3.8,
      label: 'фонтан у Міському Парку',
    });

    // Low perimeter decorative stone curbs (visual only, non-blocking so cars roll onto grass with a fine)
    for (const [edgeZ, gateW] of [[pk.zMin + 0.4, 5.2], [pk.zMax - 0.4, 5.2]] as [number, number][]) {
      const segW = (parkW - gateW) * 0.5;
      for (const sx of [pk.xMin + segW * 0.5, pk.xMax - segW * 0.5]) {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.35, 0.5), stoneTrimMat);
        wMesh.position.set(sx, 0.22, edgeZ);
        parkGroup.add(wMesh);
      }
    }
    for (const edgeX of [pk.xMin + 0.4, pk.xMax - 0.4]) {
      const segD = (parkD - 5.2) * 0.5;
      for (const sz of [pk.zMin + segD * 0.5, pk.zMax - segD * 0.5]) {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, segD), stoneTrimMat);
        wMesh.position.set(edgeX, 0.22, sz);
        parkGroup.add(wMesh);
      }
    }

    // "МІСЬКИЙ ПАРК" Arch Signs on South (facing Parallel St) & East (facing Parking Lot)
    const parkArchTex = createBannerSignTexture(
      'МІСЬКИЙ ПАРК',
      'ЗОНА ВІДПОЧИНКУ · ПАРКОВКА ПОРУЧ →',
      '#064e3b',
      '#34d399',
      '#ecfdf5',
      '#a7f3d0',
    );
    const buildParkGateSign = (gx: number, gz: number, rotY: number) => {
      const g = new THREE.Group();
      g.position.set(gx, 0, gz);
      g.rotation.y = rotY;
      for (const px of [-2.8, 2.8]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.1, 10), ironMat);
        post.position.set(px, 2.05, 0);
        g.add(post);
      }
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 1.35),
        new THREE.MeshBasicMaterial({ map: parkArchTex, side: THREE.DoubleSide }),
      );
      board.position.set(0, 3.6, 0);
      g.add(board);
      parkGroup.add(g);
    };
    buildParkGateSign(pk.centerX, pk.zMax + 0.2, 0);
    buildParkGateSign(pk.centerX, pk.zMin - 0.2, Math.PI);

    // Park Benches around the plaza & avenues
    const benchCoords: [number, number, number][] = [
      [pk.centerX - 6.8, pk.centerZ - 4.2, Math.PI * 0.25],
      [pk.centerX + 6.8, pk.centerZ - 4.2, -Math.PI * 0.25],
      [pk.centerX - 6.8, pk.centerZ + 4.2, Math.PI * 0.75],
      [pk.centerX + 6.8, pk.centerZ + 4.2, -Math.PI * 0.75],
      [pk.centerX - 18, pk.centerZ - 3.2, 0],
      [pk.centerX + 18, pk.centerZ + 3.2, Math.PI],
    ];
    benchCoords.forEach(([bx, bz, brot], bIdx) => {
      const bench = new THREE.Group();
      bench.position.set(bx, 0.12, bz);
      bench.rotation.y = brot;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.62), benchWoodMat);
      seat.position.y = 0.44;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.1), benchWoodMat);
      back.position.set(0, 0.72, -0.26);
      for (const lx of [-0.85, 0.85]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), ironMat);
        leg.position.set(lx, 0.22, 0);
        bench.add(leg);
      }
      bench.add(seat, back);
      parkGroup.add(bench);
      obstacles.push({
        kind: 'box',
        x: bx,
        z: bz,
        halfW: 1.05,
        halfD: 0.35,
        cos: Math.cos(brot),
        sin: Math.sin(brot),
        label: 'лавка у парку',
      });
      benches.push({
        id: `park_bench_${bIdx}`,
        label: 'Лавка у Міському парку',
        x: bx,
        yBase: 0.12,
        z: bz,
        rotY: brot,
      });
    });

    // Lush Park Trees (leafy spherical canopies + ornamental conifers, trunk-only colliders)
    const parkTreePositions: [number, number, boolean][] = [
      [15, 65, false],
      [27, 64, true],
      [51, 64, false],
      [63, 66, true],
      [14, 77, true],
      [24, 75, false],
      [54, 75, true],
      [64, 77, false],
      [15, 91, false],
      [25, 93, true],
      [53, 93, false],
      [64, 91, true],
      [16, 102, true],
      [62, 102, false],
    ];
    for (const [tx, tz, isConifer] of parkTreePositions) {
      const trk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.7, 8), trunkParkMat);
      trk.position.set(tx, 1.45, tz);
      trk.castShadow = true;
      parkGroup.add(trk);
      if (isConifer) {
        const cr = new THREE.Mesh(new THREE.ConeGeometry(2.1, 5.2, 9), canopyPineMat);
        cr.position.set(tx, 4.7, tz);
        cr.castShadow = true;
        parkGroup.add(cr);
      } else {
        const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(2.25, 1), canopyLightMat);
        cr.position.set(tx, 4.1, tz);
        cr.castShadow = true;
        parkGroup.add(cr);
      }
      obstacles.push({
        kind: 'circle',
        x: tx,
        z: tz,
        radius: 0.45,
        label: 'дерево в парку',
      });
    }

    // Adjacent Park Parking Lot (x = 73..103, z = 52..113)
    const parkLotMat = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.87 });
    const parkLot = new THREE.Mesh(new THREE.BoxGeometry(30, 0.08, 61), parkLotMat);
    parkLot.position.set(88, 0.056, 82.5);
    parkLot.receiveShadow = true;
    parkGroup.add(parkLot);

    const pLineMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const pTaxiYellowMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const stopStopMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });

    // Side concrete curbs along East (x=103.3) & pedestrian access from Parking to Park at (x=72.7)
    const lotEastCurb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 57), curbMat);
    lotEastCurb.position.set(103.3, 0.14, 82.5);
    parkGroup.add(lotEastCurb);

    // Paint 6 perpendicular parking stalls on West row (x=76.5) & 6 on East row (x=99.5)
    const stallStartZ = 61;
    const stallStepZ = 7.4;
    for (let k = 0; k <= 6; k++) {
      const zTick = stallStartZ + k * stallStepZ;
      const tickL = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.13), pLineMat);
      tickL.rotation.x = -Math.PI / 2;
      tickL.position.set(76.2, 0.106, zTick);

      const tickR = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.13), pLineMat);
      tickR.rotation.x = -Math.PI / 2;
      tickR.position.set(99.8, 0.106, zTick);
      parkGroup.add(tickL, tickR);
    }
    for (let k = 0; k < 6; k++) {
      const zMid = stallStartZ + (k + 0.5) * stallStepZ;
      const stopL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 2.1), stopStopMat);
      stopL.position.set(74.2, 0.13, zMid);
      const stopR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 2.1), stopStopMat);
      stopR.position.set(101.8, 0.13, zMid);
      parkGroup.add(stopL, stopR);
    }

    // Center Taxi Pickup/Dropoff Parking Island Bay at (88, 84) inside the wide driving aisle
    const pTaxiBox = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7.6), pTaxiYellowMat);
    pTaxiBox.rotation.x = -Math.PI / 2;
    pTaxiBox.position.set(88, 0.106, 84);
    const pTaxiInner = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 7.0), parkLotMat);
    pTaxiInner.rotation.x = -Math.PI / 2;
    pTaxiInner.position.set(88, 0.108, 84);
    parkGroup.add(pTaxiBox, pTaxiInner);

    // 3 Static Parked Cars inside Park Parking stalls
    const lotCars: { kind: TrafficVehicleKind; cIdx: number; x: number; z: number; ry: number }[] = [
      { kind: 'sedan', cIdx: 1, x: 76.2, z: stallStartZ + 0.5 * stallStepZ, ry: Math.PI * 0.5 },
      { kind: 'suv', cIdx: 3, x: 76.2, z: stallStartZ + 4.5 * stallStepZ, ry: Math.PI * 0.5 },
      { kind: 'hatchback', cIdx: 0, x: 99.8, z: stallStartZ + 1.5 * stallStepZ, ry: -Math.PI * 0.5 },
    ];
    for (const lc of lotCars) {
      const rig = createTrafficVehicle(lc.kind, lc.cIdx);
      rig.root.position.set(lc.x, 0.1, lc.z);
      rig.root.rotation.y = lc.ry;
      parkGroup.add(rig.root);
      obstacles.push({
        kind: 'box',
        x: lc.x,
        z: lc.z,
        halfW: rig.length * 0.5 + 0.12,
        halfD: rig.width * 0.5 + 0.1,
        cos: 1,
        sin: 0,
        label: 'припарковане авто біля парку',
      });
    }

    // Blue "P · ПАРКОВКА БІЛЯ ПАРКУ" signs at North & South entrances
    const pParkTex = createBannerSignTexture(
      'P · ПАРКОВКА ПАРКУ',
      'ВІЛЬНИЙ ЗАЇЗД · ЗОНА ТАКСІ',
      '#1e3a8a',
      '#60a5fa',
      '#ffffff',
      '#bfdbfe',
    );
    for (const [sx, sz, sRot] of [
      [101.5, 111.5, 0],
      [74.5, 53.5, Math.PI],
    ] as [number, number, number][]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.8, 8), ironMat);
      post.position.set(sx, 1.9, sz);
      const sBoard = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 1.1),
        new THREE.MeshBasicMaterial({ map: pParkTex, side: THREE.DoubleSide }),
      );
      sBoard.position.set(sx, 3.35, sz);
      sBoard.rotation.y = sRot;
      parkGroup.add(post, sBoard);
      obstacles.push({ kind: 'circle', x: sx, z: sz, radius: 0.3, label: 'знак парковки' });
    }
  }

  // 5. Street Lamps along all secondary city streets & roundabout
  const addSecLamp = (lx: number, lz: number, rotY: number, side: number) => {
    lampPositions.push({ pos: new THREE.Vector3(lx, 0, lz), rotY, side });
    obstacles.push({ kind: 'circle', x: lx, z: lz, radius: 0.35, label: 'ліхтарний стовп' });
  };
  for (let x = -238; x <= 130; x += 38) {
    if (Math.abs(x + 180) < 15 || Math.abs(x + 90) < 15 || Math.abs(x + 18) < 15) continue;
    if (x < 68 || x > 108) {
      addSecLamp(x, 111.5, Math.PI * 0.5, 1);
    }
    addSecLamp(x, 128.5, -Math.PI * 0.5, 1);
  }
  for (let x = -238; x <= 228; x += 38) {
    if (Math.abs(x + 180) < 15 || Math.abs(x + 90) < 15 || Math.abs(x + 18) < 15 || Math.abs(x - 165) < 15) continue;
    addSecLamp(x, 36.5, Math.PI * 0.5, 1);
    if (x < 68 || x > 108) {
      addSecLamp(x, 53.5, -Math.PI * 0.5, 1);
    }
  }
  for (let x = -155; x <= 220; x += 40) {
    if (x >= 106 && x <= 136) continue;
    if (Math.abs(x + 90) < 16 || Math.abs(x - 165) < 16 || Math.abs(x - 202) < 16) continue;
    addSecLamp(x, 296.5, Math.PI * 0.5, 1);
    addSecLamp(x, 313.5, -Math.PI * 0.5, 1);
  }
  for (let z = 62; z <= 198; z += 34) {
    if (Math.abs(z - 120) < 15) continue;
    addSecLamp(-188.5, z, Math.PI, 1);
    addSecLamp(-171.5, z, 0, 1);
    addSecLamp(-98.5, z, Math.PI, 1);
    addSecLamp(-81.5, z, 0, 1);
  }
  for (const lz of [68, 96]) {
    addSecLamp(-268.5, lz, Math.PI, 1);
    addSecLamp(-251.5, lz, 0, 1);
    addSecLamp(-26.5, lz, Math.PI, 1);
    addSecLamp(-9.5, lz, 0, 1);
  }
  for (let z = 148; z <= 198; z += 26) {
    addSecLamp(156.5, z, Math.PI, 1);
    addSecLamp(173.5, z, 0, 1);
    addSecLamp(193.5, z, Math.PI, 1);
    addSecLamp(210.5, z, 0, 1);
  }
  for (let z = 242; z <= 288; z += 24) {
    addSecLamp(-188.5, z, Math.PI, 1);
    addSecLamp(-171.5, z, 0, 1);
    addSecLamp(-98.5, z, Math.PI, 1);
    addSecLamp(-81.5, z, 0, 1);
    addSecLamp(156.5, z, Math.PI, 1);
    addSecLamp(173.5, z, 0, 1);
    addSecLamp(193.5, z, Math.PI, 1);
    addSecLamp(210.5, z, 0, 1);
  }
  addSecLamp(241.5, 82, Math.PI, 1);
  addSecLamp(258.5, 82, 0, 1);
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
  const benches: BenchSpot[] = [];

  // 1. Terrain, 4-lane Road, Shoulders & Sidewalks
  worldGroup.add(buildTerrain(road, textures));
  worldGroup.add(buildRoadRibbon(road, textures));
  if (road.trackId === 'city_highway') {
    worldGroup.add(buildHighwayShoulders(road));
    worldGroup.add(buildSidewalks(road, textures));
  }

  // 2. Drivable Cross-streets at signalized intersections (South arms connect cleanly to Southern Parallel Avenue at z=305!)
  if (road.trafficLights.length > 0) {
    const crossStreetMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltCityOpen,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const crossCurbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });

    for (const tl of road.trafficLights) {
      const cGroup = new THREE.Group();
      cGroup.position.set(tl.pos.x, tl.pos.y, tl.pos.z);
      const rotY = Math.atan2(-tl.tangent.x, -tl.tangent.z);
      cGroup.rotation.y = rotY;
      worldGroup.add(cGroup);

      // Local +X = South (+d), -X = North (-d). Cross-street spans intersection core & South arm (-11..+91)
      const crossMesh = new THREE.Mesh(new THREE.BoxGeometry(102, 0.08, 15.6), crossStreetMat);
      crossMesh.position.set(40.0, 0.056, 0);
      crossMesh.receiveShadow = true;
      cGroup.add(crossMesh);

      // Side curbs along South arm between main avenue (x=+11) and Southern Parallel Avenue (x=+77)
      for (const edgeZ of [-8.2, 8.2]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(66, 0.18, 0.85), crossCurbMat);
        curb.position.set(44.0, 0.12, edgeZ);
        cGroup.add(curb);
      }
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

  // 4. Traffic Light Poles (placed BEFORE each intersection & crosswalk!)
  const trafficLightVisuals: TrafficLightVisual[] = [];
  for (const tl of road.trafficLights) {
    const fwdSample = road.getSampleAtS(tl.poleS);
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

    const oppSample = road.getSampleAtS(tl.oppPoleS);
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

  // 4b. Traffic Lights & Stop Lines BEFORE secondary city intersections
  if (road.secondaryTrafficLights.length > 0) {
    const secStopMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (const stl of road.secondaryTrafficLights) {
      const dirVec = new THREE.Vector3(stl.dirX, 0, stl.dirZ);
      const rightVec = new THREE.Vector3(-stl.dirZ, 0, stl.dirX);
      const poleBase = new THREE.Vector3(stl.poleX, 0, stl.poleZ);
      const stlRig = createTrafficLightPole(
        stl.groupId,
        poleBase,
        dirVec,
        rightVec,
        SECONDARY_HALF_WIDTH,
        stl.useCrossState,
      );
      worldGroup.add(stlRig.group);
      trafficLightVisuals.push(stlRig.visual);
      obstacles.push({
        kind: 'circle',
        x: stlRig.group.position.x,
        z: stlRig.group.position.z,
        radius: 0.42,
        label: 'опора світлофора',
      });

      const stopLine = new THREE.Mesh(
        new THREE.PlaneGeometry(stl.stopLineWidth, 0.46),
        secStopMat,
      );
      stopLine.rotation.x = -Math.PI / 2;
      stopLine.rotation.z = -Math.atan2(stl.dirX, stl.dirZ);
      stopLine.position
        .set(stl.stopX, 0.114, stl.stopZ)
        .addScaledVector(rightVec, SECONDARY_HALF_WIDTH * 0.5);
      worldGroup.add(stopLine);
    }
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
          const nearUg =
            road.undergroundParking !== null &&
            Math.abs(road.signedDeltaS(sample.s, road.undergroundParking.centerS)) < 25;
          const hasRightFeature =
            nearUg ||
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

    // 6b. Special Drive-In Landmarks: House+Garage, Courtyard, Street Parking, Underground Parking, Dead-End, Shopping Mall
    buildHouseAndGarage(worldGroup as unknown as THREE.Scene, road, obstacles, benches);
    buildCourtyardDriveIn(worldGroup, road, textures, obstacles);
    buildStreetParkingPocket(worldGroup as unknown as THREE.Scene, road, obstacles);
    buildUndergroundParkingAndBuilding(worldGroup, road, textures, obstacles);
    buildDeadEndStreet(worldGroup, road, textures, obstacles);
    buildShoppingMallAndParking(worldGroup as unknown as THREE.Scene, road, textures, obstacles);
    buildAirportZone(worldGroup, road, obstacles);
    buildFerryTerminal(worldGroup, road, obstacles);
    buildTrainStation(worldGroup, road, obstacles);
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
        (road.getParkingZoneAtS(s.s) !== null ||
          road.getSideCorridorAtS(s.s) !== null ||
          (road.undergroundParking !== null &&
            Math.abs(road.signedDeltaS(s.s, road.undergroundParking.centerS)) < 16))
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
  buildParallelStreetAndRoundabout(worldGroup, road, textures, obstacles, lampPositions, benches);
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

  // 8. Instanced Guardrail Posts along Countryside Curves / Speed Circuit (keep open at Railway Crossing & Train Station)
  const trainStationCorridor = road.sideCorridors.find((c) => c.id === 'train_station');
  const guardrailPosts: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 4) {
    const s = road.samples[i];
    if (road.trackId === 'city_highway' && s.zone !== 'countryside') continue;
    if (road.hasRailCrossing && Math.abs(road.signedDeltaS(s.s, road.railCrossing.s)) < 12) continue;

    for (const side of [-1, 1]) {
      if (
        side === 1 &&
        trainStationCorridor &&
        Math.abs(road.signedDeltaS(s.s, trainStationCorridor.centerS)) < 22
      ) {
        continue;
      }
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
      if (
        side === 1 &&
        trainStationCorridor &&
        Math.abs(road.signedDeltaS(s.s, trainStationCorridor.centerS)) < 22
      ) {
        continue;
      }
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

  // 9. Instanced Trees (clear of widened road, Mall lot, Courtyard, Dead-End, Airport, Ferry, Impound, Prison & Railway)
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
    if (road.undergroundParking && x >= 32 && x <= 76 && z >= 224 && z <= 296) continue;
    if (x >= 2 && x <= 110 && z >= 50 && z <= 115) continue; // City Park & Park Parking
    if (x >= -310 && x <= -40 && z >= 332 && z <= 468) continue; // Airport
    if (x >= -225 && x <= 45 && z >= -245 && z <= -44) continue; // Ferry & Harbor
    if (x >= 98 && x <= 144 && z >= 248 && z <= 304) continue; // Impound Lot
    if (Math.hypot(x - PRISON_CELL_CENTER.x, z - PRISON_CELL_CENTER.z) < 28) continue;
    if (trainStationCorridor && Math.abs(road.signedDeltaS(sd.s, trainStationCorridor.centerS)) < 36) continue;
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
      const activeState = vis.useCrossState ? node.crossState : node.state;
      vis.redMat.emissiveIntensity = activeState === 'red' ? 2.4 : 0.05;
      vis.yellowMat.emissiveIntensity = activeState === 'yellow' ? 2.4 : 0.05;
      vis.greenMat.emissiveIntensity = activeState === 'green' ? 2.4 : 0.05;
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

  // 10. Animated Crosswalk Pedestrians, Impound Lot & City Prison Precinct
  const pedestrians = createCityPedestrians(worldGroup, road);
  const prisonInfo = buildPrisonCell(worldGroup, obstacles);
  const impoundSpotPos = buildImpoundLot(worldGroup, road, obstacles);

  return {
    trafficLightVisuals,
    obstacles,
    benches,
    pedestrians,
    prisonCellPos: prisonInfo.spawnPos,
    prisonBedPos: prisonInfo.bedPos,
    prisonExitPos: prisonInfo.exitPos,
    impoundSpotPos,
    sunLight,
    hemiLight,
    lampBulbsMat,
    trainWorldPos,
    setTimeOfDay,
    updateTrafficLightMeshes,
    updateRailwayMeshes,
    updatePedestrians: (dt: number) => updatePedestrians(pedestrians, dt, road),
    dispose,
  };
}
