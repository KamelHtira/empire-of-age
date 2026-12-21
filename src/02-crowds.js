'use strict';
// ---------- Crowds ----------
// A soldier is about seven draw calls (body, two legs, two arms, gear, team circle). In a big battle that is
// what slows the game down, so when many are on screen each is drawn as one frozen mesh instead, with a bob
// for walking and a lunge for a blow. Small fights keep every swinging arm.
function mergeGeometries(list) {
  const merged = new THREE.BufferGeometry();
  const count = list.reduce((sum, g) => sum + g.attributes.position.count, 0);
  for (const name of ['position', 'normal', 'color']) {
    const size = list[0].attributes[name].itemSize, array = new Float32Array(count * size);
    let at = 0;
    for (const g of list) {
      const attribute = g.attributes[name];
      for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) array[at++] = [attribute.getX, attribute.getY, attribute.getZ, attribute.getW][k].call(attribute, i);
    }
    merged.setAttribute(name, new THREE.BufferAttribute(array, size));
  }
  const index = [];
  let offset = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + offset);
    else for (let i = 0; i < n; i++) index.push(i + offset);
    offset += n;
  }
  merged.setIndex(index);
  return merged;
}

function makeLod(unit, animal = false) {
  if (unit.lod) {
    unit.group.remove(unit.lod);
    freeShape(unit.lod.geometry);
    for (const part of unit.lodParts ?? []) part.visible = true;
  }
  Object.assign(unit, { lod: null, lodParts: [], lodOn: false });
  if (!animal && (!(unit.rig || unit.mount) || !unit.damage || INSTANCED.includes(unit.type))) return;     // drawn together instead
  const { group } = unit;
  group.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert(), geometries = [], parts = [];
  let material = null;
  group.traverse(o => {
    const g = o.geometry;
    if (!o.isMesh || !o.material.vertexColors || !g.attributes.color || !g.attributes.normal || o === unit.lod) return;
    for (let p = o; p; p = p.parent) {
      if (!p.visible) return;
      if (p === group) break;
    }
    geometries.push(g.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld)));
    parts.push(o);
    material ??= o.material;
  });
  if (geometries.length < 3) return;
  unit.lod = new THREE.Mesh(shareShape(mergeGeometries(geometries)), material);
  unit.lod.visible = false;
  if (animal) unit.lod.userData.bear = unit; else unit.lod.userData.unit = unit;
  unit.lodParts = parts;
  group.add(unit.lod);
  for (const g of geometries) g.dispose();
}

function showLod(unit, on) {
  if (!unit.lod || unit.lodOn === on) return;
  unit.lodOn = on;
  unit.lod.visible = on;
  unit.lod.position.set(0, 0, 0);
  for (const part of unit.lodParts) part.visible = !on;
}

// ---------- Lower graphics: finished buildings in one piece ----------
// A building is drawn in slices so they can drop into place while it goes up. Once it stands, lower
// graphics draws them as a single piece: one draw call where there were six.
function wholeGeometry(built) {
  if (built.whole) return built.whole;
  const position = [], normal = [], uv = [], index = [];
  for (const { geometry, base } of built.layers) {
    const first = position.length / 3, at = geometry.attributes.position.array;
    for (let i = 0; i < at.length; i += 3) position.push(at[i], at[i + 1] + base, at[i + 2]);
    for (const n of geometry.attributes.normal.array) normal.push(n);
    for (const n of geometry.attributes.uv.array) uv.push(n);
    for (const i of geometry.index.array) index.push(first + i);
  }
  const whole = built.whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  whole.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  whole.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  whole.setIndex(index);
  return whole;
}

function mergeBuildings() {
  for (const b of buildings) {
    const want = lowGraphics && b.progress >= 1 && !b.stage;
    if (want === Boolean(b.merged)) continue;
    if (!want) {
      for (const { mesh, slices } of b.merged) {
        b.group.remove(mesh);
        for (const slice of slices) slice.visible = true;
      }
      b.merged = null;
      continue;
    }
    const sets = new Map();                       // the slices of each model standing here
    for (const piece of b.group.children) {
      const slice = piece.userData.slice;
      if (!slice) continue;
      if (!sets.has(slice.built)) sets.set(slice.built, []);
      sets.get(slice.built).push(piece);
    }
    b.merged = [...sets].map(([built, slices]) => {
      const mesh = new THREE.Mesh(wholeGeometry(built), slices[0].material);
      mesh.position.copy(slices[0].position);
      mesh.position.y -= slices[0].userData.slice.base;
      mesh.userData.building = b;
      for (const slice of slices) slice.visible = false;
      b.group.add(mesh);
      return { mesh, slices };
    });
  }
}

let crowdWait = 0, crowded = false;
function updateCrowd(dt) {
  if ((crowdWait -= dt) > 0) return;
  crowdWait = 0.4;
  mergeBuildings();
  // zoomed far out the tufts, flowers and pebbles are a speck each: leave them out
  for (const item of scenery) item.mesh.visible = shownDistance < (item.salt === 1 ? 55 : 75);
  let near = 0;
  for (const u of units) {
    if (!u.lod || !u.group.visible) continue;
    if (Math.hypot(u.group.position.x - cameraFocus.x, u.group.position.z - cameraFocus.z) < 45) near++;
  }
  crowded = near > (crowded ? 48 : 60);
  for (const u of units) {
    if (u.lod) showLod(u, !(lab && !lab.saveSpeed) && (crowded || Math.hypot(u.group.position.x - cameraFocus.x, u.group.position.z - cameraFocus.z) > 55));
  }
  // bears, deer and guardians: nearer than 40 they keep their swinging legs, further they are one frozen piece
  for (const a of bears) {
    if (a.lod) showLod(a, Math.hypot(a.group.position.x - cameraFocus.x, a.group.position.z - cameraFocus.z) > 40);
  }
}

// Hand a unit to a player: their colour on its clothes and under its feet
function own(unit, player) {
  unit.owner = player;
  unit.id = nextId++;
  voxelUnit(unit);
  tint(unit.group, player.color, UNIFORMS);
  // The ring is drawn with all the others in one call (see updateDiscs). The hidden one stays
  // on the unit only so a click near its feet still picks it.
  const radius = Math.max(unit.radius, 0.45) + 0.12, y = unit.water ? 0.06 : 0.02;
  if (!discShapes.has(radius)) discShapes.set(radius, new THREE.CircleGeometry(radius, 20));
  const disc = new THREE.Mesh(discShapes.get(radius), DISC_CLICK);
  disc.visible = false;
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = y;
  disc.userData.unit = unit;
  unit.group.add(disc);
  unit.disc = { color: new THREE.Color(player.color), matrix: new THREE.Matrix4().compose(
    new THREE.Vector3(0, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(radius, radius, 1)) };
  discUnits.add(unit);
  bake(unit);
  return unit;
}

const discShapes = new Map(), discUnits = new Set(), DISC_CLICK = new THREE.MeshBasicMaterial();
let discs = null;
function updateDiscs() {
  if (!discUnits.size) return;
  if (!discs || discUnits.size > discs.instanceMatrix.count) {
    if (discs) { scene.remove(discs); discs.dispose(); }
    discs = new THREE.InstancedMesh(new THREE.RingGeometry(0.76, 1, 24), new THREE.MeshBasicMaterial(), Math.max(1024, discUnits.size * 2));   // an outline in the owner's colour, not a filled disc
    discs.frustumCulled = false;
    discs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(discs);
  }
  const place = new THREE.Matrix4();
  let n = 0;
  for (const u of discUnits) {
    const { group } = u;
    if (!group.parent) { discUnits.delete(u); continue; }
    if (!group.visible) continue;
    group.updateWorldMatrix(true, false);
    discs.setMatrixAt(n, place.multiplyMatrices(group.matrixWorld, u.disc.matrix));
    discs.setColorAt(n++, u.disc.color);
  }
  discs.count = n;
  discs.instanceMatrix.needsUpdate = true;
  if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
}

// ---------- Villagers drawn together ----------
// A villager is five baked shapes (body, two legs, two arms), each moved by its joint. Every shape that
// looks the same is drawn for all villagers at once, in one call, at the place its joint has put it.
// The villager keeps its own shapes, hidden: clicking, hit flashes, tools, loads and the outline work on those.
const instUnits = new Set(), instPool = new Map(), instFrustum = new THREE.Frustum(), instBall = new THREE.Sphere(), instView = new THREE.Matrix4();
let instMaterial = null, instFrames = 0;

function instanceUnit(unit, parents) {
  unit.inst = parents.map(parent => parent.userData.baked).filter(Boolean).map(mesh => ({ mesh, parent: mesh.parent }));
  for (const { mesh } of unit.inst) mesh.visible = false;
  instUnits.add(unit);
}

function plainUnit(unit) {                       // back to being drawn by itself (it fell, for one)
  for (const { mesh } of unit.inst ?? []) mesh.visible = true;
  unit.inst = null;
  instUnits.delete(unit);
}

// Out of doors again: the lists of what is drawn together drop whoever leaves the scene, so put it back
function drawAgain(unit) {
  if (unit.disc) discUnits.add(unit);
  if (unit.inst) instUnits.add(unit);
}

function instanceSlot(geometry) {
  let slot = instPool.get(geometry);
  if (!slot) instPool.set(geometry, slot = { mesh: null, n: 0, cap: 0, idle: 0 });
  if (slot.n >= slot.cap) {
    const mesh = new THREE.InstancedMesh(geometry, instMaterial, Math.max(32, slot.cap * 2));
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (slot.mesh) {
      mesh.instanceMatrix.array.set(slot.mesh.instanceMatrix.array.subarray(0, slot.n * 16));
      scene.remove(slot.mesh);
      slot.mesh.dispose();
    }
    scene.add(mesh);
    slot.mesh = mesh;
    slot.cap = mesh.instanceMatrix.count;
  }
  return slot;
}

function updateInstances() {
  if (!instUnits.size && !instPool.size) return;
  instMaterial ??= new THREE.MeshLambertMaterial({ vertexColors: true });
  camera.updateMatrixWorld();
  instFrustum.setFromProjectionMatrix(instView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const slot of instPool.values()) slot.n = 0;
  for (const u of instUnits) {
    const { group } = u;
    if (!group.parent) { instUnits.delete(u); continue; }
    if (!group.visible) continue;
    instBall.set(group.position, 8);                       // wide enough that its shadow is not lost at the edge
    if (!instFrustum.intersectsSphere(instBall)) continue;
    group.updateMatrixWorld(true);
    for (const { mesh } of u.inst) {
      let shown = true;                                    // a spear put down hides its shape with it
      for (let p = mesh.parent; shown && p && p !== group; p = p.parent) shown = p.visible;
      if (!shown) continue;
      const slot = instanceSlot(mesh.geometry);
      slot.mesh.setMatrixAt(slot.n++, mesh.parent.matrixWorld);
    }
  }
  const quiet = instFrames++ % 60 === 0;
  for (const [geometry, slot] of instPool) {
    if (!slot.mesh) continue;
    slot.mesh.count = slot.n;
    slot.mesh.visible = slot.n > 0;
    slot.mesh.instanceMatrix.needsUpdate = true;
    if (slot.n) slot.idle = 0;
    else if (quiet && ++slot.idle > 3) {                    // nobody uses this shape any more
      scene.remove(slot.mesh);
      slot.mesh.dispose();
      instPool.delete(geometry);
    }
  }
}

function spawn(type, x, z, player) {
  const create = { villager: createVillager, soldier: createSoldier, archer: createArcher, discoverer: createDiscoverer, boat: createBoat,
    warboat: createWarBoat, scout: createScout, horseman: createHorseman, horseArcher: createHorseArcher, cannon: createCannon,
    culverin: createCulverin, ram: createRam, mortar: createMortar, knight: createKnight, musketeer: createMusketeer, giant: createGiant,
    halberdier: createHalberdier }[type];
  const unit = own(create(x, z), player);
  player.upgrades.forEach(key => strengthen(unit, key));
  return unit;
}
// Paid in XP, they arrive at the town center's door
function sendShipment(player, building, name) {
  const { kind, amount } = SHIPMENTS[name];
  if (!pay(COSTS[name], player)) return;
  // crates stand in a row in front of the door, five to a row
  const front = building.z + building.half + 3;
  const waiting = nodes.filter(n => n.crate && Math.hypot(n.x - building.x, n.z - front) < 8).length;
  createCrate(kind, building.x + ((waiting % 5) - 2) * 2.4, front + Math.floor(waiting / 5) * 2.4, amount);
  tell(player, `A crate of ${kind === 'metal' ? 'iron' : kind} has arrived at your town center`);
  if (player === me) showStock();
}
const needsAge = key => `Needs the ${AGES[AGE_OF[key] - 1].name} age`;
COSTS.advance = AGES[1].cost;
// Buildings that villagers work at: where they stand, what is solid in the middle, what they make
const WORKPLACES = {
  cottonFarm: { spots: COTTON_SPOTS, core: FARMHOUSE_HALF, kind: 'gold', sparkle: 0xf2c230,
    rate: owner => COTTON_RATE * gatherPace() * (owner.upgrades.has('cottonGin') ? COTTON_GIN : 1), going: 'Walking to the cotton', doing: 'Picking cotton' },
  mill: { spots: MILL_SPOTS, core: 2, kind: 'food', sparkle: 0xe8d27a,
    rate: owner => MILL_RATE * gatherPace() * (owner.upgrades.has('millPlough') ? 1.15 : 1) * (owner.upgrades.has('millSails') ? 1.15 : 1),
    going: 'Walking to the mill', doing: 'Harvesting wheat' },
};
const attackKind = type => ATTACK_KIND[type] ?? 'melee';
const armorOf = (type, kind) => kind === 'siege' ? 0 : Math.round((ARMOR[type]?.[kind] ?? 0) * ARMOR_SCALE * 10) / 10;
const matchup = (attacker, victim) => {
  const m = MATCHUPS[attacker];
  if (!m) return 1;
  for (const [group, factor] of m.rules) if (GROUPS[group].includes(victim)) return factor;
  return m.other;
};
const strongAgainst = type => MATCHUPS[type] ? [
  ...MATCHUPS[type].rules.map(([group, factor]) => `x${factor} ${GROUP_NAMES[group]}`),
  ...(MATCHUPS[type].other !== 1 ? [`x${MATCHUPS[type].other} everything else`] : [])].join(', ') : '';
const GIANT_WINDUP = 1.25, GIANT_SLAM = 3, GIANT_SHOW = 2.4;      // his slow swing, how wide it lands, how long it plays
const trainTime = type => TRAIN_TIMES[type] ?? DEFAULT_TRAIN_TIME;      // seconds to make one
const queueMax = building => building.type === 'townCenter' ? TOWN_QUEUE : MAX_QUEUE;

