'use strict';
// ---------- Scene ----------
// ---------- Fog of war ----------
// The map is a grid of squares: never seen is black, seen before is dim, watched now is clear.
// Every material reads that grid, so trees and buildings darken along with the ground.
const FOG_CELL = 2;
let FOG_CELLS = MAP_SIZE / FOG_CELL;
const FOG_DARK = 0, FOG_DIM = 115, FOG_CLEAR = 255;
const CHART = 40;                // the undiscovered land comes in squares this big
let fogPixels, fogTexture;
const fogUniforms = { fogMap: { value: null }, fogAmount: { value: 0 }, mapSize: { value: MAP_SIZE } };
function makeFog() {
  fogTexture?.dispose();
  FOG_CELLS = MAP_SIZE / FOG_CELL;
  fogPixels = new Uint8Array(FOG_CELLS * FOG_CELLS * 4);
  fogTexture = new THREE.DataTexture(fogPixels, FOG_CELLS, FOG_CELLS);
  fogTexture.magFilter = fogTexture.minFilter = THREE.LinearFilter;
  fogTexture.needsUpdate = true;
  fogUniforms.fogMap.value = fogTexture;
  fogUniforms.mapSize.value = MAP_SIZE;
}
makeFog();

THREE.Material.prototype.onBeforeCompile = shader => {
  if (!shader.vertexShader.includes('#include <project_vertex>')) return;     // health bars stay bright
  Object.assign(shader.uniforms, fogUniforms);
  shader.vertexShader = 'varying vec2 vMapSpot;\n' + shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\n  vec4 mapSpot = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n  mapSpot = instanceMatrix * mapSpot;\n#endif\n  vMapSpot = (modelMatrix * mapSpot).xz;');
  shader.fragmentShader = 'uniform sampler2D fogMap;\nuniform float fogAmount;\nuniform float mapSize;\nvarying vec2 vMapSpot;\n' +
    shader.fragmentShader.replace(/}\s*$/,
      `  vec4 dark = texture2D(fogMap, vMapSpot / mapSize + 0.5);\n  gl_FragColor.rgb *= mix(1.0, dark.r, fogAmount) * (1.0 - dark.g);\n}`);
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);      // undiscovered land

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 500);
const cameraFocus = new THREE.Vector3(0, 0, 3);
let cameraDistance = 30;
let shownDistance = 30;           // further off than that while a mountain is in the way

// "Lower graphics" is for slower computers, and only changes this screen
const LOW_GRAPHICS = 'empireLowGraphics';
let lowGraphics = (() => { try { return localStorage.getItem(LOW_GRAPHICS) === '1'; } catch { return false; } })();
const pixelRatio = () => lowGraphics ? Math.min(devicePixelRatio, 1) * 0.75 : Math.min(devicePixelRatio, 2);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(pixelRatio());
document.body.appendChild(renderer.domElement);

// ---------- Light ----------
// Two lights make a day: the sun, which throws the shadows, and the sky, which fills them in with
// its own colour. The looks are tried out in the Gallery. Only this screen is affected.
const LIGHTS = {
  classic: { name: 'Plain', sky: 0xffffff, earth: 0xffffff, fill: 1.2, sun: 0xffffff, power: 1.6, from: [10, 20, 5] },
  sunny: { name: 'Sunny day', sky: 0xc4dcff, earth: 0x8a7656, fill: 1.3, sun: 0xffe6bd, power: 2.3, from: [-12, 16, 11], shadows: true },
  sunset: { name: 'Sunset', sky: 0xb4a6e0, earth: 0x8a6048, fill: 1.55, sun: 0xffa45c, power: 3.4, from: [-20, 12, 14], shadows: true },
  night: { name: 'Night', sky: 0x6076c0, earth: 0x1c2028, fill: 0.75, sun: 0x9db6ff, power: 0.8, from: [9, 18, 10], shadows: true, windows: 1 },
};
const LIGHT = 'empireLight';
let lightNow = (() => { try { return localStorage.getItem(LIGHT); } catch { return null; } })();
if (!Object.hasOwn(LIGHTS, lightNow ?? '')) lightNow = 'sunny';

const skyLight = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
scene.add(skyLight, sun, sun.target);
renderer.shadowMap.enabled = !lowGraphics;                  // lower graphics has no shadows at all
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
const windowMaterials = new Set();             // those with windows that can be lit
const sunFrom = new THREE.Vector3();

function setLight(key) {
  const look = LIGHTS[key];
  lightNow = key;
  skyLight.color.set(look.sky);
  skyLight.groundColor.set(look.earth);
  skyLight.intensity = look.fill;
  sun.color.set(look.sun);
  sun.intensity = look.power;
  sunFrom.set(...look.from).setLength(60);
  sun.position.copy(sunFrom);
  sun.castShadow = Boolean(look.shadows);
  for (const material of windowMaterials) material.emissiveIntensity = look.windows ?? 0;
}
function pickLight(key) {
  setLight(key);
  try { localStorage.setItem(LIGHT, key); } catch { /* private windows may refuse */ }
}
setLight(lightNow);

// Shadows are only drawn round what is being looked at, and new models have to be told to join in
let lightFrames = 0;
function updateLight() {
  if (!sun.castShadow) return;
  const reach = Math.max(24, shownDistance * 1.1);
  const lens = sun.shadow.camera;
  if (lens.right !== reach) {
    Object.assign(lens, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 140 });
    lens.updateProjectionMatrix();
  }
  sun.target.position.set(Math.round(cameraFocus.x), 0, Math.round(cameraFocus.z));      // whole steps, so edges do not crawl
  sun.position.copy(sun.target.position).add(sunFrom);
  if (lightFrames++ % 20) return;
  scene.traverse(part => {
    if (!part.isMesh || part.material.isMeshBasicMaterial) return;
    part.receiveShadow = true;
    part.castShadow = part !== ground && !part.material.transparent && !part.userData.noShadow;
  });
}

// A number from 0 to 1 that is always the same for the same spot, so every screen agrees
const hash = (x, z, salt = 0) => {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
// The same, but changing gently from one place to the next
function noise(x, z, size, salt = 0) {
  const gx = x / size, gz = z / size, x0 = Math.floor(gx), z0 = Math.floor(gz);
  const ease = t => t * t * (3 - 2 * t);
  const tx = ease(gx - x0), tz = ease(gz - z0);
  const mix = THREE.MathUtils.lerp;
  return mix(mix(hash(x0, z0, salt), hash(x0 + 1, z0, salt), tx), mix(hash(x0, z0 + 1, salt), hash(x0 + 1, z0 + 1, salt), tx), tz);
}

// The ground is one picture, two pixels to the map unit
const PIXEL = 0.5;
const groundCanvas = document.createElement('canvas');
groundCanvas.width = groundCanvas.height = MAP_SIZE / PIXEL;
const groundTexture = new THREE.CanvasTexture(groundCanvas);
groundTexture.colorSpace = THREE.SRGBColorSpace;
groundTexture.magFilter = THREE.NearestFilter;
groundTexture.anisotropy = 4;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE),
  new THREE.MeshLambertMaterial({ map: groundTexture })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Bend points, a new random shape for every world. Sides alternate so it zigzags.
const riverPoints = [];
function layRiver() {
  riverPoints.length = 0;
  const reach = Math.ceil(MAP_SIZE / 2 / RIVER_BEND + 1) * RIVER_BEND;
  if (ENGINE.on) {                          // a river that wanders: long sweeps one way, then back, never far from the middle
    // the overall course: a slow S or C across the map, different for every seed (it can lean one way, then turn back),
    // with the small bends laid on top
    const swing = HEART * 0.13, waves = [0.5, 1, 1.5][Math.floor(Math.random() * 3)], phase = Math.random() * Math.PI * 2;
    const lean = (Math.random() - 0.5) * 2 * swing * 0.6, amount = swing * (0.5 + Math.random() * 0.5);
    let x = 0, push = Math.random() < 0.5 ? -1 : 1, run = 0;
    for (let z = -reach; z <= reach; z += RIVER_BEND) {
      if (run-- <= 0) { push = -push; run = Math.floor(Math.random() * 3); }       // a sweep lasts one to three bends
      x = THREE.MathUtils.clamp(x + push * (2 + Math.random() * 6), -9, 9);
      const course = lean * z / reach + amount * Math.sin(phase + z / reach * Math.PI * waves);
      riverPoints.push({ z, x: RIVER_X + THREE.MathUtils.clamp(course, -swing, swing) + x });
    }
    ENGINE.params.course = { waves, phase, lean, amount };
    return;
  }
  for (let z = -reach, side = Math.random() < 0.5 ? -1 : 1; z <= reach; z += RIVER_BEND, side = -side) {
    riverPoints.push({ z, x: RIVER_X + side * (2 + Math.random() * 5) });
  }
}

// Middle of the river at this z: a smooth curve from bend to bend, set down in whole pixels like pixel art
function riverX(z) {
  const row = (Math.floor(z / RIVER_BLOCK) + 0.5) * RIVER_BLOCK;
  const i = THREE.MathUtils.clamp(Math.floor((row - riverPoints[0].z) / RIVER_BEND), 0, riverPoints.length - 2);
  const a = riverPoints[i], b = riverPoints[i + 1];
  const t = THREE.MathUtils.clamp((row - a.z) / RIVER_BEND, 0, 1);
  return Math.round(THREE.MathUtils.lerp(a.x, b.x, t * t * (3 - 2 * t)) / RIVER_BLOCK) * RIVER_BLOCK;
}

// The leftmost and rightmost the middle gets between two z values
function riverSpan(z1, z2) {
  let min = Infinity, max = -Infinity;
  const last = Math.floor((z2 - 0.001) / RIVER_BLOCK);
  for (let row = Math.floor(z1 / RIVER_BLOCK); row <= Math.max(last, Math.floor(z1 / RIVER_BLOCK)); row++) {
    const x = riverX(row * RIVER_BLOCK);
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  return [min, max];
}

// A small tile of ripples, repeated along the river
const waterTiles = new Map();
function waterTile(color) {
  if (waterTiles.has(color)) return waterTiles.get(color);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const paint = canvas.getContext('2d');
  const shade = amount => '#' + new THREE.Color(color).offsetHSL(0, 0, amount).getHexString();
  paint.fillStyle = shade(0);
  paint.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(hash(i, 1) * 32), y = Math.floor(hash(i, 2) * 32);
    paint.fillStyle = shade([-0.05, -0.03, 0.06, 0.13][i % 4]);
    paint.fillRect(x, y, i % 4 === 3 ? 3 : 2 + Math.floor(hash(i, 3) * 4), 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  waterTiles.set(color, texture);
  return texture;
}

function flow(dt) {
  for (const tile of waterTiles.values()) {
    tile.offset.y = (tile.offset.y - dt * 0.12) % 1;
    tile.offset.x = Math.sin(performance.now() / 1400) * 0.03;
  }
}

// Flat shapes: each is a list of [x, z] corners, laid on the ground in one mesh
const riverMeshes = [];
function layPolys(polys, y, material) {
  const corners = [], spots = [], faces = [];
  for (const poly of polys) {
    const a = corners.length / 3;
    for (const [x, z] of poly) {
      corners.push(x, y, z);
      spots.push(x / 8, z / 8);
    }
    for (let k = 1; k < poly.length - 1; k++) faces.push(a, a + k + 1, a + k);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(spots, 2));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  const mesh = new THREE.Mesh(shape, material);
  riverMeshes.push(mesh);
  scene.add(mesh);
}

const layRects = (rects, y, material) => layPolys(rects.map(([x1, x2, z1, z2]) => [[x1, z1], [x2, z1], [x2, z2], [x1, z2]]), y, material);

// Cut a shape to the strip between two x values
function clipStrip(poly, x0, x1) {
  const cut = (shape, inside, cross) => {
    const out = [];
    shape.forEach((p, k) => {
      const q = shape[(k + 1) % shape.length];
      if (inside(p)) out.push(p);
      if (inside(p) !== inside(q)) out.push(cross(p, q));
    });
    return out;
  };
  let shape = cut(poly, p => p[0] >= x0, (p, q) => [x0, p[1] + (q[1] - p[1]) * (x0 - p[0]) / (q[0] - p[0])]);
  if (shape.length) shape = cut(shape, p => p[0] <= x1, (p, q) => [x1, p[1] + (q[1] - p[1]) * (x1 - p[0]) / (q[0] - p[0])]);
  return shape.length >= 3 ? shape : null;
}

function drawRiver(z1, z2, y, color, box = null) {
  const water = [], foam = [];
  for (let z = z1; z < z2; z += RIVER_BLOCK) {
    const x = riverX(z), end = z + RIVER_BLOCK;
    water.push([x - RIVER_HALF, x + RIVER_HALF, z, end]);
    foam.push([x - RIVER_HALF, x - RIVER_HALF + 0.22, z, end], [x + RIVER_HALF - 0.22, x + RIVER_HALF, z, end]);
    const before = riverX(z - RIVER_BLOCK);             // along the step where the bank moves over
    if (before !== x && z > z1) {
      for (const edge of [-RIVER_HALF, RIVER_HALF]) {
        foam.push([Math.min(x, before) + edge, Math.max(x, before) + edge, z - 0.11, z + 0.11]);
      }
    }
  }
  // only the part inside a square, when one is given
  const clip = rects => !box ? rects : rects.map(([x1, x2, a, b]) => [Math.max(x1, box.x0), Math.min(x2, box.x1), a, b]).filter(([x1, x2]) => x1 < x2);
  if (!clip(water).length) return;
  layRects(clip(water), y, new THREE.MeshLambertMaterial({ map: waterTile(color) }));
  layRects(clip(foam), y + 0.005, new THREE.MeshLambertMaterial({ color: 0xbfe3ee }));
}
function clearRiver() {
  for (const mesh of riverMeshes.splice(0)) {
    scene.remove(mesh);
    mesh.geometry.dispose();
  }
}

// Four starting areas, two on each bank. `side` is west/east, `row` is north/south.
const STARTS = [];
function setStarts() {
  const [north, back] = BIG_LAYOUT ? [90 * SPREAD, 84 * SPREAD] : [40, 38];   // from the middle and from the river
  const nudge = () => ENGINE.on ? Math.round((Math.random() - 0.5) * 10) : 0;        // no two towns sit in quite the same place
  STARTS.splice(0, STARTS.length, ...[[-1, 1], [1, -1], [1, 1], [-1, -1]].map(([side, row]) => (
    { side, row, x: Math.round(riverX(row * north) + side * back) + nudge(), z: row * north + nudge() })));
  if (ENGINE.given?.starts) STARTS.forEach((st, i) => Object.assign(st, ENGINE.given.starts[i]));
  else if (ENGINE.on) ENGINE.params.starts = STARTS.map(({ x, z }) => ({ x, z }));
}
// A spot in a start area: dx is toward the river, dz is away from the middle of the map
const nearStart = (start, dx, dz) => [start.x - start.side * dx, start.z + start.row * dz];

// Keep a boat in the river
function toWater(point) {
  point.y = THREE.MathUtils.clamp(point.y, -HEART / 2 + 1, HEART / 2 - 1);      // boats stay in the heartland
  const middle = riverX(point.y);
  point.x = THREE.MathUtils.clamp(point.x, middle - RIVER_HALF + 0.9, middle + RIVER_HALF - 0.9);
  return point;
}

// Within a short walk of the river, a lake or the sea
function byWater(x, z) {
  if (Math.abs(x - riverX(z)) < RIVER_HALF + 10) return true;
  for (let r = 4; r <= 12; r += 4) for (let a = 0; a < 8; a++) if (landAt(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r) === LAKE) return true;
  return false;
}
// Where a dock stands on the west (-1) or east (1) bank, clear of the water
function dockX(side, z) {
  const half = BUILDINGS.dock.size / 2;
  const [min, max] = riverSpan(z - half, z + half);
  return (side < 0 ? min : max) + side * (RIVER_HALF + half);
}

function box(w, h, d, color) {
  return new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
}

// Takes the floor plate off a model and lets the rest settle onto the ground. Pieces added later,
// by ages and upgrades, come down by the same amount.
function unfloor(group) {
  const plate = group.children[0], height = plate.geometry.parameters.height;
  group.remove(plate);
  for (const part of group.children) part.position.y -= height;
  group.userData.sunk = height;
}


// Everything units must walk around
const buildings = [];

const cone = (radius, height, color, y) => {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 4), new THREE.MeshLambertMaterial({ color }));
  mesh.position.y = y;
  mesh.rotation.y = Math.PI / 4;
  return mesh;
};

// A house is a voxel model. It is turned into as few flat pieces as will cover it, with every
// voxel's colour kept in a picture laid over them, so a whole town of houses stays quick to draw.
const COURSES = 6;                 // layers that drop into place while it is being built
function buildVoxels(model, voxel, courses = COURSES) {
  const [nx, ny, nz] = model.size, { grid } = model;
  const reach = 0.75 / voxel;                // how far a face looks for something over it, in voxels
  const get = (p) => p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= nx || p[1] >= ny || p[2] >= nz ? 0
    : grid[p[0] + nx * (p[1] + ny * p[2])];

  // how much open sky a face sees: darker under the eaves and in corners
  const rays = [[0, 0, 1], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0, 0.7, 0.7], [0, -0.7, 0.7], [0.9, -0.3, 0.3], [-0.9, -0.3, 0.3],
    [0.3, -0.9, 0.3], [-0.3, -0.9, 0.3], [0.3, 0.9, 0.3], [-0.3, 0.9, 0.3]];
  const sky = (cell, n) => {
    const from = [0, 1, 2].map(k => cell[k] + 0.5 + n[k] * 0.55);
    let open = 0, all = 0;
    for (const ray of rays) {
      const facing = ray[0] * n[0] + ray[1] * n[1] + ray[2] * n[2];
      if (facing <= 0.1) continue;
      all += facing;
      let t = 0.8;
      while (t < reach && !get([0, 1, 2].map(k => Math.floor(from[k] + ray[k] * t)))) t += 0.8;
      if (t >= reach) open += facing;
    }
    return all ? open / all : 1;
  };

  // what makes single blocks read: darker where neighbours crowd a face, each block a little
  // different, and tops lighter than sides
  const relief = (cell, axis, n) => {
    let crowd = 0;
    const [a, b] = [0, 1, 2].filter(k => k !== axis);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const at = [0, 1, 2].map(k => cell[k] + n[k]);
        at[a] += i;
        at[b] += j;
        if (get(at)) crowd++;
      }
    }
    const grain = (Math.imul(cell[0] * 31 + cell[1] * 57 + cell[2] * 101 + 3, 2654435761) >>> 24) / 255;
    return (1 - 0.05 * crowd) * (0.93 + 0.14 * grain) * (axis === 0 ? 0.88 : axis === 2 ? 1.07 : 1);
  };

  // flat pieces: in each slice through the model, rectangles that cover the faces showing
  const quads = [];
  const course = Math.ceil(nz / courses);
  for (let layer = 0; layer < courses; layer++) {
    const low = [0, 0, Math.min(nz, layer * course)], high = [nx, ny, Math.min(nz, (layer + 1) * course)];
    for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {      // nobody sees it from below
      const u = axis === 0 ? 1 : 0, v = axis === 2 ? 1 : 2;
      const wide = high[u] - low[u], tall = high[v] - low[v];
      const n = [0, 0, 0];
      n[axis] = side;
      for (let d = low[axis]; d < high[axis]; d++) {
        const mask = new Uint8Array(wide * tall);
        const cell = (i, j) => {
          const p = [0, 0, 0];
          p[axis] = d;
          p[u] = low[u] + i;
          p[v] = low[v] + j;
          return p;
        };
        for (let j = 0; j < tall; j++) {
          for (let i = 0; i < wide; i++) {
            const p = cell(i, j);
            if (get(p) && !get([p[0] + n[0], p[1] + n[1], p[2] + n[2]])) mask[j * wide + i] = 1;
          }
        }
        for (let j = 0; j < tall; j++) {
          for (let i = 0; i < wide; i++) {
            if (!mask[j * wide + i]) continue;
            let w = 1, h = 1;
            while (i + w < wide && mask[j * wide + i + w]) w++;
            const full = row => { for (let k = i; k < i + w; k++) if (!mask[row * wide + k]) return false; return true; };
            while (j + h < tall && full(j + h)) h++;
            const texels = [];
            for (let y = j; y < j + h; y++) {
              for (let x = i; x < i + w; x++) {
                mask[y * wide + x] = 0;
                const p = cell(x, y), colour = get(p);
                const glows = model.glow.includes(colour);
                let tone = glows ? 1.15 : (model.shade ?? 0.5) + (1.05 - (model.shade ?? 0.5)) * sky(p, n);
                if (model.relief && !glows) tone *= relief(p, axis, n);
                texels.push([colour, tone]);
              }
            }
            quads.push({ layer, axis, side, u, v, d: d + (side > 0 ? 1 : 0), u0: low[u] + i, v0: low[v] + j, w, h, texels });
          }
        }
      }
    }
  }

  // give every piece its place in one picture, tallest first, with a border so neighbours do not bleed in
  const WIDTH = 1024;
  let x = 0, y = 0, row = 0;
  for (const quad of [...quads].sort((p, q) => q.h - p.h)) {
    if (x + quad.w + 2 > WIDTH) {
      x = 0;
      y += row;
      row = 0;
    }
    Object.assign(quad, { x: x + 1, y: y + 1 });
    x += quad.w + 2;
    row = Math.max(row, quad.h + 2);
  }
  const height = THREE.MathUtils.ceilPowerOfTwo(y + row);

  const layers = [];
  for (let layer = 0; layer < courses; layer++) {
    const position = [], normal = [], uv = [], index = [], base = layer * course * voxel;
    for (const q of quads.filter(q => q.layer === layer)) {
      const first = position.length / 3;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0];
        p[q.axis] = q.d;
        p[q.u] = q.u0 + a * q.w;
        p[q.v] = q.v0 + b * q.h;
        // the model's up is z and its front faces -y; the game's up is y and the front faces +z
        position.push((p[0] - model.middle[0]) * voxel, p[2] * voxel - base, -(p[1] - model.middle[1]) * voxel);
        normal.push(q.axis === 0 ? q.side : 0, q.axis === 2 ? q.side : 0, q.axis === 1 ? -q.side : 0);
        uv.push((q.x + a * q.w) / WIDTH, 1 - (q.y + b * q.h) / height);
      }
      const forward = (q.axis === 1) === (q.side < 0);      // which way round faces outwards
      index.push(...(forward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(i => first + i));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    layers.push({ geometry, base });
  }
  return { model, quads, layers, width: WIDTH, height, materials: new Map() };
}

// The picture for one side's houses: the roof takes their colour
function voxelMaterial(built, team) {
  const { model, quads, width, height, materials } = built;
  if (materials.has(team)) return materials.get(team);
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  const paint = sheet.getContext('2d'), image = paint.createImageData(width, height);
  const split = c => [c >> 16, (c >> 8) & 255, c & 255];
  const light = c => split(c).reduce((sum, part) => sum + part, 0);
  // Roofs are wood. Only the colours listed in `team` (by default the last of the roof's colours,
  // which fall on the eaves, the ridge and a line or two between) take the owner's colour.
  const stripes = model.team ?? [model.roof.at(-1)];
  const colours = model.colours.map((c, i) => {
    if (!model.roof.includes(i + 1)) return split(c);
    const ratio = light(c) / light(model.colours[model.roof[0] - 1]);
    return stripes.includes(i + 1) ? split(team).map(part => part * Math.max(ratio, 0.85)) : split(0x8a5e34).map(part => part * ratio);
  });
  for (const { x, y, w, h, texels } of quads) {
    for (let j = -1; j <= h; j++) {
      for (let i = -1; i <= w; i++) {
        const [colour, shade] = texels[THREE.MathUtils.clamp(j, 0, h - 1) * w + THREE.MathUtils.clamp(i, 0, w - 1)];
        const [r, g, b] = colours[colour - 1];
        image.data.set([r * shade, g * shade, b * shade, 255], ((y + j) * width + x + i) * 4);
      }
    }
  }
  paint.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  const material = new THREE.MeshLambertMaterial({ map });
  // a second picture holding only the windows, which shines on its own at night
  const dark = document.createElement('canvas');
  dark.width = width;
  dark.height = height;
  const night = dark.getContext('2d');
  night.fillStyle = '#000';
  night.fillRect(0, 0, width, height);
  for (const { x, y, w, texels } of quads) {
    texels.forEach(([colour], i) => {
      if (!model.glow.includes(colour)) return;
      night.fillStyle = '#ffc45c';
      night.fillRect(x + i % w, y + Math.floor(i / w), 1, 1);
    });
  }
  const emissiveMap = new THREE.CanvasTexture(dark);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.magFilter = THREE.NearestFilter;
  Object.assign(material, { emissiveMap, emissiveIntensity: LIGHTS[lightNow].windows ?? 0 });
  material.emissive.set(0xffffff);
  windowMaterials.add(material);
  materials.set(team, material);
  return material;
}


function voxelHouse(built, owner) {
  const material = voxelMaterial(built, owner?.color ?? BLUE), group = new THREE.Group();
  for (const { geometry, base } of built.layers) {
    const layer = new THREE.Mesh(geometry, material);
    layer.position.y = base;
    if (built.layers.length > 1) layer.userData.slice = { built, base };
    group.add(layer);
  }
  return { group };
}
// The chunky house: big blocks and few details, drawn here block by block.
// x runs across, y from the front (0) to the back, z upwards.
function chunkyModel() {
  const k = voxelKit(30, 30, 38), D = 4;                                 // room in front for the doorstep
  const F = (x0, x1, y0, y1, z0, z1, colour) => k.fill(x0, x1, y0 + D, y1 + D, z0, z1, colour);
  F(2, 27, 2, 23, 0, 3, k.stone);                                        // stone foot
  F(2, 27, 2, 23, 4, 17, k.plaster);                                     // walls
  for (const x of [2, 27]) for (const y of [2, 23]) F(x, x + (x < 10 ? 1 : -1), y, y + (y < 10 ? 1 : -1), 4, 17, 7);   // corner posts
  F(2, 27, 2, 3, 16, 17, 7);                                             // beams over the front and back
  F(2, 27, 22, 23, 16, 17, 7);
  k.roof('y', 0, 29, D, 25 + D, 18, 0.55, [2, 27, 2 + D, 23 + D]);       // the same tiled roof as the town hall, gable to the front
  k.pane(13, 16, 2 + D, 21, 24, false);                                  // little window in the gable
  F(20, 23, 14, 17, 18, 35, k.stone);                                    // chimney
  F(19, 24, 13, 18, 36, 36, 9);
  F(20, 23, 14, 17, 37, 37, k.stone);
  k.door(6, 11, 2 + D, 11);                                              // the same arched door and barred windows as the town hall
  k.pane(18, 21, 2 + D, 7, 13, false);
  for (const [x, out] of [[2, -1], [27, 1]]) k.sidePane(x, out, 10 + D, 15 + D, 7, 13);
  return { ...k.done(), shade: 0.78, middle: [15, 13 + D] };
}
let chunky = null;
const createChunky = (x, z, owner) => voxelHouse(chunky ??= buildVoxels(chunkyModel(), 0.1), owner);


// Two looks for a mill, each with turning blades
function millField(group) {
  group.add(...createWheat().group.children);
}


// Where every cotton plant grows: rows north and south of the farmhouse, and more at its sides
const COTTON_PLANTS = (() => {
  const steps = Array.from({ length: 7 }, (_, i) => 2.2 + i * 0.4), across = Array.from({ length: 24 }, (_, i) => -4.6 + i * 0.4);
  const side = Array.from({ length: 7 }, (_, i) => -1.2 + i * 0.4);
  return [
    ...[...steps, ...steps.map(z => -z)].flatMap(z => across.map(x => [x, z])),
    ...[...steps, ...steps.map(x => -x)].flatMap(x => side.map(z => [x, z])),
  ];
})();





function createWall() {
  const group = new THREE.Group();
  const add = (mesh, px, py, pz) => { mesh.position.set(px, py, pz); group.add(mesh); };
  add(box(2, 1.6, 2, 0x9a9a92), 0, 0.8, 0);
  for (const px of [-0.6, 0.6]) {
    for (const pz of [-0.6, 0.6]) add(box(0.6, 0.45, 0.6, 0x7f7f78), px, 1.8, pz);
  }
  return { group };
}

const isBarrier = type => type === 'wall' || type === 'gate';

function createGate() {
  const group = new THREE.Group();
  const add = (mesh, px, py) => { mesh.position.set(px, py, 0); group.add(mesh); };
  for (const px of [-0.82, 0.82]) add(box(0.36, 2.6, 2, 0x8a8a82), px, 1.3);
  add(box(2, 0.5, 2, 0x7f7f78), 0, 2.5);
  const door = box(1.3, 1.8, 0.25, 0x6b4423);
  door.position.y = 0.9;
  group.add(door);
  return { group, door };
}

// The door lifts while one of your people is close
function updateGates(dt) {
  for (const bridge of buildings) {
    for (const leaf of bridge.leaves ?? []) {
      const goal = bridge.raised ? -leaf.userData.side * 1.25 : 0;
      leaf.rotation.z += THREE.MathUtils.clamp(goal - leaf.rotation.z, -dt, dt);
    }
  }
  for (const gate of buildings) {
    if (gate.type !== 'gate' || gate.progress < 1) continue;
    // The whole gate opens together; people up on the wall do not count
    const near = units.some(u => !u.water && !isEnemy(gate, u) && gate.gate.cells.some(c =>
      Math.hypot(u.group.position.x - c.x, u.group.position.z - c.z) < 3));
    gate.open = THREE.MathUtils.clamp((gate.open ?? 0) + (near ? 3 : -3) * dt, 0, 1);
    const { high } = gate.door.userData;
    gate.door.scale.y = 1 - 0.85 * gate.open;
    gate.door.position.y = high - high / 2 * gate.door.scale.y;
  }
}

// Used when a gate replaces a block of wall
function removeBuilding(building) {
  buildings.splice(buildings.indexOf(building), 1);
  groundChanged(building);
  if (building.rope) dropRiders(building);
  scene.remove(building.group, building.foundation);
  clearSite(building);
  if (activeBuilding === building) selectBuilding(null);
  else if (pickedWalls.includes(building)) pickWalls(pickedWalls.filter(w => w !== building));
  const stopped = units.filter(v => v.job === building);
  for (const v of stopped) v.job = null;
  for (const v of units) if (v.queue) v.queue = v.queue.filter(b => b !== building);
  startNextJobs(stopped);
}

// Pull a building down, whether by hand or by a ram
function demolish(building) {
  if (!buildings.includes(building)) return;
  const { owner } = building;
  for (const b of building.gate ? [...building.gate.cells] : [building]) {
    if (b.passengers.length) ejectAll(b);
    for (const v of units) {
      if (v.board === b) v.board = null;
      if (v.farm === b) v.farm = null;
      if (v.target === b) {
        v.target = null;
        v.path = [];
      }
    }
    b.hp = 0;
    removeBuilding(b);
    if (b.healthBar) scene.remove(b.healthBar);
    for (let i = 0; i < 16; i++) {
      puff(b.x + (Math.random() - 0.5) * b.half * 2, Math.random() * 2, b.z + (Math.random() - 0.5) * b.half * 2, 1, 0x8a7a62);
    }
  }
  dressBarriers();
  checkDefeat(owner);
  updateStatus();
}

function damageBuilding(b, amount) {
  if (!amount || !buildings.includes(b)) return;
  b.hp -= amount;
  showHealth(b);
  puff(b.x + (Math.random() - 0.5) * b.half * 2, 1, b.z + b.half, 3, 0x8a7a62);
  if (b.hp <= 0) demolish(b);
}

function showHealth(b) {
  if (!b.healthBar) {
    b.healthBar = createHealthBar(b.tall ? b.tall + 0.8 : b.half + 3.5);
    b.healthBar.position.x = b.x;
    b.healthBar.position.y += heightAt(b.x, b.z);
    b.healthBar.position.z = b.z;
    scene.add(b.healthBar);
  }
  b.healthBar.visible = true;
  setBar(b.healthBar, b.hp / b.maxHp, Math.max(1.6, b.half * 1.4));
}

// Demolishing by hand takes two presses, so one slip costs nothing
let doomed = null;
function askDemolish() {
  if (doomed?.building === activeBuilding && performance.now() < doomed.until) {
    doomed = null;
    issue({ type: 'demolish', building: activeBuilding.id });
    return;
  }
  doomed = { building: activeBuilding, until: performance.now() + 3000 };
  updateStatus();
  setTimeout(updateStatus, 3100);
}

// A ram goes for a building
function siege(list, building) {
  for (const v of list) Object.assign(v, { auto: false, board: null, job: null, gather: null, farm: null, queue: [], target: building, repath: 0 });
}

// A building made from a list of boxes: [width, height, depth, colour, x, y, z]
function fromBoxes(parts) {
  const group = new THREE.Group();
  for (const [w, h, d, color, px, py, pz] of parts) {
    const mesh = box(w, h, d, color);
    mesh.position.set(px, py, pz);
    group.add(mesh);
  }
  return { group };
}

const posts = (dx, dz, height, color) => [-dx, dx].flatMap(px => [-dz, dz].map(pz =>
  [0.2, height, 0.2, color, px, height / 2, pz]));



// Which way the mountain is from a mine here, or nothing: it takes a wide face with a deep mountain behind it
const BIG_MOUNTAIN = 30;               // squares of rock joined together: an average mountain, not a few boulders
function bigMountain(x, z) {
  const cell = v => Math.floor((v + MAP_SIZE / 2) / BLOCK);
  const seen = new Set(), todo = [[cell(x), cell(z)]];
  while (todo.length && seen.size < BIG_MOUNTAIN) {
    const [cx, cz] = todo.pop(), key = cz * LAND_CELLS + cx;
    if (cx < 0 || cz < 0 || cx >= LAND_CELLS || cz >= LAND_CELLS || seen.has(key) || landGrid[key] !== ROCK) continue;
    seen.add(key);
    todo.push([cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]);
  }
  return seen.size >= BIG_MOUNTAIN;
}
function mineFacing(x, z) {
  const half = BUILDINGS.mine.size / 2;
  return [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([dx, dz]) =>
    [1, 3, 5].every(d => landAt(x + dx * (half + d), z + dz * (half + d)) === ROCK) && bigMountain(x + dx * (half + 3), z + dz * (half + 3)) &&
    [-1.5, 1.5].every(s => landAt(x + dx * (half + 0.5) + dz * s, z + dz * (half + 0.5) + dx * s) === ROCK));
}

// Where people come out: in front of the door for a mine, south of anything else
function doorSpot(b, i = 2) {
  const [dx, dz] = b.facing ?? [0, -1], along = (i % 5 - 2) * 0.9, out = b.half + 1 + Math.floor(i / 5);
  return new THREE.Vector2(b.x - dx * out - dz * along, b.z - dz * out + dx * along);
}

// Those inside dig: iron, and gold at half the pace. The workings burn wood for props, and stop without it.
const MINE_WOOD = 0.1, MINE_WOOD_BRACED = 0.05;     // wood per second for each villager digging
const mineWood = owner => (owner.upgrades.has('mineBraces') ? MINE_WOOD_BRACED : MINE_WOOD) * waitLeft();   // cheaper in a swift game
const mineStalled = b => !unlimited && b.owner.stock.wood < 1;
function updateMine(b, dt) {
  if (b.owner.out || !b.passengers.length || mineStalled(b)) return;
  if (!unlimited) {
    b.burn = (b.burn ?? 0) + b.passengers.length * mineWood(b.owner) * dt;
    const burnt = Math.floor(b.burn);
    if (burnt) {
      b.burn -= burnt;
      b.owner.stock.wood = Math.max(0, b.owner.stock.wood - burnt);
      if (b.owner === me) showStock();
    }
  }
  const dug = b.passengers.length * MINE_RATE * gatherPace() * dt;
  b.ore = (b.ore ?? 0) + dug;                 // iron
  b.goldOre = (b.goldOre ?? 0) + dug / 2;     // gold at half the pace
  const iron = Math.floor(b.ore), gold = Math.floor(b.goldOre);
  if (!iron && !gold) return;
  b.ore -= iron; b.goldOre -= gold;
  b.owner.stock.metal += iron;
  b.owner.stock.gold += gold;
  b.made = (b.made ?? 0) + iron + gold;
  if (b.owner === me) showStock();
}








// Where a bridge across this part of the river sits, and how long it is
function bridgeSpan(z) {
  const [min, max] = riverSpan(z - BRIDGE_WIDTH / 2, z + BRIDGE_WIDTH / 2);
  return { x: (min + max) / 2, length: max - min + RIVER_HALF * 2 + 1 };
}

// Bridges are made of pieces two units long, each drawn once for its length
const DECK = Math.round((BRIDGE_WIDTH - 0.4) * 10);
// A stretch of plank deck with a railing down both sides
function deckModel(long, last) {
  const wide = DECK + 2, k = voxelKit(long, wide, 12);
  for (let x = 0; x < long; x++) {
    for (let y = 1; y < wide - 1; y++) k.put(x, y, 1, x % 3 === 2 ? 22 : k.luck(x / 3 | 0, y >> 3, 23) < 35 ? 13 : 12);
    for (const y of [1, 9, wide - 10, wide - 2]) k.put(x, y, 0, 27);
    for (const y of [0, wide - 2]) k.fill(x, x, y, y + 1, 8, 8, 7);
  }
  for (const x of last ? [0, long - 2] : [0, 10]) {
    if (x + 1 >= long) continue;
    for (const y of [0, wide - 2]) {
      k.fill(x, x + 1, y, y + 1, 0, 9, 27);
      k.fill(x, x + 1, y, y + 1, 10, 10, x === 0 && !last ? 28 : 1);
    }
  }
  return k.done();
}
function towerModel() {
  const k = voxelKit(8, 6, 28);
  k.fill(1, 6, 1, 4, 0, 21, k.stone);
  k.fill(0, 7, 0, 5, 0, 2, k.stone);
  k.fill(0, 7, 0, 5, 18, 19, 1);
  k.fill(0, 7, 0, 5, 22, 23, 10);
  for (const x of [0, 6]) for (const y of [0, 4]) k.fill(x, x + 1, y, y + 1, 24, 26, k.stone);
  return k.done();
}
function leafModel(long, side) {
  const wide = Math.round((BRIDGE_WIDTH - 0.8) * 10), k = voxelKit(long, wide, 3);
  k.fill(0, long - 1, 0, wide - 1, 0, 1, (x, y) => x % 3 === 2 ? 22 : (y >> 3) % 2 ? 13 : 12);
  const tip = side > 0 ? 1 : long - 4;                                  // the iron band at the free end
  k.fill(tip, tip + 2, 0, wide - 1, 0, 2, 18);
  return k.done();
}
const bridgePiece = (key, make, owner, x, y, z) => {
  const pieces = voxelHouse(wallShape(key, make, 1), owner).group.children;
  for (const piece of pieces) piece.position.add(new THREE.Vector3(x, y, z));
  return pieces;
};

function createBridge(x, z, owner = me) {
  const rope = ropeAt(x, z);
  if (rope) return createRopeBridge(rope, owner);
  const { length } = bridgeAxis(x, z) === 'v' ? streamSpanAt(x, z) ?? { length: 8 } : bridgeSpan(z);
  if (owner.upgrades.has('drawbridge')) return createDrawbridge(length, owner);
  const group = new THREE.Group(), total = Math.round(length * 10);
  for (let from = 0; from < total; from += 20) {
    const long = Math.min(20, total - from), last = from + long >= total;
    group.add(...bridgePiece(`deck ${long} ${last}`, () => deckModel(long, last), owner, -length / 2 + (from + long / 2) / 10, 0.03, 0));
  }
  return { group };
}

// Planks with gaps hang in a curve from rope rails, between log posts on the cliff tops at each end.
// The model runs along x, the middle of the ravine at 0; its cubes are a quarter unit.
const ROPE_WOOD = [0xa87a45, 0x9a6b3a, 0xb58650, 0x8a5e30], ROPE_LOG = [0x6a4526, 0x5e3f22, 0x74502c], ROPE_CORD = [0xc9b27a, 0xbfa56a];
const ropeMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
function createRopeBridge(rope, owner = me) {
  const group = new THREE.Group(), Q = 0.25, W = 12, V0 = -6;
  const half = Math.round(rope.span * 2), UA = -half, UB = half, UL = UA - 8, UR = UB + 8;
  const DT = Math.round(rope.top * 4) + 1, cap = new THREE.Color(owner.color).getHex();      // DT: the top of the planks, a cube over the cliff top
  const wood = (k, s) => ROPE_WOOD[Math.floor(hash(k, s, 6) * ROPE_WOOD.length)], log = (a, b) => ROPE_LOG[Math.floor(hash(a, b, 7) * ROPE_LOG.length)];
  const piece = make => group.add(new THREE.Mesh(voxelShape(make, Q), ropeMaterial));
  const post = e => piece(set => {
    for (const v of [-1, W - 2]) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      for (let w = DT; w < DT + 13; w++) set(e + a, w, V0 + v + b, log(e + a, w));
      set(e + a, DT + 13, V0 + v + b, a === 1 && b === 1 ? cap : wood(a, b));
    }
    for (let v = -1; v < W + 1; v++) { set(e + 1, DT + 10, V0 + v, log(e, v)); set(e + 1, DT + 11, V0 + v, log(e, v + 9)); }
  });
  const deck = (u0, u1) => piece(set => {
    for (let u = u0; u < u1; u++) {
      const gap = u >= UA && u < UB, t = gap ? (u - UA + 0.5) / (UB - UA) : 0;
      const dw = DT - (gap ? Math.round(7 * 4 * t * (1 - t)) : 0), hand = dw + 7, plank = Math.floor((u - UL) / 4);
      if (!(gap && (u - UL) % 4 === 3)) for (let v = 0; v < W; v++) for (let w = dw - 2; w < dw; w++) set(u, w, V0 + v, wood(plank, v >> 2));
      for (const v of [1, W - 2]) set(u, dw - 3, V0 + v, ROPE_CORD[0]);                            // the ropes under the planks
      for (const v of [0, W - 1]) {
        set(u, hand, V0 + v, ROPE_CORD[1]);                                                       // the hand ropes
        if ((u - UL) % 4 === 1) for (let w = dw; w < hand; w++) set(u, w, V0 + v, ROPE_CORD[0]);
      }
    }
  });
  post(UL + 1);                       // built from one end to the other
  for (let u = UL; u < UR; u += 8) deck(u, Math.min(u + 8, UR));
  post(UR - 4);
  return { group };
}

// Two halves that tip up from stone towers on each bank
function createDrawbridge(length, owner = me) {
  const group = new THREE.Group();
  const long = Math.round(length * 5);
  const leaves = [-1, 1].map(side => {
    for (const pz of [-1.9, 1.9]) group.add(...bridgePiece('tower', towerModel, owner, side * length / 2, 0, pz));
    const leaf = new THREE.Group();
    leaf.position.set(side * length / 2, 0.14, 0);
    leaf.add(...bridgePiece(`leaf ${long} ${side}`, () => leafModel(long, side), owner, -side * length / 4, -0.08, 0));
    leaf.userData.side = side;
    group.add(leaf);
    return leaf;
  });
  return { group, leaves };
}

function toggleBridge(bridge) {
  const half = bridge.vertical ? bridge.span / 2 : bridgeSpan(bridge.z).length / 2;
  const onDeck = units.concat(bears).some(u => !u.water && (bridge.vertical
    ? Math.abs(u.group.position.x - bridge.x) <= BRIDGE_WIDTH / 2 && Math.abs(u.group.position.z - bridge.z) <= half
    : Math.abs(u.group.position.z - bridge.z) <= BRIDGE_WIDTH / 2 && Math.abs(u.group.position.x - bridge.x) <= half));
  if (!bridge.raised && onDeck) return tell(bridge.owner, 'Someone is on the bridge');
  if (!bridge.vertical && bridge.raised && units.some(u => u.water && Math.abs(u.group.position.z - bridge.z) <= BRIDGE_WIDTH / 2 + 1)) return tell(bridge.owner, 'A boat is under the bridge');
  bridge.raised = !bridge.raised;
  groundChanged(bridge);
  for (const v of [...units, ...bears]) if (v.path.length) reroute(v, v.path.at(-1).clone());
  tell(bridge.owner, bridge.raised ? 'Bridge raised' : 'Bridge lowered');
}

// Extra touches, as [width, height, depth, colour, x, y, z]
const GLASS = 0x3b5a7a, TIMBER = 0x5c3d22, STONE = 0x8a8078;
const panes = (xs, y, z) => xs.map(x => [0.5, 0.5, 0.08, GLASS, x, y, z]);
const crate = (x, y, z) => [0.6, 0.6, 0.6, 0xa87d4a, x, y, z];
const DETAILS = {
  barracks: [...panes([-1.7, 1.7], 1.1, 0.94), [5.2, 0.3, 0.3, STONE, 0, 0.15, 0.95],
    ...[-2, -1, 0, 1, 2].map(x => [0.45, 0.35, 0.45, 0x8a8f99, x, 2.45, -0.8])],
  dock: [crate(1.3, 0.7, 1.4), crate(0.55, 0.7, 1.5), [0.55, 0.75, 0.55, 0x8b5a2b, -1.4, 0.78, 1.4]],
  lumberCamp: [[0.7, 0.45, 0.7, 0x8a5a2b, 1.05, 0.22, 1.05], [0.08, 0.7, 0.08, TIMBER, 1.05, 0.75, 1.05],
    [0.1, 0.25, 0.35, 0xcfd6dd, 1.05, 1, 1.15], [1.6, 0.2, 1.6, 0x27582f, 0, 1.8, 0]],
  miningCamp: [[0.3, 0.3, 0.12, 0x222428, -0.95, 0.15, 0.7], [0.3, 0.3, 0.12, 0x222428, 0.15, 0.15, 0.7],
    [0.4, 0.3, 0.4, 0xf2c230, 0.8, 0.65, 0.5], [1.6, 0.2, 1.6, 0x55555e, 0, 1.8, 0]],
  market: [crate(-1.55, 0.5, 1.6), [0.5, 0.7, 0.5, 0x8b5a2b, 1.55, 0.55, 1.6], [0.12, 0.9, 0.12, TIMBER, 0, 2.5, 0],
    [0.6, 0.35, 0.08, 0xf2c230, 0.3, 2.75, 0]],
  stable: [[5.3, 0.2, 0.5, 0x44302a, 0, 2.4, -1.1], ...panes([-2, 2], 1.3, 0.22),
    [0.6, 0.45, 0.5, 0xd9c14a, -1.6, 0.22, 1.5], [1, 0.3, 0.45, TIMBER, 0, 0.3, 1.8]],
  workshop: [...panes([-1.8, 1.8], 1.3, 0.62), [0.6, 1, 0.6, 0x555555, -1.7, 2.8, -1.4],
    [2.1, 0.18, 0.18, TIMBER, 0, 1.55, 0.68], crate(-0.9, 0.3, 1.8)],
  blacksmith: [[0.8, 1.1, 0.1, 0x2b1b10, -0.9, 0.55, 1.22], [0.6, 0.45, 0.08, 0xff9a2e, 0.35, 0.8, 1.22],
    [0.6, 0.5, 0.6, TIMBER, 1.55, 0.25, 0.7], [0.45, 0.1, 0.45, 0x6fb7d8, 1.55, 0.52, 0.7]],
  tower: [[1.9, 0.5, 1.9, 0x7f7f78, 0, 0.25, 0], [0.3, 0.6, 0.08, 0x222428, 0, 2.4, 0.82],
    [0.6, 0.9, 0.1, TIMBER, 0, 0.95, 0.82], [0.08, 0.9, 0.08, 0xdddddd, 0, 5.35, 0], [0.55, 0.3, 0.05, 0x2a6bd4, 0.3, 5.6, 0]],
  healer: [...panes([-0.95, 0.95], 0.9, 1.52), [2, 0.45, 2, 0x35785a, 0, 2.15, -0.3],
    [0.35, 0.3, 0.35, 0x2f7d32, -1.3, 0.15, 1.75], [0.35, 0.3, 0.35, 0x2f7d32, 1.3, 0.15, 1.75]],
};

function decorate(group, type) {
  for (const [w, h, d, color, x, y, z] of DETAILS[type] ?? []) {
    const mesh = box(w, h, d, color);
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
}

