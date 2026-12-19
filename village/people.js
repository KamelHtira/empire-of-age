'use strict';
// The new townsfolk for village-preview.html: made by tools from farmhand-preview.html.
// Wrapped up so that none of its names meet the game's.
window.People = (() => {
const THREE = window.THREE;
const hash = (x, z, salt = 0) => {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const matte = new THREE.MeshLambertMaterial({ vertexColors: true });

// ---------- Small voxels ----------
// The figure is sculpted out of little cubes, a third the size of the old blocks, so that shoulders,
// cheeks and boots come out rounded. Coordinates are in cubes, the soles at 0 and the hat at 60.
const U = 0.035;
const mod = (n, m) => ((n % m) + m) % m;

function sculpt() {
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const set = (x, y, z, c) => cells.set(key(x, y, z), typeof c === 'function' ? c(x, y, z) : c);
  const self = {
    cells,
    set(x, y, z, c) { set(x, y, z, c); return self; },
    has: (x, y, z) => cells.has(key(x, y, z)),
    box(x0, x1, y0, y1, z0, z1, c) {
      for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) set(x, y, z, c);
      return self;
    },
    // level by level: at(y) gives [half width, half depth, centre x, centre z]; `square` rounds less as it grows
    loft(y0, y1, at, c, square = 2.6) {
      for (let y = y0; y < y1; y++) {
        const [rx, rz, cx = 0, cz = 0] = at(y + 0.5);
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
            if (Math.abs((x + 0.5 - cx) / rx) ** square + Math.abs((z + 0.5 - cz) / rz) ** square <= 1) set(x, y, z, c);
          }
        }
      }
      return self;
    },
    ball(cx, cy, cz, rx, ry, rz, c, square = 2.6, keep = () => true) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
          for (let z = Math.floor(cz - rz); z <= cz + rz; z++) {
            const d = Math.abs((x + 0.5 - cx) / rx) ** square + Math.abs((y + 0.5 - cy) / ry) ** square + Math.abs((z + 0.5 - cz) / rz) ** square;
            if (d <= 1 && keep(x, y, z)) set(x, y, z, c);
          }
        }
      }
      return self;
    },
    // one more cube on the front (side 1) or back (-1) of whatever is there, where `where` allows;
    // with out = 0 the surface is only recoloured
    layer(side, where, c, out = 1) {
      const edge = new Map();
      for (const k of cells.keys()) {
        const [x, y, z] = k.split(',').map(Number);
        const at = `${x},${y}`, seen = edge.get(at);
        if (seen === undefined || (z - seen) * side > 0) edge.set(at, z);
      }
      for (const [at, z] of edge) {
        const [x, y] = at.split(',').map(Number);
        if (where(x, y)) set(x, y, z + side * out, c);
      }
      return self;
    },
    paint(where, c) {
      for (const k of [...cells.keys()]) {
        const [x, y, z] = k.split(',').map(Number);
        if (where(x, y, z)) set(x, y, z, c);
      }
      return self;
    },
  };
  return self;
}

// Only the faces that show are made, darkened in the creases, and flat stretches of one colour are joined
const SHADES = [0.55, 0.7, 0.85, 1];
function meshOf(cells, pivot) {
  const position = [], normal = [], colors = [];
  const list = [...cells].map(([k, color]) => [k.split(',').map(Number), color]);
  const has = p => cells.has(`${p[0]},${p[1]},${p[2]}`);
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const side of [-1, 1]) {
      const slices = new Map();
      for (const [at, color] of list) {
        const out = [...at];
        out[axis] += side;
        if (has(out)) continue;
        const ao = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([du, dv]) => {
          const a = [...out], b = [...out], c = [...out];
          a[u] += du; b[v] += dv; c[u] += du; c[v] += dv;
          const one = has(a), two = has(b);
          return one && two ? 0 : 3 - one - two - has(c);
        });
        const slice = slices.get(at[axis]) ?? new Map();
        slices.set(at[axis], slice);
        const even = ao.every(n => n === ao[0]);
        slice.set(`${at[u]},${at[v]}`, { i: at[u], j: at[v], color, ao, same: even ? `${color}/${ao[0]}` : null });
      }
      for (const [depth, slice] of slices) {
        const faces = [...slice.values()].sort((a, b) => a.j - b.j || a.i - b.i);
        for (const face of faces) {
          if (face.done) continue;
          let wide = 1, high = 1;
          const fits = (i, j) => { const f = slice.get(`${i},${j}`); return f && !f.done && f.same === face.same; };
          if (face.same) {
            while (fits(face.i + wide, face.j)) wide++;
            while (Array.from({ length: wide }, (_, n) => fits(face.i + n, face.j + high)).every(Boolean)) high++;
            for (let a = 0; a < wide; a++) for (let b = 0; b < high; b++) slice.get(`${face.i + a},${face.j + b}`).done = true;
          }
          const corners = [[0, 0], [wide, 0], [wide, high], [0, high]].map(([a, b]) => {
            const p = [0, 0, 0];
            p[axis] = depth + (side > 0 ? 1 : 0); p[u] = face.i + a; p[v] = face.j + b;
            return p.map((n, k) => (n - pivot[k]) * U);
          });
          const flip = face.ao[0] + face.ao[2] < face.ao[1] + face.ao[3];
          const order = flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
          if (side < 0) order.reverse();
          const base = new THREE.Color(face.color);
          for (const k of order) {
            position.push(...corners[k]);
            normal.push(...[0, 1, 2].map(n => n === axis ? side : 0));
            const shade = SHADES[face.ao[k]];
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
  const mesh = new THREE.Mesh(geometry, matte);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// ---------- The farmhand ----------
const SKIN = 0xf2c08e, SHADE = 0xdb9c6a, DARK = 0x2b1b10;
const HAIR = 0x6e3c1c, HAIR2 = 0x5a3016, STRAW = 0xe6c262, STRAW2 = 0xcfa448;
const CANVAS = 0x86643f, CANVAS2 = 0x6c4f31, PATCH = 0xb8925c, LEATHER = 0x5a3620, LEATHER2 = 0x43281a, GOLD = 0xf2c545, LINEN = 0xf1e6c8;
const tone = (color, by) => new THREE.Color(color).multiplyScalar(by).getHex();
const tufted = (a, b) => (x, y, z) => hash(x * 3 + Math.floor(y / 2), z * 5 + Math.floor(y / 2), 9) < 0.35 ? b : a;
const between = (y, stops) => {                        // stops: [height, value, value...], lowest first
  let i = 0;
  while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
  const [a, b] = [stops[i], stops[i + 1]], k = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return a.slice(1).map((n, j) => n + (b[j + 1] - n) * k);
};

function farmhand(team, look = {}) {
  const hairA = look.hair ?? HAIR, hairB = look.hair2 ?? HAIR2, legA = look.trousers ?? CANVAS, legB = look.cuff ?? CANVAS2;
  // a checked shirt in the town's colour
  const checked = (x, y, z) => {
    const across = mod(x + z, 5) === 0, down = mod(y, 4) === 0;
    return across && down ? tone(team, 0.45) : across || down ? tone(team, 0.68) : team;
  };
  const plaid = look.shirt === undefined ? checked : look.shirt === 'team' ? team : look.shirt;
  const cuffColour = look.sleeve ?? tone(team, 0.6);

  const legs = [-4.5, 4.5].map((cx, n) => {
    const thin = () => [1.5, 1.5, cx, 0.5];
    const thigh = sculpt().loft(12, 25, thin, legA);
    const shin = sculpt().loft(4, 14, thin, legA).loft(5, 7, () => [2.3, 2.3, cx, 0.5], legB);
    if (n === 1 && !look.shirt) shin.layer(1, (x, y) => y >= 9 && y < 12 && Math.abs(x + 0.5 - cx) < 1.5, PATCH);
    const foot = sculpt()
      .loft(0, 1, () => [2.6, 4.9, cx, 1.8], DARK, 2.4)
      .loft(1, 3, () => [2.5, 4.6, cx, 1.7], LEATHER, 2.4)
      .ball(cx, 2.4, 4.3, 2.5, 2.1, 2.4, LEATHER, 2.2, (x, y) => y >= 1)          // a round toe
      .loft(3, 4, () => [2.3, 2.6, cx, 0.6], LEATHER, 2.4)
      .loft(4, 6, () => [2.3, 2.3, cx, 0.5], LEATHER2, 3);
    foot.paint((x, y, z) => y === 3 && z >= 2 && z < 4 && Math.abs(x + 0.5 - cx) < 1, LINEN);        // laces
    return { thigh, shin, foot, hip: [cx, 22.5, 0], knee: [cx, 12.5, 0], ankle: [cx, 4.5, 0] };
  });

  const pelvis = sculpt()
    .loft(20, 26, y => between(y, [[20, 5.6, 3.5], [22, 6.7, 4.2], [26, 6.7, 4.2]]), legA, 3)
    .box(6, 8, 20, 24, -1, 3, LEATHER)                        // pouch on the hip
    .box(6, 8, 23, 25, -1, 3, LEATHER2)
    .set(8, 23, 1, GOLD);

  const torso = sculpt()
    .loft(25, 34, y => between(y, [[25, 6.7, 4.3], [29, 6.5, 4.1], [33.5, 6.4, 4.1]]), plaid, 3)
    .loft(34, 40, y => between(y, [[34.5, 6.4, 4.1], [35.5, 6.1, 3.9], [36.5, 5.5, 3.7], [37.5, 4.7, 3.4], [38.5, 3.8, 3], [39.5, 3, 2.7]]), plaid, 2)
    .loft(39, 43, () => [2.7, 2.7], SHADE, 2.4);
  torso.paint((x, y) => y < 28, legA);
  torso.paint((x, y, z) => z > 0 && y >= 36 && y < 40 && Math.abs(x + 0.5) < (y - 35) * 0.75, SKIN);   // open collar
  torso.layer(1, (x, y) => y >= 37 && y < 40 && Math.abs(Math.abs(x + 0.5) - (y - 34.5) * 0.85) < 1, tone(team, 1.25));
  if (look.dress) look.dress(torso, team, pelvis);
  else {
  torso.layer(1, (x, y) => y >= 26 && y < 34 && Math.abs(x + 0.5) < 4.6, CANVAS);             // the bib
  torso.layer(1, (x, y) => y === 33 && Math.abs(x + 0.5) < 4.6, CANVAS2);
  torso.layer(1, (x, y) => y >= 28 && y < 31 && Math.abs(x + 0.5) < 2.6, (x, y) => y === 30 ? CANVAS2 : PATCH);
  for (const side of [1, -1]) torso.layer(side, (x, y) => y >= (side > 0 ? 34 : 27) && y < 40 && Math.abs(Math.abs(x + 0.5) - 4) < 1.2, CANVAS2);
  torso.layer(1, (x, y) => y === 33 && Math.abs(Math.abs(x + 0.5) - 4) < 0.6, GOLD);
  torso.layer(1, (x, y) => y === 26 && Math.abs(x + 0.5) < 0.6, GOLD);

  }

  const arms = [-1, 1].map(s => {
    const x = s * 7.5;
    const upper = sculpt()
      .ball(x - s * 0.5, 34, 0, 2.3, 3.1, 2.4, plaid, 1.8)
      .loft(28, 34, y => [...between(y, [[28, 1.7, 2], [34, 1.8, 2.1]]), x], plaid, 2.2)
      .loft(28, 31, () => [2.3, 2.6, x], cuffColour)       // sleeve rolled to the elbow
      .loft(29, 30, () => [2.45, 2.75, x], tone(cuffColour, 1.5));
    const fore = sculpt()
      .loft(20, 29, y => [...between(y, [[20, 1.4, 1.6], [26, 1.7, 2.1], [29, 1.6, 2]]), x], look.forearm ?? SKIN)
      .ball(x, 18, 0.4, 1.7, 2.8, 2.5, look.glove ?? SKIN, 3)                        // the hand, palm to the leg
      .box(s > 0 ? 5 : -6, s > 0 ? 6 : -5, 17, 20, 1, 3, SHADE);                       // thumb
    fore.paint((px, y, z) => y === 15 && z === 1, SHADE);
    return { upper, fore, shoulder: [s * 7, 35, 0], elbow: [x, 29, 0], side: s };
  });

  const head = sculpt()
    .loft(41, 56, y => [...between(y, [[41, 3.4, 3.6], [43, 5, 5], [46, 6.2, 5.8], [53, 6.3, 5.9], [56, 5, 5]]), 0, 0.2], SKIN, 3.2);
  // hair behind and above, leaving the face bare
  const beard = look.beard ?? 'full';
  head.ball(0, 49, -0.6, 7.2, 7.8, 6.6, tufted(hairA, hairB), 3.4, (x, y, z) => z < -1 && y > (look.bald ? 44 : 42) && (!look.bald || y < 51) || !look.bald && y > 52 && z < 3);
  if (!look.bald) head.layer(1, (x, y) => y >= 53 && y < 56 && x < 2 && x >= -6 + (55 - y), hairA);
  if (beard === 'full') {
    // beard: a cube proud of the jaw, and longer under the chin
    head.ball(0, 45, 1.6, 6.9, 4.6, 5.6, hairA, 2.8, (x, y, z) => z >= 0 && (y < 45 || Math.abs(x + 0.5) > 4.4 && y < 49));
    head.loft(38, 42, y => [...between(y, [[38, 1.8, 1.4], [42, 4.4, 2.4]]), 0, 4], hairA, 2.4);
  }
  if (beard !== 'none') head.layer(1, (x, y) => y >= 45 && y < 47 && Math.abs(x + 0.5) < (beard === 'full' ? 3.6 : 4.6), hairB);   // moustache
  else head.layer(1, (x, y) => y === 44 && Math.abs(x + 0.5) < 2, 0xb5665a, 0);                    // mouth
  head.box(-1, 1, 47, 49, 6, 8, SHADE);                                                            // nose
  for (const s of [-1, 1]) {
    head.box(s > 0 ? 2 : -5, s > 0 ? 5 : -2, 52, 53, 6, 7, hairB);                              // brows
    head.ball(s * 7.2, 49, 0.5, 2, 2.8, 1.6, SHADE, 2.2);                                         // ears
  }
  // straw hat: a round brim that lifts at the sides, a domed crown and the town's band
  const weave = (x, y, z) => mod(Math.round(Math.hypot(x + 0.5, z + 0.5)), 3) === 0 ? STRAW2 : STRAW;
  const hat = sculpt();
  hat.loft(54, 55, () => [11.2, 10.6, 0, 0], weave, 2.2);
  hat.paint((x, y, z) => y === 54 && Math.hypot(x + 0.5, z + 0.5) > 10, STRAW2);
  for (let x = -12; x < 12; x++) {
    for (let z = -11; z < 11; z++) {
      const edge = Math.abs((x + 0.5) / 11.2) ** 2.2 + Math.abs((z + 0.5) / 10.6) ** 2.2;
      if (edge <= 1 && edge > 0.72 && Math.abs(x + 0.5) > 8) hat.set(x, 55, z, STRAW2);
    }
  }
  hat.loft(55, 57, () => [7.3, 7, 0, -0.4], team, 2.4);
  hat.loft(55, 56, () => [7.4, 7.1, 0, -0.4], tone(team, 0.7), 2.4);
  hat.loft(57, 60, y => [...between(y, [[57, 6.8, 6.5], [59, 5.8, 5.6], [60, 4, 3.8]]), 0, -0.4], weave, 2.4);

  const eyes = sculpt();
  for (const s of [-1, 1]) {
    eyes.box(s > 0 ? 2 : -4, s > 0 ? 4 : -2, 49, 51, 6, 7, DARK);
  }
  if (look.head) look.head(head, team);
  if (beard === 'none') for (const s of [-1, 1]) eyes.box(s > 0 ? 4 : -5, s > 0 ? 5 : -4, 50, 51, 6, 7, DARK);    // lashes
  return { legs, pelvis, torso, arms, head, hat: look.hat ? look.hat(team) : hat, eyes };
}

// He is shaped tall, then brought to size a row of cubes at a time: one out of the legs and one out of each forearm, one more into the chest
const LEG_CUTS = [15], BODY_CUTS = LEG_CUTS, ARM_CUTS = [23];
const BODY_TWICE = [29], ARM_TWICE = [-2];   // rows that go in twice (-2 is below every arm: the arms just ride up with the chest)
const lower = (y, cuts, twice = []) => y - cuts.filter(c => c < y).length + twice.filter(c => c < y).length;
const drop = ([x, y, z], cuts, twice) => [x, lower(y, cuts, twice), z];
function cut(part, cuts, twice = []) {
  const cells = new Map();
  for (const [k, color] of part.cells) {
    const [x, y, z] = k.split(',').map(Number);
    if (cuts.includes(y)) continue;
    const at = lower(y, cuts, twice);
    cells.set(`${x},${at},${z}`, color);
    if (twice.includes(y)) cells.set(`${x},${at + 1},${z}`, color);
  }
  return { cells };
}

function build(team, look = {}) {
  const d = farmhand(team, look), root = new THREE.Group();
  const joint = (parent, pivot, under, cells) => {          // pivot and under: where this joint and its parent are, in cubes
    const g = new THREE.Group();
    g.position.set(...pivot.map((n, i) => (n - under[i]) * U));
    if (cells) g.add(meshOf(cells.cells, pivot));
    parent.add(g);
    return g;
  };
  const zero = [0, 0, 0], waist = drop([0, 25, 0], BODY_CUTS, BODY_TWICE), neck = drop([0, 41, 0], BODY_CUTS, BODY_TWICE), face = drop([0, 50, 6], BODY_CUTS, BODY_TWICE);
  const body = joint(root, zero, zero);
  const pelvis = joint(body, drop([0, 23, 0], BODY_CUTS, BODY_TWICE), zero, cut(d.pelvis, BODY_CUTS, BODY_TWICE));
  const legs = d.legs.map(l => {
    const at = drop(l.hip, LEG_CUTS), mid = drop(l.knee, LEG_CUTS), low = drop(l.ankle, LEG_CUTS);
    const hip = joint(body, at, zero, cut(l.thigh, LEG_CUTS)), knee = joint(hip, mid, at, cut(l.shin, LEG_CUTS));
    return { hip, knee, ankle: joint(knee, low, mid, cut(l.foot, LEG_CUTS)) };
  });
  const spine = joint(body, waist, zero, cut(d.torso, BODY_CUTS, BODY_TWICE));
  const head = joint(spine, neck, waist, cut(d.head, BODY_CUTS, BODY_TWICE));
  const hat = joint(head, drop([0, 54, 0], BODY_CUTS, BODY_TWICE), neck, cut(d.hat, BODY_CUTS, BODY_TWICE));
  const eyes = joint(head, face, neck, cut(d.eyes, BODY_CUTS, BODY_TWICE));
  eyes.children[0].scale.z = 0.4;                            // nearly flat on the face
  const arms = d.arms.map(a => {
    const top = drop(a.shoulder, ARM_CUTS, ARM_TWICE), bend = drop(a.elbow, ARM_CUTS, ARM_TWICE);
    const shoulder = joint(spine, top, waist, cut(a.upper, ARM_CUTS, ARM_TWICE));
    return { side: a.side, shoulder, elbow: joint(shoulder, bend, top, cut(a.fore, ARM_CUTS, ARM_TWICE)) };
  });
  return { root, body, pelvis, legs, spine, head, hat, eyes, arms, tilt: look.tilt ?? [-0.04, 0, 0.13] };
}


// ---------- Four townsfolk ----------
const LEATHER_TAN = 0x8a6238, HIDE = 0x5d3f24, BLOUSE = 0xf2ead6, SKIRT = 0x8a5538, APRON = 0xf4f0e2;
const LOOKS = {
  farmhand: {},
  woodsman: {
    hair: 0x3a2414, hair2: 0x2c1b0f, trousers: 0x46403a, cuff: 0x7a5434, shirt: 0x6f7a52, sleeve: HIDE, glove: HIDE, tilt: [0, 0, 0],
    // a leather jerkin, a belt, and a short cape in the town's colour
    dress(torso, team) {
      torso.paint((x, y, z) => y >= 28 && y < 38 && Math.abs(x + 0.5) < 5.2, LEATHER_TAN);
      torso.layer(1, (x, y) => y >= 28 && y < 36 && Math.abs(x + 0.5) < 0.9, HIDE, 0);
      torso.layer(1, (x, y) => y >= 26 && y < 28, HIDE);
      torso.layer(1, (x, y) => y === 26 && Math.abs(x + 0.5) < 1.6, GOLD);
      torso.loft(36, 40, y => between(y, [[36.5, 7.4, 4.8], [39.5, 3.6, 3.2]]), team, 2.4);
      torso.loft(27, 37, y => [...between(y, [[27, 6.4, 1.2], [37, 5.4, 1.2]]), 0, -4.8], tone(team, 0.85), 3);
    },
    // a hood over the head, open at the face
    hat(team) {
      return sculpt()
        .ball(0, 50, -0.8, 8.4, 9.6, 8, team, 2.8, (x, y, z) => y > 42 && (z < 1 || y > 53 && z < 6 || Math.abs(x + 0.5) > 6.6 && z < 3))
        .ball(0, 57, -5, 3.6, 3.4, 4, tone(team, 0.85), 2);
    },
  },
  townswoman: {
    hair: 0xc07a34, hair2: 0x9c5f27, trousers: 0x5b5560, cuff: 0x6b4a32, shirt: BLOUSE, sleeve: BLOUSE, beard: 'none', tilt: [0, 0, 0],
    // a bodice over a linen blouse, a long skirt and a white apron
    dress(torso, team, pelvis) {
      torso.paint((x, y) => y >= 25 && y < 34 && Math.abs(x + 0.5) < 5.6, team);
      torso.paint((x, y) => y === 25, APRON);
      for (const side of [1, -1]) torso.layer(side, (x, y) => y >= 34 && y < 39 && Math.abs(Math.abs(x + 0.5) - 3.6) < 0.9, team);
      pelvis.loft(9, 26, y => between(y, [[9, 9, 7.6], [17, 8, 6.4], [26, 6.6, 4.4]]), SKIRT, 2.4);
      pelvis.paint((x, y) => y < 11, tone(SKIRT, 0.75));
      pelvis.paint((x, y, z) => z > 1 && y >= 13 && y < 26 && Math.abs(x + 0.5) < 4, APRON);
    },
    head(head, team) {                                            // hair down the back and a braid
      head.ball(0, 45, -3.4, 6.6, 6.4, 3.8, tufted(0xc07a34, 0x9c5f27), 2.6);
      for (let i = 0; i < 4; i++) head.ball(i % 2 ? 0.6 : -0.6, 38 - i * 2.6, -6.6, 1.9 - i * 0.15, 1.6, 1.8, i % 2 ? 0x9c5f27 : 0xc07a34, 2);
      head.ball(0, 28.4, -6.6, 1.7, 0.8, 1.6, team, 2);
    },
    hat(team) {                                                   // a kerchief
      return sculpt()
        .ball(0, 54, -0.6, 7.8, 5, 7.4, team, 2.6, (x, y, z) => y >= 53)
        .loft(53, 54, () => [8, 7.6, 0, -0.6], tone(team, 0.75), 2.4)
        .ball(0, 51, -7.6, 2.4, 2.4, 2, tone(team, 0.85), 2);
    },
  },
  craftsman: {
    hair: 0x8a4b26, hair2: 0x6e3a1c, trousers: 0x50493f, cuff: 0x6b4a2b, shirt: 'team', beard: 'moustache', bald: true, tilt: [-0.03, 0, -0.08],
    // a leather apron with its straps, and a hammer at the belt
    dress(torso, team) {
      torso.paint((x, y) => y >= 25 && y < 28, 0x4a2c18);
      torso.layer(1, (x, y) => y >= 26 && y < 34 && Math.abs(x + 0.5) < 4.8, 0x6b4226);
      for (const side of [1, -1]) torso.layer(side, (x, y) => y >= (side > 0 ? 34 : 27) && y < 40 && Math.abs(Math.abs(x + 0.5) - 3.8) < 0.9, 0x4a2c18);
      torso.layer(1, (x, y) => y >= 28 && y < 30 && Math.abs(x + 0.5) < 3, 0x7d5330);
    },
    hat(team) {                                                   // a flat cap with a peak
      return sculpt()
        .loft(54, 57, y => [...between(y, [[54, 7, 6.8], [56.5, 6, 5.8]]), 0, 0], team, 2.4)
        .loft(54, 55, () => [5, 3, 0, 7], tone(team, 0.7), 2.4);
    },
  },
};
// ---------- Movement ----------
const LIFT = 2;                              // how far the work sits higher than it was shaped, since the legs grew
const THIGH = 9, SHIN = 8, HIP = 19.5 + LIFT, ANKLE = 4.5;
const mix = (a, b, k) => a + (b - a) * k;
const ease = k => k * k * (3 - 2 * k);
const window01 = (t, from, to, fade) => ease(THREE.MathUtils.clamp(Math.min(t - from, to - t) / fade, 0, 1));
const TURN = Math.PI * 2;

// Each walk is told by where the boot goes and what the rest of him does meanwhile. Lengths are in cubes.
//   rate: strides a second    onGround: share of a stride a boot is down    stride: how far it travels while down
//   lift: how high it swings  sit: how far the hips are lowered             bob, high: up and down, and when highest
const STROLL = { rate: 1.05, onGround: 0.62, stride: 12, lift: 2.4, sit: 0.55, bob: 0.4, high: 0.33, heel: 0.25, push: 0.35,
  lean: 0.02, twist: 0.07, sway: 0.35, nod: 0.02, arm: 0.3, armAt: 0, elbow: 0.16, fold: 0.2, out: 0.13 };
// how high the hips ride over one step, when the leg that has just landed stays nearly straight
const HIPS = [[0, 20.45], [0.1, 20.7], [0.3, 21.45], [0.4, 21.25]];
// walk B: a brisk stroll that lands on a nearly straight leg, its weight over the standing foot
const BASE = { ...STROLL, rate: 1.78, onGround: 0.6, stride: 15, lift: 2.7, sit: 1.6, bob: 0.6,
  lean: 0.06, twist: 0.09, arm: 0.5, elbow: 0.25, fold: 0.3, straight: true, hips: HIPS, sway: 1.1, roll: 0.085, counter: 0.055 };
// the same for longer steps: the further a foot lands, the lower the hips have to come to meet it
function hipsFor(stride, heel) {
  const low = ANKLE + Math.sin(heel) * 3 + Math.sqrt(16.83 ** 2 - (stride / 2) ** 2), high = Math.min(21.45, low + 1.1 + (stride - 15) * 0.25);
  return [[0, low + 0.15], [0.1, mix(low, high, 0.35)], [0.3, high], [0.4, mix(low, high, 0.8)]];
}
const longer = change => { const w = { ...BASE, ...change }; return { ...w, hips: hipsFor(w.stride, w.heel) }; };
// four to choose from: each steps further, rolls more off the heel and toe, swings more, and takes a little longer over it
const STEP_1 = longer({ stride: 17, rate: 1.75, heel: 0.28, push: 0.42, lift: 2.9, arm: 0.56 });
const STEP_2 = longer({ stride: 19, rate: 1.66, heel: 0.32, push: 0.48, lift: 3, arm: 0.62, lean: 0.07 });
const STEP_3 = longer({ stride: 21, rate: 1.58, heel: 0.36, push: 0.55, lift: 3.2, arm: 0.68, lean: 0.08, twist: 0.11 });
const STEP_4 = longer({ stride: 23, rate: 1.5, heel: 0.4, push: 0.62, lift: 3.4, arm: 0.75, lean: 0.09, twist: 0.12 });
const WALK = STEP_4;                  // the chosen walk
// Calm walks at AoE2's speed (3.1 game units a second) for a villager a tenth bigger. Legs this short cannot
// cover that in an easy walk with a boot always down, so each cheats in its own way.
const AOE_SPEED = 3.1, BIG = 0.88;
const CALM_BASE = { ...BASE, lean: 0.07, twist: 0.07, sway: 0.5, roll: 0.05, counter: 0.03, nod: 0.008, arm: 0.45, elbow: 0.22, fold: 0.22 };
const calm = change => {
  const w = { ...CALM_BASE, ...change };
  // the rate at which no boot slides, unless one is given
  return { ...w, speed: AOE_SPEED, ground: AOE_SPEED / BIG, rate: change.rate ?? AOE_SPEED * w.onGround / (w.stride * U * BIG) };
};
// 1: long easy steps that land on a straight leg, both boots just off the ground between them
const CALM_1 = calm({ stride: 24, onGround: 0.4, heel: 0.2, push: 0.55, lift: 3.4,
  hips: [[0, 17.1], [0.1, 19], [0.2, 20.2], [0.3, 19.6], [0.4, 18.8]] });
// 2: the fewest steps: he floats a little longer and swings his legs through higher
const CALM_2 = calm({ stride: 22, onGround: 0.34, heel: 0.2, push: 0.5, lift: 4.6, arm: 0.55,
  hips: [[0, 17.9], [0.1, 19.4], [0.2, 20.1], [0.34, 20.6], [0.42, 20]] });
// 3: a true walk, a boot always down, at an easy beat; the boots slide a little to make up the speed
const CALM_3 = calm({ stride: 25, onGround: 0.52, rate: 1.8, glide: true, heel: 0.3, push: 0.55, lift: 3.2, arm: 0.55,
  hips: [[0, 17.1], [0.1, 18.4], [0.3, 19.9], [0.4, 19.2]] });
const CALM = [CALM_1, CALM_2, CALM_3];
// the chosen walk hurried up to the same speed, to judge the calm ones against
const HURRIED = { ...WALK, ground: AOE_SPEED / BIG, rate: AOE_SPEED * WALK.onGround / (WALK.stride * U * BIG) };
// a smooth curve through points that come round again every `period`
function loop(t, keys, period) {
  const n = keys.length, at = i => { const k = keys[(i + n) % n]; return [k[0] + Math.floor(i / n) * period, k[1]]; };
  t = mod(t, period);
  let i = 0;
  while (i < n - 1 && t >= keys[i + 1][0]) i++;
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const span = c[0] - b[0], u = (t - b[0]) / span, m1 = (c[1] - a[1]) / (c[0] - a[0]) * span, m2 = (d[1] - b[1]) / (d[0] - b[0]) * span;
  return (2 * u ** 3 - 3 * u ** 2 + 1) * b[1] + (u ** 3 - 2 * u ** 2 + u) * m1 + (-2 * u ** 3 + 3 * u ** 2) * c[1] + (u ** 3 - u ** 2) * m2;
}
const groundSpeed = w => w.stride * U * w.rate / w.onGround;          // how fast the floor must pass so no boot slides

// where a boot is at moment p (0 to 1) of the stride: forward of the hip, above the ground, and how far toe-down
function bootAt(w, p) {
  if (p < w.onGround) {
    const u = p / w.onGround;
    const toe = u < 0.2 ? -w.heel * (1 - (w.straight ? ease(u / 0.2) : u / 0.2)) : u > 0.65 ? w.push * ease((u - 0.65) / 0.35) : 0;
    return { z: w.stride * (0.5 - u), y: 0, toe };
  }
  const q = (p - w.onGround) / (1 - w.onGround);
  return { z: w.stride * (ease(q) - 0.5), y: w.lift * Math.sin(Math.PI * q ** 0.8), toe: mix(w.push, -w.heel, ease(Math.min(1, q * 1.4))) };
}
// the hip and knee angles that put the ankle at (z forward, y down) from the hip
function reachFor(z, y) {
  const d = THREE.MathUtils.clamp(Math.hypot(z, y), 3, THIGH + SHIN - 0.02);
  const open = Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
  return { hip: Math.atan2(-z, -y) - open, knee };
}

// pace: 0 standing, 1 walking
function pose(f, time, p, pace, w) {
  const still = 1 - pace;
  const breath = Math.sin(time * 2), shift = Math.sin(time * 0.6);
  const slot = Math.floor(time / 3), k = ease(Math.min(1, (time / 3 - slot) * 3.5));
  const gaze = n => (hash(n, 3) < 0.4 ? 0 : (hash(n, 5) - 0.5) * 1.2);
  const look = mix(gaze(slot - 1), gaze(slot), k);
  const tip = window01(time % 9, 5.5, 7.8, 0.55) * still;          // now and then he lifts a hand to his hat

  // hips: lowered, and up and down twice a stride
  const rise = w.straight ? loop(p, w.hips, 0.5) - HIP : Math.cos(2 * TURN * (p - w.high)) * w.bob - w.sit;
  const over = Math.cos(TURN * (p - w.onGround / 2));                 // 1: all the weight on the first leg
  let settle = 0;
  f.legs.forEach((leg, i) => {
    const side = i ? -1 : 1;
    const bent = Math.max(0, side * shift) * 0.16;                    // standing, the leg without the weight bends a little
    const boot = bootAt(w, (p + i * 0.5) % 1);
    // the ankle comes up when the boot tips onto its toe or its heel
    const ankle = ANKLE + boot.y + Math.max(0, Math.sin(boot.toe)) * 4.5 + Math.max(0, -Math.sin(boot.toe)) * 3;
    const { hip, knee } = reachFor(boot.z, ankle - (HIP + rise));
    // with the hips swung over one foot, the legs lean back the other way so the boots stay where they are
    const lean = w.roll ? Math.asin(over * w.sway / Math.max(8, HIP + rise - ankle)) * pace : 0;
    leg.hip.rotation.order = w.roll ? 'ZXY' : 'XYZ';
    leg.hip.rotation.set(mix(-bent, hip, pace), (i ? 1 : -1) * 0.12 * still, (i ? 1 : -1) * 0.035 * still + lean);
    leg.ankle.rotation.z = -lean;
    leg.knee.rotation.x = mix(bent * 2, knee, pace);
    leg.ankle.rotation.x = mix(-bent, boot.toe - hip - knee, pace);
    settle = Math.min(settle, THIGH * Math.cos(bent) + SHIN * Math.cos(bent) - THIGH - SHIN);
  });
  const stride = Math.cos(TURN * p), weight = Math.cos(TURN * (p - w.onGround / 2));
  f.body.position.set((shift * 0.55 * still - weight * w.sway * pace) * U, mix(settle, rise, pace) * U, 0);
  const dip = over * (w.roll ?? 0) * pace, tilt = over * (w.counter ?? 0) * pace;      // the free hip drops, the shoulders answer
  f.pelvis.rotation.set(0, stride * w.twist * 0.6 * pace, shift * 0.025 * still - dip);

  f.spine.position.y = (24 + breath * 0.22 * still) * U;
  f.spine.rotation.set(w.lean * pace, -stride * w.twist * pace, -shift * 0.03 * still + (w.counter ? tilt : weight * w.sway * 0.05 * pace));
  const after = Math.cos(2 * TURN * (p - w.high - 0.1));              // the head follows a beat behind
  f.head.position.y = (41 - 24 - after * w.bob * 0.2 * pace) * U;
  f.head.rotation.set(
    mix(Math.sin(time * 0.8) * 0.035 + tip * 0.16, after * w.nod - w.lean * 0.7, pace),
    mix(look * (1 - tip), stride * w.twist * 0.7, pace),
    shift * 0.035 * still - tilt * 0.8);                             // the head stays level
  f.hat.rotation.set(...f.tilt);                                     // it stays put
  f.arms.forEach(({ side, shoulder, elbow }) => {
    const swing = -side * Math.cos(TURN * (p - 0.04)), lift = side < 0 ? tip : 0;      // 1: this arm is back
    shoulder.rotation.x = mix(mix(Math.sin(time + side) * 0.04, w.armAt + swing * w.arm, pace), -1.75, lift);
    shoulder.rotation.z = side * mix(mix(0.13 + breath * 0.025, w.out, pace), 0.42, lift);
    elbow.rotation.x = mix(mix(-0.16 - breath * 0.04, -w.elbow - Math.max(0, -swing) * w.fold, pace), -1.55, lift);
    elbow.rotation.z = -side * 0.35 * lift;
  });
  f.eyes.scale.y = time % 3.6 < 0.13 ? 0.12 : 1;
}

// ---------- Work: tools, what he works on, and the hands that hold them ----------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X_AXIS = V(1, 0, 0);
// the turn of a limb that points along `dir`, its hinge along `hinge`
function limb(dir, hinge) {
  const y = dir.clone().normalize().negate();
  const x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
}
// bend an arm so that its hand is at `target` (cubes, seen from the waist); gives back how far short it falls
function reachArm(arm, target) {
  const s = arm.side, shoulder = V(s * 7, 9, 0), upper = V(s * 0.5, -6, 0), fore = V(0, -10, 0.4);
  const a = upper.length(), b = fore.length();
  const to = target.clone().sub(shoulder), far = to.length();
  const d = THREE.MathUtils.clamp(far, b - a + 0.2, a + b - 0.02);
  to.normalize();
  const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const pole = V(s, -0.5, -0.7);                                       // elbows point out, down and back
  pole.addScaledVector(to, -pole.dot(to)).normalize();
  const u = to.clone().multiplyScalar(cos).addScaledVector(pole, Math.sqrt(1 - cos * cos));
  const f = to.clone().multiplyScalar(d).addScaledVector(u, -a);
  const hinge = u.clone().cross(f).negate();
  const q1 = limb(u, hinge).multiply(limb(upper, X_AXIS).invert());
  const q2 = limb(f, hinge).multiply(limb(fore, X_AXIS).invert());
  arm.shoulder.quaternion.copy(q1);
  arm.elbow.quaternion.copy(q1.clone().invert().multiply(q2));
  return Math.max(0, far - a - b);
}

// a value that moves through stops [when, ...numbers]; `hits` are the stops reached by speeding up
function track(t, stops, hits = []) {
  let i = 0;
  while (i < stops.length - 2 && t >= stops[i + 1][0]) i++;
  const a = stops[i], b = stops[i + 1];
  let k = THREE.MathUtils.clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  k = hits.includes(i + 1) ? k ** 2.4 : ease(k);
  return a.slice(1).map((n, j) => mix(n, b[j + 1], k));
}

// a sculpted thing, placed by the point it stands on (in cubes)
function thing(parent, shape, pivot = [0, 0, 0]) {
  const holder = new THREE.Group();
  holder.position.set(pivot[0] * U, pivot[1] * U, pivot[2] * U);
  holder.add(meshOf(shape.cells, pivot));
  parent.add(holder);
  return holder;
}

const WOOD1 = 0x8a5a2b, BARK = 0x6b4424, BARK2 = 0x57361c, CUT = 0xe3bd82, IRON = 0x8d97a5, EDGE = 0xd5dde8;
const ROCK1 = 0x8f8b82, ROCK2 = 0x77736b, ORE = 0xf2c230, LEAF = 0x4f8a2f, LEAF2 = 0x3d7226;
const EAR = 0xf0cf62, STALK = 0xc9a23f, FLUFF = 0xfbfaf2, STEM = 0x6e4a2a;

function axeShape() {
  return sculpt()
    .box(-1, 1, -1, 16, -1, 1, WOOD1)
    .box(-1, 1, 11, 16, 1, 4, IRON)
    .box(-1, 1, 10, 17, 4, 5, EDGE)
    .box(-1, 1, 12, 15, -3, -1, IRON);
}
function pickShape() {
  const s = sculpt().box(-1, 1, -1, 16, -1, 1, WOOD1);
  for (let z = -7; z < 7; z++) {
    const drop = Math.max(0, Math.floor((Math.abs(z + 0.5) - 2) / 1.6));
    s.box(-1, 1, 14 - drop, 17 - drop - (Math.abs(z + 0.5) > 5 ? 1 : 0), z, z + 1, Math.abs(z + 0.5) > 4.5 ? EDGE : IRON);
  }
  return s;
}
function sickleShape() {
  const s = sculpt().box(-1, 1, -2, 3, -1, 1, WOOD1);
  for (let t = 0; t <= 1; t += 0.02) {
    const turn = t * Math.PI * 1.15;                       // a half moon: out, over and back
    const y = Math.floor(3 + Math.sin(turn) * 1.2 + t * 6), z = Math.floor(Math.sin(turn) * 5 - t * 1.5);
    s.box(0, 1, y, y + 2, z, z + 1, t > 0.3 ? EDGE : IRON);
  }
  return s;
}
function treeShape() {
  const s = sculpt();
  const bark = (x, y, z) => hash(x * 2 + z * 7, Math.floor((y + x) / 4), 31) < 0.4 ? BARK2 : BARK;
  s.loft(0, 46, y => [...between(y, [[0, 8, 8], [4, 6, 6], [46, 5, 5]]), 7, 22], bark, 2.4);
  // the notch he is cutting: a wedge out of the side that faces him, pale inside
  const cells = s.cells;
  for (const k of [...cells.keys()]) {
    const [x, y, z] = k.split(',').map(Number);
    const deep = 5 - Math.abs(y + 0.5 - 22);
    if (deep > 0 && x < 1 + deep) cells.delete(k);
    else if (deep > -1 && x < 2 + Math.max(0, deep)) cells.set(k, CUT);
  }
  const leaves = (x, y, z) => hash(x * 3 + Math.floor(y / 2), z * 5 + y, 37) < 0.35 ? LEAF2 : LEAF;
  s.ball(7, 50, 22, 11, 8, 11, leaves, 2.2).ball(2, 56, 20, 8, 7, 8, leaves, 2.2).ball(12, 58, 25, 8, 7, 8, leaves, 2.2);
  return s;
}
function rockShape() {
  const s = sculpt();
  const stone = (x, y, z) => hash(x + y * 3, z - y * 2, 41) < 0.09 ? ORE : hash(Math.floor(x / 3), Math.floor((y + z) / 3), 43) < 0.45 ? ROCK2 : ROCK1;
  s.ball(0, 0, 25, 11, 12, 9, stone, 2.6, (x, y) => y >= 0)
    .ball(8, 0, 29, 8, 16, 7, stone, 2.8, (x, y) => y >= 0)
    .ball(-9, 0, 28, 6, 7, 6, stone, 2.4, (x, y) => y >= 0);
  return s;
}
function stalks(spots, from, to, ears) {
  const s = sculpt();
  for (const [x, z] of spots) {
    const tall = to - (ears ? Math.floor(hash(x, z, 51) * 3) : 0);
    s.box(x, x + 1, from, tall, z, z + 1, STALK);
    if (ears) s.box(x, x + 1, tall, tall + 3, z, z + 1, EAR);
  }
  return s;
}
const scatter = (n, cx, cz, rx, rz, salt) => Array.from({ length: n }, (_, i) =>
  [Math.floor(cx + (hash(i, salt) - 0.5) * 2 * rx), Math.floor(cz + (hash(i, salt + 1) - 0.5) * 2 * rz)]);
function cottonPlant(x, y, z) {
  const s = sculpt();
  s.box(x, x + 1, 0, y - 1, z, z + 1, STEM);
  for (const [i, j] of [[1, 0], [-2, 0], [0, 1], [0, -2]]) {
    s.box(x + i, x + i + 2, y - 7, y - 6, z + j, z + j + 2, LEAF);
    s.ball(x + i + 0.5, y - 4, z + j + 0.5, 1.6, 1.4, 1.6, FLUFF, 2);
  }
  s.ball(x + 0.5, y, z + 0.5, 2.2, 2, 2.2, FLUFF, 2);
  return s;
}
// little pieces that fly off a blow
function chips(parent, colors, n) {
  return Array.from({ length: n }, (_, i) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(U * 1.4, U * 1.4, U * 1.4), new THREE.MeshLambertMaterial({ color: colors[i % colors.length] }));
    parent.add(piece);
    return piece;
  });
}
function fly(pieces, since, from, push) {
  pieces.forEach((piece, i) => {
    piece.visible = since >= 0 && since < 0.45;
    if (!piece.visible) return;
    const vx = push[0] + (hash(i, 61) - 0.5) * 22, vy = push[1] + hash(i, 62) * 18, vz = push[2] + (hash(i, 63) - 0.5) * 22;
    piece.position.set((from[0] + vx * since) * U, (from[1] + vy * since - 90 * since * since) * U, (from[2] + vz * since) * U);
    piece.rotation.set(since * 17 + i, since * 11, 0);
  });
}

// set him on his feet for work: hips sunk by `sit`, shifted, each boot `[x, z]` from under its hip
function stance(f, sit, shift, feet) {
  f.body.position.set(shift[0] * U, -sit * U, shift[1] * U);
  let short = 0;
  f.legs.forEach((leg, i) => {
    const dx = feet[i][0] - shift[0], dz = feet[i][1] - shift[1], dy = ANKLE - (HIP - sit);
    const down = Math.hypot(dx, dy);
    short = Math.max(short, Math.hypot(dz, down) - THIGH - SHIN);
    const { hip, knee } = reachFor(dz, -down);
    leg.hip.rotation.order = 'ZXY';
    leg.hip.rotation.set(hip, 0, Math.atan2(dx, -dy));
    leg.knee.rotation.x = knee;
    leg.ankle.quaternion.copy(leg.hip.quaternion.clone().multiply(leg.knee.quaternion).invert())
      .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (i ? 1 : -1) * 0.2));
  });
  return short;
}
function torso(f, lean, turn, lookDown, lookTurn) {
  f.pelvis.rotation.set(lean * 0.25, turn * 0.35, 0);
  f.spine.rotation.order = 'YXZ';                  // turn at the waist first, then bend the way he is facing
  f.spine.rotation.set(lean, turn, 0);
  f.head.rotation.order = 'YXZ';
  f.head.rotation.set(lookDown, lookTurn, 0);
  f.hat.rotation.set(...f.tilt);
  f.spine.updateMatrix();
}
// a point seen from the ground under him, as the waist sees it
const fromWaist = (f, p) => p.clone().multiplyScalar(U).applyMatrix4(f.spine.matrix.clone().invert()).divideScalar(U);
const raised = p => p.clone().setY(p.y + LIFT);
const inBody = (f, p) => raised(p).sub(f.body.position.clone().divideScalar(U));       // ground point to body point
function hold(tool, f, grip, along, face) {          // the tool's grip at `grip` (ground cubes), pointing `along`, edge toward `face`
  const y = along.clone().normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize();
  tool.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
  tool.position.copy(inBody(f, grip)).multiplyScalar(U);
  return t => inBody(f, grip.clone().addScaledVector(y, t));
}

const JOBS = [
  {
    name: 'Chop wood', period: 1.5, yaw: 1.15, mid: [3, 11],
    make(f) {
      f.tool = thing(f.body, axeShape());
      f.bits = chips(f.root, [CUT, CUT, BARK], 9);
    },
    // wound back over the right side, swung level into the side of the trunk, stuck a moment, pulled free
    pose(f, t) {
      const [phi, lift, gx, gy, gz, turn, lean, sit, sx] = track(t, [
        [0, 1.9, 0.2, -6, 24, 4, -0.65, 0.06, 1.5, -1],
        [0.26, 2.25, 0.62, -7, 28, 3, -0.82, 0.0, 1.2, -1.6],
        [0.42, 0.15, -0.06, 0, 21, 8, 0.2, 0.22, 2.4, 1.2],
        [0.58, 0.15, -0.06, 0, 21, 8, 0.2, 0.22, 2.4, 1.2],
        [0.68, 0.4, -0.02, -1, 21.5, 8, 0.08, 0.18, 2, 0.6],
        [1, 1.9, 0.2, -6, 24, 4, -0.65, 0.06, 1.5, -1],
      ], [2]);
      const short = stance(f, sit, [sx, 0.5], [[-2, -3], [1.5, 5]]);
      torso(f, lean, turn, 0.16, (0.3 - turn) * 0.7);
      const along = V(-Math.sin(phi) * Math.cos(lift), Math.sin(lift), Math.cos(phi) * Math.cos(lift));
      const at = hold(f.tool, f, V(gx, gy, gz), along, V(Math.cos(phi), 0, Math.sin(phi)));
      const miss = Math.max(reachArm(f.arms[1], fromWaist(f, at(0.5))), reachArm(f.arms[0], fromWaist(f, at(5.5))));
      const since = (t - 0.42) * this.period;
      f.tree.rotation.z = since > 0 && since < 0.3 ? -Math.sin(since * 55) * 0.022 * (1 - since / 0.3) : 0;
      fly(f.bits, since, [2, 20 + LIFT, 20], [-26, 14, -4]);
      return [short, miss];
    },
  },
  {
    name: 'Mine', period: 1.45, yaw: 1.15, mid: [0, 12],
    make(f) {
      f.tool = thing(f.body, pickShape());
      f.bits = chips(f.root, [ROCK1, ORE, ROCK2], 10);
    },
    // up over the shoulder, a breath at the top, then the whole back comes down with it
    pose(f, t) {
      const [theta, gx, gy, gz, lean, turn, sit, out] = track(t, [
        [0, 0.6, -2, 27, 10, 0.18, 0, 1.4, 0],
        [0.34, -0.7, -8, 34.5, 4, -0.08, -0.25, 0.6, -0.22],
        [0.45, -0.85, -8, 35, 3.5, -0.1, -0.28, 0.5, -0.24],
        [0.58, 1.8, -1, 23, 10, 0.4, 0.06, 2.8, 0],
        [0.72, 1.8, -1, 23, 10, 0.4, 0.06, 2.8, 0],
        [1, 0.6, -2, 27, 10, 0.18, 0, 1.4, 0],
      ], [3]);
      const short = stance(f, sit, [0, 0], [[-2, 3], [2, -2]]);
      torso(f, lean, turn, 0.3 - lean * 0.35, -turn * 0.8);
      const along = V(out, Math.cos(theta), Math.sin(theta)).normalize();
      const at = hold(f.tool, f, V(gx, gy, gz), along, V(0, -Math.sin(theta), Math.cos(theta)));
      const miss = Math.max(reachArm(f.arms[1], fromWaist(f, at(0.5))), reachArm(f.arms[0], fromWaist(f, at(5.5))));
      const since = (t - 0.58) * this.period;
      f.rock.position.y = since > 0 && since < 0.16 ? -U * 0.6 * Math.sin(since / 0.16 * Math.PI) : 0;
      fly(f.bits, since, [-1, 11 + LIFT, 19], [-4, 20, -14]);
      return [short, miss];
    },
  },
  {
    name: 'Harvest wheat', period: 1.9, yaw: 1.0, mid: [0, 10],
    make(f) {
      f.tool = thing(f.body, sickleShape());
      f.standing = new THREE.Group();
      f.bunch = thing(f.root, stalks(scatter(22, 0, 0, 2.5, 2, 93), 7, 14, true), [0, 12, 0]);
    },
    // grab a fistful, draw the sickle through under the hand, lift it aside, reach for the next
    pose(f, t) {
      const [lx, ly, lz, rx, ry, rz, lean, turn, sit] = track(t, [
        [0, 6, 15, 10, -9, 16, 8, 0.6, -0.1, 3.2],
        [0.18, 2.5, 13, 13.5, -10, 11, 10, 0.72, -0.34, 4],
        [0.36, 2.5, 13, 13.5, -1, 10.5, 11.8, 0.74, 0.14, 4],
        [0.46, 2.5, 13.5, 13.5, -1, 10.5, 11.8, 0.72, 0.14, 4],
        [0.66, 9, 23, 8, -8, 15, 7, 0.38, 0.2, 2],
        [0.8, 12, 16, 0, -9, 15, 7, 0.4, 0.5, 2.2],
        [1, 6, 15, 10, -9, 16, 8, 0.6, -0.1, 3.2],
      ], [2]);
      const short = stance(f, sit, [0, -0.5], [[-2, -2], [2, 4]]);
      torso(f, lean, turn, 0.16, -turn * 0.5);
      const left = V(lx, ly, lz), right = V(rx, ry, rz);
      hold(f.tool, f, right, V(0.25, -0.15, 1), V(1, 0, -0.25));
      const miss = Math.max(reachArm(f.arms[1], fromWaist(f, inBody(f, left))), reachArm(f.arms[0], fromWaist(f, inBody(f, right))));
      const cut = t >= 0.36 && t < 0.82;
      f.standing.visible = !cut;
      f.standing.scale.y = t >= 0.82 ? 0.2 + 0.8 * ease((t - 0.82) / 0.18) : 1;          // the next fistful comes into reach
      f.bunch.visible = cut;
      f.bunch.position.copy(raised(left)).multiplyScalar(U);
      f.bunch.rotation.set(0.15, 0, -ease(THREE.MathUtils.clamp((t - 0.46) / 0.34, 0, 1)) * 1.3);
      return [short, miss];
    },
  },
  {
    name: 'Pick cotton', period: 1.7, yaw: 1.0, mid: [1, 9],
    make(f) {
      // the picking sack at his hip
      f.sack = thing(f.body, sculpt()
        .loft(9, 18, y => [...between(y, [[9, 3, 3], [12, 3.8, 3.8], [18, 2.8, 2.8]]), -10, 3], 0xd8c79c, 2.6)
        .loft(16, 17, () => [3.4, 3.4, -10, 3], 0xb39a6a, 2.6)
        .ball(-10, 18, 3, 2.6, 1.8, 2.6, FLUFF, 2));
      f.sack.position.y = LIFT * U;
      f.picked = [0, 1].map(() => thing(f.root, sculpt().ball(0, 0, 0, 2, 2, 2, FLUFF, 2)));
    },
    // hand over hand: one reaches and plucks while the other stows a boll in the sack
    pose(f, t) {
      const sway = Math.sin(TURN * t);
      const short = stance(f, 3, [sway * 0.5, -0.5], [[-2, -1], [2, 3]]);
      torso(f, 0.66 + Math.cos(TURN * t * 2) * 0.03, sway * 0.16, 0.14, -sway * 0.1);
      let miss = 0;
      f.arms.forEach((arm, i) => {
        const q = (t + i * 0.5) % 1;
        const boll = i ? [5, 16, 14] : [-5, 14.8, 14.4], sack = i ? [-6, 19, 8] : [-10, 20, 6];
        const [x, y, z] = track(q, [
          [0, ...sack], [0.3, ...boll], [0.38, boll[0], boll[1] - 0.8, boll[2]], [0.46, boll[0], boll[1] + 1.5, boll[2] - 1.5],
          [0.62, (boll[0] + sack[0]) / 2, boll[1] + 7, (boll[2] + sack[2]) / 2], [0.82, ...sack], [1, ...sack],
        ]);
        const hand = V(x, y, z);
        miss = Math.max(miss, reachArm(arm, fromWaist(f, inBody(f, hand))));
        f.picked[i].visible = q > 0.4 && q < 0.82;
        f.picked[i].position.copy(raised(hand)).multiplyScalar(U);
      });
      return [short, miss];
    },
  },
];

return {
  U, build, pose, WALK, CALM, groundSpeed, JOBS, LOOKS, sculpt, thing, stance, torso, reachArm, fromWaist, inBody, hold, track, chips, fly, mix, ease,
  hash, treeShape, rockShape, stalks, scatter, cottonPlant,
};
})();
