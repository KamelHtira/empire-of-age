'use strict';

// ---------- Settings ----------
let MAP_SIZE = 160;             // the lobby can choose a bigger one (buildWorld)
const BIG_MAP = 480;
let SPREAD = BIG_MAP / 320;         // the big layout is drawn for 320 and stretched to fit the size chosen
let BIG_LAYOUT = false;
// The map engine: when `on`, the world is made from a seed by layers instead of the fixed layout.
// What a friend needs to match it travels in `params`.
const ENGINE = { on: false, seed: 0, params: {}, placed: [] };
let wildBears = [];            // where the engine put bears, for placeBears         // the roomy layout (roads, forests, three trading posts) rather than the small one
let HEART = 160;                // the land every game starts with; MAP_SIZE adds the frontier round it
const RIVER_X = 0;              // the river zigzags north to south down the middle
const RIVER_BEND = 14;          // distance between bends
const RIVER_BLOCK = 0.5;        // one river pixel, same as the ground's: the curve is drawn in little blocks
const RIVER_HALF = 6;
const FORDS = [];               // no natural crossings: build a bridge
const FORD_HALF = 4.5;
const SAME_TYPE_RADIUS = 30;    // reach of a double click
const DOUBLE_PRESS = 350;       // milliseconds
const popCost = type => POP_COST[type] ?? 1;
const upgradeNote = key => { const u = UPGRADES[key];
  return u.stat === 'damage' ? ` (+${Math.round((UPGRADE - 1) * 100)}% damage)` : u.stat === 'hp' ? ` (+${Math.round((UPGRADE - 1) * 100)}% health)`
    : u.stat === 'siege' ? ` (+${Math.round((UPGRADE - 1) * 100)}% wall damage)` : u.stat === 'speed' ? ` (+${Math.round((SPEED_UP - 1) * 100)}% speed)`
    : key === 'tools' ? ` (+${Math.round((UPGRADE - 1) * 100)}% gathering)` : (UPGRADE_NOTES[key] ?? ''); };
for (const key in UPGRADES) COSTS[key] = UPGRADES[key].cost;
// Each player has their own resources, age and upgrades
const BLUE = 0x2a6bd4;
const UNIFORMS = [BLUE, 0xb03030, 0x2e7d46];     // recoloured to the owner's colour on units
const makePlayer = (name, color, team) => ({ name, color, team, stock: { ...START_STOCK }, upgrades: new Set(),
  age: 1, advancing: null, ringing: false, out: false,
  tally: { earned: 0, slain: 0, razed: 0 } });      // for the score: what was gathered, killed and knocked down (worth in resources)
const players = [];             // filled in when the game starts
let me = makePlayer('Blue', BLUE, 1);   // the player at this screen
// Where the time goes: lap('name') adds the time since the last lap to that name (the meter shows milliseconds per frame)
const timings = {};
let lapAt = performance.now();
const lap = name => { const now = performance.now(); timings[name] = (timings[name] ?? 0) + now - lapAt; lapAt = now; };
let started = false;
let guest = false;              // true when another browser is running the game
let nextId = 1;                 // every unit, building, resource and bear has its own number
let unlimited = false;          // free spending, for trying things out
const isEnemy = (a, b) => Boolean(a.owner && b.owner && a.owner.team !== b.owner.team);
const unlocked = (key, player = me) => (AGE_OF[key] ?? 1) <= player.age;

function tint(object, color, from) {
  object.traverse(mesh => {
    if (mesh.isMesh && from.includes(mesh.material.color.getHex())) mesh.material.color.set(color);
  });
}

// Many small boxes are slow to draw, so those that move together are drawn as one. The boxes
// stay where they are, hidden: upgrades change them, and then they are baked again.
// Units that look the same (type, team colour, hair, upgrades) end up with identical baked shapes. They
// share one copy: the same numbers are kept once and counted, and freed when the last unit lets go.
const sharedShapes = new Map();
function shareShape(geometry) {
  const a = geometry.attributes.position.array, c = geometry.attributes.color.array;
  const bits = new Uint32Array(a.buffer, a.byteOffset, a.length), tint = new Uint32Array(c.buffer, c.byteOffset, c.length);
  let h1 = 2166136261, h2 = 5381;
  for (let i = 0; i < bits.length; i++) { h1 = Math.imul(h1 ^ bits[i], 16777619); h2 = (Math.imul(h2, 33) + bits[i]) | 0; }
  for (let i = 0; i < tint.length; i++) { h1 = Math.imul(h1 ^ tint[i], 16777619); h2 = (Math.imul(h2, 33) + tint[i]) | 0; }
  const key = `${a.length}:${c.length}:${geometry.index?.count ?? 0}:${h1 >>> 0}:${h2 >>> 0}`, found = sharedShapes.get(key);
  if (found) {
    const fa = found.geometry.attributes.position.array, fc = found.geometry.attributes.color.array;
    let same = fa.length === a.length && fc.length === c.length;
    for (let i = 0; same && i < a.length; i++) if (fa[i] !== a[i]) same = false;
    for (let i = 0; same && i < c.length; i++) if (fc[i] !== c[i]) same = false;
    if (same) {
      found.users++;
      geometry.dispose();
      return found.geometry;
    }
    return geometry;                                    // a clash of keys: keep this one on its own
  }
  geometry.userData.shareKey = key;
  sharedShapes.set(key, { geometry, users: 1 });
  return geometry;
}
function freeShape(geometry) {
  const entry = geometry.userData.shareKey && sharedShapes.get(geometry.userData.shareKey);
  if (entry && entry.geometry === geometry) {
    if (--entry.users > 0) return;
    sharedShapes.delete(geometry.userData.shareKey);
  }
  geometry.dispose();
}

// Three.js works out the place of every object every frame, shown or not. These are used only while shown.
function hiddenMatrix(force) { if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force); }
function hiddenRaycast(raycaster, hits) { if (this.visible) THREE.Mesh.prototype.raycast.call(this, raycaster, hits); }

// Where a thing meets the ground it is darker, as if the earth took some of the light: 1 well above the
// ground, `1 - amount` right at it. A cheap stand-in for ambient occlusion that costs nothing while playing.
const GROUND_DARK = { amount: 0.24, unit: 0.38, tree: 0.5, house: 0.45 };
function nearGround(height, reach, amount = GROUND_DARK.amount) {
  return 1 - amount * (1 - Math.min(1, Math.max(0, height) / reach)) ** 1.5;
}

function bakeOne(parent, loose, single = false) {
  const old = parent.userData.baked;
  if (old) {
    parent.remove(old);
    freeShape(old.geometry);
    parent.userData.baked = null;
  }
  const pieces = parent.children.filter(m => m.isMesh && !loose.includes(m) && !m.children.length &&
    m.geometry.type === 'BoxGeometry' && (m.visible || m.userData.inBake));
  if (pieces.length < (single ? 1 : 2)) return;                 // (a lone box is drawn with the others, so it needs a shape too)
  const position = [], normal = [], color = [];
  for (const piece of pieces) {
    piece.updateMatrix();
    const grounded = Boolean(parent.userData.unit);                // people and animals stand on the ground
    if (parent.userData.unit?.voxel) cubed(piece, position, normal, color, grounded);
    else {
      const shape = piece.geometry.toNonIndexed().applyMatrix4(piece.matrix);
      position.push(...shape.attributes.position.array);
      normal.push(...shape.attributes.normal.array);
      const { r, g, b } = piece.material.color;
      for (let i = 0; i < shape.attributes.position.count; i++) {
        const dark = grounded ? nearGround(shape.attributes.position.getY(i), GROUND_DARK.unit) : 1;
        color.push(r * dark, g * dark, b * dark);
      }
      shape.dispose();
    }
    piece.visible = false;
    piece.userData.inBake = true;
    // from now on it costs nothing and cannot be clicked: the baked shape, the same size, stands in for both
    piece.updateMatrixWorld = hiddenMatrix;
    piece.raycast = hiddenRaycast;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  const baked = new THREE.Mesh(shareShape(geometry), new THREE.MeshLambertMaterial({ vertexColors: true }));
  Object.assign(baked.userData, { unit: parent.userData.unit, isBaked: true });
  parent.userData.baked = baked;
  parent.add(baked);
}

// A box as a skin of little cubes
const PIP = 0.09;
function cubed(piece, position, normal, color, grounded = false) {
  const { width, height, depth } = piece.geometry.parameters, size = [width, height, depth];
  const base = piece.material.color, seed = Math.round(piece.position.x * 97 + piece.position.y * 53 + piece.position.z * 31);
  const point = new THREE.Vector3(), facing = new THREE.Vector3();
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const across = Math.max(1, Math.round(size[u] / PIP)), up = Math.max(1, Math.round(size[v] / PIP));
    for (const side of [-1, 1]) {
      facing.set(0, 0, 0).setComponent(axis, side).transformDirection(piece.matrix);
      for (let i = 0; i < across; i++) {
        for (let j = 0; j < up; j++) {
          const shade = 0.86 + 0.28 * hash(i * 7 + axis * 13 + seed, j * 11 + side, 71);
          const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
            point.setComponent(axis, side * size[axis] / 2);
            point.setComponent(u, ((i + a) / across - 0.5) * size[u]);
            point.setComponent(v, ((j + b) / up - 0.5) * size[v]);
            return point.applyMatrix4(piece.matrix).toArray();
          });
          for (const k of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
            position.push(...corners[k]);
            normal.push(facing.x, facing.y, facing.z);
            const dark = grounded ? nearGround(corners[k][1], GROUND_DARK.unit) : 1;
            color.push(base.r * shade * dark, base.g * shade * dark, base.b * shade * dark);
          }
        }
      }
    }
  }
}

// People on foot get faces, hair and clothes made of small blocks
const VOXEL_FOLK = ['villager', 'discoverer', 'soldier', 'halberdier', 'archer', 'musketeer'];
const HAIR = [0x3a2414, 0x6b3f1d, 0xc78a3a, 0x1f1a17, 0x8a4b26];
function voxelPerson(unit) {
  if (unit.voxel) return;
  unit.voxel = true;
  const { group, arms, legs, hat } = unit.rig, type = unit.type, hero = type === 'discoverer';
  const luck = Math.floor(Math.random() * 100), hair = HAIR[luck % HAIR.length];
  const add = (w, h, d, color, x, y, z, to = group) => part(to, w, h, d, color, x, y, z);
  // face
  for (const x of [-0.09, 0.09]) add(0.09, 0.075, 0.012, 0xffffff, x, 1.34, 0.183);
  add(0.07, 0.1, 0.07, 0xd9a066, 0, 1.27, 0.2);
  add(0.13, 0.035, 0.015, 0x8a4a3a, 0, 1.18, 0.185);
  for (const x of [-0.14, 0.14]) add(0.06, 0.045, 0.012, 0xe8927a, x, 1.245, 0.184);
  // hair
  add(0.4, 0.26, 0.08, hair, 0, 1.35, -0.19);
  for (const x of [-0.19, 0.19]) add(0.05, 0.22, 0.24, hair, x, 1.36, -0.05);
  add(0.3, 0.07, 0.03, hair, 0.02, 1.45, 0.185);
  if (hero || type === 'musketeer') add(0.22, 0.05, 0.04, hair, 0, 1.215, 0.2);
  else if (luck % 3 === 0) add(0.34, 0.1, 0.06, hair, 0, 1.15, 0.17);             // a beard
  // shoulders, cuffs, soles and belt
  for (const arm of arms) {
    add(0.23, 0.09, 0.27, type === 'soldier' ? 0xaab0b8 : type === 'archer' ? DARK_GREEN : BLUE, 0, 0.02, 0, arm);
    add(0.2, 0.07, 0.24, type === 'soldier' ? 0x7d838c : type === 'archer' ? 0x6b4a2b : 0xf0e2bc, 0, -0.31, 0, arm);
  }
  for (const leg of legs) {
    add(0.26, 0.05, 0.37, 0x2b1b10, 0, -0.545, 0.04, leg);
    add(0.25, 0.07, 0.29, hero ? 0x8a5a2b : type === 'soldier' ? 0xaab0b8 : 0x5c3d22, 0, -0.37, 0, leg);
  }
  add(0.1, 0.085, 0.03, 0xf0c040, 0, 0.58, 0.205);
  if (hero) {
    add(0.4, 0.09, 0.42, 0xc0392b, 0, 1.1, 0);                                    // scarf
    add(0.12, 0.2, 0.04, 0xc0392b, 0.1, 0.99, 0.21);
    for (let i = 0; i < 5; i++) add(0.1, 0.09, 0.02, 0x6b4a2b, -0.2 + i * 0.09, 1.02 - i * 0.09, 0.197);   // strap
    add(0.13, 0.13, 0.04, 0xf0c040, -0.19, 0.6, 0.21);                            // compass
    add(0.58, 0.07, 0.08, GOLD, 0, 0.42, -0.27);                                  // hem of the cape
    add(0.76, 0.06, 0.24, 0xcdb27a, 0, 1.52, -0.09);                                   // rounder helmet brim
    add(0.42, 0.06, 0.56, 0xcdb27a, 0, 1.52, -0.09);
    add(0.28, 0.09, 0.26, 0xd9c08a, 0, 1.8, -0.09);
  } else if (type === 'soldier') {
    add(0.48, 0.08, 0.3, 0x8a9099, 0, 1.49, -0.03);                               // rim and crown of the helmet
    add(0.3, 0.08, 0.48, 0x8a9099, 0, 1.49, -0.03);
    add(0.32, 0.09, 0.32, 0xaab0b8, 0, 1.64, -0.03);
    add(0.09, 0.14, 0.34, BLUE, 0, 1.73, -0.05);                                  // crest in the team colour
    add(0.42, 0.1, 0.42, 0x7d838c, 0, 1.09, 0);                                   // mail at the neck
    add(0.3, 0.44, 0.03, BLUE, 0, 0.82, 0.2);                                     // tabard with a golden cross
    add(0.07, 0.24, 0.02, 0xf0c040, 0, 0.86, 0.222);
    add(0.19, 0.07, 0.02, 0xf0c040, 0, 0.89, 0.222);
    add(0.32, 0.2, 0.03, BLUE, 0, 0.47, 0.205);
    for (const [h, d, y] of [[0.7, 0.06, -0.28], [0.06, 0.58, -0.28]]) add(0.04, h, d, 0x9aa0a8, -0.21, y, 0.08, arms[0]);   // shield bands
    add(0.04, 0.06, 0.58, 0x9aa0a8, -0.21, 0.01, 0.08, arms[0]);
    add(0.04, 0.06, 0.58, 0x9aa0a8, -0.21, -0.57, 0.08, arms[0]);
  } else if (type === 'halberdier') {
    add(0.6, 0.04, 0.3, 0x8a9099, 0, 1.47, -0.02);                                // a rounder brim to the helmet
    add(0.09, 0.14, 0.04, 0xaab0b8, 0, 1.36, 0.2);                                // nose guard
    add(0.42, 0.08, 0.42, 0x7d838c, 0, 1.09, 0);                                  // collar of the cuirass
    add(0.07, 0.26, 0.02, 0xe9c34a, 0, 0.9, 0.23);                                // gold ridge down the breast
    add(0.2, 0.2, 0.04, BLUE, 0, 0.45, 0.205);
  } else if (type === 'archer') {
    add(0.5, 0.1, 0.24, DARK_GREEN, 0, 1.52, -0.1);                               // a deep hood and its point
    add(0.24, 0.12, 0.2, 0x2a6b3d, 0, 1.63, -0.14);
    add(0.12, 0.1, 0.14, DARK_GREEN, 0, 1.62, -0.28);
    add(0.5, 0.11, 0.44, 0x2a6b3d, 0, 1.08, -0.02);                               // cowl on the shoulders
    add(0.54, 0.6, 0.05, DARK_GREEN, 0, 0.78, -0.215);                            // short cloak
    for (let i = 0; i < 5; i++) add(0.1, 0.09, 0.02, 0x6b4a2b, -0.2 + i * 0.09, 1.02 - i * 0.09, 0.197);
    add(0.14, 0.18, 0.08, 0x8a5a2b, 0.2, 0.55, 0.22);                             // belt pouch
    for (const x of [-0.16, -0.08]) add(0.05, 0.09, 0.05, 0xc0392b, x, 1.4, -0.3);   // fletching
  } else if (type === 'musketeer') {
    add(0.7, 0.05, 0.24, 0x2c2c34, 0, 1.51, -0.08);                               // broad brim and a long feather
    add(0.3, 0.08, 0.28, 0x2c2c34, 0, 1.76, -0.08);
    add(0.38, 0.05, 0.36, BLUE, 0, 1.56, -0.08);
    for (let i = 0; i < 4; i++) add(0.08, 0.09, 0.1, i % 2 ? 0xffffff : 0xc0392b, 0.19, 1.72 + i * 0.05, 0.02 - i * 0.09);
    add(0.4, 0.07, 0.4, 0xf4f1e6, 0, 1.09, 0);                                    // white collar
    for (const y of [0.68, 0.8, 0.92]) add(0.05, 0.05, 0.02, 0xf0c040, 0, y, 0.225);
    add(0.58, 0.2, 0.05, BLUE, 0, 0.45, -0.19);                                   // coat tails
    add(0.12, 0.18, 0.1, 0x6b4226, 0.24, 0.56, 0.2);                              // powder flask
  } else {
    group.remove(hat[0], hat[1]);                                                 // a rounder straw hat
    add(0.64, 0.06, 0.34, 0xd9b45a, 0, 1.51, -0.08);
    add(0.42, 0.06, 0.54, 0xd9b45a, 0, 1.51, -0.08);
    add(0.38, 0.12, 0.34, 0xc9a04a, 0, 1.59, -0.08);
    add(0.4, 0.05, 0.36, BLUE, 0, 1.565, -0.08);
    add(0.26, 0.09, 0.24, 0xd9b45a, 0, 1.69, -0.08);
    add(0.3, 0.07, 0.4, 0xf0e2bc, 0, 1.09, 0);                                    // collar
    for (const x of [-0.15, 0.15]) add(0.05, 0.2, 0.02, 0xc9b88a, x, 0.99, 0.198);   // apron straps
    add(0.22, 0.14, 0.03, 0xb3a074, 0, 0.66, 0.245);                              // its pocket
  }
  belongTo(unit);
}

// Horses get manes, socks and tack, and their riders faces and kit, in the same small blocks
const VOXEL_RIDERS = ['scout', 'horseman', 'horseArcher', 'knight'];
function voxelRider(unit) {
  if (unit.voxel) return;
  unit.voxel = true;
  const { body, rider, arms, knees, neck, tail } = unit.mount, type = unit.type, knight = type === 'knight';
  const add = (to, w, h, d, color, x, y, z) => part(to, w, h, d, color, x, y, z);
  const dark = 0x2b1b10, gold = 0xf0c040, steel = 0xaab0b8, iron = 0x7d838c;
  const hair = HAIR[Math.floor(Math.random() * HAIR.length)];

  // the horse: forelock, mane, blaze, nostrils and bridle
  add(neck, 0.13, 0.09, 0.11, dark, 0, 0.8, 0.22);
  for (const t of [-0.24, -0.08, 0.09, 0.26]) add(neck, 0.13, 0.13, 0.12, dark, 0, 0.32 + t * 0.9, -0.13 + t * 0.43);
  add(neck, 0.09, 0.02, 0.4, type === 'horseArcher' ? 0x8a6236 : 0xf4f1e6, 0, 0.756, 0.42);
  for (const x of [-0.06, 0.06]) add(neck, 0.05, 0.05, 0.02, dark, x, 0.57, 0.805);
  add(neck, 0.32, 0.32, 0.05, 0x5c3d22, 0, 0.6, 0.55);
  for (const x of [-0.165, 0.165]) add(neck, 0.02, 0.07, 0.07, gold, x, 0.6, 0.55);
  knees.forEach(knee => add(knee, 0.15, 0.12, 0.16, knight ? steel : type === 'horseman' ? 0xf4f1e6 : dark, 0, -0.21, 0));
  add(tail, 0.2, 0.3, 0.18, dark, 0, -0.42, -0.07);
  add(tail, 0.12, 0.18, 0.12, dark, 0, -0.63, -0.08);
  add(body, 0.72, 0.05, 0.58, gold, 0, 0.995, -0.08);                          // hem of the saddle cloth
  add(body, 0.12, 0.12, 0.09, 0x5c3d22, 0, 1.33, 0.15);                        // saddle horn and back
  add(body, 0.42, 0.12, 0.07, 0x5c3d22, 0, 1.33, -0.32);
  for (const x of [-0.37, 0.37]) add(body, 0.14, 0.22, 0.24, 0x8a5a2b, x, 1.0, -0.52);    // saddlebags

  // the rider's face, shoulders and boots
  for (const x of [-0.09, 0.09]) add(rider, 0.09, 0.075, 0.012, 0xffffff, x, 0.74, 0.173);
  add(rider, 0.07, 0.09, 0.07, 0xd9a066, 0, 0.675, 0.19);
  add(rider, 0.12, 0.033, 0.015, 0x8a4a3a, 0, 0.59, 0.176);
  add(rider, 0.38, 0.25, 0.08, hair, 0, 0.74, -0.18);
  for (const x of [-0.18, 0.18]) add(rider, 0.05, 0.2, 0.22, hair, x, 0.75, -0.04);
  add(rider, 0.1, 0.08, 0.03, gold, 0, 0.05, 0.18);
  for (const x of [-0.39, 0.39]) add(rider, 0.22, 0.04, 0.12, iron, x, -0.51, 0.1);       // stirrups
  for (const arm of arms) {
    add(arm, 0.2, 0.1, 0.25, knight ? steel : type === 'horseman' ? steel : type === 'scout' ? 0x9a7a4a : DARK_GREEN, 0, 0.03, 0);
    add(arm, 0.17, 0.07, 0.22, knight ? iron : type === 'horseman' ? iron : 0x6b4a2b, 0, -0.27, 0);
  }

  if (type === 'horseman') {
    add(rider, 0.46, 0.08, 0.28, 0x8a9099, 0, 0.9, -0.03);
    add(rider, 0.28, 0.08, 0.46, 0x8a9099, 0, 0.9, -0.03);
    add(rider, 0.3, 0.09, 0.3, steel, 0, 1.05, -0.03);
    add(rider, 0.09, 0.14, 0.32, BLUE, 0, 1.14, -0.05);                          // crest
    add(rider, 0.4, 0.09, 0.4, iron, 0, 0.52, 0);                                // mail at the neck
    add(rider, 0.07, 0.24, 0.02, gold, 0, 0.3, 0.17);
    add(rider, 0.19, 0.07, 0.02, gold, 0, 0.34, 0.17);
    for (const [h, d, y] of [[0.52, 0.06, -0.24], [0.06, 0.46, -0.24]]) add(arms[0], 0.03, h, d, iron, -0.17, y, 0.06);
  } else if (knight) {
    add(rider, 0.3, 0.09, 0.3, steel, 0, 1.11, 0);
    for (let i = 0; i < 4; i++) add(rider, 0.13, 0.12, 0.14, i % 2 ? 0xf4f1e6 : BLUE, 0, 1.3 + i * 0.07, -0.06 - i * 0.11);   // plume
    add(rider, 0.3, 0.44, 0.03, BLUE, 0, 0.34, 0.205);                           // tabard with a golden cross
    add(rider, 0.07, 0.26, 0.02, gold, 0, 0.38, 0.228);
    add(rider, 0.2, 0.07, 0.02, gold, 0, 0.42, 0.228);
    add(rider, 0.44, 0.62, 0.05, BLUE, 0, 0.24, -0.22);                          // cloak
    add(neck, 0.32, 0.04, 0.34, steel, 0, 0.765, 0.36);                          // the horse's head plate
    add(neck, 0.08, 0.12, 0.08, gold, 0, 0.84, 0.44);
    for (const side of [-1, 1]) {                                                // cloth hanging at the flanks
      add(body, 0.04, 0.3, 0.9, BLUE, side * 0.41, 0.72, -0.02);
      add(body, 0.05, 0.06, 0.92, gold, side * 0.41, 0.55, -0.02);
    }
    add(arms[0], 0.03, 0.4, 0.08, gold, -0.19, -0.24, 0.06);
    add(arms[0], 0.03, 0.08, 0.3, gold, -0.19, -0.18, 0.06);
  } else if (type === 'scout') {                                                  // a light cap with a feather, a cloak and a satchel
    add(rider, 0.42, 0.07, 0.42, 0x6b4a2b, 0, 0.9, 0);
    add(rider, 0.3, 0.12, 0.3, 0x8a6236, 0, 0.99, 0);
    add(rider, 0.05, 0.05, 0.3, 0xc0392b, 0.17, 1.08, -0.08);                     // the feather
    add(rider, 0.4, 0.58, 0.05, 0x6f8a52, 0, 0.26, -0.2);                         // a green cloak
    add(rider, 0.12, 0.5, 0.05, 0x8a6236, -0.17, 0.3, 0.17);                      // the satchel strap across the chest
    add(body, 0.26, 0.24, 0.16, 0xc08a45, -0.38, 1.05, -0.45);                    // satchel on the horse
    add(arms[1], 0.07, 0.07, 0.36, 0x3a3d42, 0, -0.28, 0.2);                      // a spyglass in the hand
    add(arms[1], 0.1, 0.1, 0.08, 0xf0c040, 0, -0.28, 0.4);
  } else {
    add(rider, 0.48, 0.1, 0.24, DARK_GREEN, 0, 0.93, -0.1);                      // a deep hood and its point
    add(rider, 0.22, 0.11, 0.2, 0x2a6b3d, 0, 1.04, -0.13);
    add(rider, 0.11, 0.1, 0.13, DARK_GREEN, 0, 1.02, -0.27);
    add(rider, 0.48, 0.1, 0.42, 0x2a6b3d, 0, 0.52, -0.02);                       // cowl
    add(rider, 0.44, 0.54, 0.05, DARK_GREEN, 0, 0.24, -0.19);
    for (let i = 0; i < 5; i++) add(rider, 0.09, 0.08, 0.02, 0x6b4a2b, -0.17 + i * 0.08, 0.46 - i * 0.085, 0.167);
    for (const x of [-0.14, -0.06]) add(rider, 0.05, 0.09, 0.05, 0xc0392b, x, 0.81, -0.27);
  }
  belongTo(unit);
}
// A solid of little cubes filling a box, drawn in shades of whatever colour its mesh is given,
// so that upgrades can still repaint it. `shade` gets a cube's place, -1 to 1 each way, and says
// how bright it is, or nothing where there is no cube.
function cubeSolid(width, height, depth, nx, ny, nz, shade) {
  const count = [nx, ny, nz], size = [width / nx, height / ny, depth / nz], cells = new Map();
  const at = (i, n) => (i + 0.5) / n * 2 - 1;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      for (let k = 0; k < nz; k++) {
        const tone = shade(at(i, nx), at(j, ny), at(k, nz));
        if (tone) cells.set(`${i} ${j} ${k}`, { cube: [i, j, k], tone: tone * (0.9 + 0.2 * hash(i * 7 + k, j * 11 + k, 91)) });
      }
    }
  }
  const position = [], normal = [], color = [];
  for (const { cube, tone } of cells.values()) {
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (const side of [-1, 1]) {
        const beyond = [...cube];
        beyond[axis] += side;
        if (cells.has(beyond.join(' '))) continue;
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
          const corner = [...cube];
          corner[axis] += side > 0 ? 1 : 0;
          corner[u] += a;
          corner[v] += b;
          return corner.map((n, i) => (n - count[i] / 2) * size[i]);
        });
        for (const i of side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
          position.push(...corners[i]);
          normal.push(axis === 0 ? side : 0, axis === 1 ? side : 0, axis === 2 ? side : 0);
          color.push(tone, tone, tone);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}
const solids = new Map();                    // each shape worked out once
function reshape(mesh, key, make) {
  if (!solids.has(key)) solids.set(key, make());
  mesh.geometry = solids.get(key);
  mesh.material.vertexColors = true;
  mesh.material.needsUpdate = true;
}
// A round tube along z: rings stand proud of it, and a mouth is hollow
const tube = (w, d, across, along, rings, mouth) => () => cubeSolid(w, w, d, across, across, along, (x, y, z) => {
  const round = Math.hypot(x, y), ring = rings.some(at => Math.abs(z - at) < 1.2 / along);
  if (round > (ring ? 1.18 : 0.98)) return null;
  if (mouth && z > 1 - 2.5 / along && round < 0.45) return z > 1 - 1 / along ? null : 0.2;
  return ring ? 0.66 : y > 0.4 ? 1.25 : 1;
});
// An iron rim, a hub and eight spokes
const wheelSolid = (width, radius) => () => cubeSolid(width + 0.04, radius * 2, radius * 2, 3, 13, 13, (x, y, z) => {
  const round = Math.hypot(y, z);
  if (round > 1.04) return null;
  if (round > 0.72) return 0.48;
  if (round < 0.3) return 0.7;
  if (Math.abs(x) > 0.4) return null;                        // spokes are thinner than the rim
  return Math.abs(y) < 0.1 || Math.abs(z) < 0.1 || Math.abs(Math.abs(y) - Math.abs(z)) < 0.12 ? 1.25 : null;
});

// Guns and the ram: carriages with iron straps, round barrels and spoked wheels
const VOXEL_SIEGE = ['cannon', 'culverin', 'ram'];
function voxelSiege(unit) {
  if (unit.voxel) return;
  unit.voxel = true;
  const { group, type } = unit, pieces = [...group.children];
  const add = (w, h, d, color, x, y, z, to = group) => part(to, w, h, d, color, x, y, z);
  const wood = 0x8a6236, deep = 0x5c3d22, iron = 0x3a3d42, brass = 0xc89a3a, rope = 0xc9b184;
  for (const wheel of unit.wheels) {
    wheel.clear();                                           // the old cross of spokes
    const width = type === 'ram' ? 0.2 : type === 'cannon' ? 0.18 : 0.14;
    reshape(wheel, `wheel ${width} ${wheel.radius}`, wheelSolid(width, wheel.radius));
    add(width + 0.14, 0.12, 0.12, iron, 0, 0, 0, wheel);     // axle cap
  }
  if (type === 'cannon') {
    reshape(pieces[3], 'cannon barrel', tube(0.55, 1.9, 7, 21, [-0.9, -0.3, 0.35], false));
    reshape(pieces[4], 'cannon mouth', tube(0.68, 0.25, 8, 4, [], true));
    add(1.4, 0.14, 0.14, iron, 0, 0.45, 0);                  // axle
    for (const x of [-0.37, 0.37]) {                         // stepped cheeks that hold the barrel
      add(0.16, 0.22, 0.95, wood, x, 0.78, -0.08);
      add(0.16, 0.14, 0.5, wood, x, 0.95, 0.04);
      add(0.18, 0.07, 0.22, iron, x, 1.05, 0.04);
      for (const z of [-0.45, 0.3]) add(0.18, 0.26, 0.08, iron, x, 0.77, z);
      add(0.04, 0.16, 0.34, BLUE, x * 1.24, 0.78, -0.2);     // the owner's colour
    }
    add(0.36, 0.16, 0.14, deep, 0, 0.72, -0.62);             // breech wedge and knob
    add(0.2, 0.2, 0.16, iron, 0, 0.95, -0.66);
    add(0.3, 0.14, 0.26, iron, 0, 0.2, -1.42);               // the foot of the trail
    add(0.06, 0.06, 1.3, deep, 0.56, 0.72, -0.2);            // rammer
    add(0.13, 0.13, 0.2, rope, 0.56, 0.72, 0.52);
  } else if (type === 'culverin') {
    reshape(pieces[3], 'culverin barrel', tube(0.3, 3.1, 4, 41, [-0.95], false));
    for (const i of [4, 5, 6]) reshape(pieces[i], `culverin band ${i === 6}`, tube(0.42, 0.14, 6, 2, [], i === 6));
    add(1.18, 0.12, 0.12, iron, 0, 0.58, -0.1);
    for (const x of [-0.29, 0.29]) {
      add(0.13, 0.22, 1.05, wood, x, 0.86, -0.18);
      add(0.13, 0.12, 0.45, wood, x, 1.02, -0.1);
      for (const z of [-0.6, 0.22]) add(0.15, 0.24, 0.07, brass, x, 0.85, z);
      add(0.04, 0.14, 0.4, BLUE, x * 1.3, 0.86, -0.3);
    }
    add(0.18, 0.18, 0.16, brass, 0, 1.05, -0.88);
    add(0.1, 0.1, 0.1, brass, 0, 1.05, -1.0);
    add(0.26, 0.12, 0.24, iron, 0, 0.2, -1.7);
  } else {
    for (const side of [-1, 1]) {                            // a steep roof of boards, row on row
      for (let row = 0; row < 4; row++) {
        add(0.24, 0.12, 2.36, row % 2 ? 0x6e4a2a : wood, side * (0.8 - row * 0.19), 1.86 + row * 0.11, 0);
      }
      add(0.06, 0.1, 2.4, BLUE, side * 0.92, 1.79, 0);       // trim and hangings in the owner's colour
      for (const z of [-0.45, 0.45]) {
        add(0.04, 0.34, 0.34, BLUE, side * 0.7, 1.55, z);
        add(0.05, 0.08, 0.36, 0xf0c040, side * 0.7, 1.38, z);
      }
      add(0.12, 0.12, 1.9, deep, side * 0.6, 0.62, 0);       // floor beams
      for (let i = 0; i < 5; i++) {                          // braces
        for (const end of [-1, 1]) add(0.09, 0.13, 0.13, deep, side * 0.6, 0.72 + i * 0.2, end * (0.74 - i * 0.13));
      }
    }
    add(0.16, 0.16, 2.5, deep, 0, 2.3, 0);                   // ridge
    for (const z of [-1.1, 1.1]) {
      add(1.3, 0.12, 0.12, deep, 0, 1.66, z);
      add(0.12, 0.5, 0.12, deep, 0, 1.95, z);
    }
    for (const z of [-0.45, 0.9]) add(0.06, 0.62, 0.06, rope, 0, 1.38, z);   // the log hangs on ropes
    for (const x of [-0.45, 0.45]) {                         // the crew under their helmets
      add(0.34, 0.1, 0.34, 0x8a9099, x, 1.45, -0.5);
      add(0.22, 0.07, 0.22, 0xaab0b8, x, 1.53, -0.5);
      for (const e of [-0.07, 0.07]) add(0.05, 0.05, 0.02, 0x2b1b10, x + e, 1.27, -0.34);
    }
    for (const z of [-0.8, -0.1, 0.6, 1.3]) add(0.52, 0.52, 0.11, iron, 0, 0.9, z, unit.log);
    add(0.36, 0.36, 0.14, iron, 0, 0.9, 2.1, unit.log);
    for (const x of [-0.36, 0.36]) add(0.12, 0.3, 0.22, brass, x, 0.98, 1.72, unit.log);     // ram's horns
  }
  belongTo(unit);
}
// Boats: a planked hull with a pointed bow, rigging, and whoever and whatever is aboard
const VOXEL_BOATS = ['boat', 'warboat'];
const hullSolid = () => cubeSolid(1.1, 0.5, 2.6, 11, 5, 26, (x, y, z) => {
  const beam = (z > 0.3 ? 1 - ((z - 0.3) / 0.7) ** 2 * 0.82 : z < -0.75 ? 0.84 : 1) * (y < -0.5 ? 0.64 : y < -0.1 ? 0.84 : 1.02);
  if (Math.abs(x) > beam) return null;
  if (y > 0.5 && Math.abs(x) < beam - 0.22 && z > -0.9 && z < 0.82) return null;       // the open deck
  if (y > 0.5) return 1.3;                                                             // the rail
  return Math.round(y * 2) % 2 ? 0.82 : 1.05;                                          // rows of planks
});
function voxelBoat(unit) {
  if (unit.voxel) return;
  unit.voxel = true;
  const { group, type, fishNet: net } = unit, war = type === 'warboat', pieces = [...group.children];
  const add = (w, h, d, color, x, y, z, to = group) => part(to, w, h, d, color, x, y, z);
  const wood = 0x8a6236, deep = 0x5c3d22, gold = 0xf2c230, rope = 0xc9b184, iron = 0x3a3d42, cloth = 0xf4f1e6;
  reshape(pieces[0], 'hull', hullSolid);
  pieces[0].position.set(0, 0.3, 0.25);
  pieces[1].visible = false;                                                           // the hull has its own bow now
  for (const side of [-1, 1]) {
    add(0.04, 0.09, 1.7, BLUE, side * 0.565, 0.42, -0.05);                             // the owner's colour along the side
    for (const z of [-0.7, 0, 0.6]) add(0.08, 0.14, 0.1, deep, side * 0.5, 0.56, z);   // rail posts
    add(0.015, 1.25, 0.015, rope, side * 0.22, 1.15, 0).rotation.z = side * 0.36;      // stays
  }
  add(0.14, 0.34, 0.14, deep, 0, 0.6, -1.0);                                           // stern post and rudder
  add(0.08, 0.42, 0.24, deep, 0, 0.2, -1.12);
  add(0.08, 0.08, 0.55, deep, 0, 0.62, 1.6);                                           // bowsprit
  for (const y of [1.08, 2.02]) add(0.09, 0.08, 1.02, deep, 0, y, -0.46);              // boom and yard
  for (const side of [-1, 1]) {
    for (const y of [1.33, 1.73]) add(0.01, 0.13, 0.86, war ? cloth : BLUE, side * 0.033, y, -0.45);    // stripes on the sail
  }
  add(0.14, 0.1, 0.14, deep, 0, 2.12, 0);                                              // masthead and pennant
  add(0.04, 0.16, 0.3, war ? gold : BLUE, 0, 2.24, -0.17);
  add(0.04, 0.08, 0.14, war ? gold : BLUE, 0, 2.24, -0.38);
  add(0.24, 0.08, 0.24, rope, 0.22, 0.47, 0.55);                                       // a coil of rope
  add(0.12, 0.05, 0.12, deep, 0.22, 0.52, 0.55);
  if (war) {
    for (const side of [-1, 1]) {
      add(0.1, 0.1, 0.1, iron, side * 0.71, 0.45, -0.6);                               // boss on the shield
      for (const z of [0.05, 0.55]) add(0.08, 0.14, 0.18, 0x17181c, side * 0.54, 0.27, z);    // gun ports
    }
    add(0.82, 0.1, 0.72, deep, 0, 1.04, -0.75);                                        // cabin roof and windows
    for (const x of [-0.18, 0.18]) add(0.16, 0.16, 0.04, 0xffd36b, x, 0.8, -1.06);
    add(0.22, 0.22, 0.24, gold, 0, 1.0, 1.56);                                         // a golden beast at the prow
    add(0.14, 0.1, 0.14, gold, 0, 0.98, 1.72);
  } else {
    add(0.44, 0.24, 0.36, wood, -0.2, 0.56, 0.52);                                     // the catch in its crate
    for (const [x, z, color] of [[-0.3, 0.46, 0xa9c6d4], [-0.14, 0.56, 0xf2a15a], [-0.22, 0.6, 0xa9c6d4]]) add(0.2, 0.07, 0.09, color, x, 0.71, z);
    reshape(net.children[2], 'net', () => cubeSolid(0.64, 0.08, 0.64, 9, 1, 9,
      (x, y, z) => Math.abs(x) > 0.8 || Math.abs(z) > 0.8 ? 0.75 : Math.round((x + 1) * 4.5) % 2 || Math.round((z + 1) * 4.5) % 2 ? null : 1.1));
    add(0.42, 0.09, 0.42, 0xd9b866, 0, 1.24, -0.2, net);                               // the fisher's straw hat and face
    add(0.24, 0.1, 0.24, 0xd9b866, 0, 1.33, -0.2, net);
    for (const x of [-0.06, 0.06]) add(0.05, 0.05, 0.02, 0x2b1b10, x, 1.11, -0.065, net);
    for (const x of [-0.22, 0.22]) add(0.09, 0.26, 0.12, 0xf1c27d, x, 0.74, -0.1, net);
  }
  belongTo(unit);
}
// Whichever way a unit is made of little blocks, if it is one that is
const voxelUnit = unit => {
  if (VOXEL_FOLK.includes(unit.type)) voxelPerson(unit);
  else if (VOXEL_RIDERS.includes(unit.type)) voxelRider(unit);
  else if (VOXEL_SIEGE.includes(unit.type)) voxelSiege(unit);
  else if (VOXEL_BOATS.includes(unit.type)) voxelBoat(unit);
};

// The parts an animation moves one at a time stay separate
const LOOSE = { cannon: [3, 4], culverin: [3, 4, 5, 6] };

function bake(unit) {
  if (unit.water && !unit.voxel) return;
  const { group, rig, gear, mount } = unit;
  const loose = (LOOSE[unit.type] ?? []).map(i => group.children[i]).concat(gear?.arrow ?? []);
  if (group.userData.baked) group.remove(group.userData.baked);         // keep the numbering steady
  const parents = [group, ...(rig ? [...rig.legs, ...rig.arms] : []), gear?.spear, gear?.bow, gear?.lance, gear?.gun,
    ...(mount ? [mount.body, mount.rider, ...mount.arms, ...mount.hips, ...mount.knees, mount.neck, mount.tail] : []),
    ...(unit.wheels ?? []), unit.log, unit.fishNet];
  const together = INSTANCED.includes(unit.type) && Boolean(unit.rig || unit.mount);
  for (const parent of parents) if (parent) bakeOne(parent, loose, together);
  makeLod(unit);
  if (together) instanceUnit(unit, parents.filter(Boolean));
}
const INSTANCED = ['villager', 'soldier', 'halberdier', 'archer', 'musketeer', 'scout', 'horseman', 'horseArcher', 'knight'];     // drawn together (see below)

