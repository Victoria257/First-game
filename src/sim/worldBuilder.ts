import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { TimeOfDay } from '../types/sim';
import { RoadNetwork, ROAD_HALF_WIDTH } from './roadSystem';
import type { RoadTextures } from './textures';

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
  setTimeOfDay: (tod: TimeOfDay) => void;
  updateTrafficLightMeshes: () => void;
  dispose: () => void;
}

function buildRoadRibbon(road: RoadNetwork, textures: RoadTextures): THREE.Mesh {
  const N = road.samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const cityIndices: number[] = [];
  const highwayIndices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const sample = road.samples[i % N];
    const pL = sample.pos.clone().addScaledVector(sample.right, -ROAD_HALF_WIDTH);
    const pR = sample.pos.clone().addScaledVector(sample.right, ROAD_HALF_WIDTH);

    positions.push(pL.x, pL.y + 0.1, pL.z);
    positions.push(pR.x, pR.y + 0.1, pR.z);

    normals.push(0, 1, 0, 0, 1, 0);

    const vCoord = (i / N) * (road.totalLength / 11);
    uvs.push(0, vCoord, 1, vCoord);
  }

  for (let i = 0; i < N; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    const target = road.samples[i].zone === 'city' ? cityIndices : highwayIndices;
    target.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  const combinedIndices = [...cityIndices, ...highwayIndices];
  geo.setIndex(combinedIndices);
  geo.addGroup(0, cityIndices.length, 0);
  geo.addGroup(cityIndices.length, highwayIndices.length, 1);

  const cityMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltCity,
    roughness: 0.84,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const highwayMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltHighway,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geo, [cityMat, highwayMat]);
  mesh.receiveShadow = true;
  return mesh;
}

function buildHighwayShoulders(road: RoadNetwork): THREE.Mesh {
  const N = road.samples.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const innerOffset = ROAD_HALF_WIDTH;
  const outerOffset = ROAD_HALF_WIDTH + 3.0;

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
      // Leave gap at intersections so cross streets remain clean
      let nearIntersection = false;
      for (const tl of road.trafficLights) {
        if (Math.abs(road.signedDeltaS(road.samples[i].s, tl.s)) < 8.5) {
          nearIntersection = true;
          break;
        }
      }
      if (nearIntersection) continue;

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

  // Main tower
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), baseMat);
  body.position.y = height * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Ground plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.4, depth + 0.5), trimMat);
  plinth.position.y = 0.7;
  group.add(plinth);

  // Roof cornice & penthouse block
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
  const polePos = pos.clone().addScaledVector(right, ROAD_HALF_WIDTH + 0.8);
  group.position.copy(polePos);

  const angle = Math.atan2(-tangent.x, -tangent.z);
  group.rotation.y = angle;

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    roughness: 0.35,
    metalness: 0.78,
  });

  // Vertical mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.2, 12), steelMat);
  mast.position.y = 3.1;
  mast.castShadow = true;
  group.add(mast);

  // Cantilever arm reaching over the right lane
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 10), steelMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-2.1, 5.9, 0);
  group.add(arm);

  // Signal housing box over lane (facing oncoming driver along -Z -> +Z)
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.32, 0.36), new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.6,
  }));
  housing.position.set(-3.1, 5.5, 0);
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

  const lensGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16);
  lensGeo.rotateX(Math.PI / 2);

  const redLens = new THREE.Mesh(lensGeo, redMat);
  redLens.position.set(-3.1, 5.92, 0.18);
  const yellowLens = new THREE.Mesh(lensGeo, yellowMat);
  yellowLens.position.set(-3.1, 5.5, 0.18);
  const greenLens = new THREE.Mesh(lensGeo, greenMat);
  greenLens.position.set(-3.1, 5.08, 0.18);
  group.add(redLens, yellowLens, greenLens);

  // Secondary lower signal on mast
  const sideHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.96, 0.28), new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.6,
  }));
  sideHousing.position.set(0, 3.3, 0.18);
  group.add(sideHousing);

  const sLensGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14);
  sLensGeo.rotateX(Math.PI / 2);
  const sRed = new THREE.Mesh(sLensGeo, redMat);
  sRed.position.set(0, 3.60, 0.32);
  const sYel = new THREE.Mesh(sLensGeo, yellowMat);
  sYel.position.set(0, 3.30, 0.32);
  const sGrn = new THREE.Mesh(sLensGeo, greenMat);
  sGrn.position.set(0, 3.00, 0.32);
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
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.75, 10), poleMat);
  pole.position.y = 1.375;
  pole.castShadow = true;
  group.add(pole);

  let tex = textures.signs.limit50;
  let w = 0.85;
  let h = 0.85;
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
    case 'crosswalk':
      tex = textures.signs.crosswalk;
      isCircle = false;
      break;
    case 'trafficLight':
      tex = textures.signs.trafficLight;
      isCircle = false;
      break;
    case 'cityEnter':
      tex = textures.signs.cityEnter;
      w = 1.55;
      h = 0.58;
      isCircle = false;
      break;
    case 'cityExit':
      tex = textures.signs.cityExit;
      w = 1.55;
      h = 0.58;
      isCircle = false;
      break;
  }

  const faceGeo = isCircle
    ? new THREE.CircleGeometry(w * 0.5, 24)
    : new THREE.PlaneGeometry(w, h);
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.42,
    metalness: 0.08,
    transparent: placement.type === 'crosswalk' || placement.type === 'trafficLight',
    alphaTest: 0.1,
  });
  const frontFace = new THREE.Mesh(faceGeo, faceMat);
  frontFace.position.set(0, 2.45, 0.055);
  group.add(frontFace);

  const backMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.5 });
  const backPlate = new THREE.Mesh(faceGeo, backMat);
  backPlate.rotation.y = Math.PI;
  backPlate.position.set(0, 2.45, 0.045);
  group.add(backPlate);

  return group;
}

export function buildWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  road: RoadNetwork,
  textures: RoadTextures,
  isSoftwareGl: boolean,
): WorldEnvironment {
  // Studio environment reflection for car paint, chrome & glass
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Warm/Cool Outdoor Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x3f4d36, 0.72);
  scene.add(hemiLight);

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
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Sky + Fog
  const skyColor = new THREE.Color(0x9ec5e8);
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(0x9ec5e8, 0.0022);

  const obstacles: WorldObstacle[] = [];

  // 1. Terrain & Road & Sidewalks & Highway Shoulders
  scene.add(buildTerrain(road, textures));
  scene.add(buildRoadRibbon(road, textures));
  scene.add(buildHighwayShoulders(road));
  scene.add(buildSidewalks(road, textures));

  // 2. Cross-streets at signalized intersections
  const crossStreetMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltCity,
    roughness: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const tl of road.trafficLights) {
    const crossGeo = new THREE.PlaneGeometry(10, 190);
    crossGeo.rotateX(-Math.PI / 2);
    const crossMesh = new THREE.Mesh(crossGeo, crossStreetMat);
    crossMesh.position.set(tl.pos.x, tl.pos.y + 0.092, tl.pos.z);
    crossMesh.rotation.y = Math.atan2(-tl.tangent.x, -tl.tangent.z);
    crossMesh.receiveShadow = true;
    scene.add(crossMesh);
  }

  // 3. Crosswalk markings & white stop lines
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
    const cw = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 3.6), crossMat);
    cw.rotation.x = -Math.PI / 2;
    cw.rotation.z = -Math.atan2(sample.tangent.x, sample.tangent.z);
    cw.position.copy(sample.pos).setY(sample.pos.y + 0.118);
    scene.add(cw);
  }

  for (const tl of road.trafficLights) {
    const sFwd = road.getSampleAtS(tl.stopLineS);
    const lineFwd = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.45), stopLineMat);
    lineFwd.rotation.x = -Math.PI / 2;
    lineFwd.rotation.z = -Math.atan2(sFwd.tangent.x, sFwd.tangent.z);
    lineFwd.position.copy(sFwd.pos).addScaledVector(sFwd.right, 2.25);
    lineFwd.position.y += 0.122;
    scene.add(lineFwd);

    const sOpp = road.getSampleAtS(tl.oppStopLineS);
    const lineOpp = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.45), stopLineMat);
    lineOpp.rotation.x = -Math.PI / 2;
    lineOpp.rotation.z = -Math.atan2(sOpp.tangent.x, sOpp.tangent.z);
    lineOpp.position.copy(sOpp.pos).addScaledVector(sOpp.right, -2.25);
    lineOpp.position.y += 0.122;
    scene.add(lineOpp);
  }

  // 4. Traffic Light Poles
  const trafficLightVisuals: TrafficLightVisual[] = [];
  for (const tl of road.trafficLights) {
    // Forward direction signal (placed just across intersection so driver sees it while stopped)
    const fwdSample = road.getSampleAtS(road.wrapS(tl.s + 7.5));
    const fwdRig = createTrafficLightPole(tl.id, fwdSample.pos, fwdSample.tangent, fwdSample.right);
    scene.add(fwdRig.group);
    trafficLightVisuals.push(fwdRig.visual);
    obstacles.push({
      kind: 'circle',
      x: fwdRig.group.position.x,
      z: fwdRig.group.position.z,
      radius: 0.45,
      label: 'опора світлофора',
    });

    // Opposing direction signal
    const oppSample = road.getSampleAtS(road.wrapS(tl.s - 7.5));
    const oppRig = createTrafficLightPole(
      tl.id,
      oppSample.pos,
      oppSample.tangent.clone().negate(),
      oppSample.right.clone().negate(),
    );
    scene.add(oppRig.group);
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
    scene.add(signGroup);
    obstacles.push({
      kind: 'circle',
      x: signGroup.position.x,
      z: signGroup.position.z,
      radius: 0.35,
      label: 'дорожній знак',
    });
  }

  // 6. City Buildings along the urban stretch (never blocking intersections)
  for (let i = 0; i < road.samples.length; i += 9) {
    const sample = road.samples[i];
    if (sample.zone !== 'city') continue;

    let nearCross = false;
    for (const tl of road.trafficLights) {
      if (Math.abs(road.signedDeltaS(sample.s, tl.s)) < 26) {
        nearCross = true;
        break;
      }
    }
    if (nearCross) continue;

    for (const side of [-1, 1]) {
      const seed = i * 3 + side;
      const bw = 14 + ((seed * 17) % 10);
      const bd = 13 + ((seed * 23) % 8);
      const bh = 11 + ((seed * 31) % 24);
      const tex = textures.buildingFacades[Math.abs(seed) % textures.buildingFacades.length];
      const bldg = createBuilding(bw, bd, bh, tex);
      const offsetDist = ROAD_HALF_WIDTH + 9.5 + bd * 0.5;
      const bPos = sample.pos.clone().addScaledVector(sample.right, side * offsetDist);
      const rotY = Math.atan2(-sample.tangent.x, -sample.tangent.z);
      bldg.position.set(bPos.x, sample.pos.y - 0.1, bPos.z);
      bldg.rotation.y = rotY;
      scene.add(bldg);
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

  // 7. Street Lamps (Instanced poles + glowing lamp bulbs)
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
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 1.1));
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
    scene.add(poleInst, bulbInst);
  }

  // 8. Instanced Guardrail Posts along Countryside Curves
  const guardrailPosts: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 4) {
    const s = road.samples[i];
    if (s.zone !== 'countryside') continue;
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (ROAD_HALF_WIDTH + 0.65));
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
    scene.add(postInst, railInst);
  }

  // 8b. Highway Reflective Delineator Posts (white/red road markers outside the city)
  const delineators: { pos: THREE.Vector3; rotY: number }[] = [];
  for (let i = 0; i < road.samples.length; i += 10) {
    const s = road.samples[i];
    if (s.zone !== 'countryside') continue;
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
    scene.add(delInst, refInst);
  }

  // 9. Instanced Trees across Countryside & Boulevards
  const treeCoords: { x: number; y: number; z: number; scale: number; tint: THREE.Color }[] = [];
  for (let i = 0; i < 480; i++) {
    // Deterministic scatter
    const rx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const rz = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const x = (Math.abs(rx) - 0.5) * 1350;
    const z = (Math.abs(rz) - 0.5) * 1050 - 70;

    // Keep trees well outside road + city buildings corridor
    const sd = road.worldToTrackSD(x, z);
    const minMargin = sd.sample.zone === 'city' ? 28 : 13;
    if (Math.abs(sd.d) < minMargin) continue;
    // Also avoid cross streets
    if (sd.sample.zone === 'city' && (Math.abs(x + 90) < 16 || Math.abs(x - 165) < 16)) continue;

    const y = road.groundHeightAt(x, z);
    const scale = 0.8 + (Math.abs(Math.sin(i * 3.1)) * 0.65);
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
    scene.add(trunks, crowns);
  }

  const setTimeOfDay = (tod: TimeOfDay) => {
    if (tod === 'day') {
      scene.background = new THREE.Color(0x9ec5e8);
      (scene.fog as THREE.FogExp2).color.setHex(0x9ec5e8);
      (scene.fog as THREE.FogExp2).density = 0.0020;
      sunLight.color.setHex(0xfff4dc);
      sunLight.intensity = 1.9;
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
    envTex.dispose();
  };

  return {
    trafficLightVisuals,
    obstacles,
    sunLight,
    hemiLight,
    lampBulbsMat,
    setTimeOfDay,
    updateTrafficLightMeshes,
    dispose,
  };
}
