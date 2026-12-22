import * as THREE from 'three';
import type { ZoneType } from '../types/sim';

export interface RoadSample {
  s: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  zone: ZoneType;
  speedLimitKmh: number;
}

export interface TrafficLightNode {
  id: number;
  s: number;
  stopLineS: number;
  oppStopLineS: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  cycleDuration: number;
  phaseOffset: number;
  state: 'green' | 'yellow' | 'red';
  crossState: 'green' | 'yellow' | 'red';
}

export interface RoadSignPlacement {
  s: number;
  d: number;
  type:
    | 'limit50'
    | 'limit90'
    | 'limit70'
    | 'crosswalk'
    | 'trafficLight'
    | 'cityEnter'
    | 'cityExit'
    | 'railway'
    | 'narrowRight'
    | 'roadworks'
    | 'parking';
  facingOpposite?: boolean;
}

export interface ParkingZoneSpec {
  id: 'house_garage' | 'street_parking' | 'mall_parking';
  label: string;
  centerS: number;
  sMin: number;
  sMax: number;
  dMax: number;
  parkCheckSMin: number;
  parkCheckSMax: number;
  parkCheckDMin: number;
  parkCheckDMax: number;
  mapX: number;
  mapZ: number;
  shortTag: string;
}

export interface NarrowingZoneSpec {
  startS: number;
  coreStartS: number;
  coreEndS: number;
  endS: number;
}

export interface RailwayCrossingNode {
  s: number;
  stopLineS: number;
  oppStopLineS: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  cycleDuration: number;
  state: 'open' | 'warning' | 'closed';
  barrierClosedRatio: number; // 0 = open (up), 1 = closed (horizontal)
  trainProgress: number; // -1..+1 while crossing
  trainVisible: boolean;
  flashOn: boolean;
}

export const ROAD_HALF_WIDTH = 8.4; // 16.8m total width: 2 forward lanes + 2 opposing lanes
export const LANE_OFFSET = 2.1; // Inner lane center (+2.1 fwd, -2.1 opp)
export const OUTER_LANE_OFFSET = 5.9; // Outer lane center (+5.9 fwd, -5.9 opp)

export class RoadNetwork {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: RoadSample[] = [];
  public readonly totalLength: number;
  public readonly cityStartS: number;
  public readonly cityEndS: number;
  public readonly playerStartS: number;
  public readonly trafficLights: TrafficLightNode[] = [];
  public readonly signPlacements: RoadSignPlacement[] = [];
  public readonly crosswalkPositionsS: number[] = [];
  public readonly parkingZones: ParkingZoneSpec[] = [];
  public readonly narrowingZone: NarrowingZoneSpec;
  public readonly railCrossing: RailwayCrossingNode;

  private readonly sampleCount = 960;

  constructor() {
    // Closed loop (~2.68 km):
    // Bottom section (z = +220): flat 4-lane Urban Avenue (City Zone) with intersections,
    // house + drive-in garage, street parking pockets, and Shopping Mall ("ТРЦ АвтоМол") parking lot.
    // East -> North -> West: 4-lane Countryside Highway with narrowing zone (2->1->2) and railway crossing.
    const controlPoints = [
      // City straight (West -> East)
      new THREE.Vector3(-280, 0, 220),
      new THREE.Vector3(-140, 0, 220),
      new THREE.Vector3(0, 0, 220),
      new THREE.Vector3(140, 0, 220),
      new THREE.Vector3(280, 0, 220),
      // Leaving city East bend
      new THREE.Vector3(410, 1.5, 195),
      new THREE.Vector3(485, 5.0, 95),
      // East highway climb & scenic curve
      new THREE.Vector3(500, 9.5, -55),
      new THREE.Vector3(445, 12.0, -215),
      new THREE.Vector3(310, 8.5, -330),
      // Northern countryside straight + gentle S-curve
      new THREE.Vector3(130, 4.0, -370),
      new THREE.Vector3(-45, 2.5, -320),
      new THREE.Vector3(-220, 6.5, -365),
      new THREE.Vector3(-395, 11.0, -315),
      // West bend flattened around y=5.0 for level Railway Crossing
      new THREE.Vector3(-490, 5.0, -180),
      new THREE.Vector3(-495, 5.0, -25),
      new THREE.Vector3(-435, 1.0, 125),
      new THREE.Vector3(-365, 0, 200),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.5);
    this.totalLength = this.curve.getLength();

    for (let i = 0; i < this.sampleCount; i++) {
      const u = i / this.sampleCount;
      const pos = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const s = u * this.totalLength;

      const inCity = pos.z > 135 && Math.abs(pos.x) < 355;
      this.samples.push({
        s,
        pos,
        tangent,
        right,
        zone: inCity ? 'city' : 'countryside',
        speedLimitKmh: inCity ? 50 : 90,
      });
    }

    let cStart = 0;
    let cEnd = 0;
    for (let i = 0; i < this.samples.length; i++) {
      if (
        this.samples[i].zone === 'city' &&
        this.samples[(i - 1 + this.samples.length) % this.samples.length].zone === 'countryside'
      ) {
        cStart = this.samples[i].s;
      }
      if (
        this.samples[i].zone === 'city' &&
        this.samples[(i + 1) % this.samples.length].zone === 'countryside'
      ) {
        cEnd = this.samples[i].s;
      }
    }
    this.cityStartS = cStart;
    this.cityEndS = cEnd;

    // Two signalized intersections along city straightaway
    const inter1S = this.findNearestS(-90, 220);
    const inter2S = this.findNearestS(165, 220);

    [
      { id: 1, s: inter1S, offset: 0 },
      { id: 2, s: inter2S, offset: 11 },
    ].forEach((cfg) => {
      const sample = this.getSampleAtS(cfg.s);
      this.trafficLights.push({
        id: cfg.id,
        s: cfg.s,
        stopLineS: this.wrapS(cfg.s - 13),
        oppStopLineS: this.wrapS(cfg.s + 13),
        pos: sample.pos.clone(),
        tangent: sample.tangent.clone(),
        right: sample.right.clone(),
        cycleDuration: 22,
        phaseOffset: cfg.offset,
        state: 'green',
        crossState: 'red',
      });
      this.crosswalkPositionsS.push(this.wrapS(cfg.s - 10.5), this.wrapS(cfg.s + 10.5));
    });

    const midCrossS = this.findNearestS(40, 220);
    this.crosswalkPositionsS.push(midCrossS);

    // City Drive-In Landmarks (all safely positioned on right side d > ROAD_HALF_WIDTH)
    const houseS = this.findNearestS(-215, 220);
    this.playerStartS = this.wrapS(houseS + 5.0);
    const houseSample = this.getSampleAtS(houseS);
    const houseMapPos = houseSample.pos.clone().addScaledVector(houseSample.right, 22);

    const streetParkS = this.findNearestS(-25, 220);
    const streetParkSample = this.getSampleAtS(streetParkS);
    const streetParkMapPos = streetParkSample.pos
      .clone()
      .addScaledVector(streetParkSample.right, 12);

    const mallS = this.findNearestS(260, 220);
    const mallSample = this.getSampleAtS(mallS);
    const mallMapPos = mallSample.pos.clone().addScaledVector(mallSample.right, 28);

    this.parkingZones.push(
      {
        id: 'house_garage',
        label: 'Приватний дім і гараж',
        centerS: houseS,
        sMin: this.wrapS(houseS - 20),
        sMax: this.wrapS(houseS + 20),
        dMax: 29.5,
        parkCheckSMin: this.wrapS(houseS + 1.5),
        parkCheckSMax: this.wrapS(houseS + 8.5),
        parkCheckDMin: 18.5,
        parkCheckDMax: 27.5,
        mapX: houseMapPos.x,
        mapZ: houseMapPos.z,
        shortTag: 'Гараж',
      },
      {
        id: 'street_parking',
        label: 'Міська парковка біля дороги',
        centerS: streetParkS,
        sMin: this.wrapS(streetParkS - 17),
        sMax: this.wrapS(streetParkS + 17),
        dMax: 12.1,
        parkCheckSMin: this.wrapS(streetParkS - 14.5),
        parkCheckSMax: this.wrapS(streetParkS + 14.5),
        parkCheckDMin: 8.6,
        parkCheckDMax: 11.7,
        mapX: streetParkMapPos.x,
        mapZ: streetParkMapPos.z,
        shortTag: 'P',
      },
      {
        id: 'mall_parking',
        label: 'Парковка ТРЦ «АВТОМОЛ»',
        centerS: mallS,
        sMin: this.wrapS(mallS - 38),
        sMax: this.wrapS(mallS + 38),
        dMax: 39.5,
        parkCheckSMin: this.wrapS(mallS - 27),
        parkCheckSMax: this.wrapS(mallS + 27),
        parkCheckDMin: 13.0,
        parkCheckDMax: 34.5,
        mapX: mallMapPos.x,
        mapZ: mallMapPos.z,
        shortTag: 'ТЦ',
      },
    );

    // Road Narrowing Zone (2 -> 1 -> 2 lanes per direction) on eastern countryside highway
    const nStart = this.wrapS(this.cityEndS + 310);
    this.narrowingZone = {
      startS: nStart,
      coreStartS: this.wrapS(nStart + 58),
      coreEndS: this.wrapS(nStart + 310),
      endS: this.wrapS(nStart + 368),
    };

    // Animated Railway Crossing on the flattened western highway stretch
    const railS = this.findNearestS(-492, -105);
    const railSample = this.getSampleAtS(railS);
    this.railCrossing = {
      s: railS,
      stopLineS: this.wrapS(railS - 12),
      oppStopLineS: this.wrapS(railS + 12),
      pos: railSample.pos.clone(),
      tangent: railSample.tangent.clone(),
      right: railSample.right.clone(),
      cycleDuration: 42,
      state: 'open',
      barrierClosedRatio: 0,
      trainProgress: -1,
      trainVisible: false,
      flashOn: false,
    };

    const signDist = ROAD_HALF_WIDTH + 0.95; // 9.35m from road centerline

    this.signPlacements.push(
      // City entry & speed 50
      { s: this.wrapS(this.cityStartS + 8), d: signDist, type: 'cityEnter' },
      { s: this.wrapS(this.cityStartS + 16), d: signDist, type: 'limit50' },
      // City exit & speed 90
      { s: this.wrapS(this.cityEndS - 6), d: signDist, type: 'cityExit' },
      { s: this.wrapS(this.cityEndS + 14), d: signDist, type: 'limit90' },
      // Parking signs
      { s: this.wrapS(streetParkS - 19), d: signDist, type: 'parking' },
      { s: this.wrapS(mallS - 39), d: signDist, type: 'parking' },
      // Traffic light warnings
      { s: this.wrapS(inter1S - 45), d: signDist, type: 'trafficLight' },
      { s: this.wrapS(inter2S - 45), d: signDist, type: 'trafficLight' },
      // Mid-city crosswalk warning
      { s: this.wrapS(midCrossS - 28), d: signDist, type: 'crosswalk' },
      // Roadworks + Narrowing zone warning & speed advisory before traffic cones
      { s: this.wrapS(nStart - 68), d: signDist, type: 'roadworks' },
      { s: this.wrapS(nStart - 45), d: signDist, type: 'narrowRight' },
      { s: this.wrapS(nStart - 22), d: signDist, type: 'limit70' },
      { s: this.wrapS(this.narrowingZone.endS + 20), d: signDist, type: 'limit90' },
      // Railway crossing warning signs (both approaches)
      { s: this.wrapS(railS - 65), d: signDist, type: 'railway' },
      { s: this.wrapS(railS + 65), d: -signDist, type: 'railway', facingOpposite: true },
      // Opposing roadworks, narrowing & city signs
      { s: this.wrapS(this.narrowingZone.endS + 68), d: -signDist, type: 'roadworks', facingOpposite: true },
      { s: this.wrapS(this.narrowingZone.endS + 45), d: -signDist, type: 'narrowRight', facingOpposite: true },
      { s: this.wrapS(this.narrowingZone.endS + 22), d: -signDist, type: 'limit70', facingOpposite: true },
      { s: this.wrapS(this.cityEndS - 10), d: -signDist, type: 'cityEnter', facingOpposite: true },
      { s: this.wrapS(this.cityEndS - 18), d: -signDist, type: 'limit50', facingOpposite: true },
      { s: this.wrapS(this.cityStartS + 4), d: -signDist, type: 'cityExit', facingOpposite: true },
      { s: this.wrapS(this.cityStartS - 16), d: -signDist, type: 'limit90', facingOpposite: true },
    );
  }

  public wrapS(s: number): number {
    const len = this.totalLength;
    return ((s % len) + len) % len;
  }

  public signedDeltaS(fromS: number, toS: number): number {
    let diff = this.wrapS(toS) - this.wrapS(fromS);
    if (diff > this.totalLength * 0.5) diff -= this.totalLength;
    if (diff < -this.totalLength * 0.5) diff += this.totalLength;
    return diff;
  }

  public isSWithinSpan(s: number, spanStartS: number, spanEndS: number): boolean {
    const wS = this.wrapS(s);
    const a = this.wrapS(spanStartS);
    const b = this.wrapS(spanEndS);
    if (a <= b) {
      return wS >= a && wS <= b;
    }
    return wS >= a || wS <= b;
  }

  public getNarrowingFactorAtS(s: number): number {
    // Returns 0 (full 4 lanes) .. 1 (narrowed to 1 lane per direction)
    const dFromStart = this.wrapS(s - this.narrowingZone.startS);
    const totalSpan = this.wrapS(this.narrowingZone.endS - this.narrowingZone.startS);
    if (dFromStart > totalSpan) return 0;

    const entryLen = this.wrapS(this.narrowingZone.coreStartS - this.narrowingZone.startS);
    const coreEndFromStart = this.wrapS(this.narrowingZone.coreEndS - this.narrowingZone.startS);

    if (dFromStart < entryLen) {
      return dFromStart / Math.max(1, entryLen);
    }
    if (dFromStart <= coreEndFromStart) {
      return 1;
    }
    const exitLen = Math.max(1, totalSpan - coreEndFromStart);
    return Math.max(0, 1 - (dFromStart - coreEndFromStart) / exitLen);
  }

  public getParkingZoneAtS(s: number): ParkingZoneSpec | null {
    for (const pz of this.parkingZones) {
      if (this.isSWithinSpan(s, pz.sMin, pz.sMax)) {
        return pz;
      }
    }
    return null;
  }

  public getSampleAtS(s: number): RoadSample {
    const wrapped = this.wrapS(s);
    const idxFloat = (wrapped / this.totalLength) * this.sampleCount;
    const i0 = Math.floor(idxFloat) % this.sampleCount;
    const i1 = (i0 + 1) % this.sampleCount;
    const t = idxFloat - Math.floor(idxFloat);

    const a = this.samples[i0];
    const b = this.samples[i1];

    const pos = new THREE.Vector3().lerpVectors(a.pos, b.pos, t);
    const tangent = new THREE.Vector3().lerpVectors(a.tangent, b.tangent, t).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    return {
      s: wrapped,
      pos,
      tangent,
      right,
      zone: t < 0.5 ? a.zone : b.zone,
      speedLimitKmh: t < 0.5 ? a.speedLimitKmh : b.speedLimitKmh,
    };
  }

  public findNearestS(x: number, z: number): number {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.samples.length; i++) {
      const p = this.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    return this.samples[bestIdx].s;
  }

  public worldToTrackSD(
    x: number,
    z: number,
    hintS?: number,
  ): { s: number; d: number; sample: RoadSample; distSq: number } {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintS !== undefined) {
      const centerIdx = Math.floor((this.wrapS(hintS) / this.totalLength) * this.sampleCount);
      for (let offset = -40; offset <= 40; offset++) {
        const idx = (centerIdx + offset + this.sampleCount) % this.sampleCount;
        const p = this.samples[idx].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 1600) {
      for (let i = 0; i < this.samples.length; i++) {
        const p = this.samples[i].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    const base = this.samples[bestIdx];
    const dx = x - base.pos.x;
    const dz = z - base.pos.z;
    const along = dx * base.tangent.x + dz * base.tangent.z;
    const refinedS = this.wrapS(base.s + along);
    const refinedSample = this.getSampleAtS(refinedS);

    const rx = x - refinedSample.pos.x;
    const rz = z - refinedSample.pos.z;
    const d = rx * refinedSample.right.x + rz * refinedSample.right.z;

    return { s: refinedS, d, sample: refinedSample, distSq: rx * rx + rz * rz };
  }

  public groundHeightAt(x: number, z: number): number {
    // Keep entire urban area flat at y = -0.1 so parking lots, house/garage, and sidewalks never clip
    if (z > 135 && Math.abs(x) < 365) {
      return -0.1;
    }

    let bestDistSq = Infinity;
    let roadY = 0;
    let inCity = false;

    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      const dx = x - s.pos.x;
      const dz = z - s.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        roadY = s.pos.y;
        inCity = s.zone === 'city';
      }
    }

    const dist = Math.sqrt(bestDistSq);
    const corridorHalf = ROAD_HALF_WIDTH + 11.5;
    if (dist <= corridorHalf) {
      return roadY - 1.25;
    }

    const blend = Math.min(1, (dist - corridorHalf) / 48);
    const hill = inCity
      ? 0
      : Math.sin(x * 0.011) * Math.cos(z * 0.011) * 9.5 +
        Math.sin(x * 0.025 + z * 0.018) * 3.5;

    return roadY - 1.25 + hill * blend;
  }

  public updateTrafficLights(elapsedSec: number): void {
    for (const tl of this.trafficLights) {
      const t = (elapsedSec + tl.phaseOffset) % tl.cycleDuration;
      if (t < 10.0) {
        tl.state = 'green';
        tl.crossState = 'red';
      } else if (t < 12.5) {
        tl.state = 'yellow';
        tl.crossState = 'red';
      } else if (t < 20.5) {
        tl.state = 'red';
        tl.crossState = 'green';
      } else {
        tl.state = 'red';
        tl.crossState = 'yellow';
      }
    }
  }

  public updateRailwayCrossing(elapsedSec: number): void {
    const rc = this.railCrossing;
    const t = elapsedSec % rc.cycleDuration;
    rc.flashOn = Math.floor(elapsedSec * 2.5) % 2 === 0;

    // 0..24s: open
    // 24..28s: warning + barriers lowering
    // 28..37s: closed + train passing across (-1 -> +1)
    // 37..40.5s: barriers raising
    // 40.5..42s: open
    if (t < 24.0) {
      rc.state = 'open';
      rc.barrierClosedRatio = 0;
      rc.trainVisible = false;
      rc.trainProgress = -1;
    } else if (t < 28.0) {
      rc.state = 'warning';
      rc.barrierClosedRatio = Math.min(1, Math.max(0, (t - 24.5) / 3.0));
      rc.trainVisible = false;
      rc.trainProgress = -1;
    } else if (t < 37.0) {
      rc.state = 'closed';
      rc.barrierClosedRatio = 1;
      rc.trainVisible = true;
      rc.trainProgress = -1 + ((t - 28.0) / 9.0) * 2;
    } else if (t < 40.5) {
      rc.state = 'warning';
      rc.barrierClosedRatio = Math.max(0, 1 - (t - 37.0) / 3.0);
      rc.trainVisible = false;
      rc.trainProgress = 1;
    } else {
      rc.state = 'open';
      rc.barrierClosedRatio = 0;
      rc.trainVisible = false;
      rc.trainProgress = -1;
    }
  }
}
