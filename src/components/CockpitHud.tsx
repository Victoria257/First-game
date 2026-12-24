import React, { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  BedDouble,
  Camera,
  CarFront,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  Eye,
  EyeOff,
  Flag,
  Footprints,
  History,
  Lightbulb,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  ReceiptText,
  RotateCcw,
  RotateCw,
  Sliders,
  Sun,
  Sunset,
  Timer,
  Trash2,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CameraMode,
  DrivingTelemetry,
  InstructorNotice,
  JailPose,
  TimeOfDay,
  TrackId,
  TrackRaceMode,
  TransmissionMode,
} from '../types/sim';

function formatStopwatch(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function formatJailTimer(sec: number): string {
  const safe = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export interface MapLandmark {
  x: number;
  z: number;
  label: string;
  kind:
    | 'parking'
    | 'mall'
    | 'garage'
    | 'rail'
    | 'courtyard'
    | 'deadend'
    | 'intersection'
    | 'roundabout';
}

interface CockpitHudProps {
  telemetry: DrivingTelemetry;
  notices: InstructorNotice[];
  roadPath: { x: number; z: number; zone: 'city' | 'countryside' }[];
  secondaryPaths?: { x: number; z: number }[][];
  roundaboutMap?: { x: number; z: number; innerRadius: number; outerRadius: number } | null;
  finishLineMap?: { x: number; z: number; heading: number } | null;
  mapLandmarks?: MapLandmark[];
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  transmission: TransmissionMode;
  mirrorsEnabled: boolean;
  isFullscreen: boolean;
  muted: boolean;
  hasCustomModel?: boolean;
  historyCount?: number;
  onCameraChange: (cam: CameraMode) => void;
  onTimeChange: (tod: TimeOfDay) => void;
  onTransmissionChange: (t: TransmissionMode) => void;
  onToggleMirrors: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onToggleHeadlights: () => void;
  onToggleLeftBlinker: () => void;
  onToggleRightBlinker: () => void;
  onToggleTractionControl: () => void;
  onToggleAbs: () => void;
  onOpenWheelSetup: (tab?: 'wheel' | 'buttons' | 'car') => void;
  onOpenHistory?: () => void;
  onSwitchTrack?: (trackId: TrackId) => void;
  onChangeTrackRaceMode?: (mode: TrackRaceMode) => void;
  onFlipCustomModel?: () => void;
  onOrbitPreset?: (preset: 'front34' | 'front' | 'side' | 'rear' | 'top') => void;
  onZoomOrbit?: (delta: number) => void;
  onToggleExitCar?: () => void;
  onToggleSitOnBench?: () => void;
  onToggleDoors?: () => void;
  onToggleTaxiMode?: () => void;
  onAcceptTaxiOrder?: () => void;
  onDeclineTaxiOrder?: () => void;
  onTriggerTaxiAction?: () => void;
  onSetJailPose?: (pose: JailPose) => void;
  onResetCar: () => void;
  onClearFines: () => void;
}

export const CockpitHud: React.FC<CockpitHudProps> = ({
  telemetry,
  notices,
  roadPath,
  secondaryPaths = [],
  roundaboutMap = null,
  finishLineMap = null,
  mapLandmarks: _mapLandmarks = [],
  cameraMode,
  timeOfDay,
  transmission: _transmission,
  mirrorsEnabled,
  isFullscreen,
  muted,
  hasCustomModel = false,
  historyCount = 0,
  onCameraChange,
  onTimeChange,
  onTransmissionChange: _onTransmissionChange,
  onToggleMirrors,
  onToggleFullscreen,
  onToggleMute,
  onToggleHeadlights,
  onToggleLeftBlinker,
  onToggleRightBlinker,
  onToggleTractionControl,
  onToggleAbs,
  onOpenWheelSetup,
  onOpenHistory,
  onSwitchTrack,
  onChangeTrackRaceMode,
  onFlipCustomModel,
  onOrbitPreset,
  onZoomOrbit,
  onToggleExitCar,
  onToggleSitOnBench,
  onToggleDoors,
  onToggleTaxiMode,
  onAcceptTaxiOrder,
  onDeclineTaxiOrder,
  onTriggerTaxiAction,
  onSetJailPose,
  onResetCar,
  onClearFines,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [finesExpanded, setFinesExpanded] = useState(true);
  const [taxiMenuCollapsed, setTaxiMenuCollapsed] = useState(false);
  const [impactFlash, setImpactFlash] = useState(false);
  const [finishCardDismissed, setFinishCardDismissed] = useState(false);
  const [mapRotateWithHeading, setMapRotateWithHeading] = useState(true);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (telemetry.racePhase !== 'finished') {
      setFinishCardDismissed(false);
    }
  }, [telemetry.racePhase]);

  useEffect(() => {
    if (!telemetry.lastImpactAt) return;
    setImpactFlash(true);
    const t = window.setTimeout(() => setImpactFlash(false), 320);
    return () => window.clearTimeout(t);
  }, [telemetry.lastImpactAt]);

  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || roadPath.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of roadPath) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    for (const poly of secondaryPaths) {
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
    }
    if (roundaboutMap) {
      minX = Math.min(minX, roundaboutMap.x - roundaboutMap.outerRadius);
      maxX = Math.max(maxX, roundaboutMap.x + roundaboutMap.outerRadius);
      minZ = Math.min(minZ, roundaboutMap.z - roundaboutMap.outerRadius);
      maxZ = Math.max(maxZ, roundaboutMap.z + roundaboutMap.outerRadius);
    }
    if (telemetry.trackId === 'city_highway') {
      for (const spot of telemetry.taxiMapSpots) {
        if (spot.x < minX) minX = spot.x;
        if (spot.x > maxX) maxX = spot.x;
        if (spot.z < minZ) minZ = spot.z;
        if (spot.z > maxZ) maxZ = spot.z;
      }
      // Include Airport terminal/runway, Ferry pier, and Impound footprints so nothing clips
      minX = Math.min(minX, telemetry.impoundX, -230);
      maxX = Math.max(maxX, telemetry.impoundX);
      minZ = Math.min(minZ, telemetry.impoundZ, -108);
      maxZ = Math.max(maxZ, telemetry.impoundZ, 456);
    }

    const pad = 26;
    const spanX = Math.max(100, maxX - minX);
    const spanZ = Math.max(100, maxZ - minZ);
    const baseScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const rotateHeading = mapRotateWithHeading;
    const scale = rotateHeading ? baseScale * 1.48 : baseScale;
    const midX = rotateHeading ? telemetry.playerX : (minX + maxX) * 0.5;
    const midZ = rotateHeading ? telemetry.playerZ : (minZ + maxZ) * 0.5;
    const anchorScreenX = w * 0.5;
    const anchorScreenY = rotateHeading ? h * 0.62 : h * 0.5;

    const toMap = (wx: number, wz: number): [number, number] => [
      anchorScreenX + (wx - midX) * scale,
      anchorScreenY + (wz - midZ) * scale,
    ];

    const drawUprightLabel = (
      text: string,
      wx: number,
      wz: number,
      offsetY: number,
      textColor: string,
      fontSpec = 'bold 9.5px sans-serif',
    ) => {
      const [lx, ly] = toMap(wx, wz);
      ctx.save();
      ctx.translate(lx, ly);
      if (rotateHeading) {
        ctx.rotate(-telemetry.playerHeading);
      }
      ctx.font = fontSpec;
      ctx.textAlign = 'center';
      const tw = ctx.measureText(text).width + 8;
      ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
      ctx.fillRect(-tw * 0.5, offsetY - 9.5, tw, 12);
      ctx.fillStyle = textColor;
      ctx.fillText(text, 0, offsetY);
      ctx.restore();
    };

    const drawUprightCircleBadge = (
      letter: string,
      x: number,
      y: number,
      textColor: string,
      fontSpec = 'bold 9px sans-serif',
    ) => {
      ctx.save();
      ctx.translate(x, y);
      if (rotateHeading) {
        ctx.rotate(-telemetry.playerHeading);
      }
      ctx.font = fontSpec;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      ctx.fillText(letter, 0, 0.5);
      ctx.restore();
    };

    ctx.save();
    if (rotateHeading) {
      ctx.translate(anchorScreenX, anchorScreenY);
      ctx.rotate(telemetry.playerHeading);
      ctx.translate(-anchorScreenX, -anchorScreenY);
    }

    const fillWorldRect = (xMin: number, xMax: number, zMin: number, zMax: number, fill: string, stroke?: string) => {
      const [x1, y1] = toMap(xMin, zMin);
      const [x2, y2] = toMap(xMax, zMax);
      ctx.fillStyle = fill;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      }
    };

    if (telemetry.trackId === 'city_highway') {
      // City Park lawn + Park Parking Lot
      fillWorldRect(6, 72, 55.5, 109.5, 'rgba(34, 197, 94, 0.36)', 'rgba(74, 222, 128, 0.65)');
      fillWorldRect(73, 103, 52, 113, 'rgba(51, 65, 85, 0.88)', 'rgba(96, 165, 250, 0.55)');
      // Ferry harbor water basin + pier pad
      fillWorldRect(-155, -25, -138, -91, 'rgba(14, 116, 144, 0.38)', 'rgba(45, 212, 191, 0.32)');
      fillWorldRect(-116, -64, -90, -48, 'rgba(51, 65, 85, 0.85)', 'rgba(45, 212, 191, 0.5)');
      // Impound lot pad
      fillWorldRect(105, 137, 258, 305, 'rgba(51, 65, 85, 0.82)', 'rgba(251, 191, 36, 0.45)');
      // Airport terminal drop-off apron + terminal footprint + runway strip
      fillWorldRect(-212, -82, 345, 400, 'rgba(51, 65, 85, 0.88)', 'rgba(56, 189, 248, 0.55)');
      fillWorldRect(-192, -124, 402, 416, 'rgba(30, 58, 138, 0.72)', 'rgba(125, 211, 252, 0.45)');
      fillWorldRect(-265, -75, 428, 454, 'rgba(24, 24, 27, 0.92)', 'rgba(148, 163, 184, 0.45)');
      const [rw1x, rw1y] = toMap(-255, 441);
      const [rw2x, rw2y] = toMap(-85, 441);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rw1x, rw1y);
      ctx.lineTo(rw2x, rw2y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Secondary streets & roundabout (clean road lines only, 1.5x thicker)
    if (secondaryPaths.length > 0) {
      for (const poly of secondaryPaths) {
        if (poly.length < 2) continue;
        ctx.beginPath();
        const [sx, sy] = toMap(poly[0].x, poly[0].z);
        ctx.moveTo(sx, sy);
        for (let i = 1; i < poly.length; i++) {
          const [px, py] = toMap(poly[i].x, poly[i].z);
          ctx.lineTo(px, py);
        }
        ctx.lineWidth = 9;
        ctx.strokeStyle = '#09090b';
        ctx.stroke();
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
      }
    }

    if (roundaboutMap) {
      const [rx, ry] = toMap(roundaboutMap.x, roundaboutMap.z);
      const rRing = Math.max(
        8,
        ((roundaboutMap.innerRadius + roundaboutMap.outerRadius) * 0.5) * scale,
      );
      ctx.beginPath();
      ctx.arc(rx, ry, rRing, 0, Math.PI * 2);
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#09090b';
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#38bdf8';
      ctx.stroke();
    }

    // Main track loop (1.5x thicker dark casing + clean bright track)
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#09090b';
    ctx.beginPath();
    for (let i = 0; i < roadPath.length; i++) {
      const [ax, ay] = toMap(roadPath[i].x, roadPath[i].z);
      if (i === 0) ctx.moveTo(ax, ay);
      else ctx.lineTo(ax, ay);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 9.5;
    for (let i = 0; i < roadPath.length; i++) {
      const a = roadPath[i];
      const b = roadPath[(i + 1) % roadPath.length];
      const [ax, ay] = toMap(a.x, a.z);
      const [bx, by] = toMap(b.x, b.z);
      ctx.strokeStyle = telemetry.unlimitedSpeed
        ? '#38bdf8'
        : a.zone === 'city'
          ? '#60a5fa'
          : '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Start / Finish checkered line on speed_circuit
    if (telemetry.trackId === 'speed_circuit' && finishLineMap) {
      const [fx, fy] = toMap(finishLineMap.x, finishLineMap.z);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(-finishLineMap.heading);

      // Checkered strip perpendicular to track forward (-Y)
      const cols = 6;
      const cellW = 3.5;
      const cellH = 3.0;
      const totalW = cols * cellW;
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-totalW * 0.5 - 1.5, -cellH - 1.5, totalW + 3, cellH * 2 + 3);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < cols; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#ffffff' : '#18181b';
          ctx.fillRect(
            -totalW * 0.5 + col * cellW,
            -cellH + row * cellH,
            cellW,
            cellH,
          );
        }
      }

      // Crisp ФІНІШ badge beside the finish line (always upright)
      ctx.rotate(finishLineMap.heading);
      if (rotateHeading) ctx.rotate(-telemetry.playerHeading);
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
      ctx.fillRect(-20, -24, 40, 12);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText('ФІНІШ', 0, -15);
      ctx.restore();
    }

    // Key destination hubs on city_highway (Аеропорт, ЖД Вокзал, Паром, Парк) + Штрафмайданчик
    if (telemetry.trackId === 'city_highway') {
      drawUprightLabel('Міський Парк', 39, 82.5, 3, '#4ade80', 'bold 9px sans-serif');

      const hubLabels = new Set(['airport', 'station', 'ferry', 'park']);
      for (const spot of telemetry.taxiMapSpots) {
        if (!hubLabels.has(spot.id) && !telemetry.taxiMode) continue;
        const [sx, sy] = toMap(spot.x, spot.z);
        const dotColor =
          spot.id === 'airport'
            ? '#38bdf8'
            : spot.id === 'station'
              ? '#fb923c'
              : spot.id === 'ferry'
                ? '#2dd4bf'
                : spot.id === 'park'
                  ? '#4ade80'
                  : '#94a3b8';

        ctx.fillStyle = dotColor;
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sx, sy, hubLabels.has(spot.id) ? 5.0 : 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (hubLabels.has(spot.id) && spot.id !== 'park') {
          drawUprightLabel(spot.label, spot.x, spot.z, -9.5, dotColor);
        }
      }

      // Impound lot marker + dashed route when walking from prison
      if (telemetry.impoundActive) {
        const [ix, iy] = toMap(telemetry.impoundX, telemetry.impoundZ);
        const [px, py] = toMap(telemetry.playerX, telemetry.playerZ);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ix, iy);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.beginPath();
        ctx.arc(ix, iy, 16, 0, Math.PI * 2);
        ctx.fill();

        drawUprightLabel('ШТРАФМАЙДАНЧИК', telemetry.impoundX, telemetry.impoundZ, -17, '#fbbf24', 'bold 9px sans-serif');
      }

      // Taxi passenger pins & active road-routed navigation path
      if (telemetry.taxiMode) {
        if (telemetry.taxiOrder && (telemetry.taxiOrderPhase === 'to_pickup' || telemetry.taxiOrderPhase === 'to_dropoff')) {
          const tx =
            telemetry.taxiOrderPhase === 'to_pickup'
              ? telemetry.taxiOrder.pickupX
              : telemetry.taxiOrder.dropoffX;
          const tz =
            telemetry.taxiOrderPhase === 'to_pickup'
              ? telemetry.taxiOrder.pickupZ
              : telemetry.taxiOrder.dropoffZ;
          const [mx, my] = toMap(tx, tz);
          const routePts =
            telemetry.taxiRoutePath.length >= 2
              ? telemetry.taxiRoutePath
              : [
                  { x: telemetry.playerX, z: telemetry.playerZ },
                  { x: tx, z: tz },
                ];

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          for (let i = 0; i < routePts.length; i++) {
            const [rx, ry] = toMap(routePts[i].x, routePts[i].z);
            if (i === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
          }
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 5.4;
          ctx.stroke();

          ctx.setLineDash([7, 4]);
          ctx.strokeStyle = telemetry.taxiOrderPhase === 'to_pickup' ? '#f59e0b' : '#22c55e';
          ctx.lineWidth = 3.0;
          ctx.stroke();
          ctx.restore();

          if (telemetry.taxiOrderPhase === 'to_dropoff') {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.32)';
            ctx.beginPath();
            ctx.arc(mx, my, 16, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#22c55e';
            ctx.strokeStyle = '#09090b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(mx, my, 8.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            drawUprightCircleBadge('Ф', mx, my, '#052e16', 'bold 9.5px sans-serif');
          }
        }

        for (const wSpot of telemetry.taxiWaitingSpots) {
          const isActivePickup =
            (telemetry.taxiOrderPhase === 'to_pickup' || telemetry.taxiOrderPhase === 'offered') &&
            telemetry.taxiOrder?.pickupId === wSpot.id;
          const isPickedHidden =
            telemetry.taxiOrderPhase === 'to_dropoff' &&
            telemetry.taxiOrder?.pickupId === wSpot.id;
          if (isPickedHidden) continue;

          const [wx, wy] = toMap(wSpot.x, wSpot.z);
          if (isActivePickup) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
            ctx.beginPath();
            ctx.arc(wx, wy, 15, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = isActivePickup ? '#f59e0b' : '#facc15';
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(wx, wy, isActivePickup ? 8.2 : 6.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          drawUprightCircleBadge('П', wx, wy, '#09090b', 'bold 9px sans-serif');
        }
      }
    }

    // Other racers on speed_circuit (isRival = true)
    if (telemetry.trackId === 'speed_circuit') {
      const rivals = telemetry.trafficDots.filter((d) => d.isRival);
      for (const rival of rivals) {
        const [rx, ry] = toMap(rival.x, rival.z);
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(-rival.heading);

        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rival.color ?? '#ef4444';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -17.5);
        ctx.lineTo(8.5, -7);
        ctx.lineTo(8.5, 13.5);
        ctx.lineTo(-8.5, 13.5);
        ctx.lineTo(-8.5, -7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#09090b';
        ctx.fillRect(-4.8, -5.8, 9.6, 4.4);
        ctx.restore();
      }
    }

    // Draw parked car + character when on foot (not jailed), or 1.5x player car when driving
    if (telemetry.isOnFoot && !telemetry.isJailed) {
      const [cx, cy] = toMap(telemetry.carX, telemetry.carZ);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-telemetry.carHeading);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -20.25);
      ctx.lineTo(9.75, -8.25);
      ctx.lineTo(9.75, 15.75);
      ctx.lineTo(-9.75, 15.75);
      ctx.lineTo(-9.75, -8.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const [px, py] = toMap(telemetry.playerX, telemetry.playerZ);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-telemetry.playerHeading);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Heading pointer
      ctx.fillStyle = '#ecfdf5';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(4, -4);
      ctx.lineTo(-4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (!telemetry.isJailed) {
      // Player car marker — 1.5x larger & unmistakable
      const [px, py] = toMap(telemetry.playerX, telemetry.playerZ);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-telemetry.playerHeading);

      // Subtle visibility halo (1.5x)
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 22.5, 0, Math.PI * 2);
      ctx.fill();

      // Car body + directional front nose (1.5x)
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(0, -20.25);
      ctx.lineTo(9.75, -8.25);
      ctx.lineTo(9.75, 15.75);
      ctx.lineTo(-9.75, 15.75);
      ctx.lineTo(-9.75, -8.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Windshield bar to make orientation crystal-clear (1.5x)
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-5.7, -6.75, 11.4, 5.4);
      ctx.restore();
    }

    // Close rotated world canvas transform
    ctx.restore();
  }, [
    telemetry.playerX,
    telemetry.playerZ,
    telemetry.playerHeading,
    telemetry.carX,
    telemetry.carZ,
    telemetry.carHeading,
    telemetry.isOnFoot,
    telemetry.isJailed,
    telemetry.trackId,
    telemetry.trafficDots,
    telemetry.unlimitedSpeed,
    telemetry.taxiMode,
    telemetry.taxiOrderPhase,
    telemetry.taxiOrder,
    telemetry.taxiRoutePath,
    telemetry.taxiWaitingSpots,
    telemetry.taxiMapSpots,
    telemetry.impoundActive,
    telemetry.impoundX,
    telemetry.impoundZ,
    mapRotateWithHeading,
    roadPath,
    secondaryPaths,
    roundaboutMap,
    finishLineMap,
  ]);

  const latestNotice = notices[notices.length - 1];
  // Ukrainian legal threshold: +20 km/h tolerance (city 50 -> >70 km/h triggers fine); disabled on speed_circuit
  const isSpeeding =
    !telemetry.unlimitedSpeed && telemetry.speedKmh > telemetry.speedLimitKmh + 20;
  const maxRpm = Math.max(3000, telemetry.maxRpm || 6500);
  const rpmRatio = Math.min(1, telemetry.rpm / maxRpm);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
      {/* Impact Flash Border */}
      {impactFlash && (
        <div className="pointer-events-none fixed inset-0 z-40 border-4 border-rose-500/85 bg-rose-600/20 transition-opacity duration-150" />
      )}

      {/* Enlarged Rearview Mirrors Overlay Bezels */}
      {mirrorsEnabled && !telemetry.isOnFoot && !telemetry.isJailed && (
        <div className="pointer-events-none fixed top-[14px] left-1/2 z-10 -translate-x-1/2 flex items-start gap-[10px]">
          {/* Left Side Mirror (wide screens >= 1200px) */}
          <div className="hidden min-[1200px]:flex relative mt-[7px] h-[84px] w-[156px] items-end justify-center rounded-xl border-2 border-zinc-700/90 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-1.5 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ЛІВЕ
            </span>
          </div>

          {/* Center Interior Rearview Mirror */}
          <div className="relative flex h-[86px] w-[272px] min-[1200px]:h-[98px] min-[1200px]:w-[312px] items-end justify-center rounded-xl border-2 border-zinc-700/95 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-2 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ДЗЕРКАЛО ЗАДНЬОГО ВИДУ
            </span>
          </div>

          {/* Right Side Mirror (wide screens >= 1200px) */}
          <div className="hidden min-[1200px]:flex relative mt-[7px] h-[84px] w-[156px] items-end justify-center rounded-xl border-2 border-zinc-700/90 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-1.5 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ПРАВЕ
            </span>
          </div>
        </div>
      )}

      {/* Top Row: Left Cluster + Center Notice + Right GPS Map & Fines */}
      <div className="flex items-start justify-between gap-4">
        {/* Left Column: Speed/Distance Cluster + Collapsible Taxi Dispatch Panel */}
        <div className="flex flex-col items-start gap-2.5 max-w-[336px]">
          <div className="pointer-events-auto w-full rounded-2xl border border-white/10 bg-zinc-950/90 px-4 py-3 shadow-xl">
          <div className="flex items-center gap-4">
            {telemetry.unlimitedSpeed ? (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-zinc-500 bg-white font-display text-xl font-bold text-zinc-950"
                title="Швидкісний трек — без обмежень швидкості"
              >
                ∞
              </div>
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-red-600 bg-white font-display text-lg font-bold text-zinc-950"
                title={`Знак ${telemetry.speedLimitKmh} (штраф понад ${telemetry.speedLimitKmh + 20} км/год)`}
              >
                {telemetry.speedLimitKmh}
              </div>
            )}

            <div className="flex items-baseline gap-2.5">
              <span
                className={`font-display text-4xl font-bold leading-none tabular-nums ${
                  isSpeeding ? 'text-rose-400' : 'text-white'
                }`}
              >
                {telemetry.speedKmh}
              </span>
              <span className="text-xs font-medium text-zinc-400">
                км/год
                <span className="block font-mono-num text-[10px] text-zinc-500">
                  {telemetry.unlimitedSpeed ? '∞ безліміт' : `макс ${telemetry.maxSpeedKmh}`}
                </span>
              </span>
            </div>

            <div className="h-9 w-px bg-white/10" />

            <div className="flex flex-col items-center">
              <span className="text-[11px] text-zinc-400">Пер.</span>
              <span className="font-display text-xl font-bold leading-tight text-amber-400">
                {telemetry.gear}
              </span>
            </div>
          </div>

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-75 ${
                rpmRatio > 0.85 ? 'bg-rose-500' : 'bg-amber-400'
              }`}
              style={{ width: `${rpmRatio * 100}%` }}
            />
          </div>

          {/* Track Distance Telemetry: Total / Driven / Remaining */}
          <div className="mt-2 flex items-center justify-between gap-3 border-b border-white/10 pb-1.5 text-[11px] text-zinc-300 font-mono-num">
            <span>
              Траса <strong className="text-white">{telemetry.trackLengthKm.toFixed(2)} км</strong>
            </span>
            <span>
              Проїхав <strong className="text-emerald-400">{telemetry.distanceKm.toFixed(2)} км</strong>
            </span>
            <span>
              Залиш. <strong className="text-amber-300">{telemetry.remainingKm.toFixed(2)} км</strong>
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-400">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-medium text-zinc-200">
                {telemetry.isJailed
                  ? 'Тюрма · Камера №1'
                  : telemetry.isOnFoot
                    ? 'Пішохід'
                    : telemetry.inUndergroundParking
                      ? 'Підземний паркінг'
                      : telemetry.unlimitedSpeed
                        ? 'Трек · Безліміт'
                        : telemetry.zone === 'city'
                          ? 'Місто'
                          : 'За містом'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Оцінка{' '}
                <strong
                  className={`font-mono-num ${
                    telemetry.score >= 85
                      ? 'text-emerald-400'
                      : telemetry.score >= 60
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {telemetry.score}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleTractionControl}
                title="Трекшн-контроль TC / Дрифт (T)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold transition-colors ${
                  telemetry.tcEnabled
                    ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-amber-400 text-zinc-950'
                }`}
              >
                {telemetry.tcEnabled ? 'TC' : 'DRIFT'}
              </button>
              <button
                type="button"
                onClick={onToggleAbs}
                title="Антиблокувальна система (ABS)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold transition-colors ${
                  telemetry.absEnabled
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-zinc-800 text-zinc-500'
                }`}
              >
                ABS
              </button>
              <button
                type="button"
                onClick={onToggleLeftBlinker}
                title="Лівий поворот (Q)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-xs transition-colors ${
                  telemetry.leftBlinker
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                ◀
              </button>
              <button
                type="button"
                onClick={onToggleHeadlights}
                title="Фари (L)"
                className={`rounded p-1 transition-colors ${
                  telemetry.headlights
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleRightBlinker}
                title="Правий поворот (E)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-xs transition-colors ${
                  telemetry.rightBlinker
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                ▶
              </button>
            </div>
          </div>

          {(telemetry.downforceKg >= 8 ||
            telemetry.activeWingRatio > 0.08 ||
            telemetry.airbrakeActive ||
            telemetry.isDrifting) && (
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[10px] font-mono-num">
              <span className="text-zinc-400">
                Притиск: <strong className="text-sky-300">{telemetry.downforceKg} кг</strong>
              </span>
              <div className="flex items-center gap-1.5">
                {telemetry.activeWingRatio > 0.1 && (
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.2 text-sky-300">
                    КРИЛО
                  </span>
                )}
                {telemetry.airbrakeActive && (
                  <span className="rounded bg-rose-500/25 px-1.5 py-0.2 text-rose-300">
                    AIRBRAKE
                  </span>
                )}
                {telemetry.isDrifting && (
                  <span className="rounded bg-amber-400/25 px-1.5 py-0.2 text-amber-300">
                    DRIFT
                  </span>
                )}
              </div>
            </div>
          )}
          {telemetry.inUndergroundParking && !telemetry.isJailed && (
            <div className="mt-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200">
              Підземний паркінг · Обережний рух до 20 км/год
            </div>
          )}

          {telemetry.isOnFoot && !telemetry.isJailed && (
            <div className="mt-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
              {telemetry.impoundActive
                ? telemetry.canEnterCar
                  ? 'Штрафмайданчик · Натисніть V, щоб забрати авто'
                  : `Йдіть на Штрафмайданчик за авто (~${telemetry.impoundDistMeters} м)`
                : telemetry.canEnterCar
                  ? 'Поряд з авто — натисніть V, щоб сісти за кермо'
                  : 'Ви пішки — W/A/S/D ходьба, V біля авто — сісти'}
            </div>
          )}

          {telemetry.taxiMode && !telemetry.isJailed && (
            <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-yellow-400/35 bg-yellow-400/12 px-2.5 py-1 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-yellow-300">
                <Wallet className="h-3.5 w-3.5" />
                Таксі · {telemetry.taxiTripsCompleted} поїзд.
              </span>
              <span className="font-mono-num font-bold text-emerald-300">
                +{telemetry.taxiEarningsUah} ₴
              </span>
            </div>
          )}
        </div>

        {/* Left-Side Collapsible Taxi Dispatch & Active Ride Menu */}
        {telemetry.taxiMode && !telemetry.isJailed && (
          <div className="pointer-events-auto w-full rounded-2xl border border-yellow-400/45 bg-zinc-950/94 p-3 shadow-2xl">
            <div
              className={`flex items-center justify-between gap-2 ${
                taxiMenuCollapsed ? '' : 'border-b border-white/10 pb-2'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded-md bg-yellow-400 px-2 py-0.5 font-display text-[11px] font-black text-zinc-950">
                  ТАКСІ
                </span>
                <span className="truncate text-xs font-semibold text-zinc-100">
                  {taxiMenuCollapsed
                    ? telemetry.taxiOrderPhase === 'offered'
                      ? 'Нове замовлення!'
                      : telemetry.taxiOrderPhase === 'to_pickup' || telemetry.taxiOrderPhase === 'to_dropoff'
                        ? `${telemetry.taxiDistMeters} м`
                        : 'Очікування'
                    : 'Замовлення'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono-num text-xs">
                <span className="font-bold text-emerald-400">{telemetry.taxiEarningsUah} ₴</span>
                <button
                  type="button"
                  onClick={() => setTaxiMenuCollapsed((v) => !v)}
                  title={taxiMenuCollapsed ? 'Розгорнути меню таксі' : 'Згорнути меню таксі'}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                >
                  {taxiMenuCollapsed ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {!taxiMenuCollapsed && (
              <>
                {telemetry.taxiOrderPhase === 'offered' && telemetry.taxiOrder ? (
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-yellow-300">
                        {telemetry.taxiOrder.pickupLabel} → {telemetry.taxiOrder.dropoffLabel}
                      </div>
                      <span className="shrink-0 font-mono-num text-sm font-black text-emerald-400">
                        +{telemetry.taxiOrder.fareUah} ₴
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Дистанція ~{telemetry.taxiOrder.distanceKm.toFixed(2)} км · Y / N
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onAcceptTaxiOrder?.()}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-300 transition-colors cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Прийняти (Y)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeclineTaxiOrder?.()}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Ні (N)</span>
                      </button>
                    </div>
                  </div>
                ) : telemetry.taxiOrderPhase === 'to_pickup' && telemetry.taxiOrder ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Navigation className="h-4 w-4 shrink-0 text-amber-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-amber-300">
                            Забрати: {telemetry.taxiOrder.pickupLabel}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {telemetry.taxiActionReady === 'pickup'
                              ? 'На місці — натисніть посадку!'
                              : `На «П» → ${telemetry.taxiOrder.dropoffLabel}`}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono-num text-sm font-bold text-white">
                        {telemetry.taxiDistMeters} м
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTriggerTaxiAction?.()}
                      disabled={telemetry.taxiActionReady !== 'pickup'}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-colors ${
                        telemetry.taxiActionReady === 'pickup'
                          ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300 cursor-pointer shadow-lg'
                          : 'border border-white/10 bg-zinc-900/70 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>
                        {telemetry.taxiActionReady === 'pickup'
                          ? 'Посадити пасажира (P)'
                          : 'Під’їдьте до «П» та зупиніться'}
                      </span>
                    </button>
                  </div>
                ) : telemetry.taxiOrderPhase === 'to_dropoff' && telemetry.taxiOrder ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Navigation className="h-4 w-4 shrink-0 text-emerald-400" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-emerald-300">
                            Доставити: {telemetry.taxiOrder.dropoffLabel}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {telemetry.taxiActionReady === 'dropoff'
                              ? `На місці — висадіть (+${telemetry.taxiOrder.fareUah} ₴)`
                              : `Парковка «Ф» · +${telemetry.taxiOrder.fareUah} ₴`}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono-num text-sm font-bold text-white">
                        {telemetry.taxiDistMeters} м
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onTriggerTaxiAction?.()}
                      disabled={telemetry.taxiActionReady !== 'dropoff'}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold transition-colors ${
                        telemetry.taxiActionReady === 'dropoff'
                          ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300 cursor-pointer shadow-lg'
                          : 'border border-white/10 bg-zinc-900/70 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>
                        {telemetry.taxiActionReady === 'dropoff'
                          ? `Висадити пасажира (P) · +${telemetry.taxiOrder.fareUah} ₴`
                          : 'Під’їдьте до «Ф» та зупиніться'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 text-[11px] text-zinc-400">
                    Пасажири на мітках «П». Очікування замовлення...
                  </div>
                )}
              </>
            )}
          </div>
        )}
        </div>

        {/* Top-Center Calm Instructor Notification + Prison Countdown + Race Cards */}
        <div
          className={`flex flex-1 flex-col items-center gap-3 ${
            mirrorsEnabled && !telemetry.isOnFoot && !telemetry.isJailed ? 'mt-[114px]' : 'pt-1'
          }`}
        >
          {latestNotice && (
            <div
              className={`rounded-xl border px-4 py-2 text-sm font-medium shadow-lg transition-opacity duration-200 ${
                latestNotice.severity === 'violation'
                  ? 'border-rose-500/40 bg-zinc-950/92 text-rose-300'
                  : latestNotice.severity === 'warning'
                    ? 'border-amber-500/40 bg-zinc-950/92 text-amber-300'
                    : latestNotice.severity === 'good'
                      ? 'border-emerald-500/40 bg-zinc-950/92 text-emerald-300'
                      : 'border-white/15 bg-zinc-950/92 text-zinc-200'
              }`}
            >
              {latestNotice.message}
            </div>
          )}

          {/* 5-Minute Prison Cell Countdown Overlay */}
          {telemetry.isJailed && (
            <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-rose-500/50 bg-zinc-950/95 p-4 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display text-sm font-bold tracking-wide text-rose-300">
                      ТЮРМА · КАМЕРА №1
                    </div>
                    <div className="text-xs text-zinc-300">
                      {telemetry.jailReason || 'Збиття пішохода (ст. 286 ККУ)'}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Залишилось</div>
                  <div className="font-mono-num text-2xl font-black text-rose-400 tabular-nums">
                    {formatJailTimer(telemetry.jailRemainingSec)}
                  </div>
                </div>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-rose-500 transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(0, ((300 - telemetry.jailRemainingSec) / 300) * 100),
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onSetJailPose?.('sitting')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    telemetry.jailPose === 'sitting'
                      ? 'border-amber-400 bg-amber-400 text-zinc-950'
                      : 'border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <BedDouble className="h-3.5 w-3.5" />
                  <span>Сісти на ліжко</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetJailPose?.('lying')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    telemetry.jailPose === 'lying'
                      ? 'border-sky-400 bg-sky-400 text-zinc-950'
                      : 'border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <BedDouble className="h-3.5 w-3.5" />
                  <span>Лягти на ліжко</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetJailPose?.('standing')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    telemetry.jailPose === 'standing'
                      ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300'
                      : 'border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>Встати</span>
                </button>
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                <span>W/A/S/D — ходити / встати · B — ліжко</span>
                <span>Далі — пішки на Штрафмайданчик</span>
              </div>
            </div>
          )}

          {/* Outdoor Park / House Bench Sit & Stand Banner */}
          {telemetry.isOnFoot &&
            !telemetry.isJailed &&
            (telemetry.isSittingOnBench || telemetry.nearBenchLabel) && (
              <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-zinc-950/94 px-4 py-2.5 shadow-2xl">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-300">
                    <Armchair className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-emerald-300">
                      {telemetry.isSittingOnBench
                        ? 'Ви сидите на лавці'
                        : telemetry.nearBenchLabel}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {telemetry.isSittingOnBench
                        ? 'Натисніть W або B, щоб встати'
                        : 'Натисніть B або кнопку, щоб присісти'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleSitOnBench?.()}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    telemetry.isSittingOnBench
                      ? 'border border-white/15 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                      : 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300'
                  }`}
                >
                  {telemetry.isSittingOnBench ? (
                    <>
                      <Footprints className="h-3.5 w-3.5" />
                      <span>Встати (B)</span>
                    </>
                  ) : (
                    <>
                      <Armchair className="h-3.5 w-3.5" />
                      <span>Сісти (B)</span>
                    </>
                  )}
                </button>
              </div>
            )}

          {/* Post-Prison Impound Lot Walk Banner */}
          {telemetry.impoundActive && telemetry.isOnFoot && !telemetry.isJailed && (
            <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-400/45 bg-zinc-950/94 px-4 py-3 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-300">
                      ШЛЯХ НА ШТРАФМАЙДАНЧИК ЗА АВТО
                    </div>
                    <div className="text-[11px] text-zinc-300">
                      {telemetry.canEnterCar
                        ? 'Ви біля свого авто! Натисніть V, щоб сісти за кермо.'
                        : 'Йдіть тротуаром ліворуч уздовж дороги до жовтої мітки на карті.'}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono-num">
                  <div className="text-base font-bold text-white">{telemetry.impoundDistMeters} м</div>
                  <div className="text-[10px] text-zinc-400">до авто</div>
                </div>
              </div>
            </div>
          )}

          {/* Starting Signal Lights (3 - 2 - 1 - СТАРТ!) on Speed Circuit */}
          {telemetry.trackId === 'speed_circuit' &&
            (telemetry.racePhase === 'countdown' || telemetry.raceCountdown === 0) && (
              <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-zinc-950/92 px-6 py-3.5 shadow-2xl">
                <div className="flex items-center gap-3">
                  {[3, 2, 1].map((lightStep) => {
                    const isGo = telemetry.raceCountdown === 0;
                    const isLit = !isGo && telemetry.raceCountdown <= lightStep;
                    return (
                      <div
                        key={lightStep}
                        className={`h-5 w-5 rounded-full border-2 transition-colors ${
                          isGo
                            ? 'border-emerald-300 bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.9)]'
                            : isLit
                              ? lightStep === 1
                                ? 'border-amber-300 bg-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.85)]'
                                : 'border-rose-300 bg-rose-500 shadow-[0_0_14px_rgba(244,63,94,0.85)]'
                              : 'border-zinc-700 bg-zinc-800'
                        }`}
                      />
                    );
                  })}
                </div>
                <div
                  className={`mt-2 font-display text-3xl font-black tracking-wide ${
                    telemetry.raceCountdown === 0
                      ? 'text-emerald-400'
                      : telemetry.raceCountdown === 1
                        ? 'text-amber-300'
                        : 'text-rose-400'
                  }`}
                >
                  {telemetry.raceCountdown === 0 ? 'СТАРТ!' : telemetry.raceCountdown}
                </div>
                <div className="text-[11px] font-medium text-zinc-400">
                  {telemetry.raceCountdown === 0
                    ? telemetry.trackRaceMode === 'race_3'
                      ? 'Тисніть газ — гонка 3 спорткарів!'
                      : 'Повний газ — відлік часу пішов!'
                    : 'Приготуйтесь до старту по сигналу'}
                </div>
              </div>
            )}

          {/* Finish Results Card */}
          {telemetry.trackId === 'speed_circuit' &&
            telemetry.racePhase === 'finished' &&
            !finishCardDismissed && (
              <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-400/40 bg-zinc-950/95 p-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-400" />
                    <div>
                      <div className="font-display text-base font-bold text-white">
                        {telemetry.trackRaceMode === 'race_3'
                          ? `Фініш! Ваше місце: ${telemetry.playerFinishPlace ?? 1}-е`
                          : 'Фініш трекового кола!'}
                      </div>
                      <div className="text-xs text-zinc-400">
                        {telemetry.trackRaceMode === 'race_3'
                          ? 'Результати заїзду 3 спорткарів'
                          : 'Результат соло-заїзду на час'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFinishCardDismissed(true)}
                    className="rounded-lg bg-zinc-800 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
                  >
                    Сховати
                  </button>
                </div>

                {telemetry.trackRaceMode === 'solo_time' ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-zinc-900/90 p-3 text-center">
                    <div>
                      <div className="text-[11px] text-zinc-400">Час кола</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-emerald-400">
                        {formatStopwatch(telemetry.raceElapsedSec)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-400">Найкраще коло</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-amber-300">
                        {telemetry.bestSoloLapSec !== null
                          ? formatStopwatch(telemetry.bestSoloLapSec)
                          : '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-1.5">
                    {telemetry.standings.map((r) => (
                      <div
                        key={r.id}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                          r.isPlayer
                            ? 'border-amber-400/50 bg-amber-400/12'
                            : 'border-white/10 bg-zinc-900/80'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`inline-flex h-6 w-8 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold ${
                              r.place === 1
                                ? 'bg-amber-400 text-zinc-950'
                                : r.place === 2
                                  ? 'bg-zinc-300 text-zinc-950'
                                  : 'bg-amber-700 text-white'
                            }`}
                          >
                            {r.place}-й
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: r.color }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white">{r.name}</div>
                            <div className="truncate text-[10px] text-zinc-400">{r.carLabel}</div>
                          </div>
                        </div>
                        <div className="shrink-0 font-mono-num text-xs font-bold text-zinc-100">
                          {r.finished && r.finishTimeSec !== null
                            ? formatStopwatch(r.finishTimeSec)
                            : 'На трасі...'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onResetCar}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Ще заїзд (На старт)</span>
                  </button>
                </div>
              </div>
            )}
        </div>

        {/* Top-Right Column: Enlarged 1.5x Clean Road Map + Track Stopwatch/Standings OR Табло штрафів ПДР */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="hidden sm:flex flex-col items-end rounded-2xl border border-white/10 bg-zinc-950/90 p-3 shadow-xl">
            <canvas
              ref={mapCanvasRef}
              width={384}
              height={276}
              className="w-[300px] lg:w-[348px] xl:w-[384px] h-auto rounded-lg bg-zinc-900/85"
            />
            <div className="mt-1.5 flex w-full items-center justify-between gap-2 px-1 text-[11px] text-zinc-400">
              <span className="truncate max-w-[110px]">
                {telemetry.wheelConnected ? 'Руль активний' : 'Клавіатура'}
              </span>
              <button
                type="button"
                onClick={() => setMapRotateWithHeading((v) => !v)}
                title={
                  mapRotateWithHeading
                    ? 'Карта крутиться за напрямком авто (натисніть для Північ зверху)'
                    : 'Північ зверху (натисніть, щоб карта крутилась за рухом)'
                }
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  mapRotateWithHeading
                    ? 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                <Compass className="h-3 w-3" />
                <span>{mapRotateWithHeading ? 'По курсу' : 'Північ'}</span>
              </button>
              <span className="font-mono-num text-zinc-300">
                {telemetry.isJailed
                  ? 'Тюрма'
                  : telemetry.isOnFoot
                    ? 'Пішки'
                    : telemetry.inUndergroundParking || telemetry.laneStatus === 'underground'
                      ? 'Підземний паркінг'
                      : telemetry.trackId === 'speed_circuit'
                        ? telemetry.trackRaceMode === 'race_3'
                          ? 'Гонка 3 авто'
                          : 'Соло · Час'
                        : telemetry.laneStatus === 'roundabout'
                          ? 'Круговий рух'
                          : telemetry.laneStatus === 'secondary'
                            ? 'Паралельна вул.'
                            : telemetry.laneStatus === 'oncoming'
                              ? 'Зустрічна'
                              : 'Смуга ОК'}
              </span>
            </div>
          </div>

          {telemetry.trackId === 'speed_circuit' ? (
            <div className="w-72 rounded-2xl border border-sky-400/25 bg-zinc-950/92 shadow-xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Timer className="h-4 w-4 text-sky-400" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      {telemetry.trackRaceMode === 'race_3'
                        ? 'Гонка 3 спорткарів'
                        : 'Соло · Відлік часу'}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {telemetry.racePhase === 'countdown'
                        ? 'Очікування сигналу...'
                        : telemetry.racePhase === 'finished'
                          ? 'Фініш зафіксовано'
                          : 'Коло триває'}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-base font-bold text-sky-300 tabular-nums">
                  {formatStopwatch(telemetry.raceElapsedSec)}
                </span>
              </div>

              <div className="px-3 py-2.5">
                {telemetry.trackRaceMode === 'solo_time' ? (
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between text-zinc-300">
                      <span>Пройдено кола</span>
                      <span className="font-mono-num font-semibold text-white">
                        {Math.min(
                          100,
                          Math.round(
                            (telemetry.lapDrivenKm / Math.max(0.1, telemetry.trackLengthKm)) * 100,
                          ),
                        )}
                        %
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-sky-400 transition-all duration-100"
                        style={{
                          width: `${Math.min(
                            100,
                            (telemetry.lapDrivenKm / Math.max(0.1, telemetry.trackLengthKm)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-0.5 text-[11px] text-zinc-400">
                      <span>Найкраще коло:</span>
                      <span className="font-mono-num font-semibold text-amber-300">
                        {telemetry.bestSoloLapSec !== null
                          ? formatStopwatch(telemetry.bestSoloLapSec)
                          : '—'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {telemetry.standings.map((r) => (
                      <div
                        key={r.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                          r.isPlayer
                            ? 'border-amber-400/45 bg-amber-400/10'
                            : 'border-white/5 bg-zinc-900/75'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex h-5 w-7 shrink-0 items-center justify-center rounded font-display text-[11px] font-bold ${
                              r.place === 1
                                ? 'bg-amber-400 text-zinc-950'
                                : r.place === 2
                                  ? 'bg-zinc-300 text-zinc-950'
                                  : 'bg-amber-700 text-white'
                            }`}
                          >
                            {r.place}-й
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: r.color }}
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-zinc-100">{r.name}</div>
                            <div className="truncate text-[10px] text-zinc-400">{r.carLabel}</div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono-num">
                          {r.finished && r.finishTimeSec !== null ? (
                            <span className="text-[11px] font-bold text-emerald-400">
                              {formatStopwatch(r.finishTimeSec)}
                            </span>
                          ) : (
                            <>
                              <div className="text-[11px] font-semibold text-zinc-200">
                                {r.speedKmh} км/г
                              </div>
                              <div className="text-[10px] text-zinc-500">
                                {Math.round(r.progressRatio * 100)}%
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="w-72 rounded-2xl border border-white/10 bg-zinc-950/92 shadow-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setFinesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <ReceiptText
                      className={`h-4 w-4 ${
                        telemetry.totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Табло штрафів</div>
                      <div className="text-[11px] text-zinc-400">
                        Порушень:{' '}
                        <span className="font-mono-num text-zinc-200">{telemetry.violationsCount}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-display text-base font-bold tabular-nums ${
                        telemetry.totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {telemetry.totalFinesUah} ₴
                    </span>
                    {finesExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                    )}
                  </div>
                </button>

                {finesExpanded && (
                  <div className="border-t border-white/10 px-3 py-2">
                    {telemetry.fines.length === 0 ? (
                      <div className="py-2 text-center text-xs text-zinc-400">
                        Порушень не зафіксовано
                      </div>
                    ) : (
                      <>
                        <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                          {telemetry.fines.map((fine) => (
                            <div
                              key={fine.id}
                              className="flex items-start justify-between gap-2 border-b border-white/5 pb-1.5 last:border-b-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium text-zinc-100">
                                  {fine.title}
                                </div>
                                <div className="text-[10px] text-zinc-400 font-mono-num">
                                  {fine.timeLabel} · {fine.zone === 'city' ? 'Місто' : 'Траса'} ·{' '}
                                  {fine.speedKmh} км/год · {fine.code}
                                </div>
                              </div>
                              <span className="shrink-0 font-mono-num text-xs font-semibold text-rose-400">
                                +{fine.amountUah} ₴
                              </span>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={onClearFines}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Очистити табло</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="w-72 rounded-2xl border border-emerald-400/25 bg-zinc-950/92 px-3.5 py-2.5 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-emerald-400" />
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Гаманець</div>
                      <div className="text-[11px] text-zinc-400">
                        Всього зароблено ·{' '}
                        <span className="font-mono-num text-zinc-200">
                          {telemetry.taxiTripsCompleted}
                        </span>{' '}
                        поїзд.
                      </div>
                    </div>
                  </div>
                  <span className="font-display text-base font-bold tabular-nums text-emerald-400">
                    {telemetry.taxiEarningsUah.toLocaleString('uk-UA')} ₴
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Center Collapsible Control Dock */}
      <div className="flex flex-col items-center">
        {cameraMode === 'orbit' && (
          <div className="pointer-events-auto mb-2 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-zinc-950/92 px-3 py-1.5 text-xs shadow-xl">
            <span className="mr-1 text-[11px] text-zinc-400">
              Тягніть по екрану для обертання 360°:
            </span>
            {(
              [
                ['front34', '3/4'],
                ['front', 'Спереду'],
                ['side', 'Збоку'],
                ['rear', 'Ззаду'],
                ['top', 'Зверху'],
              ] as ['front34' | 'front' | 'side' | 'rear' | 'top', string][]
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onOrbitPreset?.(preset)}
                className="rounded-lg bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-amber-400 hover:text-zinc-950 transition-colors"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onZoomOrbit?.(-0.7)}
              title="Наблизити"
              className="rounded-lg bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onZoomOrbit?.(0.7)}
              title="Віддалити"
              className="rounded-lg bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-zinc-950/90 px-3 py-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Показати панель</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Приховати панель</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto max-w-[96vw] rounded-2xl border border-white/10 bg-zinc-950/92 px-3 py-2.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                <Camera className="ml-1.5 mr-1 h-3.5 w-3.5 text-zinc-400" />
                {(
                  [
                    ['cockpit', 'Кабіна'],
                    ['bumper', 'Бампер'],
                    ['hood', 'Капот'],
                    ['chase', 'Зовні'],
                    ['orbit', 'Огляд 360°'],
                    ['topdown', 'Зверху'],
                  ] as [CameraMode, string][]
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onCameraChange(mode)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraMode === mode
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onToggleMirrors}
                title="Дзеркала заднього виду (M)"
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  mirrorsEnabled
                    ? 'bg-sky-500/20 border border-sky-400/40 text-sky-300'
                    : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                {mirrorsEnabled ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>Дзеркала</span>
              </button>

              <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                {(
                  [
                    ['day', 'День', Sun],
                    ['sunset', 'Вечір', Sunset],
                    ['night', 'Ніч', Moon],
                  ] as [TimeOfDay, string, typeof Sun][]
                ).map(([tod, label, Icon]) => (
                  <button
                    key={tod}
                    type="button"
                    onClick={() => onTimeChange(tod)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      timeOfDay === tod
                        ? 'bg-amber-400 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl bg-zinc-900 p-1">
                <span className="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950 whitespace-nowrap">
                  Автомат (АКП)
                </span>
              </div>

              <button
                type="button"
                onClick={() => onOpenWheelSetup('car')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap transition-colors"
              >
                <CarFront className="h-3.5 w-3.5 text-amber-400" />
                <span>Гараж і авто</span>
              </button>

              {hasCustomModel && onFlipCustomModel && (
                <button
                  type="button"
                  onClick={onFlipCustomModel}
                  title="Розвернути завантажену 3D-модель на 180°"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 whitespace-nowrap transition-colors"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Розвернути 180°</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenWheelSetup('wheel')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/25 whitespace-nowrap transition-colors"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Налаштування руля</span>
              </button>

              {onSwitchTrack && (
                <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                  <Flag className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-amber-400" />
                  <button
                    type="button"
                    onClick={() => onSwitchTrack('city_highway')}
                    className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackId === 'city_highway'
                        ? 'bg-amber-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Місто і Траса
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchTrack('speed_circuit')}
                    className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackId === 'speed_circuit'
                        ? 'bg-sky-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Трек ∞
                  </button>
                </div>
              )}

              {telemetry.trackId === 'speed_circuit' && onChangeTrackRaceMode && (
                <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                  <button
                    type="button"
                    onClick={() => onChangeTrackRaceMode('solo_time')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackRaceMode === 'solo_time'
                        ? 'bg-emerald-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <User className="h-3 w-3" />
                    <span>Без гравців</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTrackRaceMode('race_3')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackRaceMode === 'race_3'
                        ? 'bg-sky-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Users className="h-3 w-3" />
                    <span>Гонка 3 авто</span>
                  </button>
                </div>
              )}

              {onOpenHistory && (
                <button
                  type="button"
                  onClick={onOpenHistory}
                  title="Історія заїздів та штрафів"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap transition-colors"
                >
                  <History className="h-3.5 w-3.5 text-amber-400" />
                  <span>Історія{historyCount > 0 ? ` (${historyCount})` : ''}</span>
                </button>
              )}

              {onToggleTaxiMode && (
                <button
                  type="button"
                  onClick={onToggleTaxiMode}
                  disabled={telemetry.isJailed}
                  title="Увімкнути або вимкнути роботу таксистом (пасажири і заробіток)"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    telemetry.taxiMode
                      ? 'bg-yellow-400 text-zinc-950 hover:bg-yellow-300'
                      : 'bg-zinc-900 border border-white/10 text-yellow-300 hover:bg-zinc-800'
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>{telemetry.taxiMode ? 'Таксі: ВКЛ' : 'Таксі'}</span>
                </button>
              )}

              {onToggleExitCar && (
                <button
                  type="button"
                  onClick={onToggleExitCar}
                  disabled={
                    telemetry.isJailed ||
                    (!telemetry.isOnFoot && telemetry.speedKmh > 6) ||
                    (telemetry.isOnFoot && !telemetry.canEnterCar)
                  }
                  title={
                    telemetry.isJailed
                      ? 'У тюрмі вихід заблоковано до завершення терміну'
                      : telemetry.isOnFoot
                        ? telemetry.canEnterCar
                          ? 'Сісти в авто (V)'
                          : 'Підійдіть ближче до авто, щоб сісти (V)'
                        : 'Вийти з авто (V, на зупинці)'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    telemetry.isOnFoot
                      ? 'bg-emerald-400 text-zinc-950 hover:bg-emerald-300'
                      : 'bg-zinc-900 border border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>{telemetry.isOnFoot ? 'Сісти в авто (V)' : 'Вийти (V)'}</span>
                </button>
              )}

              {onToggleDoors && (
                <button
                  type="button"
                  onClick={onToggleDoors}
                  disabled={telemetry.isOnFoot || telemetry.isJailed}
                  title="Відчинити або зачинити двері авто (G, при зупинці)"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    telemetry.doorsOpen
                      ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                      : 'bg-zinc-900 border border-white/10 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <DoorOpen className="h-3.5 w-3.5" />
                  <span>Двері (G)</span>
                </button>
              )}

              <button
                type="button"
                onClick={onResetCar}
                disabled={telemetry.isJailed}
                title="Повернути авто на старт, стерти поточні штрафи та записати заїзд в історію (R)"
                className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>На старт</span>
              </button>

              <button
                type="button"
                onClick={onToggleFullscreen}
                title="Повний екран (F)"
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  isFullscreen
                    ? 'bg-amber-400/20 border border-amber-400/40 text-amber-300'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">Екран</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
                className="rounded-xl bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 px-1">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Гальма</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${telemetry.brake * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Кермо</span>
                <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-amber-400"
                    style={{ left: `${(telemetry.steerAngle * 0.5 + 0.5) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Газ</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${telemetry.throttle * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
