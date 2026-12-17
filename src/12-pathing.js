'use strict';
// ---------- Pathing around buildings ----------
// All points are Vector2 where (x, y) means world (x, z).
const CORNER_MARGIN = 0.2;

// Trees close together make a wall nobody walks through; cutting them down opens a way
let treeGrid = null;
const TREE_BLOCK = 1.25;
function treeCells() {
  if (treeGrid && treeGrid.length === CELLS * CELLS) return treeGrid;
  const grid = new Uint8Array(CELLS * CELLS), half = MAP_SIZE / 2;
  for (const n of nodes) {
    if (n.kind !== 'wood') continue;
    for (let j = Math.ceil(n.z - TREE_BLOCK); j <= n.z + TREE_BLOCK; j++) {
      for (let i = Math.ceil(n.x - TREE_BLOCK); i <= n.x + TREE_BLOCK; i++) {
        const cx = i + half, cz = j + half;
        if (cx >= 0 && cz >= 0 && cx < CELLS && cz < CELLS && Math.hypot(i - n.x, j - n.z) <= TREE_BLOCK) grid[cz * CELLS + cx] = 1;
      }
    }
  }
  return treeGrid = grid;
}
function treeBlocked(x, z) {
  const half = MAP_SIZE / 2, i = Math.round(x + half), j = Math.round(z + half);
  return i >= 0 && j >= 0 && i < CELLS && j < CELLS && treeCells()[j * CELLS + i] === 1;
}

// A tree can be chopped when its stand-beside spot joins the ground this unit is on
function treeExposed(tree, v) {
  const side = sideOf(v), grid = navGrids[`${side}`] ??= buildNavGrid(side), half = MAP_SIZE / 2;
  const cell = (x, z) => {
    const i = Math.round(x + half), j = Math.round(z + half);
    return i >= 0 && j >= 0 && i < CELLS && j < CELLS ? j * CELLS + i : -1;
  };
  const here = cell(v.group.position.x, v.group.position.z);
  const area = here >= 0 ? grid.areas[here] : 0;
  return [0, 1, 2, 3, 4, 5, 6, 7].some(k => {
    const a = k * Math.PI / 4;
    const at = cell(tree.x + Math.cos(a) * (tree.radius + 0.9), tree.z + Math.sin(a) * (tree.radius + 0.9));
    return at >= 0 && grid[at] && (!area || grid.areas[at] === area);
  });
}

// Send someone to a buried tree and they chop the nearest one on the edge of the forest
function edgeTree(tree, v) {
  if (!tree || tree.kind !== 'wood' || tree.crate || !v || treeExposed(tree, v)) return tree;
  return nodes.filter(n => n.kind === 'wood' && n.left > 0 && Math.hypot(n.x - tree.x, n.z - tree.z) < 30)
    .sort((a, b) => Math.hypot(a.x - tree.x, a.z - tree.z) - Math.hypot(b.x - tree.x, b.z - tree.z))
    .find(n => treeExposed(n, v)) ?? tree;
}

// Move a point to the nearest free spot if it is inside a building or the river
function pushOut(p, margin = 0, side = null) {
  if (clear(p.x, p.y, margin, side)) return p;
  for (let d = 0.05; d < 14; d += 0.05) {
    for (const [dx, dz] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
      if (clear(p.x + dx, p.y + dz, margin, side)) return p.set(p.x + dx, p.y + dz);
    }
  }
  return p;
}

// Clear of the water, or safely on a ford
function dry(x, z, margin = 0) {
  const reach = UNIT_RADIUS + margin;
  if (buildings.some(b => b.type === 'bridge' && b.vertical && b.progress >= 1 && !b.raised &&
    Math.abs(x - b.x) <= BRIDGE_WIDTH / 2 - reach + 0.01 && Math.abs(z - b.z) <= b.span / 2)) return true;
  if (streamWet(x, z, reach)) return false;
  if (FORDS.some(ford => Math.abs(z - ford) <= FORD_HALF - reach + 0.01)) return true;
  if (buildings.some(b => b.type === 'bridge' && !b.vertical && b.progress >= 1 && !b.raised &&
    Math.abs(z - b.z) <= BRIDGE_WIDTH / 2 - reach + 0.01)) return true;
  const [min, max] = riverSpan(z - reach, z + reach);
  return x <= min - RIVER_HALF - reach + 0.01 || x >= max + RIVER_HALF + reach - 0.01;
}

// Who is walking: a team number, 'bear', or null for no one in particular
const sideOf = v => v.type === 'bear' ? 'bear' : v.owner.team;
const friendly = (b, side) => side === null || b.owner.team === side;

function clear(x, z, margin = 0, side = null) {
  if (!opened(x, z, side)) return false;                      // nobody walks into the undiscovered
  return !treeBlocked(x, z) && !rough(x, z, UNIT_RADIUS + margin - 0.01) && dry(x, z, margin) && buildings.every(b => {
    if (b.type === 'bridge' || (b.type === 'gate' && friendly(b, side))) return true;
    if (WORKPLACES[b.type]) {
      const house = WORKPLACES[b.type].core + UNIT_RADIUS + margin - 0.01;
      return Math.abs(x - b.x) >= house || Math.abs(z - b.z) >= house;
    }
    const limit = b.half + UNIT_RADIUS + margin - 0.01;
    return Math.abs(x - b.x) >= limit || Math.abs(z - b.z) >= limit;
  });
}

// Can someone stand here?
const walkable = (x, z, side) => clear(x, z, 0, side);

// Does the straight line from a to b cross a building or water?
function isBlocked(a, b, side = null) {
  const steps = Math.ceil(a.distanceTo(b) / 0.3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!walkable(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, side)) return true;
  }
  return false;
}

// One cell per map unit, rebuilt after something new is built
let CELLS = MAP_SIZE + 1;
let navGrids = {};     // one for each side

// What buildings never change: 0 is rock or lake, 1 river, 2 open ground. Forgotten when the land changes.
let footing = null;
function readGround() {
  const cells = new Uint8Array(CELLS * CELLS), reach = UNIT_RADIUS, half = MAP_SIZE / 2;
  for (let j = 0; j < CELLS; j++) {
    const z = j - half;
    const ford = FORDS.some(f => Math.abs(z - f) <= FORD_HALF - reach + 0.01);
    const [min, max] = riverSpan(z - reach, z + reach);
    const west = min - RIVER_HALF - reach + 0.01, east = max + RIVER_HALF + reach - 0.01;
    for (let i = 0; i < CELLS; i++) {
      const x = i - half;
      if (!rough(x, z, UNIT_RADIUS - 0.01)) cells[j * CELLS + i] = streamWet(x, z, reach) ? 1 : ford || x <= west || x >= east ? 2 : 1;
    }
  }
  return cells;
}

// 1 where this side can stand. Says the same as walkable(), a whole map at a time.
function openCells(side) {
  const open = new Uint8Array(CELLS * CELLS), half = MAP_SIZE / 2;
  // every cell strictly closer than `reach` to a building's middle
  const around = (b, rx, rz, paint) => {
    for (let z = Math.max(-half, Math.ceil(b.z - rz)); z <= Math.min(half, Math.floor(b.z + rz)); z++) {
      for (let x = Math.max(-half, Math.ceil(b.x - rx)); x <= Math.min(half, Math.floor(b.x + rx)); x++) {
        paint((z + half) * CELLS + x + half, Math.abs(x - b.x), Math.abs(z - b.z));
      }
    }
  };
  footing ??= readGround();
  const trees = treeCells();
  for (let at = 0; at < open.length; at++) open[at] = footing[at] === 2 && !trees[at] ? 1 : 0;
  for (const b of buildings) {                        // finished, lowered bridges carry people over the river
    if (b.type !== 'bridge' || b.progress < 1 || b.raised || b.rope) continue;
    if (b.vertical) around(b, BRIDGE_WIDTH / 2 - UNIT_RADIUS + 0.01, b.span / 2, at => { if (footing[at]) open[at] = 1; });
    else around(b, half * 2, BRIDGE_WIDTH / 2 - UNIT_RADIUS + 0.01, at => { if (footing[at]) open[at] = 1; });
  }
  for (const b of buildings) {                          // a rope bridge opens its deck and the cliff top at each end
    if (!b.rope || b.progress < 1) continue;
    const r = b.rope, long = r.span / 2 + ROPE_ANCHOR - UNIT_RADIUS + 0.01, wide = ROPE_WIDTH / 2 - UNIT_RADIUS + 0.01;
    around(b, r.axis === 'h' ? long : wide, r.axis === 'h' ? wide : long, at => { open[at] = 1; });
  }
  for (const b of buildings) {
    if (b.type === 'bridge' || (b.type === 'gate' && friendly(b, side))) continue;
    const work = WORKPLACES[b.type];
    const limit = (work ? work.core : b.half) + UNIT_RADIUS - 0.01;
    around(b, limit, limit, (at, dx, dz) => { if (dx < limit && dz < limit) open[at] = 0; });
  }
  // nobody walks into the undiscovered
  for (let at = 0; at < open.length; at++) {
    if (!open[at]) continue;
    const x = at % CELLS - half, z = Math.floor(at / CELLS) - half;
    if (!inHeart(x, z) && !opened(x, z, side)) open[at] = 0;
  }
  return open;
}

function buildNavGrid(side) {
  const t0 = performance.now();
  CELLS = MAP_SIZE + 1;
  const navGrid = openCells(side);
  navGrid.areas = areasOf(navGrid);
  navGrid.routes = [];                           // recent ways, forgotten with the grid
  pathMapMs = performance.now() - t0;
  return navGrid;
}

// Gives every connected stretch of open ground its own number
function areasOf(navGrid) {
  const areas = new Int32Array(navGrid.length), todo = new Int32Array(navGrid.length);
  let count = 0;
  for (let seed = 0; seed < navGrid.length; seed++) {
    if (!navGrid[seed] || areas[seed]) continue;
    areas[seed] = ++count;
    todo[0] = seed;
    for (let size = 1; size;) {
      const at = todo[--size], x = at % CELLS;
      for (const next of [x > 0 ? at - 1 : -1, x < CELLS - 1 ? at + 1 : -1, at - CELLS, at + CELLS]) {
        if (next < 0 || next >= navGrid.length || !navGrid[next] || areas[next]) continue;
        areas[next] = count;
        todo[size++] = next;
      }
    }
  }
  return areas;
}

function sharedRoute(navGrid, start, goal, side) {
  for (const route of navGrid.routes) {
    if (route.start.distanceTo(start) > 10 || route.goal.distanceTo(goal) > 10) continue;
    if (isBlocked(start, route.path[0], side)) continue;
    const way = route.path.map(p => p.clone());
    if (route.cut) { pathCut = true; return way; }      // it stops short for everyone
    if (isBlocked(way.at(-2), goal, side)) continue;
    way[way.length - 1] = goal;
    return way;
  }
  return null;
}

let pathCut = false;       // did the last path asked for stop short of its goal?

// A* over the grid, then cut the zigzags out of the result
function findPath(start, goal, side = null) {
  pathCut = false;
  if (!isBlocked(start, goal, side)) return [goal];
  const navGrid = navGrids[`${side}`] ??= buildNavGrid(side);
  const shared = sharedRoute(navGrid, start, goal, side);
  if (shared) return shared;
  const asked = goal.clone();
  let cut = false;

  const cell = v => THREE.MathUtils.clamp(Math.round(v + MAP_SIZE / 2), 0, CELLS - 1);
  const first = cell(start.y) * CELLS + cell(start.x);
  let last = cell(goal.y) * CELLS + cell(goal.x);
  // Cut off (the other bank, say): head for the closest spot that can be reached
  const home = navGrid.areas[first];
  if (home && ![-CELLS - 1, -CELLS, -CELLS + 1, -1, 0, 1, CELLS - 1, CELLS, CELLS + 1].some(d => navGrid.areas[last + d] === home)) {
    const gx = last % CELLS, gz = Math.floor(last / CELLS);
    let nearest = Infinity;
    for (let i = 0; i < navGrid.length; i++) {
      if (navGrid.areas[i] !== home) continue;
      const d = (i % CELLS - gx) ** 2 + (Math.floor(i / CELLS) - gz) ** 2;
      if (d < nearest) [nearest, last] = [d, i];
    }
    goal = new THREE.Vector2(last % CELLS - MAP_SIZE / 2, Math.floor(last / CELLS) - MAP_SIZE / 2);
    cut = pathCut = true;
    if (last === first) return [goal];
  }
  const cost = new Float64Array(CELLS * CELLS).fill(Infinity);      // 32-bit rounding made it redo squares
  const done = new Uint8Array(CELLS * CELLS);
  const from = new Int32Array(CELLS * CELLS).fill(-1);
  const guess = i => Math.hypot(i % CELLS - last % CELLS, Math.floor(i / CELLS) - Math.floor(last / CELLS));

  // Smallest estimate on top
  const heap = [[0, first]];
  const push = item => {
    let i = heap.push(item) - 1;
    for (let up; i > 0 && heap[up = (i - 1) >> 1][0] > item[0]; i = up) heap[i] = heap[up];
    heap[i] = item;
  };
  const pop = () => {
    const top = heap[0], item = heap.pop();
    if (heap.length) {
      let i = 0;
      for (let child; (child = i * 2 + 1) < heap.length; i = child) {
        if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
        if (heap[child][0] >= item[0]) break;
        heap[i] = heap[child];
      }
      heap[i] = item;
    }
    return top;
  };

  cost[first] = 0;
  const open = (x, z) => x >= 0 && z >= 0 && x < CELLS && z < CELLS &&
    (navGrid[z * CELLS + x] || z * CELLS + x === last);
  let closest = first;
  while (heap.length) {
    const [, current] = pop();
    if (done[current]) continue;
    done[current] = 1;
    if (guess(current) < guess(closest)) closest = current;
    if (current === last) break;
    const x = current % CELLS, z = Math.floor(current / CELLS);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || !open(x + dx, z + dz)) continue;
        if (dx && dz && (!open(x + dx, z) || !open(x, z + dz))) continue;   // no corner cutting
        const next = (z + dz) * CELLS + x + dx;
        const total = cost[current] + (dx && dz ? Math.SQRT2 : 1);
        if (total >= cost[next]) continue;
        cost[next] = total;
        from[next] = current;
        push([total + guess(next), next]);
      }
    }
  }
  const reached = from[last] !== -1;
  if (!reached && first !== last) pathCut = true;
  if (!reached && closest === first) return [goal];

  const points = reached ? [goal] : [];
  for (let i = reached ? from[last] : closest; i !== -1 && i !== first; i = from[i]) {
    points.unshift(new THREE.Vector2(i % CELLS - MAP_SIZE / 2, Math.floor(i / CELLS) - MAP_SIZE / 2));
  }
  // Keep only the points where the route actually has to turn
  const path = [];
  let here = start;
  for (let i = 0; i < points.length;) {
    let far = i;
    while (far + 1 < points.length && far - i < 48 && !isBlocked(here, points[far + 1], side)) far++;
    here = points[far];
    path.push(here);
    i = far + 1;
  }
  if (path.length > 1) {
    navGrid.routes.unshift({ start: start.clone(), goal: asked, cut, path: path.map(p => p.clone()) });
    navGrid.routes.length = Math.min(navGrid.routes.length, 8);
  }
  return path;
}

// Boats follow the river one row of blocks at a time
// Boats cannot pass a shallow ford, or a bridge that is down (a raised drawbridge lets them through)
const shoal = z => FORDS.some(f => Math.abs(z - f) < FORD_HALF + 0.5) ||
  buildings.some(b => b.type === 'bridge' && !b.vertical && b.progress >= 1 && !b.raised && Math.abs(z - b.z) < BRIDGE_WIDTH / 2 + 0.5);

function sailPath(start, goal) {
  const row = z => Math.floor(z / RIVER_BLOCK);
  const path = [];
  const direction = Math.sign(goal.y - start.y);
  let before = start.y;
  for (let r = row(start.y) + direction; direction && (row(goal.y) - r) * direction > 0; r += direction) {
    const z = (r + 0.5) * RIVER_BLOCK;
    if (shoal(z) && !shoal(before)) return path;            // it stops short of the ford or the bridge
    path.push(new THREE.Vector2(riverX(z), z));
    before = z;
  }
  if (shoal(goal.y) && !shoal(before)) return path;
  return [...path, goal];
}

// ---------- Cannons: horses or ready to fire ----------
// Hitched, a gun travels fast behind two horses, barrel to the back, and cannot fire. Deployed, it
// fires, turns slowly, and its crew can only push it a few steps. Changing takes a moment either way.
const GUNS = ['cannon', 'culverin'];
const isGun = v => GUNS.includes(v.type);
const GUN_ROOM = 4.2, GUN_SHIFT = 1.5, GUN_HITCHED = 1.7, GUN_PUSH = 0.6, GUN_SHORT = 30, GUN_TURN = 1.2;
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const turnToward = (from, to, most) => from + THREE.MathUtils.clamp(wrapAngle(to - from), -most, most);
const angleTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// `face` is where the gun will point afterwards; without one it swings right round
function setHitched(v, on, face) {
  if (Boolean(v.hitched) === on) return;
  v.hitched = on;
  v.shift = GUN_SHIFT - (v.shift > 0 ? v.shift : 0);
  v.turnFrom = v.group.rotation.y;
  v.turnTo = face ?? v.group.rotation.y + Math.PI;
  v.faceTo = null;
}

function updateGuns(dt) {
  for (const v of units) {
    if (!isGun(v)) continue;
    if (v.shift > 0) {
      v.shift = Math.max(0, v.shift - dt);
      const t = 1 - v.shift / GUN_SHIFT;
      v.group.rotation.y = v.turnFrom + wrapAngle(v.turnTo - v.turnFrom) * t * t * (3 - 2 * t);
      continue;
    }
    const at = v.group.position, foe = v.target && alive(v.target) ? v.target : null;
    let far = 0;                                   // how far it still has to travel
    if (foe) {
      const to = foe.group.position;
      const gap = foe.half ? Math.max(Math.abs(to.x - at.x), Math.abs(to.z - at.z)) - foe.half
        : Math.hypot(to.x - at.x, to.z - at.z) - foe.radius;
      far = gap - v.radius - rangeOf(v);
      if (far <= 0) {                              // in range: down from the horses, turning on to it
        v.faceTo = null;
        if (v.hitched) setHitched(v, false, angleTo(at, to));
        continue;
      }
    } else if (v.path.length) {
      let x = at.x, z = at.z;
      for (const spot of v.path) {
        far += Math.hypot(spot.x - x, spot.y - z);
        [x, z] = [spot.x, spot.y];
      }
    }
    if (v.path.length || foe) v.faceTo = null;
    if (!v.hitched && v.path.length && far > GUN_SHORT) {
      setHitched(v, true, Math.atan2(v.path[0].x - at.x, v.path[0].y - at.z) + Math.PI);
    } else if (v.faceTo != null) {                 // turning where it stands
      v.group.rotation.y = turnToward(v.group.rotation.y, v.faceTo, GUN_TURN * dt);
      if (Math.abs(wrapAngle(v.faceTo - v.group.rotation.y)) < 0.02) v.faceTo = null;
    }
  }
}

// ---------- Commands ----------
function walkTo(v, goal) {
  if (v.water) {
    const from = new THREE.Vector2(v.group.position.x, v.group.position.z);
    v.path = sailPath(from, toWater(goal));
  } else {
    const side = sideOf(v);
    const start = new THREE.Vector2(v.group.position.x, v.group.position.z);
    pushOut(goal, CORNER_MARGIN, side);
    v.path = findPath(start, goal, side);
    v.cut = pathCut;
    v.dest = goal.clone();
  }
  v.best = Infinity;
  v.stuck = 0;
  v.replans = 0;
  v.formGroup = null;
}

function selectedUnits() {
  return units.filter(v => v.selected);
}

function selectedVillagers() {
  return selectedUnits().filter(v => v.type === 'villager');
}

// An army marches as one block facing the way it goes. Rows by kind, front to back: knights and horsemen, swordsmen,
// horse archers, musketeers, archers, then guns. It first forms up where it stands, then walks at the pace of its
// slowest fighter, so everyone arrives together. Villagers, the discoverer and boats just follow behind.
const FORMATION_WIDTH = 10;
const formations = [];

function formationClass(v) {
  if (v.siege || v.splash || v.type === 'culverin') return 5;
  if (v.giant) return 0;
  if (v.type === 'horseArcher') return 2;
  if (v.type === 'musketeer') return 3;
  if (v.range) return 4;
  return v.mount ? 0 : 1;
}

const inFormation = v => !v.water && v.type !== 'villager' && v.type !== 'discoverer' && Boolean(v.damage || v.siege || v.splash);

// Each fighter's place as {lat: across the block, fwd: along the way it faces}, the block centred on 0
function formationSlots(list, side) {
  const kinds = [[], [], [], [], [], []];
  for (const v of list) kinds[formationClass(v)].push(v);
  const rows = [];
  for (const kind of kinds) {
    if (!kind.length) continue;
    const count = Math.ceil(kind.length / FORMATION_WIDTH), per = Math.ceil(kind.length / count);
    for (let i = 0; i < count; i++) rows.push(kind.slice(i * per, (i + 1) * per));
  }
  let depth = 0, before = 0;
  const placed = rows.map((row, r) => {
    const gap = Math.max(1, ...row.map(v => v.radius * 2 + 0.3));
    if (r) depth += Math.max(gap, before, row.some(isGun) ? GUN_ROOM : 0);      // room for the horses in front
    before = gap;
    return { row: [...row].sort((a, b) => side(a) - side(b)), gap, depth };      // nobody crosses over
  });
  const slots = new Map();
  for (const { row, gap, depth: at } of placed) {
    row.forEach((v, c) => slots.set(v, { lat: (c - (row.length - 1) / 2) * gap, fwd: depth / 2 - at }));
  }
  return { slots, depth };
}

function moveUnits(selected, target) {
  if (!selected.length) return;
  const limit = MAP_SIZE / 2 - 1;
  const n = selected.length;
  let cx = 0, cz = 0;
  for (const v of selected) { cx += v.group.position.x / n; cz += v.group.position.z / n; }
  let dx = target.x - cx, dz = target.z - cz;
  const len = Math.hypot(dx, dz);
  [dx, dz] = len > 1 ? [dx / len, dz / len] : [0, 1];
  const px = -dz, pz = dx;                                          // across the line
  const side = v => (v.group.position.x - cx) * px + (v.group.position.z - cz) * pz;
  const fighters = selected.filter(inFormation);
  const { slots, depth } = formationSlots(fighters, side);
  const formUp = fighters.length > 1 && len > 12;
  // guns take their horses for a long way, and whenever they form up with an army
  const horses = len > GUN_SHORT || (formUp && fighters.some(v => !isGun(v)));
  const travel = v => v.speed * (isGun(v) && (horses || v.hitched) ? GUN_HITCHED : 1);
  const pace = fighters.length > 1 ? Math.min(...fighters.map(travel)) : null;
  const group = formUp ? { units: [], finals: new Map(), age: 0, pace, dx, dz } : null;
  const place = (x, z, slot) => new THREE.Vector2(x + px * slot.lat + dx * slot.fwd, z + pz * slot.lat + dz * slot.fwd).clampScalar(-limit, limit);
  let follower = 0;

  for (const v of selected) {
    v.board = v.unload = v.farm = null;
    v.belled = false;
    v.job = null;
    v.queue = [];
    v.gather = null;
    v.target = null;
    v.groupSpeed = null;
    const slot = slots.get(v);
    if (!slot) {                                                    // followers wait in a bunch behind the block
      const i = follower++, count = selected.length - fighters.length;
      const behind = fighters.length
        ? { lat: ((i % 6) - 2.5) * 1.2, fwd: -(depth / 2 + 2.5 + Math.floor(i / 6) * 1.2) }
        : { lat: (i % 6 - (Math.min(count, 6) - 1) / 2) * 1.2, fwd: -Math.floor(i / 6) * 1.2 };       // on their own: right on the spot clicked
      v.formDest = null;
      walkTo(v, place(target.x, target.z, behind));
      continue;
    }
    const final = place(target.x, target.z, slot);
    v.formDest = final;
    v.groupSpeed = !formUp && pace && travel(v) > pace ? pace : null;    // getting into place, everyone hurries
    if (isGun(v) && horses) setHitched(v, true, Math.atan2(dx, dz) + Math.PI);
    if (!formUp) {
      walkTo(v, final);
      continue;
    }
    walkTo(v, place(cx, cz, slot));                                 // first step into place where it stands
    v.formGroup = group;
    group.units.push(v);
    group.finals.set(v, final);
  }
  if (group) formations.push(group);

  if (selected[0].owner !== me) return;
  marker.position.set(target.x, heightAt(target.x, target.z) + 0.06, target.z);
  marker.visible = true;
  markerTime = 0.8;
}

// A block that has formed up sets off together; any new order for a unit takes it out of the block
function updateFormations(dt) {
  for (let i = formations.length - 1; i >= 0; i--) {
    const g = formations[i];
    g.age += dt;
    const members = g.units.filter(u => u.formGroup === g && u.hp > 0 && units.includes(u));
    const ready = g.age > 6 || members.filter(u => !u.path.length).length >= members.length * 0.7;     // stragglers catch up
    if (!ready) continue;
    // Those still on the way are timed to arrive with the rest: faster if behind, never running ahead
    const left = u => Math.hypot(g.finals.get(u).x - u.group.position.x, g.finals.get(u).y - u.group.position.z);
    const waiting = members.filter(u => !u.path.length).map(left).sort((a, b) => a - b);
    const usual = waiting[Math.floor(waiting.length / 2)];
    for (const u of members) {
      const late = u.path.length > 0, away = left(u);
      walkTo(u, g.finals.get(u).clone());                           // walkTo frees the unit from the block
      const full = u.speed * (u.hitched ? GUN_HITCHED : 1);
      const want = g.pace && (late && usual ? g.pace * away / usual : g.pace);
      u.groupSpeed = want && full > want ? want : null;
    }
    formations.splice(i, 1);
  }
  for (const g of formations) {                                     // while waiting, face the way the block will go
    for (const u of g.units) {
      if (u.formGroup === g && !u.path.length && !(u.shift > 0)) u.group.rotation.y = Math.atan2(g.dx, g.dz) + (u.hitched ? Math.PI : 0);
    }
  }
}

// Send units to free spots around a construction site
function buildWith(workers, building) {
  if (building.spots) {
    workers.forEach((v, i) => {
      const here = v.group.position;
      const near = building.rope                                   // a rope bridge: the end that is closer
        ? (() => { const ends = building.spots.slice(0, 3), others = building.spots.slice(3), d = list => Math.hypot(list[1].x - here.x, list[1].y - here.z); return d(ends) <= d(others) ? ends : others; })()
        : building.spots.filter(spot => (spot.x < building.x) === (here.x < riverX(building.z)));
      v.job = building;
      v.board = v.farm = null;
      v.gather = null;
      v.target = null;
      walkTo(v, near[i % near.length].clone());
    });
    return;
  }
  const d = building.half + UNIT_RADIUS + CORNER_MARGIN + 1;         // builders may stand a little way off
  const offsets = [0, -building.half * 0.6, building.half * 0.6];
  const spots = offsets.flatMap(o => [[o, d], [-d, o], [d, o], [o, -d]])
    .map(([x, z]) => new THREE.Vector2(building.x + x, building.z + z));
  const open = spots.filter(spot => pushOut(spot.clone()).distanceTo(spot) < 0.01);
  const pool = open.length ? open : spots;
  const free = [...pool];

  for (const v of workers) {
    if (!free.length) free.push(...pool);
    const here = new THREE.Vector2(v.group.position.x, v.group.position.z);
    free.sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
    v.job = building;
    v.board = v.farm = null;
    v.gather = null;
    v.target = null;
    walkTo(v, free.shift().clone());
  }
}

function attack(attackers, enemy) {
  for (const v of attackers.filter(u => u.damage)) {
    v.auto = false;
    v.board = v.unload = v.farm = null;
    v.job = null;
    v.queue = [];
    v.gather = null;
    v.target = enemy;
    v.repath = 0;
  }
}

// A newly placed building waits its turn for anyone already building
function queueBuild(workers, building) {
  const free = [];
  for (const v of workers) {
    if (v.job && v.job.progress < 1) (v.queue ??= []).push(building);
    else free.push(v);
  }
  if (free.length) buildWith(free, building);
}

// Right clicking a site means this one now, and the rest afterwards
function buildNow(workers, building) {
  for (const v of workers) {
    v.queue = (v.queue ?? []).filter(b => b !== building);
    if (v.job && v.job !== building && v.job.progress < 1) v.queue.unshift(v.job);
  }
  buildWith(workers, building);
}

function startNextJobs(workers) {
  const next = new Map();
  for (const v of workers) {
    let building = v.queue?.shift();
    while (building && building.progress >= 1) building = v.queue.shift();
    if (building) next.set(building, [...(next.get(building) ?? []), v]);
  }
  for (const [building, group] of next) buildWith(group, building);
}

// ---------- Boats and towers ----------
// A dry spot beside the water, and where a boat waits next to it
const bankSpot = (z, side) => {
  const [min, max] = riverSpan(z - 0.7, z + 0.7);
  return new THREE.Vector2((side < 0 ? min : max) + side * (RIVER_HALF + 0.8), z);
};
const mooring = (z, side) => new THREE.Vector2(riverX(z) + side * (RIVER_HALF - 0.9), z);

// Send units to get into a boat or a building
function boardOrder(list, host) {
  if (!list.length) return;
  const mean = list.reduce((sum, v) => sum + v.group.position.z, 0) / list.length;
  const side = Math.sign(list[0].group.position.x - riverX(mean)) || -1;
  if (host.water) {
    host.gather = host.target = host.unload = null;
    walkTo(host, mooring(mean, side));
  }
  list.forEach((v, i) => {
    v.job = v.gather = v.target = null;
    v.queue = [];
    v.belled = false;
    v.farm = null;
    v.board = host;
    v.boardSpot = host.water ? bankSpot(mean + (i % 5 - 2) * 0.7, side) : host.facing ? doorSpot(host) : null;
    v.retryAt = 0;
    v.path = [];
  });
}

function enter(unit, host) {
  setSelected(unit, false);
  units.splice(units.indexOf(unit), 1);
  scene.remove(unit.group);
  Object.assign(unit, { board: null, target: null, path: [] });
  host.passengers.push(unit);
  for (const other of [...units, ...bears]) if (other.target === unit) other.target = null;
  updateStatus();
}

function leave(unit, spot) {
  unit.group.position.set(spot.x, 0, spot.y);
  unit.path = [];
  units.push(unit);
  scene.add(unit.group);
}

function ejectAll(building) {
  const list = building.passengers.splice(0);
  list.forEach((v, i) => {
    leave(v, doorSpot(building, i));
    v.belled = false;
  });
  updateStatus();
}

function unloadOrder(boat, point) {
  const z = point.z;
  const side = Math.sign(point.x - riverX(z)) || -1;
  boat.gather = boat.target = null;
  boat.unload = { z, side, goal: new THREE.Vector2(point.x, point.z) };
  walkTo(boat, mooring(z, side));
}

function updateBoarding() {
  for (const v of [...units]) {
    const host = v.board;
    if (!host) continue;
    const gone = host.water && !units.includes(host);
    if (gone || host.passengers.length >= CAPACITY[host.type]) {
      v.board = null;
      v.path = [];
      if (!gone) tell(v.owner, 'No room left');
      continue;
    }
    const pos = v.group.position;
    const inReach = host.water
      ? Math.hypot(host.group.position.x - pos.x, host.group.position.z - pos.z) < 5
      : Math.max(Math.abs(pos.x - host.x), Math.abs(pos.z - host.z)) - host.half < 1.5;
    if (inReach) {
      enter(v, host);
    } else if (!v.path.length && performance.now() >= v.retryAt) {
      v.retryAt = performance.now() + 1000;
      walkTo(v, v.boardSpot?.clone() ?? new THREE.Vector2(host.x, host.z));
    }
  }

  // Loaded boats put people ashore once they reach the bank
  for (const boat of units.filter(u => u.water && u.unload && !u.path.length)) {
    const { z, side, goal } = boat.unload;
    const wait = mooring(z, side);
    if (Math.hypot(wait.x - boat.group.position.x, wait.y - boat.group.position.z) > 2.5) {
      walkTo(boat, wait);
      continue;
    }
    boat.passengers.splice(0).forEach((v, i) => {
      leave(v, bankSpot(boat.group.position.z + (i % 5 - 2) * 0.8, side));
      walkTo(v, new THREE.Vector2(goal.x + (i % 4) * 1.2, goal.y + Math.floor(i / 4) * 1.2));
    });
    boat.unload = null;
    updateStatus();
  }
}

// ---------- Alarm bell ----------
function ringBell(player) {
  player.ringing = !player.ringing;
  if (player === me) document.getElementById('bell').classList.toggle('ringing', player.ringing);
  if (player.ringing) {
    const shelters = buildings.filter(b => b.owner === player && b.progress >= 1 && CAPACITY[b.type] && b.type !== 'mine');
    const coming = new Map(shelters.map(b => [b, b.passengers.length]));
    for (const v of units.filter(u => u.owner === player && u.type === 'villager')) {
      const { x, z } = v.group.position;
      const host = shelters.filter(b => coming.get(b) < CAPACITY[b.type])
        .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (!host) continue;
      coming.set(host, coming.get(host) + 1);
      const before = { job: v.job, queue: v.queue ?? [], gather: v.gather, farm: v.farm };
      boardOrder([v], host);
      v.before = before;
      v.belled = true;
    }
    tell(player, 'Alarm! Villagers take shelter');
    return;
  }

  // All clear: everyone who fled comes out and goes back to work
  for (const b of buildings.filter(b => b.owner === player)) {
    b.passengers.filter(v => v.belled).forEach((v, i) => {
      b.passengers.splice(b.passengers.indexOf(v), 1);
      leave(v, new THREE.Vector2(b.x + (i % 5 - 2) * 0.9, b.z + b.half + 1 + Math.floor(i / 5)));
    });
  }
  for (const v of units.filter(u => u.owner === player && u.belled)) {
    const { job, queue, gather: node, farm } = v.before;
    v.board = null;
    v.belled = false;
    v.path = [];
    if (farm && buildings.includes(farm)) assignFarm([v], farm);
    else if (node && nodes.includes(node)) gather([v], node);
    else if (job && job.progress < 1 && buildings.includes(job)) buildWith([v], job);
    v.queue = queue;
    if (!v.job && !v.gather && !v.farm) startNextJobs([v]);
  }
  updateStatus();
  tell(player, 'All clear');
}

document.getElementById('bell').addEventListener('click', e => {
  e.target.blur();
  issue({ type: 'bell' });
});

// ---------- Cotton farms ----------
const farmers = farm => units.filter(v => v.farm === farm);
const farmSpot = (farm, slot) => new THREE.Vector2(farm.x + WORKPLACES[farm.type].spots[slot][0], farm.z + WORKPLACES[farm.type].spots[slot][1]);

// Put a unit to rest, whatever it was doing
const halt = v => Object.assign(v, { job: null, queue: [], gather: null, target: null, board: null, farm: null,
  march: null, resume: null, unload: null, path: [], cut: false });

// The nearest place at a farm that nobody working inside it has taken
function freeSlot(v, farm) {
  const taken = new Set(farmers(farm).filter(u => u !== v).map(u => u.slot));
  const { x, z } = v.group.position;
  const away = i => { const spot = farmSpot(farm, i); return Math.hypot(spot.x - x, spot.y - z); };
  return Array.from({ length: COTTON_WORKERS }, (_, i) => i).filter(i => !taken.has(i))
    .reduce((best, i) => best === undefined || away(i) < away(best) ? i : best, undefined) ?? 0;
}

function nearbyWork(v, cx, cz, want = ['site', 'farm', 'node'], type = null) {
  if (v.type !== 'villager') return null;
  const pos = v.group.position;
  let best = null;
  const take = (kind, target, x, z, reachable, extra = 0) => {
    const score = Math.hypot(x - cx, z - cz) + extra;
    if (score <= WORK_REACH + extra && (!best || score < best.score) && reachable()) best = { kind, target, score };
  };
  if (want.includes('site')) {
    for (const b of buildings) {
      if (b.owner !== v.owner || b.progress >= 1) continue;
      const aside = Math.atan2(pos.x - b.x, pos.z - b.z), r = b.half + 1.2;
      take('site', b, b.x, b.z, () => b.spots ? b.spots.some(s => joinsGround(v, s.x, s.y)) : joinsGround(v, b.x + Math.sin(aside) * r, b.z + Math.cos(aside) * r),
        units.filter(u => u.job === b).length * 4);        // rather one that has few builders
    }
  }
  if (want.includes('farm')) {
    for (const b of buildings) {
      if (b.owner !== v.owner || b.progress < 1 || !WORKPLACES[b.type] || (type && b.type !== type) || farmers(b).length >= COTTON_WORKERS) continue;
      take('farm', b, b.x, b.z, () => joinsGround(v, b.x, b.z + b.half + 1));
    }
  }
  if (want.includes('node')) {
    for (const n of nodes) {
      if (n.fish || n.left <= 0) continue;
      take('node', n, n.x, n.z, () => joinsGround(v, n.x, n.z + n.radius + 0.7));
    }
  }
  return best;
}
function startWork(v, work) {
  if (work.kind === 'site') buildWith([v], work.target);
  else if (work.kind === 'farm') assignFarm([v], work.target);
  else gather([v], work.target);
}

function assignFarm(list, farm) {
  let turnedAway = 0;
  for (const v of list) {
    if (v.farm === farm) continue;
    if (farmers(farm).length >= COTTON_WORKERS) {
      const other = nearbyWork(v, farm.x, farm.z, ['farm'], farm.type);       // full: another of the same sort close by
      if (other && other.target !== farm) { assignFarm([v], other.target); continue; }
      turnedAway++;
      halt(v);
      continue;
    }
    Object.assign(v, { job: null, gather: null, target: null, board: null, queue: [], belled: false, farm, slot: null });
    walkTo(v, farmSpot(farm, freeSlot(v, farm)));       // head in; the place is only taken on arrival
    v.retryAt = performance.now() + 1000;
  }
  if (turnedAway) tell(list[0].owner, `The ${BUILDING_NAMES[farm.type].toLowerCase()} is full (${COTTON_WORKERS} villagers)`);
}

function updateFarms(dt) {
  for (const v of units) {
    if (!v.farm) continue;
    const farm = v.farm, pos = v.group.position;
    const inside = Math.abs(pos.x - farm.x) <= farm.half && Math.abs(pos.z - farm.z) <= farm.half;
    if (inside && v.slot == null) {
      v.slot = freeSlot(v, farm);
      walkTo(v, farmSpot(farm, v.slot));
    }
    const spot = v.slot == null ? null : farmSpot(farm, v.slot);
    const astray = !spot || Math.hypot(spot.x - pos.x, spot.y - pos.z) > 0.8;
    if (!v.path.length && astray && performance.now() >= (v.retryAt ?? 0)) {
      v.retryAt = performance.now() + 1000;
      walkTo(v, spot ?? farmSpot(farm, freeSlot(v, farm)));
    }
    if (!inside) continue;
    const place = WORKPLACES[farm.type];
    if (!v.path.length) {
      v.working = true;
      v.group.rotation.y = Math.atan2(...place.spots[v.slot]);   // face the outer rows
    }
    farm.pending = (farm.pending ?? 0) + dt * place.rate(farm.owner);
    const whole = Math.floor(farm.pending);
    if (whole) {
      farm.pending -= whole;
      farm.made = (farm.made ?? 0) + whole;
      farm.owner.stock[place.kind] += whole;
      showStock();
      puff(pos.x, 1.6, pos.z, 1, place.sparkle);         // a little sparkle of what was made
    }
  }
}

// ---------- Nowhere to go ----------
// Close enough to the work to be getting on with it
function engaged(v) {
  const { x, z } = v.group.position;
  const square = b => Math.max(Math.abs(x - b.x), Math.abs(z - b.z)) - b.half;
  if (v.gather) return Math.hypot(v.gather.x - x, v.gather.z - z) <= v.gather.radius + (v.gather.fish ? 2.2 : 1.6);
  if (v.farm) return square(v.farm) <= 0;
  if (v.board) return v.board.water ? Math.hypot(v.board.group.position.x - x, v.board.group.position.z - z) < 5 : square(v.board) < 1.5;
  if (v.job) return v.job.spots ? v.job.spots.some(s => Math.hypot(x - s.x, z - s.y) < 2.5) : square(v.job) < 1.5;
  if (v.target) return Boolean(v.range) || Math.hypot(v.target.group.position.x - x, v.target.group.position.z - z) - (v.target.half ?? 0) <= 2.5;
  return false;
}

// Someone sent where no path leads stops: at once if the player can see the place,
// otherwise they set off and give up when it comes into sight or they can get no closer
function updateStranded() {
  for (const v of units) {
    if (!v.cut || v.water) continue;
    if (engaged(v)) continue;
    if (v.path.length && !(v.known || teamSees(v.owner.team, v.dest.x, v.dest.y))) continue;
    halt(v);
    tell(v.owner, 'No way there');
  }
}

