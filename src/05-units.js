'use strict';
// ---------- Villagers ----------
const units = [];

// A dark strip with a coloured one on top: shown while something is hurt or selected
const BAR_HEIGHT = 0.13;
function createHealthBar(height) {
  const bar = new THREE.Group();
  const strip = (color, order) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, depthWrite: false }));
    sprite.renderOrder = order;
    bar.add(sprite);
    return sprite;
  };
  bar.back = strip(0x14100c, 10);
  bar.fill = strip(0x4cd137, 11);
  bar.position.y = height;
  bar.visible = false;
  setBar(bar, 1, 1.1);
  return bar;
}

// Empties from the right, and goes green, then yellow, then red
function setBar(bar, fraction, width = bar.width) {
  bar.width = width;
  const left = THREE.MathUtils.clamp(fraction, 0.001, 1);
  bar.back.scale.set(width + 0.08, BAR_HEIGHT + 0.07, 1);
  bar.fill.scale.set(width * left, BAR_HEIGHT, 1);
  bar.fill.center.set(0.5 / left, 0.5);
  bar.fill.material.color.set(left > 0.6 ? 0x4cd137 : left > 0.3 ? 0xf5c518 : 0xff3b30);
}

function updateHealthBars() {
  for (const v of [...units, ...bears]) {
    // only the ones you picked, or that were hit a moment ago: a whole battle of bars hides the battle
    v.healthBar.visible = Boolean(v.selected) || (v.hp < v.maxHp && performance.now() - (v.hurtAt ?? -1e9) < 4000);
    if (v.healthBar.visible) setBar(v.healthBar, v.hp / v.maxHp, Math.max(0.8, v.radius * 1.7));
  }
  for (const b of buildings) {
    if (b.hp < b.maxHp || b === activeBuilding) showHealth(b);
    else if (b.healthBar) b.healthBar.visible = false;
  }
}

// Tools pivot at the hand, so rotating the group swings them
function createTools() {
  const wood = 0x8a5a2b, plain = 0xb9925a;      // tool heads start out wooden
  const part = (w, h, d, color, x, y, z) => {
    const mesh = box(w, h, d, color);
    mesh.position.set(x, y, z);
    return mesh;
  };
  const tool = (...parts) => {
    const group = new THREE.Group();
    group.position.set(0.45, 0.65, 0.15);
    group.add(...parts);
    group.visible = false;
    return group;
  };

  const heads = [
    part(0.1, 0.32, 0.36, plain, 0, 0.8, 0.18),
    part(0.1, 0.12, 0.85, plain, 0, 0.9, 0),
    part(0.45, 0.1, 0.22, plain, 0, 0.98, 0.14),
  ];
  const axe = tool(
    part(0.1, 1, 0.1, wood, 0, 0.4, 0),
    heads[0]);
  const pickaxe = tool(
    part(0.1, 1, 0.1, wood, 0, 0.4, 0),
    heads[1]);
  const basket = tool(
    part(0.55, 0.32, 0.4, 0xc08a45, 0, 0, 0),
    part(0.06, 0.28, 0.06, wood, -0.24, 0.28, 0),
    part(0.06, 0.28, 0.06, wood, 0.24, 0.28, 0),
    part(0.54, 0.06, 0.06, wood, 0, 0.42, 0));
  heads.push(basket.children[3]);        // the basket handle gets a metal band
  basket.position.set(0.1, 0.55, 0.5);

  const hoe = tool(
    part(0.1, 1.1, 0.1, wood, 0, 0.45, 0),
    heads[2]);

  const berries = part(0.42, 0.14, 0.28, 0xd63b5b, 0, 0.2, 0);
  basket.add(berries);
  const hammer = tool(
    part(0.1, 0.8, 0.1, wood, 0, 0.3, 0),
    part(0.22, 0.22, 0.45, plain, 0, 0.72, 0));
  heads.push(hammer.children[1]);
  return { wood: axe, gold: pickaxe, food: basket, farm: hoe, hammer, berries, heads };
}

// Loads held in front, one for each thing that can be carried (food goes in the basket)
function createLoads() {
  const load = parts => {
    const group = new THREE.Group();
    for (const [w, h, d, color, x, y, z] of parts) part(group, w, h, d, color, x, y, z);
    group.visible = false;
    return group;
  };
  return {
    wood: load([...[[-0.04, -0.09], [-0.04, 0.09], [0.12, 0]].flatMap(([y, z]) => [
      [0.82, 0.15, 0.15, 0x7a4e2a, 0, y, z], [0.84, 0.11, 0.11, 0xd9b27a, 0, y, z]])]),
    gold: load([[0.5, 0.16, 0.34, 0x8a6236, 0, -0.08, 0], [0.22, 0.2, 0.22, 0xf2c230, -0.12, 0.08, 0],
      [0.2, 0.17, 0.2, 0xffd454, 0.12, 0.06, 0.04], [0.16, 0.16, 0.16, 0xffe680, 0.01, 0.2, -0.02]]),
    metal: load([[0.5, 0.11, 0.17, 0x8598ad, 0, -0.06, -0.09], [0.5, 0.11, 0.17, 0x9fb2c4, 0, -0.06, 0.09],
      [0.5, 0.11, 0.17, 0xc9d8e6, 0, 0.06, 0]]),
  };
}

const SKIN = 0xf1c27d, TROUSERS = 0x4a3b2a, BOOT = 0x2b1b10, WOOD = 0x7a5a36, DARK_GREEN = 0x1f4f2e;

// A box inside another object, and a pivot for a limb to swing on
function part(parent, w, h, d, color, x, y, z) {
  const mesh = box(w, h, d, color);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function joint(parent, x, y, z) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

// Clicking any part of someone picks them
const belongTo = unit => unit.group.traverse(piece => { piece.userData.unit = unit; });

// Everyone on foot: legs, torso, arms and head. The arm at index 1 holds the weapon or tool.
function createBody() {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';                    // so a fall goes over backwards, whichever way they face
  const legs = [-0.15, 0.15].map(x => {
    const leg = joint(group, x, 0.55, 0);
    part(leg, 0.22, 0.42, 0.26, TROUSERS, 0, -0.21, 0);
    part(leg, 0.24, 0.14, 0.34, BOOT, 0, -0.48, 0.04);
    return leg;
  });
  const torso = part(group, 0.56, 0.55, 0.38, BLUE, 0, 0.82, 0);
  part(group, 0.58, 0.1, 0.4, BOOT, 0, 0.58, 0);
  const arms = [-0.37, 0.37].map(x => {
    const arm = joint(group, x, 1.05, 0);
    part(arm, 0.18, 0.36, 0.22, BLUE, 0, -0.14, 0);
    part(arm, 0.15, 0.22, 0.17, SKIN, 0, -0.43, 0);
    return arm;
  });
  const head = part(group, 0.36, 0.36, 0.36, SKIN, 0, 1.3, 0);
  for (const x of [-0.09, 0.09]) part(group, 0.06, 0.06, 0.02, BOOT, x, 1.34, 0.19);
  return { group, legs, arms, torso, head };
}

function createVillager(x, z) {
  const rig = createBody();
  const { group } = rig;
  rig.hat = [
    part(group, 0.6, 0.06, 0.6, 0xd9b45a, 0, 1.5, 0),           // straw hat
    part(group, 0.34, 0.16, 0.34, 0xc9a04a, 0, 1.6, 0),
    part(group, 0.42, 0.4, 0.06, 0xc9b88a, 0, 0.72, 0.21),      // apron
  ];

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 0.75, 24),
    new THREE.MeshBasicMaterial({ color: 0x7CFC00, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;

  const healthBar = createHealthBar(1.95);
  group.add(ring, healthBar);
  const tools = createTools();
  for (const name of ['wood', 'gold', 'farm', 'hammer']) {       // held in the hand
    tools[name].position.set(0, -0.45, 0.06);
    tools[name].scale.setScalar(0.85);
    rig.arms[1].add(tools[name]);
  }
  tools.food.position.set(0, 0.78, 0.45);                        // the basket is carried in front
  group.add(tools.food);
  tools.load = createLoads();
  for (const load of Object.values(tools.load)) {
    load.position.set(0, 0.8, 0.42);
    group.add(load);
  }
  group.position.set(x, 0, z);
  scene.add(group);

  const villager = { type: 'villager', ...STATS.villager, maxHp: STATS.villager.hp, healthBar, cooldown: 0, target: null, repath: 0, group, ring, rig, selected: false, path: [], best: Infinity, stuck: 0, job: null, queue: [], gather: null, cargo: { kind: null, amount: 0 } };
  villager.tools = tools;
  belongTo(villager);
  units.push(villager);
  return villager;
}


function createSoldier(x, z) {
  // Same movement and selection as a villager, with its own look
  const soldier = createVillager(x, z);
  Object.assign(soldier, STATS.soldier, { type: 'soldier', maxHp: STATS.soldier.hp });
  delete soldier.range;                                       // the villager's bow does not come with the job
  const { group, arms, hat } = soldier.rig;
  group.remove(...hat);
  part(group, 0.44, 0.18, 0.44, 0x9aa0a8, 0, 1.52, 0);                    // helmet
  part(group, 0.08, 0.2, 0.06, 0x9aa0a8, 0, 1.36, 0.2);                   // nose guard
  const spear = joint(arms[1], 0.02, -0.45, 0.1);
  part(spear, 0.07, 1.9, 0.07, WOOD, 0, 0.35, 0);
  const tip = part(spear, 0.15, 0.3, 0.1, 0xd8dde3, 0, 1.43, 0);
  const shield = part(arms[0], 0.1, 0.62, 0.5, 0x8a5a2b, -0.15, -0.28, 0.08);
  const boss = part(arms[0], 0.06, 0.18, 0.18, 0x9aa0a8, -0.22, -0.28, 0.08);
  soldier.gear = { spear, tip, shield, boss };
  soldier.healthBar.position.y = 2.6;
  belongTo(soldier);
  return soldier;
}

function createArcher(x, z) {
  const archer = createVillager(x, z);
  Object.assign(archer, STATS.archer, { type: 'archer', maxHp: STATS.archer.hp });
  const { group, arms, hat } = archer.rig;
  group.remove(...hat);
  part(group, 0.46, 0.16, 0.46, DARK_GREEN, 0, 1.53, -0.02);              // hood
  part(group, 0.44, 0.34, 0.1, DARK_GREEN, 0, 1.32, -0.21);
  part(group, 0.22, 0.6, 0.18, 0x6b4a2b, -0.12, 0.95, -0.29);             // quiver
  part(group, 0.18, 0.14, 0.14, 0xeeeeee, -0.12, 1.3, -0.29);             // fletching
  const bow = joint(arms[0], -0.02, -0.45, 0.12);
  const limbs = [[0.08, 0.6, 0.08, 0, 0], [0.08, 0.3, 0.08, 0.4, -0.08], [0.08, 0.3, 0.08, -0.4, -0.08]]
    .map(([w, h, d, y, z2]) => part(bow, w, h, d, 0xc08a45, 0, y, z2));
  part(bow, 0.02, 1.05, 0.02, 0xeeeeee, 0, 0, -0.14);                     // string
  const arrow = part(bow, 0.05, 0.05, 0.6, 0xf5e6b8, 0, 0, 0.1);
  arrow.visible = false;
  archer.gear = { bow, limbs, arrow };
  belongTo(archer);
  return archer;
}

function createDiscoverer(x, z) {
  const hero = createVillager(x, z);
  Object.assign(hero, STATS.discoverer, { type: 'discoverer', maxHp: STATS.discoverer.hp });
  const { group, arms, hat } = hero.rig;
  group.remove(...hat);
  part(group, 0.64, 0.07, 0.36, 0xcdb27a, 0, 1.52, -0.09);                     // wide explorer's helmet
  part(group, 0.42, 0.22, 0.36, 0xd9c08a, 0, 1.65, -0.09);
  part(group, 0.44, 0.07, 0.38, GOLD, 0, 1.58, -0.09);
  part(group, 0.56, 0.86, 0.07, BLUE, 0, 0.82, -0.27);                    // cape in the team colour
  part(group, 0.46, 0.34, 0.22, 0x6b4a2b, 0, 0.92, -0.4);                 // pack and bedroll
  part(group, 0.56, 0.16, 0.18, 0x8a5a2b, 0, 1.17, -0.4);
  const spear = joint(arms[1], 0.02, -0.45, 0.1);                         // staff with a pennant
  part(spear, 0.07, 2.2, 0.07, WOOD, 0, 0.5, 0);
  const tip = part(spear, 0.14, 0.26, 0.1, GOLD, 0, 1.73, 0);
  part(spear, 0.04, 0.34, 0.55, BLUE, 0, 1.4, -0.3);
  part(arms[0], 0.1, 0.16, 0.12, 0x6e4a28, -0.02, -0.56, 0.04);               // a flintlock pistol in the other hand
  part(arms[0], 0.08, 0.4, 0.08, 0x33363c, -0.02, -0.76, 0.1);
  part(arms[0], 0.11, 0.05, 0.11, GOLD, -0.02, -0.95, 0.1);
  hero.gear = { spear, tip };
  group.scale.setScalar(1.18);
  hero.healthBar.position.y = 2.7;
  belongTo(hero);
  return hero;
}

// A fallen Discoverer comes back to a town center after a while
function updateHeroes(dt) {
  for (const player of players) {
    if (!player.heroBack || player.out) continue;
    player.heroBack = Math.max(0.01, player.heroBack - dt);
    if (player.heroBack > 0.01) continue;
    const home = buildings.find(b => b.owner === player && b.type === 'townCenter' && b.progress >= 1);
    if (!home) continue;                          // waits until there is a town to return to
    player.heroBack = 0;
    spawn('discoverer', home.x, home.z + TC_SIZE / 2 + 4.6, player);
    tell(player, 'Your Discoverer has returned');
    updateStatus();
  }
}

function createBoat(x, z) {
  const group = new THREE.Group();
  const add = (mesh, px, py, pz) => { mesh.position.set(px, py, pz); group.add(mesh); };
  add(box(1, 0.45, 2, 0x7a4e2a), 0, 0.3, 0);
  add(box(0.6, 0.45, 0.5, 0x7a4e2a), 0, 0.3, 1.2);
  add(box(0.1, 1.6, 0.1, 0xdddddd), 0, 1.3, 0);
  add(box(0.06, 0.9, 0.9, 0xf4f1e6), 0, 1.55, -0.45);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.3, 1.5, 32),
    new THREE.MeshBasicMaterial({ color: 0x7CFC00, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  ring.visible = false;
  const healthBar = createHealthBar(2.6);
  // Rod and net, only out while fishing
  const net = new THREE.Group();
  for (const [w, h, d, color, px, py, pz] of [
    [0.07, 0.07, 1.5, 0x8a6236, 0, 0.9, 1.6], [0.02, 0.8, 0.02, 0xeeeeee, 0, 0.5, 2.3],
    [0.6, 0.08, 0.6, 0xc9b88a, 0, 0.1, 2.3], [0.35, 0.35, 0.35, 0x2a6bd4, 0, 0.75, -0.2], [0.26, 0.26, 0.26, 0xf1c27d, 0, 1.08, -0.2],
  ]) {
    const mesh = box(w, h, d, color);
    mesh.position.set(px, py, pz);
    net.add(mesh);
  }
  net.visible = false;
  group.add(ring, healthBar, net);
  group.position.set(x, 0, z);
  scene.add(group);

  const boat = { type: 'boat', water: true, ...STATS.boat, maxHp: STATS.boat.hp, healthBar, cooldown: 0,
    target: null, repath: 0, group, ring, selected: false, path: [], best: Infinity, stuck: 0,
    job: null, gather: null, cargo: { kind: 'food', amount: 0 }, passengers: [] };
  group.traverse(part => { part.userData.unit = boat; });
  boat.fishNet = net;                             // `net` is taken: a friend's screen keeps the host's word there
  units.push(boat);
  return boat;
}

// Bigger, with rails and a red sail
function createWarBoat(x, z) {
  const ship = createBoat(x, z);
  Object.assign(ship, STATS.warboat, { type: 'warboat', maxHp: STATS.warboat.hp });
  ship.fishNet.clear();
  ship.group.children[3].material.color.set(0xb03030);
  ship.group.scale.setScalar(1.3);
  for (const side of [-1, 1]) {
    attach(ship, 0.1, 0.25, 2, 0x5c3d22, side * 0.52, 0.65, 0);
    attach(ship, 0.3, 0.3, 0.3, 0xf2c230, side * 0.55, 0.45, -0.6);        // shields
  }
  attach(ship, 0.7, 0.5, 0.6, 0x8a6236, 0, 0.75, -0.75);                   // stern cabin
  attach(ship, 0.16, 0.5, 0.16, 0x5c3d22, 0, 0.7, 1.5);                    // figurehead
  return ship;
}

// ---------- The war giant ----------
// Built of small cubes like everyone else, but cut away at the corners so that he is all steps and lumps.
// Everything that moves together is one mesh, so he costs about a dozen draw calls.
const GIANT_PIP = 0.1;                       // finer cubes, cut round at the corners, and shaded softly where cubes meet
const GIANT_SHADE = [0.6, 0.78, 0.9, 1];
const giantShapes = new Map();               // each moving piece, worked out once
function giantShape(key, blocks) {
  if (giantShapes.has(key)) return giantShapes.get(key);
  const position = [], normal = [], colors = [], base = new THREE.Color(), point = new THREE.Vector3();
  const turn = new THREE.Matrix4();
  for (const [w, h, d, color, x, y, z, rz = 0] of blocks()) {
    const size = [w, h, d], seed = Math.round(x * 97 + y * 53 + z * 31);
    base.set(color);
    turn.makeRotationZ(rz).setPosition(x, y, z);
    const count = size.map(v => Math.max(1, Math.round(v / GIANT_PIP))), cell = size.map((v, i) => v / count[i]);
    const cells = new Map();
    for (let i = 0; i < count[0]; i++) for (let j = 0; j < count[1]; j++) for (let k = 0; k < count[2]; k++) {
      const at = [i, j, k];
      let out = 0;                             // how far out towards the block's edges
      at.forEach((n, axis) => { if (count[axis] > 2) out += Math.abs((n + 0.5) / count[axis] * 2 - 1) ** 2.5; });
      if (out > 1.3 + 0.12 * hash(i * 3 + seed, j * 5 + k, 17)) continue;
      cells.set(`${i} ${j} ${k}`, { at, tone: 0.9 + 0.2 * hash(i * 7 + k * 13 + seed, j * 11 + k, 71) });
    }
    for (const { at, tone } of cells.values()) {
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3, v = (axis + 2) % 3;
        for (const side of [-1, 1]) {
          const beyond = [...at];
          beyond[axis] += side;
          if (cells.has(beyond.join(' '))) continue;
          const ao = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {           // darker in the corners where cubes meet
            const near = (du, dv) => { const p = [...beyond]; p[u] += du; p[v] += dv; return cells.has(p.join(' ')) ? 1 : 0; };
            const du = a ? 1 : -1, dv = b ? 1 : -1, s1 = near(du, 0), s2 = near(0, dv), c = near(du, dv);
            return s1 && s2 ? 0 : 3 - (s1 + s2 + c);
          });
          const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
            const corner = [...at];
            corner[axis] += side > 0 ? 1 : 0;
            corner[u] += a;
            corner[v] += b;
            return point.fromArray(corner.map((n, i) => (n - count[i] / 2) * cell[i])).applyMatrix4(turn).toArray();
          });
          const facing = new THREE.Vector3().setComponent(axis, side).transformDirection(turn);
          const flip = ao[0] + ao[2] < ao[1] + ao[3];
          const order = side > 0 ? (flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]) : (flip ? [1, 3, 2, 1, 0, 3] : [0, 2, 1, 0, 3, 2]);
          for (const k of order) {
            position.push(...corners[k]);
            normal.push(facing.x, facing.y, facing.z);
            const shade = tone * GIANT_SHADE[ao[k]];
            colors.push(base.r * shade, base.g * shade, base.b * shade);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  giantShapes.set(key, geometry);
  return geometry;
}

// Adds him to a group and hands back the pieces that move
function makeGiantModel(group) {
  const SKIN_G = 0xb5715a, SHADE = 0x935642, HAIR_G = 0xb4451f, CLOTH = 0x3f3a38, FUR = 0x2f2a28;
  const IRON = 0x6d737c, STEEL = 0x9aa0a8, BARK = 0x6b4a2b, STONE = 0x83868c, GILT = 0xf0c040, BONE = 0xf4ead0;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });       // his own, so he alone fades when he falls
  const sashMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, color: BLUE });     // takes the owner's colour
  const piece = (parent, key, blocks, paint = material) => {
    const mesh = new THREE.Mesh(giantShape(key, blocks), paint);
    parent.add(mesh);
    return mesh;
  };
  const legs = [-0.55, 0.55].map(x => {
    const hip = joint(group, x, 1.7, 0);
    piece(hip, 'thigh', () => [[0.76, 0.9, 0.84, SKIN_G, 0, -0.4, 0]]);
    const knee = joint(hip, 0, -0.82, 0);
    piece(knee, 'shin', () => [[0.64, 0.7, 0.72, SKIN_G, 0, -0.3, 0], [0.74, 0.2, 0.82, CLOTH, 0, -0.48, 0],
      [0.86, 0.32, 1.12, SHADE, 0, -0.72, 0.16], ...[-0.27, 0, 0.27].map(t => [0.2, 0.18, 0.14, SKIN_G, t, -0.79, 0.76]),
      [0.76, 0.46, 0.18, IRON, 0, -0.12, 0.38]]);
    return { hip, knee };
  });
  const upper = joint(group, 0, 1.7, 0);
  piece(upper, 'trunk', () => [
    [1.7, 0.9, 1.16, SKIN_G, 0, 0.42, 0], [2.3, 1.1, 1.36, SKIN_G, 0, 1.36, 0], [1.7, 0.56, 0.6, SHADE, 0, 1.85, -0.6],
    ...[-0.52, 0.52].map(x => [0.94, 0.42, 0.12, SHADE, x, 1.42, 0.7]),
    [1.84, 0.34, 1.3, CLOTH, 0, 0.08, 0], [0.42, 0.34, 0.1, GILT, 0, 0.08, 0.68],
    [0.8, 0.86, 0.14, FUR, 0, -0.45, 0.6], [1.5, 0.8, 0.14, FUR, 0, -0.42, -0.6], ...[-0.82, 0.82].map(x => [0.14, 0.55, 0.9, FUR, x, -0.3, 0]),
    [1.12, 0.34, 1.34, IRON, -1.34, 2.02, 0], [0.82, 0.2, 1.02, STEEL, -1.38, 2.26, 0],
    ...[-0.36, 0.36].map(z => [0.14, 0.34, 0.14, STEEL, -1.5, 2.5, z])]);
  const sash = piece(upper, 'sash', () => [...Array.from({ length: 9 }, (_, i) => [0.34, 0.26, 0.1, 0xffffff, -0.92 + i * 0.22, 1.82 - i * 0.2, 0.74]),
    [0.4, 0.62, 0.1, 0xffffff, 0.86, -0.22, 0.72]], sashMaterial);
  const head = joint(upper, 0, 1.95, 0.42);
  piece(head, 'head', () => [
    [1.06, 0.92, 0.92, SKIN_G, 0, 0.42, 0], [1.14, 0.2, 0.2, SHADE, 0, 0.62, 0.44], [0.3, 0.36, 0.28, SHADE, 0, 0.3, 0.52],
    [0.58, 0.1, 0.06, 0x4a1f16, 0, 0.09, 0.47], ...[-0.22, 0.22].map(x => [0.1, 0.22, 0.1, BONE, x, 0.16, 0.51]),
    ...[-0.6, 0.6].map(x => [0.16, 0.34, 0.26, SHADE, x, 0.45, -0.02]),
    [1.16, 0.34, 1.02, IRON, 0, 0.92, -0.02], [0.8, 0.2, 0.7, STEEL, 0, 1.16, -0.02], [0.14, 0.42, 0.08, IRON, 0, 0.6, 0.55],
    ...[-1, 1].flatMap(x => [[0.34, 0.2, 0.2, BONE, x * 0.72, 0.96, 0], [0.18, 0.36, 0.18, BONE, x * 0.86, 1.2, 0]]),
    [0.86, 0.3, 0.24, HAIR_G, 0, -0.06, 0.42],
    ...[-0.22, 0.22].flatMap(x => [...[0, 1, 2].map(i => [0.22 - i * 0.03, 0.2, 0.18, HAIR_G, x, -0.3 - i * 0.22, 0.46]), [0.2, 0.08, 0.2, GILT, x, -0.86, 0.46]])]);
  const dark = new THREE.MeshBasicMaterial({ color: 0x241407 });
  const eyes = [-0.24, 0.24].map(x => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.04), dark);
    eye.position.set(x, 0.47, 0.475);
    head.add(eye);
    return eye;
  });
  const lids = piece(head, 'lids', () => [-0.24, 0.24].map(x => [0.22, 0.14, 0.06, SHADE, x, 0.47, 0.48]));
  lids.visible = false;
  const arms = [-1.38, 1.38].map((x, i) => {
    const side = i ? 1 : -1, arm = joint(upper, x, 1.66, 0);
    piece(arm, `arm ${i}`, () => [[0.82, 0.66, 0.98, SKIN_G, side * 0.04, 0.02, 0], [0.6, 0.9, 0.68, SKIN_G, side * 0.08, -0.6, 0],
      [0.74, 0.9, 0.82, SKIN_G, side * 0.12, -1.42, 0.04], [0.8, 0.3, 0.88, CLOTH, side * 0.12, -1.64, 0.04],
      [0.84, 0.6, 0.86, SHADE, side * 0.12, -2.08, 0.06], ...(i ? [] : [[0.84, 0.5, 0.92, IRON, -0.12, -1.3, 0.04]])]);
    return arm;
  });
  const club = joint(arms[1], 0.12, -2.08, 0.1);
  piece(club, 'hammer', () => [[0.3, 1.3, 0.3, BARK, 0, 0.3, 0], [0.26, 0.9, 0.26, BARK, 0, 1.4, 0], [0.9, 0.94, 1.36, STONE, 0, 2.3, 0],
    ...[-0.5, 0.5].map(z => [0.98, 1.02, 0.14, IRON, 0, 2.3, z]), [0.4, 0.14, 0.4, GILT, 0, 1.8, 0]]);
  return { legs, upper, head, arms, club, eyes, lids, sash };
}

const smooth = t => t * t * (3 - 2 * t);
const glide = (a, b, t) => a + (b - a) * smooth(Math.min(1, Math.max(0, t)));
// Standing, walking, swinging or sat asleep: `walk` is how much he is walking, `slam` seconds into a swing
function poseGiantModel(model, clock, stride, walk, slam, asleep) {
  const { legs, upper, head, arms, club, eyes, lids } = model;
  for (const eye of eyes) eye.visible = !asleep;
  lids.visible = asleep;
  const breathe = Math.sin(clock * 1.6);
  upper.rotation.set(0, 0, 0);
  upper.position.y = 1.7;
  head.rotation.set(0, 0, 0);
  if (asleep) {                                // legs out, chin on his chest, hammer laid down
    legs.forEach(({ hip, knee }, i) => { hip.rotation.set(-1.52, (i ? 1 : -1) * 0.16, 0); knee.rotation.x = 0; });
    upper.rotation.x = 0.06 + breathe * 0.02;
    upper.position.y += breathe * 0.05;
    head.rotation.set(0.42 + breathe * 0.05, 0, 0.16);
    arms[0].rotation.x = arms[1].rotation.x = -0.55;
    club.rotation.set(2.05, 0, -0.55);
    return;
  }
  legs.forEach(({ hip, knee }, i) => {
    const s = stride + i * Math.PI;
    hip.rotation.set(Math.sin(s) * 0.45 * walk, 0, 0);
    knee.rotation.x = Math.max(0, -Math.cos(s)) * 0.7 * walk;
  });
  upper.position.y += breathe * 0.04 * (1 - walk) + Math.abs(Math.sin(stride)) * 0.1 * walk;
  upper.rotation.set(0.1 * walk, Math.sin(stride) * 0.1 * walk, Math.cos(stride) * 0.06 * walk);
  head.rotation.y = Math.sin(clock * 0.5) * 0.35 * (1 - walk);
  let left = -0.1 - Math.sin(stride) * 0.45 * walk, right = -0.4 + Math.sin(stride) * 0.15 * walk, held = 0.5, tilt = -0.55;
  if (slam != null) {                          // raise slowly, hang, bring it down fast, rest, recover
    const t = slam;
    right = t < 0.9 ? glide(right, -2.8, t / 0.9) : t < 1.1 ? -2.8 : t < 1.7 ? glide(-2.8, -1.05, (t - 1.1) / 0.15) : glide(-1.05, right, (t - 1.7) / 0.7);
    held = t < 0.9 ? glide(0.5, 1.9, t / 0.9) : t < 1.1 ? 1.9 : t < 1.7 ? glide(1.9, 2.75, (t - 1.1) / 0.15) : glide(2.75, 0.5, (t - 1.7) / 0.7);
    upper.rotation.x = t < 1.1 ? glide(0, -0.22, t / 0.9) : t < 1.7 ? glide(-0.22, 0.55, (t - 1.1) / 0.15) : glide(0.55, 0, (t - 1.7) / 0.7);
    left = t < 1.1 ? glide(left, -1, t / 0.9) : glide(-1, left, (t - 1.1) / 0.9);
    tilt = t < 1.7 ? glide(-0.55, 0, t / 0.9) : glide(0, -0.55, (t - 1.7) / 0.7);
  }
  arms[0].rotation.x = left;
  arms[1].rotation.x = right;
  club.rotation.set(held, 0, tilt);             // carried out to the side, so it does not hide his face
}

function createGiant(x, z) {
  const unit = createMounted('giant', x, z, [], 6.4);
  unit.giant = makeGiantModel(unit.group);
  poseGiantModel(unit.giant, 0, 0, 0, null, false);
  belongTo(unit);
  return unit;
}

// In the game: the same pose sum, and dust where the hammer lands
function poseGiant(v, dt) {
  v.clock = (v.clock ?? 0) + dt;
  if (v.slam != null) {
    const before = v.slam;
    v.slam += dt;
    if (before < GIANT_WINDUP && v.slam >= GIANT_WINDUP && v.group.visible) {
      const turn = v.group.rotation.y;
      const x = v.group.position.x + Math.sin(turn) * 3, z = v.group.position.z + Math.cos(turn) * 3;
      for (let i = 0; i < 16; i++) puff(x + Math.cos(i) * 1.8, heightAt(x, z) + 0.2, z + Math.sin(i) * 1.8, 1, 0xc9ad7a);
    }
    if (v.slam > GIANT_SHOW) v.slam = null;
  }
  poseGiantModel(v.giant, v.clock, v.stride ?? 0, v.pace ?? 0, v.slam ?? null, false);
}

// The sleeping giant this player's Discoverer is standing by, if any
const wakerFor = (player, list) => sites.find(site => site.kind === 'giant' && !site.done &&
  list.some(u => u.type === 'discoverer' && u.owner === player &&
    Math.hypot(u.group.position.x - site.x, u.group.position.z - site.z) <= SITE_REACH + 1.5));

// One for every town spot, each the same walk from its own town and nearer to it than to any other, on open level
// ground. The ones by spots nobody takes are cleared away when the game starts (trimGiants).
function placeGiant() {
  const half = HEART / 2 - 8;
  const gap = Math.min(...STARTS.flatMap((a, i) => STARTS.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.z - b.z))));
  const walk = Math.min(55, gap * 0.6);
  for (const town of STARTS) {
    let best = null, off = Infinity;
    for (let tries = 0; tries < 900; tries++) {
      const turn = Math.random() * Math.PI * 2, out = walk + (Math.random() - 0.5) * 24;
      const x = town.x + Math.sin(turn) * out, z = town.z + Math.cos(turn) * out;
      if (Math.abs(x) > half || Math.abs(z) > half || !level(x, z, 3) || heightAt(x, z) > 0.3 || !dry(x, z, 2) ||
        Math.abs(roadGap(x, z)) < 5 || sites.some(s => Math.hypot(s.x - x, s.z - z) < 10)) continue;
      const theirs = STARTS.some(s => s !== town && Math.hypot(s.x - x, s.z - z) <= Math.hypot(town.x - x, town.z - z));
      const miss = Math.abs(out - walk) + (theirs ? 1000 : 0);      // by a rival's side only if there is nowhere else
      if (miss < off) [best, off] = [[x, z], miss];
    }
    if (!best) continue;
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (Math.hypot(nodes[i].x - best[0], nodes[i].z - best[1]) < 4.5) scene.remove(...(treeGrid = null, navGrids = {}, nodes).splice(i, 1).map(n => n.group));
    }
    createSite('giant', ...best).town = town;
  }
}

// As many giants as there are players
function trimGiants(taken) {
  let cleared = false;
  for (let i = sites.length - 1; i >= 0; i--) {
    const site = sites[i];
    if (site.kind === 'giant' && site.town && !taken.includes(site.town)) {
      const [gone] = sites.splice(i, 1);
      scene.remove(gone.group, gone.bar);
      siteChanged(gone);
      cleared = true;
    }
  }
  if (cleared) paintGround();                    // and the earth he lay on goes with him
}

// ---------- Fishing ----------
const jumps = [];

function updateFishing(dt) {
  for (const boat of units) {
    if (boat.type !== 'boat') continue;
    boat.fishNet.visible = boat.working;
    boat.sway = (boat.sway ?? Math.random() * 6) + dt * (boat.working ? 4 : 1.5);
    boat.group.position.y = Math.sin(boat.sway) * (boat.working ? 0.07 : 0.03);
    boat.group.rotation.z = Math.sin(boat.sway * 0.7) * (boat.working ? 0.09 : 0.02);
    if (!boat.working) continue;
    boat.fishNet.position.y = Math.sin(boat.sway * 1.3) * 0.25;
    if (Math.random() < dt * 1.5) {
      // A fish leaps out of the water into the boat
      const to = boat.group.position.clone().setY(0.6);
      const from = boat.fishNet.localToWorld(new THREE.Vector3(0, 0.1, 2.3));
      const mesh = new THREE.Mesh(fishShape(1).body, fishSkin);
      scene.add(mesh);
      jumps.push({ mesh, from, to, t: 0 });
      puff(from.x, 0.15, from.z, 2, 0xbfe6ff);
    }
  }
  for (let i = jumps.length - 1; i >= 0; i--) {
    const jump = jumps[i];
    jump.t += dt * 1.6;
    jump.mesh.position.lerpVectors(jump.from, jump.to, Math.min(1, jump.t));
    jump.mesh.position.y += Math.sin(Math.min(1, jump.t) * Math.PI) * 1.4;
    jump.mesh.rotation.z += dt * 8;
    if (jump.t >= 1) {
      scene.remove(jump.mesh);
      jumps.splice(i, 1);
    }
  }
}

// A unit made from a list of boxes: [width, height, depth, colour, x, y, z]. It faces +z.
function createMounted(type, x, z, parts, barHeight) {
  const group = new THREE.Group();
  for (const [w, h, d, color, px, py, pz] of parts) {
    const mesh = box(w, h, d, color);
    mesh.position.set(px, py, pz);
    group.add(mesh);
  }
  const radius = STATS[type].radius;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius + 0.3, radius + 0.45, 32),
    new THREE.MeshBasicMaterial({ color: 0x7CFC00, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;
  const healthBar = createHealthBar(barHeight);
  group.add(ring, healthBar);
  group.position.set(x, 0, z);
  scene.add(group);

  group.rotation.order = 'YXZ';
  const unit = { type, ...STATS[type], maxHp: STATS[type].hp, healthBar, cooldown: 0, target: null,
    repath: 0, group, ring, selected: false, path: [], best: Infinity, stuck: 0, job: null,
    gather: null, cargo: { kind: null, amount: 0 } };
  group.traverse(part => { part.userData.unit = unit; });
  units.push(unit);
  return unit;
}

// A horse with a rider in the given colour
function horseParts(coat, shirt) {
  const legs = [-0.22, 0.22].flatMap(px => [-0.5, 0.5].map(pz => [0.16, 0.6, 0.18, coat, px, 0.3, pz]));
  return [
    ...legs,
    [0.65, 0.55, 1.4, coat, 0, 0.85, 0],
    [0.3, 0.7, 0.3, coat, 0, 1.3, 0.72],       // neck
    [0.34, 0.3, 0.6, coat, 0, 1.68, 0.9],      // head
    [0.14, 0.5, 0.14, 0x2b1b10, 0, 0.95, -0.78], // tail
    [0.45, 0.7, 0.35, shirt, 0, 1.45, -0.1],   // rider
    [0.34, 0.34, 0.34, 0xf1c27d, 0, 1.98, -0.1],
  ];
}

// A horse with jointed legs and a nodding head, and a rider who can use his arms
function createRider(type, x, z, coat, shirt) {
  const unit = createMounted(type, x, z, [], 2.9);
  const body = joint(unit.group, 0, 0, 0);                  // bounces and lunges, rider and all
  part(body, 0.6, 0.5, 1.1, coat, 0, 0.92, -0.02);
  part(body, 0.66, 0.56, 0.36, coat, 0, 0.95, 0.46);       // chest
  part(body, 0.66, 0.54, 0.38, coat, 0, 0.96, -0.5);       // rump
  part(body, 0.7, 0.26, 0.56, shirt, 0, 1.1, -0.08);       // saddle cloth in the player's colour
  part(body, 0.52, 0.1, 0.5, 0x5c3d22, 0, 1.24, -0.08);    // saddle

  // front left, front right, back left, back right
  const hips = [], knees = [];
  for (const [lx, lz] of [[-0.23, 0.48], [0.23, 0.48], [-0.23, -0.52], [0.23, -0.52]]) {
    const hip = joint(body, lx, 0.74, lz);
    part(hip, 0.19, 0.4, 0.22, coat, 0, -0.17, 0);
    const knee = joint(hip, 0, -0.36, 0);
    part(knee, 0.13, 0.32, 0.14, coat, 0, -0.15, 0);
    part(knee, 0.17, 0.11, 0.2, BOOT, 0, -0.32, 0.01);     // hoof
    hips.push(hip);
    knees.push(knee);
  }

  const neck = joint(body, 0, 1.08, 0.58);
  part(neck, 0.28, 0.64, 0.3, coat, 0, 0.26, 0.1).rotation.x = 0.45;
  part(neck, 0.1, 0.62, 0.12, 0x2b1b10, 0, 0.32, -0.08).rotation.x = 0.45;      // mane
  part(neck, 0.3, 0.3, 0.5, coat, 0, 0.6, 0.38);                                // head
  part(neck, 0.24, 0.22, 0.18, 0xc49a6c, 0, 0.55, 0.71);                        // muzzle
  for (const side of [-1, 1]) {
    part(neck, 0.09, 0.17, 0.08, coat, side * 0.1, 0.82, 0.22);                 // ear
    part(neck, 0.02, 0.07, 0.07, BOOT, side * 0.155, 0.66, 0.46);               // eye
  }
  const tail = joint(body, 0, 1.14, -0.68);
  part(tail, 0.15, 0.6, 0.15, 0x2b1b10, 0, -0.26, -0.05);

  const rider = joint(body, 0, 1.28, -0.08);
  part(rider, 0.46, 0.52, 0.32, shirt, 0, 0.27, 0);
  part(rider, 0.48, 0.09, 0.34, BOOT, 0, 0.04, 0);
  part(rider, 0.34, 0.34, 0.34, SKIN, 0, 0.71, 0);
  for (const side of [-1, 1]) {
    part(rider, 0.06, 0.06, 0.02, BOOT, side * 0.09, 0.74, 0.18);               // eye
    part(rider, 0.18, 0.46, 0.24, TROUSERS, side * 0.38, -0.14, 0.04);
    part(rider, 0.2, 0.14, 0.32, BOOT, side * 0.39, -0.42, 0.1);
  }
  const arms = [-0.31, 0.31].map(ax => {
    const arm = joint(rider, ax, 0.46, 0);
    part(arm, 0.15, 0.32, 0.2, shirt, 0, -0.12, 0);
    part(arm, 0.13, 0.19, 0.15, SKIN, 0, -0.36, 0);
    return arm;
  });
  unit.mount = { body, rider, arms, hips, knees, neck, tail };
  return unit;
}

// Round wheels with spokes, so that they can be seen to roll
function roll(unit, count) {
  unit.wheels = unit.group.children.slice(0, count);
  for (const wheel of unit.wheels) {
    const { width, height } = wheel.geometry.parameters;
    wheel.geometry = new THREE.CylinderGeometry(height / 2, height / 2, width, 10).rotateZ(Math.PI / 2);
    wheel.radius = height / 2;
    part(wheel, width + 0.04, height * 0.86, 0.09, 0x2b1b10, 0, 0, 0);
    part(wheel, width + 0.04, 0.09, height * 0.86, 0x2b1b10, 0, 0, 0);
  }
  belongTo(unit);
  return unit;
}

function createHorseman(x, z) {
  const unit = createRider('horseman', x, z, 0x8b5a2b, 0xb03030);
  const { rider, arms } = unit.mount;
  part(rider, 0.42, 0.18, 0.42, 0x9aa0a8, 0, 0.93, 0);                  // helmet
  part(rider, 0.08, 0.18, 0.06, 0x9aa0a8, 0, 0.78, 0.19);
  const lance = joint(arms[1], 0.08, -0.36, 0.04);
  const shaft = part(lance, 0.08, 0.08, 2.2, 0x7a5a36, 0, 0, 0.45);
  const tip = part(lance, 0.14, 0.14, 0.32, 0xd8dde3, 0, 0, 1.68);
  const shield = part(arms[0], 0.08, 0.46, 0.4, 0x8a5a2b, -0.12, -0.24, 0.06);
  unit.gear = { lance, shaft, tip, shield };
  belongTo(unit);
  return unit;
}

// Sent from home: a black horse in plate, the rider with a plume
function createKnight(x, z) {
  const unit = createRider('knight', x, z, 0x2b2b30, 0xb03030);
  const { body, rider, arms } = unit.mount;
  const steel = 0xc3c9d2, dark = 0x8a9099;
  part(body, 0.72, 0.34, 0.12, steel, 0, 0.98, 0.67);                  // the horse's breastplate and flanks
  for (const side of [-1, 1]) part(body, 0.08, 0.3, 1.05, dark, side * 0.35, 0.86, -0.02);
  part(rider, 0.56, 0.5, 0.4, steel, 0, 0.42, 0);
  part(rider, 0.44, 0.34, 0.44, steel, 0, 0.9, 0);                     // closed helmet
  part(rider, 0.3, 0.06, 0.04, 0x222428, 0, 0.9, 0.23);
  part(rider, 0.12, 0.34, 0.34, 0xe0486a, 0, 1.22, -0.06);             // plume
  const lance = joint(arms[1], 0.08, -0.36, 0.04);
  const shaft = part(lance, 0.11, 0.11, 2.6, 0x5c3d22, 0, 0, 0.55);
  const tip = part(lance, 0.18, 0.18, 0.4, 0xf4f6f8, 0, 0, 2);
  const shield = part(arms[0], 0.1, 0.62, 0.48, steel, -0.13, -0.24, 0.06);
  unit.gear = { lance, shaft, tip, shield };
  unit.healthBar.position.y += 0.3;
  belongTo(unit);
  return unit;
}

// A crested helmet, striped sleeves and an axe on a long spike: the man to put in front of horses
function createHalberdier(x, z) {
  const unit = createVillager(x, z);
  Object.assign(unit, STATS.halberdier, { type: 'halberdier', maxHp: STATS.halberdier.hp });
  delete unit.range;                                          // the villager's bow does not come with the job
  const { group, arms, hat } = unit.rig;
  group.remove(...hat);
  part(group, 0.44, 0.16, 0.44, 0x9aa0a8, 0, 1.53, 0);
  part(group, 0.56, 0.05, 0.62, 0x9aa0a8, 0, 1.47, 0);
  part(group, 0.07, 0.18, 0.5, 0xd8dde3, 0, 1.69, 0);                     // comb
  part(group, 0.1, 0.14, 0.2, 0xd23b3b, 0, 1.8, -0.2);                    // feather
  for (const arm of arms) for (const y of [-0.05, -0.22]) part(arm, 0.2, 0.07, 0.24, 0xe9c34a, 0, y, 0);
  part(group, 0.5, 0.34, 0.44, 0x5b6068, 0, 0.9, 0);                      // cuirass
  part(group, 0.56, 0.14, 0.42, 0xe9c34a, 0, 0.66, 0);
  const spear = joint(arms[1], 0.04, -0.45, 0.1);
  part(spear, 0.08, 2.4, 0.08, WOOD, 0, 0.55, 0);
  part(spear, 0.07, 0.5, 0.05, 0xd8dde3, 0, 2.0, 0);                      // spike
  part(spear, 0.05, 0.34, 0.26, 0xd8dde3, 0, 1.6, 0.17);                  // axe blade
  part(spear, 0.05, 0.2, 0.12, 0xd8dde3, 0, 1.6, 0.34);
  part(spear, 0.05, 0.08, 0.2, 0x9aa0a8, 0, 1.62, -0.14);                 // hook
  unit.gear = { spear };
  unit.healthBar.position.y = 2.6;
  belongTo(unit);
  return unit;
}

// Sent from home: a long gun and a three-cornered hat
function createMusketeer(x, z) {
  const unit = createVillager(x, z);
  Object.assign(unit, STATS.musketeer, { type: 'musketeer', maxHp: STATS.musketeer.hp });
  const { group, arms, hat } = unit.rig;
  group.remove(...hat);
  part(group, 0.62, 0.08, 0.36, 0x23232a, 0, 1.51, -0.08);
  part(group, 0.36, 0.2, 0.32, 0x23232a, 0, 1.64, -0.08);
  for (const side of [-1, 1]) part(group, 0.1, 0.62, 0.04, 0xf4f1e6, side * 0.13, 0.86, 0.21).rotation.z = side * 0.5;    // cross belts
  const gun = joint(arms[1], 0.02, -0.45, 0.1);
  part(gun, 0.12, 0.14, 0.5, 0x6b4226, 0, 0, -0.1);                    // stock, then barrel
  part(gun, 0.07, 0.08, 1.25, 0x3a3d42, 0, 0.04, 0.7);
  unit.gear = { gun };
  unit.muzzle = 1.3;
  belongTo(unit);
  return unit;
}

// Light and fast: a pale horse, no lance, a spyglass
function createScout(x, z) {
  const unit = createRider('scout', x, z, 0xd8c9a0, 0x6f8a52);
  const { arms } = unit.mount;
  const lance = joint(arms[1], 0.08, -0.36, 0.04);                  // nothing in it, but the strike pose moves one
  unit.gear = { lance };
  unit.healthBar.position.y -= 0.1;
  belongTo(unit);
  return unit;
}

function createHorseArcher(x, z) {
  const unit = createRider('horseArcher', x, z, 0xc9a06a, 0x2e7d46);
  const { rider, arms } = unit.mount;
  part(rider, 0.44, 0.16, 0.44, DARK_GREEN, 0, 0.94, -0.02);            // hood
  part(rider, 0.42, 0.32, 0.1, DARK_GREEN, 0, 0.73, -0.2);
  part(rider, 0.2, 0.56, 0.17, 0x6b4a2b, -0.1, 0.36, -0.26);            // quiver
  part(rider, 0.16, 0.13, 0.13, 0xeeeeee, -0.1, 0.7, -0.26);
  const bow = joint(arms[0], -0.04, -0.36, 0.12);
  const limbs = [[0.08, 0.6, 0.08, 0, 0], [0.08, 0.3, 0.08, 0.4, -0.08], [0.08, 0.3, 0.08, -0.4, -0.08]]
    .map(([w, h, d, y, z2]) => part(bow, w, h, d, 0xc08a45, 0, y, z2));
  part(bow, 0.02, 1.05, 0.02, 0xeeeeee, 0, 0, -0.14);
  const arrow = part(bow, 0.05, 0.05, 0.6, 0xf5e6b8, 0, 0, 0.1);
  arrow.visible = false;
  unit.gear = { bow, limbs, arrow };
  unit.muzzle = 1.8;
  belongTo(unit);
  return unit;
}

function createCannon(x, z) {
  const wheels = [-0.65, 0.65].map(px => [0.18, 0.9, 0.9, 0x5c3d22, px, 0.45, 0]);
  return roll(createMounted('cannon', x, z, [
    ...wheels,
    [1.1, 0.25, 1.1, 0x8a6236, 0, 0.55, -0.1],
    [0.55, 0.55, 1.9, 0x3a3d42, 0, 0.95, 0.35],   // barrel
    [0.68, 0.68, 0.25, 0x222428, 0, 0.95, 1.3],
    [0.2, 0.2, 1.1, 0x8a6236, 0, 0.3, -0.95],     // trail
  ], 1.9), 2);
}

// Thin, very long barrel on tall wheels
function createCulverin(x, z) {
  return roll(createMounted('culverin', x, z, [
    ...[-0.55, 0.55].map(px => [0.14, 1.15, 1.15, 0x7a5a36, px, 0.58, -0.1]),
    [0.85, 0.2, 1.2, 0x5c3d22, 0, 0.68, -0.2],
    [0.3, 0.3, 3.1, 0x55585f, 0, 1.05, 0.75],                                  // barrel
    ...[-0.6, 0.5, 2.2].map(pz => [0.42, 0.42, 0.14, 0x222428, 0, 1.05, pz]),  // bands
    [0.16, 0.16, 1.3, 0x5c3d22, 0, 0.3, -1.1],
  ], 2), 2);
}

// A short fat barrel on a bed, on two poles between the two men who carry it
function createMortar(x, z) {
  const mortar = createMounted('mortar', x, z, [
    ...[-0.34, 0.34].map(px => [0.08, 0.08, 1.9, 0x5c3d22, px, 0.66, 0]),     // poles
    [0.6, 0.18, 0.7, 0x8a6236, 0, 0.78, 0],
    [0.42, 0.42, 0.55, 0x3a3d42, 0, 1.06, 0.06], [0.48, 0.48, 0.1, 0xc89a3a, 0, 1.06, 0.36],
    ...[-0.8, 0.8].flatMap(pz => [[0.34, 0.34, 0.34, 0xf1c27d, 0, 1.45, pz], [0.42, 0.6, 0.3, 0x2a6bd4, 0, 0.98, pz],
      [0.34, 0.66, 0.24, 0x4a4036, 0, 0.34, pz]]),
  ], 2.25);
  mortar.muzzle = 1.2;
  return mortar;
}

// A roofed log on wheels; the log swings when it strikes
function createRam(x, z) {
  const ram = createMounted('ram', x, z, [
    ...[-0.75, 0.75].flatMap(px => [-0.75, 0.75].map(pz => [0.2, 0.7, 0.7, 0x3a2a1a, px, 0.35, pz])),
    ...[-0.6, 0.6].flatMap(px => [-0.85, 0.85].map(pz => [0.14, 1.25, 0.14, 0x5c3d22, px, 1.05, pz])),
    [1.5, 0.18, 2.2, 0x8a6236, 0, 1.75, 0], [0.9, 0.18, 2.25, 0x7a5230, 0, 1.93, 0],
    ...[-0.45, 0.45].map(px => [0.3, 0.3, 0.3, 0xf1c27d, px, 1.25, -0.5]),     // crew
    ...[-0.45, 0.45].map(px => [0.4, 0.55, 0.35, 0x2a6bd4, px, 0.8, -0.5]),
  ], 2.6);
  ram.log = new THREE.Group();
  for (const [w, h, d, color, pz] of [[0.45, 0.45, 2.6, 0x6b4a2b, 0.3], [0.62, 0.62, 0.5, 0x3a3d42, 1.8]]) {
    const mesh = box(w, h, d, color);
    mesh.position.set(0, 0.9, pz);
    mesh.userData.unit = ram;
    ram.log.add(mesh);
  }
  ram.group.add(ram.log);
  return roll(ram, 4);
}

