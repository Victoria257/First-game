import * as THREE from 'three';

export interface RoadTextures {
  asphaltCity: THREE.CanvasTexture;
  asphaltCityBreak: THREE.CanvasTexture;
  asphaltCityOpen: THREE.CanvasTexture;
  asphaltSecondary: THREE.CanvasTexture;
  asphaltHighway: THREE.CanvasTexture;
  asphaltHighwayBreak: THREE.CanvasTexture;
  asphaltTrack: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  crosswalk: THREE.CanvasTexture;
  mallSign: THREE.CanvasTexture;
  gantrySign: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  signs: {
    limit50: THREE.CanvasTexture;
    limit90: THREE.CanvasTexture;
    limit70: THREE.CanvasTexture;
    unlimited: THREE.CanvasTexture;
    crosswalk: THREE.CanvasTexture;
    trafficLight: THREE.CanvasTexture;
    cityEnter: THREE.CanvasTexture;
    cityExit: THREE.CanvasTexture;
    railway: THREE.CanvasTexture;
    narrowRight: THREE.CanvasTexture;
    roadworks: THREE.CanvasTexture;
    parking: THREE.CanvasTexture;
    deadend: THREE.CanvasTexture;
    courtyard: THREE.CanvasTexture;
    roundabout: THREE.CanvasTexture;
    yield: THREE.CanvasTexture;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(
  isCity: boolean,
  anisotropy: number,
  centerMode: 'double_solid' | 'dashed_break' | 'open_intersection' = 'double_solid',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = isCity ? '#2b2e33' : '#252930';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tire wear across 4 lanes
  const laneCenters = [78, 194, 318, 434];
  for (const lx of laneCenters) {
    const grad = ctx.createLinearGradient(lx - 45, 0, lx + 45, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(12,14,18,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(lx - 45, 0, 90, 512);
  }

  // Fine aggregate grain
  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 34 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  if (centerMode !== 'open_intersection') {
    // Crisp solid white outer edge lines
    ctx.fillStyle = '#f8fafc';
    const edgeW = isCity ? 9 : 11;
    ctx.fillRect(10, 0, edgeW, 512);
    ctx.fillRect(512 - 10 - edgeW, 0, edgeW, 512);

    if (centerMode === 'double_solid') {
      // Double solid center line separating opposing traffic (2 lanes each way)
      ctx.fillStyle = isCity ? '#f4f4f5' : '#fde047';
      ctx.fillRect(247, 0, 6, 512);
      ctx.fillRect(259, 0, 6, 512);
    } else {
      // Broken/dashed center line at U-turn & left-turn break zones near traffic lights
      ctx.fillStyle = '#f4f4f5';
      for (let y = 18; y < 512; y += 128) {
        ctx.fillRect(253, y, 6, 68);
      }
    }

    // Dashed lane dividers between inner & outer lanes (left side ~134, right side ~378)
    ctx.fillStyle = '#f1f5f9';
    for (const divX of [131, 375]) {
      ctx.fillRect(divX, 24, 6, 184);
      ctx.fillRect(divX, 280, 6, 184);
    }
  }

  const tex = finalizeTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSecondaryRoadTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#2b2e33';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle 2-lane tire wear
  for (const lx of [140, 372]) {
    const grad = ctx.createLinearGradient(lx - 55, 0, lx + 55, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(12,14,18,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(lx - 55, 0, 110, 512);
  }

  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 34 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // White edge lines + dashed center divider
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(10, 0, 10, 512);
  ctx.fillRect(492, 0, 10, 512);

  ctx.fillStyle = '#f1f5f9';
  for (let y = 20; y < 512; y += 128) {
    ctx.fillRect(252, y, 8, 72);
  }

  const tex = finalizeTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createTrackAsphaltTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#21252b';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle racing-line rubber wear
  const laneCenters = [78, 194, 318, 434];
  for (const lx of laneCenters) {
    const grad = ctx.createLinearGradient(lx - 52, 0, lx + 52, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(10,12,15,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(lx - 52, 0, 104, 512);
  }

  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 30 + Math.floor(Math.random() * 30);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp racing edge lines + subtle dashed lane guides (all 4 lanes forward!)
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(10, 0, 12, 512);
  ctx.fillRect(490, 0, 12, 512);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (const divX of [131, 253, 375]) {
    ctx.fillRect(divX, 28, 5, 160);
    ctx.fillRect(divX, 284, 5, 160);
  }

  const tex = finalizeTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSidewalkTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b8f94';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#6c7076';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    const shade = 120 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.25)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = finalizeTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#3f5f36';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const g = 75 + Math.floor(Math.random() * 42);
    const r = Math.floor(g * 0.65);
    const b = Math.floor(g * 0.45);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y, 3, 3);
  }
  return finalizeTexture(canvas, anisotropy, 60, 60);
}

function createCrosswalkTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);
  ctx.fillStyle = '#f3f4f6';
  const stripeW = 24;
  const gap = 22;
  for (let x = 20; x < 492; x += stripeW + gap) {
    ctx.fillRect(x, 20, stripeW, 216);
  }
  return finalizeTexture(canvas, anisotropy);
}

function createMallSignTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ТРЦ АВТОМОЛ', 256, 66);
  return finalizeTexture(canvas, anisotropy);
}

function createGantrySignTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 128);
  // Checkered racing trim left/right
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#18181b';
      ctx.fillRect(c * 16, r * 32, 16, 32);
      ctx.fillRect(512 - 48 + c * 16, r * 32, 16, 32);
    }
  }
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;
  ctx.strokeRect(52, 6, 408, 116);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ШВИДКІСНИЙ ТРЕК', 256, 44);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('БЕЗ ОБМЕЖЕНЬ ШВИДКОСТІ · ∞', 256, 88);
  return finalizeTexture(canvas, anisotropy);
}

function createBuildingFacade(
  baseColor: string,
  windowLitColor: string,
  anisotropy: number,
  seed: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(0, y, 256, 6);
  }

  const cols = 4;
  const rows = 7;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = 18 + c * 58;
      const wy = 24 + r * 64;
      const hash = Math.sin((r + 1) * 19.3 + (c + 1) * 7.1 + seed * 13.7);
      const isLit = hash > 0.2;
      ctx.fillStyle = '#181e28';
      ctx.fillRect(wx - 2, wy - 2, 40, 44);
      ctx.fillStyle = isLit ? windowLitColor : '#2c3d52';
      ctx.fillRect(wx, wy, 36, 40);

      ctx.fillStyle = 'rgba(20,25,33,0.7)';
      ctx.fillRect(wx + 17, wy, 2, 40);
      ctx.fillRect(wx, wy + 18, 36, 2);
    }
  }

  ctx.fillStyle = '#1f2937';
  ctx.fillRect(14, 456, 228, 56);
  ctx.fillStyle = '#475569';
  ctx.fillRect(22, 464, 96, 44);
  ctx.fillRect(136, 464, 96, 44);

  const tex = finalizeTexture(canvas, anisotropy, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSpeedSignTexture(limit: string, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.arc(128, 128, 106, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 116px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(limit, 128, 134);

  return finalizeTexture(canvas, anisotropy);
}

function createWarningTriangleTexture(
  type: 'crosswalk' | 'trafficLight' | 'railway' | 'narrowRight' | 'roadworks',
  anisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  ctx.fillStyle = type === 'roadworks' ? '#facc15' : '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(128, 18);
  ctx.lineTo(240, 228);
  ctx.lineTo(16, 228);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 20;
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (type === 'roadworks') {
    // ПДР 1.37 «Дорожні роботи» — worker with shovel & gravel mound
    ctx.fillStyle = '#09090b';
    // Worker head
    ctx.beginPath();
    ctx.arc(110, 118, 10, 0, Math.PI * 2);
    ctx.fill();
    // Torso & legs
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#09090b';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(110, 130);
    ctx.lineTo(104, 165);
    ctx.lineTo(90, 202);
    ctx.moveTo(104, 165);
    ctx.lineTo(118, 202);
    // Arms holding shovel
    ctx.moveTo(108, 140);
    ctx.lineTo(132, 152);
    // Shovel shaft
    ctx.moveTo(100, 142);
    ctx.lineTo(148, 184);
    ctx.stroke();
    // Shovel blade
    ctx.beginPath();
    ctx.moveTo(144, 180);
    ctx.lineTo(156, 174);
    ctx.lineTo(162, 192);
    ctx.lineTo(148, 194);
    ctx.closePath();
    ctx.fill();
    // Gravel mound
    ctx.beginPath();
    ctx.moveTo(138, 206);
    ctx.quadraticCurveTo(162, 176, 186, 206);
    ctx.closePath();
    ctx.fill();
    return finalizeTexture(canvas, anisotropy);
  }

  if (type === 'trafficLight') {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(110, 96, 36, 98);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(128, 114, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(128, 145, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(128, 176, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'railway') {
    // Steam / train icon inside warning triangle
    ctx.fillStyle = '#18181b';
    ctx.fillRect(88, 148, 80, 32);
    ctx.fillRect(136, 116, 28, 34);
    ctx.fillRect(96, 126, 16, 24);
    ctx.beginPath();
    ctx.arc(104, 190, 9, 0, Math.PI * 2);
    ctx.arc(128, 190, 9, 0, Math.PI * 2);
    ctx.arc(152, 190, 9, 0, Math.PI * 2);
    ctx.fill();
    // Smoke puffs
    ctx.fillStyle = '#52525b';
    ctx.beginPath();
    ctx.arc(102, 108, 9, 0, Math.PI * 2);
    ctx.arc(116, 94, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'narrowRight') {
    // Road narrowing lines (left vertical, right bends inward)
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(104, 104);
    ctx.lineTo(104, 202);
    ctx.moveTo(164, 202);
    ctx.lineTo(164, 165);
    ctx.lineTo(140, 138);
    ctx.lineTo(140, 104);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(128, 108, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(128, 120);
    ctx.lineTo(124, 154);
    ctx.lineTo(106, 188);
    ctx.moveTo(124, 154);
    ctx.lineTo(146, 188);
    ctx.moveTo(127, 130);
    ctx.lineTo(106, 148);
    ctx.moveTo(127, 130);
    ctx.lineTo(148, 146);
    ctx.stroke();
    ctx.fillRect(80, 198, 22, 10);
    ctx.fillRect(117, 198, 22, 10);
    ctx.fillRect(154, 198, 22, 10);
  }

  return finalizeTexture(canvas, anisotropy);
}

function createParkingSignTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 170px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 128, 136);
  return finalizeTexture(canvas, anisotropy);
}

function createCitySignTexture(isExit: boolean, anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('МІСТО', 256, 98);

  if (isExit) {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(40, 172);
    ctx.lineTo(472, 20);
    ctx.stroke();
  }
  return finalizeTexture(canvas, anisotropy);
}

function createUnlimitedSignTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Diagonal cancellation bars (Sign 3.42 Кінець усіх заборон і обмежень)
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 128, 110, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 11;
  for (let off = -24; off <= 24; off += 16) {
    ctx.beginPath();
    ctx.moveTo(28 + off, 212 + off * 0.45);
    ctx.lineTo(212 + off, 28 + off * 0.45);
    ctx.stroke();
  }
  ctx.restore();
  return finalizeTexture(canvas, anisotropy);
}

function createDeadEndSignTexture(anisotropy: number): THREE.CanvasTexture {
  // Ukrainian ПДР 5.29 «Тупик»
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(106, 78, 44, 146);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(72, 40, 112, 38);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 6;
  ctx.strokeRect(72, 40, 112, 38);
  return finalizeTexture(canvas, anisotropy);
}

function createCourtyardSignTexture(anisotropy: number): THREE.CanvasTexture {
  // Ukrainian ПДР 5.34 «Житлова зона»
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 236, 236);

  // House silhouette
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(36, 102);
  ctx.lineTo(82, 54);
  ctx.lineTo(128, 102);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(46, 102, 72, 70);

  // Pedestrian + child
  ctx.beginPath();
  ctx.arc(176, 86, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(166, 104, 20, 46);

  // Car icon below
  ctx.fillRect(58, 190, 140, 26);
  ctx.fillRect(82, 172, 92, 20);
  return finalizeTexture(canvas, anisotropy);
}

function createRoundaboutSignTexture(anisotropy: number): THREE.CanvasTexture {
  // Ukrainian ПДР 4.10 «Круговий рух» — blue circle with 3 white counterclockwise arrows
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  const r = 64;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const startA = -Math.PI / 2 + (i * Math.PI * 2) / 3 + 0.25;
    const endA = startA + (Math.PI * 2) / 3 - 0.62;
    ctx.beginPath();
    ctx.arc(128, 128, r, startA, endA);
    ctx.stroke();

    // Arrowhead tangent at endA (counterclockwise visual / standard 4.10)
    const tipX = 128 + Math.cos(endA + 0.16) * r;
    const tipY = 128 + Math.sin(endA + 0.16) * r;
    const tx = -Math.sin(endA);
    const ty = Math.cos(endA);
    const nx = Math.cos(endA);
    const ny = Math.sin(endA);
    ctx.beginPath();
    ctx.moveTo(tipX + tx * 14, tipY + ty * 14);
    ctx.lineTo(tipX - tx * 12 + nx * 16, tipY - ty * 12 + ny * 16);
    ctx.lineTo(tipX - tx * 12 - nx * 16, tipY - ty * 12 - ny * 16);
    ctx.closePath();
    ctx.fill();
  }
  return finalizeTexture(canvas, anisotropy);
}

function createYieldSignTexture(anisotropy: number): THREE.CanvasTexture {
  // Ukrainian ПДР 2.1 «Дати дорогу» — inverted white triangle with red border
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(18, 28);
  ctx.lineTo(238, 28);
  ctx.lineTo(128, 234);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 22;
  ctx.lineJoin = 'round';
  ctx.stroke();
  return finalizeTexture(canvas, anisotropy);
}

export function createRoadTextures(anisotropy: number): RoadTextures {
  return {
    asphaltCity: createAsphaltTexture(true, anisotropy, 'double_solid'),
    asphaltCityBreak: createAsphaltTexture(true, anisotropy, 'dashed_break'),
    asphaltCityOpen: createAsphaltTexture(true, anisotropy, 'open_intersection'),
    asphaltSecondary: createSecondaryRoadTexture(anisotropy),
    asphaltHighway: createAsphaltTexture(false, anisotropy, 'double_solid'),
    asphaltHighwayBreak: createAsphaltTexture(false, anisotropy, 'dashed_break'),
    asphaltTrack: createTrackAsphaltTexture(anisotropy),
    sidewalk: createSidewalkTexture(anisotropy),
    grass: createGrassTexture(anisotropy),
    crosswalk: createCrosswalkTexture(anisotropy),
    mallSign: createMallSignTexture(anisotropy),
    gantrySign: createGantrySignTexture(anisotropy),
    buildingFacades: [
      createBuildingFacade('#cfd6df', '#fef08a', anisotropy, 1),
      createBuildingFacade('#b89b82', '#fde68a', anisotropy, 2),
      createBuildingFacade('#8e9aab', '#dbeafe', anisotropy, 3),
      createBuildingFacade('#d4c5b2', '#fef3c7', anisotropy, 4),
    ],
    signs: {
      limit50: createSpeedSignTexture('50', anisotropy),
      limit90: createSpeedSignTexture('90', anisotropy),
      limit70: createSpeedSignTexture('70', anisotropy),
      unlimited: createUnlimitedSignTexture(anisotropy),
      crosswalk: createWarningTriangleTexture('crosswalk', anisotropy),
      trafficLight: createWarningTriangleTexture('trafficLight', anisotropy),
      cityEnter: createCitySignTexture(false, anisotropy),
      cityExit: createCitySignTexture(true, anisotropy),
      railway: createWarningTriangleTexture('railway', anisotropy),
      narrowRight: createWarningTriangleTexture('narrowRight', anisotropy),
      roadworks: createWarningTriangleTexture('roadworks', anisotropy),
      parking: createParkingSignTexture(anisotropy),
      deadend: createDeadEndSignTexture(anisotropy),
      courtyard: createCourtyardSignTexture(anisotropy),
      roundabout: createRoundaboutSignTexture(anisotropy),
      yield: createYieldSignTexture(anisotropy),
    },
  };
}
