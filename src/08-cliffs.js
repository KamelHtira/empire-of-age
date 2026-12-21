'use strict';
// ---------- Cliffs ----------
// Tall grey cliffs in two kinds: pairs that face each other across a ravine (a rope bridge crosses it), and single ones.
// Walls are steep. Some cliffs have one side that leans down to the ground in natural terraces, so people can walk up.
// Heights are kept as columns of half-unit cubes: the walls, the walking and the picture all come from them.
const CLIFF_CUBE = 0.5, ROPE_WIDTH = 3, ROPE_ANCHOR = 2, ROPE_SAG = 1.75, WALL_RISE = 1.6;
let cliffs = [], ravines = [], cliffCols = null, wallCells = null, CLIFF_SIDE = 0, WALL_SIDE = 0, ropes = 0, scenic = false;
const colAt = (cx, cz) => cliffCols && cx >= -HEART && cz >= -HEART && cx <= HEART && cz <= HEART ? cliffCols[(cz + HEART) * CLIFF_SIDE + cx + HEART] : 0;
function cliffTop(x, z) {
  if (!cliffCols) return 0;
  const gx = x * 2, gz = z * 2, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  return ((colAt(i, j) * (1 - fx) + colAt(i + 1, j) * fx) * (1 - fz) + (colAt(i, j + 1) * (1 - fx) + colAt(i + 1, j + 1) * fx) * fz) * CLIFF_CUBE;
}
// A finished rope bridge is a floor over the ravine, sagging in the middle
function deckHeight(x, z, base) {
  for (const b of buildings) {
    if (!b.rope || b.progress < 1) continue;
    const r = b.rope, h = r.axis === 'h', along = (h ? x : z) - r.from, across = h ? z - b.z : x - b.x;
    if (Math.abs(across) > ROPE_WIDTH / 2 + 1 || along < -ROPE_ANCHOR || along > r.span + ROPE_ANCHOR) continue;
    const t = Math.min(1, Math.max(0, along / r.span));
    return Math.max(base, r.top + 0.25 - ROPE_SAG * 4 * t * (1 - t));
  }
  return base;
}
// Is this spot (a whole-unit square) on a finished rope bridge, so its steep edge is not in the way?
function onDeck(x, z) {
  for (const b of buildings) {
    if (!b.rope || b.progress < 1) continue;
    const r = b.rope, h = r.axis === 'h', along = (h ? x : z) - r.from, across = h ? z - b.z : x - b.x;
    if (Math.abs(across) <= ROPE_WIDTH / 2 + 1.1 && along >= -ROPE_ANCHOR - 0.6 && along <= r.span + ROPE_ANCHOR + 0.6) return true;
  }
  return false;
}
function wallNear(x, z, reach) {
  const half = HEART / 2, i0 = Math.round(x - reach + half), i1 = Math.round(x + reach + half), j0 = Math.round(z - reach + half), j1 = Math.round(z + reach + half);
  for (let j = Math.max(0, j0); j <= Math.min(HEART, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(HEART, i1); i++) {
      if (wallCells[j * WALL_SIDE + i] && !(ropes && onDeck(i - half, j - half))) return true;
    }
  }
  return false;
}
// Scenery stays off the cliffs themselves
function cliffBody(x, z, reach) {
  return cliffTop(x, z) > 0.2 || (reach > 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => cliffTop(x + dx * reach, z + dz * reach) > 0.2));
}
const pitAt = (x, z) => ravines.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

// Where cliffs go: `free` says whether a spot is open land. Pairs share a ravine; every cliff may have a terraced side.
function planCliffs(rand, free) {
  const list = [], ravines = [], half = HEART / 2;
  const clash = (x0, x1, z0, z1) => list.some(c => x0 < c.x1 + 10 && x1 > c.x0 - 10 && z0 < c.z1 + 10 && z1 > c.z0 - 10);
  const fits = (x0, x1, z0, z1) => {
    if (Math.abs(x0) > half - 8 || Math.abs(x1) > half - 8 || Math.abs(z0) > half - 8 || Math.abs(z1) > half - 8 || clash(x0, x1, z0, z1)) return false;
    for (let x = x0; x <= x1 + 3; x += 6) for (let z = z0; z <= z1 + 3; z += 6) if (!free(Math.min(x, x1), Math.min(z, z1))) return false;
    return true;
  };
  const stepLen = h => Math.round(h * 1.45);                         // in cubes, how far the terraces run
  const pickOne = options => options[Math.floor(rand() * options.length)];
  let group = 0;
  const pairs = Math.max(1, Math.round(HEART / 80));
  for (let made = 0, tries = 0; made < pairs && tries < 3000; tries++) {
    const h = 12 + Math.floor(rand() * 7), mirror = rand() < 0.5, axis = rand() < 0.5 ? 'h' : 'v';
    const gap = 8 + 2 * Math.floor(rand() * 3), reachA = 14 + Math.floor(rand() * 6), reachB = 9 + Math.floor(rand() * 6);
    const lenA = 26 + Math.floor(rand() * 7), lenB = 22 + Math.floor(rand() * 11), shift = Math.floor((rand() * 2 - 1) * 4);
    const cu = Math.round((rand() * 2 - 1) * Math.max(10, half - 40)), cv = Math.round((rand() * 2 - 1) * Math.max(10, half - 40));
    // in the frame of the ravine: u across it, v along it. A is below it, B above (or the other way round).
    let A = [cu - gap / 2 - reachA, cu - gap / 2, cv - Math.round(lenA / 2), cv + Math.round(lenA / 2)];
    let B = [cu + gap / 2, cu + gap / 2 + reachB, cv + shift - Math.round(lenB / 2), cv + shift + Math.round(lenB / 2)];
    const o0 = Math.max(A[2], B[2]), o1 = Math.min(A[3], B[3]);
    if (o1 - o0 < 16) continue;
    let ravine = [A[1], B[0], o0, o1];
    if (mirror) { const flip = ([a, b, c, d]) => [-b, -a, c, d]; A = flip(A); B = flip(B); ravine = flip(ravine); }
    const world = ([u0, u1, v0, v1]) => axis === 'h' ? { x0: u0, x1: u1, z0: v0, z1: v1 } : { x0: v0, x1: v1, z0: u0, z1: u1 };
    const wa = world(A), wb = world(B);
    if (!fits(wa.x0, wa.x1, wa.z0, wa.z1) || !fits(wb.x0, wb.x1, wb.z0, wb.z1)) continue;
    const lowU = axis === 'h' ? 'w' : 'n', highU = axis === 'h' ? 'e' : 's', lowV = axis === 'h' ? 'n' : 'w', highV = axis === 'h' ? 's' : 'e';
    const len = stepLen(h), outerA = mirror ? highU : lowU, outerB = mirror ? lowU : highU;
    const sidesA = [lowV, highV, ...(reachA >= len / 4 + 8 ? [outerA] : [])], sidesB = [lowV, highV, ...(reachB >= len / 4 + 8 ? [outerB] : [])];
    list.push({ ...wa, h, steps: pickOne(sidesA), len, group }, { ...wb, h, steps: rand() < 0.5 ? null : pickOne(sidesB), len, group });
    const r = world(ravine);
    ravines.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, h, axis, group });
    group++;
    made++;
  }
  const singles = Math.max(2, Math.round(HEART / 50));
  for (let made = 0, tries = 0; made < singles && tries < 1500; tries++) {
    const h = 5 + Math.floor(rand() * 10), w = 10 + Math.round(rand() * 12), d = 10 + Math.round(rand() * 12);
    const x = Math.round((rand() * 2 - 1) * (half - 30)), z = Math.round((rand() * 2 - 1) * (half - 30));
    const box = { x0: x - Math.round(w / 2), x1: x + Math.round(w / 2), z0: z - Math.round(d / 2), z1: z + Math.round(d / 2) };
    if (!fits(box.x0, box.x1, box.z0, box.z1)) continue;
    const len = stepLen(h), room = { n: d, s: d, w: w, e: w };
    const sides = ['n', 's', 'w', 'e'].filter(s => room[s] >= len / 2 + 6);
    list.push({ ...box, h, steps: sides.length && rand() < 0.85 ? pickOne(sides) : null, len, group: group++ });
    made++;
  }
  return { list, ravines };
}
// Cliffs in the sea, or on water or rock that came later, are dropped together with their partner
function pruneCliffs(plan) {
  if (!plan) return plan;
  const bad = new Set();
  for (const c of plan.list) {
    for (let x = c.x0 - 2; x <= c.x1 + 2 && !bad.has(c.group); x += 3) {
      for (let z = c.z0 - 2; z <= c.z1 + 2; z += 3) if (landAt(x, z)) { bad.add(c.group); break; }
    }
  }
  return { list: plan.list.filter(c => !bad.has(c.group)), ravines: plan.ravines.filter(r => !bad.has(r.group)) };
}

// One column: the outline wanders, the rim breaks into shelves, and a terraced side leans down in warped contour lines
function columnHeight(c, [X0, X1, Z0, Z1, len], cx, cz) {
  const wob = (noise(cx, cz, 7, 3) - 0.5) * 3.2 + (noise(cx, cz, 2.5, 4) - 0.5) * 1.2;
  const d = Math.min(cx - X0, X1 - cx, cz - Z0, Z1 - cz) + 0.5 + wob;
  if (d < 0.5) return 0;
  let h = c.h;
  if (c.steps) {
    const along = { s: cz - (Z1 - len), n: (Z0 + len) - cz, e: cx - (X1 - len), w: (X0 + len) - cx }[c.steps];
    const run = Math.min(1, Math.max(0, along / len));
    const warp = (noise(cx, cz, 3.2, 5) - 0.5) * 2.6 + (noise(cx, cz, 9, 6) - 0.5) * 3;
    h = Math.round(c.h * (1 - Math.pow(run, 0.92)) + warp * run * (1 - run) * 2.2 + (hash(cx, cz, 7) - 0.5) * 0.5);
    h = Math.max(h, run > 0.97 ? 1 : 2);
  } else if (d < 3.2) {
    const shelf = noise(cx, cz, 5, 8);
    if (shelf > 0.64) h = Math.max(2, Math.round(c.h * (0.45 + 0.3 * hash(cx >> 2, cz >> 2, 9))));
    else if (shelf > 0.5 && d < 1.8) h = c.h - 1 - Math.floor(hash(cx, cz, 10) * 2);
  }
  return h;
}
function buildCliffs(plan) {
  cliffs = plan?.list ?? [];
  ravines = plan?.ravines ?? [];
  cliffCols = wallCells = null;
  if (!cliffs.length) return;
  CLIFF_SIDE = HEART * 2 + 1;
  cliffCols = new Uint8Array(CLIFF_SIDE * CLIFF_SIDE);
  for (const c of cliffs) {
    c.cells = [Math.round(c.x0 * 2), Math.round(c.x1 * 2), Math.round(c.z0 * 2), Math.round(c.z1 * 2), c.len];
    const [X0, X1, Z0, Z1] = c.cells;
    for (let cz = Z0 - 8; cz <= Z1 + 8; cz++) {
      for (let cx = X0 - 8; cx <= X1 + 8; cx++) {
        if (cx < -HEART || cz < -HEART || cx > HEART || cz > HEART) continue;
        let h = columnHeight(c, c.cells, cx, cz);
        if (!h) {                                              // loose stones at the foot
          const near = Math.max(X0 - cx, cx - X1, Z0 - cz, cz - Z1);
          if (near < 4 && hash(cx, cz, 11) < 0.1 * (1 - near / 4)) h = 1 + (hash(cx, cz, 12) < 0.3 ? 1 : 0);
        }
        const at = (cz + HEART) * CLIFF_SIDE + cx + HEART;
        if (h > cliffCols[at]) cliffCols[at] = h;
      }
    }
  }
  // steep ground nobody can walk, and the floor of every ravine
  WALL_SIDE = HEART + 1;
  wallCells = new Uint8Array(WALL_SIDE * WALL_SIDE);
  const half = HEART / 2, around = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]];
  const cover = (x0, x1, z0, z1, work) => {
    for (let j = Math.max(0, Math.floor(z0 + half)); j <= Math.min(HEART, Math.ceil(z1 + half)); j++) {
      for (let i = Math.max(0, Math.floor(x0 + half)); i <= Math.min(HEART, Math.ceil(x1 + half)); i++) work(i, j, i - half, j - half);
    }
  };
  for (const c of cliffs) {
    cover(c.x0 - 4, c.x1 + 4, c.z0 - 4, c.z1 + 4, (i, j, x, z) => {
      const here = cliffTop(x, z);
      if (around.some(([dx, dz]) => Math.abs(cliffTop(x + dx, z + dz) - here) > WALL_RISE)) wallCells[j * WALL_SIDE + i] = 1;
    });
  }
  for (const r of ravines) cover(r.x0, r.x1, r.z0, r.z1, (i, j) => { wallCells[j * WALL_SIDE + i] = 2; });
  // the camera and the outlines treat a cliff like a mountain: its lowest column in each square
  for (const c of cliffs) {
    for (let z = Math.floor(c.z0 / BLOCK) * BLOCK - 2; z <= c.z1 + 2; z += BLOCK) {
      for (let x = Math.floor(c.x0 / BLOCK) * BLOCK - 2; x <= c.x1 + 2; x += BLOCK) {
        let low = Infinity;
        for (const [dx, dz] of [[0.25, 0.25], [1.25, 0.25], [0.25, 1.25], [1.25, 1.25]]) low = Math.min(low, cliffTop(x + dx, z + dz));
        if (low > 0.6) rockTops.set(`${Math.floor((x + MAP_SIZE / 2) / BLOCK) * BLOCK - MAP_SIZE / 2},${Math.floor((z + MAP_SIZE / 2) / BLOCK) * BLOCK - MAP_SIZE / 2}`, low);
      }
    }
  }
}

// The picture: a cube for every exposed column, in grey stone bands with moss, grass on top and loose stones at the foot
const CLIFF_STONE = [[0x8c897f, 0x97948a, 0x827f75], [0x777468, 0x6f6c63, 0x807d72], [0xa09c90, 0x9a968a, 0xaba79b], [0x706d63, 0x68655c, 0x7a766b]];
const CLIFF_GRASS = [0x5f9e3f, 0x68a845, 0x579238], CLIFF_DIRT = [0x8a6a42, 0x7a5f3c, 0x967650], CLIFF_MOSS = 0x5e7d3a;
const cliffMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
function cliffShape(c) {
  const [X0, X1, Z0, Z1] = c.cells;
  const pick = (list, cx, cz, y, salt) => list[Math.floor(hash(cx + y * 3, cz - y * 5, salt) * list.length)];
  return voxelShape(set => {
    for (let cz = Z0 - 8; cz <= Z1 + 8; cz++) {
      for (let cx = X0 - 8; cx <= X1 + 8; cx++) {
        const h = colAt(cx, cz);
        if (!h) continue;
        const lowest = Math.min(colAt(cx + 1, cz), colAt(cx - 1, cz), colAt(cx, cz + 1), colAt(cx, cz - 1));
        const foot = h <= 2 && lowest === 0 && hash(cx, cz, 13) < 0.5;                  // a stone on the ground, not part of the cliff
        for (let y = 0; y < h; y++) {
          const open = colAt(cx + 1, cz) <= y || colAt(cx - 1, cz) <= y || colAt(cx, cz + 1) <= y || colAt(cx, cz - 1) <= y;
          let colour;
          if (foot) colour = pick(CLIFF_STONE[0], cx, cz, y, 20);
          else if (y === h - 1) {
            const stairs = lowest < h - 1 || (lowest < h && h > 3);
            colour = stairs && noise(cx, cz, 5, 30) > 0.62 && hash(cx, cz, 31) < 0.8 ? pick(CLIFF_STONE[Math.floor(y / 2) % 4], cx, cz, y, 32)   // rock showing through the terraces
              : noise(cx, cz, 3, 14) > 0.78 && h < 16 ? pick(CLIFF_DIRT, cx, cz, y, 21) : hash(cx, cz, 15) < 0.04 ? 0x97948a : pick(CLIFF_GRASS, cx, cz, y, 22);
          } else if (open) {
            colour = y >= h - 3 && noise(cx, cz, 4, 16) > 0.58 && hash(cx, cz, y + 17) < 0.5 ? CLIFF_MOSS
              : y >= h - 2 && hash(cx, cz, y + 18) < 0.28 ? pick(CLIFF_DIRT, cx, cz, y, 23) : pick(CLIFF_STONE[Math.floor(y / 2) % 4], cx, cz, y, 24);
          } else colour = pick(CLIFF_STONE[1], cx, cz, y, 25);
          set(cx, y, cz, colour);
        }
      }
    }
  }, CLIFF_CUBE);
}
// A clicked point on a cliff top has to hit something: a plain sheet laid over each cliff, not drawn
function cliffSheet(c) {
  const x0 = Math.floor(c.x0) - 4, z0 = Math.floor(c.z0) - 4, nx = Math.ceil(c.x1) + 4 - x0 + 1, nz = Math.ceil(c.z1) + 4 - z0 + 1;
  const corners = [], faces = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) corners.push(x0 + i, cliffTop(x0 + i, z0 + j) + 0.01, z0 + j);
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      faces.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  shape.setIndex(faces);
  return new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ visible: false }));
}
function drawCliffs(into) {
  for (const c of cliffs) {
    const mesh = new THREE.Mesh(cliffShape(c), cliffMaterial);
    into.add(mesh);
    const sheet = cliffSheet(c);
    into.add(sheet);
    hillMeshes.push(sheet);
  }
}

// ---------- Rope bridges ----------
// Between two cliffs of a pair a deck of planks hangs on ropes. `row` is where along the ravine it crosses.
function ropeAt(x, z) {
  if (!cliffCols) return null;
  for (const r of ravines) {
    const h = r.axis === 'h', a0 = h ? r.x0 : r.z0, a1 = h ? r.x1 : r.z1, b0 = h ? r.z0 : r.x0, b1 = h ? r.z1 : r.x1;
    const a = h ? x : z, b = h ? z : x;
    if (a < a0 - 5 || a > a1 + 5 || b < b0 - 2 || b > b1 + 2) continue;
    const mid = (a0 + a1) / 2;
    // the nearest row where both cliffs are full height right to their edge (a terraced side is not)
    for (let k = 0; k <= 10; k++) {
      for (const side of k ? [1, -1] : [1]) {
        const row = Math.round(b) + side * k;
        if (row < b0 + 3 || row > b1 - 3) continue;
        const col = u => h ? colAt(Math.round(u * 2), row * 2) : colAt(row * 2, Math.round(u * 2));
        if (col(mid) !== 0) continue;
        let from = null, to = null;
        for (let u = mid; u > a0 - 8 && from === null; u -= 0.5) if (col(u) >= r.h && col(u - 0.5) >= r.h && col(u - 1) >= r.h) from = u + 0.25;
        for (let u = mid; u < a1 + 8 && to === null; u += 0.5) if (col(u) >= r.h && col(u + 0.5) >= r.h && col(u + 1) >= r.h) to = u - 0.25;
        if (from === null || to === null || to - from < 5 || to - from > 22) continue;
        const centre = (from + to) / 2;
        return { axis: r.axis, from, to, span: to - from, top: r.h * CLIFF_CUBE, group: r.group, row, x: h ? centre : row, z: h ? row : centre };
      }
    }
  }
  return null;
}
function canPlaceRope(rope) {
  const h = rope.axis === 'h';
  if (buildings.some(b => b.rope && b.rope.group === rope.group && Math.abs((h ? b.z : b.x) - rope.row) < 6)) return false;
  const near = (px, pz, reach) => h ? Math.abs(pz - rope.row) < reach + ROPE_WIDTH / 2 && px > rope.from - ROPE_ANCHOR - reach && px < rope.to + ROPE_ANCHOR + reach
    : Math.abs(px - rope.row) < reach + ROPE_WIDTH / 2 && pz > rope.from - ROPE_ANCHOR - reach && pz < rope.to + ROPE_ANCHOR + reach;
  return !buildings.some(b => b.type !== 'bridge' && near(b.x, b.z, b.half)) && !nodes.some(n => near(n.x, n.z, n.radius + 0.3));
}
// Units standing on a bridge that goes down fall into the ravine and are hurt
function dropRiders(bridge) {
  const r = bridge.rope, h = r.axis === 'h';
  for (const v of [...units, ...bears]) {
    const p = v.group.position, along = (h ? p.x : p.z) - r.from, across = h ? p.z - bridge.z : p.x - bridge.x;
    if (v.water || Math.abs(across) > ROPE_WIDTH / 2 + 0.3 || along < 0 || along > r.span) continue;
    v.hp -= 60;
    v.path = [];
    const out = pushOut(new THREE.Vector2(p.x, p.z), 0, sideOf(v));
    p.set(out.x, heightAt(out.x, out.y), out.y);
    if (v.hp <= 0) die(v);
  }
}
const onHigh = o => heightAt(o.group.position.x, o.group.position.z) > HILL_HEIGHT * 0.6;
// Archers, guns and the like shoot farther and harder from the top of a hill
const HILL_SHOOTER = 1.1;
const shooterBonus = u => u.range && u.group && !u.half && onHigh(u) ? HILL_SHOOTER : 1;
const rangeOf = u => u.type === 'villager' && u.target?.deer ? HUNT_RANGE : u.range ? Math.round(u.range * shooterBonus(u) * 10) / 10 : undefined;
// Up on a wall, as opposed to merely on a hill

// The road runs east to west, north and south of the middle, winding a little
// The road's distance from the middle at a given x. The engine's roads sit a little nearer or further,
// and bend with their own height, wavelength and phase for each game.
function roadV(x) {
  const r = ENGINE.on ? ENGINE.params.road : null;
  if (r) {
    x = Math.abs(x);
    // a long course that can lean towards the middle and then away again, with a little wobble on top
    const course = r.reach ? r.reach * Math.cos(Math.PI * r.turns * x / (HEART / 2)) : 0;
    return (BIG_LAYOUT ? 52 * SPREAD : 22) + r.shift + course + r.amp * Math.cos(x / r.wave + r.phase);
  }
  return BIG_LAYOUT ? 52 * SPREAD + 6 * Math.cos(x / 17) : 22 + 3 * Math.cos(x / 11);
}
// How far the road's course may lean: toward the middle by a third, away from it only as far as the towns allow
function reachRange(big, S) {
  const base = big ? 52 * S : 22, north = big ? 90 * S : 40, home = big ? 34 : 22;
  const up = Math.max(0, north - home - 8 - base - 6), low = base * 0.3;
  return -low + Math.random() * (up + low);
}
function layRoads() {
  if (!ENGINE.on) return;
  if (ENGINE.given?.road) { ENGINE.params.road = ENGINE.given.road; return; }
  const big = BIG_LAYOUT, S = big ? SPREAD : 1;
  ENGINE.params.road = { shift: (Math.random() - 0.5) * (big ? 8 : 4) * S, amp: 1.2 + Math.random() * (big ? 2.5 : 1.5),
    wave: 11 + Math.random() * 13, phase: Math.random() * Math.PI * 2,
    reach: reachRange(big, S),
    turns: [1, 1.5, 2, 2.5][Math.floor(Math.random() * 4)] };
}
const roadGap = (x, z) => Math.abs(Math.abs(z) - roadV(Math.abs(x)));
const postSlots = () => BIG_LAYOUT ? [45, 105, 170].map(d => d * SPREAD / 1.5) : [24];     // distance from the middle

// A building needs every square under it open and on the same level
function level(x, z, half) {
  if (rough(x, z, half)) return false;
  const first = heightAt(x, z), steps = Math.max(1, Math.ceil(half * 2));
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      if (Math.abs(heightAt(x - half + 2 * half * i / steps, z - half + 2 * half * j / steps) - first) > 0.05) return false;
    }
  }
  return true;
}
let LAND_CELLS = MAP_SIZE / BLOCK;
let landGrid = new Uint8Array(LAND_CELLS * LAND_CELLS);

// Does a square of this reach touch a mountain or a lake?
function rough(x, z, reach = 0) {
  if (wallCells && wallNear(x, z, reach)) return true;
  if (scenic && cliffCols && cliffBody(x, z, reach + 1.5)) return true;
  const cell = v => THREE.MathUtils.clamp(Math.floor((v + MAP_SIZE / 2) / BLOCK), 0, LAND_CELLS - 1);
  for (let cz = cell(z - reach); cz <= cell(z + reach); cz++) {
    for (let cx = cell(x - reach); cx <= cell(x + reach); cx++) {
      if (solid(landGrid[cz * LAND_CELLS + cx])) return true;
    }
  }
  return false;
}
// Lakes are laid out in big squares but their shores follow small pixel steps, rounded the way the river's are:
// between the centres of the squares the wetness is blended, and where it passes one half the bank is.
// Branches of the river: narrow, always the same width, curving like the river does. They are kept as a mask of
// little pixels rather than in the lake squares, so their width never changes along the way.
const STREAM_HALF = 3.25;
let streamMask = null, streamSide = 0;
function streamSamples(control) {
  const out = [];
  for (let k = 0; k + 1 < control.length; k++) {
    const [x1, z1] = control[k], [x2, z2] = control[k + 1], n = Math.max(1, Math.ceil(Math.abs(x2 - x1) / 0.5));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t * t * (3 - 2 * t)]);
    }
  }
  return out;
}
function buildStreams(list) {
  streamMask = null;
  if (!list?.length) return;
  streamSide = Math.round(HEART * 2);
  streamMask = new Uint8Array(streamSide * streamSide);
  const reach = Math.ceil(STREAM_HALF * 2);
  for (const control of list) {
    for (const [x, z] of streamSamples(control)) {
      const ci = Math.floor((x + HEART / 2) * 2), cj = Math.floor((z + HEART / 2) * 2);
      for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
        if (i < 0 || j < 0 || i >= streamSide || j >= streamSide) continue;
        if (Math.hypot((i + 0.5) / 2 - (x + HEART / 2), (j + 0.5) / 2 - (z + HEART / 2)) <= STREAM_HALF) streamMask[j * streamSide + i] = 1;
      }
    }
  }
}
function streamWater(x, z) {
  if (!streamMask) return false;
  const i = Math.floor((x + HEART / 2) * 2), j = Math.floor((z + HEART / 2) * 2);
  return i >= 0 && j >= 0 && i < streamSide && j < streamSide && streamMask[j * streamSide + i] === 1;
}
// water within `reach` of the spot
const streamWet = (x, z, reach = 0) => streamMask !== null && (streamWater(x, z) || (reach > 0 &&
  [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].some(([dx, dz]) => streamWater(x + dx * reach, z + dz * reach))));
function streamNear(x, z, radius) {
  if (!streamMask) return false;
  for (let dz = -radius; dz <= radius; dz += 1) for (let dx = -radius; dx <= radius; dx += 1) {
    if (dx * dx + dz * dz <= radius * radius && streamWater(x + dx, z + dz)) return true;
  }
  return false;
}
function clearStream(x, z, radius = 1.8) {
  if (!streamMask) return;
  for (let dz = -radius; dz <= radius; dz += 0.5) for (let dx = -radius; dx <= radius; dx += 0.5) {
    const i = Math.floor((x + dx + HEART / 2) * 2), j = Math.floor((z + dz + HEART / 2) * 2);
    if (dx * dx + dz * dz <= radius * radius && i >= 0 && j >= 0 && i < streamSide && j < streamSide) streamMask[j * streamSide + i] = 0;
  }
}
// A bridge over a branch runs north to south ("vertical"); over the river it runs east to west
function bridgeAxis(x, z) {
  return streamNear(x, z, 5) && Math.abs(x - riverX(z)) > RIVER_HALF + 2 ? 'v' : 'h';
}
function streamSpanAt(x, z) {
  let min = Infinity, max = -Infinity;
  for (let zz = z - 10; zz <= z + 10; zz += 0.5) for (const dx of [-1.5, 0, 1.5]) {
    if (streamWater(x + dx, zz)) { min = Math.min(min, zz); max = Math.max(max, zz); }
  }
  return min === Infinity ? null : { z: Math.round((min + max)) / 2, length: max - min + 2.5 };
}
const LAKE_PIXEL = 0.5;
function lakeWet(x, z) {
  const gx = (x + MAP_SIZE / 2) / BLOCK - 0.5, gz = (z + MAP_SIZE / 2) / BLOCK - 0.5;
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, n = LAND_CELLS;
  const wet = (a, b) => landGrid[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))] === LAKE ? 1 : 0;
  const field = (wet(i, j) * (1 - fx) + wet(i + 1, j) * fx) * (1 - fz) + (wet(i, j + 1) * (1 - fx) + wet(i + 1, j + 1) * fx) * fz;
  return field + (noise(x, z, 3, 21) - 0.5) * 0.34 >= 0.5;
}
function landAt(x, z) {
  if (!(Math.abs(x) < MAP_SIZE / 2 && Math.abs(z) < MAP_SIZE / 2)) return 0;
  const kind = landGrid[Math.floor((z + MAP_SIZE / 2) / BLOCK) * LAND_CELLS + Math.floor((x + MAP_SIZE / 2) / BLOCK)];
  if (kind === ROCK) return ROCK;
  if (streamMask && streamWater(x, z)) return LAKE;
  const qx = Math.floor(x / LAKE_PIXEL) * LAKE_PIXEL + LAKE_PIXEL / 2, qz = Math.floor(z / LAKE_PIXEL) * LAKE_PIXEL + LAKE_PIXEL / 2;
  return lakeWet(qx, qz) ? LAKE : 0;
}

// One quarter: u is the distance from the river line, v from the middle of the map
let hillTops = [];             // [u, v] of each hill in the quarter
let quarterHills = [];
function makeQuarter() {
  const big = BIG_LAYOUT, n = HEART / BLOCK / 2;
  const quarter = new Uint8Array(n * n);
  const [startU, startV, home] = big ? [84 * SPREAD, 90 * SPREAD, 34] : [38, 40, 22];
  const offsets = [[9, -7], [-22, 26], [27, -30], [-6, -26], [14, 26], [-30, 8],          // gold and bears
    ...(big ? [...WILD_GOLD, ...WILD_BERRIES, ...WILD_BEARS] : [])];
  const spots = offsets.map(([dx, dz]) => [startU - dx, startV + dz]);
  // the river bank, the towns and what people start with stay open
  const keep = (u, v) => u < 14 || Math.hypot(u - startU, v - startV) < home || Math.abs(v - roadV(u)) < 6 || postSlots().some(p => Math.abs(u - p) < 8 && Math.abs(v - roadV(p)) < 9) ||
    spots.some(([su, sv]) => Math.hypot(u - su, v - sv) < 9);
  const salt = Math.floor(Math.random() * 500);
  let hillNear = null;
  const fill = (kind, test) => {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = i * BLOCK + 1, v = j * BLOCK + 1;
        if (!quarter[j * n + i] && !hillNear?.[j * n + i] && !keep(u, v) && test(u, v)) quarter[j * n + i] = kind;
      }
    }
  };

  // a ridge between the north and south towns, with passes through it
  const passes = (big ? [[50, 85], [150, 200]] : [[32, 52]]).map(([a, b]) => a + Math.random() * (b - a));
  fill(ROCK, (u, v) => passes.every(p => Math.abs(u - p) > (big ? 6 : 5)) && v < 3 + noise(u, v, 13, salt) * (big ? 9 : 6));

  // one big mountain for every town, near enough to mine: the best open place for it
  {
    const R = big ? 10 : 9, top = n * BLOCK;
    const woods = (u, v) => (u > startU + 16 && u < startU + 27 && v > startV - 16 && v < startV + 18) ||
      (u > startU - 14 && u < startU + 10 && v > startV + 26 && v < startV + 34);      // the start forests
    let best = null, most = -Infinity;
    for (let u = 14 + R; u <= top - R; u += 3) {
      for (let v = R; v <= top - R; v += 3) {
        let score = -0.8 * Math.abs(Math.hypot(u - startU, v - startV) - home - R);
        for (let du = 1 - R; du < R; du += 2) {
          for (let dv = 1 - R; dv < R; dv += 2) {
            if (du * du + dv * dv < R * R && !keep(u + du, v + dv) && !woods(u + du, v + dv)) score++;
          }
        }
        if (score > most) [best, most] = [[u, v], score];
      }
    }
    if (best) fill(ROCK, (u, v) => Math.hypot(u - best[0], v - best[1]) < R * (0.95 + noise(u, v, 7, salt + 2) * 0.25));
  }

  // hills go in before the blobs, so nothing crowds their slopes
  hillTops = [];
  quarterHills = [];
  const near = new Uint8Array(n * n);               // squares a mountain or lake must leave alone
  // the normal map is crowded, so its hills are smaller and may sit closer to things
  const tooClose = big ? keep : (u, v) => u < 14 || Math.hypot(u - startU, v - startV) < 14 || Math.abs(v - roadV(u)) < 2.5 ||
    spots.some(([su, sv]) => Math.hypot(u - su, v - sv) < 4);
  for (let made = 0, tries = 0; HILLS_ON && made < (big ? 8 : 1) && tries < 2000; tries++) {
    const flat = big ? 5 + Math.random() * 1.5 : 3.5, slope = big ? 7 : 5;
    const radius = flat + slope;
    const u = 14 + radius + Math.random() * (n * BLOCK - 18 - radius * 2);
    const v = radius + 3 + Math.random() * (n * BLOCK - 6 - radius * 2);
    if (Math.hypot(u - startU, v - startV) < (big ? home : 14) + radius * 0.5) continue;
    let free = true;
    for (let j = 0; j < n && free; j++) {
      for (let i = 0; i < n; i++) {
        const su = i * BLOCK + 1, sv = j * BLOCK + 1;
        if (Math.hypot(su - u, sv - v) > radius) continue;
        if (quarter[j * n + i] || near[j * n + i] || tooClose(su, sv)) { free = false; break; }
      }
    }
    if (!free) continue;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) if (Math.hypot(i * BLOCK + 1 - u, j * BLOCK + 1 - v) < radius + 3) near[j * n + i] = 1;
    }
    hillTops.push([u, v]);
    quarterHills.push({ u, v, flat, slope, p: Math.random() * 6, q: Math.random() * 6 });
    made++;
  }

  hillNear = near;
  const blobs = big ? [[ROCK, 13, 7, 14], [LAKE, 7, 7, 12]] : [[ROCK, 2, 5, 8], [LAKE, 1, 5, 8]];
  for (const [kind, count, small, large] of blobs) {
    for (let made = 0, tries = 0; made < count && tries < 300; tries++) {
      const r = small + Math.random() * (large - small);
      const cu = 16 + Math.random() * (n * BLOCK - 22), cv = 8 + Math.random() * (n * BLOCK - 14);
      if (Math.hypot(cu - startU, cv - startV) < home + r * 0.6) continue;
      fill(kind, (u, v) => Math.hypot(u - cu, v - cv) < r * (0.6 + noise(u, v, 7, salt + 1) * 0.8));
      made++;
    }
  }

  // Both ways out of home must be open: to the river, and past the middle to the other town
  const reached = new Uint8Array(n * n), first = Math.floor(startV / BLOCK) * n + Math.floor(startU / BLOCK);
  const todo = [first];
  reached[first] = 1;
  while (todo.length) {
    const at = todo.pop(), i = at % n;
    for (const next of [i > 0 ? at - 1 : -1, i < n - 1 ? at + 1 : -1, at - n, at + n]) {
      if (next < 0 || next >= n * n || reached[next] || solid(quarter[next])) continue;
      reached[next] = 1;
      todo.push(next);
    }
  }
  const through = Array.from({ length: n }, (_, i) => i).some(i => reached[i]);
  const river = Array.from({ length: n }, (_, j) => j).some(j => reached[j * n + Math.ceil(14 / BLOCK) - 1]);
  if (!through || !river) return null;
  // no sealed pockets where something could be lost for good
  for (let i = 0; i < n * n; i++) if (!solid(quarter[i]) && !reached[i]) quarter[i] = ROCK;
  return quarter;
}

// wanted: true for new mountains, false for open land, or the host's { squares, hills }
function shapeLand(wanted) {
  footing = null;
  streamMask = null;
  LAND_CELLS = MAP_SIZE / BLOCK;
  hillTops = [];
  hills = [];
  buildCliffs(null);
  landGrid = new Uint8Array(LAND_CELLS * LAND_CELLS);
  if (wanted?.squares) {
    for (let i = 0; i < wanted.squares.length; i += 2) landGrid[wanted.squares[i]] = wanted.squares[i + 1];
    hills = HILLS_ON ? wanted.hills : [];
  } else if (wanted && ENGINE.on) {
    generateLand();
  } else if (wanted) {
    let quarter = null;
    for (let tries = 0; !quarter && tries < 40; tries++) quarter = makeQuarter();
    const n = HEART / BLOCK / 2, mid = LAND_CELLS / 2;
    for (let j = 0; quarter && j < n; j++) {
      for (let i = 0; i < n; i++) {
        for (const cz of [mid + j, mid - 1 - j]) {
          for (const cx of [mid + i, mid - 1 - i]) landGrid[cz * LAND_CELLS + cx] = quarter[j * n + i];
        }
      }
    }
    for (const { u, v, ...shape } of quarter ? quarterHills : []) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) hills.push({ x: sx * u, z: sz * v, sx, sz, ...shape });
    }
  }
  if (ENGINE.on && !wanted?.squares) carveCoast();
  streamMask = null;
  if (ENGINE.on) {                                  // the host's branches, or ones made now
    const list = ENGINE.given?.streams ?? ENGINE.params.streams;
    ENGINE.params.streams = list;
    buildStreams(list);
    for (const [x, z] of ENGINE.given?.gaps ?? []) clearStream(x, z, 2.2);
    ENGINE.params.cliffs = ENGINE.given ? ENGINE.given.cliffs : pruneCliffs(ENGINE.params.cliffs);       // the host's cliffs, or ours
    buildCliffs(ENGINE.params.cliffs);
  }
  discard(heartLand);
  hillMeshes.length = 0;
  drawLand(heartBox(), heartLand);
  drawCliffs(heartLand);
}

// Round every town the ground is open, and farther on the camera's side (below the town on screen)
const townYard = (x, z) => STARTS.some(s => Math.hypot(x - s.x, z - s.z) < 16 || (z > s.z && z - s.z < 22 && Math.abs(x - s.x) < 14));
// Nothing tall close by, nor anywhere in front of a town, where it would hide it from the camera
const noRock = (x, z) => STARTS.some(s => Math.hypot(x - s.x, z - s.z) < 16 || (z > s.z && z - s.z < 32 && Math.abs(x - s.x) < 18));
// A winding way, 8 wide, from every town to the middle of the map stays free of forest, so armies are not stuck
function townLane(x, z) {
  const mx = STARTS.reduce((sum, s) => sum + s.x, 0) / STARTS.length, mz = STARTS.reduce((sum, s) => sum + s.z, 0) / STARTS.length;
  return STARTS.some(s => {
    const ax = mx - s.x, az = mz - s.z, t = THREE.MathUtils.clamp(((x - s.x) * ax + (z - s.z) * az) / (ax * ax + az * az || 1), 0, 1);
    return Math.hypot(x - s.x - ax * t + Math.sin(t * 9) * 3, z - s.z - az * t) < 4;
  });
}

// What each town starts with, as places in the world: mountains and forests keep off them
function engineSpots() {
  const offsets = [[9, -7], [-22, 26], [27, -30], [-6, -26], [14, 26], [-30, 8],
    ...(BIG_LAYOUT ? [...WILD_GOLD, ...WILD_BERRIES, ...WILD_BEARS] : [])];
  return STARTS.flatMap(s => offsets.map(([dx, dz]) => nearStart(s, dx, dz)));
}

// Land the engine's way: not mirrored. Hills first, then ridges of mountain from noise, one big mountain
// near every town to mine, loose boulders and lakes. Rivers, roads, towns and what they start with stay open.
function generateLand() {
  const rand = Math.random, scale = Math.max(0.5, HEART / 320), cells = HEART / BLOCK, lo = (LAND_CELLS - cells) / 2;
  const salt = Math.floor(rand() * 900), half = HEART / 2, home = BIG_LAYOUT ? 34 : 22;
  const spots = engineSpots();
  const posts = postSlots().flatMap(d => [-1, 1].flatMap(sx => [-1, 1].map(sz => [sx * d, sz * roadV(d)])));
  const centre = (i, j) => [(i - lo) * BLOCK + 1 - half, (j - lo) * BLOCK + 1 - half];
  const index = (i, j) => j * LAND_CELLS + i;
  const wild = (x, z) => Math.abs(x - riverX(z)) < RIVER_HALF + 7 || roadGap(x, z) < 6 ||
    posts.some(([px, pz]) => Math.hypot(x - px, z - pz) < 9) || spots.some(([px, pz]) => Math.hypot(x - px, z - pz) < 9);
  const keep = (x, z) => wild(x, z) || noRock(x, z) || STARTS.some(s => Math.hypot(x - s.x, z - s.z) < home);
  const near = new Uint8Array(LAND_CELLS * LAND_CELLS);            // squares a mountain or lake leaves alone, round a hill
  const inHeart = (x, z) => Math.abs(x) < half - 3 && Math.abs(z) < half - 3;

  // hills: rounded, a flat top and gentle slopes, each a different size
  const wanted = 0;                      // switched off for now: engine maps have cliffs instead (set to Math.max(4, Math.round(HEART / 40)) to bring hills back)
  for (let made = 0, tries = 0; made < wanted && tries < 600; tries++) {
    const little = HEART <= 160, flat = little ? 3 + rand() : 4.5 + rand() * 2, slope = little ? 5 : 7, radius = flat + slope;
    const x = (rand() * 2 - 1) * (half - radius - 8), z = (rand() * 2 - 1) * (half - radius - 8);
    let free = !hills.some(h => Math.hypot(h.x - x, h.z - z) < radius + h.flat + h.slope + 4);
    for (let a = 0; a < 16 && free; a++) {
      for (const r of little ? [0, radius * 0.5] : [0, radius * 0.5, radius * 0.9]) if (keep(x + Math.cos(a * 0.39) * r, z + Math.sin(a * 0.39) * r)) free = false;
    }
    if (!free) continue;
    hills.push({ x, z, sx: 1, sz: 1, flat, slope, p: rand() * 6, q: rand() * 6 });
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const [cx, cz] = centre(i + lo, j + lo);
      if (Math.hypot(cx - x, cz - z) < radius + 3) near[index(i + lo, j + lo)] = 1;
    }
    made++;
  }

  // cliffs: pairs across a ravine and single ones, on open land away from towns, hills, the river and the roads
  const cliffNear = new Uint8Array(LAND_CELLS * LAND_CELLS);
  ENGINE.params.cliffs = planCliffs(rand, (x, z) => !keep(x, z) && hills.every(h => Math.hypot(h.x - x, h.z - z) > h.flat + h.slope + 2));
  for (const c of ENGINE.params.cliffs.list) {
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const [x, z] = centre(i + lo, j + lo);
      if (x > c.x0 - 5 && x < c.x1 + 5 && z > c.z0 - 5 && z < c.z1 + 5) near[index(i + lo, j + lo)] = cliffNear[index(i + lo, j + lo)] = 1;
    }
  }

  const free = (i, j) => !landGrid[index(i, j)] && !near[index(i, j)];
  // ridges: the highest part of a ridged noise field, as much as the share asked for
  const share = 0.10 + rand() * 0.06, candidates = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const [x, z] = centre(i + lo, j + lo);
    if (!inHeart(x, z) || keep(x, z) || near[index(i + lo, j + lo)]) continue;
    const ridge = 1 - Math.abs(noise(x, z, 64 * scale, salt) * 2 - 1);
    candidates.push([ridge * 0.6 + noise(x, z, 24 * scale, salt + 1) * 0.4, i + lo, j + lo]);
  }
  candidates.sort((a, b) => b[0] - a[0]);
  for (const [, i, j] of candidates.slice(0, Math.floor(candidates.length * share))) landGrid[index(i, j)] = ROCK;

  // the blobs: a round-ish patch of squares with a ragged rim
  const blob = (kind, cx, cz, radius, tag) => {
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const [x, z] = centre(i + lo, j + lo);
      if (Math.hypot(x - cx, z - cz) < radius * (0.85 + noise(x, z, 6, salt + tag) * 0.4) && free(i + lo, j + lo) && !wild(x, z) && !(kind === ROCK ? noRock(x, z) : townYard(x, z))) landGrid[index(i + lo, j + lo)] = kind;
    }
  };
  // one big mountain a short way from every town, in the best open place for it
  STARTS.forEach((start, k) => {
    const R = BIG_LAYOUT ? 10 : 9;
    let best = null, most = -1;
    for (let t = 0; t < 60; t++) {
      const angle = rand() * Math.PI * 2, d = home - 2 + rand() * 12, x = start.x + Math.cos(angle) * d, z = start.z + Math.sin(angle) * d;
      if (!inHeart(x, z) || wild(x, z) || noRock(x, z)) continue;          // behind or beside the town, never in front
      let score = 0;
      for (let a = 0; a < 12; a++) for (const r of [0, R * 0.5, R * 0.9]) {
        const px = x + Math.cos(a * 0.52) * r, pz = z + Math.sin(a * 0.52) * r;
        if (inHeart(px, pz) && !wild(px, pz) && !noRock(px, pz)) score++;
      }
      if (score > most) [best, most] = [[x, z], score];
    }
    if (best) blob(ROCK, best[0], best[1], R, 40 + k);
  });
  // loose boulders and lakes
  for (let n = 0, tries = 0; n < Math.round(HEART / 8) && tries < 400; tries++) {
    const x = (rand() * 2 - 1) * (half - 6), z = (rand() * 2 - 1) * (half - 6);
    if (keep(x, z)) continue;
    blob(ROCK, x, z, 2 + rand() * 2, 60 + n++);
  }
  for (let n = 0, tries = 0; n < Math.max(2, Math.round(HEART / 45)) && tries < 200; tries++) {
    const x = (rand() * 2 - 1) * (half - 12), z = (rand() * 2 - 1) * (half - 12);
    if (keep(x, z) || STARTS.some(s => Math.hypot(x - s.x, z - s.z) < 40)) continue;
    blob(LAKE, x, z, 6 + rand() * 5, 90 + n++);
  }
  if (HEART >= 320) { raiseChokes(); cutStreams(); }

  // Choke points: on each road, each side of the river, a wall of mountain across the valley with only the road
  // running through it, so an army has to funnel through a gap a dozen units wide
  function raiseChokes() {
    ENGINE.params.chokes = [];
    // every choke is the same size and the same distance from the river, so neither side of the river gets the better road;
    // a road whose twin on the other bank cannot be walled is left open on both banks
    const reachX = RIVER_HALF + 14 + rand() * 12, length = 22 + rand() * 8, thick = 2 + Math.floor(rand() * 2);
    const spot = (row, side) => { const z0 = row * roadV(0), xc = riverX(z0) + side * reachX; return [xc, row * roadV(xc)]; };
    const fits = (row, side) => { const [xc, roadZ] = spot(row, side); return inHeart(xc, roadZ) && !STARTS.some(st => Math.hypot(xc - st.x, roadZ - st.z) < home + 14); };
    for (const row of [-1, 1]) for (const side of [-1, 1]) {
      if (!fits(row, -1) || !fits(row, 1)) continue;
      const [xc, roadZ] = spot(row, side);
      let walled = 0;
      for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
        const [x, z] = centre(i + lo, j + lo);
        const across = Math.abs(x - xc - Math.sin((z - roadZ) / 9) * 2), along = Math.abs(z - roadZ);
        if (across > thick || along < 8 || along > length - noise(x, z, 5, salt + 7) * 8) continue;
        if (!inHeart(x, z) || keep(x, z) || landGrid[index(i + lo, j + lo)] || cliffNear[index(i + lo, j + lo)]) continue;
        landGrid[index(i + lo, j + lo)] = ROCK;
        walled++;
      }
      if (walled) ENGINE.params.chokes.push([Math.round(xc), Math.round(roadZ)]);
    }
  }

  // Branches: water running off the river towards the edge of the map, always the same width (smaller than the river),
  // curving from side to side as the river does while it keeps its long direction, and ending in a pool. It stays
  // between the two roads so it never crosses one.
  function cutStreams() {
    const count = HEART >= 480 ? 2 + Math.floor(rand() * 2) : 2;       // two or three at the most
    ENGINE.params.streams = [];
    for (let made = 0, tries = 0; made < count && tries < 120; tries++) {
      const sx = (made + tries) % 2 ? 1 : -1;
      const z0 = (rand() * 2 - 1) * (roadV(0) - 16 - STREAM_HALF), x0 = riverX(z0) + sx * (RIVER_HALF - 2);
      const stop = half - 24 - rand() * 14, step = 20;
      const control = [[x0, z0]];
      let bend = rand() < 0.5 ? -1 : 1, z = z0, x = x0;
      while (Math.abs(x + sx * step) < stop) {
        x += sx * step;
        if (rand() < 0.65) bend = -bend;                       // mostly it swings back, sometimes it carries on
        z += bend * (2 + rand() * 3.5);
        const limit = roadV(x) - 9 - STREAM_HALF;
        z = Math.max(-limit, Math.min(limit, z));
        control.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
      }
      // where it would meet rock, a hill, a town or a trading post, it ends there instead, as a pool
      const bad = ([px, pz]) => {
        const cell = index(Math.floor((px + half) / BLOCK) + lo, Math.floor((pz + half) / BLOCK) + lo);
        return landGrid[cell] || heightAt(px, pz) > 0.1 || ENGINE.params.cliffs.list.some(c => px > c.x0 - 6 && px < c.x1 + 6 && pz > c.z0 - 6 && pz < c.z1 + 6) || posts.some(([a, b]) => Math.hypot(px - a, pz - b) < 9 + STREAM_HALF) ||
          STARTS.some(st => Math.hypot(px - st.x, pz - st.z) < home + STREAM_HALF);
      };
      for (let k = 0; k + 1 < control.length; k++) {
        if (streamSamples([control[k], control[k + 1]]).some(bad)) { control.length = k + 1; break; }
      }
      if (control.length < 4) continue;
      ENGINE.params.streams.push(control);
      made++;
      const [ex, ez] = control.at(-1);
      blob(LAKE, ex, ez, 4 + rand() * 2, 120 + made);
    }
  }
}

// The sea: along one or two edges of the heart, with an uneven shore, bays and the odd headland.
// A river that runs into an edge ends in it.
function carveCoast() {
  const rand = Math.random, salt = Math.floor(rand() * 900), cells = HEART / BLOCK, mid = LAND_CELLS / 2;
  const edges = ['north', 'south', 'east', 'west'].filter(() => rand() < 0.45);
  if (!edges.length) edges.push(['north', 'south', 'east', 'west'][Math.floor(rand() * 4)]);
  if (edges.length > 2) edges.length = 2;
  const reach = Math.max(8, HEART / 16);                      // the sea never takes more than this of the land, plus the bays
  ENGINE.params.coast = edges;
  for (const edge of edges) {
    const gap = rand() * 5;
    for (let along = 0; along < cells; along++) {
      const t = along * BLOCK;
      const depth = Math.round((reach * (0.45 + noise(t, gap, 22, salt) * 0.75) + noise(t, gap, 6, salt + 1) * 5) / BLOCK);
      for (let d = 0; d < depth; d++) {
        const [cx, cz] = edge === 'north' ? [along, d] : edge === 'south' ? [along, cells - 1 - d] : edge === 'west' ? [d, along] : [cells - 1 - d, along];
        landGrid[(mid - cells / 2 + cz) * LAND_CELLS + mid - cells / 2 + cx] = LAKE;
      }
    }
  }
  // hills do not stand in the sea
  const wet = (x, z) => landAt(x, z) === LAKE;
  hills = hills.filter(h => ![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].some(([dx, dz]) => wet(h.x + dx, h.z + dz)));
}

// Empty a group and free what was only its own
function discard(group) {
  for (const mesh of [...group.children]) {
    group.remove(mesh);
    rockMeshes.delete(mesh);
    if (mesh.isInstancedMesh) mesh.dispose();
    if (mesh.geometry !== rockShape) mesh.geometry.dispose();
  }
}

const landList = () => ({ squares: [...landGrid].flatMap((kind, i) => kind ? [i, kind] : []), hills });

const heartLand = new THREE.Group(), hillMeshes = [];      // hillMeshes: what a click can land on
scene.add(heartLand);
const heartBox = () => ({ x0: -HEART / 2, z0: -HEART / 2, x1: HEART / 2, z1: HEART / 2 });
const hillMaterial = new THREE.MeshLambertMaterial({ map: groundTexture, vertexColors: true });
const rockShape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const rockMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
const rockMeshes = new Set();                 // the mountains drawn at the moment
const rockTops = new Map();                   // how high the mountain is over each square of it
const rockTop = (x, z) => rockTops.get(`${Math.floor((x + MAP_SIZE / 2) / BLOCK) * BLOCK - MAP_SIZE / 2},` +
  `${Math.floor((z + MAP_SIZE / 2) / BLOCK) * BLOCK - MAP_SIZE / 2}`) ?? 0;

// Layers of stone up the sides, and snow on the highest
const snowLine = { value: 22 };               // how high the snow starts on a mountain (lower in winter)
rockMaterial.onBeforeCompile = shader => {
  THREE.Material.prototype.onBeforeCompile.call(rockMaterial, shader);        // the fog of war too
  shader.uniforms.cubes = rockCubes;
  shader.uniforms.snowLine = snowLine;
  shader.vertexShader = 'varying vec3 vSpot;\n' + shader.vertexShader.replace('#include <project_vertex>',
    `#include <project_vertex>
  vSpot = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz - objectNormal * 0.02;`);
  shader.fragmentShader = 'uniform float cubes;\nuniform float snowLine;\nvarying vec3 vSpot;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  vec3 cube = floor(vSpot / 0.5);
  vec3 mix3 = fract(cube * 0.1031);
  mix3 += dot(mix3, mix3.zyx + 31.32);
  float grain = fract((mix3.x + mix3.y) * mix3.z);
  float rise = mix(vSpot.y, (cube.y + grain * 3.0) * 0.5, cubes);
  diffuseColor.rgb *= mix(1.0, 0.7 + 0.6 * grain, cubes);
  diffuseColor.rgb *= 0.78 + 0.34 * fract(vSpot.y / 4.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.92), smoothstep(snowLine - 5.0, snowLine, rise));`);
};
rockMaterial.customProgramCacheKey = () => 'rock';
// Rocks, lakes and hills inside one box of the world, put into `into`
function drawLand(box, into, area = null) {
  const n = LAND_CELLS;
  const at = (cx, cz) => cx >= 0 && cz >= 0 && cx < n && cz < n ? landGrid[cz * n + cx] : -1;
  const first = v => Math.round((v + MAP_SIZE / 2) / BLOCK);
  const [cx0, cx1, cz0, cz1] = [first(box.x0), first(box.x1), first(box.z0), first(box.z1)];

  // how deep inside a mountain each square is, which decides its height
  const depth = new Uint8Array(n * n);
  for (let step = 1; step <= 6; step++) {
    for (let cz = cz0; cz < cz1; cz++) {
      for (let cx = cx0; cx < cx1; cx++) {
        if (at(cx, cz) !== ROCK || depth[cz * n + cx]) continue;
        const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
          const x = cx + dx, z = cz + dz, kind = at(x, z);
          if (kind === -1) return false;                       // the map edge is not a side
          return step === 1 ? kind !== ROCK : depth[z * n + x] === step - 1;
        });
        if (rim) depth[cz * n + cx] = step;
      }
    }
  }

  const tiles = new Map(), water = [], foam = [];
  const put = (x, z, w, h, d, y, color) => {
    const tile = `${Math.floor(x / 48)} ${Math.floor(z / 48)}`;
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push({ x, y, z, w, h, d, color });
  };
  for (let cz = cz0; cz < cz1; cz++) {
    for (let cx = cx0; cx < cx1; cx++) {
      const x = cx * BLOCK - MAP_SIZE / 2, z = cz * BLOCK - MAP_SIZE / 2;
      if (at(cx, cz) === ROCK) {
        const d = depth[cz * n + cx] || 6, luck = hash(x, z, 60);
        const height = d * (2.4 + 0.35 * d) + luck * (1 + 0.3 * d);       // steeper towards the middle
        rockTops.set(`${x},${z}`, height);
        const stone = [0x6f6c63, 0x78756b, 0x827f75, 0x8c897f, 0x969288, 0x9f9c92][d - 1];
        if (natureNow !== 'voxel') {
          put(x + 1, z + 1, 2, height, 2, 0, stone);
          put(x + 1, z + 1, 1.7, 0.25 + hash(x, z, 61) * 0.3, 1.7, height, d >= 4 ? 0xeef2f4 : d === 3 ? 0xb4b1a7 : [0x8a877c, 0x6f8a4a][luck < 0.3 ? 1 : 0]);
        } else {
          // four narrower columns, each leaning towards its neighbours, so the sides come down in steps
          const beside = (i, j) => {
            if (at(cx + i, cz + j) !== ROCK) return 0;
            const far = depth[(cz + j) * n + cx + i] || d;
            return far * (2.4 + 0.35 * far);
          };
          for (const sx of [0, 1]) {
            for (const sz of [0, 1]) {
              const px = x + 0.5 + sx, pz = z + 0.5 + sz, out = [sx ? 1 : -1, sz ? 1 : -1];
              const nextX = beside(out[0], 0), nextZ = beside(0, out[1]);
              const lean = height * 0.6 + nextX * 0.2 + nextZ * 0.2 + (hash(px, pz, 63) - 0.5) * 1.6;
              const high = Math.max(1, Math.round(THREE.MathUtils.clamp(lean, 1, height + 0.6) / 0.6) * 0.6);
              put(px, pz, 1, high, 1, 0, stone);
              const top = high > 16 ? 0xeef2f4 : high > 9 ? 0xb4b1a7 : hash(px, pz, 64) < 0.35 ? 0x6f8a4a : 0x97948a;
              put(px, pz, 1, 0.3, 1, high, top);
              // loose blocks jutting from the cliffs
              if (nextX < high - 1.5 && hash(px, pz, 65) < 0.6) {
                put(px + out[0] * 0.55, pz, 0.35, 0.6, 0.6, Math.floor(hash(px, pz, 66) * (high - 0.6) / 0.6) * 0.6, stone);
              }
              if (nextZ < high - 1.5 && hash(px, pz, 67) < 0.6) {
                put(px, pz + out[1] * 0.55, 0.6, 0.6, 0.35, Math.floor(hash(px, pz, 68) * (high - 0.6) / 0.6) * 0.6, stone);
              }
            }
          }
        }
        if (d === 1 && luck > 0.6) put(x + 0.3 + luck, z + 0.2 + hash(x, z, 62) * 1.6, 0.8, 0.5 + luck * 0.5, 0.8, 0, 0x98958a);
      }
    }
  }

  // the lakes, in small pixel steps: water in runs along each row, foam where the next pixel is dry
  {
    const P = LAKE_PIXEL, i0 = Math.floor(Math.max(box.x0, -MAP_SIZE / 2) / P), i1 = Math.ceil(Math.min(box.x1, MAP_SIZE / 2) / P);
    const j0 = Math.floor(Math.max(box.z0, -MAP_SIZE / 2) / P), j1 = Math.ceil(Math.min(box.z1, MAP_SIZE / 2) / P);
    const lake = (i, j) => landAt(i * P + P / 2, j * P + P / 2) === LAKE;
    const river = (i, j) => Math.abs((i + 0.5) * P - riverX((j + 0.5) * P)) < RIVER_HALF + 0.3;      // the river's own bank is its edge
    const wet = (i, j) => lake(i, j);
    const bare = (i, j) => !lake(i, j) && !river(i, j);
    for (let j = j0; j < j1; j++) {
      let run = null;
      const rowFoam = [[], []];
      for (let i = i0; i <= i1; i++) {
        const here = i < i1 && wet(i, j);
        if (here && run === null) run = i;
        if (!here && run !== null) { water.push([run * P, i * P, j * P, j * P + P]); run = null; }
        if (i < i1) {
          if (here && bare(i - 1, j)) foam.push([i * P, i * P + 0.22, j * P, j * P + P]);
          if (here && bare(i + 1, j)) foam.push([i * P + P - 0.22, i * P + P, j * P, j * P + P]);
          if (here && bare(i, j - 1)) rowFoam[0].push(i);
          if (here && bare(i, j + 1)) rowFoam[1].push(i);
        }
      }
      rowFoam.forEach((cells, k) => {
        for (let a = 0; a < cells.length; ) {
          let b = a;
          while (b + 1 < cells.length && cells[b + 1] === cells[b] + 1) b++;
          const z = k ? j * P + P - 0.22 : j * P;
          foam.push([cells[a] * P, cells[b] * P + P, z, z + 0.22]);
          a = b + 1;
        }
      });
    }
  }

  // the hills: a fine sheet laid over each, wearing the same painted ground
  for (const hill of hills.filter(h => (h.area ?? null) === (area?.id ?? null))) {
    const reach = Math.ceil((hill.flat + hill.slope) * 1.2), step = 0.5, side = reach * 2 / step + 1;
    const corners = [], spots = [], tones = [], faces = [], heights = [];
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const x = hill.x - reach + i * step, z = hill.z - reach + j * step, y = heightAt(x, z);
        heights.push(y);
        corners.push(x, y + 0.015, z);
        spots.push((x - box.x0) / (box.x1 - box.x0), (box.z1 - z) / (box.z1 - box.z0));
        // brighter the higher it gets, and the sides turned from the sun are darker
        const lean = heightAt(x + 0.6, z + 0.6) - heightAt(x - 0.6, z - 0.6);
        const tone = THREE.MathUtils.clamp(0.95 + 0.14 * y / HILL_HEIGHT + lean * 0.3, 0.65, 1.35);
        tones.push(tone, tone, tone);
      }
    }
    for (let j = 0; j < side - 1; j++) {
      for (let i = 0; i < side - 1; i++) {
        const a = j * side + i;
        if (Math.max(heights[a], heights[a + 1], heights[a + side], heights[a + side + 1]) < 0.02) continue;
        faces.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(spots, 2));
    shape.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape, area ? area.hillMaterial : hillMaterial);
    into.add(mesh);
    hillMeshes.push(mesh);
  }
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (const blocks of tiles.values()) {
    const mesh = new THREE.InstancedMesh(rockShape, rockMaterial, blocks.length);
    blocks.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(b.color));
    });
    mesh.computeBoundingSphere();
    rockMeshes.add(mesh);
    into.add(mesh);
  }
  if (water.length) {
    const before = riverMeshes.length;
    layRects(water, 0.04, new THREE.MeshLambertMaterial({ map: waterTile(0x2f7fc1), userData: { season: 'water' } }));     // over the river's foam, so no line shows where they join
    layRects(foam, 0.045, new THREE.MeshLambertMaterial({ color: 0xbfe3ee }));
    for (const mesh of riverMeshes.splice(before)) into.add(mesh);
  }
}

