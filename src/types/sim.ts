export type CameraMode = 'cockpit' | 'hood' | 'chase';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type TransmissionMode = 'auto' | 'manual';
export type ZoneType = 'city' | 'countryside';

export type PedalMappingMode =
  | 'rest_positive' // DirectInput wheels: +1 released -> -1 pressed
  | 'rest_negative' // XInput triggers/wheels: -1 released -> +1 pressed
  | 'zero_to_one' // 0 released -> +1 pressed
  | 'combined_split'; // One axis: negative = throttle, positive = brake

export interface WheelCalibrationConfig {
  enabled: boolean;
  preferredGamepadIndex: number | null;
  steerAxis: number;
  steerInvert: boolean;
  steerDeadzone: number; // 0 .. 0.2
  steerLinearity: number; // 1.0 (linear) .. 2.2 (smooth center for 900deg)
  steerMaxAngleDeg: number; // Visual wheel rotation: 270 .. 900
  throttleAxis: number;
  throttleInvert: boolean;
  throttleMode: PedalMappingMode;
  brakeAxis: number;
  brakeInvert: boolean;
  brakeMode: PedalMappingMode;
  mouseSteering: boolean;
  mouseSensitivity: number;
  // Button indices on wheel/gamepad
  btnLeftBlinker: number;
  btnRightBlinker: number;
  btnHeadlights: number;
  btnCamera: number;
  btnHorn: number;
  btnGearUp: number;
  btnGearDown: number;
  btnHandbrake: number;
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

export interface DrivingTelemetry {
  speedKmh: number;
  rpm: number;
  gear: string; // 'R', 'N', '1'..'6'
  steerAngle: number; // -1 .. +1
  throttle: number; // 0 .. 1
  brake: number; // 0 .. 1
  zone: ZoneType;
  speedLimitKmh: number;
  leftBlinker: boolean;
  rightBlinker: boolean;
  headlights: boolean;
  distanceKm: number;
  score: number; // 0 .. 100
  violationsCount: number;
  cleanStreakSec: number;
  totalFinesUah: number;
  fines: TrafficFineRecord[];
  lastImpactAt: number;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  laneOffsetMeters: number; // >0 right lane, <0 oncoming
  nearestTrafficDist: number;
  wheelConnected: boolean;
  wheelName: string | null;
  trafficDots: TrafficDot[];
  trafficLights: TrafficLightSnapshot[];
}
