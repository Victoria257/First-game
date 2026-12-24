export type CameraMode = 'cockpit' | 'bumper' | 'hood' | 'chase' | 'orbit' | 'topdown';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type TransmissionMode = 'auto' | 'manual';
export type ZoneType = 'city' | 'countryside';
export type TrackId = 'city_highway' | 'speed_circuit';
export type TrackRaceMode = 'solo_time' | 'race_3';
export type RacePhase = 'idle' | 'countdown' | 'racing' | 'finished';
export type TaxiOrderPhase = 'idle' | 'offered' | 'to_pickup' | 'to_dropoff';
export type JailPose = 'standing' | 'sitting' | 'lying';

export interface TaxiLocationMarker {
  id: string;
  label: string;
  shortTag: string;
  kind: 'airport' | 'station' | 'ferry' | 'city' | 'park' | 'impound';
  x: number;
  z: number;
}

export interface TaxiOrderSnapshot {
  id: number;
  pickupId: string;
  pickupLabel: string;
  dropoffId: string;
  dropoffLabel: string;
  pickupX: number;
  pickupZ: number;
  dropoffX: number;
  dropoffZ: number;
  fareUah: number;
  distanceKm: number;
}

export interface RacerStanding {
  id: 'player' | 'rival_1' | 'rival_2';
  name: string;
  carLabel: string;
  color: string;
  place: 1 | 2 | 3;
  progressRatio: number;
  distanceMeters: number;
  speedKmh: number;
  finished: boolean;
  finishTimeSec: number | null;
  isPlayer: boolean;
}

export type CarModelType =
  | 'supercar'
  | 'sedan'
  | 'sport'
  | 'suv'
  | 'hatchback'
  | 'pickup'
  | 'police'
  | 'taxi'
  | 'bus';
export type WheelStyleType = 'classic' | 'sport' | 'chrome' | 'offroad';

export const MAX_GARAGE_CARS = 20;

export interface GarageCarSlot {
  id: string;
  name: string;
  rotateY: number;
  offsetY: number;
  scale: number;
  addedAt: number;
  customColor?: string;
  useOriginalColor?: boolean;
  cockpitFwdOffset?: number;
  cockpitYOffset?: number;
}

export interface CarCustomization {
  model: CarModelType;
  color: string; // Hex color string, e.g. '#254b7c'
  wheelStyle: WheelStyleType;
  customModelId?: string;
  customModelUrl?: string;
  customModelName?: string;
  customModelRotateY?: number;
  customModelOffsetY?: number;
  customModelScale?: number;
  customUseOriginalColor?: boolean;
  customCockpitFwdOffset?: number;
  customCockpitYOffset?: number;
}

export type PedalMappingMode =
  | 'rest_positive' // DirectInput wheels: +1 released -> -1 pressed
  | 'rest_negative' // XInput triggers/wheels: -1 released -> +1 pressed
  | 'zero_to_one' // 0 released -> +1 pressed
  | 'zero_to_minus_one' // 0 released -> -1 pressed
  | 'combined_split'; // One axis: negative = throttle, positive = brake

export type WheelCommand =
  | 'none'
  | 'leftBlinker'
  | 'rightBlinker'
  | 'headlights'
  | 'toggleMirrors'
  | 'toggleFullscreen'
  | 'camera'
  | 'cameraCockpit'
  | 'cameraBumper'
  | 'cameraHood'
  | 'cameraChase'
  | 'cameraOrbit'
  | 'cameraTopDown'
  | 'cycleTimeOfDay'
  | 'toggleTransmission'
  | 'toggleTractionControl'
  | 'toggleDoors'
  | 'toggleMute'
  | 'horn'
  | 'handbrake'
  | 'gearUp'
  | 'gearDown'
  | 'resetCar'
  | 'toggleExitCar'
  | 'cycleJailPose'
  | 'acceptTaxiOrder'
  | 'toggleTaxiAction';

export interface WheelCalibrationConfig {
  enabled: boolean;
  preferredGamepadIndex: number | null;
  steerAxis: number;
  steerInvert: boolean;
  steerDeadzone: number; // 0 .. 0.2
  steerLinearity: number; // 1.0 (linear) .. 2.2 (smooth center for 900deg)
  steerStiffness: number; // 0.6 .. 2.4 (steering weight & progressive center firmness)
  steerDamper: number; // 0 .. 1.0 (anti-wobble damping at speed & center)
  steerMaxAngleDeg: number; // Wheel rotation: 270 .. 900
  maxSpeedKmh: number; // 40 .. 310 km/h configurable top speed
  throttleAxis: number;
  throttleInvert: boolean;
  throttleMode: PedalMappingMode;
  throttleCalibrated: boolean;
  throttleRestValue: number;
  throttleDeadzone: number; // 0 .. 0.15
  throttleMaxPress: number; // 0.35 .. 1.0 (travel needed for 100%)
  throttleStiffness: number; // 0.45 .. 2.4 (response curve exponent)
  brakeAxis: number;
  brakeInvert: boolean;
  brakeMode: PedalMappingMode;
  brakeCalibrated: boolean;
  brakeRestValue: number;
  brakeDeadzone: number; // 0 .. 0.15
  brakeMaxPress: number; // 0.35 .. 1.0 (travel needed for 100%)
  brakeStiffness: number; // 0.45 .. 2.4 (response curve exponent)
  ffbEnabled: boolean;
  ffbGain: number; // 0.1 .. 1.0 overall FFB strength
  ffbSpring: number; // 0 .. 1.0 speed-based centering spring
  ffbDamper: number; // 0 .. 1.0 wheel turning resistance / damper
  ffbRoadEffects: number; // 0 .. 1.0 curbs, ABS & collision impulses
  ffbBridgeEnabled: boolean; // optional local DirectInput WebSocket bridge (ws://127.0.0.1:24890)
  mouseSteering: boolean;
  mouseSensitivity: number;
  // Dynamic button index -> command mapping
  buttonBindings: Record<number, WheelCommand>;
}

export interface RawGamepadSnapshot {
  index: number;
  id: string;
  axes: number[];
  buttons: boolean[];
}

export interface ControlInputState {
  steer: number; // -1 (left) .. +1 (right)
  throttle: number; // 0 .. 1
  brake: number; // 0 .. 1
  handbrake: boolean;
  horn: boolean;
  usingWheel: boolean;
  wheelName: string | null;
}

export interface TrafficDot {
  x: number;
  z: number;
  heading: number;
  isStopped: boolean;
  isRival?: boolean;
  color?: string;
}

export interface TrafficLightSnapshot {
  x: number;
  z: number;
  state: 'green' | 'yellow' | 'red';
}

export interface InstructorNotice {
  id: number;
  message: string;
  severity: 'info' | 'warning' | 'violation' | 'good';
  timestamp: number;
}

export interface TrafficFineRecord {
  id: number;
  code: string;
  title: string;
  amountUah: number;
  zone: ZoneType;
  speedKmh: number;
  timeLabel: string;
}

export interface DriveHistoryEntry {
  id: string;
  startedAt: number;
  endedAt: number;
  trackId: TrackId;
  trackLabel: string;
  durationSec: number;
  distanceKm: number;
  topSpeedKmh: number;
  score: number;
  violationsCount: number;
  totalFinesUah: number;
  fines: TrafficFineRecord[];
}

export interface DrivingTelemetry {
  trackId: TrackId;
  trackLabel: string;
  unlimitedSpeed: boolean;
  trackRaceMode: TrackRaceMode;
  racePhase: RacePhase;
  raceCountdown: number;
  raceElapsedSec: number;
  bestSoloLapSec: number | null;
  playerFinishPlace: 1 | 2 | 3 | null;
  standings: RacerStanding[];
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: string; // 'R', 'N', '1'..'8'
  steerAngle: number; // -1 .. +1
  throttle: number; // 0 .. 1
  brake: number; // 0 .. 1
  zone: ZoneType;
  speedLimitKmh: number;
  maxSpeedKmh: number;
  leftBlinker: boolean;
  rightBlinker: boolean;
  headlights: boolean;
  mirrorsEnabled: boolean;
  tcEnabled: boolean;
  absEnabled: boolean;
  doorsOpen: boolean;
  activeWingRatio: number;
  airbrakeActive: boolean;
  aeroFlapsRatio: number;
  downforceKg: number;
  isDrifting: boolean;
  assetId: string;
  distanceKm: number;
  trackLengthKm: number;
  lapDrivenKm: number;
  remainingKm: number;
  score: number; // 0 .. 100
  violationsCount: number;
  cleanStreakSec: number;
  totalFinesUah: number;
  fines: TrafficFineRecord[];
  lastImpactAt: number;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  carX: number;
  carZ: number;
  carHeading: number;
  isOnFoot: boolean;
  canEnterCar: boolean;
  isSittingOnBench: boolean;
  nearBenchLabel: string | null;
  inUndergroundParking: boolean;
  isJailed: boolean;
  jailRemainingSec: number;
  jailReason: string | null;
  jailPose: JailPose;
  impoundActive: boolean;
  impoundX: number;
  impoundZ: number;
  impoundDistMeters: number;
  taxiMode: boolean;
  taxiEarningsUah: number;
  taxiTripsCompleted: number;
  taxiOrderPhase: TaxiOrderPhase;
  taxiOrder: TaxiOrderSnapshot | null;
  taxiDistMeters: number;
  taxiActionReady: 'pickup' | 'dropoff' | null;
  taxiRoutePath: Array<{ x: number; z: number }>;
  taxiWaitingSpots: Array<{ id: string; label: string; x: number; z: number }>;
  taxiMapSpots: TaxiLocationMarker[];
  laneOffsetMeters: number; // >0 right lane, <0 oncoming
  laneStatus?: 'ok' | 'oncoming' | 'secondary' | 'roundabout' | 'underground';
  nearestTrafficDist: number;
  wheelConnected: boolean;
  wheelName: string | null;
  trafficDots: TrafficDot[];
  trafficLights: TrafficLightSnapshot[];
}
