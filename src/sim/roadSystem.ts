import * as THREE from 'three';
import type { TaxiLocationMarker, TrackId, ZoneType } from '../types/sim';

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
  poleS: number;
  oppPoleS: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  cycleDuration: number;
  phaseOffset: number;
  state: 'green' | 'yellow' | 'red';
  crossState: 'green' | 'yellow' | 'red';
}

export interface CrosswalkSpec {
  id: string;
  worldX: number;
  worldZ: number;
  crossDirX: number;
  crossDirZ: number;
  halfLength: number;
  width: number;
  trafficLightId?: number;
}

export interface UndergroundParkingSpec {
  id: 'underground_parking';
  label: string;
  centerS: number;
  sMin: number;
  sMax: number;
  xMin: number;
  xMax: number;
  rampXMin: number;
  rampXMax: number;
  throatZStart: number;
  rampZStart: number;
  rampZEnd: number;
  hallZEnd: number;
  pitXMin: number;
  pitXMax: number;
  pitZMin: number;
  pitZMax: number;
  surfaceY: number;
  floorY: number;
  ceilingY: number;
  mapX: number;
  mapZ: number;
  shortTag: string;
}

export interface UndergroundSurfaceInfo {
  inZone: boolean;
  inPit: boolean;
  inThroat: boolean;
  inRamp: boolean;
  inBasement: boolean;
  y: number;
  slopeZ: number;
}

export interface RoadSignPlacement {
  s: number;
  d: number;
  type:
    | 'limit50'
    | 'limit90'
    | 'limit70'
    | 'unlimited'
    | 'crosswalk'
    | 'trafficLight'
    | 'cityEnter'
    | 'cityExit'
    | 'railway'
    | 'narrowRight'
    | 'roadworks'
    | 'parking'
    | 'deadend'
    | 'courtyard';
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

export interface SideCorridorSpec {
  id: string;
  label: string;
  kind: 'intersection' | 'courtyard' | 'deadend' | 'station';
  centerS: number;
  sMin: number;
  sMax: number;
  dMin: number;
  dMax: number;
  mapX: number;
  mapZ: number;
  shortTag: string;
}

export interface ExtraDrivableRect {
  id: 'airport' | 'ferry' | 'impound';
  label: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  y: number;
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

export interface RoundaboutSpec {
  x: number;
  z: number;
  innerRadius: number;
  outerRadius: number;
}

export interface SecondaryPolylineSpec {
  id: string;
  label: string;
  halfWidth: number;
  points: { x: number; z: number }[];
}

export interface SecondarySurfaceInfo {
  signedDist: number;
  clampX: number;
  clampZ: number;
  inRoundabout: boolean;
  label: string;
}

export const ROAD_HALF_WIDTH = 8.4; // 16.8m total width: 2 forward lanes + 2 opposing lanes
export const LANE_OFFSET = 2.1; // Inner lane center (+2.1 fwd, -2.1 opp)
export const OUTER_LANE_OFFSET = 5.9; // Outer lane center (+5.9 fwd, -5.9 opp)
export const SECONDARY_HALF_WIDTH = 7.2; // 14.4m parallel city street width

export class RoadNetwork {
  public readonly trackId: TrackId;
  public readonly trackLabel: string;
  public readonly unlimitedSpeed: boolean;
  public readonly hasNarrowingZone: boolean;
  public readonly hasRailCrossing: boolean;
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: RoadSample[] = [];
  public readonly totalLength: number;
  public readonly cityStartS: number;
  public readonly cityEndS: number;
  public readonly playerStartS: number;
  public readonly parallelMergeS: number;
  public readonly westBoulevardS: number;
  public readonly trainStationS: number;
  public readonly trafficLights: TrafficLightNode[] = [];
  public readonly signPlacements: RoadSignPlacement[] = [];
  public readonly crosswalkPositionsS: number[] = [];
  public readonly crosswalks: CrosswalkSpec[] = [];
  public readonly parkingZones: ParkingZoneSpec[] = [];
  public readonly undergroundParking: UndergroundParkingSpec | null = null;
  public readonly sideCorridors: SideCorridorSpec[] = [];
  public readonly extraDrivableRects: ExtraDrivableRect[] = [];
  public readonly taxiLocations: TaxiLocationMarker[] = [];
  public readonly secondaryPolylines: SecondaryPolylineSpec[] = [];
  public readonly roundabout: RoundaboutSpec | null = null;
  public readonly narrowingZone: NarrowingZoneSpec;
  public readonly railCrossing: RailwayCrossingNode;

  private readonly sampleCount = 960;

  constructor(trackId: TrackId = 'city_highway') {
    this.trackId = trackId;
    this.unlimitedSpeed = trackId === 'speed_circuit';
    this.trackLabel =
      trackId === 'speed_circuit'
        ? 'Швидкісний трек (Безліміт)'
        : 'Місто і Траса (ПДР)';
    this.hasNarrowingZone = trackId === 'city_highway';
    this.hasRailCrossing = trackId === 'city_highway';

    const controlPoints =
      trackId === 'speed_circuit'
        ? [
            new THREE.Vector3(-420, 0, 240),
            new THREE.Vector3(-180, 0, 240),
            new THREE.Vector3(60, 0, 240),
            new THREE.Vector3(300, 0, 240),
            new THREE.Vector3(490, 2.0, 200),
            new THREE.Vector3(560, 6.0, 60),
            new THREE.Vector3(520, 10.0, -130),
            new THREE.Vector3(360, 12.0, -290),
            new THREE.Vector3(160, 8.0, -390),
            new THREE.Vector3(-40, 5.0, -340),
            new THREE.Vector3(-230, 8.5, -410),
            new THREE.Vector3(-440, 11.0, -340),
            new THREE.Vector3(-560, 6.0, -160),
            new THREE.Vector3(-545, 2.0, 55),
            new THREE.Vector3(-495, 0, 195),
          ]
        : [
            // City straight (West -> East)
            new THREE.Vector3(-280, 0, 220),
            new THREE.Vector3(-140, 0, 220),
            new THREE.Vector3(0, 0, 220),
            new THREE.Vector3(140, 0, 220),
            new THREE.Vector3(280, 0, 220),
            new THREE.Vector3(368, 0, 206),
            // Leaving city East bend
            new THREE.Vector3(445, 2.2, 165),
            new THREE.Vector3(492, 5.5, 70),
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

      const inCity = trackId === 'city_highway' && pos.z > 135 && pos.x > -355 && pos.x < 388;
      this.samples.push({
        s,
        pos,
        tangent,
        right,
        zone: inCity ? 'city' : 'countryside',
        speedLimitKmh: trackId === 'speed_circuit' ? 0 : inCity ? 50 : 90,
      });
    }

    if (trackId === 'speed_circuit') {
      this.cityStartS = 0;
      this.cityEndS = 0;
      this.playerStartS = this.findNearestS(-340, 240);
      this.parallelMergeS = 0;
      this.westBoulevardS = -9999;
      this.trainStationS = -9999;
      this.narrowingZone = { startS: 0, coreStartS: 0, coreEndS: 0, endS: 0 };
      const dummySample = this.samples[0];
      this.railCrossing = {
        s: -9999,
        stopLineS: -9999,
        oppStopLineS: -9999,
        pos: dummySample.pos.clone(),
        tangent: dummySample.tangent.clone(),
        right: dummySample.right.clone(),
        cycleDuration: 42,
        state: 'open',
        barrierClosedRatio: 0,
        trainProgress: -1,
        trainVisible: false,
        flashOn: false,
      };
      const signDist = ROAD_HALF_WIDTH + 1.2;
      for (let i = 0; i < 6; i++) {
        this.signPlacements.push({
          s: this.wrapS(this.playerStartS + 80 + i * (this.totalLength / 6)),
          d: signDist,
          type: 'unlimited',
        });
      }
      return;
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

    // Two signalized intersections along city straightaway (both drivable left & right!)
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
        stopLineS: this.wrapS(cfg.s - 14.5),
        oppStopLineS: this.wrapS(cfg.s + 14.5),
        poleS: this.wrapS(cfg.s - 13.6),
        oppPoleS: this.wrapS(cfg.s + 13.6),
        pos: sample.pos.clone(),
        tangent: sample.tangent.clone(),
        right: sample.right.clone(),
        cycleDuration: 22,
        phaseOffset: cfg.offset,
        state: 'green',
        crossState: 'red',
      });
      const sBefore = this.wrapS(cfg.s - 10.5);
      const sAfter = this.wrapS(cfg.s + 10.5);
      this.crosswalkPositionsS.push(sBefore, sAfter);

      const smpBefore = this.getSampleAtS(sBefore);
      this.crosswalks.push({
        id: `tl_${cfg.id}_west`,
        worldX: smpBefore.pos.x,
        worldZ: smpBefore.pos.z,
        crossDirX: smpBefore.right.x,
        crossDirZ: smpBefore.right.z,
        halfLength: 9.8,
        width: 3.2,
        trafficLightId: cfg.id,
      });
      const smpAfter = this.getSampleAtS(sAfter);
      this.crosswalks.push({
        id: `tl_${cfg.id}_east`,
        worldX: smpAfter.pos.x,
        worldZ: smpAfter.pos.z,
        crossDirX: smpAfter.right.x,
        crossDirZ: smpAfter.right.z,
        halfLength: 9.8,
        width: 3.2,
        trafficLightId: cfg.id,
      });
    });

    const midCrossS = this.findNearestS(24, 220);
    this.crosswalkPositionsS.push(midCrossS);
    const midCrossSample = this.getSampleAtS(midCrossS);
    this.crosswalks.push({
      id: 'mid_city_cross',
      worldX: midCrossSample.pos.x,
      worldZ: midCrossSample.pos.z,
      crossDirX: midCrossSample.right.x,
      crossDirZ: midCrossSample.right.z,
      halfLength: 9.8,
      width: 3.2,
    });

    // Side-street crosswalks for active pedestrian traffic throughout expanded streets
    this.crosswalks.push(
      {
        id: 'west_blvd_cross',
        worldX: -180,
        worldZ: 207,
        crossDirX: 1,
        crossDirZ: 0,
        halfLength: 8.6,
        width: 2.8,
      },
      {
        id: 'parallel_west_cross',
        worldX: -76,
        worldZ: 120,
        crossDirX: 0,
        crossDirZ: 1,
        halfLength: 8.4,
        width: 2.8,
      },
      {
        id: 'roundabout_west_cross',
        worldX: 136,
        worldZ: 120,
        crossDirX: 0,
        crossDirZ: 1,
        halfLength: 8.4,
        width: 2.8,
      },
      {
        id: 'northern_ave_cross',
        worldX: 30,
        worldZ: 45,
        crossDirX: 0,
        crossDirZ: 1,
        halfLength: 8.4,
        width: 2.8,
      },
      {
        id: 'southern_ave_cross',
        worldX: 35,
        worldZ: 305,
        crossDirX: 0,
        crossDirZ: 1,
        halfLength: 8.4,
        width: 2.8,
      },
    );

    // City Drive-In Landmarks (House+Garage, Courtyard, Street Parking, Dead-End, Mall)
    const houseS = this.findNearestS(-215, 220);
    this.playerStartS = this.wrapS(houseS + 5.0);
    const houseSample = this.getSampleAtS(houseS);
    const houseMapPos = houseSample.pos.clone().addScaledVector(houseSample.right, 22);

    const courtyardS = this.findNearestS(-152, 220);
    const courtyardSample = this.getSampleAtS(courtyardS);
    const courtyardMapPos = courtyardSample.pos.clone().addScaledVector(courtyardSample.right, 24);

    const streetParkS = this.findNearestS(-25, 220);
    const streetParkSample = this.getSampleAtS(streetParkS);
    const streetParkMapPos = streetParkSample.pos
      .clone()
      .addScaledVector(streetParkSample.right, 12);

    const deadendS = this.findNearestS(102, 220);
    const deadendSample = this.getSampleAtS(deadendS);
    const deadendMapPos = deadendSample.pos.clone().addScaledVector(deadendSample.right, 30);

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

    const ugS = this.findNearestS(54, 220);
    this.undergroundParking = {
      id: 'underground_parking',
      label: 'Підземний паркінг під будинком',
      centerS: ugS,
      sMin: this.wrapS(ugS - 16.5),
      sMax: this.wrapS(ugS + 16.5),
      xMin: 38.0,
      xMax: 70.0,
      rampXMin: 48.3,
      rampXMax: 59.7,
      throatZStart: 228.4,
      rampZStart: 233.0,
      rampZEnd: 254.0,
      hallZEnd: 288.0,
      pitXMin: 36.0,
      pitXMax: 72.0,
      pitZMin: 232.0,
      pitZMax: 290.0,
      surfaceY: 0.08,
      floorY: -4.1,
      ceilingY: -0.38,
      mapX: 54,
      mapZ: 258,
      shortTag: 'Паркінг -1',
    };

    const i1Sample = this.getSampleAtS(inter1S);
    const i2Sample = this.getSampleAtS(inter2S);
    this.sideCorridors.push(
      {
        id: 'inter_1',
        label: 'Перехрестя 1 (бокові вулиці)',
        kind: 'intersection',
        centerS: inter1S,
        sMin: this.wrapS(inter1S - 7.8),
        sMax: this.wrapS(inter1S + 7.8),
        dMin: -54,
        dMax: 93,
        mapX: i1Sample.pos.x,
        mapZ: i1Sample.pos.z,
        shortTag: 'П1',
      },
      {
        id: 'inter_2',
        label: 'Перехрестя 2 (бокові вулиці)',
        kind: 'intersection',
        centerS: inter2S,
        sMin: this.wrapS(inter2S - 7.8),
        sMax: this.wrapS(inter2S + 7.8),
        dMin: -54,
        dMax: 93,
        mapX: i2Sample.pos.x,
        mapZ: i2Sample.pos.z,
        shortTag: 'П2',
      },
      {
        id: 'courtyard',
        label: 'Заїзд у житловий двір',
        kind: 'courtyard',
        centerS: courtyardS,
        sMin: this.wrapS(courtyardS - 13.5),
        sMax: this.wrapS(courtyardS + 13.5),
        dMin: 0,
        dMax: 36.5,
        mapX: courtyardMapPos.x,
        mapZ: courtyardMapPos.z,
        shortTag: 'Двір',
      },
      {
        id: 'deadend',
        label: 'Провулок (Тупик)',
        kind: 'deadend',
        centerS: deadendS,
        sMin: this.wrapS(deadendS - 7.2),
        sMax: this.wrapS(deadendS + 7.2),
        dMin: 0,
        dMax: 47.5,
        mapX: deadendMapPos.x,
        mapZ: deadendMapPos.z,
        shortTag: 'Тупик',
      },
    );

    this.parallelMergeS = this.findNearestS(368, 206);
    this.westBoulevardS = this.findNearestS(-180, 220);
    const mergeSample = this.getSampleAtS(this.parallelMergeS);

    this.roundabout = {
      x: 165,
      z: 120,
      innerRadius: 10.5,
      outerRadius: 22.5,
    };

    const eastMergeCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(186.5, 0, 120),
        new THREE.Vector3(245, 0, 120),
        new THREE.Vector3(296, 0, 122),
        new THREE.Vector3(336, 0, 140),
        new THREE.Vector3(356, 0, 174),
        new THREE.Vector3(mergeSample.pos.x, 0, mergeSample.pos.z),
      ],
      false,
      'centripetal',
      0.5,
    );
    const eastMergePts = eastMergeCurve.getPoints(40).map((p) => ({ x: p.x, z: p.z }));

    this.secondaryPolylines.push(
      {
        id: 'west_boulevard',
        label: 'Західний бульвар',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: [
          { x: -180, z: 220 },
          { x: -180, z: 45 },
        ],
      },
      {
        id: 'cross_1_north',
        label: 'Північний проїзд 1',
        halfWidth: 7.6,
        points: [
          { x: -90, z: 220 },
          { x: -90, z: 45 },
        ],
      },
      {
        id: 'cross_2_north',
        label: 'Виїзд на круговий рух',
        halfWidth: 7.6,
        points: [
          { x: 165, z: 220 },
          { x: 165, z: 141.5 },
        ],
      },
      {
        id: 'cross_2_far_north',
        label: 'Північний проїзд 2',
        halfWidth: 7.6,
        points: [
          { x: 165, z: 98.5 },
          { x: 165, z: 45 },
        ],
      },
      {
        id: 'parallel_west',
        label: 'Паралельна вулиця',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: [
          { x: -180, z: 120 },
          { x: 143.5, z: 120 },
        ],
      },
      {
        id: 'northern_avenue',
        label: 'Північний проспект',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: [
          { x: -180, z: 45 },
          { x: 250, z: 45 },
        ],
      },
      {
        id: 'east_connector',
        label: 'Східна поперечна вулиця',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: [
          { x: 250, z: 45 },
          { x: 250, z: 121 },
        ],
      },
      {
        id: 'parallel_east_merge',
        label: 'Паралельна вулиця (виїзд на основну)',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: eastMergePts,
      },
      {
        id: 'southern_avenue',
        label: 'Південна паралельна вулиця',
        halfWidth: SECONDARY_HALF_WIDTH,
        points: [
          { x: -90, z: 305 },
          { x: 230, z: 305 },
        ],
      },
      {
        id: 'ferry_road',
        label: 'Причальна дорога (Паром)',
        halfWidth: 7.4,
        points: [
          { x: -90, z: 45 },
          { x: -90, z: -64 },
        ],
      },
      {
        id: 'airport_road',
        label: 'Шосе до Аеропорту',
        halfWidth: 7.6,
        points: [
          { x: -90, z: 305 },
          { x: -90, z: 368 },
          { x: -168, z: 368 },
        ],
      },
    );

    this.extraDrivableRects.push(
      {
        id: 'airport',
        label: 'Аеропорт · Термінал вильоту',
        xMin: -212,
        xMax: -82,
        zMin: 345,
        zMax: 400,
        y: 0.1,
      },
      {
        id: 'ferry',
        label: 'Паромна переправа · Причал',
        xMin: -116,
        xMax: -64,
        zMin: -90,
        zMax: -48,
        y: 0.1,
      },
      {
        id: 'impound',
        label: 'Штрафмайданчик',
        xMin: 105,
        xMax: 137,
        zMin: 258,
        zMax: 305,
        y: 0.1,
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

    // Train Station corridor right next to the railway tracks (western flat highway y=5.0)
    const railStationS = this.wrapS(railS + 46);
    this.trainStationS = railStationS;
    const railStationSample = this.getSampleAtS(railStationS);
    const railStationMapPos = railStationSample.pos
      .clone()
      .addScaledVector(railStationSample.right, 15.0);
    this.sideCorridors.push({
      id: 'train_station',
      label: 'ЖД Вокзал · Привокзальна площа',
      kind: 'station',
      centerS: railStationS,
      sMin: this.wrapS(railStationS - 20),
      sMax: this.wrapS(railStationS + 20),
      dMin: 0,
      dMax: 24.5,
      mapX: railStationMapPos.x,
      mapZ: railStationMapPos.z,
      shortTag: 'ЖД Вокзал',
    });

    this.taxiLocations.push(
      { id: 'airport', label: 'Аеропорт', shortTag: 'Аеропорт', kind: 'airport', x: -168, z: 368 },
      {
        id: 'station',
        label: 'ЖД Вокзал',
        shortTag: 'ЖД Вокзал',
        kind: 'station',
        x: railStationMapPos.x,
        z: railStationMapPos.z,
      },
      { id: 'ferry', label: 'Паром / Причал', shortTag: 'Паром', kind: 'ferry', x: -90, z: -76 },
      { id: 'mall', label: 'ТРЦ «АВТОМОЛ»', shortTag: 'ТРЦ', kind: 'city', x: 260, z: 244 },
      { id: 'center', label: 'Міський центр', shortTag: 'Центр', kind: 'city', x: 10, z: 120 },
      { id: 'north', label: 'Північний проспект', shortTag: 'Північ', kind: 'city', x: 45, z: 45 },
      {
        id: 'courtyard',
        label: 'Житловий квартал',
        shortTag: 'Двір',
        kind: 'city',
        x: -152,
        z: 244,
      },
    );

    const signDist = ROAD_HALF_WIDTH + 0.95; // 9.35m from road centerline

    this.signPlacements.push(
      // City entry & speed 50
      { s: this.wrapS(this.cityStartS + 8), d: signDist, type: 'cityEnter' },
      { s: this.wrapS(this.cityStartS + 16), d: signDist, type: 'limit50' },
      // City exit & speed 90
      { s: this.wrapS(this.cityEndS - 6), d: signDist, type: 'cityExit' },
      { s: this.wrapS(this.cityEndS + 14), d: signDist, type: 'limit90' },
      // Residential courtyard & dead-end signs
      { s: this.wrapS(courtyardS - 15), d: signDist, type: 'courtyard' },
      { s: this.wrapS(deadendS - 15), d: signDist, type: 'deadend' },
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
    if (!this.hasNarrowingZone) return 0;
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

  public getSideCorridorAtS(s: number): SideCorridorSpec | null {
    for (const sc of this.sideCorridors) {
      if (this.isSWithinSpan(s, sc.sMin, sc.sMax)) {
        return sc;
      }
    }
    return null;
  }

  public getDrivableBoundsAt(
    s: number,
    d: number,
  ): {
    sMin: number;
    sMax: number;
    dMin: number;
    dMax: number;
    label: string;
    isIntersection: boolean;
  } | null {
    for (const sc of this.sideCorridors) {
      if (this.isSWithinSpan(s, sc.sMin, sc.sMax)) {
        // For courtyard entrance (between curb 8.4 and yard interior 13.0), keep gate opening narrower
        if (sc.kind === 'courtyard' && d >= ROAD_HALF_WIDTH && d < 12.8) {
          return {
            sMin: this.wrapS(sc.centerS - 5.4),
            sMax: this.wrapS(sc.centerS + 5.4),
            dMin: sc.dMin,
            dMax: sc.dMax,
            label: sc.label,
            isIntersection: false,
          };
        }
        // For deadend street, narrow stem (8.4..35) vs turnaround loop (35..47.5)
        if (sc.kind === 'deadend' && d >= ROAD_HALF_WIDTH && d < 35.0) {
          return {
            sMin: this.wrapS(sc.centerS - 4.8),
            sMax: this.wrapS(sc.centerS + 4.8),
            dMin: sc.dMin,
            dMax: sc.dMax,
            label: sc.label,
            isIntersection: false,
          };
        }
        return {
          sMin: sc.sMin,
          sMax: sc.sMax,
          dMin: sc.dMin,
          dMax: sc.dMax,
          label: sc.label,
          isIntersection: sc.kind === 'intersection',
        };
      }
    }
    if (this.undergroundParking) {
      const ug = this.undergroundParking;
      if (this.isSWithinSpan(s, ug.sMin, ug.sMax)) {
        if (d >= ROAD_HALF_WIDTH && d < 33.8) {
          return {
            sMin: this.wrapS(ug.centerS - 5.4),
            sMax: this.wrapS(ug.centerS + 5.4),
            dMin: 0,
            dMax: 68.0,
            label: ug.label,
            isIntersection: false,
          };
        }
        return {
          sMin: ug.sMin,
          sMax: ug.sMax,
          dMin: 0,
          dMax: 68.0,
          label: ug.label,
          isIntersection: false,
        };
      }
    }
    for (const pz of this.parkingZones) {
      if (this.isSWithinSpan(s, pz.sMin, pz.sMax)) {
        return {
          sMin: pz.sMin,
          sMax: pz.sMax,
          dMin: 0,
          dMax: pz.dMax,
          label: pz.label,
          isIntersection: false,
        };
      }
    }
    return null;
  }

  public getUndergroundSurfaceAt(x: number, z: number): UndergroundSurfaceInfo {
    const ug = this.undergroundParking;
    if (!ug) {
      return {
        inZone: false,
        inPit: false,
        inThroat: false,
        inRamp: false,
        inBasement: false,
        y: 0,
        slopeZ: 0,
      };
    }

    const inPit = x >= ug.pitXMin && x <= ug.pitXMax && z >= ug.pitZMin && z <= ug.pitZMax;

    if (
      x >= ug.rampXMin - 0.5 &&
      x <= ug.rampXMax + 0.5 &&
      z >= ug.throatZStart &&
      z <= ug.rampZStart
    ) {
      return {
        inZone: true,
        inPit,
        inThroat: true,
        inRamp: false,
        inBasement: false,
        y: ug.surfaceY,
        slopeZ: 0,
      };
    }

    if (
      x >= ug.rampXMin - 0.5 &&
      x <= ug.rampXMax + 0.5 &&
      z > ug.rampZStart &&
      z < ug.rampZEnd
    ) {
      const len = ug.rampZEnd - ug.rampZStart;
      const t = (z - ug.rampZStart) / len;
      const dy = ug.floorY - ug.surfaceY;
      return {
        inZone: true,
        inPit,
        inThroat: false,
        inRamp: true,
        inBasement: false,
        y: ug.surfaceY + t * dy,
        slopeZ: dy / len,
      };
    }

    if (x >= ug.xMin && x <= ug.xMax && z >= ug.rampZEnd && z <= ug.hallZEnd) {
      return {
        inZone: true,
        inPit,
        inThroat: false,
        inRamp: false,
        inBasement: true,
        y: ug.floorY,
        slopeZ: 0,
      };
    }

    return {
      inZone: false,
      inPit,
      inThroat: false,
      inRamp: false,
      inBasement: false,
      y: 0,
      slopeZ: 0,
    };
  }

  public getStartFinishLine(): { x: number; z: number; heading: number } | null {
    if (this.trackId !== 'speed_circuit') return null;
    const smp = this.getSampleAtS(this.wrapS(this.playerStartS + 4.8));
    return {
      x: smp.pos.x,
      z: smp.pos.z,
      heading: Math.atan2(smp.tangent.x, smp.tangent.z),
    };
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

  public isDoubleSolidExemptAtS(s: number): boolean {
    if (this.trackId !== 'city_highway') return false;
    for (const tl of this.trafficLights) {
      if (Math.abs(this.signedDeltaS(s, tl.s)) <= 36) {
        return true;
      }
    }
    if (Math.abs(this.signedDeltaS(s, this.westBoulevardS)) <= 22) {
      return true;
    }
    if (this.trainStationS >= 0 && Math.abs(this.signedDeltaS(s, this.trainStationS)) <= 26) {
      return true;
    }
    return Math.abs(this.signedDeltaS(s, this.parallelMergeS)) <= 18;
  }

  public isIntersectionCoreAtS(s: number): boolean {
    if (this.trackId !== 'city_highway') return false;
    for (const tl of this.trafficLights) {
      if (Math.abs(this.signedDeltaS(s, tl.s)) <= 11.5) {
        return true;
      }
    }
    if (Math.abs(this.signedDeltaS(s, this.westBoulevardS)) <= 10.5) {
      return true;
    }
    return Math.abs(this.signedDeltaS(s, this.parallelMergeS)) <= 11.5;
  }

  public isSecondaryJunctionOnLeftAtS(s: number): boolean {
    if (this.trackId !== 'city_highway') return false;
    for (const tl of this.trafficLights) {
      if (Math.abs(this.signedDeltaS(s, tl.s)) < 12.5) {
        return true;
      }
    }
    if (Math.abs(this.signedDeltaS(s, this.westBoulevardS)) < 11.5) {
      return true;
    }
    return Math.abs(this.signedDeltaS(s, this.parallelMergeS)) < 14.5;
  }

  public getSecondarySurfaceInfo(x: number, z: number): SecondarySurfaceInfo {
    let bestSigned = Infinity;
    let bestCenterX = x;
    let bestCenterZ = z;
    let bestNormX = 0;
    let bestNormZ = -1;
    let bestHalfW = SECONDARY_HALF_WIDTH;
    let bestLabel = 'Паралельна вулиця';
    let bestIsRoundabout = false;

    for (const poly of this.secondaryPolylines) {
      for (let i = 0; i < poly.points.length - 1; i++) {
        const a = poly.points[i];
        const b = poly.points[i + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const lenSq = abx * abx + abz * abz;
        const t =
          lenSq > 0.0001
            ? Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq))
            : 0;
        const cx = a.x + abx * t;
        const cz = a.z + abz * t;
        const dx = x - cx;
        const dz = z - cz;
        const dist = Math.hypot(dx, dz);
        const sd = dist - poly.halfWidth;
        if (sd < bestSigned) {
          bestSigned = sd;
          bestCenterX = cx;
          bestCenterZ = cz;
          bestHalfW = poly.halfWidth;
          bestLabel = poly.label;
          bestIsRoundabout = false;
          if (dist > 0.001) {
            bestNormX = dx / dist;
            bestNormZ = dz / dist;
          } else {
            bestNormX = 0;
            bestNormZ = -1;
          }
        }
      }
    }

    if (this.roundabout) {
      const dx = x - this.roundabout.x;
      const dz = z - this.roundabout.z;
      const r = Math.hypot(dx, dz);
      const sd = r - this.roundabout.outerRadius;
      if (sd < bestSigned) {
        bestSigned = sd;
        bestCenterX = this.roundabout.x;
        bestCenterZ = this.roundabout.z;
        bestHalfW = this.roundabout.outerRadius;
        bestLabel = 'Круговий рух';
        bestIsRoundabout = true;
        if (r > 0.001) {
          bestNormX = dx / r;
          bestNormZ = dz / r;
        } else {
          bestNormX = 1;
          bestNormZ = 0;
        }
      }
    }

    const clampMargin = 2.2;
    const clampR = bestHalfW + clampMargin;
    return {
      signedDist: bestSigned,
      clampX: bestCenterX + bestNormX * clampR,
      clampZ: bestCenterZ + bestNormZ * clampR,
      inRoundabout:
        Boolean(this.roundabout) &&
        Math.hypot(x - this.roundabout!.x, z - this.roundabout!.z) <=
          this.roundabout!.outerRadius + 2.5,
      label: bestIsRoundabout ? 'Круговий рух' : bestLabel,
    };
  }

  public getExtraDrivableRectAt(x: number, z: number): ExtraDrivableRect | null {
    if (this.trackId !== 'city_highway') return null;
    for (const r of this.extraDrivableRects) {
      if (x >= r.xMin && x <= r.xMax && z >= r.zMin && z <= r.zMax) {
        return r;
      }
    }
    return null;
  }

  public isNearSecondaryRoad(x: number, z: number, margin: number): boolean {
    if (this.trackId !== 'city_highway') return false;
    if (this.getExtraDrivableRectAt(x, z)) return true;
    return this.getSecondarySurfaceInfo(x, z).signedDist <= margin;
  }

  public groundHeightAt(x: number, z: number): number {
    if (this.undergroundParking) {
      const ug = this.undergroundParking;
      if (x >= ug.pitXMin && x <= ug.pitXMax && z >= ug.pitZMin && z <= ug.pitZMax) {
        return ug.floorY - 0.55;
      }
    }
    // Ferry harbor water basin north of the pier
    if (this.trackId === 'city_highway' && x >= -220 && x <= 40 && z >= -240 && z <= -93) {
      return -0.55;
    }
    // Keep urban zone, ferry pier, impound lot, and airport terrain flat at y = -0.1
    if (this.trackId === 'city_highway' && z >= -115 && z <= 465 && x > -325 && x < 405) {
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
