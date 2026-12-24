import * as THREE from 'three';
import type { CrosswalkSpec, RoadNetwork } from './roadSystem';

export type HumanPose = 'standing' | 'sitting' | 'lying';

export interface HumanStyleOptions {
  shirtColor: number;
  pantsColor: number;
  skinColor?: number;
  hairColor?: number;
  shoeColor?: number;
  scale?: number;
  hasCap?: boolean;
  uniform?: 'casual' | 'taxi';
}

export interface HumanRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  shirtMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  capGroup: THREE.Group;
  taxiUniformParts: THREE.Object3D[];
  baseShirtColor: number;
  basePantsColor: number;
  hasCasualCap: boolean;
  pose: HumanPose;
}

export interface PedestrianInstance {
  id: number;
  rig: HumanRig;
  crosswalk: CrosswalkSpec;
  offset: number;
  dir: 1 | -1;
  speed: number;
  waitTimer: number;
  walkPhase: number;
  worldX: number;
  worldZ: number;
  isWalking: boolean;
  hitCooldownSec: number;
}

export function createHumanMesh(opts: HumanStyleOptions): HumanRig {
  const root = new THREE.Group();
  const scale = opts.scale ?? 1.0;
  root.scale.setScalar(scale);

  const isTaxi = opts.uniform === 'taxi';
  const baseShirtColor = opts.shirtColor;
  const basePantsColor = opts.pantsColor;

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor ?? 0xf1c29b,
    roughness: 0.72,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: isTaxi ? 0xfacc15 : baseShirtColor,
    roughness: 0.68,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isTaxi ? 0x111827 : basePantsColor,
    roughness: 0.78,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts.hairColor ?? 0x2b2018,
    roughness: 0.82,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: opts.shoeColor ?? 0x1b2029,
    roughness: 0.65,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x11151d });
  const checkerDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
  const checkerYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0);
  root.add(torsoGroup);

  // Torso / Jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), shirtMat);
  torso.position.y = 0.28;
  torso.castShadow = true;
  torso.receiveShadow = true;
  torsoGroup.add(torso);

  // Taxi Uniform Checker Belt / Badge / Shoulder Epaulettes
  const taxiUniformParts: THREE.Object3D[] = [];
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.03), checkerDarkMat);
  badge.position.set(-0.11, 0.42, 0.128);
  const sashFront = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.065, 0.252), checkerDarkMat);
  sashFront.position.set(0, 0.12, 0);
  const sashCheck1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.068, 0.258), checkerYellowMat);
  sashCheck1.position.set(-0.11, 0.12, 0);
  const sashCheck2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.068, 0.258), checkerYellowMat);
  sashCheck2.position.set(0.11, 0.12, 0);
  const leftEp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.14), checkerDarkMat);
  leftEp.position.set(-0.18, 0.57, 0);
  const rightEp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.14), checkerDarkMat);
  rightEp.position.set(0.18, 0.57, 0);
  [badge, sashFront, sashCheck1, sashCheck2, leftEp, rightEp].forEach((part) => {
    part.visible = isTaxi;
    torsoGroup.add(part);
    taxiUniformParts.push(part);
  });

  // Pelvis / Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.23), pantsMat);
  pelvis.position.y = -0.02;
  pelvis.castShadow = true;
  torsoGroup.add(pelvis);

  // Neck & Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.09, 10), skinMat);
  neck.position.y = 0.59;
  torsoGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), skinMat);
  head.position.y = 0.74;
  head.castShadow = true;
  torsoGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hair.position.set(0, 0.755, -0.015);
  hair.rotation.x = -0.18;
  torsoGroup.add(hair);

  // Cap / Taxi Driver Peaked Cap
  const capGroup = new THREE.Group();
  capGroup.visible = Boolean(opts.hasCap || isTaxi);
  const capCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.138, 0.146, 0.085, 14),
    isTaxi ? checkerDarkMat : shirtMat,
  );
  capCrown.position.set(0, 0.85, 0);
  const capBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.148, 0.149, 0.026, 14),
    checkerYellowMat,
  );
  capBand.position.set(0, 0.815, 0);
  capBand.visible = isTaxi;
  taxiUniformParts.push(capBand);
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.13), checkerDarkMat);
  capVisor.position.set(0, 0.795, 0.14);
  capGroup.add(capCrown, capBand, capVisor);
  torsoGroup.add(capGroup);

  // Eyes facing +Z forward
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMat);
  leftEye.position.set(-0.048, 0.75, 0.128);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMat);
  rightEye.position.set(0.048, 0.75, 0.128);
  torsoGroup.add(leftEye, rightEye);

  // Arms
  const buildArm = (xOffset: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.52, 0);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.13), shirtMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    pivot.add(upper);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.11), skinMat);
    forearm.position.y = -0.43;
    forearm.castShadow = true;
    pivot.add(forearm);

    return pivot;
  };

  const leftArmPivot = buildArm(-0.29);
  const rightArmPivot = buildArm(0.29);
  torsoGroup.add(leftArmPivot, rightArmPivot);

  // Legs with knee articulation (hips at y = 0.84 -> shoe bottom at y = 0)
  const buildLeg = (xOffset: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.38, 0.185), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.36, 0.175), pantsMat);
    shin.position.y = -0.18;
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.25), shoeMat);
    shoe.position.set(0, -0.41, 0.03);
    shoe.castShadow = true;
    knee.add(shoe);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-0.115);
  const rightLeg = buildLeg(0.115);
  root.add(leftLeg.hip, rightLeg.hip);

  return {
    root,
    torsoGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot: leftLeg.hip,
    rightLegPivot: rightLeg.hip,
    leftKneePivot: leftLeg.knee,
    rightKneePivot: rightLeg.knee,
    shirtMat,
    pantsMat,
    capGroup,
    taxiUniformParts,
    baseShirtColor,
    basePantsColor,
    hasCasualCap: Boolean(opts.hasCap),
    pose: 'standing',
  };
}

export function setHumanTaxiUniform(rig: HumanRig, enabled: boolean): void {
  rig.shirtMat.color.setHex(enabled ? 0xfacc15 : rig.baseShirtColor);
  rig.pantsMat.color.setHex(enabled ? 0x111827 : rig.basePantsColor);
  rig.capGroup.visible = enabled || rig.hasCasualCap;
  for (const part of rig.taxiUniformParts) {
    part.visible = enabled;
  }
}

export function setHumanPose(rig: HumanRig, pose: HumanPose): void {
  rig.pose = pose;
  rig.root.rotation.order = 'YXZ';
  if (pose === 'standing') {
    rig.root.rotation.x = 0;
    rig.torsoGroup.position.set(0, 0.88, 0);
    rig.torsoGroup.rotation.set(0, 0, 0);
    rig.leftLegPivot.position.set(-0.115, 0.84, 0);
    rig.rightLegPivot.position.set(0.115, 0.84, 0);
    rig.leftLegPivot.rotation.set(0, 0, 0);
    rig.rightLegPivot.rotation.set(0, 0, 0);
    rig.leftKneePivot.rotation.set(0, 0, 0);
    rig.rightKneePivot.rotation.set(0, 0, 0);
    rig.leftArmPivot.rotation.set(0, 0, 0);
    rig.rightArmPivot.rotation.set(0, 0, 0);
  } else if (pose === 'sitting') {
    rig.root.rotation.x = 0;
    rig.torsoGroup.position.set(0, 0.48, 0);
    rig.torsoGroup.rotation.set(-0.04, 0, 0);
    rig.leftLegPivot.position.set(-0.115, 0.46, 0);
    rig.rightLegPivot.position.set(0.115, 0.46, 0);
    rig.leftLegPivot.rotation.set(-Math.PI * 0.48, 0, 0);
    rig.rightLegPivot.rotation.set(-Math.PI * 0.48, 0, 0);
    rig.leftKneePivot.rotation.set(Math.PI * 0.48, 0, 0);
    rig.rightKneePivot.rotation.set(Math.PI * 0.48, 0, 0);
    rig.leftArmPivot.rotation.set(-0.34, 0, 0.12);
    rig.rightArmPivot.rotation.set(-0.34, 0, -0.12);
  } else {
    // Lying flat on back: with rotation.order = 'YXZ', root.rotation.y = Math.PI, and root.rotation.x = -Math.PI/2,
    // eyes (+Z local) point +Y (up toward ceiling) and head (+Y local) points +Z (onto the pillow)
    rig.torsoGroup.position.set(0, 0.88, 0);
    rig.torsoGroup.rotation.set(0, 0, 0);
    rig.leftLegPivot.position.set(-0.115, 0.84, 0);
    rig.rightLegPivot.position.set(0.115, 0.84, 0);
    rig.leftLegPivot.rotation.set(0, 0, 0);
    rig.rightLegPivot.rotation.set(0, 0, 0);
    rig.leftKneePivot.rotation.set(0, 0, 0);
    rig.rightKneePivot.rotation.set(0, 0, 0);
    rig.leftArmPivot.rotation.set(0, 0, 0.12);
    rig.rightArmPivot.rotation.set(0, 0, -0.12);
    rig.root.rotation.x = -Math.PI * 0.5;
  }
}

export function animateHumanWalk(rig: HumanRig, walkPhase: number, movingRatio: number): void {
  if (rig.pose !== 'standing') return;
  const amp = THREE.MathUtils.clamp(movingRatio, 0, 1);
  if (amp > 0.02) {
    const swing = Math.sin(walkPhase);
    rig.leftLegPivot.rotation.x = swing * 0.56 * amp;
    rig.rightLegPivot.rotation.x = -swing * 0.56 * amp;
    rig.leftKneePivot.rotation.x = Math.max(0, -swing) * 0.35 * amp;
    rig.rightKneePivot.rotation.x = Math.max(0, swing) * 0.35 * amp;
    rig.leftArmPivot.rotation.x = -swing * 0.46 * amp;
    rig.rightArmPivot.rotation.x = swing * 0.46 * amp;
    rig.torsoGroup.position.y = 0.88 + Math.abs(swing) * 0.035 * amp;
  } else {
    rig.leftLegPivot.rotation.x *= 0.82;
    rig.rightLegPivot.rotation.x *= 0.82;
    rig.leftKneePivot.rotation.x *= 0.82;
    rig.rightKneePivot.rotation.x *= 0.82;
    rig.leftArmPivot.rotation.x *= 0.82;
    rig.rightArmPivot.rotation.x *= 0.82;
    rig.torsoGroup.position.y = 0.88;
  }
}

const PEDESTRIAN_PALETTES: Array<{ shirt: number; pants: number; hair: number; hasCap?: boolean }> = [
  { shirt: 0xe11d48, pants: 0x1e293b, hair: 0x231810 },
  { shirt: 0x2563eb, pants: 0x334155, hair: 0x4b321c, hasCap: true },
  { shirt: 0xf59e0b, pants: 0x1f2937, hair: 0x18181b },
  { shirt: 0x10b981, pants: 0x27272a, hair: 0x6b4423 },
  { shirt: 0xa855f7, pants: 0x0f172a, hair: 0x2d1f14 },
  { shirt: 0xec4899, pants: 0x374151, hair: 0x85522d },
  { shirt: 0x0ea5e9, pants: 0x1e293b, hair: 0x1e1b18, hasCap: true },
  { shirt: 0xf97316, pants: 0x292524, hair: 0x3f2a18 },
];

export interface TaxiBeaconRig {
  root: THREE.Group;
  markerMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  markerMat: THREE.MeshStandardMaterial;
}

export function createTaxiMarkerRig(colorHex: number): TaxiBeaconRig {
  const root = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.75, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(ring);

  const markerMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  const markerMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), markerMat);
  markerMesh.position.y = 3.2;
  root.add(markerMesh);

  return { root, markerMesh, ringMat, markerMat };
}

export function createTaxiPassengerMesh(paletteIndex: number): HumanRig {
  const pal = PEDESTRIAN_PALETTES[Math.abs(paletteIndex) % PEDESTRIAN_PALETTES.length];
  return createHumanMesh({
    shirtColor: pal.shirt,
    pantsColor: pal.pants,
    hairColor: pal.hair,
    hasCap: pal.hasCap,
    scale: 1.0,
  });
}

export function createCityPedestrians(
  parent: THREE.Group,
  road: RoadNetwork,
): PedestrianInstance[] {
  if (road.trackId !== 'city_highway' || road.crosswalks.length === 0) {
    return [];
  }

  const peds: PedestrianInstance[] = [];
  let nextId = 1;

  for (let i = 0; i < road.crosswalks.length; i++) {
    const cw = road.crosswalks[i];
    // Put 2 pedestrians on main avenue crosswalks and 1-2 on side street crosswalks
    const count = cw.trafficLightId !== undefined || cw.id === 'mid_city_cross' ? 2 : 1;

    for (let k = 0; k < count; k++) {
      const pal = PEDESTRIAN_PALETTES[(nextId - 1) % PEDESTRIAN_PALETTES.length];
      const rig = createHumanMesh({
        shirtColor: pal.shirt,
        pantsColor: pal.pants,
        hairColor: pal.hair,
        hasCap: pal.hasCap,
        scale: 0.96 + ((nextId % 3) * 0.04),
      });

      const dir: 1 | -1 = k % 2 === 0 ? 1 : -1;
      // Start at staggered curb / crossing offsets so some are visibly crossing immediately
      const startOffset =
        cw.trafficLightId !== undefined
          ? dir * -(cw.halfLength - 0.8)
          : dir * (-cw.halfLength * 0.65 + k * 2.5);

      const wx = cw.worldX + cw.crossDirX * startOffset;
      const wz = cw.worldZ + cw.crossDirZ * startOffset;

      rig.root.position.set(wx, 0.05, wz);
      rig.root.rotation.y = Math.atan2(cw.crossDirX * dir, cw.crossDirZ * dir);
      parent.add(rig.root);

      peds.push({
        id: nextId++,
        rig,
        crosswalk: cw,
        offset: startOffset,
        dir,
        speed: 1.48 + (nextId % 4) * 0.14,
        waitTimer: cw.trafficLightId !== undefined ? 0 : (nextId % 3) * 0.45,
        walkPhase: nextId * 1.1,
        worldX: wx,
        worldZ: wz,
        isWalking: false,
        hitCooldownSec: 0,
      });
    }
  }

  return peds;
}

export function updatePedestrians(
  peds: PedestrianInstance[],
  dt: number,
  road: RoadNetwork,
): void {
  for (const p of peds) {
    if (p.hitCooldownSec > 0) {
      p.hitCooldownSec = Math.max(0, p.hitCooldownSec - dt);
    }

    const cw = p.crosswalk;
    const tl = cw.trafficLightId
      ? road.trafficLights.find((t) => t.id === cw.trafficLightId)
      : undefined;

    const nearCurb = Math.abs(p.offset) >= cw.halfLength - 1.15;
    const headingOutward =
      (p.offset <= -(cw.halfLength - 1.15) && p.dir === 1) ||
      (p.offset >= cw.halfLength - 1.15 && p.dir === -1);
    const onRoadway = Math.abs(p.offset) < cw.halfLength - 1.4;

    let shouldWalk = true;
    let speedMult = 1.0;

    if (p.waitTimer > 0) {
      p.waitTimer = Math.max(0, p.waitTimer - dt);
      shouldWalk = false;
    } else if (tl) {
      if (nearCurb && headingOutward && tl.crossState !== 'green') {
        // Wait at sidewalk curb until pedestrian green signal
        shouldWalk = false;
      } else if (onRoadway && tl.crossState !== 'green') {
        // Hurry slightly to finish clearing the roadway
        speedMult = 1.32;
      }
    }

    if (shouldWalk) {
      p.offset += p.dir * p.speed * speedMult * dt;
      if (p.offset >= cw.halfLength) {
        p.offset = cw.halfLength;
        p.dir = -1;
        p.waitTimer = tl ? 0.5 : 0.8 + (p.id % 3) * 0.45;
        shouldWalk = false;
      } else if (p.offset <= -cw.halfLength) {
        p.offset = -cw.halfLength;
        p.dir = 1;
        p.waitTimer = tl ? 0.5 : 0.8 + (p.id % 3) * 0.45;
        shouldWalk = false;
      }
    }

    p.isWalking = shouldWalk;

    // Slight lane separation along crosswalk width so 2 opposite pedestrians pass cleanly
    const sideShift = p.id % 2 === 0 ? -0.55 : 0.55;
    const perpX = -cw.crossDirZ;
    const perpZ = cw.crossDirX;

    p.worldX = cw.worldX + cw.crossDirX * p.offset + perpX * sideShift;
    p.worldZ = cw.worldZ + cw.crossDirZ * p.offset + perpZ * sideShift;

    const curbLift = Math.abs(p.offset) > cw.halfLength - 1.1 ? 0.14 : 0.04;
    p.rig.root.position.set(p.worldX, curbLift, p.worldZ);
    p.rig.root.rotation.y = Math.atan2(cw.crossDirX * p.dir, cw.crossDirZ * p.dir);

    if (shouldWalk) {
      p.walkPhase += dt * p.speed * speedMult * 4.4;
    }
    animateHumanWalk(p.rig, p.walkPhase, shouldWalk ? 1 : 0);
  }
}
