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
  s: number; // position along track
  stopLineS: number; // forward stop line before intersection
  oppStopLineS: number; // opposing stop line after intersection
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
  d: number; // lateral offset (+ right, - left)
  type: 'limit50' | 'limit90' | 'limit70' | 'crosswalk' | 'trafficLight' | 'cityEnter' | 'cityExit';
  facingOpposite?: boolean;
}

export const ROAD_HALF_WIDTH = 5.0; // 10m total asphalt width (2x 4m lanes + 1m shoulders)
export const LANE_OFFSET = 2.25; // Center of right lane (+2.25) and left lane (-2.25)

export class RoadNetwork {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: RoadSample[] = [];
  public readonly totalLength: number;
  public readonly cityStartS: number;
  public readonly cityEndS: number;
  public readonly trafficLights: TrafficLightNode[] = [];
  public readonly signPlacements: RoadSignPlacement[] = [];
  public readonly crosswalkPositionsS: number[] = [];

  private readonly sampleCount = 900;

  constructor() {
    // Closed loop (~2,600m):
    // Bottom section (z ~ +220..+280): flat Urban Avenue (City Zone) with 2 intersections
    // East curve -> North -> West -> South: Scenic Countryside Highway with gentle hills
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
      // West mountain bend descending back toward city
      new THREE.Vector3(-490, 9.0, -180),
      new THREE.Vector3(-495, 4.0, -25),
      new THREE.Vector3(-435, 1.0, 125),
      new THREE.Vector3(-365, 0, 200),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.5);
    this.totalLength = this.curve.getLength();

    // City zone spans from roughly s = 0 to s = ~760m (or normalized u in [0, 0.28] and [0.95, 1.0])
    // Let's sample uniformly in arc length using getPointAt(u)
    for (let i = 0; i < this.sampleCount; i++) {
      const u = i / this.sampleCount;
      const pos = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const s = u * this.totalLength;

      // Determine city vs countryside based on coordinates (z > 135 and |x| < 360)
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

    // Find contiguous city span around start
    let cStart = 0;
    let cEnd = 0;
    for (let i = 0; i < this.samples.length; i++) {
      if (this.samples[i].zone === 'city' && this.samples[(i - 1 + this.samples.length) % this.samples.length].zone === 'countryside') {
        cStart = this.samples[i].s;
      }
      if (this.samples[i].zone === 'city' && this.samples[(i + 1) % this.samples.length].zone === 'countryside') {
        cEnd = this.samples[i].s;
      }
    }
    this.cityStartS = cStart;
    this.cityEndS = cEnd;

    // Place 2 signalized intersections along the city straightaway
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
        stopLineS: this.wrapS(cfg.s - 10),
        oppStopLineS: this.wrapS(cfg.s + 10),
        pos: sample.pos.clone(),
        tangent: sample.tangent.clone(),
        right: sample.right.clone(),
        cycleDuration: 22,
        phaseOffset: cfg.offset,
        state: 'green',
        crossState: 'red',
      });
      this.crosswalkPositionsS.push(this.wrapS(cfg.s - 7.5), this.wrapS(cfg.s + 7.5));
    });

    // Extra mid-city crosswalk
    const midCrossS = this.findNearestS(40, 220);
    this.crosswalkPositionsS.push(midCrossS);

    // Populate realistic Ukrainian road signs
    this.signPlacements.push(
      // Entering city from West -> City sign + 50 limit
      { s: this.wrapS(this.cityStartS + 8), d: 5.8, type: 'cityEnter' },
      { s: this.wrapS(this.cityStartS + 16), d: 5.8, type: 'limit50' },
      // Leaving city to East -> City Exit + 90 limit
      { s: this.wrapS(this.cityEndS - 6), d: 5.8, type: 'cityExit' },
      { s: this.wrapS(this.cityEndS + 14), d: 5.8, type: 'limit90' },
      // Traffic light warnings before intersections
      { s: this.wrapS(inter1S - 45), d: 5.8, type: 'trafficLight' },
      { s: this.wrapS(inter2S - 45), d: 5.8, type: 'trafficLight' },
      // Crosswalk warning before mid-city zebra
      { s: this.wrapS(midCrossS - 28), d: 5.8, type: 'crosswalk' },
      // Highway curve speed advisories (70) & return to 90
      { s: this.wrapS(this.cityEndS + 260), d: 5.8, type: 'limit70' },
      { s: this.wrapS(this.cityEndS + 520), d: 5.8, type: 'limit90' },
      { s: this.wrapS(this.cityEndS + 1050), d: 5.8, type: 'limit70' },
      { s: this.wrapS(this.cityEndS + 1320), d: 5.8, type: 'limit90' },
      // Opposing lane city entry/exit signs
      { s: this.wrapS(this.cityEndS - 10), d: -5.8, type: 'cityEnter', facingOpposite: true },
      { s: this.wrapS(this.cityEndS - 18), d: -5.8, type: 'limit50', facingOpposite: true },
      { s: this.wrapS(this.cityStartS + 4), d: -5.8, type: 'cityExit', facingOpposite: true },
      { s: this.wrapS(this.cityStartS - 16), d: -5.8, type: 'limit90', facingOpposite: true },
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
      for (let offset = -35; offset <= 35; offset++) {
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

    if (bestDistSq > 400) {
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
    // Smooth terrain height anchored to nearest road height so road never clips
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
      // 0..10s green, 10..12.5s yellow, 12.5..22s red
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
}
