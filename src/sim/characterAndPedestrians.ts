import * as THREE from 'three';
import type { CrosswalkSpec, RoadNetwork } from './roadSystem';

export interface HumanStyleOptions {
  shirtColor: number;
  pantsColor: number;
  skinColor?: number;
  hairColor?: number;
  shoeColor?: number;
  scale?: number;
  hasCap?: boolean;
}

export interface HumanRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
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

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor ?? 0xf1c29b,
    roughness: 0.72,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: opts.shirtColor,
    roughness: 0.68,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: opts.pantsColor,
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

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0);
  root.add(torsoGroup);

  // Torso / Jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.24), shirtMat);
  torso.position.y = 0.28;
  torso.castShadow = true;
  torso.receiveShadow = true;
  torsoGroup.add(torso);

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

  if (opts.hasCap) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.13), shirtMat);
    visor.position.set(0, 0.79, 0.14);
    torsoGroup.add(visor);
  }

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

  // Legs (hips at y = 0.84)
  const buildLeg = (xOffset: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.84, 0);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.74, 0.18), pantsMat);
    leg.position.y = -0.37;
    leg.castShadow = true;
    leg.receiveShadow = true;
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.25), shoeMat);
    shoe.position.set(0, -0.79, 0.03);
    shoe.castShadow = true;
    pivot.add(shoe);

    return pivot;
  };

  const leftLegPivot = buildLeg(-0.115);
  const rightLegPivot = buildLeg(0.115);
  root.add(leftLegPivot, rightLegPivot);

  return {
    root,
    torsoGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
  };
}

export function animateHumanWalk(rig: HumanRig, walkPhase: number, movingRatio: number): void {
  const amp = THREE.MathUtils.clamp(movingRatio, 0, 1);
  if (amp > 0.02) {
    const swing = Math.sin(walkPhase);
    rig.leftLegPivot.rotation.x = swing * 0.56 * amp;
    rig.rightLegPivot.rotation.x = -swing * 0.56 * amp;
    rig.leftArmPivot.rotation.x = -swing * 0.46 * amp;
    rig.rightArmPivot.rotation.x = swing * 0.46 * amp;
    rig.torsoGroup.position.y = 0.88 + Math.abs(swing) * 0.035 * amp;
  } else {
    rig.leftLegPivot.rotation.x *= 0.82;
    rig.rightLegPivot.rotation.x *= 0.82;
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
