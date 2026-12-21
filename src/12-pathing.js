'use strict';
// ---------- Pathing around buildings ----------
// All points are Vector2 where (x, y) means world (x, z).
const CORNER_MARGIN = 0.2;

// Trees close together make a wall nobody walks through; cutting them down opens a way.
// The rocks of gold and iron, berry bushes, a sleeping giant and the ruins are solid too: they are
// stamped on the same map of squares, each with a body of its own size.
let treeGrid = null;
const TREE_BLOCK = 1.25;
const SOLID_SITE = { giant: [2.1, 1.2], ruin: [2.6, 0] };   // sites that are walked round: reach, and how far the body sits towards +z (a post has a road through it)
// How far the body of something reaches (0: walk through it). A crate stands where villagers queue, a fish in water.
function solidOf(n) {
  if (n.kind === 'wood') return TREE_BLOCK;
  if (n.crate || n.fish || n.meat) return 0;
  return n.kind === 'gold' || n.kind === 'metal' ? 1.8 : n.kind === 'food' ? 0.8 : 0;
}
const siteSolid = s => s.kind === 'giant' && s.done ? 0 : SOLID_SITE[s.kind]?.[0] ?? 0;
// Squares are a unit apart, so even a bush marks one square: any point is within 0.72 of one
const bodyOf = r => Math.max(r, 0.72);
function eachSolid(visit, x0 = -Infinity, x1 = Infinity, z0 = -Infinity, z1 = Infinity) {
  for (const n of nodes) {
    const r = solidOf(n);
    if (r > 0 && n.x >= x0 && n.x <= x1 && n.z >= z0 && n.z <= z1) visit(n.x, n.z, bodyOf(r));
  }
  for (const s of sites) {
    const r = siteSolid(s);
    if (r > 0 && s.x >= x0 && s.x <= x1 && s.z >= z0 && s.z <= z1) visit(s.x, s.z + SOLID_SITE[s.kind][1], bodyOf(r));
  }
}
function treeCells() {
  if (treeGrid && treeGrid.length === CELLS * CELLS) return treeGrid;
  const grid = new Uint8Array(CELLS * CELLS), half = MAP_SIZE / 2;
  eachSolid((x, z, reach) => {
    for (let j = Math.ceil(z - reach); j <= z + reach; j++) {
      for (let i = Math.ceil(x - reach); i <= x + reach; i++) {
        const cx = i + half, cz = j + half;
        if (cx >= 0 && cz >= 0 && cx < CELLS && cz < CELLS && Math.hypot(i - x, j - z) <= reach) grid[cz * CELLS + cx] = 1;
      }
    }
  });
  return treeGrid = grid;
}
function treeBlocked(x, z) {
  const half = MAP_SIZE / 2, i = Math.round(x + half), j = Math.round(z + half);
  return i >= 0 && j >= 0 && i < CELLS && j < CELLS && treeCells()[j * CELLS + i] === 1;
}

// A tree can be chopped when its stand-beside spot joins the ground this unit is on
function treeExposed(tree, v) {
  const side = sideOf(v), grid = navGridFor(side), half = MAP_SIZE / 2;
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
  patchGrids();
  const steps = Math.ceil(a.distanceTo(b) / 0.3), grid = navGrids[`${side}`], half = MAP_SIZE / 2;
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = a.x + (b.x - a.x) * t, z = a.y + (b.y - a.y) * t;
    if (grid) {                                  // open squares all round the point: no need to look closer
      const u = Math.floor(x + half), v = Math.floor(z + half), at = v * CELLS + u;
      // (water is still asked for: a bank can bend, or a side stream slip, between four open squares)
      if (u >= 0 && v >= 0 && u < CELLS - 1 && v < CELLS - 1 && grid[at] && grid[at + 1] && grid[at + CELLS] && grid[at + CELLS + 1] &&
        dry(x, z)) continue;
    }
    if (!walkable(x, z, side)) return true;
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

// 1 where this side can stand. Says the same as walkable(), a whole map at a time, or just the squares of one box
// [i0, j0, i1, j1] in a map already drawn.
function openCells(side, open = new Uint8Array(CELLS * CELLS), [i0, j0, i1, j1] = [0, 0, CELLS - 1, CELLS - 1]) {
  const half = MAP_SIZE / 2;
  // every cell of the box strictly closer than `reach` to a building's middle
  const around = (b, rx, rz, paint) => {
    for (let z = Math.max(j0 - half, Math.ceil(b.z - rz)); z <= Math.min(j1 - half, Math.floor(b.z + rz)); z++) {
      for (let x = Math.max(i0 - half, Math.ceil(b.x - rx)); x <= Math.min(i1 - half, Math.floor(b.x + rx)); x++) {
        paint((z + half) * CELLS + x + half, Math.abs(x - b.x), Math.abs(z - b.z));
      }
    }
  };
  footing ??= readGround();
  const trees = treeCells();
  for (let j = j0; j <= j1; j++) {
    for (let at = j * CELLS + i0; at <= j * CELLS + i1; at++) open[at] = footing[at] === 2 && !trees[at] ? 1 : 0;
  }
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
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const at = j * CELLS + i;
      if (open[at] && !inHeart(i - half, j - half) && !opened(i - half, j - half, side)) open[at] = 0;
    }
  }
  return open;
}

function buildNavGrid(side) {
  const t0 = performance.now();
  CELLS = MAP_SIZE + 1;
  const navGrid = openCells(side);
  navGrid.areas = areasOf(navGrid);
  navGrid.sizes = navGrid.areas.sizes;            // squares in each area
  navGrid.routes = [];                           // recent ways, forgotten with the grid
  pathMapMs = performance.now() - t0;
  return navGrid;
}

// A building, or a new tree, changes only the ground it stands on. Drawing every map again for that froze the game
// for a moment, so the spot is noted and the maps are patched there the next time one is wanted.
const stale = [];              // [x, z, reach across, reach down]
function groundChanged(b) {
  if (!Object.keys(navGrids).length) return;                // nothing drawn yet
  let across = b.half + UNIT_RADIUS, down = across;
  if (b.rope) {
    const long = b.rope.span / 2 + ROPE_ANCHOR, wide = ROPE_WIDTH / 2;
    [across, down] = b.rope.axis === 'h' ? [long, wide] : [wide, long];
  } else if (b.type === 'bridge') {                         // one over the river itself is painted right across the map
    [across, down] = b.vertical ? [BRIDGE_WIDTH / 2, b.span / 2] : [MAP_SIZE, BRIDGE_WIDTH / 2];
  }
  stale.push([b.x, b.z, across + 1, down + 1]);
}

// Only trees stand in the way: a new one is noted like a building
function nodeAdded(kind, x, z) {
  if (kind !== 'wood' && kind !== 'gold' && kind !== 'metal' && kind !== 'food') return;
  treeGrid = null;
  groundChanged({ x, z, half: kind === 'wood' ? TREE_BLOCK : 1.5 });
}

// A site came, went or changed: the squares round it are looked at again
function siteChanged(site) {
  treeGrid = null;
  groundChanged({ x: site.x, z: site.z, half: (SOLID_SITE[site.kind]?.[0] ?? 2) + 2 });
}

// Something solid that is not a tree ran out (a mine, a bush): its squares open again
function solidGone(node) {
  treeGrid = null;
  groundChanged({ x: node.x, z: node.z, half: 1.5 });
}

function navGridFor(side) {
  patchGrids();
  return navGrids[`${side}`] ??= buildNavGrid(side);
}

function patchGrids() {
  if (!stale.length) return;
  const half = MAP_SIZE / 2, cell = v => THREE.MathUtils.clamp(v + half, 0, CELLS - 1);
  const boxes = stale.splice(0).map(([x, z, across, down]) =>
    [cell(Math.ceil(x - across)), cell(Math.ceil(z - down)), cell(Math.floor(x + across)), cell(Math.floor(z + down))]);
  for (const key of Object.keys(navGrids)) {
    const grid = navGrids[key], side = key === 'bear' ? 'bear' : key === 'null' ? null : Number(key);
    const shut = [], freed = [];
    for (const box of boxes) {
      const [i0, j0, i1, j1] = box, before = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) before.push(grid[j * CELLS + i]);
      openCells(side, grid, box);
      let k = 0;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++, k++) {
          const at = j * CELLS + i;
          if (grid[at] !== before[k]) (grid[at] ? freed : shut).push(at);
        }
      }
    }
    if (!shut.length && !freed.length) continue;
    if (shut.length) splitAreas(grid, shut);
    if (freed.length) joinAreas(grid, freed);
    if (grid.regions) redoRegions(grid, shut.concat(freed));
    grid.routes.length = 0;
  }
}

// Takes the shut squares out of their areas. Where that cuts one in two, the pieces are found by walking out from all
// the squares beside the shut ones at once, a step each in turn: walks that meet are one piece, and a walk that runs
// out of ground is a piece of its own, with a new number. The last one going keeps the old number, so the big side of
// a map is never walked over.
function splitAreas(grid, shut) {
  const { areas, sizes } = grid;
  const gone = [];
  for (const at of shut) {
    if (grid[at] || !areas[at]) continue;                 // never in an area
    sizes[areas[at]]--;
    areas[at] = 0;
    gone.push(at);
  }
  const rim = new Map();                                  // area -> the squares of it beside the shut ones
  for (const at of gone) {
    for (const next of [at - 1, at + 1, at - CELLS, at + CELLS]) {
      if (!areas[next]) continue;
      if (!rim.has(areas[next])) rim.set(areas[next], new Set());
      rim.get(areas[next]).add(next);
    }
  }
  for (const [area, seeds] of rim) {
    if (seeds.size < 2) continue;
    const walks = [...seeds].map(at => ({ todo: [at], all: [at], into: null }));
    const whose = new Map(walks.map(walk => [walk.all[0], walk]));
    const found = walk => { while (walk.into) walk = walk.into; return walk; };
    let going = walks.length;
    while (going > 1) {
      for (const walk of walks) {
        if (going <= 1) break;
        if (walk.into || walk.done) continue;
        if (!walk.todo.length) {                          // cut off: these squares are an area of their own now
          const id = sizes.length;
          for (const at of walk.all) areas[at] = id;
          sizes.push(walk.all.length);
          sizes[area] -= walk.all.length;
          walk.done = true;
          going--;
          continue;
        }
        const at = walk.todo.pop();
        let mine = walk;
        for (const next of [at - 1, at + 1, at - CELLS, at + CELLS]) {
          if (areas[next] !== area) continue;
          const other = whose.get(next);
          if (!other) {
            whose.set(next, mine);
            mine.todo.push(next);
            mine.all.push(next);
            continue;
          }
          const theirs = found(other);
          if (theirs === mine) continue;
          const [big, small] = theirs.all.length > mine.all.length ? [theirs, mine] : [mine, theirs];
          for (const cell of small.all) big.all.push(cell);
          for (const cell of small.todo) big.todo.push(cell);
          small.into = big;
          mine = big;
          going--;
        }
      }
    }
  }
}

// A felled tree only opens ground, so the maps are patched where it stood instead of drawn afresh
function treeFelled(tree) {
  if (!treeGrid || treeGrid.length !== CELLS * CELLS) {     // to be read afresh anyway: note the spot like any change
    treeGrid = null;
    groundChanged({ x: tree.x, z: tree.z, half: TREE_BLOCK });
    return;
  }
  patchGrids();
  const half = MAP_SIZE / 2, near = [];
  eachSolid((x, z, reach) => near.push({ x, z, reach }), tree.x - 5, tree.x + 5, tree.z - 5, tree.z + 5);
  const freed = [];
  for (let z = Math.ceil(tree.z - TREE_BLOCK); z <= tree.z + TREE_BLOCK; z++) {
    for (let x = Math.ceil(tree.x - TREE_BLOCK); x <= tree.x + TREE_BLOCK; x++) {
      const i = x + half, j = z + half, at = j * CELLS + i;
      if (i < 1 || j < 1 || i >= CELLS - 1 || j >= CELLS - 1 || !treeGrid[at] || near.some(n => Math.hypot(x - n.x, z - n.z) <= n.reach)) continue;
      treeGrid[at] = 0;
      freed.push([at, x, z]);
    }
  }
  if (!freed.length) return;
  for (const key of Object.keys(navGrids)) {
    const grid = navGrids[key], side = key === 'bear' ? 'bear' : key === 'null' ? null : Number(key);
    let waiting = freed.filter(([at, x, z]) => !grid[at] && walkable(x, z, side)).map(([at]) => at);
    for (const at of waiting) grid[at] = 1;
    joinAreas(grid, waiting);
    if (grid.regions) openInRegions(grid, waiting);
    grid.routes.length = 0;
  }
}

// Each patch of newly opened squares takes the number of the area it touches; areas it joins take the biggest one's.
// Only the smaller areas are walked to be renumbered, so a pocket in a forest costs next to nothing.
function joinAreas(grid, opened) {
  const { areas } = grid, pending = new Set(opened);
  const sizes = grid.sizes, around = at => [at - 1, at + 1, at - CELLS, at + CELLS];
  for (const seed of opened) {
    if (!pending.delete(seed)) continue;
    const patch = [seed], touched = new Map();             // area -> one square of it
    for (let i = 0; i < patch.length; i++) {
      for (const next of around(patch[i])) {
        if (pending.delete(next)) patch.push(next);
        else if (areas[next]) touched.set(areas[next], next);
      }
    }
    const [keep = Math.max(1, sizes.length), ...others] = [...touched.keys()].sort((a, b) => sizes[b] - sizes[a]);
    for (const at of patch) areas[at] = keep;
    sizes[keep] = (sizes[keep] ?? 0) + patch.length;
    for (const other of others) {
      const todo = [touched.get(other)];
      areas[todo[0]] = keep;
      while (todo.length) {
        for (const next of around(todo.pop())) if (areas[next] === other) { areas[next] = keep; todo.push(next); }
      }
      sizes[keep] += sizes[other];
      sizes[other] = 0;
    }
  }
}

// Gives every connected stretch of open ground its own number
function areasOf(navGrid) {
  const areas = new Int32Array(navGrid.length), todo = new Int32Array(navGrid.length);
  const sizes = [0];
  let count = 0;
  for (let seed = 0; seed < navGrid.length; seed++) {
    if (!navGrid[seed] || areas[seed]) continue;
    areas[seed] = ++count;
    todo[0] = seed;
    let size = 1, total = 1;
    const take = next => {
      if (navGrid[next] && !areas[next]) { areas[next] = count; todo[size++] = next; total++; }
    };
    while (size) {
      const at = todo[--size], x = at % CELLS;
      if (x > 0) take(at - 1);
      if (x < CELLS - 1) take(at + 1);
      if (at >= CELLS) take(at - CELLS);
      if (at + CELLS < navGrid.length) take(at + CELLS);
    }
    sizes.push(total);
  }
  areas.sizes = sizes;
  return areas;
}

function sharedRoute(navGrid, start, goal, side) {
  for (const route of navGrid.routes) {
    if (route.start.distanceTo(start) > 10 || route.goal.distanceTo(goal) > 10) continue;
    if (isBlocked(start, route.path[0], side)) continue;
    const way = route.path.map(p => p.clone());
    if (!route.cut) {
      if (isBlocked(way.at(-2), goal, side)) continue;
      way[way.length - 1] = goal;
    }
    // it starts from the farthest corner in sight: the ones before may be behind the walker, and going
    // back for them, again at every new plan, kept it pacing to and fro at a corner for good
    while (way.length > 1 && !isBlocked(start, way[1], side)) way.shift();
    if (route.cut) pathCut = true;                      // it stops short for everyone
    return way;
  }
  return null;
}

let pathCut = false;       // did the last path asked for stop short of its goal?
let pathEager = 1.2;       // above 1 the search leans toward the goal: far fewer squares, a route a little longer at worst

// Smallest estimate on top
function heapPush(heap, item) {
  let i = heap.push(item) - 1;
  for (let up; i > 0 && heap[up = (i - 1) >> 1][0] > item[0]; i = up) heap[i] = heap[up];
  heap[i] = item;
}
function heapPop(heap) {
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
}

// ---------- Regions ----------
// The map is cut into blocks, and each block into the pieces of open ground inside it. A long walk is first
// planned from piece to piece, a few thousand of them, and the search over squares then stays along that way.
const REGION = 16;
let regionFar = 60;        // walks longer than this many squares are planned by region first

function regionsOf(grid) {
  const regions = { of: new Int32Array(grid.length).fill(-1), middle: [], links: [], spare: [] };
  for (let z0 = 0; z0 < CELLS; z0 += REGION) {
    for (let x0 = 0; x0 < CELLS; x0 += REGION) cutBlock(grid, regions, x0, z0);
  }
  // pieces that touch across a block's edge are neighbours
  for (let z = 0; z < CELLS; z++) for (let x = REGION - 1; x < CELLS - 1; x += REGION) joinPieces(regions, z * CELLS + x, z * CELLS + x + 1);
  for (let z = REGION - 1; z < CELLS - 1; z += REGION) for (let x = 0; x < CELLS; x++) joinPieces(regions, z * CELLS + x, (z + 1) * CELLS + x);
  return regions;
}

// The pieces of open ground inside one block
function cutBlock(grid, { of, middle, links, spare }, x0, z0) {
  const todo = new Int32Array(REGION * REGION), x1 = Math.min(CELLS, x0 + REGION), z1 = Math.min(CELLS, z0 + REGION);
  for (let z = z0; z < z1; z++) {
    for (let x = x0; x < x1; x++) {
      const seed = z * CELLS + x;
      if (!grid[seed] || of[seed] >= 0) continue;
      const id = spare.pop() ?? links.length;
      links[id] = new Set();
      of[seed] = id;
      todo[0] = seed;
      let size = 1, sumX = 0, sumZ = 0, count = 0;
      const take = next => {
        if (grid[next] && of[next] < 0) { of[next] = id; todo[size++] = next; }
      };
      while (size) {
        const at = todo[--size], cx = at % CELLS, cz = (at - cx) / CELLS;
        sumX += cx; sumZ += cz; count++;
        if (cx > x0) take(at - 1);
        if (cx < x1 - 1) take(at + 1);
        if (cz > z0) take(at - CELLS);
        if (cz < z1 - 1) take(at + CELLS);
      }
      middle[id] = [sumX / count, sumZ / count];
    }
  }
}

function joinPieces({ of, links }, at, next) {
  if (of[at] >= 0 && of[next] >= 0) { links[of[at]].add(of[next]); links[of[next]].add(of[at]); }
}

// The blocks these squares lie in are cut up again, and joined to their neighbours
function redoRegions(grid, changed) {
  const { regions } = grid, { of, links, spare } = regions;
  const wide = Math.ceil(CELLS / REGION);
  const blocks = new Set(changed.map(at => Math.floor(Math.floor(at / CELLS) / REGION) * wide + Math.floor(at % CELLS / REGION)));
  for (const block of blocks) {
    const x0 = block % wide * REGION, z0 = Math.floor(block / wide) * REGION;
    const x1 = Math.min(CELLS, x0 + REGION), z1 = Math.min(CELLS, z0 + REGION);
    const old = new Set();
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        if (of[z * CELLS + x] >= 0) old.add(of[z * CELLS + x]);
        of[z * CELLS + x] = -1;
      }
    }
    for (const id of old) {
      for (const next of links[id]) links[next].delete(id);
      links[id].clear();
      spare.push(id);
    }
    cutBlock(grid, regions, x0, z0);
    for (let z = z0; z < z1; z++) {
      if (x0) joinPieces(regions, z * CELLS + x0, z * CELLS + x0 - 1);
      if (x1 < CELLS) joinPieces(regions, z * CELLS + x1 - 1, z * CELLS + x1);
    }
    for (let x = x0; x < x1; x++) {
      if (z0) joinPieces(regions, z0 * CELLS + x, (z0 - 1) * CELLS + x);
      if (z1 < CELLS) joinPieces(regions, (z1 - 1) * CELLS + x, z1 * CELLS + x);
    }
  }
}

// Newly opened squares join a piece beside them in their own block, and make neighbours of whatever they now touch
function openInRegions(grid, opened) {
  const { of, links, middle } = grid.regions;
  const block = at => `${Math.floor(at % CELLS / REGION)},${Math.floor(at / CELLS / REGION)}`;
  let waiting = [...opened];
  while (waiting.length) {
    const before = waiting.length;
    waiting = waiting.filter(at => {
      const host = [at - 1, at + 1, at - CELLS, at + CELLS].find(next => of[next] >= 0 && block(next) === block(at));
      if (host === undefined) return true;
      of[at] = of[host];
      return false;
    });
    if (waiting.length < before) continue;
    const at = waiting.shift();                        // nothing beside it in this block: it starts a piece of its own
    of[at] = links.length;
    links.push(new Set());
    middle.push([at % CELLS, Math.floor(at / CELLS)]);
  }
  for (const at of opened) {
    for (const next of [at - 1, at + 1, at - CELLS, at + CELLS]) {
      if (of[next] >= 0 && of[next] !== of[at]) { links[of[at]].add(of[next]); links[of[next]].add(of[at]); }
    }
  }
}

// The pieces a walk should pass through, and those beside them: the search over squares looks nowhere else
function corridor(grid, first, last) {
  const { of, middle, links } = grid.regions ??= regionsOf(grid);
  const a = of[first], b = of[last] >= 0 ? of[last] : [last - 1, last + 1, last - CELLS, last + CELLS].map(at => of[at]).find(id => id >= 0);
  if (!(a >= 0) || b === undefined) return null;
  const apart = (i, j) => Math.hypot(middle[i][0] - middle[j][0], middle[i][1] - middle[j][1]);
  const cost = new Map([[a, 0]]), from = new Map(), done = new Set(), heap = [[apart(a, b), a]];
  while (heap.length) {
    const [, now] = heapPop(heap);
    if (now === b) break;
    if (done.has(now)) continue;
    done.add(now);
    for (const next of links[now]) {
      const total = cost.get(now) + apart(now, next);
      if (total >= (cost.get(next) ?? Infinity)) continue;
      cost.set(next, total);
      from.set(next, now);
      heapPush(heap, [total + apart(next, b), next]);
    }
  }
  if (a !== b && !from.has(b)) return null;
  const allowed = new Uint8Array(links.length);
  for (let i = b; i !== undefined; i = from.get(i)) {
    allowed[i] = 1;
    for (const next of links[i]) allowed[next] = 1;
  }
  return { of, allowed };
}

// A* over the squares, only inside `within` when given. The working lists are kept and only the used squares wiped.
let searchCost = new Float64Array(0), searchFrom = null, searchDone = null;
function searchCells(navGrid, first, last, within) {
  if (searchCost.length !== navGrid.length) {
    searchCost = new Float64Array(navGrid.length).fill(Infinity);     // 32-bit rounding made it redo squares
    searchFrom = new Int32Array(navGrid.length).fill(-1);
    searchDone = new Uint8Array(navGrid.length);
  }
  const cost = searchCost, from = searchFrom, done = searchDone, touched = [first], heap = [[0, first]];
  const guess = i => {                                              // the walk over open squares, straight and diagonal
    const dx = Math.abs(i % CELLS - last % CELLS), dz = Math.abs(Math.floor(i / CELLS) - Math.floor(last / CELLS));
    return dx + dz - 0.586 * Math.min(dx, dz);
  };
  const open = (x, z) => {
    if (x < 0 || z < 0 || x >= CELLS || z >= CELLS) return false;
    const at = z * CELLS + x;
    return at === last || Boolean(navGrid[at]) && (!within || within.allowed[within.of[at]] === 1);
  };
  cost[first] = 0;
  let closest = first;
  while (heap.length) {
    const [, current] = heapPop(heap);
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
        if (cost[next] === Infinity) touched.push(next);
        cost[next] = total;
        from[next] = current;
        heapPush(heap, [total + pathEager * guess(next), next]);
      }
    }
  }
  const reached = from[last] !== -1, chain = [];
  for (let i = reached ? from[last] : closest; i !== -1 && i !== first; i = from[i]) chain.push(i);
  for (const i of touched) { cost[i] = Infinity; from[i] = -1; done[i] = 0; }
  return { reached, closest, chain: chain.reverse() };
}

// A* over the grid, then cut the zigzags out of the result
function findPath(start, goal, side = null) {
  pathCut = false;
  if (!isBlocked(start, goal, side)) return [goal];
  const navGrid = navGridFor(side);
  const shared = sharedRoute(navGrid, start, goal, side);
  if (shared) return shared;
  const asked = goal.clone();
  let cut = false;

  const cell = v => THREE.MathUtils.clamp(Math.round(v + MAP_SIZE / 2), 0, CELLS - 1);
  const first = cell(start.y) * CELLS + cell(start.x);
  let last = cell(goal.y) * CELLS + cell(goal.x);
  // Cut off (the other bank, say): head for the closest spot that can be reached
  const home = navGrid.areas[first];
  // only a straight neighbour can lead in: counting corners sent the search over the whole map for nothing
  if (home && ![-CELLS, -1, 0, 1, CELLS].some(d => navGrid.areas[last + d] === home)) {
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
  const gap = Math.hypot(last % CELLS - first % CELLS, Math.floor(last / CELLS) - Math.floor(first / CELLS));
  const within = gap > regionFar ? corridor(navGrid, first, last) : null;
  let found = searchCells(navGrid, first, last, within);
  if (!found.reached && within) found = searchCells(navGrid, first, last, null);
  const { reached, closest, chain } = found;
  if (!reached && first !== last) pathCut = true;
  if (!reached && closest === first) return [goal];

  const points = chain.map(i => new THREE.Vector2(i % CELLS - MAP_SIZE / 2, Math.floor(i / CELLS) - MAP_SIZE / 2));
  if (reached) points.push(goal);
  // Keep only the points where the route actually has to turn: from each corner reach for the farthest point in
  // sight, looking in doubling steps and then halving in, so a long straight is not tried one square at a time
  const path = [];
  let here = start;
  for (let i = 0; i < points.length;) {
    let far = i, step = 1, wall = Math.min(points.length, i + 49);
    while (far + step < wall) {
      if (isBlocked(here, points[far + step], side)) wall = far + step;
      else { far += step; step *= 2; }
    }
    while (wall - far > 1) {
      const mid = (far + wall) >> 1;
      if (isBlocked(here, points[mid], side)) wall = mid;
      else far = mid;
    }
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
const GUN_ROOM = 4.2, GUN_SHIFT = 1.0, GUN_HITCHED = 1.7, GUN_PUSH = 0.6, GUN_SHORT = 30, GUN_TURN = 1.2;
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

// A new way to the same place (something was built, or the unit was stuck): one that is lining up stays in its block
function reroute(v, goal) {
  const block = v.formGroup;
  walkTo(v, goal);
  v.formGroup = block;
}

function selectedUnits() {
  return units.filter(v => v.selected);
}

function selectedVillagers() {
  return selectedUnits().filter(v => v.type === 'villager');
}

// An army marches as one block facing the way it goes. Rows by kind, front to back: knights and horsemen, swordsmen,
// horse archers, musketeers, archers, then guns. Standing together, it first lines up where it is, then walks at the
// pace of its slowest fighter, so everyone arrives together. Nobody walks back to line up, and an army that is
// already walking, fighting or strung out sets off at once and gets into order on the way. Villagers, the discoverer
// and boats just follow behind.
const FORMATION_WIDTH = 10, FORM_REACH = 8;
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

// A block does not bend round walls and woods. A place with something between it and the middle of the
// block is given up, and another is taken from the open ground around the middle, nearest first, so that
// everyone stays on the same side. `spots` maps each unit to its place, and is changed where need be.
function fitSpots(spots, middle, side) {
  const anchor = pushOut(middle, CORNER_MARGIN, side);
  if (!walkable(anchor.x, anchor.y, side)) return;            // deep in the unexplored: nothing to measure against
  const taken = [], crowded = [];
  for (const [v, spot] of spots) {
    if (v.water || !isBlocked(anchor, spot, side)) taken.push(spot);
    else crowded.push(v);
  }
  if (!crowded.length) return;
  const grid = navGridFor(side), half = MAP_SIZE / 2;
  const cell = n => THREE.MathUtils.clamp(Math.round(n + half), 1, CELLS - 2);
  const queue = [cell(anchor.y) * CELLS + cell(anchor.x)], seen = new Set(queue);
  for (let i = 0; i < queue.length && crowded.length; i++) {
    const at = queue[i], spot = new THREE.Vector2(at % CELLS - half, Math.floor(at / CELLS) - half);
    if (grid[at] && !taken.some(other => other.distanceTo(spot) < 0.9)) {
      spots.set(crowded.shift(), spot);
      taken.push(spot);
    }
    for (const next of [at - 1, at + 1, at - CELLS, at + CELLS]) {
      if (grid[next] && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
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
  // the same place clicked again, on the way or nearly there: the block keeps facing as it did, so nobody changes places
  const last = selected[0].ordered;
  if (last && Math.hypot(last.x - target.x, last.z - target.z) < 3 && (len <= 12 || selected.some(v => v.path.length))) [dx, dz] = [last.dx, last.dz];
  const ordered = { x: target.x, z: target.z, dx, dz };
  const px = -dz, pz = dx;                                          // across the line
  const side = v => (v.group.position.x - cx) * px + (v.group.position.z - cz) * pz;
  const team = sideOf(selected.find(v => !v.water) ?? selected[0]);
  const fighters = selected.filter(inFormation);
  const { slots, depth } = formationSlots(fighters, side);
  const marching = fighters.length > 1 && len > 12;
  // guns take their horses for a long way, and whenever they march with an army
  const horses = len > GUN_SHORT || (marching && fighters.some(v => !isGun(v)));
  const travel = v => v.speed * (isGun(v) && (horses || v.hitched) ? GUN_HITCHED : 1);
  const pace = fighters.length > 1 ? Math.min(...fighters.map(travel)) : null;
  const place = (x, z, slot) => new THREE.Vector2(x + px * slot.lat + dx * slot.fwd, z + pz * slot.lat + dz * slot.fwd).clampScalar(-limit, limit);
  // where to line up: far enough toward the front that no one has to step back to reach their place
  const ahead = marching ? Math.max(...fighters.map(v =>
    (v.group.position.x - cx) * dx + (v.group.position.z - cz) * dz - slots.get(v).fwd)) : 0;
  const fx = cx + dx * ahead, fz = cz + dz * ahead;
  const near = v => {
    const spot = place(fx, fz, slots.get(v));
    return Math.hypot(spot.x - v.group.position.x, spot.y - v.group.position.z) <= FORM_REACH + depth * 2;     // a bigger block has further to shuffle
  };
  // only an army standing together does: not one already walking, lining up or fighting, or strung out
  const formUp = marching && ahead + depth / 2 < len && fighters.every(v => !v.path.length && !v.formGroup && !v.target && near(v))
    && !isBlocked(new THREE.Vector2(cx, cz), new THREE.Vector2(fx, fz), team);
  const group = formUp ? { units: [], finals: new Map(), age: 0, pace, dx, dz } : null;
  // where everyone will stand: fighters in the block, the rest in a bunch behind it
  let follower = 0;
  const finals = new Map();
  for (const v of selected) {
    let slot = slots.get(v);
    if (!slot) {
      const i = follower++, count = selected.length - fighters.length;
      slot = fighters.length
        ? { lat: ((i % 6) - 2.5) * 1.2, fwd: -(depth / 2 + 2.5 + Math.floor(i / 6) * 1.2) }
        : { lat: (i % 6 - (Math.min(count, 6) - 1) / 2) * 1.2, fwd: -Math.floor(i / 6) * 1.2 };       // on their own: right on the spot clicked
    }
    finals.set(v, place(target.x, target.z, slot));
  }
  fitSpots(finals, new THREE.Vector2(target.x, target.z), team);
  const forming = new Map(formUp ? fighters.map(v => [v, place(fx, fz, slots.get(v))]) : []);
  if (formUp) fitSpots(forming, new THREE.Vector2(fx, fz), team);
  // setting off without lining up: the ones with further to go hurry until they are level with the rest
  const togo = v => Math.hypot(finals.get(v).x - v.group.position.x, finals.get(v).y - v.group.position.z);
  const usual = marching && !formUp ? fighters.map(togo).sort((a, b) => a - b)[Math.floor(fighters.length / 2)] : 0;

  for (const v of selected) {
    v.board = v.unload = v.farm = null;
    v.belled = false;
    v.job = null;
    v.queue = [];
    v.gather = null;
    v.target = null;
    v.groupSpeed = null;
    v.ordered = ordered;
    const final = finals.get(v);
    if (!slots.has(v)) {                                            // followers are not timed with the block
      v.formDest = null;
      walkTo(v, final);
      continue;
    }
    v.formDest = final;
    const want = pace && (usual ? pace * Math.max(1, togo(v) / usual) : pace);
    v.groupSpeed = !formUp && want && travel(v) > want ? want : null;     // getting into place, everyone hurries
    if (isGun(v) && horses) setHitched(v, true, Math.atan2(dx, dz) + Math.PI);
    if (!formUp) {
      walkTo(v, final);
      continue;
    }
    walkTo(v, forming.get(v));                                      // first step into place where it stands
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
  drawAgain(unit);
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
      farm.owner.tally.earned += whole;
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

