'use strict';
// ---------- The frontier ----------
// Round the heartland lie dark squares. Nothing is there until a Discoverer charts one:
// only then is its land made, from the game's seed, so friends can make the very same land.
// The four quarters are mirror images, so no start gets luckier.
const CHART_REACH = 10;
let frontierSeed = 1;
const charted = new Map();       // square -> a bit for each team that has charted it
const grown = new Map();         // square -> its land: a group with a ground of its own
const toPaint = [];              // squares waiting for their ground to be painted
const newToMe = new Set();       // squares already shown on this screen
const veiled = new Map();        // square being uncovered on this screen -> how far along
let chartings = [];              // [square, progress, team] of every survey under way

// A square is named by where it is, so there is no end to them
const squareId = (gx, gz) => (gx + 1000) * 2000 + gz + 1000;
const squareGrid = i => [Math.floor(i / 2000) - 1000, i % 2000 - 1000];
const inHeart = (x, z) => Math.abs(x) <= HEART / 2 && Math.abs(z) <= HEART / 2;
const regionAt = (x, z) => inHeart(x, z) ? -1 : squareId(Math.floor(x / CHART), Math.floor(z / CHART));
const regionBox = i => {
  const [gx, gz] = squareGrid(i), x0 = gx * CHART, z0 = gz * CHART;
  return { x0, z0, x1: x0 + CHART, z1: z0 + CHART, x: x0 + CHART / 2, z: z0 + CHART / 2 };
};
const isOpen = (i, team) => i < 0 || (typeof team === 'number' ? Boolean(charted.get(i) & (1 << team)) : charted.has(i));
// May this side (a team, or bears, or anyone) go here?
const opened = (x, z, side) => isOpen(regionAt(x, z), side);
const beside = i => {
  const { x, z } = regionBox(i);
  return [[CHART, 0], [-CHART, 0], [0, CHART], [0, -CHART]].map(([dx, dz]) => regionAt(x + dx, z + dz));
};

// A stream of numbers that comes out the same on every screen
function stream(a, b, salt) {
  let state = (frontierSeed ^ Math.imul(a + 7919, 374761393) ^ Math.imul(b + 104729, 668265263) ^ Math.imul(salt + 1, 1274126177)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The world is only as wide as has been explored, plus a square to click into
const catcher = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
catcher.rotation.x = -Math.PI / 2;
catcher.updateMatrixWorld();
function sizeCatcher() {
  catcher.geometry.dispose();
  catcher.geometry = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE);
}

function growWorld() {
  footing = null;
  const land = landGrid, oldLand = LAND_CELLS, fog = fogPixels, oldFog = FOG_CELLS;
  MAP_SIZE += 2 * CHART;
  LAND_CELLS = MAP_SIZE / BLOCK;
  landGrid = new Uint8Array(LAND_CELLS * LAND_CELLS);
  const landShift = CHART / BLOCK;
  for (let z = 0; z < oldLand; z++) {
    landGrid.set(land.subarray(z * oldLand, (z + 1) * oldLand), (z + landShift) * LAND_CELLS + landShift);
  }
  makeFog();
  const fogShift = CHART / FOG_CELL;
  for (let z = 0; z < oldFog; z++) {
    fogPixels.set(fog.subarray(z * oldFog * 4, (z + 1) * oldFog * 4), ((z + fogShift) * FOG_CELLS + fogShift) * 4);
  }
  sizeCatcher();
  navGrids = {};
}

function ensureWorld() {
  for (const i of charted.keys()) {
    const { x0, z0, x1, z1 } = regionBox(i);
    while (MAP_SIZE / 2 < Math.max(-x0, x1, -z0, z1) + CHART) growWorld();
  }
}

const KINDS = ['woods', 'gold', 'ruins', 'highland', 'lake'];
// What a square holds depends only on how far out it is in each direction
function regionPlan(i) {
  const box = regionBox(i), ax = Math.abs(box.x), az = Math.abs(box.z);
  const inner = [];
  for (let x = box.x0 + 6; x < box.x1 - 4; x += 4) for (let z = box.z0 + 6; z < box.z1 - 4; z += 4) inner.push({ x, z });
  const ring = Math.ceil((Math.max(ax, az) + CHART / 2 - HEART / 2) / CHART);
  const a = Math.floor(ax / CHART), b = Math.floor(az / CHART);
  return { box, inner, a, b, sx: Math.sign(box.x), sz: Math.sign(box.z), ring: Math.min(ring, 4),
    kind: (kind => kind === 'ruins' && stream(a, b, 7)() < 0.5 ? 'woods' : kind)(KINDS[Math.floor(stream(a, b, 0)() * KINDS.length)]) };
}
const dryHere = (x, z) => shore(x, z) > 3 && roadGap(x, z) > 4;

// Minutes of work: two next to the starting land, one more for every square further out
const chartTime = i => 60 * (1 + regionPlan(i).ring);

// Has this screen actually seen the open land along one side of a square?
function borderSeen(i) {
  if (i < 0 || isOpen(i, me.team)) return false;
  const { x, z } = regionBox(i), out = CHART / 2 + 1;
  return beside(i).some((n, side) => {
    if (!isOpen(n, me.team)) return false;
    if (!fogActive()) return true;
    const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][side];
    for (let along = 1 - CHART / 2; along < CHART / 2; along += 2) {
      if (fogPixels[fogIndex(x + dx * out + dz * along, z + dz * out + dx * along)] !== FOG_DARK) return true;
    }
    return false;
  });
}

// Let a square under survey show through bit by bit, starting from the side we come from
function veil(i, progress) {
  const box = regionBox(i);
  const sides = beside(i).map((n, side) => isOpen(n, me.team) ? side : -1).filter(side => side >= 0);
  const cells = [];
  for (let x = box.x0 + 1; x < box.x1; x += 2) {
    for (let z = box.z0 + 1; z < box.z1; z += 2) {
      const gap = [box.x1 - x, x - box.x0, box.z1 - z, z - box.z0];
      cells.push({ x, z, gap: sides.length ? Math.min(...sides.map(side => gap[side])) : 0 });
    }
  }
  const far = Math.max(...cells.map(c => c.gap), 1);
  for (const { x, z, gap } of cells) {
    const order = gap / far * 0.7 + hash(x, z, 71) * 0.3;
    const shown = THREE.MathUtils.clamp((progress * 1.25 - order) / 0.25, 0, 1);
    const at = fogIndex(x, z);
    fogPixels[at + 1] = Math.round(255 * (1 - shown));
    if (shown > 0 && fogPixels[at] < FOG_DIM) fogPixels[at] = FOG_DIM;
  }
  fogTexture.needsUpdate = true;
}
function unveil(i) {
  const box = regionBox(i);
  for (let x = box.x0 + 1; x < box.x1; x += 2) {
    for (let z = box.z0 + 1; z < box.z1; z += 2) fogPixels[fogIndex(x, z) + 1] = 0;
  }
  fogTexture.needsUpdate = true;
}
// Is this spot of a square under survey already uncovered?
const uncovered = (x, z) => veiled.has(regionAt(x, z)) && fogPixels[fogIndex(x, z) + 1] < 128;

// Rock, water and hills
function growLand(i) {
  const { box, inner, a, b, sx, sz, kind } = regionPlan(i);
  const roll = stream(a, b, 1);
  const blob = (type, at, radius) => {
    for (let x = Math.floor((at.x - radius * 1.4) / BLOCK) * BLOCK + 1; x < at.x + radius * 1.4; x += BLOCK) {
      for (let z = Math.floor((at.z - radius * 1.4) / BLOCK) * BLOCK + 1; z < at.z + radius * 1.4; z += BLOCK) {
        const wavy = radius * (0.7 + noise(Math.abs(x), Math.abs(z), 5, 90) * 0.6);
        if (Math.hypot(x - at.x, z - at.z) > wavy || regionAt(x, z) !== i || !dryHere(x, z)) continue;
        const cell = v => Math.floor((v + MAP_SIZE / 2) / BLOCK);
        landGrid[cell(z) * LAND_CELLS + cell(x)] = type;
      }
    }
  };
  if (HILLS_ON && kind === 'highland' && shore(box.x, box.z) > 16 && roadGap(box.x, box.z) > 14) {
    hills.push({ area: i, x: box.x, z: box.z, sx, sz, flat: 4.5, slope: 7, p: roll() * 6, q: roll() * 6 });
  }
  if (kind === 'lake') blob(LAKE, { x: box.x + sx * (roll() * 8 - 4), z: box.z + sz * (roll() * 8 - 4) }, 8);
  // the pick is mirrored too, so the four sides match
  const mirrored = () => {
    const spot = inner[Math.floor(roll() * inner.length)];
    return { x: box.x + sx * (spot.x - box.x), z: box.z + sz * (spot.z - box.z) };
  };
  const rocks = kind === 'highland' ? 3 : 1;
  for (let n = 0; n < rocks; n++) blob(ROCK, mirrored(), 2 + roll() * 2);
}

// Trees, gold, berries, ruins and bears. Only the host makes these.
function growThings(i) {
  const { box, a, b, sx, sz, ring, kind } = regionPlan(i);
  const roll = stream(a, b, 2);
  const inside = (x, z) => regionAt(x, z) === i;
  const near = nodes.filter(n => Math.abs(n.x - box.x) < CHART && Math.abs(n.z - box.z) < CHART);
  const free = (x, z, gap = 1.6) => inside(x, z) && !rough(x, z, 1) && dryHere(x, z) && near.every(n => Math.hypot(n.x - x, n.z - z) > gap);
  const add = (type, x, z) => { if (type !== 'wood' && heightAt(x, z) > 0.3) return; createNode(type, x, z); near.push(nodes.at(-1)); };
  const any = () => ({ x: box.x + sx * (roll() * 28 - 14), z: box.z + sz * (roll() * 28 - 14) });
  const patch = (type, offsets) => {
    const { x, z } = any();
    for (const [dx, dz] of offsets) if (free(x + sx * dx, z + sz * dz, 0.9)) add(type, x + sx * dx, z + sz * dz);
  };
  if (kind === 'ruins') {
    for (let tries = 0; tries < 30; tries++) {
      const { x, z } = any();
      if (!free(x, z, 4) || !level(x, z, 2)) continue;
      createSite('ruin', x, z).reward = Math.floor(roll() * REWARDS.length);
      for (let n = 0; n < 1 + Math.min(ring, 2); n++) {
        const bx = x + (roll() - 0.5) * 10, bz = z + (roll() - 0.5) * 10;
        if (inside(bx, bz) && !rough(bx, bz, 1)) createBear(bx, bz);
      }
      break;
    }
  }
  if (kind === 'highland') {
    for (const [kind, shift] of [['gold', -ORE_APART], ['metal', ORE_APART]]) {
      for (const [dx, dz] of ORE_PILE) {
        const x = box.x + sx * (shift + dx), z = box.z + sz * dz;
        if (free(x, z, 2.2)) add(kind, x, z);
      }
    }
    if (ring > 1) createBear(box.x + sx * 3, box.z + sz * 3);
  }
  for (let n = 0; n < (kind === 'gold' ? 2 : 0) + ring - 1; n++) {
    const { x, z } = any();
    const rich = roll() < 0.4;                                                   // gold is rare
    for (const [ore, shift] of [['gold', -ORE_APART], ['metal', ORE_APART]]) {
      for (const [dx, dz] of ORE_PILE) {
        const px = x + sx * (shift + dx), pz = z + sz * dz;
        if ((ore === 'metal' || rich) && free(px, pz, 2.2)) add(ore, px, pz);
      }
    }
  }
  if (kind === 'woods' || kind === 'lake') patch('food', BERRY_PATCH);
  for (let clump = 0; clump < (kind === 'woods' ? 6 : 2); clump++) {
    const { x, z } = any(), rx = 4 + roll() * 4, rz = 3 + roll() * 4;
    for (let gx = -rx; gx <= rx; gx += 2.1) {
      for (let gz = -rz; gz <= rz; gz += 2.1) {
        const r = Math.hypot(gx / rx, gz / rz), edge = 0.85 + (hash(Math.round(x + gx), Math.round(z + gz), 98) - 0.5) * 0.5;
        if (r > edge || roll() > Math.min(1, (edge - r) * 3 + 0.35)) continue;
        const tx = x + sx * gx + (roll() - 0.5), tz = z + sz * gz + (roll() - 0.5);
        if (free(tx, tz, 1.7)) add('wood', tx, tz);
      }
    }
  }
}

// Make a square's ground and land, and on the host what stands on it
function growRegion(i, host) {
  footing = null;
  if (grown.has(i)) return;
  const box = regionBox(i), canvas = document.createElement('canvas');
  canvas.width = canvas.height = CHART / PIXEL;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CHART, CHART), new THREE.MeshLambertMaterial({ map: texture, userData: { season: 'ground' } }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(box.x, 0, box.z);
  group.add(floor);
  scene.add(group);
  const area = { id: i, group, canvas, texture,
    hillMaterial: new THREE.MeshLambertMaterial({ map: texture, vertexColors: true }) };
  grown.set(i, area);
  growLand(i);
  drawLand(box, group, area);
  // the river runs on through
  const before = riverMeshes.length;
  drawRiver(box.z0, box.z1, 0.03, 0x2f7fc1, box);
  for (const mesh of riverMeshes.splice(before)) group.add(mesh);
  if (host) growThings(i);
  toPaint.push(i);
}

function chartRegion(i, team) {
  if (i < 0) return;                             // the starting land needs no discovering
  const first = !charted.get(i);
  charted.set(i, charted.get(i) | (1 << team));
  ensureWorld();
  growRegion(i, true);
  navGrids = {};
  if (first && !guest && Math.random() < 0.1) placeRelic(i);       // one far square in ten holds a relic
}

function resetFrontier() {
  frontierSeed = 1 + Math.floor(Math.random() * 1e9);
  for (const area of grown.values()) {
    discard(area.group);
    scene.remove(area.group);
    area.texture.dispose();
  }
  charted.clear();
  grown.clear();
  newToMe.clear();
  veiled.clear();
  toPaint.length = 0;
  chartings = [];
  for (const mesh of [...bars.values(), ...peeks.values()]) scene.remove(mesh);
  bars.clear();
  peeks.clear();
}

// The centres of a square's 4 x 4 blocks
function areaSpots(i) {
  const { x0, z0 } = regionBox(i), spots = [];
  for (let x = x0 + 2; x < x0 + CHART; x += 4) for (let z = z0 + 2; z < z0 + CHART; z += 4) spots.push({ x, z });
  return spots;
}

// A Discoverer told to go into the dark walks to the edge of that square and surveys it
function startChart(player, hero, at) {
  const region = regionAt(at.x, at.z), pos = hero.group.position;
  let best = null, score = Infinity;
  for (const cell of areaSpots(region)) {
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const x = cell.x + dx, z = cell.z + dz;
      if (!onMap(x, z) || !opened(x, z, player.team)) continue;
      const value = Math.hypot(x - at.x, z - at.z) + Math.hypot(x - pos.x, z - pos.z) * 0.5 + (rough(x, z, 1) || !dry(x, z, 0.5) ? 500 : 0);
      if (value < score) best = { x, z }, score = value;
    }
  }
  if (!best) {
    tell(player, 'Too far: open the land next to it first');
    return moveUnits([hero], at);
  }
  moveUnits([hero], best);
  hero.chart = { region, t: 0 };
  tell(player, `Discovering this land takes ${chartTime(region) / 60} minutes`);
}

// Run by the host
function updateCharting(dt) {
  chartings = [];
  for (const hero of units) {
    const chart = hero.chart;
    if (!chart) continue;
    const team = hero.owner.team;
    if (isOpen(chart.region, team)) { hero.chart = null; continue; }
    if (hero.path.length) continue;
    const { x, z } = hero.group.position;
    if (!areaSpots(chart.region).some(c => Math.hypot(c.x - x, c.z - z) <= CHART_REACH)) {
      tell(hero.owner, 'The Discoverer cannot reach that edge');
      hero.chart = null;
      continue;
    }
    if (!grown.has(chart.region)) {      // make it now, so that it can be uncovered bit by bit
      growRegion(chart.region, true);
      navGrids = {};
    }
    chart.t += dt;
    const time = chartTime(chart.region);
    if (chart.t >= time) {
      hero.chart = null;
      chartRegion(chart.region, team);
      for (const p of players) if (p.team === team) tell(p, 'New land discovered!');
    } else chartings.push([chart.region, round(chart.t / time), team]);
  }
}

// For testing speed: open every square that touches what this team already has
function openRing() {
  if (guest) return;
  const t0 = performance.now(), found = new Set(), half = MAP_SIZE / 2;
  for (let x = -half + CHART / 2; x < half; x += CHART) {
    for (let z = -half + CHART / 2; z < half; z += CHART) {
      const i = regionAt(x, z);
      if (!isOpen(i, me.team) && beside(i).some(n => isOpen(n, me.team))) found.add(i);
    }
  }
  for (const i of found) chartRegion(i, me.team);
  showMessage(`Opened ${found.size} squares in ${Math.round(performance.now() - t0)} ms`);
}

// ---------- The dark, on each screen ----------
const bars = new Map(), peeks = new Map();       // square -> progress bar, faint look
const peekShape = new THREE.PlaneGeometry(CHART, CHART).rotateX(-Math.PI / 2);
const darkPoint = new THREE.Vector3(), darkRay = new THREE.Raycaster();

// The square under the mouse while the Discoverer is selected, if it can be surveyed from here
function pointedArea() {
  if (!mouse || !units.some(u => u.selected && u.type === 'discoverer' && u.owner === me)) return -1;
  darkRay.setFromCamera(new THREE.Vector2(mouse.clientX / innerWidth * 2 - 1, 1 - mouse.clientY / innerHeight * 2), camera);
  if (!darkRay.ray.intersectPlane(flatGround, darkPoint) || !onMap(darkPoint.x, darkPoint.z)) return -1;
  const i = regionAt(darkPoint.x, darkPoint.z);
  return borderSeen(i) ? i : -1;
}

// Run by every screen
function showFrontier() {
  let repaint = false;
  while (toPaint.length) {
    const i = toPaint.shift(), area = grown.get(i);
    paintGround(regionBox(i), area.canvas, area.texture);
    const before = scenery.length;
    scatterScenery(regionBox(i), i);
    for (const { mesh } of scenery.slice(before)) area.group.add(mesh);
    repaint = true;
  }
  const surveys = new Map(chartings.filter(([, , team]) => team === me.team).map(([i, progress]) => [i, progress]));
  for (const i of veiled.keys()) {
    if (surveys.has(i) && !isOpen(i, me.team)) continue;
    unveil(i);
    veiled.delete(i);
  }
  for (const [i, progress] of surveys) {
    if (veiled.get(i) === progress || !grown.has(i) || isOpen(i, me.team)) continue;
    veiled.set(i, progress);
    veil(i, progress);
  }
  for (const [i, area] of grown) area.group.visible = me.out || isOpen(i, me.team) || veiled.has(i);
  for (const i of charted.keys()) {
    if (newToMe.has(i) || !isOpen(i, me.team)) continue;
    newToMe.add(i);
    repaint = true;
    // what the Discoverer charted is on the map from now on, even where nobody stands
    for (const c of areaSpots(i)) {
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const at = fogIndex(c.x + dx, c.z + dz);
        if (fogPixels[at] === FOG_DARK) fogPixels[at] = FOG_DIM;
      }
    }
    fogTexture.needsUpdate = true;
  }
  if (repaint) paintMapLand();

  const pointed = pointedArea();
  const faint = new Map(pointed >= 0 && !surveys.has(pointed) ? [[pointed, 0.25]] : []);
  for (const [i, mesh] of peeks) mesh.visible = faint.has(i);
  for (const [i, strength] of faint) {
    let mesh = peeks.get(i);
    if (!mesh) {
      const material = new THREE.MeshBasicMaterial({ color: 0x3d5a2e, transparent: true, depthWrite: false });
      material.onBeforeCompile = () => {};               // the fog of war must not black it out
      material.customProgramCacheKey = () => 'peek';
      mesh = new THREE.Mesh(peekShape, material);
      const box = regionBox(i);
      mesh.position.set(box.x, 0.05, box.z);
      scene.add(mesh);
      peeks.set(i, mesh);
    }
    mesh.visible = true;
    mesh.material.opacity = strength;
  }
  for (const [i, bar] of bars) bar.visible = surveys.has(i);
  for (const [i, progress] of surveys) {
    let bar = bars.get(i);
    if (!bar) {
      bar = createHealthBar(4);
      const box = regionBox(i);
      bar.position.set(box.x, 4, box.z);
      scene.add(bar);
      bars.set(i, bar);
    }
    bar.visible = true;
    setBar(bar, progress, 8);
    bar.fill.material.color.set(0xffd23c);
  }
}

// What a friend needs to make the same frontier
const frontierEntry = () => [frontierSeed, [...charted], chartings];
function applyFrontier([seed, squares, surveys]) {
  frontierSeed = seed;
  for (const [i, teams] of squares) charted.set(i, teams);
  chartings = surveys;
  ensureWorld();
  for (const [i] of squares) growRegion(i, false);
  for (const [i] of surveys) growRegion(i, false);
}

// ---------- Performance meter (backslash hides it) ----------
const meter = document.createElement('div');
meter.style.cssText = 'position:fixed;left:10px;top:92px;z-index:5;background:rgba(0,0,0,.75);color:#fff;font:12px monospace;padding:6px 8px;border-radius:4px;white-space:pre;display:none';
const meterText = document.createElement('div'), ringButton = document.createElement('button');
ringButton.textContent = 'Open a ring (test)';
ringButton.style.cssText = 'margin-top:6px;font:12px monospace;cursor:pointer';
ringButton.onclick = () => { openRing(); ringButton.blur(); };
meter.append(meterText, ringButton);
document.body.appendChild(meter);
let showTimings = true, meterHidden = false, meterFrame = 0, frames = 0, slowest = 0, meterSince = 0, pathMapMs = 0;
addEventListener('keydown', e => {
  if (e.code === 'Backslash' && e.target.tagName !== 'INPUT') meterHidden = !meterHidden;
  if (e.code === 'KeyT' && e.shiftKey && e.target.tagName !== 'INPUT') showTimings = !showTimings;
});
function showMeter() {
  const now = performance.now();
  if (meterFrame) slowest = Math.max(slowest, now - meterFrame);
  meterFrame = now;
  frames++;
  meter.style.display = meterHidden ? 'none' : 'block';
  if (now - meterSince < 1000) return;
  const { calls, triangles } = renderer.info.render;
  meterText.textContent = [
    `FPS             ${Math.round(frames * 1000 / (now - meterSince))}`,
    `Slowest frame   ${Math.round(slowest)} ms`,
    `Squares opened  ${charted.size}`,
    `World width     ${MAP_SIZE}`,
    `Trees and rocks ${nodes.length}`,
    `Draw calls      ${calls}`,
    `Triangles       ${Math.round(triangles / 1000)}k`,
    `Path map build  ${Math.round(pathMapMs)} ms`,
    ...(showTimings ? ['', 'ms per frame (Shift+T hides)', ...Object.entries(timings).filter(([, ms]) => ms / frames >= 0.05).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, ms]) => `${name.padEnd(14)}${(ms / frames).toFixed(1)}`)] : []),
    ...(performance.memory ? [`Memory          ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB`] : []),
  ].join('\n');
  ringButton.style.display = guest || players.some(p => p.friend) ? 'none' : 'block';
  frames = slowest = 0;
  for (const k in timings) timings[k] = 0;
  meterSince = now;
}

// ---------- Map report (F9) ----------
// How the world was made: the seed, every try and its fairness score, what each town got, and what each step took and added
const mapReport = document.createElement('div');
mapReport.style.cssText = 'position:fixed;right:10px;top:10px;z-index:30;display:none;background:rgba(0,0,0,.85);color:#fff;font:12px monospace;padding:8px 10px;border-radius:4px;white-space:pre;max-height:90vh;overflow:auto';
document.body.appendChild(mapReport);
function showMapReport() {
  const E = ENGINE, lines = [];
  if (!E.on) lines.push('Classic map: every town is a mirror of the others, so there is nothing to score.');
  else {
    lines.push(`Engine map ${HEART}  seed ${E.seed}`);
    lines.push(`Tries: ${(E.tries ?? []).map(t => `${t.score}${t.stuck ? ' (stuck)' : ''}`).join(', ')}   needs ${typeof FAIR_MIN === 'number' ? FAIR_MIN : '?'}`);
    if (E.fairness) lines.push(`Fairness ${E.fairness.score} / 100`, ...Object.entries(E.fairness.parts).map(([k, v]) => `  lost for ${k.padEnd(10)} ${v}`));
    lines.push('', 'Per town: gold  iron  berries  bears  ruins');
    (E.share ?? []).forEach((s, i) => lines.push(`  town ${i + 1}    ${String(s.gold).padStart(3)}  ${String(s.metal).padStart(4)}  ${String(s.berries).padStart(7)}  ${String(s.bears).padStart(5)}  ${String(E.ruins?.[i] ?? '-').padStart(5)}`));
    lines.push(`Contested piles ${E.contested ?? 0}   choke walls ${(E.params.chokes ?? []).length}   streams ${(E.params.streams ?? []).length}`);
    lines.push('', 'Steps (ms, then what the world held after it)');
    for (const s of E.log ?? []) lines.push(`  ${s.name.slice(0, 38).padEnd(38)} ${String(Math.round(s.ms)).padStart(5)}  ${s.nodes} nodes ${s.sites} sites ${s.bears} animals`);
  }
  lines.push('', 'F9 hides this');
  mapReport.textContent = lines.join('\n');
}
addEventListener('keydown', e => {
  if (e.code !== 'F9' || !started) return;
  e.preventDefault();
  mapReport.style.display = mapReport.style.display === 'none' ? 'block' : 'none';
  if (mapReport.style.display === 'block') showMapReport();
});

// ---------- The world ----------
// Made once when the page opens, and again if the game is to be played on another size
// A deterministic stream of random numbers from a seed, for making the same world twice
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Run something with Math.random replaced by a seeded stream, then put the real one back
function withSeed(seed, work) {
  const real = Math.random;
  Math.random = seeded(seed);
  try { return work(); } finally { Math.random = real; }
}

// Trees, ruins and bears keep off the cliffs while the world is being made
function scenically(work) {
  scenic = true;
  try { work(); } finally { scenic = false; }
}
// The world is made in steps, each with its own stream of random numbers so changing one never
// reshuffles the others. `layout` is the size of a roomy map, or 0 for the small one.
function worldSteps(size, terrain, layout, seed = null) {
  return [
    ['Clearing the old world', () => {
      ENGINE.on = Boolean(ENGINE.pending);
      ENGINE.given = typeof ENGINE.pending === 'object' ? ENGINE.pending : null;
      ENGINE.seed = seed ?? 0;
      ENGINE.params = {};
      ENGINE.placed = [];
      wildBears = [];
      HEART = size;
      BIG_LAYOUT = layout > 0;
      SPREAD = BIG_LAYOUT ? size / 320 : 1.5;
      stretchWild();
      MAP_SIZE = size + 2 * CHART;              // grows as squares are charted
      for (const item of [...(treeGrid = null, navGrids = {}, nodes).splice(0), ...bears.splice(0)]) scene.remove(item.group);
      removeSites();
      clearRiver();
      makeFog();
      groundCanvas.width = groundCanvas.height = HEART / PIXEL;
      groundTexture.dispose();
      ground.geometry.dispose();
      ground.geometry = new THREE.PlaneGeometry(HEART, HEART);
      sizeCatcher();
    }],
    ['Laying the river', () => {
      layRiver();
      layRoads();
      drawRiver(-HEART / 2, HEART / 2, 0.03, 0x2f7fc1);
      setStarts();
      resetFrontier();
      rockTops.clear();
    }],
    ['Raising mountains, lakes and hills', () => shapeLand(terrain)],
    // a friend joining an engine map gets the host's trees, ruins and bears with the first update, so makes none
    ['Growing forests and resources', () => scenically(() => { if (!ENGINE.given) growNature(); })],
    ['Placing ruins, relics and trading posts', () => scenically(() => { if (!ENGINE.given) { placeSites(); placeGiant(); placeBears(); placeDeer(); } })],
    ['Painting the ground', () => {
      navGrids = {};
      scuffs.length = 0;
      paintGround();
      scenically(scatterScenery);
    }],
  ];
}

// All at once, for a friend joining or the first look
function buildWorld(size, terrain = true, layout = size === BIG_MAP ? size : 0, seed = null, engine = false) {
  ENGINE.pending = engine;
  worldSteps(size, terrain, layout, seed).forEach(([, work], i) => seed === null ? work() : withSeed(seed + i * 7919, work));
}

// The same, a step at a time with a progress bar, so the page can breathe
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
async function buildWorldWithProgress(size, terrain, layout, seed, engine = false) {
  ENGINE.pending = engine;
  const bar = document.getElementById('loadingBar'), label = document.getElementById('loadingLabel'), screen = document.getElementById('loading');
  screen.hidden = false;
  const steps = worldSteps(size, terrain, layout, seed);
  const log = [];                                       // what each step took and what the world held after it (F9 shows it)
  for (const [i, [name, work]] of steps.entries()) {
    label.textContent = name + '...';
    bar.style.width = `${Math.round(i / steps.length * 100)}%`;
    await nextFrame();
    const began = performance.now();
    seed === null ? work() : withSeed(seed + i * 7919, work);
    log.push({ name, ms: performance.now() - began, nodes: nodes.length, bears: bears.length, sites: sites.length });
  }
  ENGINE.log = log;
  bar.style.width = '100%';
  await nextFrame();
  screen.hidden = true;
}

// Marker shown where you right-click
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.3, 0.5, 24),
  new THREE.MeshBasicMaterial({ color: 0xffff00, side: THREE.DoubleSide })
);
marker.rotation.x = -Math.PI / 2;
marker.visible = false;
scene.add(marker);
let markerTime = 0;

