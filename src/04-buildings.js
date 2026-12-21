'use strict';
// ---------- Walls and gates ----------
const barrierAt = (x, z) => buildings.find(b => isBarrier(b.type) && b.x === x && b.z === z);

// Which way a new gate should run: along the wall it goes into
const gateAxis = (x, z) => (barrierAt(x, z - 2) || barrierAt(x, z + 2)) &&
  !(barrierAt(x - 2, z) || barrierAt(x + 2, z)) ? 'z' : 'x';

// Each shape of wall or gate block is built once and shared by all of them. `join` says which
// neighbours there are: 1 east, 2 west, 4 south, 8 north. x runs east, y north, z up.
const wallShapes = new Map();
function wallShape(key, make, courses = 2) {
  if (!wallShapes.has(key)) wallShapes.set(key, buildVoxels(make(), 0.1, courses));
  return wallShapes.get(key);
}

// A sharpened log, five blocks across
function stake(k, x, y, high, colour) {
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const edgeX = i === 0 || i === 4, edgeY = j === 0 || j === 4;
      if (edgeX && edgeY) continue;
      k.fill(x + i, x + i, y + j, y + j, 0, high, (a, b, z) => z === 10 || z === 11 ? 1 : z === high ? 28 : colour);
      if (!edgeX && !edgeY) k.put(x + i, y + j, high + 1, 28);
    }
  }
  k.put(x + 2, y + 2, high + 2, 28);
}
// The wooden wall: a palisade half as thick as the square it holds, reaching to its neighbours
// Walls that only touch at a corner are joined with a row of stakes across it: bits 16 and 32 say there is a wall to
// the north-east / south-east, with nothing at either of the squares between. The block to the west draws the whole link.
const WALL_ROOM = 6;                                  // the model reaches this many cubes past its square, to meet the next block
function woodWallModel(join) {
  const M = WALL_ROOM, k = voxelKit(20 + 2 * M, 20 + 2 * M, 22);
  const at = new Set(['5 5', '10 5', '5 10', '10 10']);
  if (join & 1) ['15 5', '15 10'].forEach(v => at.add(v));
  if (join & 2) ['0 5', '0 10'].forEach(v => at.add(v));
  if (join & 4) ['5 0', '10 0'].forEach(v => at.add(v));
  if (join & 8) ['5 15', '10 15'].forEach(v => at.add(v));
  for (const spot of at) {
    const [x, y] = spot.split(' ').map(Number), n = (x * 3 + y * 7) / 5;
    stake(k, x + M, y + M, 15 + n % 3, [27, 12, 13][n % 3]);
  }
  for (const [bit, ys] of [[16, [15, 18, 21]], [32, [0, -3, -6]]]) {
    if (!(join & bit)) continue;
    [15, 18, 21].forEach((x, i) => {
      const y = ys[i], n = Math.abs(x * 3 + y * 7) % 3;
      stake(k, x + M, y + M, 15 + n, [27, 12, 13][n]);
    });
  }
  return k.done();
}
// A square battlement on a corner
const merlons = (k, z) => {
  for (const x of [0, 15]) for (const y of [0, 15]) {
    k.fill(x, x + 4, y, y + 4, z, z + 4, k.stone);
    k.fill(x, x + 4, y, y + 4, z + 5, z + 5, 10);
  }
};
// The stone wall fills its square, flat and square on top
function stoneWallModel(join = 0) {
  const M = WALL_ROOM, k = voxelKit(20 + 2 * M, 20 + 2 * M, 24);
  k.fill(M, M + 19, M, M + 19, 0, 15, k.stone);
  k.fill(M, M + 19, M, M + 19, 0, 2, (x, y, z) => k.luck(x >> 2, y >> 2, z) < 50 ? 9 : 24);
  k.fill(M, M + 19, M, M + 19, 11, 12, 1);                                     // team band
  k.fill(M, M + 19, M, M + 19, 16, 17, (x, y) => k.luck(x >> 2, y >> 2, 31) < 30 ? 8 : 10);
  for (const x of [0, 15]) for (const y of [0, 15]) {                          // the battlements
    k.fill(M + x, M + x + 4, M + y, M + y + 4, 18, 22, k.stone);
    k.fill(M + x, M + x + 4, M + y, M + y + 4, 23, 23, 10);
  }
  // a stone post across the corner where this wall meets another one diagonally
  for (const [bit, y0] of [[16, 17], [32, -3]]) {
    if (!(join & bit)) continue;
    k.fill(M + 17, M + 22, M + y0, M + y0 + 5, 0, 15, k.stone);
    k.fill(M + 17, M + 22, M + y0, M + y0 + 5, 16, 17, (x, y) => k.luck(x >> 2, y >> 2, 31) < 30 ? 8 : 10);
  }
  return k.done();
}
// One block of a gateway: a post at whichever side is an outer end, and a beam over the way through
function gateModel(stone, left, right) {
  const k = voxelKit(20, 20, 24);
  if (stone) {                                            // gate towers, and a little roof over the way
    for (const [on, x] of [[left, 0], [right, 15]]) {
      if (!on) continue;
      k.fill(x, x + 4, 0, 19, 0, 20, k.stone);
      k.fill(x, x + 4, 0, 19, 16, 16, 1);
      k.fill(x, x + 4, 0, 19, 21, 21, 10);
      for (const y of [0, 15]) k.fill(x, x + 4, y, y + 4, 22, 23, k.stone);
    }
    const from = left ? 5 : 0, to = right ? 14 : 19;
    k.fill(from, to, 6, 13, 14, 16, k.stone);
    for (let y = 4; y <= 15; y++) {
      const rise = Math.min(y - 4, 15 - y);
      k.fill(from, to, y, y, 17, 17 + rise, (x, j, z) => z < 17 + rise ? 4 : x % 4 < 2 ? 1 : 2);
    }
  } else {
    for (const [on, x] of [[left, 0], [right, 15]]) if (on) { stake(k, x, 5, 19, 27); stake(k, x, 10, 19, 27); }
    k.fill(0, 19, 7, 12, 14, 16, 22);
    k.fill(0, 19, 6, 13, 17, 17, 1);
    k.fill(0, 19, 7, 12, 18, 18, 7);
  }
  return k.done();
}
// The planks that lift
function doorModel(wide) {
  const k = voxelKit(wide, 3, 14);
  k.fill(0, wide - 1, 1, 1, 0, 13, x => (x >> 1) % 2 ? 12 : 13);
  for (const z of [3, 10]) {
    k.fill(0, wide - 1, 0, 2, z, z, 18);
    for (let x = 1; x < wide; x += 4) { k.put(x, 0, z, 17); k.put(x, 2, z, 17); }
  }
  return k.done();
}

// Rebuild the look of one wall or gate block to suit its neighbours and the upgrades
function dress(b) {
  const stone = b.owner.upgrades.has('stoneWall');
  const group = b.group;
  group.clear();

  if (b.type === 'gate') {
    const { cells, axis } = b.gate;
    const i = cells.indexOf(b), last = cells.length - 1;
    // Posts only at the two outer ends
    const left = i === (axis === 'x' ? 0 : last), right = i === (axis === 'x' ? last : 0);
    group.add(...voxelHouse(wallShape(`gate ${stone} ${left} ${right}`, () => gateModel(stone, left, right)), b.owner).group.children);
    const post = 5, from = left ? post : 0, to = right ? 20 - post : 20;
    const high = 1.4;
    b.door = new THREE.Group();
    b.door.userData.high = high;
    for (const piece of voxelHouse(wallShape(`door ${to - from}`, () => doorModel(to - from), 1), b.owner).group.children) {
      piece.position.y -= high / 2;                                    // so that it shrinks up into the beam
      b.door.add(piece);
    }
    b.door.position.set((from + to - 20) / 20, high / 2, 0);
    group.add(b.door);
  } else {
    const near = (dx, dz) => Boolean(barrierAt(b.x + dx, b.z + dz));
    let join = b.join ?? [[2, 0, 1], [-2, 0, 2], [0, 2, 4], [0, -2, 8]].reduce((mask, [dx, dz, bit]) => near(dx, dz) ? mask | bit : mask, 0);
    if (b.join === undefined) {                       // a wall only touching at a corner: a link across it, drawn by the western block
      for (const [dx, dz, bit] of [[2, -2, 16], [2, 2, 32]]) if (near(dx, dz) && !near(dx, 0) && !near(0, dz)) join |= bit;
    }
    const shape = stone ? wallShape(`stone ${join >> 4}`, () => stoneWallModel(join)) : wallShape(`wood ${join}`, () => woodWallModel(join));
    group.add(...voxelHouse(shape, b.owner).group.children);
  }
  group.traverse(piece => { piece.userData.building = b; });
}

function dressBarriers() {
  for (const b of buildings.filter(b => isBarrier(b.type))) {
    if (b.type === 'gate' && b.gate.cells.length === 1) b.gate.axis = gateAxis(b.x, b.z);
    b.group.rotation.y = b.type === 'gate' && b.gate.axis === 'z' ? Math.PI / 2 : 0;
    dress(b);
  }
}

// The way these wall blocks run, if a gate can go there: in one straight row, with no corner
// among them and the wall carrying on past both ends
function gateRun(cells) {
  return ['x', 'z'].find(axis => {
    const other = axis === 'x' ? 'z' : 'x';
    const along = cells.map(c => c[axis]).sort((a, b) => a - b);
    if (cells.some(c => c[other] !== cells[0][other])) return false;
    if (along.some((v, i) => i && v - along[i - 1] !== 2)) return false;
    const next = (v, aside) => axis === 'x' ? barrierAt(v, cells[0].z + aside) : barrierAt(cells[0].x + aside, v);
    return !along.some(v => next(v, 2) || next(v, -2)) && next(along[0] - 2, 0) && next(along.at(-1) + 2, 0);
  });
}

// Turns one to three finished wall blocks into one gate
function makeGate(player, ids) {
  const cells = [...new Set(Array.isArray(ids) ? ids : [])].map(id => buildingOf(player, id));
  if (!cells.length || cells.length > GATE_MAX || cells.some(c => c?.type !== 'wall' || c.progress < 1)) {
    return tell(player, `Pick 1 to ${GATE_MAX} finished wall blocks`);
  }
  const axis = gateRun(cells);
  if (!axis) return tell(player, 'A gate needs a straight stretch of wall, away from its ends and corners');
  if (!pay(COSTS.gate, player)) return;
  const gate = { axis, cells: [] };
  for (const wall of cells) {
    const health = wall.hp / wall.maxHp, { x, z } = wall;
    removeBuilding(wall);
    if (wall.healthBar) scene.remove(wall.healthBar);
    const cell = placeBuilding('gate', x, z, gate, player);
    Object.assign(cell, { progress: 1, hp: cell.maxHp * health });
    cell.group.scale.y = 1;
  }
  dressBarriers();
  updateStatus();
}

// ---------- Sound ----------
// Little synthesised clashes, thuds and booms: no files to load. Louder the closer the camera is. Quote (') mutes.
let soundOn = true;
try { soundOn = localStorage.getItem('empireSound') !== 'off'; } catch { /* private windows */ }
let audio = null, hissBuffer = null, soundWindow = 0, soundCount = 0;
const wakeSound = () => {
  if (audio) return audio.state === 'suspended' ? audio.resume() : null;
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return;
  audio = new Context();
  hissBuffer = audio.createBuffer(1, audio.sampleRate * 0.6, audio.sampleRate);
  const data = hissBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
};
addEventListener('pointerdown', wakeSound);
addEventListener('keydown', wakeSound);

function playSound(kind, x, z) {
  if (!soundOn || !audio || audio.state !== 'running') return;
  const away = Math.hypot(x - cameraFocus.x, z - cameraFocus.z);
  const volume = Math.max(0, 1 - away / 50) ** 2 * 0.3;
  if (volume < 0.01) return;
  const now = performance.now();
  if (now - soundWindow > 100) [soundWindow, soundCount] = [now, 0];
  if (++soundCount > 7) return;                              // a big battle is a roar, not a hundred clicks
  const t = audio.currentTime, pitch = 0.85 + Math.random() * 0.3;
  const out = audio.createGain();
  out.connect(audio.destination);
  const hiss = (type, freq, length, level) => {
    const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    src.buffer = hissBuffer;
    Object.assign(filter, { type });
    filter.frequency.value = freq * pitch;
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(gain).connect(out);
    src.start(t, Math.random() * 0.3, length);
  };
  const tone = (type, from, to, length, level) => {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(to * pitch, t + length);
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + length);
  };
  out.gain.value = volume;
  if (kind === 'clash') { hiss('bandpass', 2600, 0.07, 1); tone('triangle', 1300, 900, 0.09, 0.35); }
  else if (kind === 'thud') { hiss('lowpass', 500, 0.09, 1); tone('sine', 140, 60, 0.11, 0.7); }
  else if (kind === 'death') { hiss('lowpass', 700, 0.25, 0.6); tone('sawtooth', 260, 70, 0.35, 0.25); }
  else if (kind === 'boom') { out.gain.value = volume * 2; hiss('lowpass', 400, 0.6, 1.2); tone('sine', 90, 30, 0.5, 1); }
}
const hitSound = victim => victim.mount || ['villager', 'archer', 'horseArcher', 'musketeer', 'bear', 'boat'].includes(victim.type) ? 'thud' : 'clash';

// ---------- Construction ----------
const dust = [];
const dustShape = new THREE.BoxGeometry(0.28, 0.28, 0.28);

function puff(x, y, z, count, color = 0xd8c9a8) {
  if (started && !watched(x, z)) return;
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(dustShape,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
    mesh.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
    scene.add(mesh);
    dust.push({ mesh, life: 1, vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.6 });
  }
}

function updateDust(dt) {
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i];
    d.life -= dt * 1.4;
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.y += 1.2 * dt;
    d.mesh.position.z += d.vz * dt;
    d.mesh.scale.setScalar(2 - d.life);
    d.mesh.material.opacity = Math.max(0, d.life * 0.85);
    if (d.life <= 0) {
      scene.remove(d.mesh);
      d.mesh.material.dispose();
      dust.splice(i, 1);
    }
  }
}

// Scaffolding and a progress bar stand around a site until it is done
function startConstruction(b) {
  const height = new THREE.Box3().setFromObject(b.group).max.y;
  const extras = [];
  if (b.half > 1 && b.type !== 'bridge') {
    const edge = b.half + 0.2;
    const pieces = [];
    for (const px of [-edge, 0, edge]) {
      for (const pz of [-edge, 0, edge]) {
        if (px || pz) pieces.push([0.14, height, 0.14, 0x8a6236, px, height / 2, pz]);
      }
    }
    for (const level of [0.45, 0.85]) {
      for (const side of [-edge, edge]) {
        pieces.push([edge * 2, 0.1, 0.35, 0xb58a54, 0, height * level, side]);
        pieces.push([0.35, 0.1, edge * 2, 0xb58a54, side, height * level, 0]);
      }
    }
    const scaffold = fromBoxes(pieces).group;
    scaffold.position.set(b.x, heightAt(b.x, b.z), b.z);
    scene.add(scaffold);
    extras.push(scaffold);
  }
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffd75e, depthTest: false }));
  bar.position.set(b.x, heightAt(b.x, b.z) + height + 0.7, b.z);
  scene.add(bar);
  extras.push(bar);

  b.stage = { bar, extras, order: [], count: -1 };
  animateConstruction(b, 0);
}

function clearSite(b) {
  if (b.stage) scene.remove(...b.stage.extras);
  b.stage = null;
}

// Pieces drop into place from the bottom up as the work goes on
function animateConstruction(b, dt) {
  const { stage } = b;
  // lamps, torches and glow pictures hang on the building but switch themselves on and off: they are not building work
  const pieces = b.group.children.filter(piece => !b.heads?.includes(piece) && !piece.userData.noShadow && !piece.isSprite && !piece.isPoints && !piece.isLight);
  // Walls are rebuilt when a neighbour appears, so look again if the pieces changed
  if (stage.count !== pieces.length || !pieces.includes(stage.order[0])) {
    for (const piece of pieces) piece.userData.homeY ??= piece.position.y;
    stage.order = pieces.sort((p, q) => p.userData.homeY - q.userData.homeY);
    stage.count = pieces.length;
  }

  const shown = b.progress >= 1 ? stage.count : Math.ceil(b.progress * stage.count);
  let falling = false;
  stage.order.forEach((piece, i) => {
    if (i >= shown) {
      piece.visible = false;
      return;
    }
    if (!piece.visible) {
      piece.visible = true;
      piece.userData.drop = 1;
    }
    const before = piece.userData.drop ?? 0;
    const drop = piece.userData.drop = Math.max(0, before - dt * 2.5);
    piece.position.y = piece.userData.homeY + drop * drop * 2.5;
    if (drop > 0) falling = true;
    else if (before > 0 && Math.random() < 0.3) puff(b.x, piece.userData.homeY, b.z, 2);
  });
  stage.bar.scale.set(Math.max(0.05, b.progress) * b.half * 1.8, 0.22, 1);

  if (b.progress >= 1 && !falling) {
    clearSite(b);
    for (let i = 0; i < 4 + b.half * 4; i++) {
      const angle = Math.random() * Math.PI * 2;
      puff(b.x + Math.cos(angle) * b.half, 0.3, b.z + Math.sin(angle) * b.half, 1);
    }
  }
}

// ---------- Voxel buildings ----------
// The same parts for all of them, after the timber house: bumpy stone below, plaster above, a few
// beams, and tiled roofs in the owner's colour. x runs across, y from the front to the back, z up.
const KIT_COLOURS = [0x2a6bd4, 0x2154ae, 0x468ae8, 0x173f88,     // 1-4 roof
  0xf2e2b6, 0xe2cf9e, 0x6a4428,                                  // 5 6 plaster, 7 timber
  0xa39e92, 0x8a867c, 0xbcb6a6, 0xa08c74,                        // 8-11 stone
  0xb0763c, 0x96602e, 0xffd56a, 0xc04c3c, 0x9c3a30, 0xf0c040,    // 12 13 door, 14 glass, 15 16 shutter, 17 brass
  0x3a3d42, 0xd9c14a, 0xe9dfc0, 0xff8a2a, 0x4c301d,              // 18 iron, 19 straw, 20 cloth, 21 fire, 22 dark wood
  0x9d968a, 0x8b8479, 0x6fb4ff, 0xff7a66,                        // 23 24 cobble, 25 26 coloured glass
  0x6b4a2b, 0xd9b27a, 0x9fb2c4, 0x5e9a3c, 0x17120e];             // 27 bark, 28 sawn wood, 29 metal ore, 30 greens, 31 dark

function voxelKit(nx, ny, nz) {
  const grid = new Uint8Array(nx * ny * nz);
  const luck = (x, y, z) => (Math.imul(x * 73 + y * 179 + z * 283 + 11, 2654435761) >>> 20) % 100;
  const put = (x, y, z, colour) => {
    if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) grid[x + nx * (y + ny * z)] = colour;
  };
  const fill = (x0, x1, y0, y1, z0, z1, colour) => {
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) put(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
      }
    }
  };
  const stone = (x, y, z) => [8, 8, 9, 10, 11][luck((x + y + (z >> 1)) >> 1, z >> 1, 3) % 5];
  const plaster = (x, y, z) => luck(x, y, z) < 16 ? 6 : 5;

  // stone below and plaster above, stones standing out of all four faces, posts at the corners
  const walls = (x0, x1, y0, y1, stoneTop, top) => {
    fill(x0, x1, y0, y1, 0, stoneTop, stone);
    fill(x0, x1, y0, y1, stoneTop + 1, top, plaster);
    const bumps = (x, y, dx, dy, length, ox, oy) => {
      for (let k = 0; k + 1 < length; k += 2) {
        for (let z = 0; z < stoneTop; z += 2) {
          if (luck(x + dx * k, y + dy * k, z + 40) > (z < 2 ? 70 : 24)) continue;
          for (let j = 0; j < 2; j++) put(x + dx * (k + j) + ox, y + dy * (k + j) + oy, z, luck(k, z, x) < 50 ? 10 : 9);
        }
      }
    };
    bumps(x0, y0, 1, 0, x1 - x0 + 1, 0, -1);
    bumps(x0, y1, 1, 0, x1 - x0 + 1, 0, 1);
    bumps(x0, y0, 0, 1, y1 - y0 + 1, -1, 0);
    bumps(x1, y0, 0, 1, y1 - y0 + 1, 1, 0);
    fill(x0 - 1, x1 + 1, y0 - 1, y0 - 1, stoneTop + 1, stoneTop + 1, 7);
    for (const x of [x0 - 1, x1 + 1]) fill(x, x, y0 - 1, y1, stoneTop + 1, stoneTop + 1, 7);
    for (const x of [x0, x1]) fill(x, x, y0 - 1, y0 - 1, stoneTop + 2, top, 7);
  };

  const tile = (row, along) => !row ? 4 : luck(along >> 1, row, 5) < 12 ? 3 : row % 2 ? 2 : 1;
  // A tiled roof over the rectangle, rising from both long edges. `ridge` is the way the ridge runs;
  // `gable` is the wall rectangle under it, whose ends are filled in with plaster.
  const roof = (ridge, x0, x1, y0, y1, base, pitch, gable) => {
    const across = ridge === 'x' ? [y0, y1] : [x0, x1];
    const span = Math.floor((across[1] - across[0]) / 2);
    const rise = e => Math.round(e * pitch * (0.7 + 0.6 * e / Math.max(span, 1)));      // gentle, then steep
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const side = ridge === 'x' ? y : x, along = ridge === 'x' ? x : y;
        const e = Math.min(side - across[0], across[1] - side);
        const top = base + rise(e), from = e ? base + rise(e - 1) + 1 : top - 1;
        if (gable && x >= gable[0] && x <= gable[1] && y >= gable[2] && y <= gable[3]) fill(x, x, y, y, base, top - 1, plaster);
        const end = ridge === 'x' ? x === x0 || x === x1 : y === y0;
        for (let z = Math.min(from, top - 1); z <= top; z++) put(x, y, z, end ? 4 : tile(e, along));
        if (luck(along >> 1, e, 9) < 10 && e < span) put(x, y, top + 1, 3);
        if (e >= span) put(x, y, top + 1, 2);                       // ridge caps
      }
    }
  };
  // A square pointed roof, a ring at a time
  const spire = (cx, cy, half, base, height) => {
    for (let k = 0; k <= height; k++) {
      const r = Math.max(half * (1 - k / (height + 1)) ** 1.15, 0.6);
      for (let x = Math.ceil(cx - r); x <= Math.floor(cx + r); x++) {
        for (let y = Math.ceil(cy - r); y <= Math.floor(cy + r); y++) {
          const out = Math.max(Math.abs(x - cx), Math.abs(y - cy));
          if (out > r - 2.2 || k === 0) put(x, y, base + k, tile(k, x + y));
        }
      }
    }
  };

  // a door set back inside an arch of stone, in a face that looks forward
  const door = (x0, x1, y, high) => {
    fill(x0, x1, y, y, 0, high, 0);
    for (let x = x0; x <= x1; x++) fill(x, x, y + 1, y + 1, 0, x === x0 || x === x1 ? high - 1 : high, x % 2 ? 12 : 13);
    for (const x of [x0, x1]) put(x, y, high, 9);
    for (let z = 0; z <= high - 1; z++) for (const x of [x0 - 1, x1 + 1]) put(x, y - 1, z, z % 4 < 2 ? 10 : 9);
    for (let x = x0; x <= x1; x++) {
      const inner = x > x0 && x < x1;
      put(x, y - 1, high + (inner ? 1 : 0), x % 2 ? 10 : 9);
    }
    put(x1 - 1, y, Math.floor(high / 2), 17);
    fill(x0 - 1, x1 + 1, y - 2, y - 1, 0, 0, stone);
  };
  // a deep window with a bar each way, a sill, and shutters if wanted
  const pane = (x0, x1, y, z0, z1, shutters, glass = 14) => {
    fill(x0, x1, y, y, z0, z1, 0);
    fill(x0, x1, y + 1, y + 1, z0, z1, (x, j, z) => x === ((x0 + x1) >> 1) || z === ((z0 + z1) >> 1) ? 7 : glass);
    fill(x0 - 1, x1 + 1, y - 2, y - 1, z0 - 1, z0 - 1, stone);
    fill(x0 - 1, x1 + 1, y - 1, y - 1, z1 + 1, z1 + 1, 7);
    if (shutters) for (const x of [x0 - 2, x1 + 1]) fill(x, x + 1, y - 1, y - 1, z0, z1, (i, j, z) => z % 3 ? 15 : 16);
  };
  // a window in a side face: `x` is the face, `out` the way it looks
  const sidePane = (x, out, y0, y1, z0, z1) => {
    fill(x, x, y0, y1, z0, z1, (i, y, z) => y === ((y0 + y1) >> 1) ? 7 : 14);
    fill(x + out, x + out, y0 - 1, y1 + 1, z0 - 1, z0 - 1, 7);
    for (const y of [y0 - 2, y1 + 1]) fill(x + out, x + out, y, y + 1, z0, z1, (i, j, z) => z % 3 ? 15 : 16);
  };
  const chimney = (x, y, z0, z1) => {
    fill(x, x + 3, y, y + 3, z0, z1, stone);
    fill(x - 1, x + 4, y - 1, y + 4, z1 + 1, z1 + 1, 9);
    fill(x, x + 3, y, y + 3, z1 + 2, z1 + 2, stone);
    fill(x + 1, x + 2, y + 1, y + 2, z1 + 2, z1 + 2, 0);
  };
  const done = () => ({ size: [nx, ny, nz], grid, colours: KIT_COLOURS, roof: [1, 2, 3, 4], glow: [14, 21, 25, 26],
    shade: 0.66, relief: true, middle: [nx / 2, ny / 2] });
  return { put, fill, luck, stone, plaster, walls, roof, spire, door, pane, sidePane, chimney, done, grid };
}

// A model is worked out once, the first time it is asked for
function voxelBuilding(make, extras, size = 0.1) {
  let built = null;
  return (x, z, owner) => {
    const { group } = voxelHouse(built ??= buildVoxels(make(), size), owner);
    return { group, ...extras?.(group, owner) };
  };
}

function windmillModel() {
  const k = voxelKit(34, 34, 50), c = 16.5;
  for (let z = 0; z <= 31; z++) {                                        // a round tower, narrowing
    const r = 12.5 - z * 0.13;
    for (let x = 0; x < 34; x++) {
      for (let y = 0; y < 34; y++) {
        const d = Math.hypot(x - c, y - c);
        const colour = z === 20 || z === 31 ? 7 : z < 20 ? k.stone(x, y, z) : k.plaster(x, y, z);
        if (d <= r) k.put(x, y, z, colour);
        else if (z < 18 && d <= r + 1 && k.luck(x >> 1, y >> 1, z >> 1) < (z < 2 ? 70 : 18)) k.put(x, y, z, k.luck(x, z, y) < 50 ? 10 : 9);
      }
    }
  }
  for (let j = 0; j <= 14; j++) {                                        // round tiled cap with a lip
    const r = j === 0 ? 12.5 : 11 * (1 - j / 15) ** 0.9;
    for (let x = 0; x < 34; x++) {
      for (let y = 0; y < 34; y++) {
        const d = Math.hypot(x - c, y - c);
        if (d <= r && (j === 0 || d > r - 2.5)) k.put(x, y, 32 + j, j === 0 ? 4 : k.luck((x + y) >> 1, j, 5) < 12 ? 3 : j % 2 ? 2 : 1);
      }
    }
  }
  k.fill(16, 17, 16, 17, 46, 48, 17);
  k.door(14, 19, 5, 11);
  k.pane(15, 18, 7, 22, 25, false);
  for (const [x, out] of [[5, -1], [28, 1]]) k.sidePane(x, out, 15, 18, 13, 16);
  for (const [x, y] of [[25, 5], [27, 8]]) {                              // flour sacks
    k.fill(x, x + 3, y, y + 2, 0, 3, 20);
    k.fill(x + 1, x + 2, y + 1, y + 1, 4, 4, 22);
  }
  return k.done();
}
// The sails turn, so they are a piece of their own; the wheat field is the usual one
function windmillExtras(group) {
  const blades = new THREE.Group();
  for (let arm = 0; arm < 4; arm++) {
    const wing = new THREE.Group();
    const spar = box(0.18, 2.2, 0.14, 0x4c301d);
    spar.position.y = 1.1;
    wing.add(spar);
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 2; j++) {
        const cell = box(0.2, 0.2, 0.06, (i + j) % 2 ? 0xe9dfc0 : 0xdccfa8);
        cell.position.set(0.2 + j * 0.2, 0.75 + i * 0.2, 0);
        wing.add(cell);
      }
    }
    const rail = box(0.08, 1.4, 0.1, 0x6a4428);
    rail.position.set(0.54, 1.35, 0);
    wing.add(rail);
    wing.rotation.z = arm * Math.PI / 2 + Math.PI / 4;
    blades.add(wing);
  }
  blades.add(box(0.45, 0.45, 0.3, 0x6a4428));
  blades.position.set(0, 3.2, 1.65);
  group.add(blades);
  millField(group);
  return { blades };
}

function watchtowerModel() {
  const k = voxelKit(24, 24, 58), c = 11.5;
  k.walls(5, 18, 5, 18, 33, 33);
  k.fill(4, 19, 4, 19, 0, 2, k.stone);
  for (const [x, z] of [[11, 17], [11, 26]]) {                            // arrow slits
    k.fill(x, x + 1, 5, 5, z, z + 5, 0);
    k.fill(x, x + 1, 6, 6, z, z + 5, 14);
    k.fill(x - 1, x + 2, 4, 4, z - 1, z - 1, 10);
  }
  k.door(9, 14, 5, 10);
  for (let i = 0; i < 3; i++) k.fill(4 - i, 19 + i, 4 - i, 19 + i, 34 + i, 34 + i, k.stone);      // stepping out
  k.fill(1, 22, 1, 22, 37, 37, 22);
  for (let x = 1; x <= 22; x++) {                                          // parapet with gaps
    for (let y = 1; y <= 22; y++) {
      if (x > 2 && x < 21 && y > 2 && y < 21) continue;
      k.fill(x, x, y, y, 38, ((x + y) >> 2) % 2 ? 38 : 40, k.stone);
    }
  }
  for (const x of [2, 20]) for (const y of [2, 20]) k.fill(x, x + 1, y, y + 1, 38, 47, 7);
  k.spire(c, c, 12, 47, 9);
  k.fill(11, 12, 11, 12, 56, 57, 17);
  return k.done();
}
function watchtowerExtras(group) {
  const heads = Array.from({ length: CAPACITY.tower }, (_, i) => {       // one for each villager inside
    const head = box(0.28, 0.28, 0.28, 0xf1c27d);
    const angle = i / CAPACITY.tower * Math.PI * 2;
    head.position.set(Math.cos(angle) * 0.8, 4.25, Math.sin(angle) * 0.8);
    head.visible = false;
    group.add(head);
    return head;
  });
  return { heads };
}

// The outpost, after the one in Age of Empires II: nothing but an open frame of four tall weathered legs,
// tied together with crossed braces, a rope ladder up the front, and a small canvas cabin on top
// (cloth walls with a band in the owner's colour, and a canvas roof edged in it). 4 is the owner's colour.
function outpostModel() {
  const U = 14;                                                               // how much taller the legs are than the first draft
  const k = voxelKit(16, 16, 40 + U), LEG = [3, 12], CLOTH = 28, PATCH = 11, ROPE = 20, F = 22 + U;      // F: the cabin floor
  const leg = (x, y, z) => k.luck(x, y, z) < 25 ? 27 : 22;
  for (const x of LEG) for (const y of LEG) k.fill(x, x, y, y, 0, F + 1, leg);              // four bare, slim legs
  const levels = [4, 15 + U / 2 | 0, F - 6];                                  // a beam round each level, lashed at the corners
  for (const z of levels) {
    k.fill(3, 12, 3, 3, z, z, 7); k.fill(3, 12, 12, 12, z, z, 7);
    k.fill(3, 3, 3, 12, z, z, 7); k.fill(12, 12, 3, 12, z, z, 7);
    for (const x of LEG) for (const y of LEG) k.put(x, y, z + 1, ROPE);
  }
  for (let n = 0; n + 1 < levels.length; n++) {                               // crossed braces on every face, between the beams
    const lo = levels[n] + 2, hi = levels[n + 1] - 1;
    for (let z = lo; z <= hi; z++) {
      const t = Math.round((z - lo) / (hi - lo) * 7);
      for (const a of [4 + t, 11 - t]) {
        k.put(a, 3, z, 7); k.put(a, 12, z, 7);                                // front, back
        k.put(3, a, z, 7); k.put(12, a, z, 7);                                // both sides
      }
    }
    const mid = (lo + hi) >> 1;
    for (const [x, y] of [[7, 3], [8, 3], [7, 12], [8, 12], [3, 7], [3, 8], [12, 7], [12, 8]]) k.put(x, y, mid, ROPE);   // lashed where they cross
  }
  k.fill(2, 13, 2, 13, F, F + 1, (x, y, z) => z === F + 1 ? 28 : 22);         // the floor of the cabin: boards over joists
  for (const x of [8, 10]) k.fill(x, x, 2, 2, 0, F, ROPE);                    // the rope ladder, hanging down the front: two ropes
  for (let z = 2; z <= F; z += 2) k.fill(8, 10, 2, 2, z, z, 7);               // with a rung every other step
  for (const x of [2, 13]) for (const y of [2, 13]) k.fill(x, x, y, y, F + 2, F + 11, 7);       // cabin corner posts
  for (const [x0, x1, y0, y1] of [[2, 13, 13, 13], [2, 2, 2, 13], [2, 5, 2, 2], [10, 13, 2, 2], [13, 13, 2, 5], [13, 13, 10, 13]]) {   // cloth walls: all round the back and left, corners only in front
    k.fill(x0, x1, y0, y1, F + 2, F + 9, (x, y, z) => z <= F + 3 ? 4 : k.luck(x, y, z) < 12 ? PATCH : CLOTH);
  }
  k.fill(2, 13, 2, 13, F + 10, F + 11, 7);                                    // the beams the roof rests on
  const base = F + 12, rise = y => Math.min(y - 1, 14 - y) >> 1;              // a low canvas roof, ridge along x
  for (let y = 1; y <= 14; y++) {
    for (let x = 1; x <= 14; x++) {
      const top = base + Math.min(rise(y), 3), edge = x === 1 || x === 14 || y === 1 || y === 14;
      k.fill(x, x, y, y, base, top, (i, j, z) => z < top ? CLOTH : edge ? 4 : k.luck(x, y, 3) < 14 ? PATCH : CLOTH);
    }
  }
  return k.done();
}

function smithyModel() {
  const k = voxelKit(44, 44, 48);
  k.walls(3, 22, 15, 34, 9, 18);
  k.roof('y', 1, 24, 12, 37, 19, 0.95, [3, 22, 15, 34]);
  k.door(8, 13, 15, 11);
  k.pane(17, 19, 15, 5, 9, true);
  k.pane(11, 14, 15, 19, 23, false);
  k.sidePane(3, -1, 22, 26, 11, 15);
  // the open forge beside it
  k.fill(23, 40, 32, 34, 0, 16, k.stone);
  for (const x of [24, 39]) k.fill(x, x + 1, 27, 28, 0, 15, 7);
  for (let i = 0; i <= 4; i++) {                                           // a lean-to roof over the back
    const y = 25 + i * 2, z = 16 + i;
    k.fill(23, 42, y, y + 1, z, z + 1, (x) => !i ? 4 : (x >> 1) % 5 === 0 ? 3 : i % 2 ? 2 : 1);
  }
  k.fill(27, 37, 20, 25, 0, 5, k.stone);                                    // hearth and fire, out in the open
  k.fill(29, 35, 21, 24, 5, 5, 21);
  for (const [x, z] of [[30, 6], [32, 6], [33, 7], [31, 7]]) k.put(x, 22, z, 21);
  k.fill(31, 33, 20, 20, 1, 3, 21);
  k.chimney(30, 29, 0, 38);
  k.fill(30, 33, 10, 12, 0, 1, 22);                                          // anvil on its block
  k.fill(31, 32, 11, 11, 2, 3, 18);
  k.fill(29, 35, 10, 12, 4, 5, 18);
  k.put(28, 11, 5, 18);
  k.fill(38, 41, 13, 19, 0, 3, 7);                                            // water trough
  k.fill(39, 40, 14, 18, 3, 3, 25);
  return k.done();
}

function barracksModel() {
  const k = voxelKit(54, 54, 52);
  k.walls(5, 48, 27, 46, 11, 19);
  k.roof('x', 2, 51, 23, 50, 20, 0.75, [5, 48, 27, 46]);
  k.walls(19, 34, 21, 28, 11, 24);                                          // the gatehouse
  k.roof('y', 16, 37, 19, 34, 25, 1.05, [19, 34, 21, 28]);
  k.door(23, 30, 21, 15);
  k.pane(25, 28, 21, 21, 25, false);
  for (const x of [10, 40]) k.pane(x, x + 3, 27, 5, 10, true);
  for (const x of [8, 45]) k.sidePane(x < 20 ? 5 : 48, x < 20 ? -1 : 1, 34, 39, 12, 16);
  // training yard: rail fence, banners, straw dummy, weapon rack
  for (const x of [3, 50]) {
    for (let y = 4; y <= 24; y += 5) k.fill(x, x, y, y, 0, 5, 22);
    k.fill(x, x, 4, 24, 4, 4, 7);
  }
  for (const x of [13, 40]) {
    k.fill(x, x, 6, 6, 0, 24, 7);
    k.put(x, 6, 25, 17);
    k.fill(x + 1, x + 6, 6, 6, 14, 23, (i, j, z) => z === 14 && (i + z) % 2 ? 0 : i === x + 6 || z === 19 ? 20 : 4);
  }
  k.fill(46, 46, 10, 10, 0, 7, 7);
  k.fill(44, 48, 9, 11, 8, 12, 19);
  k.fill(45, 47, 9, 11, 13, 15, 19);
  for (let y = 10; y <= 20; y += 2) {
    k.fill(7, 7, y, y, 0, 11, 7);
    k.fill(7, 7, y, y, 12, 14, 18);
  }
  k.fill(7, 7, 9, 21, 8, 8, 22);
  return k.done();
}

function chapelModel() {
  const k = voxelKit(32, 34, 66);
  k.walls(6, 25, 10, 29, 9, 19);
  k.roof('y', 3, 28, 8, 31, 20, 1.15, [6, 25, 10, 29]);
  k.walls(11, 20, 4, 11, 9, 32);                                            // bell tower
  k.door(13, 18, 4, 11);
  k.fill(14, 17, 4, 4, 18, 25, 0);                                          // a plain tall window, no cross of bars
  k.fill(14, 17, 5, 5, 18, 25, 25);
  k.fill(13, 18, 2, 3, 17, 17, k.stone);
  k.fill(11, 20, 4, 11, 33, 33, 7);
  for (const x of [11, 19]) for (const y of [4, 10]) k.fill(x, x + 1, y, y + 1, 34, 41, k.stone);
  k.fill(14, 17, 6, 9, 36, 39, 17);                                          // the bell
  k.fill(15, 16, 7, 8, 40, 41, 22);
  k.fill(10, 21, 3, 12, 42, 43, k.stone);
  k.spire(15.5, 7.5, 6.5, 44, 14);
  for (const x of [7, 22]) k.pane(x, x + 2, 10, 6, 15, false, x < 15 ? 25 : 26);
  for (const y of [15, 23]) {
    k.fill(6, 6, y, y + 2, 5, 15, (x, j, z) => z % 4 < 2 ? 25 : 14);
    k.fill(25, 25, y, y + 2, 5, 15, (x, j, z) => z % 4 < 2 ? 26 : 14);
  }
  return k.done();
}

// The town hall, a new one for each age. Each is 90 x 90 voxels, and a taller one for the later ages.
const HALL_HIGH = 100;
function hallFrame(k, x0, x1, y, z0, z1, step) {            // timber posts, beams and braces on a front face
  k.fill(x0, x1, y, y, z0, z0, 7);
  k.fill(x0, x1, y, y, z1, z1, 7);
  for (let x = x0; x <= x1; x += step) k.fill(x, x, y, y, z0, z1, 7);
  for (let x = x0, i = 0; x + step <= x1; x += step, i++) {
    const high = z1 - z0;
    for (let t = 0; t <= high; t++) {
      const at = Math.round(t / high * step);
      k.put(x + (i % 2 ? at : step - at), y, z0 + t, 7);
    }
  }
}
function hallDisc(k, cx, y, cz, r, colour) {                 // a round face looking forward
  for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    for (let z = Math.floor(cz - r); z <= cz + r; z++) {
      const d = Math.hypot(x - cx, z - cz);
      if (d <= r) k.put(x, y, z, colour(d, x - cx, z - cz));
    }
  }
}
function hallLamp(k, x, y) {
  k.fill(x, x + 1, y, y + 1, 0, 9, 22);
  k.fill(x - 1, x + 2, y - 1, y + 2, 10, 10, 18);
  k.fill(x, x + 1, y, y + 1, 11, 13, 14);
  k.fill(x - 1, x + 2, y - 1, y + 2, 14, 14, 18);
}
function hallPaving(k, x0, x1, y0, y1) {                     // flagstones laid before the door
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (k.luck(x >> 2, y >> 2, 21) < 80 && x % 4 && y % 4) k.put(x, y, 0, k.stone(x >> 2, y >> 2, 0));
}
function hallBanner(k, x, y, z0, z1) {
  k.fill(x, x + 2, y, y, z0, z1, (i, j, z) => z < z0 + 3 && i === x + 1 ? 0 : z === z1 - 3 ? 17 : 4);
}
function hallHorns(k, y, apex) {                        // the crossed beams with gilded ends
  for (let t = -6; t <= 12; t++) for (const s of [-1, 1]) {
    const x = Math.round(44.5 + s * t * 0.75);
    k.fill(x, x + 1, y, y + 1, apex + 6 + t, apex + 7 + t, 22);
    if (t === 12) k.fill(x - 1, x + 2, y - 1, y + 2, apex + 19, apex + 20, 17);
  }
}
function hallClock(k, y, cz, r) {                       // y is the tower's face; smaller y stands further out
  const cx = 44.5, out = Math.round(r + 2);
  k.fill(Math.ceil(cx - out), Math.floor(cx + out), y, y, cz - out, cz + out, k.stone);       // square stone surround
  for (const x of [Math.ceil(cx - out) + 1, Math.floor(cx + out) - 2]) {
    for (const z of [cz - out + 1, cz + out - 2]) k.fill(x, x + 1, y - 1, y - 1, z, z + 1, 17);   // gilt corner studs
  }
  hallDisc(k, cx, y - 1, cz, r, d => d > r - 2 ? 17 : d > r - 6 && d <= r - 5 ? 22 : 20);          // cream face, inner ring
  hallDisc(k, cx, y - 2, cz, r + 0.6, d => d > r - 1.6 ? 17 : 0);                                  // the gold rim stands out
  for (let hour = 0; hour < 12; hour++) {                                                      // hour marks
    const a = hour / 12 * Math.PI * 2, long = hour % 3 === 0;
    for (let t = r - (long ? 5 : 4); t <= r - 2.4; t += 0.5) {
      for (const side of long ? [-0.6, 0.6] : [0]) {
        k.put(Math.round(cx + Math.sin(a) * t + Math.cos(a) * side), y - 2, Math.round(cz + Math.cos(a) * t - Math.sin(a) * side), 18);
      }
    }
  }
  const hand = (hours, length, wide) => {                                                      // ten past ten
    const a = hours / 12 * Math.PI * 2;
    for (let t = -2; t <= length; t += 0.4) {
      for (let side = -wide; side <= wide; side += 0.4) {
        k.put(Math.round(cx + Math.sin(a) * t + Math.cos(a) * side), y - 3, Math.round(cz + Math.cos(a) * t - Math.sin(a) * side), 18);
      }
    }
  };
  hand(10.15, r - 6, 0.9);
  hand(2, r - 3.5, 0.5);
  hallDisc(k, cx, y - 4, cz, 2, () => 17);
}
function hallSteps(k, x0, x1, y, count) {                    // a flight up to a floor `count` blocks high
  for (let i = 0; i < count; i++) k.fill(x0 - i, x1 + i, y - (i + 1) * 2, y - i * 2 - 1, 0, count - 1 - i, k.stone);
}
function hallOne() {
  const k = voxelKit(90, 90, HALL_HIGH);
  k.fill(14, 75, 20, 82, 0, 5, k.stone);                 // a raised stone floor, and steps up to it
  for (let i = 0; i < 6; i++) k.fill(34 - i, 55 + i, 19 - i * 2, 20 - i * 2, 0, 5 - i, k.stone);
  k.walls(22, 67, 28, 78, 12, 28);
  for (const [x0, x1] of [[5, 21], [68, 84]]) {          // low side rooms
    k.walls(x0, x1, 44, 68, 10, 16);
    k.roof('x', x0 - 2, x1 + 2, 40, 72, 17, 0.7, [x0, x1, 44, 68]);
    k.pane(x0 + 6, x0 + 10, 44, 4, 10, true);
  }
  k.roof('y', 10, 79, 22, 82, 26, 0.95, [22, 67, 28, 78]);       // the great roof, gable to the front
  hallFrame(k, 24, 65, 27, 29, 29, 41);
  for (let t = 0; t <= 26; t++) for (const s of [-1, 1]) k.fill(Math.round(44.5 + s * (20 - t * 0.62)), Math.round(44.5 + s * (20 - t * 0.62)), 27, 27, 29 + t, 30 + t, 7);
  k.fill(44, 45, 27, 27, 29, 66, 7);
  hallDisc(k, 44.5, 26, 45, 7.5, (d, x, z) => d > 5.6 ? 17 : Math.abs(x) < 1 || Math.abs(z) < 1 ? 7 : 14);
  for (let t = -6; t <= 12; t++) for (const s of [-1, 1]) {       // crossed gable beams, carved ends
    const x = Math.round(44.5 + s * t * 0.75);
    k.fill(x, x + 1, 20, 21, 74 + t, 75 + t, 22);
    if (t === 12) k.fill(x - 1, x + 2, 19, 22, 87, 88, 17);
  }
  for (const x of [31, 56]) { k.fill(x, x + 2, 21, 23, 6, 30, 22); k.fill(x - 1, x + 3, 20, 24, 6, 7, k.stone); }   // porch posts
  k.roof('y', 29, 60, 20, 28, 31, 0.5, null);
  k.fill(31, 58, 21, 23, 31, 31, 7);
  k.door(38, 51, 28, 23);
  for (const x of [25, 59]) { k.pane(x, x + 4, 28, 9, 17, true); }
  for (const x of [20, 66]) {                            // braziers either side of the steps
    k.fill(x + 1, x + 2, 9, 10, 0, 7, 18);
    k.fill(x, x + 3, 8, 11, 8, 9, 18);
    k.fill(x, x + 3, 8, 11, 10, 11, 21);
    k.fill(x + 1, x + 2, 9, 10, 12, 14, 21);
  }
  for (const x of [27, 61]) k.fill(x, x + 1, 27, 27, 14, 26, (i, j, z) => z < 17 && i % 2 ? 0 : 4);      // banners
  k.chimney(60, 66, 30, 62);
  hallPaving(k, 36, 53, 1, 8);
  return k.done();
}
function hallTwo() {
  const k = voxelKit(90, 90, HALL_HIGH);
  k.walls(16, 73, 30, 74, 14, 30);
  k.roof('y', 10, 79, 24, 80, 31, 0.95, [16, 73, 30, 74]);
  hallFrame(k, 18, 71, 29, 33, 33, 53);
  for (let t = 0; t <= 27; t++) for (const s of [-1, 1]) { const x = Math.round(44.5 + s * (21 - t * 0.64)); k.fill(x, x, 29, 29, 33 + t, 34 + t, 7); }
  k.fill(44, 45, 29, 29, 33, 71, 7);
  hallDisc(k, 44.5, 28, 50, 7.5, (d, x, z) => d > 5.6 ? 17 : Math.abs(x) < 1 || Math.abs(z) < 1 ? 7 : 14);
  hallHorns(k, 22, 73);
  k.walls(33, 56, 25, 31, 14, 34);                       // the entrance bay, as today
  k.roof('y', 29, 60, 22, 40, 35, 0.6, [33, 56, 25, 31]);
  k.door(40, 49, 25, 19);
  k.pane(43, 46, 25, 27, 32, false);
  for (const x of [21, 64]) { k.pane(x, x + 4, 30, 5, 11, true); k.pane(x, x + 4, 30, 20, 26, true); }
  for (const y of [42, 58]) { k.sidePane(16, -1, y, y + 5, 19, 25); k.sidePane(73, 1, y, y + 5, 19, 25); }
  for (const cx of [9, 80]) {
    for (const cy of [9, 80]) {
      k.walls(cx - 5, cx + 5, cy - 5, cy + 5, 17, 24);
      k.fill(cx - 1, cx + 1, cy - 5, cy - 5, 10, 16, 0);
      k.fill(cx - 1, cx + 1, cy - 4, cy - 4, 10, 16, 14);
      k.spire(cx, cy, 8, 25, 11);
    }
  }
  for (const [x0, x1] of [[17, 34], [55, 72]]) {
    k.fill(x0, x1, 5, 7, 0, 4, k.stone);
    for (let x = x0; x <= x1; x += 4) k.fill(x, x + 1, 5, 7, 5, 6, k.stone);
  }
  return k.done();
}
function hallThree() {
  const k = voxelKit(90, 90, 140);
  k.fill(3, 86, 18, 84, 0, 5, k.stone);
  hallSteps(k, 36, 53, 18, 6);
  k.walls(12, 77, 40, 78, 20, 44);
  hallFrame(k, 12, 77, 39, 24, 43, 9);
  k.roof('x', 8, 81, 35, 83, 45, 0.8, [12, 77, 40, 78]);
  for (const x0 of [3, 66]) {                            // two tall side towers
    k.walls(x0, x0 + 20, 22, 42, 32, 56);
    hallFrame(k, x0, x0 + 20, 21, 36, 54, 10);
    k.fill(x0 - 1, x0 + 21, 21, 43, 57, 58, k.stone);
    k.spire(x0 + 10, 32, 12, 59, 26);
    k.fill(x0 + 10, x0 + 11, 32, 33, 85, 92, 17);
    for (const [z0, z1] of [[9, 17], [24, 31], [43, 50]]) k.pane(x0 + 8, x0 + 12, 22, z0, z1, z0 < 40);
  }
  k.walls(30, 59, 20, 46, 30, 86);                       // the great tower
  hallFrame(k, 30, 59, 19, 36, 52, 29);
  hallClock(k, 19, 70, 12.5);
  k.fill(28, 61, 18, 48, 87, 88, k.stone);
  for (const x of [31, 39, 49, 57]) for (const y of [21, 44]) k.fill(x, x + 1, y, y + 1, 89, 100, 7);
  k.fill(39, 50, 27, 38, 92, 98, 17);
  k.fill(28, 61, 18, 48, 101, 102, 7);
  k.spire(44.5, 33, 17, 103, 28);
  k.fill(44, 45, 32, 33, 131, 139, 17);
  for (const x of [28, 60]) for (const y of [19, 46]) { k.fill(x, x + 1, y, y + 1, 89, 93, k.stone); k.spire(x + 0.5, y + 0.5, 3, 94, 8); }
  k.door(37, 52, 20, 27);
  k.pane(41, 48, 20, 36, 50, false, 26);
  for (const x of [31, 56]) hallBanner(k, x, 19, 12, 30);
  k.chimney(16, 66, 46, 76);
  k.chimney(70, 66, 46, 76);
  for (const x of [24, 63]) hallLamp(k, x, 6);
  return k.done();
}
function hallFour() {
  const k = voxelKit(90, 90, 150);
  k.fill(4, 85, 18, 84, 0, 7, k.stone);
  hallSteps(k, 30, 59, 18, 8);
  k.walls(10, 79, 34, 80, 24, 40);
  hallFrame(k, 10, 79, 33, 26, 40, 9);
  k.fill(8, 81, 32, 82, 41, 42, k.stone);
  k.fill(8, 81, 32, 82, 43, 43, (x, y) => x === 8 || x === 81 || y === 32 || y === 82 ? 4 : 2);
  for (const x0 of [4, 63]) {                            // wings roofed like the first longhall
    k.walls(x0, x0 + 22, 24, 40, 26, 40);
    k.roof('y', x0 - 3, x0 + 25, 20, 46, 41, 0.8, [x0, x0 + 22, 24, 40]);
    for (const z of [12, 28]) k.pane(x0 + 9, x0 + 13, 24, z, z + 8, z < 20);
  }
  for (const x of [28, 36, 52, 60]) {                    // columns across the front
    k.fill(x - 1, x + 2, 21, 24, 8, 9, k.stone);
    k.fill(x, x + 1, 22, 23, 10, 37, 20);
    k.fill(x - 1, x + 2, 21, 24, 38, 39, k.stone);
  }
  k.fill(26, 63, 20, 34, 40, 41, k.stone);
  k.roof('y', 24, 65, 18, 36, 42, 0.6, [28, 61, 22, 34]);
  hallDisc(k, 44.5, 21, 49, 4.5, d => d > 3 ? 17 : 14);
  k.door(37, 52, 34, 30);
  const cx = 44.5, cy = 58;                              // the drum, the dome and its lantern
  const ring = (z, r, colour, inner = 0) => {
    for (let x = 0; x < 90; x++) for (let y = 0; y < 90; y++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r && d >= inner) k.put(x, y, z, typeof colour === 'function' ? colour(x, y) : colour);
    }
  };
  const around = (x, y) => Math.floor((Math.atan2(y - cy, x - cx) + Math.PI) / (Math.PI * 2) * 48);
  for (let z = 44; z <= 72; z++) ring(z, 20, z === 44 || z === 72 ? 7 : (x, y) => around(x, y) % 4 === 0 ? 20 : around(x, y) % 4 === 2 && z > 52 && z < 66 ? 14 : k.plaster(x, y, z), 17);
  ring(73, 23, 4, 18);
  for (let j = 0; j <= 26; j++) {
    const r = 22 * Math.cos(j / 28 * Math.PI / 2);
    ring(74 + j, r, (x, y) => around(x, y) % 6 === 0 ? 17 : j % 2 ? 2 : 1, Math.max(0, r - 4));
  }
  ring(101, 7, 17);
  for (let z = 102; z <= 113; z++) ring(z, 6, (x, y) => around(x, y) % 8 < 3 ? 20 : 14, 4);
  ring(114, 8, 4);
  k.spire(cx, cy, 7, 115, 15);
  k.fill(44, 45, 57, 58, 130, 142, 17);
  for (const x of [17, 72]) {                            // two small domes on the back corners
    for (let z = 44; z <= 54; z++) for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) {
      if (Math.hypot(i, j) <= 7) k.put(x + i, 72 + j, z, z === 54 ? 4 : (i + j) % 4 === 0 ? 20 : k.plaster(x + i, 72 + j, z));
    }
    for (let h = 0; h <= 9; h++) for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      if (Math.hypot(i, j) <= 8 * Math.cos(h / 11 * Math.PI / 2)) k.put(x + i, 72 + j, 55 + h, h % 2 ? 2 : 1);
    }
    k.fill(x, x, 72, 72, 65, 71, 17);
  }
  for (const x of [31, 56]) hallBanner(k, x, 33, 16, 36);
  for (const x of [20, 67]) hallLamp(k, x, 8);
  return k.done();
}

// Four plots of wheat round a windmill, with bare paths between them
function wheatModel() {
  const k = voxelKit(80, 80, 6);
  for (let x = 1; x < 79; x++) {
    for (let y = 1; y < 79; y++) {
      const round = Math.hypot(x - 40, y - 40);
      if (round < 14.5 || (Math.abs(x - 40) < 4 && y < 40)) continue;    // the mill, and the way to its door
      if (y % 6 === 5 || k.luck(x, y, 7) < 10) continue;                 // a furrow every so often, and the odd gap
      const tall = 2 + (k.luck(x, y, 3) % 3);
      k.fill(x, x, y, y, 0, tall - 1, 19);
      k.put(x, y, tall, k.luck(x, y, 5) < 50 ? 17 : 6);                  // the ear
    }
  }
  return k.done();
}
const createWheat = voxelBuilding(wheatModel, undefined, 0.125);

const createWindmill = voxelBuilding(windmillModel, windmillExtras, 0.125);
// A tall round tower in white with bands of the player's colour, a gallery, a glowing lamp and a pointed cap
function lighthouseModel() {
  const k = voxelKit(24, 24, 78), c = 11.5;
  const ring = (z, r, colour, hollow = 0) => {
    for (let x = 0; x < 24; x++) for (let y = 0; y < 24; y++) {
      const d = Math.hypot(x - c, y - c);
      if (d <= r && d >= hollow) k.put(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
    }
  };
  for (let z = 0; z <= 54; z++) {                                      // the tower narrows as it climbs
    const r = 9 - z * 0.065;
    const band = (z >= 14 && z <= 19) || (z >= 30 && z <= 35) || (z >= 44 && z <= 49);
    ring(z, r, z < 7 ? k.stone : band ? (x, y, zz) => k.luck(x, y, zz) < 25 ? 16 : 15 : k.plaster);
  }
  for (let z = 0; z < 7; z++) ring(z, 9.8 - z * 0.05, k.stone, 8.2);         // a plinth of loose stones
  for (const z of [11, 25, 40]) for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {      // little windows
    const r = 9 - z * 0.065 - 0.6;
    const x = Math.round(c + dx * r), y = Math.round(c + dy * r);
    k.fill(x - (dy ? 1 : 0), x + (dy ? 0 : 0), y - (dx ? 1 : 0), y, z, z + 2, 14);
  }
  for (let z = 0; z <= 7; z++) for (let x = 9; x <= 13; x++) {          // the door, on the side that faces you
    for (let y = 0; y < 12; y++) if (Math.hypot(x - c, y - c) <= 9) { if (z < 7 || x % 2) k.put(x, y, z, z === 7 ? 9 : x % 2 ? 12 : 13); break; }
  }
  ring(55, 11, 7);                                                      // the gallery floor
  ring(56, 11, 22, 10);                                                 // its rail
  ring(57, 11, 7, 10);
  for (let a = 0; a < 16; a++) {                                        // posts around the rail
    const x = Math.round(c + Math.cos(a / 16 * Math.PI * 2) * 10.4), y = Math.round(c + Math.sin(a / 16 * Math.PI * 2) * 10.4);
    k.fill(x, x, y, y, 56, 58, 18);
  }
  for (let z = 56; z <= 65; z++) ring(z, 5.2, z % 5 === 0 ? 18 : (x, y, zz) => k.luck(x, y, zz) < 40 ? 25 : 14, 4.2);    // the lamp room's glass
  ring(56, 4.2, 18);
  for (let z = 57; z <= 64; z++) ring(z, 2.4, 21);                      // the flame
  ring(66, 6.2, 18);
  for (let j = 0; j <= 11; j++) ring(67 + j, Math.max(0.6, 6 * (1 - j / 12) ** 1.1), (x, y, zz) => 1 + ((x + y + zz) % 3 === 0 ? 1 : 0));
  k.put(11, 11, 79 - 1, 17);
  return k.done();
}
const createLighthouse = voxelBuilding(lighthouseModel);
const createWatchtower = voxelBuilding(watchtowerModel, watchtowerExtras);
const createSmithy = voxelBuilding(smithyModel);
const createVoxelBarracks = voxelBuilding(barracksModel);
const createChapel = voxelBuilding(chapelModel);

// The hunting lodge: a log cabin with antlers over the door, a rack of drying pelts, a deer hung to bleed
// and a stack of firewood. Its door looks forward like the others.
function lodgeModel() {
  const k = voxelKit(50, 40, 40);
  const log = (x, y, z) => z % 3 === 2 ? 22 : (x + y) % 5 === 0 ? 28 : 27;      // round logs, dark between them
  k.fill(13, 34, 10, 29, 0, 1, k.stone);                                       // a low stone footing
  k.fill(14, 33, 11, 28, 2, 13, log);
  for (const x of [12, 35]) for (const y of [9, 30]) k.fill(x, x + 1, y, y + 1, 2, 14, (i, j, z) => z % 3 === 2 ? 22 : 28);   // log ends standing out at the corners
  for (let z = 4; z <= 12; z += 3) {                                           // log ends along the front and back
    for (let x = 14; x <= 33; x += 4) { k.put(x, 10, z, 28); k.put(x + 1, 10, z, 28); k.put(x, 29, z, 28); k.put(x + 1, 29, z, 28); }
  }
  k.roof('y', 12, 35, 9, 30, 14, 0.6, [14, 33, 11, 28]);                       // a tiled roof, not too tall
  k.door(21, 26, 11, 10);
  k.pane(16, 18, 11, 5, 9, true);                                              // a window with shutters on the left
  k.pane(29, 31, 11, 5, 9, true);
  // antlers above the door, on a plate of bone
  k.fill(23, 24, 10, 10, 11, 12, 20);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 22 : 25;
    for (let i = 0; i < 6; i++) k.put(x0 + side * i, 10, 12 + (i > 2 ? 1 : 0), 20);          // the main beam sweeping out and up
    for (const i of [1, 3, 5]) k.put(x0 + side * i, 10, 13 + (i > 2 ? 1 : 0), 20);          // and its tines
    k.put(x0 + side * 5, 10, 14, 20);
  }
  k.chimney(28, 20, 8, 24);
  // the drying rack: two posts, a bar, and pelts hung from it
  for (const x of [37, 47]) k.fill(x, x + 1, 13, 14, 0, 16, 7);
  k.fill(37, 48, 13, 14, 16, 17, 7);
  const pelts = [[38, 12], [41, 28], [44, 20], [38, 20]];
  pelts.forEach(([x, colour], i) => {
    const length = 7 + (i % 2) * 3;
    k.fill(x, x + 2, 13, 13, 16 - length, 15, (a, b, z) => (z + a) % 4 === 0 ? 13 : colour);
    k.fill(x + 1, x + 1, 13, 13, 16 - length - 1, 16 - length - 1, colour);        // a tail
  });
  // a deer hung by its hind legs from a frame at the left
  for (const x of [1, 10]) k.fill(x, x + 1, 13, 14, 0, 20, 7);
  k.fill(1, 11, 13, 14, 20, 21, 7);
  k.fill(5, 6, 13, 14, 14, 20, 22);                                            // the cord
  k.fill(4, 7, 12, 15, 5, 13, 12);                                             // the body
  k.fill(4, 7, 12, 15, 11, 13, 13);
  k.fill(5, 6, 13, 14, 2, 4, 28);                                              // the neck and head, hanging down
  k.fill(5, 6, 13, 14, 0, 1, 12);
  k.put(4, 13, 3, 20); k.put(7, 13, 3, 20);                                    // two small horns
  k.fill(3, 3, 13, 14, 10, 12, 12); k.fill(8, 8, 13, 14, 10, 12, 12);          // the front legs
  k.fill(0, 3, 17, 19, 0, 1, 31);                                              // a dark patch of blood-stained earth
  // firewood stacked at the back, and a bow hung on the wall
  k.fill(36, 47, 22, 26, 0, 4, (x, y, z) => (x + z) % 2 ? 27 : 28);
  k.fill(36, 47, 22, 26, 5, 5, 22);
  for (let z = 3; z <= 10; z++) k.put(18 + Math.round(1.8 * Math.sin((z - 3) / 7 * Math.PI)), 10, z, 28);
  k.fill(18, 18, 10, 10, 3, 10, 20);                                           // the string
  return k.done();
}
const createLodge = voxelBuilding(lodgeModel);

// The library: a grand hall, twice the width of the chapel. A long wing with a row of tall coloured windows,
// a pillared porch under a front gable in the middle, a turret with a spire at each front corner, and a
// little clock tower on the ridge ending in a golden globe. Same stone, plaster and tile as the rest.
function libraryModel() {
  const k = voxelKit(64, 56, 66);
  // a deep window of plain coloured glass under a stone sill, with no bars across it
  const glass = (x0, x1, y, z0, z1, colour) => {
    k.fill(x0, x1, y, y, z0, z1, 0);
    k.fill(x0, x1, y + 1, y + 1, z0, z1, colour);
    k.fill(x0 - 1, x1 + 1, y - 2, y - 1, z0 - 1, z0 - 1, k.stone);
    k.fill(x0 - 1, x1 + 1, y - 1, y - 1, z1 + 1, z1 + 1, 7);
  };
  k.walls(4, 59, 16, 43, 10, 22);                                           // the long wing
  k.roof('x', 2, 61, 14, 45, 23, 0.8, [4, 59, 16, 43]);
  k.walls(22, 41, 8, 30, 10, 26);                                           // the porch pavilion in front
  k.roof('y', 20, 43, 6, 32, 27, 1.0, [22, 41, 8, 30]);
  k.fill(25, 38, 2, 7, 0, 1, k.stone);                                      // steps
  k.fill(26, 37, 3, 7, 2, 2, k.stone);
  for (const x of [24, 39]) {                                               // pillars with stone caps and feet
    k.fill(x, x + 1, 4, 5, 3, 19, 9);
    k.fill(x - 1, x + 2, 3, 6, 3, 3, 10);
    k.fill(x - 1, x + 2, 3, 6, 20, 20, 10);
  }
  k.fill(23, 40, 3, 7, 21, 22, k.stone);                                    // the beam over the porch
  k.door(28, 35, 8, 14);
  for (const x of [24, 39]) {                                               // banners beside the door
    k.fill(x, x + 1, 7, 7, 8, 19, 2);
    k.fill(x, x + 1, 7, 7, 7, 7, 17);
    k.put(x, 7, 13, 17); k.put(x + 1, 7, 14, 17);
  }
  k.fill(30, 33, 7, 7, 17, 20, 17);                                         // a brass crest over the door
  glass(25, 28, 8, 17, 23, 25);                                     // windows in the pavilion
  glass(35, 38, 8, 17, 23, 26);
  for (const [x, colour] of [[7, 25], [12, 26], [46, 25], [51, 26]]) glass(x, x + 3, 16, 6, 19, colour);   // tall windows in the wing
  for (const x of [8, 13, 47, 52]) glass(x, x + 2, 16, 21, 24, 14);
  for (const y of [20, 26, 32, 38]) {                                       // and down both sides
    k.sidePane(4, -1, y, y + 3, 6, 19);
    k.sidePane(59, 1, y, y + 3, 6, 19);
  }
  for (const [x0, x1] of [[1, 9], [54, 62]]) {                              // a turret at each front corner
    k.walls(x0, x1, 12, 20, 10, 32);
    glass(x0 + 3, x0 + 5, 12, 14, 24, 14);
    k.fill(x0 - 1, x1 + 1, 11, 21, 33, 33, k.stone);
    k.spire((x0 + x1) / 2, 16, 5.5, 34, 12);
  }
  k.walls(27, 36, 24, 33, 10, 38);                                          // the clock tower rising from the ridge
  k.fill(27, 36, 24, 33, 39, 39, k.stone);
  k.fill(29, 34, 24, 24, 30, 36, 0);
  k.fill(29, 34, 25, 25, 30, 36, 17);                                       // a brass clock face
  k.fill(30, 33, 25, 25, 31, 35, 20);
  k.fill(31, 32, 25, 25, 32, 34, 18);
  k.spire(31.5, 28.5, 5.5, 40, 12);
  k.fill(31, 32, 28, 29, 52, 56, 17);                                       // a golden globe on a spike
  k.fill(30, 33, 27, 30, 57, 60, 17);
  k.chimney(10, 30, 22, 34);
  k.chimney(50, 30, 22, 34);
  return k.done();
}
const createLibrary = voxelBuilding(libraryModel);
const TOWN_HALLS = [hallOne, hallTwo, hallThree, hallFour].map(make => voxelBuilding(make));
const createTownHall = (x, z, owner) => TOWN_HALLS[(owner?.age ?? 1) - 1](x, z, owner);

// A round log lying across (or front to back), pale where it was sawn
function lying(k, x0, x1, y, z) {
  for (let x = x0; x <= x1; x++) {
    for (let j = 0; j < 4; j++) {
      for (let h = 0; h < 4; h++) {
        if ((j === 0 || j === 3) && (h === 0 || h === 3)) continue;
        k.put(x, y + j, z + h, x === x0 || x === x1 ? 28 : k.luck(x >> 2, y + j, z + h) < 25 ? 22 : 27);
      }
    }
  }
}
// A rounded heap of ore or rubble
function heap(k, cx, cy, r, high, colour, fleck = colour) {
  for (let x = cx - r; x <= cx + r; x++) {
    for (let y = cy - r; y <= cy + r; y++) {
      const top = Math.round(high * (1 - (Math.hypot(x - cx, y - cy) / (r + 0.5)) ** 2) + k.luck(x, y, 11) / 60 - 0.6);
      for (let z = 0; z <= top; z++) k.put(x, y, z, k.luck(x, y, z) < 22 ? fleck : colour);
    }
  }
}

function lumberModel() {
  const k = voxelKit(32, 32, 34);
  k.fill(3, 28, 27, 29, 0, 8, k.stone);                                      // back wall of the shed
  for (const x of [4, 26]) for (const y of [18, 27]) k.fill(x, x + 1, y, y + 1, 0, 14, 7);
  k.roof('x', 2, 29, 16, 31, 15, 0.8);
  for (const [x, y, z] of [[7, 22, 0], [7, 18, 0], [7, 20, 3]]) lying(k, x, x + 14, y, z);     // under cover
  for (const [y, z] of [[3, 0], [8, 0], [5, 3]]) lying(k, 3, 17, y, z);       // the pile out front
  for (const x of [2, 18]) k.fill(x, x, 4, 11, 0, 4, 7);
  k.fill(23, 27, 6, 10, 0, 3, 27);                                           // chopping stump and axe
  k.fill(23, 27, 6, 10, 4, 4, 28);
  k.fill(25, 25, 8, 8, 5, 11, 12);
  k.fill(26, 28, 8, 8, 9, 11, 18);
  for (let z = 0; z <= 3; z++) k.fill(22, 29, 13 + (z % 2), 16 - (z % 2), z, z, z % 2 ? 28 : 12);   // planks
  return k.done();
}

function miningModel() {
  const k = voxelKit(32, 32, 42);
  k.walls(4, 17, 19, 28, 8, 13);                                             // a small stone hut
  k.roof('x', 2, 19, 17, 30, 14, 0.85, [4, 17, 19, 28]);
  k.door(8, 12, 19, 9);
  k.chimney(14, 23, 14, 22);
  for (const x of [21, 29]) for (const y of [19, 27]) k.fill(x, x + 1, y, y + 1, 0, 22, 7);      // winding frame
  k.fill(21, 30, 19, 20, 23, 24, 22);
  k.fill(21, 30, 27, 28, 23, 24, 22);
  k.fill(25, 26, 19, 28, 25, 26, 7);
  k.fill(24, 27, 22, 25, 22, 24, 18);                                         // pulley, rope and bucket
  k.fill(25, 25, 23, 23, 9, 21, 20);
  k.fill(23, 27, 21, 25, 4, 8, 12);
  k.fill(24, 26, 22, 24, 8, 9, 17);
  k.fill(22, 28, 20, 26, 0, 0, 24);                                           // the shaft
  heap(k, 7, 8, 5, 6, 9, 17);                                                 // gold
  heap(k, 17, 6, 4, 5, 9, 29);                                                // metal
  for (let y = 2; y <= 15; y += 3) k.fill(22, 29, y, y, 0, 0, 22);            // rails and cart
  for (const x of [23, 28]) k.fill(x, x, 1, 16, 1, 1, 18);
  k.fill(23, 28, 5, 11, 3, 6, 13);
  k.fill(23, 28, 5, 11, 7, 7, 18);
  k.fill(24, 27, 6, 10, 7, 8, 9);
  for (const [x, y] of [[25, 7], [26, 9], [24, 9]]) k.put(x, y, 9, 17);
  for (const x of [22, 29]) for (const y of [6, 10]) k.fill(x, x, y, y, 1, 2, 18);
  return k.done();
}

function marketModel() {
  const k = voxelKit(40, 40, 36);
  // a stall: counter in front, four posts, a striped awning sloping forward
  const stall = (x0, x1, y0, y1, goods) => {
    for (const x of [x0, x1 - 1]) {
      k.fill(x, x + 1, y0, y0 + 1, 0, 11, 7);
      k.fill(x, x + 1, y1 - 1, y1, 0, 15, 7);
    }
    k.fill(x0 + 2, x1 - 2, y0, y0 + 2, 0, 4, (x, y, z) => x % 3 ? 12 : 13);
    k.fill(x0 + 1, x1 - 1, y0 - 1, y0 + 2, 5, 5, 22);
    for (let x = x0 + 2, i = 0; x + 2 <= x1 - 2; x += 4, i++) {
      const colour = goods[i % goods.length];
      k.fill(x, x + 2, y0, y0 + 1, 6, 6, colour);
      k.put(x + 1, y0, 7, colour);
    }
    for (let y = y0 - 1; y <= y1 + 1; y++) {
      const z = 12 + Math.round((y - y0 + 1) * 5 / (y1 - y0 + 2));
      for (let x = x0 - 1; x <= x1 + 1; x++) {
        const team = Math.floor((x - x0 + 1) / 3) % 2 === 0;
        k.put(x, y, z, team ? 4 : y % 3 ? 5 : 20);
        if (y === y0 - 1 && x % 3) k.put(x, y, z - 1, team ? 4 : 6);              // the hanging edge
      }
    }
  };
  stall(3, 17, 25, 34, [15, 17, 30]);
  stall(22, 36, 25, 34, [20, 29, 19]);
  stall(3, 15, 7, 15, [30, 15, 17]);
  for (let x = 22; x <= 34; x++) {                                             // a round well
    for (let y = 5; y <= 17; y++) {
      const d = Math.hypot(x - 28, y - 11);
      if (d <= 5.5 && d > 3.4) k.fill(x, x, y, y, 0, 4, k.stone);
      else if (d <= 3.4) k.put(x, y, 1, 25);
    }
  }
  for (const x of [23, 32]) k.fill(x, x + 1, 10, 11, 5, 14, 7);
  k.roof('x', 21, 35, 7, 15, 15, 0.7);
  k.fill(28, 28, 11, 11, 7, 14, 20);
  k.fill(27, 29, 10, 12, 5, 7, 12);
  for (const [x, y] of [[18, 3], [18, 19], [5, 20]]) {                          // crates and sacks
    k.fill(x, x + 3, y, y + 3, 0, 3, (i, j, z) => z === 0 || z === 3 ? 13 : 12);
    k.fill(x + 1, x + 2, y + 1, y + 2, 4, 4, 30);
  }
  return k.done();
}

function stableModel() {
  const k = voxelKit(52, 52, 44);
  k.walls(4, 47, 31, 45, 9, 17);
  k.roof('x', 2, 49, 29, 48, 18, 0.9, [4, 47, 31, 45]);
  for (const x of [8, 21, 34]) {                                               // three open stalls
    k.fill(x, x + 9, 30, 32, 0, 13, 0);
    k.fill(x, x + 9, 33, 33, 0, 13, 22);
    k.fill(x, x + 9, 31, 31, 0, 6, (i, j, z) => z === 6 || i === x || i === x + 9 || i - x === z + 2 ? 7 : 12);
    k.fill(x - 1, x + 10, 30, 30, 14, 14, 7);
  }
  for (const [x0, x1] of [[23, 28], [36, 41]]) {                               // horses looking out
    k.fill(x0 + 1, x1 - 1, 31, 32, 6, 10, 27);
    k.fill(x0 + 1, x1 - 1, 28, 30, 8, 11, 27);
    k.fill(x0 + 2, x1 - 2, 27, 27, 8, 9, 20);
    for (const x of [x0 + 1, x1 - 1]) { k.put(x, 30, 12, 22); k.put(x, 29, 10, 18); }
    k.fill(x0 + 2, x1 - 2, 30, 31, 11, 12, 22);
  }
  for (let x = 2; x <= 49; x += 6) if (x < 20 || x > 30) k.fill(x, x + 1, 3, 4, 0, 7, 7);        // paddock
  for (const z of [3, 6]) { k.fill(2, 19, 3, 3, z, z, 12); k.fill(32, 49, 3, 3, z, z, 12); }
  for (const x of [2, 49]) {
    for (let y = 3; y <= 27; y += 6) k.fill(x, x, y, y + 1, 0, 7, 7);
    for (const z of [3, 6]) k.fill(x, x, 3, 27, z, z, 12);
  }
  const bale = (x, y, z) => k.fill(x, x + 6, y, y + 3, z, z + 3, (i) => i === x + 2 || i === x + 5 ? 13 : 19);
  bale(5, 20, 0);
  bale(5, 25, 0);
  bale(6, 22, 4);
  k.fill(37, 46, 13, 18, 0, 3, 22);                                            // water trough
  k.fill(38, 45, 14, 17, 3, 3, 25);
  heap(k, 16, 13, 4, 3, 19, 17);
  return k.done();
}

function workshopModel() {
  const k = voxelKit(52, 52, 48);
  k.walls(5, 37, 23, 45, 15, 21);
  k.roof('x', 3, 39, 21, 48, 22, 0.75, [5, 37, 23, 45]);
  k.fill(14, 29, 22, 25, 0, 14, 0);                                             // the great door
  k.fill(14, 29, 26, 26, 0, 14, 22);
  for (let z = 0; z <= 14; z++) for (const x of [13, 30]) k.put(x, 22, z, z % 4 < 2 ? 10 : 9);
  for (let x = 13; x <= 30; x++) k.fill(x, x, 22, 22, 15, x > 16 && x < 27 ? 17 : 16, x % 3 ? 10 : 9);
  for (const x of [8, 33]) k.pane(x, x + 2, 23, 8, 12, false);
  k.chimney(31, 37, 22, 40);
  k.fill(43, 45, 33, 35, 0, 30, 7);                                             // crane
  k.fill(43, 45, 16, 35, 31, 32, 22);
  for (let i = 0; i < 9; i++) k.fill(44, 44, 34 - i, 34 - i, 21 + i, 22 + i, 7);
  k.fill(44, 44, 18, 18, 13, 30, 20);
  k.fill(42, 46, 16, 20, 7, 12, (x, y, z) => z === 7 || z === 12 ? 13 : 12);
  const wheel = (x, cy, cz) => {                                                // wheels, seen from the side
    for (let y = -5; y <= 5; y++) {
      for (let z = -5; z <= 5; z++) {
        const d = Math.hypot(y, z);
        if (d <= 5.3 && (d > 3.6 || y === 0 || z === 0)) k.put(x, cy + y, cz + z, d > 3.6 ? 22 : 12);
      }
    }
    k.put(x - 1, cy, cz, 18);
    k.put(x + 1, cy, cz, 18);
  };
  wheel(12, 10, 5);                                                             // a gun being built
  wheel(23, 10, 5);
  k.fill(13, 22, 10, 10, 5, 5, 18);
  k.fill(15, 20, 8, 15, 5, 7, 12);
  k.fill(16, 19, 3, 16, 8, 11, 18);
  k.fill(15, 20, 3, 4, 7, 12, 18);
  k.fill(17, 18, 3, 3, 9, 10, 22);
  wheel(3, 27, 5);
  for (const [y, z] of [[5, 0], [10, 0], [7, 3]]) lying(k, 31, 46, y, z);       // timber waiting
  for (const [x, y] of [[29, 16], [33, 16], [31, 17]]) k.fill(x, x + 2, y, y + 2, 0, 2, 18);      // shot
  k.put(32, 18, 3, 18);
  return k.done();
}

// The fortress, after the keeps of Age of Empires IV: a wide square of thick curtain walls with a tall square
// tower at each corner, a gatehouse with two turrets in front, and a great keep in the yard with a tall
// tower of its own. Its upgrades change how it fights, not how it looks. x across, y front to back, z up.
function fortressModel() {
  const N = 120, k = voxelKit(N, N, 106);
  const cobble = (x, y, z) => 23 + (k.luck(x, y, 7) < 40 ? 1 : 0);
  const battlements = (x0, x1, y0, y1, z) => {                                    // boards inside, a notched rim round the edge
    k.fill(x0, x1, y0, y1, z, z, 22);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (x > x0 + 1 && x < x1 - 1 && y > y0 + 1 && y < y1 - 1) continue;
        k.fill(x, x, y, y, z, z + (((x + y) >> 2) % 2 ? 1 : 3), k.stone);
      }
    }
  };
  const banner = (x, y, z0, z1) => k.fill(x, x + 4, y, y, z0, z1, (i, j, z) =>      // hangs in the owner's colour, with a pale stripe
    z === z0 && (i - x) % 2 ? 0 : z === z1 ? 17 : i === x + 2 && z < z1 - 3 ? 20 : 4);
  const slits = (x0, x1, y0, y1, z, along) => {                                  // arrow slits in all four faces of a block
    for (const t of along) {
      k.fill(x0 + t, x0 + t, y0, y0, z, z + 4, 31); k.fill(x0 + t, x0 + t, y1, y1, z, z + 4, 31);
      k.fill(x0, x0, y0 + t, y0 + t, z, z + 4, 31); k.fill(x1, x1, y0 + t, y0 + t, z, z + 4, 31);
    }
  };

  k.fill(8, 111, 8, 111, 0, 0, cobble);                                           // the cobbled yard
  // curtain walls, 10 thick and 25 high, with a walkway and merlons
  for (const [x0, x1, y0, y1] of [[28, 91, 3, 12], [28, 91, 107, 116], [3, 12, 28, 91], [107, 116, 28, 91]]) {
    k.fill(x0, x1, y0, y1, 0, 24, k.stone);
    battlements(x0, x1, y0, y1, 25);
  }
  for (let x = 32; x <= 88; x += 14) if (x < 36 || x > 76) k.fill(x, x, 3, 3, 12, 16, 31);       // slits in the front wall (the gatehouse has its own)
  for (let t = 32; t <= 88; t += 14) {
    k.fill(t, t, 116, 116, 12, 16, 31); k.fill(3, 3, t, t, 12, 16, 31); k.fill(116, 116, t, t, 12, 16, 31);
  }

  // four corner towers, a little proud of the walls, with a corbelled top and a pointed cap
  for (const [x0, y0] of [[0, 0], [92, 0], [0, 92], [92, 92]]) {
    const x1 = x0 + 27, y1 = y0 + 27, cx = x0 + 13.5, cy = y0 + 13.5;
    k.fill(x0, x1, y0, y1, 0, 4, k.stone);                                        // a broad foot
    k.fill(x0 + 1, x1 - 1, y0 + 1, y1 - 1, 0, 41, k.stone);
    k.fill(x0, x1, y0, y1, 42, 43, (x, y, z) => z === 42 ? 9 : 10);               // the overhanging top course
    battlements(x0, x1, y0, y1, 44);
    for (const z of [16, 32]) slits(x0 + 1, x1 - 1, y0 + 1, y1 - 1, z, [8, 17]);
    k.spire(cx, cy, 8, 45, 15);
    k.fill(Math.floor(cx), Math.ceil(cx), Math.floor(cy), Math.ceil(cy), 61, 66, 7);        // a little pole on each
  }
  banner(11, 0, 24, 38); banner(104, 0, 24, 38);

  // the gatehouse, with a turret at each end
  k.fill(40, 79, 3, 22, 0, 38, k.stone);
  k.fill(39, 80, 2, 23, 39, 40, (x, y, z) => z === 39 ? 9 : 10);
  battlements(39, 80, 2, 23, 41);
  k.door(54, 65, 3, 22);
  for (const x of [50, 69]) {                                                    // a brazier on each side of the gate
    k.fill(x, x, 2, 2, 14, 19, 18);
    k.fill(x - 1, x + 1, 1, 3, 20, 20, 18);
    k.fill(x, x, 2, 2, 21, 23, 21);
  }
  k.fill(55, 64, 4, 4, 0, 21, (x, y, z) => x % 3 === 0 || z % 4 === 3 ? 18 : 22);   // portcullis
  for (const x of [46, 70]) k.fill(x, x, 3, 3, 26, 30, 31);
  banner(57, 2, 28, 37);
  for (const [x0, x1] of [[37, 46], [73, 82]]) {
    k.fill(x0, x1, 2, 11, 0, 56, k.stone);
    k.fill(x0 - 1, x1 + 1, 1, 12, 57, 58, (x, y, z) => z === 57 ? 9 : 10);
    battlements(x0 - 1, x1 + 1, 1, 12, 59);
    k.spire((x0 + x1) / 2, 6.5, 5, 60, 12);
    for (const z of [20, 38]) k.fill((x0 + x1) >> 1, (x0 + x1) >> 1, 2, 2, z, z + 4, 31);
  }

  // the great keep in the yard
  k.fill(33, 86, 41, 94, 0, 3, k.stone);
  k.fill(34, 85, 42, 93, 0, 56, k.stone);
  k.fill(33, 86, 41, 94, 57, 58, (x, y, z) => z === 57 ? 9 : 10);
  battlements(33, 86, 41, 94, 59);
  for (const [x0, y0] of [[32, 40], [76, 40], [32, 84], [76, 84]]) {              // turrets on its corners
    k.fill(x0, x0 + 11, y0, y0 + 11, 0, 68, k.stone);
    k.fill(x0 - 1, x0 + 12, y0 - 1, y0 + 12, 69, 70, (x, y, z) => z === 69 ? 9 : 10);
    battlements(x0 - 1, x0 + 12, y0 - 1, y0 + 12, 71);
    k.spire(x0 + 5.5, y0 + 5.5, 6.5, 72, 12);
  }
  k.door(52, 67, 42, 18);
  for (const x of [38, 76]) { k.pane(x, x + 3, 42, 22, 32, true); k.pane(x, x + 3, 42, 40, 48, true); }
  for (const x of [50, 68]) k.pane(x, x + 1, 42, 38, 46, false);
  for (const [x, out] of [[34, -1], [85, 1]]) for (const y of [52, 66, 80]) { k.sidePane(x, out, y, y + 4, 22, 32); k.sidePane(x, out, y, y + 4, 40, 48); }
  banner(44, 41, 8, 30); banner(71, 41, 8, 30);
  k.fill(52, 67, 64, 79, 59, 76, k.stone);                                       // the tower of the keep
  k.fill(51, 68, 63, 80, 77, 78, (x, y, z) => z === 77 ? 9 : 10);
  battlements(51, 68, 63, 80, 79);
  for (const z of [64, 70]) slits(52, 67, 64, 79, z, [5, 10]);
  k.spire(59.5, 71.5, 10, 80, 16);
  k.fill(59, 60, 71, 72, 96, 106, 7);                                            // flagpole
  k.fill(61, 72, 71, 71, 100, 105, (x, y, z) => z === 102 ? 17 : 4);
  k.fill(55, 62, 24, 31, 0, 3, k.stone);                                         // a well in the yard
  k.fill(56, 61, 25, 30, 3, 3, 25);
  return k.done();
}

const createVoxelLumber = voxelBuilding(lumberModel);
const createVoxelMining = voxelBuilding(miningModel);
const createVoxelMarket = voxelBuilding(marketModel);
const createVoxelStable = voxelBuilding(stableModel);
const createVoxelWorkshop = voxelBuilding(workshopModel);
const createVoxelFortress = voxelBuilding(fortressModel);

// The way into the mountain. The back of the model goes against the rock.
function mineModel() {
  const k = voxelKit(40, 40, 38);
  const rock = (x, y, z) => [9, 9, 8, 11, 10, 24][k.luck((x + y) >> 1, z >> 1, 13) % 6];
  for (const [x0, x1, y0, y1, z0, z1] of [[4, 8, 26, 39, 0, 25], [31, 35, 26, 39, 0, 25], [4, 35, 25, 39, 26, 30],
    [9, 29, 27, 39, 31, 33], [14, 24, 29, 39, 34, 35], [2, 3, 30, 39, 0, 11], [36, 37, 31, 39, 0, 8],
    [3, 6, 22, 25, 0, 5], [33, 36, 23, 26, 0, 3]]) {
    k.fill(x0, x1, y0, y1, z0, z1, rock);
  }
  for (let x = 4; x <= 35; x++) if (k.luck(x, 1, 2) < 40) k.put(x, 24, 26 + k.luck(x, 2, 3) % 5, rock(x, 24, 0));   // jutting stones
  k.fill(9, 30, 29, 39, 0, 23, 31);                                              // the dark tunnel
  k.fill(9, 30, 26, 28, 0, 23, 0);
  for (const y of [19, 27]) {                                                    // timber frames
    for (const x of [8, 30]) k.fill(x, x + 1, y, y + 1, 0, 22, 27);
    k.fill(7, 32, y, y + 1, 23, 24, 7);
    for (const [x, d] of [[10, 1], [29, -1]]) for (let i = 0; i < 3; i++) k.put(x + i * d, y, 20 + i, 27);
  }
  for (let y = 1; y <= 34; y += 4) k.fill(14, 25, y, y + 1, 0, 0, 22);           // sleepers and rails
  for (const x of [16, 23]) k.fill(x, x, 0, 34, 1, 1, 18);
  heap(k, 34, 10, 4, 4, 9, 17);
  heap(k, 34, 17, 3, 3, 9, 29);
  k.fill(2, 7, 8, 13, 0, 4, (x, y, z) => z === 0 || z === 4 ? 13 : 12);           // crate of ore
  k.fill(3, 6, 9, 12, 5, 5, 17);
  for (let i = 0; i < 9; i++) k.put(3 + (i >> 1), 18, i, 12);                     // pickaxe leaning
  k.fill(5, 9, 18, 18, 8, 8, 18);
  k.fill(8, 9, 18, 18, 17, 19, 21);                                               // lantern on the post
  return k.done();
}
function mineCartModel() {
  const k = voxelKit(12, 10, 12);
  for (const x of [1, 10]) for (const y of [1, 7]) k.fill(x, x, y, y + 1, 0, 2, 18);
  k.fill(2, 9, 1, 8, 2, 2, 22);
  k.fill(2, 9, 1, 8, 3, 7, (x) => x % 3 ? 13 : 12);
  k.fill(1, 10, 0, 9, 8, 8, 18);
  k.fill(3, 8, 2, 7, 8, 9, 9);
  for (const [x, y, c] of [[3, 3, 17], [4, 5, 17], [7, 3, 29], [6, 6, 29], [8, 6, 17]]) k.fill(x, x + 1, y, y + 1, 9, 10, c);
  return k.done();
}
let mineCart = null;
function mineExtras(group, owner) {
  const cart = voxelHouse(mineCart ??= buildVoxels(mineCartModel(), 0.1), owner).group;
  cart.position.z = 0.9;
  group.add(cart);
  const heads = Array.from({ length: CAPACITY.mine }, (_, i) => {       // a lamp over the door for everyone inside
    const lamp = box(0.18, 0.22, 0.08, 0xffd75e);
    lamp.material.emissive.set(0x8a6a10);
    lamp.position.set(-1.35 + i * 0.3, 2.8, -0.46);
    lamp.visible = false;
    group.add(lamp);
    return lamp;
  });
  return { cart, heads };
}

// The same model the other way round, for a river on the other side
function mirrored(model) {
  const [nx] = model.size, grid = model.grid.slice();
  for (let i = 0; i < grid.length; i += nx) grid.subarray(i, i + nx).reverse();
  return { ...model, grid };
}
// The dock's platform and boat house; the river is to the +x side
function dockModel() {
  const k = voxelKit(42, 42, 36);
  k.walls(5, 20, 15, 32, 8, 17);
  k.roof('y', 2, 23, 12, 35, 18, 0.95, [5, 20, 15, 32]);
  k.door(10, 15, 15, 12);
  k.sidePane(20, 1, 20, 24, 10, 14);
  const plank = (x, y, z) => z < 3 ? 22 : k.luck(y >> 2, x >> 3, 17) < 30 ? 13 : y % 4 === 3 ? 7 : 12;
  for (let x = 1; x <= 40; x++) {
    for (let y = 1; y <= 40; y++) if (x < 4 || x > 21 || y < 13 || y > 33) k.fill(x, x, y, y, 2, 3, plank);
  }
  for (const x of [1, 14, 27, 39]) for (const y of [1, 39]) k.fill(x, x + 1, y, y + 1, 0, 6, 27);
  for (const y of [14, 27]) for (const x of [1, 39]) k.fill(x, x + 1, y, y + 1, 0, 6, 27);
  for (const [x, y, z] of [[29, 30, 4], [34, 30, 4], [31, 30, 9], [28, 5, 4]]) {      // crates
    k.fill(x, x + 4, y, y + 4, z, z + 4, (i, j, h) => h === z || h === z + 4 || i === x || i === x + 4 ? 13 : 12);
  }
  for (const [x, y] of [[34, 22], [34, 16]]) {                                          // barrels
    k.fill(x, x + 3, y, y + 3, 4, 9, (i, j, z) => z === 5 || z === 8 ? 18 : 27);
    k.fill(x + 1, x + 2, y + 1, y + 2, 10, 10, 22);
  }
  for (const x of [23, 33]) k.fill(x, x, 9, 9, 4, 17, 7);                                // drying net
  k.fill(23, 33, 9, 9, 17, 17, 7);
  for (let x = 24; x <= 32; x++) for (let z = 8; z <= 16; z++) if ((x + z) % 3 === 0 || (x - z + 30) % 3 === 0) k.put(x, 9, z, 20);
  for (const [x, z] of [[26, 11], [29, 9], [31, 13]]) k.fill(x, x + 1, 8, 8, z, z, 29);  // fish
  k.fill(8, 14, 4, 9, 4, 6, (x, y, z) => (x + y + z) % 2 ? 19 : 12);                      // fish basket
  k.fill(9, 13, 5, 8, 7, 7, 29);
  k.fill(3, 4, 3, 4, 4, 19, 22);                                                          // lantern
  k.fill(2, 5, 2, 5, 20, 22, 21);
  k.fill(2, 5, 2, 5, 23, 23, 18);
  return k.done();
}
function pierModel(n) {
  const k = voxelKit(n, 18, 12);
  for (let x = 0; x < n; x++) {
    for (let y = 1; y <= 16; y++) k.put(x, y, 2, x % 4 === 3 ? 22 : k.luck(x >> 2, y >> 2, 19) < 30 ? 13 : 12);
    for (const y of [2, 15]) k.put(x, y, 1, 27);
  }
  for (let x = 6; x < n - 2; x += 12) for (const y of [0, 16]) k.fill(x, x + 1, y, y + 1, 0, 4, 27);
  for (const y of [0, 16]) k.fill(n - 2, n - 1, y, y + 1, 0, 9, 27);
  for (const y of [0, 16]) k.fill(n - 2, n - 1, y, y + 1, 7, 7, 20);                      // rope
  return k.done();
}
const dockParts = new Map();
const dockPart = (key, make) => {
  if (!dockParts.has(key)) dockParts.set(key, buildVoxels(make(), 0.1));
  return dockParts.get(key);
};
function createVoxelDock(x = riverX(0) - 6, z = 0, owner) {
  const side = Math.sign(riverX(z) - x) || 1;
  const length = Math.max(1, Math.abs(riverX(z) - x) - RIVER_HALF - 2 + 2.5);
  const turn = model => side > 0 ? model : mirrored(model);
  const { group } = voxelHouse(dockPart(`${side}`, () => turn(dockModel())), owner);
  const n = Math.round(length * 10);
  const pier = voxelHouse(dockPart(`${side} ${n}`, () => turn(pierModel(n))), owner).group;
  for (const piece of [...pier.children]) {
    piece.position.x = side * (2 + length / 2);
    group.add(piece);
  }
  return { group };
}

// A farmhouse among its cotton: the plants stand where the old ones did, so the gin's cotton lands on them
function cottonFarmModel() {
  const k = voxelKit(102, 102, 36), at = v => Math.round(v * 10) + 50, back = v => 50 - Math.round(v * 10);
  k.walls(39, 62, 43, 61, 7, 17);
  k.roof('x', 36, 65, 41, 64, 18, 0.85, [39, 62, 43, 61]);
  k.door(48, 53, 43, 12);
  for (const x of [42, 57]) k.pane(x, x + 2, 43, 7, 11, true);
  k.chimney(57, 55, 18, 29);
  for (const [x, y] of [[36, 37], [61, 36]]) {                                      // bales of cotton
    k.fill(x, x + 5, y, y + 4, 0, 4, (i, j, z) => i === x + 1 || i === x + 4 ? 13 : 20);
  }
  COTTON_PLANTS.forEach(([px, pz], n) => {
    const x = at(px), y = back(pz), tall = 3 + k.luck(n, 3, 21) % 2;
    k.fill(x, x, y, y, 0, tall, 27);
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      k.fill(x + i, x + i * 2, y + j, y + j * 2, 2, 2, 30);
      k.put(x + i, y + j, tall, k.luck(n, i + 2, j + 2) < 60 ? 20 : 30);
    }
    k.fill(x - 1, x + 1, y - 1, y + 1, tall + 1, tall + 2, (i, j, z) => Math.abs(i - x) + Math.abs(j - y) > 1 && z > tall + 1 ? 0 : 20);
    k.put(x, y, tall + 3, 20);
  });
  for (const px of [-4.9, 0, 4.9]) {                                                // fence posts
    for (const pz of [-4.9, 0, 4.9]) {
      if (!px && !pz) continue;
      k.fill(at(px) - 1, at(px), back(pz), back(pz) + 1, 0, 7, 7);
      k.fill(at(px) - 1, at(px), back(pz), back(pz) + 1, 8, 8, 22);
    }
  }
  return k.done();
}

const createOutpost = voxelBuilding(outpostModel);
const createVoxelMine = voxelBuilding(mineModel, mineExtras);
const createVoxelCottonFarm = voxelBuilding(cottonFarmModel);

// ---------- Designs ----------
// A building can have several looks; players pick theirs in the Gallery or while placing. A new
// design is one more line here. The first of each list is used until another is picked.
// `key` is what is remembered and sent to friends, so it must not change once it is out.
const DESIGNS = {
  house: [
    { key: 'chunky', name: 'Chunky house', create: createChunky, voxel: true },
  ],
  mill: [{ key: 'voxel', name: 'Voxel windmill', create: createWindmill, voxel: true }],
  tower: [{ key: 'voxel', name: 'Voxel watchtower', create: createWatchtower, voxel: true }],
  lighthouse: [{ key: 'voxel', name: 'Voxel lighthouse', create: createLighthouse, voxel: true }],
  outpost: [{ key: 'voxel', name: 'Timber outpost', create: createOutpost, voxel: true }],
  blacksmith: [{ key: 'voxel', name: 'Voxel smithy', create: createSmithy, voxel: true }],
  barracks: [{ key: 'voxel', name: 'Voxel barracks', create: createVoxelBarracks, voxel: true }],
  healer: [{ key: 'voxel', name: 'Voxel chapel', create: createChapel, voxel: true }],
  huntingLodge: [{ key: 'voxel', name: 'Voxel hunting lodge', create: createLodge, voxel: true }],
  library: [{ key: 'voxel', name: 'Voxel library', create: createLibrary, voxel: true }],
  townCenter: [{ key: 'voxel', name: 'Voxel town hall', create: createTownHall, voxel: true }],
  lumberCamp: [{ key: 'voxel', name: 'Voxel lumber camp', create: createVoxelLumber, voxel: true }],
  miningCamp: [{ key: 'voxel', name: 'Voxel mining camp', create: createVoxelMining, voxel: true }],
  market: [{ key: 'voxel', name: 'Voxel market', create: createVoxelMarket, voxel: true }],
  stable: [{ key: 'voxel', name: 'Voxel stable', create: createVoxelStable, voxel: true }],
  workshop: [{ key: 'voxel', name: 'Voxel siege workshop', create: createVoxelWorkshop, voxel: true }],
  fortress: [{ key: 'voxel', name: 'Voxel fortress', create: createVoxelFortress, voxel: true }],
  mine: [{ key: 'voxel', name: 'Voxel mine', create: createVoxelMine, voxel: true }],
  dock: [{ key: 'voxel', name: 'Voxel dock', create: createVoxelDock, voxel: true }],
  cottonFarm: [{ key: 'voxel', name: 'Voxel cotton farm', create: createVoxelCottonFarm, voxel: true }],
};
const PICKED = 'empireDesigns';
const picked = (() => { try { return JSON.parse(localStorage.getItem(PICKED)) ?? {}; } catch { return {}; } })();
const designOf = (type, key = picked[type]) => DESIGNS[type]?.find(d => d.key === key) ?? DESIGNS[type]?.[0];
function pickDesign(type, key) {
  picked[type] = key;
  try { localStorage.setItem(PICKED, JSON.stringify(picked)); } catch { /* private windows may refuse */ }
  const image = menu.querySelector(`[data-build="${type}"] img`);      // the build button shows the pick
  if (image && pictureOf) image.src = pictureOf(type, designOf(type));
}
const designPictures = {};
let pictureOf = null;       // set up with the menu pictures

// A soft dark skirt on the ground round a building, a little wider than its footprint, so it sits in the
// ground instead of resting on it. Flat, see-through, never clicked, and hidden along with its building.
let skirtTexture = null;
function groundShade(width) {
  if (!skirtTexture) {
    const size = 64, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d'), picture = context.createImageData(size, size);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = Math.abs(i + 0.5 - size / 2) / (size / 2), y = Math.abs(j + 0.5 - size / 2) / (size / 2);
        const edge = Math.pow(x ** 4 + y ** 4, 0.25), fade = THREE.MathUtils.smoothstep(edge, 0.5, 1);   // a rounded square
        picture.data.set([0, 0, 0, Math.round(255 * 0.42 * (1 - fade))], (j * size + i) * 4);
      }
    }
    context.putImageData(picture, 0, 0);
    skirtTexture = new THREE.CanvasTexture(canvas);
  }
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: skirtTexture, transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  skirt.rotation.x = -Math.PI / 2;
  skirt.scale.setScalar(width * 1.3);
  skirt.position.y = 0.05;
  skirt.raycast = () => {};
  skirt.userData.noShadow = true;
  return skirt;
}

function placeBuilding(type, x, z, gate, owner = me, look) {
  let axis;
  if (type === 'gate') {
    axis = gate?.axis ?? gateAxis(x, z);
    const wall = buildings.find(b => b.type === 'wall' && b.owner === owner && b.x === x && b.z === z);
    if (wall) removeBuilding(wall);
  }
  const create = { wall: createWall, gate: createGate, bridge: createBridge };
  const design = designOf(type, look ?? '');
  const { group, blades, door, heads, leaves, cart } = (design?.create ?? create[type])(x, z, owner);
  const half = BUILDINGS[type].size / 2;
  if (!design?.voxel) decorate(group, type);

  tint(group, owner.color, [BLUE]);
  const shines = !isBarrier(type) && type !== 'bridge' && !lowGraphics;
  if (shines) group.add(groundShade(half * 2));
  if (!isBarrier(type) && !['bridge', 'townCenter'].includes(type) && !design?.voxel) {    // a team flag at one corner
    const top = Math.min(new THREE.Box3().setFromObject(group).max.y, 3) + 1;
    const pole = box(0.1, top, 0.1, 0xdddddd), cloth = box(0.7, 0.45, 0.06, owner.color);
    pole.position.set(half - 0.2, top / 2, half - 0.2);
    cloth.position.set(half + 0.15, top - 0.25, half - 0.2);
    group.add(pole, cloth);
  }
  const rope = type === 'bridge' ? ropeAt(x, z) : null;           // between two cliffs, or over water
  const vertical = rope ? rope.axis === 'v' : type === 'bridge' && bridgeAxis(x, z) === 'v';
  const span = rope ? rope.span : type === 'bridge' ? (vertical ? streamSpanAt(x, z)?.length ?? 8 : bridgeSpan(z).length) : half * 2;
  if (vertical) group.rotation.y = Math.PI / 2;                    // over a branch the deck runs north to south
  const foundation = box(vertical ? half * 2 : span, 0.08, vertical ? span : half * 2, type === 'house' ? 0xb89a66 : 0x7a6240);    // light dirt round a house
  const base = heightAt(x, z);
  foundation.position.set(x, base + 0.04, z);
  foundation.material.visible = false;      // nothing to see: the trodden dirt of the ground is the floor
  group.position.set(x, base, z);
  scene.add(foundation, group);

  const building = { type, x, z, half, group, blades, door, heads, leaves, progress: 0, queue: [], trained: 0, passengers: [],
    hp: BUILDING_HP[type], maxHp: BUILDING_HP[type], owner, id: nextId++, look: design?.key ?? '' };
  if (shines) group.add(building.glow = nightPool(half * 2));
  group.traverse(part => { part.userData.building = building; });
  foundation.userData.building = building;
  building.foundation = foundation;
  if (type === 'bridge') Object.assign(building, { draw: Boolean(leaves), vertical, span, rope });
  if (rope) ropes++;
  if (type === 'mine') {                                        // turned so its back is in the mountain
    building.cart = cart;
    building.facing = mineFacing(x, z) ?? [0, -1];
    group.rotation.y = Math.atan2(-building.facing[0], -building.facing[1]);
  }
  if (type === 'tower') Object.assign(building, TOWER, { cooldown: 0, muzzle: 4.2 });
  if (type === 'fortress') Object.assign(building, FORTRESS, { cooldown: 0, muzzle: 6.5, volley: [] });
  if (type === 'bridge') {
    // Built from either end, since nobody can stand in the middle yet
    const reach = span / 2 + (rope ? 1.8 : 0.7);                 // on the cliff top, beside the first post
    building.spots = [-1, 1].flatMap(side => [-1.2, 0, 1.2].map(d => vertical
      ? new THREE.Vector2(x + d, z + side * reach)
      : new THREE.Vector2(x + side * reach, z + d)));
  }
  if (type === 'gate') {
    building.gate = gate ?? { axis, cells: [] };
    const along = building.gate.axis;
    building.gate.cells.push(building);
    building.gate.cells.sort((a, b) => a[along] - b[along]);
  }
  if (type === 'townCenter') building.tall = hallHeight(group);
  buildings.push(building);
  groundChanged(building);
  if (isBarrier(type) && !batching) dressBarriers();
  dressBuilding(building);
  startConstruction(building);
  if (!batching) afterBuilding();
  return building;
}

// Walking units need a new route around what has just gone up
function afterBuilding() {
  for (const v of [...units, ...bears]) {
    if (v.path.length) reroute(v, v.path.at(-1).clone());
  }
  updateStatus();
}

// Many blocks at once (a long wall): the slow tidying up is done once, after the last one
let batching = false;
function placeTogether(place) {
  const before = buildings.length;
  batching = true;
  try {
    place();
  } finally {
    batching = false;
  }
  if (buildings.length === before) return;
  dressBarriers();
  afterBuilding();
}

// Is there river, a stream or a lake within SHORE_REACH squares?
function nearWater(x, z) {
  if (isWaterAt(x, z) || Math.abs(x - riverX(z)) < RIVER_HALF + SHORE_REACH) return true;
  for (let r = 2; r <= SHORE_REACH; r += 2) for (let a = 0; a < 12; a++) if (isWaterAt(x + Math.cos(a * Math.PI / 6) * r, z + Math.sin(a * Math.PI / 6) * r)) return true;
  return false;
}

function canPlace(type, x, z, owner = me) {
  const half = BUILDINGS[type].size / 2;
  const edge = MAP_SIZE / 2 - half - 1;
  if (Math.abs(x) > edge || Math.abs(z) > edge) return false;
  if (![[-half, -half], [half, -half], [-half, half], [half, half]].every(([dx, dz]) => opened(x + dx, z + dz, owner.team))) return false;
  if (type !== 'bridge' && (!level(x, z, half - 0.01) || streamWet(x, z, half + 0.5))) return false;
  if (sites.some(s => s.kind !== 'relic' && !(s.kind === 'giant' && s.done) && Math.abs(x - s.x) < half + (s.kind === 'post' ? 3 : 2) && Math.abs(z - s.z) < half + (s.kind === 'post' ? 4 : 2))) return false;
  if (type === 'bridge') {
    const rope = ropeAt(x, z);
    if (rope) return Math.abs(x - rope.x) < 0.01 && Math.abs(z - rope.z) < 0.01 && canPlaceRope(rope);
  }
  if (type === 'bridge' && bridgeAxis(x, z) === 'v') {
    const span = streamSpanAt(x, z);
    if (!span || Math.abs(z - span.z) > 0.01) return false;
    return buildings.every(b => b.type === 'bridge'
      ? b.vertical ? Math.abs(x - b.x) >= BRIDGE_WIDTH + 2 || Math.abs(z - b.z) >= 8 : Math.hypot(x - b.x, z - b.z) > 12
      : Math.abs(x - b.x) >= half + b.half || Math.abs(z - b.z) >= span.length / 2 + b.half);
  }
  if (type === 'bridge') {
    const span = bridgeSpan(z);
    if (Math.abs(x - span.x) > 0.01) return false;
    if (FORDS.some(ford => Math.abs(z - ford) < FORD_HALF + BRIDGE_WIDTH / 2)) return false;
    return buildings.every(b => b.type === 'bridge'
      ? b.vertical || Math.abs(z - b.z) >= BRIDGE_WIDTH + 2
      : Math.abs(z - b.z) >= half + b.half || Math.abs(x - b.x) >= span.length / 2 + b.half);
  }
  if (type === 'lighthouse' && !nearWater(x, z)) return false;                 // a lighthouse only stands by the water
  if (type === 'mine' && !mineFacing(x, z)) return false;
  if (type === 'mine' && buildings.some(b => b.type === 'mine' && Math.hypot(b.x - x, b.z - z) < MINE_SPACING)) return false;     // mines keep their distance
  if (isBarrier(type)) {
    const [min, max] = riverSpan(z - half, z + half);
    const room = RIVER_HALF + half;
    if (x > min - room && x < max + room) return false;
    const clear = (other, space) => Math.abs(x - other.x) >= space || Math.abs(z - other.z) >= space;
    return buildings.every(b => clear(b, half + b.half)) && nodes.every(n => clear(n, half + 0.5));
  }
  if (type === 'dock') {
    // Only right on a bank, and not across a ford
    const side = Math.sign(x - riverX(z)) || -1;
    if (Math.abs(x - dockX(side, z)) > 0.01) return false;
    if (FORDS.some(ford => Math.abs(z - ford) < FORD_HALF + half + 0.5)) return false;
  } else {
    const [min, max] = riverSpan(z - half, z + half);
    const room = RIVER_HALF + half + 1;
    if (x > min - room && x < max + room) return false;
  }
  const covered = nodes.some(n =>
    Math.abs(x - n.x) < half + n.radius + 0.5 && Math.abs(z - n.z) < half + n.radius + 0.5);
  if (covered) return false;
  return buildings.every(b => {
    const room = half + b.half + (isBarrier(b.type) ? 0 : BUILDING_GAP);
    return Math.abs(x - b.x) >= room || Math.abs(z - b.z) >= room;
  });
}

