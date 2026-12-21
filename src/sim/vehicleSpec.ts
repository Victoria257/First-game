import type { CarModelType } from '../types/sim';

export interface VehicleDataAssetJson {
  asset_id: string;
  display_name: string;
  lod_triangles: {
    lod0_0_to_15m: number;
    lod1_15_to_40m: number;
    lod2_40_to_100m: number;
    lod3_over_100m: number;
  };
  skeleton_bones: string[];
  physics: {
    mass_kg: number;
    center_of_mass: [number, number, number];
    drag_coefficient: number;
    downforce_multiplier: number;
    drivetrain: 'AWD' | 'RWD' | 'FWD';
    torque_split_rear: number;
    suspension_travel_m: number;
    spring_rate_front_nm: number;
    spring_rate_rear_nm: number;
    tire_friction_front: number;
    tire_friction_rear: number;
  };
  engine: {
    max_torque_nm: number;
    peak_torque_rpm_min: number;
    peak_torque_rpm_max: number;
    idle_rpm: number;
    redline_rpm: number;
    shift_time_sec: number;
    gear_ratios: number[];
    reverse_ratio: number;
    final_drive: number;
  };
  brakes: {
    max_torque_nm: number;
    bias_front: number;
    bias_rear: number;
    abs_default: boolean;
    tc_default: boolean;
  };
  active_aero: {
    wing_deploy_speed_kmh: number;
    airbrake_enabled: boolean;
    front_flaps_cooling_rpm: number;
  };
  vfx_sockets: {
    exhaust: string[];
    wheels: string[];
  };
  cameras: string[];
}

export const GTS_911_ASSET_JSON: VehicleDataAssetJson = {
  asset_id: 'VE-911-992.2',
  display_name: 'GTS-911 Coupe',
  lod_triangles: {
    lod0_0_to_15m: 135200,
    lod1_15_to_40m: 64000,
    lod2_40_to_100m: 28000,
    lod3_over_100m: 8500,
  },
  skeleton_bones: [
    'Root',
    'Chassis',
    'Front_Steer_L',
    'Front_Steer_R',
    'Wheel_FL',
    'Wheel_FR',
    'Wheel_RL',
    'Wheel_RR',
    'Caliper_FL',
    'Caliper_FR',
    'Caliper_RL',
    'Caliper_RR',
    'Steering_Wheel',
    'Door_L',
    'Door_R',
    'Active_Wing',
    'Aero_Flaps_L',
    'Aero_Flaps_R',
  ],
  physics: {
    mass_kg: 1620,
    center_of_mass: [0.0, 0.42, -0.35],
    drag_coefficient: 0.3,
    downforce_multiplier: 1.4,
    drivetrain: 'AWD',
    torque_split_rear: 0.7,
    suspension_travel_m: 0.09,
    spring_rate_front_nm: 65000,
    spring_rate_rear_nm: 80000,
    tire_friction_front: 1.35,
    tire_friction_rear: 1.5,
  },
  engine: {
    max_torque_nm: 650,
    peak_torque_rpm_min: 2500,
    peak_torque_rpm_max: 5500,
    idle_rpm: 850,
    redline_rpm: 7500,
    shift_time_sec: 0.05,
    gear_ratios: [4.89, 3.17, 2.15, 1.56, 1.18, 0.94, 0.76, 0.62],
    reverse_ratio: -3.99,
    final_drive: 3.39,
  },
  brakes: {
    max_torque_nm: 4500,
    bias_front: 0.62,
    bias_rear: 0.38,
    abs_default: true,
    tc_default: true,
  },
  active_aero: {
    wing_deploy_speed_kmh: 120,
    airbrake_enabled: true,
    front_flaps_cooling_rpm: 4000,
  },
  vfx_sockets: {
    exhaust: ['Socket_Exhaust_L', 'Socket_Exhaust_R'],
    wheels: ['Socket_Wheel_FL', 'Socket_Wheel_FR', 'Socket_Wheel_RL', 'Socket_Wheel_RR'],
  },
  cameras: ['Cam_Chase', 'Cam_Cockpit', 'Cam_Bumper'],
};

export interface VehiclePhysicsSpec {
  assetId: string;
  displayName: string;
  massKg: number;
  centerOfMass: [number, number, number];
  dragCoefficient: number;
  downforceMaxKgAt250: number;
  drivetrain: 'AWD' | 'RWD' | 'FWD';
  torqueSplitRear: number;
  suspensionTravelM: number;
  springRateFrontNm: number;
  springRateRearNm: number;
  tireFrictionFront: number;
  tireFrictionRear: number;
  maxTorqueNm: number;
  idleRpm: number;
  redlineRpm: number;
  shiftTimeSec: number;
  gearRatios: number[];
  reverseRatio: number;
  finalDrive: number;
  brakeTorqueNm: number;
  brakeBiasFront: number;
  wingDeploySpeedKmh: number;
  airbrakeEnabled: boolean;
  frontFlapsCoolingRpm: number;
  hasActiveAero: boolean;
}

const STANDARD_6_GEARS = [3.6, 2.25, 1.52, 1.12, 0.88, 0.72];

export function getVehiclePhysicsSpec(model: CarModelType): VehiclePhysicsSpec {
  if (model === 'supercar') {
    const p = GTS_911_ASSET_JSON.physics;
    const e = GTS_911_ASSET_JSON.engine;
    const a = GTS_911_ASSET_JSON.active_aero;
    const b = GTS_911_ASSET_JSON.brakes;
    return {
      assetId: GTS_911_ASSET_JSON.asset_id,
      displayName: GTS_911_ASSET_JSON.display_name,
      massKg: p.mass_kg,
      centerOfMass: p.center_of_mass,
      dragCoefficient: p.drag_coefficient,
      downforceMaxKgAt250: 150,
      drivetrain: p.drivetrain,
      torqueSplitRear: p.torque_split_rear,
      suspensionTravelM: p.suspension_travel_m,
      springRateFrontNm: p.spring_rate_front_nm,
      springRateRearNm: p.spring_rate_rear_nm,
      tireFrictionFront: p.tire_friction_front,
      tireFrictionRear: p.tire_friction_rear,
      maxTorqueNm: e.max_torque_nm,
      idleRpm: e.idle_rpm,
      redlineRpm: e.redline_rpm,
      shiftTimeSec: e.shift_time_sec,
      gearRatios: [...e.gear_ratios],
      reverseRatio: e.reverse_ratio,
      finalDrive: e.final_drive,
      brakeTorqueNm: b.max_torque_nm,
      brakeBiasFront: b.bias_front,
      wingDeploySpeedKmh: a.wing_deploy_speed_kmh,
      airbrakeEnabled: a.airbrake_enabled,
      frontFlapsCoolingRpm: a.front_flaps_cooling_rpm,
      hasActiveAero: true,
    };
  }

  if (model === 'sport') {
    return {
      assetId: 'VE-GT-COUPE',
      displayName: 'Спорткупе GT',
      massKg: 1520,
      centerOfMass: [0, 0.45, -0.1],
      dragCoefficient: 0.31,
      downforceMaxKgAt250: 85,
      drivetrain: 'RWD',
      torqueSplitRear: 1.0,
      suspensionTravelM: 0.1,
      springRateFrontNm: 56000,
      springRateRearNm: 62000,
      tireFrictionFront: 1.25,
      tireFrictionRear: 1.35,
      maxTorqueNm: 510,
      idleRpm: 820,
      redlineRpm: 7000,
      shiftTimeSec: 0.1,
      gearRatios: [4.1, 2.65, 1.82, 1.34, 1.02, 0.82],
      reverseRatio: -3.6,
      finalDrive: 3.45,
      brakeTorqueNm: 3800,
      brakeBiasFront: 0.62,
      wingDeploySpeedKmh: 130,
      airbrakeEnabled: false,
      frontFlapsCoolingRpm: 4500,
      hasActiveAero: false,
    };
  }

  if (model === 'bus') {
    return {
      assetId: 'VE-CITY-BUS',
      displayName: 'Автобус',
      massKg: 11800,
      centerOfMass: [0, 1.05, 0.1],
      dragCoefficient: 0.62,
      downforceMaxKgAt250: 0,
      drivetrain: 'RWD',
      torqueSplitRear: 1.0,
      suspensionTravelM: 0.16,
      springRateFrontNm: 95000,
      springRateRearNm: 120000,
      tireFrictionFront: 0.95,
      tireFrictionRear: 1.0,
      maxTorqueNm: 1100,
      idleRpm: 650,
      redlineRpm: 3200,
      shiftTimeSec: 0.35,
      gearRatios: [5.2, 3.3, 2.1, 1.4, 1.0, 0.78],
      reverseRatio: -4.6,
      finalDrive: 4.1,
      brakeTorqueNm: 8500,
      brakeBiasFront: 0.52,
      wingDeploySpeedKmh: 999,
      airbrakeEnabled: false,
      frontFlapsCoolingRpm: 9999,
      hasActiveAero: false,
    };
  }

  if (model === 'suv' || model === 'pickup') {
    return {
      assetId: model === 'pickup' ? 'VE-PICKUP-4X4' : 'VE-SUV-AWD',
      displayName: model === 'pickup' ? 'Пікап 4x4' : 'Кросовер SUV',
      massKg: model === 'pickup' ? 2250 : 1980,
      centerOfMass: [0, 0.66, 0.08],
      dragCoefficient: 0.39,
      downforceMaxKgAt250: 15,
      drivetrain: 'AWD',
      torqueSplitRear: 0.55,
      suspensionTravelM: 0.15,
      springRateFrontNm: 48000,
      springRateRearNm: 54000,
      tireFrictionFront: 1.1,
      tireFrictionRear: 1.15,
      maxTorqueNm: 440,
      idleRpm: 780,
      redlineRpm: 6200,
      shiftTimeSec: 0.18,
      gearRatios: STANDARD_6_GEARS,
      reverseRatio: -3.5,
      finalDrive: 3.7,
      brakeTorqueNm: 3600,
      brakeBiasFront: 0.6,
      wingDeploySpeedKmh: 999,
      airbrakeEnabled: false,
      frontFlapsCoolingRpm: 9999,
      hasActiveAero: false,
    };
  }

  return {
    assetId: `VE-${model.toUpperCase()}`,
    displayName: model,
    massKg: model === 'hatchback' ? 1340 : 1540,
    centerOfMass: [0, 0.5, 0.12],
    dragCoefficient: 0.32,
    downforceMaxKgAt250: 25,
    drivetrain: model === 'police' ? 'AWD' : 'FWD',
    torqueSplitRear: model === 'police' ? 0.6 : 0.25,
    suspensionTravelM: 0.12,
    springRateFrontNm: 38000,
    springRateRearNm: 36000,
    tireFrictionFront: 1.15,
    tireFrictionRear: 1.15,
    maxTorqueNm: model === 'police' ? 390 : 320,
    idleRpm: 800,
    redlineRpm: 6400,
    shiftTimeSec: 0.16,
    gearRatios: STANDARD_6_GEARS,
    reverseRatio: -3.5,
    finalDrive: 3.55,
    brakeTorqueNm: 3200,
    brakeBiasFront: 0.65,
    wingDeploySpeedKmh: 999,
    airbrakeEnabled: false,
    frontFlapsCoolingRpm: 9999,
    hasActiveAero: false,
  };
}
