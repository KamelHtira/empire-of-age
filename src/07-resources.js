'use strict';
// ---------- Resources ----------
const nodes = [];

// Pines, broad oaks and pale birches: [width, height, depth, colour, x, y, z]
function treeShape(x, z) {
  // trees of one kind tend to stand together
  const kind = noise(x, z, 11, 3) + (hash(x, z, 4) - 0.5) * 0.45;
  const tall = 0.85 + Math.floor(hash(x, z, 5) * 4) * 0.11;     // four heights
  const green = (shades, salt) => shades[Math.floor(hash(x, z, salt) * shades.length)];
  let shape;
  if (kind < 0.42) {                                        // pine
    const dark = green([0x1d4d2b, 0x23583a, 0x1a4526], 6);
    shape = [[0.3, 0.8, 0.3, 0x5a3d24, 0, 0.4, 0], [1.6, 0.5, 1.6, dark, 0, 0.95, 0], [1.2, 0.5, 1.2, 0x2a6440, 0, 1.45, 0],
      [0.8, 0.5, 0.8, dark, 0, 1.95, 0], [0.4, 0.45, 0.4, 0x2a6440, 0, 2.42, 0]];
  } else if (kind < 0.68) {                                 // oak
    const leaf = green([0x2f6b2c, 0x3a7a2f, 0x286024], 7);
    const side = hash(x, z, 8) < 0.5 ? -1 : 1;
    shape = [[0.42, 1.1, 0.42, 0x6b4a2b, 0, 0.55, 0], [1.5, 0.85, 1.5, leaf, 0, 1.45, 0],
      [1.05, 0.55, 1.05, 0x478c37, -side * 0.12, 2.12, 0.1], [0.7, 0.55, 0.7, leaf, side * 0.75, 1.75, 0.25],
      [0.5, 0.35, 0.5, 0x56993f, 0, 2.55, 0]];
  } else {                                                  // birch
    const leaf = green([0x6a9c3a, 0x7cab45, 0x5c8f34], 9);
    shape = [[0.24, 1.6, 0.24, 0xd9d3c3, 0, 0.8, 0], [0.26, 0.09, 0.26, 0x3a352c, 0, 0.55, 0], [0.26, 0.09, 0.26, 0x3a352c, 0, 1.05, 0],
      [1.05, 0.9, 1.05, leaf, 0, 1.85, 0], [0.7, 0.45, 0.7, 0x8cb852, 0.08, 2.5, -0.05]];
  }
  return shape.map(([w, h, d, color, px, py, pz]) => [w, h * tall, d, color, px, py * tall, pz]);
}

const natureShapes = new Map();
const natureMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, userData: { season: 'nature' } });
function shapeOf(boxes) {
  const key = JSON.stringify(boxes);
  if (!natureShapes.has(key)) {
    const mould = new THREE.Group();
    for (const [w, h, d, color, x, y, z] of boxes) {
      const piece = box(w, h, d, color);
      piece.position.set(x, y, z);
      mould.add(piece);
    }
    bakeOne(mould, []);
    natureShapes.set(key, mould.userData.baked.geometry);
  }
  return natureShapes.get(key);
}

// A leafy bush hung with clusters of berries
const BERRY_BUSH = [[1.25, 0.45, 1.15, 0x276129, 0, 0.23, 0], [0.85, 0.45, 0.8, 0x33812f, -0.25, 0.6, 0.18],
  [0.75, 0.45, 0.75, 0x3c9436, 0.3, 0.55, -0.22], [0.55, 0.35, 0.55, 0x4cab43, 0.02, 0.92, -0.02],
  ...[[-0.62, 0.35, 0.3], [-0.45, 0.82, 0.45], [0.1, 0.5, 0.6], [0.55, 0.3, 0.5], [0.68, 0.62, -0.15], [0.4, 0.8, -0.55],
    [-0.15, 0.48, -0.6], [-0.66, 0.5, -0.25], [0.15, 1.12, 0.1], [-0.25, 0.98, -0.2], [0.62, 0.42, 0.12]].flatMap(([x, y, z]) => [
    [0.18, 0.18, 0.18, 0xc92a52, x, y, z], [0.13, 0.13, 0.13, 0xa61e47, x + 0.14, y - 0.09, z + 0.04],
    [0.07, 0.07, 0.07, 0xff9bb0, x - 0.04, y + 0.1, z + 0.04]])];
// A craggy heap with great lumps of gold breaking out of it
const GOLD_ROCK = [[1.75, 0.55, 1.6, 0x8b7d63, 0, 0.27, 0], [1.2, 0.5, 1.05, 0x9d8f73, 0.1, 0.72, -0.05],
  [0.75, 0.75, 0.7, 0xf2c230, -0.38, 0.98, 0.18], [0.6, 0.62, 0.55, 0xffd454, 0.38, 1.15, -0.22],
  [0.5, 0.45, 0.5, 0xd9a21c, 0.55, 0.65, 0.58], [0.45, 0.4, 0.45, 0xf2c230, -0.7, 0.52, -0.5],
  [0.3, 0.45, 0.3, 0xffe680, -0.22, 1.5, 0.08], [0.22, 0.2, 0.22, 0xfff3b0, 0.42, 1.55, -0.2],
  [0.28, 0.2, 0.28, 0xf2c230, 0.82, 0.12, -0.6], [0.2, 0.16, 0.2, 0xd9a21c, -0.3, 0.1, 0.9]];
// Dark stone split by pale blue-grey shards
const METAL_ROCK = [[1.75, 0.55, 1.6, 0x454a52, 0, 0.27, 0], [1.2, 0.5, 1.1, 0x565d67, -0.08, 0.72, 0.05],
  [0.42, 1.05, 0.42, 0x9fb2c4, -0.32, 1.1, -0.15], [0.34, 0.8, 0.34, 0xc9d8e6, 0.24, 1.15, 0.2],
  [0.5, 0.55, 0.45, 0x7990a8, 0.52, 0.8, -0.4], [0.4, 0.4, 0.4, 0x9fb2c4, -0.62, 0.55, 0.52],
  [0.2, 0.25, 0.2, 0xeef6ff, -0.32, 1.72, -0.15], [0.16, 0.2, 0.16, 0xeef6ff, 0.24, 1.62, 0.2],
  [0.3, 0.2, 0.3, 0x7990a8, 0.8, 0.12, 0.55], [0.2, 0.18, 0.2, 0x9fb2c4, -0.85, 0.1, -0.55]];

// ---------- Voxel trees and resources ----------
// Chunky on purpose: there are thousands of them. A few shapes of each kind are built once and
// shared, then turned and stretched so no two neighbours look alike.
const CUBE = 0.2;
const CORNER_LIGHT = [0.52, 0.7, 0.87, 1];       // how much light a corner keeps with 0 to 3 open sides
// `make` sets cubes (x and z around the middle, y from the ground up); only faces that show are kept,
// joined wherever neighbours are the same colour.
function voxelShape(make, size = CUBE) {
  const cubes = new Map(), key = p => (p[0] + 1024) + (p[1] + 1024) * 2048 + (p[2] + 1024) * 4194304;
  make((x, y, z, colour) => { if (y >= 0) cubes.set(key([x, y, z]), { at: [x, y, z], colour }); });
  const position = [], normal = [], color = [], tone = new THREE.Color();
  for (const [axis, side] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]]) {       // nobody sees them from below
    const u = (axis + 1) % 3, v = (axis + 2) % 3, slices = new Map();
    for (const { at, colour } of cubes.values()) {
      const beyond = [...at];
      beyond[axis] += side;
      if (cubes.has(key(beyond))) continue;
      // Ambient occlusion: every corner of the face is darker the more cubes crowd round it (the two beside it and the one
      // diagonal), down to nearly black where a nook is closed on both sides. The corners are drawn smoothly into each
      // other, so a leaf clump, a rock or a bush gets soft dark creases instead of flat blocks. Corners go [0,0] [1,0] [1,1] [0,1].
      const solid = (du, dv) => {
        const beside = [...beyond];
        beside[u] += du;
        beside[v] += dv;
        return cubes.has(key(beside)) ? 1 : 0;
      };
      const ao = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => {
        const du = i ? 1 : -1, dv = j ? 1 : -1, a = solid(du, 0), b = solid(0, dv);
        return a && b ? 0 : 3 - (a + b + solid(du, dv));
      });
      const flat = ao.every(level => level === ao[0]);
      if (!slices.has(at[axis])) slices.set(at[axis], new Map());
      // only faces that are lit the same all over are joined; the rest stay single so their corners keep their own shade
      slices.get(at[axis]).set(`${at[u]} ${at[v]}`, { u: at[u], v: at[v], look: `${colour} ${flat ? ao[0] : `${at[u]},${at[v]}`}`, colour, ao });
    }
    for (const [d, faces] of slices) {
      for (const face of [...faces.values()].sort((a, b) => a.v - b.v || a.u - b.u)) {
        if (!faces.has(`${face.u} ${face.v}`)) continue;
        const same = (i, j) => faces.get(`${i} ${j}`)?.look === face.look;
        let w = 1, h = 1;
        while (same(face.u + w, face.v)) w++;
        const row = j => Array.from({ length: w }, (_, i) => same(face.u + i, j)).every(Boolean);
        while (row(face.v + h)) h++;
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) faces.delete(`${face.u + i} ${face.v + j}`);
        tone.set(face.colour).multiplyScalar(axis === 1 ? 1.12 : axis === 0 ? 0.82 : 1);
        const corners = [[0, 0], [w, 0], [w, h], [0, h]].map(([i, j]) => {
          const p = [0, 0, 0];
          p[axis] = d + (side > 0 ? 1 : 0);
          p[u] = face.u + i;
          p[v] = face.v + j;
          return [(p[0] - 0.5) * size, p[1] * size, (p[2] - 0.5) * size];
        });
        const turned = face.ao[0] + face.ao[2] > face.ao[1] + face.ao[3];       // cut the square along its darker corners
        const order = side > 0 ? (turned ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]) : (turned ? [1, 3, 2, 1, 0, 3] : [0, 2, 1, 0, 3, 2]);
        for (const i of order) {
          position.push(...corners[i]);
          normal.push(axis === 0 ? side : 0, axis === 1 ? side : 0, axis === 2 ? side : 0);
          const dark = nearGround(corners[i][1], GROUND_DARK.tree) * CORNER_LIGHT[face.ao[i]];       // the foot of a trunk or a bush sits in shade
          color.push(tone.r * dark, tone.g * dark, tone.b * dark);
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

// A lumpy ball of cubes, its colours in clumps
function clump(set, seed, [cx, cy, cz], [rx, ry, rz], shades, ragged = 0.3) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz);
        if (d > 1 + (hash(x * 7 + y, z * 5 - y, seed) - 0.5) * ragged) continue;
        set(x, y, z, shades[Math.floor(hash((x >> 1) + (y >> 1) * 9, z >> 1, seed + 1) * shades.length)]);
      }
    }
  }
}
// A crystal: a column that narrows to a point
function shard(set, x, z, high, colour, tip) {
  for (let y = 0; y < high; y++) {
    set(x, y, z, y > high - 3 ? tip : colour);
    if (y < high - 2) set(x + 1, y, z, colour);
    if (y < high - 3) set(x, y, z + 1, colour);
  }
}

const NATURE_SHAPES = {
  pine: [3, (set, i) => {
    const green = [[0x1d4d2b, 0x23583a], [0x23583a, 0x2a6440], [0x1a4526, 0x22522f]][i];
    for (let y = 0; y < 3; y++) set(0, y, 0, 0x5a3d24);
    [4.2, 3.4, 2.2, 3.5, 2.6, 1.6, 2.7, 1.8, 1.1, 1.7, 1, 0.4].forEach((r, k) =>
      clump(set, 100 + i * 7 + k, [0, k + 3, 0], [r, 0.5, r], k % 3 === 0 ? [green[0]] : green, 0.35));
  }],
  oak: [3, (set, i) => {
    const green = [[0x2f6b2c, 0x3a7a2f, 0x478c37], [0x3a7a2f, 0x478c37, 0x56993f], [0x286024, 0x2f6b2c, 0x3a7a2f]][i];
    for (let y = 0; y < 6; y++) for (const [x, z] of [[0, 0], [1, 0], [0, 1]]) set(x, y, z, y % 3 ? 0x6b4a2b : 0x5a3d24);
    const side = i === 1 ? -1 : 1;
    clump(set, 200 + i, [0, 8, 0], [3.9, 3.2, 3.9], green);
    clump(set, 210 + i, [side * 3, 7, 1], [2.4, 2, 2.4], green);
    clump(set, 220 + i, [-side * 2, 10, -1], [2.6, 2.2, 2.6], green);
  }],
  birch: [2, (set, i) => {
    const green = [[0x6a9c3a, 0x7cab45, 0x8cb852], [0x5c8f34, 0x6a9c3a, 0x7cab45]][i];
    for (let y = 0; y < 9; y++) set(0, y, 0, y === 2 || y === 5 ? 0x3a352c : 0xd9d3c3);
    clump(set, 300 + i, [0, 10, 0], [2.7, 3.6, 2.7], green);
  }],
  food: [2, (set, i) => {
    const green = [0x276129, 0x33812f, 0x3c9436], shape = new Map();
    const note = (x, y, z, colour) => { if (y >= 0) shape.set(`${x} ${y} ${z}`, [x, y, z, colour]); };
    clump(note, 400 + i, [0, 0.8, 0], [4.2, 3.3, 3.7], green);
    clump(note, 410 + i, [i ? -2 : 2, 2.6, i ? 1 : -1], [2.2, 1.9, 2.2], green);
    for (const [x, y, z, colour] of shape.values()) {
      const outside = !shape.has(`${x} ${y + 1} ${z}`) || !shape.has(`${x} ${y} ${z + 1}`);
      const berry = outside && hash(x * 13 + y, z * 11 + y, 420 + i) < 0.2;
      set(x, y, z, berry ? (hash(x, z + y, 421) < 0.5 ? 0xd63157 : 0xa61e47) : colour);
    }
  }],
  // a mound of dark rock shot through with ore, with chunks of it sticking out and piled round the foot (after Age of Empires III)
  gold: [2, (set, i) => oreMound(set, 500 + i, [0x6b6558, 0x7a7364, 0x5c5649], [0xf2c230, 0xffd454, 0xd9a21c], 0xfff3b0)],
  metal: [2, (set, i) => oreMound(set, 600 + i, [0x4a4f57, 0x5a616b, 0x3c4148], [0xa9b7c6, 0xc9d6e2, 0x7f8c9b], 0xeef6ff, [0x8a4a2a, 0x9b5a33])],
};
function oreMound(set, seed, rock, ore, shine, rust = null) {
  const R = 9, H = 7;
  const mix = (x, z, salt) => hash(x + 40, z + 40, seed + salt);
  const heightAt = (x, z) => {
    const d = Math.hypot(x / R, z / (R * 0.9));
    if (d >= 1) return 0;
    return Math.max(1, Math.round(H * Math.pow(1 - d * d, 0.6) * (0.7 + noise(x + 40, z + 40, 4, seed) * 0.6)));
  };
  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      const h = heightAt(x, z);
      for (let y = 0; y < h; y++) {
        const edge = y >= h - 2 || heightAt(x + 1, z) <= y || heightAt(x - 1, z) <= y || heightAt(x, z + 1) <= y || heightAt(x, z - 1) <= y;
        const vein = edge && ((x + z * 2 + y * 3) % 7 === 0 || mix(x, z + y * 5, 2) < 0.18);
        let colour = rock[Math.floor(mix(x + y, z, 3) * rock.length)];
        if (vein) colour = ore[Math.floor(mix(x, z + y, 4) * ore.length)];
        else if (rust && edge && mix(x, z + y, 5) < 0.12) colour = rust[Math.floor(mix(x, z, 6) * rust.length)];
        set(x, y, z, colour);
      }
    }
  }
  // chunks of ore piled on the top and round the foot
  const chunk = (cx, cz, n, y0) => {
    for (let dx = 0; dx < n; dx++) for (let dz = 0; dz < n; dz++) for (let dy = 0; dy < (dx + dz) % 2 + n - 1; dy++) {
      set(cx + dx, y0 + dy, cz + dz, dy === n - 2 + (dx + dz) % 2 ? ore[1] : ore[(dx + dz + dy) % ore.length]);
    }
    set(cx, y0 + n - 1, cz, shine);
  };
  chunk(-2, -1, 3, heightAt(-1, 0));
  chunk(2, 1, 2, heightAt(2, 1));
  for (const [x, z, n] of [[-8, 3, 2], [6, -7, 2], [7, 5, 2], [-5, -8, 2], [9, -1, 1], [-9, -3, 1]]) chunk(x, z, n, heightAt(x, z));
}
const voxelShapes = new Map();
function natureShape(name, i) {
  const id = `${name} ${i}`;
  if (!voxelShapes.has(id)) voxelShapes.set(id, voxelShape(set => NATURE_SHAPES[name][1](set, i)));
  return voxelShapes.get(id);
}

// The small plants, by the number they are scattered under. Smaller cubes, and very few of them.
const blade = (set, x, z, high, low, tip) => {
  for (let y = 0; y < high; y++) set(x, y, z, y < high - 1 ? low : tip);
};
const flower = (petal, heart) => set => {
  for (const [x, z, high] of [[0, 0, 4], [3, 2, 3]]) {
    for (let y = 0; y < high; y++) set(x, y, z, 0x4f8a3c);
    for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(x + i, high, z + k, petal);
    set(x, high, z, heart);
  }
  blade(set, -2, 1, 2, 0x4f8a3c, 0x6fae4c);
};
const PLANTS = {
  1: set => {                                             // grass
    for (const [x, z, high] of [[0, 0, 5], [-2, 1, 3], [2, -1, 4], [1, 2, 2], [-1, -2, 2]]) blade(set, x, z, high, 0x5b9a40, 0x80c058);
  },
  2: flower(0xf4f1e6, 0xf2c230),
  3: flower(0xf2c230, 0xd98a1c),
  4: flower(0xb98ae0, 0xf4e27a),
  7: set => {                                             // reeds, two of them with brown heads
    for (const [x, z, high] of [[0, 0, 8], [2, 1, 6]]) {
      blade(set, x, z, high, 0x8aa04a, 0x8aa04a);
      for (let y = high; y < high + 3; y++) set(x, y, z, 0x7a5230);
      set(x, high + 3, z, 0x9bb35a);
    }
    blade(set, -2, 1, 6, 0x7c9440, 0xa4bc60);
    blade(set, 1, -2, 5, 0x7c9440, 0xa4bc60);
  },
};

const NATURE = 'empireNature';
const rockCubes = { value: 1 };               // whether the mountains are painted as little cubes
const savedNature = () => { try { return localStorage.getItem(NATURE) === 'old' ? 'old' : 'voxel'; } catch { return 'voxel'; } };
let natureNow = lowGraphics ? 'old' : savedNature();           // the old trees are a few boxes each
rockCubes.value = natureNow === 'voxel' ? 1 : 0;
// Gives a tree or a resource its shape, in whichever style is picked
// Trees and rocks stand still, thousands of them: worked out again only when moved, shrunk or dressed anew
function stillMatrix(force) {
  const { position: at, scale, userData: last } = this;
  if (last.x === at.x && last.y === at.y && last.z === at.z && last.s === scale.x && !last.stale) return;
  Object.assign(last, { x: at.x, y: at.y, z: at.z, s: scale.x, stale: false });
  THREE.Object3D.prototype.updateMatrixWorld.call(this, true);
}

function dressNode(mesh, kind, x, z) {
  if (mesh.parent) mesh.parent.userData.stale = true;
  mesh.scale.set(1, 1, 1);
  mesh.rotation.y = 0;
  if (natureNow === 'old') {
    mesh.geometry = shapeOf(kind === 'wood' ? treeShape(x, z) : kind === 'food' ? BERRY_BUSH : kind === 'gold' ? GOLD_ROCK : METAL_ROCK);
    return;
  }
  let name = kind;
  if (kind === 'wood') {                                           // trees of one kind tend to stand together
    const grove = noise(x, z, 11, 3) + (hash(x, z, 4) - 0.5) * 0.45;
    name = grove < 0.42 ? 'pine' : grove < 0.68 ? 'oak' : 'birch';
    mesh.scale.y = 0.85 + Math.floor(hash(x, z, 5) * 4) * 0.11;
  }
  mesh.geometry = natureShape(name, Math.floor(hash(x, z, 52) * NATURE_SHAPES[name][0]));
  mesh.rotation.y = Math.floor(hash(x, z, 53) * 4) * Math.PI / 2;
}

function createNode(kind, x, z) {
  if (kind !== 'wood' && heightAt(x, z) > 0.3) return;        // only trees grow on hills
  if (streamWet(x, z, 1.2)) return;                            // nothing grows in the water
  // Nothing grows in the water
  const [leftmost, rightmost] = riverSpan(z - 1.5, z + 1.5);
  const room = RIVER_HALF + 1.5;
  if (x > leftmost - room && x < rightmost + room) x = x < riverX(z) ? leftmost - room : rightmost + room;

  const group = new THREE.Group(), mesh = new THREE.Mesh(undefined, natureMaterial);
  dressNode(mesh, kind, x, z);
  group.add(mesh);
  group.position.set(x, heightAt(x, z), z);
  if (kind !== 'wood') group.rotation.y = Math.floor(hash(x, z, 51) * 4) * Math.PI / 2;
  group.updateMatrixWorld = stillMatrix;
  scene.add(group);
  const max = { wood: 100, food: 150, gold: 600, metal: 600 }[kind];
  nodeAdded(kind, x, z);                        // a new tree changes which ways are open
  nodes.push({ kind, group, x, z, radius: kind === 'gold' || kind === 'metal' ? 1.8 : 0.7, left: max, max, id: nextId++ });
}

// A shipping crate: planks and corner posts, the goods showing through the open top
function crateGroup(kind) {
  const goods = { food: [[0xd63b5b, 0.5], [0xf2c230, 0.5], [0x8fbf4a, 0.4]], wood: [[0x8a5a2b, 0.6], [0xa87d4a, 0.6], [0x6e4a28, 0.5]],
    gold: [[0xf2c230, 0.6], [0xffd84a, 0.6], [0xe0a82a, 0.5]], metal: [[0xb9cbdc, 0.6], [0x9fb2c4, 0.6], [0x7d8e9e, 0.5]] }[kind];
  const parts = [[1.5, 0.12, 1.5, 0x7a5430, 0, 0.06, 0],                                       // floor
    [1.5, 0.9, 0.1, 0xb88a4a, 0, 0.55, 0.7], [1.5, 0.9, 0.1, 0xb88a4a, 0, 0.55, -0.7],        // walls
    [0.1, 0.9, 1.5, 0xa87d3f, 0.7, 0.55, 0], [0.1, 0.9, 1.5, 0xa87d3f, -0.7, 0.55, 0],
    [1.52, 0.1, 0.16, 0x6e4a28, 0, 0.3, 0.72], [1.52, 0.1, 0.16, 0x6e4a28, 0, 0.8, 0.72],       // plank bands
    [1.52, 0.1, 0.16, 0x6e4a28, 0, 0.3, -0.72], [1.52, 0.1, 0.16, 0x6e4a28, 0, 0.8, -0.72],
    ...[-0.72, 0.72].flatMap(x => [-0.72, 0.72].map(z => [0.16, 1.04, 0.16, 0x5c3d22, x, 0.57, z])),   // corner posts
    [1.0, 0.03, 0.14, 0xe9dfc0, 0, 0.58, 0.77]];                                                // a paper label
  goods.forEach(([color, size], i) => {
    for (const [dx, dz] of [[-0.3, -0.25], [0.3, -0.2], [0, 0.3], [-0.35, 0.3], [0.35, 0.3]].slice(0, 3 + (i % 2) * 2)) {
      parts.push([size, size * 0.8, size, color, dx + (i - 1) * 0.1, 1.0 + i * 0.1, dz]);
    }
  });
  return fromBoxes(parts).group;
}

// A crate on the ground, to be unpacked by villagers like any other source of goods
function createCrate(kind, x, z, amount) {
  const group = crateGroup(kind);
  group.rotation.y = (hash(Math.round(x * 3), Math.round(z * 3), 81) - 0.5) * 0.5;
  group.position.set(x, heightAt(x, z), z);
  scene.add(group);
  nodeAdded(kind, x, z);
  const node = { kind, crate: true, group, x, z, radius: 1.2, left: amount, max: amount, id: nextId++ };
  nodes.push(node);
  return node;
}

// Fish of little cubes, nose along +x: grey river fish and salmon, the tail apart so that it can wag
const FISH_KINDS = [{ back: 0xb9561f, side: 0xf2a15a, belly: 0xffd9b0 }, { back: 0x2f5668, side: 0x8fb4c6, belly: 0xe2eff5 }];
const fishShapes = [];
const fishSkin = new THREE.MeshLambertMaterial({ vertexColors: true });
function fishShape(kind) {
  if (fishShapes[kind]) return fishShapes[kind];
  const { back, side, belly } = FISH_KINDS[kind], at = 0.045;
  const body = voxelShape(set => {
    for (let x = -4; x <= 6; x++) {
      const half = x > 4 || x < -3 ? 0 : x > 3 || x < -1 ? 1 : 2;
      for (let z = -half; z <= half; z++) {
        const low = x > 4 || x < -2 ? 1 : 0, high = x > 4 || x < -2 ? 2 : 3;
        for (let y = low; y <= high; y++) {
          if (Math.abs(z) === 2 && (y === low || y === high)) continue;
          set(x, y, z, y === high ? back : y === low ? belly : x % 3 === 0 && y === 2 ? back : side);
        }
      }
    }
    for (const z of [-2, 2]) set(4, 2, z, 0x14202a);                      // eyes
    for (const z of [-3, 3]) { set(1, 1, z, back); set(0, 1, z, back); }  // side fins
    for (let x = -1; x <= 1; x++) set(x, 4, 0, back);                     // back fin
  }, at).translate(0, -2 * at, 0);
  const tail = voxelShape(set => {
    for (let x = -3; x <= 0; x++) {
      for (let y = 0; y <= 3; y++) {
        if (x > -2 && (y === 0 || y === 3)) continue;
        if (x === -3 && (y === 1 || y === 2)) continue;                   // a forked tip
        set(x, y, 0, back);
      }
    }
  }, at).translate(0, -2 * at, 0);
  return fishShapes[kind] = { body, tail };
}

function createFish(x, z) {
  const group = new THREE.Group();
  const swimmers = [0, 1, 2, 3].map(i => {
    const fish = new THREE.Group(), shape = fishShape(i % 2 ? 1 : 0);
    const tail = new THREE.Mesh(shape.tail, fishSkin);
    tail.position.x = -0.18;
    fish.add(new THREE.Mesh(shape.body, fishSkin), tail);
    fish.userData.tail = tail;
    group.add(fish);
    return fish;
  });
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, depthWrite: false }));
  ripple.rotation.x = -Math.PI / 2;
  group.add(ripple);
  group.position.set(x, 0, z);
  scene.add(group);
  nodes.push({ kind: 'food', fish: true, group, swimmers, ripple, x, z, radius: 1, left: 250, max: 250, id: nextId++ });
}

// Each school circles, and now and then one leaps
function updateFish() {
  const now = performance.now() / 1000;
  for (const node of nodes) {
    if (!node.swimmers || !node.group.visible) continue;
    const leap = (now + node.id * 1.7) % 5, jumper = Math.floor((now + node.id * 1.7) / 5) % node.swimmers.length;
    node.swimmers.forEach((fish, i) => {
      const angle = now * (0.55 + i * 0.07) + i * 1.6, reach = 0.55 + (i % 3) * 0.28;
      const up = i === jumper && leap < 0.7 ? Math.sin(leap / 0.7 * Math.PI) : 0;
      fish.position.set(Math.cos(angle) * reach, 0.1 + up * 0.8, Math.sin(angle) * reach);
      fish.rotation.set(0, -angle - Math.PI / 2, up ? Math.cos(leap / 0.7 * Math.PI) * 0.8 : 0, 'YXZ');
      fish.userData.tail.rotation.y = Math.sin(now * 9 + i * 2) * 0.45;
      if (i !== jumper) return;
      // rings where it came out or went back in
      const since = leap - 0.7;
      node.ripple.visible = since > 0 && since < 0.9;
      node.ripple.position.set(fish.position.x, 0.08, fish.position.z);
      node.ripple.scale.setScalar(0.5 + since * 1.6);
      node.ripple.material.opacity = Math.max(0, 0.8 - since);
    });
  }
}

// A patch of forest, slightly uneven so it does not look like a grid
function plantForest(x1, x2, z1, z2, gap = 2.8) {
  // an oval with a ragged edge, thinning out towards the rim and with the odd clearing, packed close
  const step = gap * 0.72, cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, rx = (x2 - x1) / 2 + 1.5, rz = (z2 - z1) / 2 + 1.5;
  const salt = Math.floor(Math.abs(cx) * 3 + Math.abs(cz) * 7);
  for (let x = x1 - 1.5; x <= x2 + 1.5; x += step) {
    for (let z = z1 - 1.5; z <= z2 + 1.5; z += step) {
      const r = Math.hypot((x - cx) / rx, (z - cz) / rz), edge = 0.85 + (noise(x, z, 7, salt) - 0.5) * 0.7;
      if (r > edge || Math.random() > Math.min(1, (edge - r) * 3 + 0.35) || noise(x, z, 4, salt + 5) > 0.86) continue;
      const tx = x + (Math.random() - 0.5) * step * 0.5, tz = z + (Math.random() - 0.5) * step * 0.5;
      // the road stays clear
      if (!rough(tx, tz, 0.9) && roadGap(tx, tz) > 3) createNode('wood', tx, tz);
    }
  }
}

// The open country of the big map, placed the same way round every start so it stays fair
const spread = list => list.map(spot => spot.map(v => v * SPREAD));
const BASE_FORESTS = ([[-70, -50, -58, -22], [-68, -44, 34, 62], [16, 44, 46, 66], [-4, 24, -64, -50],
  [40, 58, -14, 8], [-52, -36, -78, -66], [44, 66, -70, -54]]);
const BASE_GOLD = [[-52, 2], [48, -40], [12, 58], [60, 36], [-30, -60]];
const BASE_BERRIES = [[-40, -36], [34, 30], [-10, 52]];
const BASE_BEARS = [[-55, -45], [40, -55], [45, 45]];
let WILD_FORESTS, WILD_GOLD, WILD_BERRIES, WILD_BEARS;
function stretchWild() {
  WILD_FORESTS = spread(BASE_FORESTS);
  WILD_GOLD = spread(BASE_GOLD);
  WILD_BERRIES = spread(BASE_BERRIES);
  WILD_BEARS = spread(BASE_BEARS);
}
stretchWild();
const ORE_PILE = [[0, 0]];       // one big pile now, not four small ones
const ORE_APART = 2.7;          // gold sits this far to one side of the middle, metal to the other
const BERRY_PATCH = [[0, 0], [1.6, 1], [0, 2.2], [1.8, 3]];

// The middle of a patch, pushed aside if the patch would lie across the road
const ROAD_ROOM = 5.5;
function offRoad(x, z) {
  const road = roadV(Math.abs(x)), gap = Math.abs(z) - road;
  return Math.abs(gap) >= ROAD_ROOM ? [x, z] : [x, Math.sign(z) * (road + (gap < 0 ? -ROAD_ROOM : ROAD_ROOM))];
}

// Every start area gets exactly the same trees, berries and gold
function growNature() {
  const big = BIG_LAYOUT;
  for (const start of STARTS) {
    const at = (dx, dz) => nearStart(start, dx, dz);
    const forest = (dx1, dx2, dz1, dz2, gap) => {
      const [x1, z1] = at(dx1, dz1), [x2, z2] = at(dx2, dz2);
      plantForest(Math.min(x1, x2), Math.max(x1, x2), Math.min(z1, z2), Math.max(z1, z2), gap);
    };
    const gold = (cx, cz, withGold = true) => {              // gold is rare: not every pile has it
      const [px, pz] = offRoad(...at(cx, cz));
      for (const [dx, dz] of ORE_PILE) {
        if (withGold) createNode('gold', px - start.side * (dx - ORE_APART), pz + start.row * dz);
        createNode('metal', px - start.side * (dx + ORE_APART), pz + start.row * dz);
      }
    };
    const berries = (cx, cz) => {
      const [px, pz] = offRoad(...at(cx + 0.9, cz + 1.5));
      for (const [dx, dz] of BERRY_PATCH) createNode('food', px - start.side * (dx - 0.9), pz + start.row * (dz - 1.5));
    };
    for (const [dx, dz] of [[-9, -2], [-11, 0], [-9, 1], [-11, 3], [-9, 4], [-12, -3], [-13, 1]]) createNode('wood', ...at(dx, dz));
    forest(ENGINE.on ? -29 : -27, ENGINE.on ? -18 : -16, -16, 18);             // behind the town
    forest(-10, 14, 26, 34);                       // past the town
    berries(9, 4);
    for (const [cx, cz, rich] of [[9, -7, true], [-22, 26, false], [27, -30, true]]) gold(cx, cz, rich);      // home, far corner, toward the middle
    if (!big) continue;
    if (!ENGINE.on) for (const [dx1, dx2, dz1, dz2] of WILD_FORESTS) forest(dx1, dx2, dz1, dz2, 3.2);
    WILD_GOLD.forEach(([cx, cz], i) => gold(cx, cz, i % 2 === 0));
    for (const [cx, cz] of WILD_BERRIES) berries(cx, cz);
  }
  if (ENGINE.on) { enginePiles(); engineForests(); }
  // whatever single tree or rock still ended up on the road goes
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (roadGap(nodes[i].x, nodes[i].z) < 2.8) scene.remove(...(treeGrid = null, navGrids = {}, nodes).splice(i, 1).map(n => n.group));
  }
  if (ENGINE.on) { engineFish(); return; }
  for (let along = 6; along < HEART / 2 - 6; along += 17) {
    for (const z of [-along, along]) createFish(riverX(z) + (Math.random() - 0.5) * 3, z);
  }
}

// Fish live mostly in the sea; lakes have one now and then, and the river only a few
function engineFish() {
  const n = LAND_CELLS, mid = n / 2, cells = HEART / BLOCK, lo = mid - cells / 2;
  const kind = (i, j) => landGrid[(lo + j) * n + lo + i];
  const group = new Int32Array(cells * cells);                       // 1 = the sea (touches the map's edge), 2+ = lakes
  const open = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    if (kind(i, j) !== LAKE || group[j * cells + i]) continue;
    const stack = [[i, j]], found = [];
    let sea = false;
    group[j * cells + i] = -1;
    while (stack.length) {
      const [a, b] = stack.pop();
      found.push([a, b]);
      if (a === 0 || b === 0 || a === cells - 1 || b === cells - 1) sea = true;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = a + dx, z = b + dz;
        if (x < 0 || z < 0 || x >= cells || z >= cells || kind(x, z) !== LAKE || group[z * cells + x]) continue;
        group[z * cells + x] = -1;
        stack.push([x, z]);
      }
    }
    open.push({ sea, found });
  }
  const spot = ([a, b]) => [(a - cells / 2) * BLOCK + BLOCK / 2, (b - cells / 2) * BLOCK + BLOCK / 2];
  const deep = ([a, b]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => kind(a + dx, b + dz) === LAKE);
  const placed = [];
  const put = (cell, apart) => {
    const [x, z] = spot(cell);
    if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < apart)) return false;
    placed.push([x, z]);
    createFish(x + (Math.random() - 0.5), z + (Math.random() - 0.5));
    return true;
  };
  for (const water of open) {
    const cellsDeep = water.found.filter(deep).sort(() => Math.random() - 0.5);
    if (water.sea) {
      const want = Math.min(70, Math.round(water.found.length / 45));
      let got = 0;
      for (const cell of cellsDeep) if (got < want && put(cell, 16)) got++;
    } else if (water.found.length >= 8 && Math.random() < 0.4 && cellsDeep.length) {
      put(cellsDeep[0], 0);
    }
  }
  for (let along = 20; along < HEART / 2 - 8; along += 55) {                     // a few in the river
    const z = Math.random() < 0.5 ? along : -along;
    createFish(riverX(z) + (Math.random() - 0.5) * 3, z);
  }
}

// A place for something to stand: open, level, off the road, the river bank and the towns,
// and clear of what is already there. `ring` is how far from a town, and `gap` from other things placed.
function enginePick(near, ring, gap, tries = 400) {
  const [lo, hi] = ring;
  for (let t = 0; t < tries; t++) {
    const angle = Math.random() * Math.PI * 2, d = lo + Math.random() * (hi - lo);
    const x = near ? near.x + Math.cos(angle) * d : (Math.random() * 2 - 1) * (HEART / 2 - 14), z = near ? near.z + Math.sin(angle) * d : (Math.random() * 2 - 1) * (HEART / 2 - 14);
    if (Math.abs(x) > HEART / 2 - 10 || Math.abs(z) > HEART / 2 - 10) continue;
    if (rough(x, z, 3) || heightAt(x, z) > 0.3 || roadGap(x, z) < 6 || Math.abs(x - riverX(z)) < RIVER_HALF + 7 || streamNear(x, z, 6)) continue;
    if (STARTS.some(s => Math.hypot(x - s.x, z - s.z) < 26) || ENGINE.placed.some(([a, b]) => Math.hypot(x - a, z - b) < gap)) continue;
    if (nodes.some(n => n.kind !== 'wood' && Math.hypot(n.x - x, n.z - z) < 6)) continue;
    ENGINE.placed.push([x, z]);
    return [x, z];
  }
  return null;
}

// Ore, berries and bears further out, the SAME share for every town: the same number of piles, the same ones with gold,
// all within the same distance. A town whose first tries fail looks further out (and closer packed) rather than go short.
function enginePiles() {
  const rich = HEART >= 480 ? 3 : HEART >= 320 ? 2 : 0;
  // the piles sit in set bands: one close to home, one further, one far, and the same bands for every town
  const bands = HEART >= 480 ? [[32, 46], [46, 64], [64, 90]] : [[32, 46], [46, 68]];
  const berryPatches = HEART >= 320 ? 1 + (HEART >= 480) : 0, bearSpots = HEART >= 320 ? 2 : 0;
  // each try widens the ring a little and allows the pieces to sit closer
  const find = (start, ring, gap) => {
    for (const [wider, tighter] of [[1, 1], [1.2, 0.85], [1.45, 0.7], [1.8, 0.55]]) {
      const spot = enginePick(start, [ring[0], ring[1] * wider], gap * tighter);
      if (spot) return spot;
    }
    return null;
  };
  ENGINE.share = [];
  for (const start of STARTS) {
    const share = { gold: 0, metal: 0, berries: 0, bears: 0 };
    for (let i = 0; i < rich; i++) {
      const spot = find(start, bands[i], 22);
      if (!spot) continue;
      if (i % 2 === 0) { createNode('gold', spot[0] - ORE_APART, spot[1]); share.gold++; }       // gold in every other pile, the first one for sure
      createNode('metal', spot[0] + ORE_APART, spot[1]);
      share.metal++;
    }
    for (let i = 0; i < berryPatches; i++) {
      const spot = find(start, [30, 70], 16);
      if (!spot) continue;
      for (const [dx, dz] of BERRY_PATCH) createNode('food', spot[0] + dx, spot[1] + dz);
      share.berries++;
    }
    for (let i = 0; i < bearSpots; i++) {
      const spot = find(start, [34, 80], 20);
      if (!spot) continue;
      wildBears.push(spot);
      share.bears++;
    }
    ENGINE.share.push(share);
  }
  engineContested();
}

// Rich piles out between the towns for anyone brave enough to take them: one in the middle of everything, and on the big map
// one halfway between each pair of neighbours. Each is a cluster of two gold and two iron.
function engineContested() {
  ENGINE.contested = 0;
  if (HEART < 320 || STARTS.length < 2) return;
  const middles = [{ x: STARTS.reduce((s, t) => s + t.x, 0) / STARTS.length, z: STARTS.reduce((s, t) => s + t.z, 0) / STARTS.length }];
  if (HEART >= 480) {
    const seen = new Set();
    for (const a of STARTS) {
      const b = STARTS.filter(t => t !== a).sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z))[0];
      const key = [STARTS.indexOf(a), STARTS.indexOf(b)].sort().join();
      if (!seen.has(key)) { seen.add(key); middles.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); }
    }
  }
  for (const m of middles) {
    const spot = [[0, 14], [14, 30], [30, 50]].map(ring => enginePick(m, ring, 18)).find(Boolean);
    if (!spot) continue;
    for (const [dx, dz, kind] of [[-ORE_APART, -1.6, 'gold'], [-ORE_APART, 1.6, 'gold'], [ORE_APART, -1.6, 'metal'], [ORE_APART, 1.6, 'metal']]) createNode(kind, spot[0] + dx, spot[1] + dz);
    ENGINE.contested++;
  }
}

// Forests the engine's way: big regions where a noise field is high, thick in the middle and thinning to a ragged
// edge, with clearings. Kept off rock, water, the river bank, the roads and what each town starts with.
// ---------- The sand biome ----------
// Along the sea the land is sand and dry scrub; inland it is meadow. In between the two mix pixel by pixel.
let seaMap = null;
function coastDistance(x, z) {
  if (!ENGINE.on || !landGrid) return Infinity;
  if (seaMap?.grid !== landGrid) {
    const n = LAND_CELLS, cells = HEART / BLOCK, lo = (n - cells) / 2, dist = new Uint8Array(n * n).fill(255), queue = [];
    const sea = new Uint8Array(n * n);
    const edge = [];
    for (let k = 0; k < cells; k++) edge.push([lo + k, lo], [lo + k, lo + cells - 1], [lo, lo + k], [lo + cells - 1, lo + k]);
    for (const [i, j] of edge) if (landGrid[j * n + i] === LAKE && !sea[j * n + i]) { sea[j * n + i] = 1; queue.push(j * n + i); }
    for (let head = 0; head < queue.length; head++) {                    // the sea: water that reaches the edge of the map
      const at = queue[head], i = at % n, j = Math.floor(at / n);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + dx, b = j + dz;
        if (a < lo || b < lo || a >= lo + cells || b >= lo + cells || sea[b * n + a] || landGrid[b * n + a] !== LAKE) continue;
        sea[b * n + a] = 1;
        queue.push(b * n + a);
      }
    }
    const wave = [];
    for (let at = 0; at < n * n; at++) if (sea[at]) { dist[at] = 0; wave.push(at); }
    for (let head = 0; head < wave.length; head++) {                      // then outwards over the land
      const at = wave[head], i = at % n, j = Math.floor(at / n);
      if (dist[at] >= 24) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const a = i + dx, b = j + dz;
        if (a < 0 || b < 0 || a >= n || b >= n || dist[b * n + a] !== 255) continue;
        dist[b * n + a] = dist[at] + 1;
        wave.push(b * n + a);
      }
    }
    seaMap = { grid: landGrid, dist };
  }
  const n = LAND_CELLS, i = Math.floor((x + MAP_SIZE / 2) / BLOCK), j = Math.floor((z + MAP_SIZE / 2) / BLOCK);
  if (i < 0 || j < 0 || i >= n || j >= n) return Infinity;
  const d = seaMap.dist[j * n + i];
  return d === 255 ? Infinity : d * BLOCK;
}
// 1 is sand all the way, 0 is meadow; `grain` makes the edge between them pixel-ragged
function sandiness(x, z, grain = 0.5) {
  const d = coastDistance(x, z);
  if (d === Infinity) return 0;
  const width = 16 + noise(x, z, 30, 41) * 14;                           // how far inland the sand reaches
  const edge = (width - d) / width;                                       // 1 at the water, 0 at the edge of the belt
  return edge > 0.55 ? 1 : edge <= 0 ? 0 : (edge / 0.55 + (noise(x, z, 4, 43) - 0.5) * 0.5 + (grain - 0.5) * 0.5) > 0.55 ? 1 : 0;
}

function engineForests() {
  const scale = Math.max(0.5, HEART / 320), half = HEART / 2, salt = Math.floor(Math.random() * 900), spots = engineSpots();
  const field = (x, z) => noise(x, z, 34 * scale, salt) * 0.65 + noise(x, z, 16 * scale, salt + 3) * 0.35;
  const clearOf = (x, z) => !rough(x, z, 0.9) && Math.abs(x - riverX(z)) > RIVER_HALF + 2.5 && roadGap(x, z) > 3.5 &&
    !townYard(x, z) && !townLane(x, z) && !spots.some(([a, b]) => Math.hypot(x - a, z - b) < 4.5) &&
    !ENGINE.placed.some(([a, b]) => Math.hypot(x - a, z - b) < 6);
  const step = 2, spots2 = [];
  for (let x = -half + 3; x < half - 3; x += step) for (let z = -half + 3; z < half - 3; z += step) if (clearOf(x, z) && (coastDistance(x, z) > 14 || Math.random() < 0.06)) spots2.push([field(x, z), x, z]);   // almost none on the sand
  spots2.sort((a, b) => b[0] - a[0]);
  const cut = spots2[Math.floor(spots2.length * 0.45)]?.[0] ?? 1;          // nearly half of the open land is forest, in more and smaller woods
  const taken = new Set(nodes.filter(n => n.kind === 'wood').map(n => `${Math.round(n.x / 1.4)},${Math.round(n.z / 1.4)}`));
  for (const [f, x, z] of spots2) {
    if (f < cut || Math.random() > Math.min(1, (f - cut) * 8 + 0.4) || noise(x, z, 5, salt + 8) > 0.88) continue;       // thinner at the rim, and clearings
    const tx = x + (Math.random() - 0.5) * 1.4, tz = z + (Math.random() - 0.5) * 1.4, key = `${Math.round(tx / 1.4)},${Math.round(tz / 1.4)}`;
    if (taken.has(key) || rough(tx, tz, 0.9)) continue;
    taken.add(key);
    createNode('wood', tx, tz);
  }
}

// ---------- Mountains and lakes ----------
// The land is squares of 2 x 2: open, rock or lake. One quarter is made up and mirrored
// onto the other three, so no start gets a better deal than another.
const ROCK = 1, LAKE = 2, BLOCK = 2;
// Hills are rounded: a flat top with grassy slopes all round, so they can be climbed from any side.
// Each is { x, z, sx, sz, flat, slope, p, q }: sx and sz mirror its outline, p and q shape it.
const HILL_HEIGHT = 3.2;
const HILLS_ON = false;                   // the rounded grassy hills are switched off: cliffs and mountains stay (set true to bring them back)
const solid = kind => kind > 0;
let hills = [];
function heightAt(x, z) {
  let height = 0;
  for (const h of hills) {
    const dx = (x - h.x) * h.sx, dz = (z - h.z) * h.sz, reach = (h.flat + h.slope) * 1.2;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const angle = Math.atan2(dz, dx);
    const wobble = 1 + 0.1 * Math.sin(3 * angle + h.p) + 0.06 * Math.sin(5 * angle + h.q);
    const t = THREE.MathUtils.clamp((h.flat + h.slope - Math.hypot(dx, dz) * wobble) / h.slope, 0, 1);
    height = Math.max(height, HILL_HEIGHT * t * t * (3 - 2 * t));
  }
  if (cliffCols) height = Math.max(height, cliffTop(x, z));
  return ropes ? deckHeight(x, z, height) : height;
}
