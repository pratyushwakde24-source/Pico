import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import * as THREE from 'three';
import countries110m from 'world-atlas/countries-110m.json';

export interface EarthTextureBundle {
  dayMap: THREE.CanvasTexture;
  nightMap: THREE.CanvasTexture;
  specularMap: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  dispose: () => void;
}

// Major urban light clusters [lon, lat, intensity 0-1, spreadDeg]
const CITY_CLUSTERS: Array<[number, number, number, number]> = [
  [-74.0, 40.7, 1.0, 5.5], // US East Coast
  [-87.6, 41.9, 0.85, 4.5], // Midwest
  [-118.2, 34.0, 0.95, 4.5], // California
  [-99.1, 19.4, 0.75, 3.0], // Mexico City
  [-46.6, -23.5, 0.85, 3.5], // Sao Paulo / Rio
  [-58.4, -34.6, 0.7, 2.5], // Buenos Aires
  [-0.1, 51.5, 0.95, 4.5], // UK
  [2.3, 48.9, 0.95, 5.0], // Western Europe
  [12.5, 41.9, 0.85, 4.0], // Italy
  [13.4, 52.5, 0.9, 4.5], // Germany
  [37.6, 55.7, 0.85, 4.0], // Moscow
  [31.2, 30.0, 0.9, 2.5], // Cairo / Nile
  [3.4, 6.5, 0.65, 2.5], // Lagos
  [28.0, -26.2, 0.7, 2.5], // Johannesburg
  [55.3, 25.2, 0.8, 2.5], // Persian Gulf
  [72.8, 19.1, 0.9, 4.5], // Mumbai / Western India
  [77.2, 28.6, 1.0, 5.5], // Delhi / Indo-Gangetic
  [80.2, 13.1, 0.8, 3.5], // South India
  [100.5, 13.7, 0.75, 3.0], // Bangkok
  [103.8, 1.3, 0.85, 2.5], // Singapore / Java
  [114.1, 22.3, 1.0, 4.5], // Pearl River Delta
  [121.5, 31.2, 1.0, 5.5], // Shanghai / East China
  [116.4, 39.9, 1.0, 5.0], // Beijing
  [127.0, 37.5, 0.95, 2.8], // Seoul
  [139.7, 35.7, 1.0, 3.5], // Tokyo
  [151.2, -33.8, 0.75, 2.5], // Sydney
  [144.9, -37.8, 0.65, 2.0], // Melbourne
  [106.8, -6.2, 0.75, 2.8], // Jakarta
  [-122.3, 47.6, 0.75, 3.0], // Seattle
  [-95.4, 29.7, 0.85, 3.5], // Houston/Texas
  [-80.2, 25.8, 0.8, 2.5], // Florida
  [28.9, 41.0, 0.85, 3.5], // Istanbul
  [18.0, 59.3, 0.65, 3.0], // Scandinavia
  [46.7, 24.7, 0.75, 3.0], // Riyadh
  [121.0, 14.6, 0.7, 2.2], // Manila
  [-79.4, 43.6, 0.8, 3.5], // Toronto
];

// Deterministic hash for subtle procedural textures
function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates high-resolution offline procedural Earth textures using the bundled
 * world-atlas TopoJSON coastlines (zero external image fetches, zero 404s).
 */
export function createEarthTextures(maxAnisotropy = 4): EarthTextureBundle {
  const width = 2048;
  const height = 1024;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const topo = countries110m as any;
  const landGeo = feature(topo, topo.objects.countries);

  const projection = geoEquirectangular()
    .translate([width / 2, height / 2])
    .scale(width / (2 * Math.PI));

  // --- 1. DAY MAP ---
  const dayCanvas = document.createElement('canvas');
  dayCanvas.width = width;
  dayCanvas.height = height;
  const dCtx = dayCanvas.getContext('2d')!;
  const dayPath = geoPath(projection, dCtx);

  // Rich bathymetric ocean gradient
  const oceanGrad = dCtx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0.0, '#10243d');
  oceanGrad.addColorStop(0.18, '#0b1e36');
  oceanGrad.addColorStop(0.5, '#07172b');
  oceanGrad.addColorStop(0.82, '#0b1e36');
  oceanGrad.addColorStop(1.0, '#10243d');
  dCtx.fillStyle = oceanGrad;
  dCtx.fillRect(0, 0, width, height);

  // Subtle graticule lines over ocean
  dCtx.beginPath();
  dayPath(geoGraticule10());
  dCtx.strokeStyle = 'rgba(59, 130, 246, 0.08)';
  dCtx.lineWidth = 0.7;
  dCtx.stroke();

  // Coastal shelf glow around continents
  dCtx.save();
  dCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dayPath(landGeo as any);
  dCtx.strokeStyle = 'rgba(14, 165, 233, 0.32)';
  dCtx.lineWidth = 6;
  dCtx.lineJoin = 'round';
  dCtx.stroke();
  dCtx.restore();

  // Clip to land and paint latitude-aware biomes (lush equatorial, desert subtropics, polar ice)
  dCtx.save();
  dCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dayPath(landGeo as any);
  dCtx.clip();

  const biomeGrad = dCtx.createLinearGradient(0, 0, 0, height);
  biomeGrad.addColorStop(0.0, '#d8e4ef'); // Arctic ice
  biomeGrad.addColorStop(0.10, '#697b84'); // Tundra
  biomeGrad.addColorStop(0.22, '#2a4134'); // Boreal
  biomeGrad.addColorStop(0.36, '#394f3a'); // Temperate
  biomeGrad.addColorStop(0.42, '#5a523e'); // Subtropical dry belt hint
  biomeGrad.addColorStop(0.50, '#1f4430'); // Equatorial rainforest
  biomeGrad.addColorStop(0.58, '#284932'); // South tropics
  biomeGrad.addColorStop(0.70, '#4f4a3a'); // Southern dry
  biomeGrad.addColorStop(0.84, '#5a6e77'); // Sub-antarctic
  biomeGrad.addColorStop(0.91, '#dce7f2'); // Antarctic ice sheet
  biomeGrad.addColorStop(1.0, '#e6eef7');
  dCtx.fillStyle = biomeGrad;
  dCtx.fillRect(0, 0, width, height);

  // Subtle continental terrain texture noise
  const rngLand = seededRandom(4201);
  for (let i = 0; i < 650; i++) {
    const x = rngLand() * width;
    const y = rngLand() * height;
    const r = 10 + rngLand() * 48;
    const shade = rngLand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    const g = dCtx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    dCtx.fillStyle = g;
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();
  }

  // Subtle Sahara / Arabia / Outback ochre overlays
  const desertZones: Array<[number, number, number]> = [
    [13, 24, 150],
    [45, 24, 90],
    [134, -24, 85],
    [-112, 34, 65],
    [68, 42, 70],
  ];
  for (const [lon, lat, radius] of desertZones) {
    const p = projection([lon, lat]);
    if (!p) continue;
    const g = dCtx.createRadialGradient(p[0], p[1], 8, p[0], p[1], radius);
    g.addColorStop(0, 'rgba(130, 108, 72, 0.42)');
    g.addColorStop(1, 'rgba(130, 108, 72, 0)');
    dCtx.fillStyle = g;
    dCtx.beginPath();
    dCtx.arc(p[0], p[1], radius, 0, Math.PI * 2);
    dCtx.fill();
  }

  // Amazon Basin deep emerald accent
  const amazonPt = projection([-62, -4]);
  if (amazonPt) {
    const g = dCtx.createRadialGradient(amazonPt[0], amazonPt[1], 10, amazonPt[0], amazonPt[1], 125);
    g.addColorStop(0, 'rgba(22, 92, 54, 0.52)');
    g.addColorStop(1, 'rgba(22, 92, 54, 0)');
    dCtx.fillStyle = g;
    dCtx.beginPath();
    dCtx.arc(amazonPt[0], amazonPt[1], 125, 0, Math.PI * 2);
    dCtx.fill();
  }

  // Crisp country borders
  dCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dayPath(landGeo as any);
  dCtx.strokeStyle = 'rgba(203, 213, 225, 0.34)';
  dCtx.lineWidth = 0.85;
  dCtx.stroke();
  dCtx.restore();

  // Sharp luminous coastline rim
  dCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  dayPath(landGeo as any);
  dCtx.strokeStyle = 'rgba(125, 211, 252, 0.56)';
  dCtx.lineWidth = 1.15;
  dCtx.stroke();

  // Subtle emerald city-coastal warmth across South America & major corridors on day map
  const amazonGlow = projection([-61, -4]);
  if (amazonGlow) {
    const g = dCtx.createRadialGradient(amazonGlow[0], amazonGlow[1], 16, amazonGlow[0], amazonGlow[1], 105);
    g.addColorStop(0, 'rgba(16, 185, 129, 0.32)');
    g.addColorStop(0.55, 'rgba(52, 211, 153, 0.14)');
    g.addColorStop(1, 'rgba(16, 185, 129, 0)');
    dCtx.fillStyle = g;
    dCtx.beginPath();
    dCtx.arc(amazonGlow[0], amazonGlow[1], 105, 0, Math.PI * 2);
    dCtx.fill();
  }

  // --- 2. SPECULAR MAP (water bright, land dark) ---
  const specCanvas = document.createElement('canvas');
  specCanvas.width = 1024;
  specCanvas.height = 512;
  const sCtx = specCanvas.getContext('2d')!;
  const specProj = geoEquirectangular()
    .translate([512, 256])
    .scale(1024 / (2 * Math.PI));
  const specPath = geoPath(specProj, sCtx);
  sCtx.fillStyle = '#d4e2f2';
  sCtx.fillRect(0, 0, 1024, 512);
  sCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  specPath(landGeo as any);
  sCtx.fillStyle = '#181818';
  sCtx.fill();

  // --- 3. NIGHT CITY LIGHTS MAP ---
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = width;
  nightCanvas.height = height;
  const nCtx = nightCanvas.getContext('2d')!;
  const nightPath = geoPath(projection, nCtx);

  nCtx.fillStyle = '#030816';
  nCtx.fillRect(0, 0, width, height);

  // Crisp continental silhouette on night side
  nCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  nightPath(landGeo as any);
  nCtx.fillStyle = '#081224';
  nCtx.fill();
  nCtx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
  nCtx.lineWidth = 0.9;
  nCtx.stroke();

  // Add bright golden city light clusters masked to land
  nCtx.save();
  nCtx.beginPath();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  nightPath(landGeo as any);
  nCtx.clip();

  const rngCity = seededRandom(998877);
  for (const [lon, lat, intensity, spread] of CITY_CLUSTERS) {
    const center = projection([lon, lat]);
    if (!center) continue;
    const radiusPx = (spread / 360) * width * 1.15;
    const halo = nCtx.createRadialGradient(center[0], center[1], 1, center[0], center[1], radiusPx);
    halo.addColorStop(0, `rgba(255, 224, 140, ${0.95 * intensity})`);
    halo.addColorStop(0.35, `rgba(255, 184, 72, ${0.46 * intensity})`);
    halo.addColorStop(1, 'rgba(255, 140, 40, 0)');
    nCtx.fillStyle = halo;
    nCtx.beginPath();
    nCtx.arc(center[0], center[1], radiusPx, 0, Math.PI * 2);
    nCtx.fill();

    // Fine city point sparkles
    const dots = Math.floor(48 * intensity);
    for (let i = 0; i < dots; i++) {
      const ang = rngCity() * Math.PI * 2;
      const dist = Math.pow(rngCity(), 1.55) * radiusPx;
      const dx = center[0] + Math.cos(ang) * dist;
      const dy = center[1] + Math.sin(ang) * dist;
      const sz = 0.8 + rngCity() * 1.6;
      nCtx.fillStyle = `rgba(255, 236, 175, ${0.55 + rngCity() * 0.45})`;
      nCtx.fillRect(dx, dy, sz, sz);
    }
  }
  nCtx.restore();

  // --- 4. CLOUD LAYER ---
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 1024;
  cloudCanvas.height = 512;
  const cCtx = cloudCanvas.getContext('2d')!;
  cCtx.clearRect(0, 0, 1024, 512);
  const rngCloud = seededRandom(773311);
  for (let i = 0; i < 280; i++) {
    const x = rngCloud() * 1024;
    const y = 26 + rngCloud() * 460;
    const rx = 24 + rngCloud() * 105;
    const ry = 8 + rngCloud() * 28;
    const alpha = 0.05 + rngCloud() * 0.1;
    const g = cCtx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, `rgba(226, 240, 255, ${alpha})`);
    g.addColorStop(1, 'rgba(226, 240, 255, 0)');
    cCtx.save();
    cCtx.translate(x, y);
    cCtx.scale(1, ry / rx);
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.arc(0, 0, rx, 0, Math.PI * 2);
    cCtx.fill();
    cCtx.restore();
  }

  const dayMap = new THREE.CanvasTexture(dayCanvas);
  dayMap.colorSpace = THREE.SRGBColorSpace;
  dayMap.anisotropy = maxAnisotropy;

  const nightMap = new THREE.CanvasTexture(nightCanvas);
  nightMap.colorSpace = THREE.SRGBColorSpace;
  nightMap.anisotropy = maxAnisotropy;

  const specularMap = new THREE.CanvasTexture(specCanvas);
  specularMap.anisotropy = maxAnisotropy;

  const cloudMap = new THREE.CanvasTexture(cloudCanvas);
  cloudMap.colorSpace = THREE.SRGBColorSpace;

  return {
    dayMap,
    nightMap,
    specularMap,
    cloudMap,
    dispose: () => {
      dayMap.dispose();
      nightMap.dispose();
      specularMap.dispose();
      cloudMap.dispose();
    },
  };
}
