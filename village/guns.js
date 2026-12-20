'use strict';
// The guns as proposed: the game's two cannons with a few touches, one horse in shafts to pull
// them, and a mortar that two men carry between them. Lengths are in game units for the cannons
// and in the figures' little cubes for the mortar and its crew.
window.Guns = (() => {
  const P = window.People, R = window.Riders;
  const { U, sculpt, thing, torso, stance, fromWaist, reachArm, hash, ease, mix } = P;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tone = (color, by) => new THREE.Color(color).multiplyScalar(by).getHex();
  const WOOD = 0x8a6236, DEEP = 0x5c3d22, IRON = 0x3a3d42, DARKIRON = 0x222428, BRASS = 0xc89a3a, ROPE = 0xc9b184;
  const LEATHER = 0x5a3620, LEATHER2 = 0x43281a, BALL = 0x2c2e33, SIZE = 0.88;

  // ---------- Cubes, as the game shapes its guns ----------
  function cubeSolid(width, height, depth, nx, ny, nz, shade) {
    const count = [nx, ny, nz], size = [width / nx, height / ny, depth / nz], cells = new Map();
    const at = (i, n) => (i + 0.5) / n * 2 - 1;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const t = shade(at(i, nx), at(j, ny), at(k, nz));
          if (t) cells.set(`${i} ${j} ${k}`, { cube: [i, j, k], tone: t * (0.9 + 0.2 * hash(i * 7 + k, j * 11 + k, 91)) });
        }
      }
    }
    const position = [], normal = [], color = [];
    for (const { cube, tone: t } of cells.values()) {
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
            color.push(t, t, t);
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
  const tube = (w, d, across, along, rings = [], mouth = false) => cubeSolid(w, w, d, across, across, along, (x, y, z) => {
    const round = Math.hypot(x, y), ring = rings.some(at => Math.abs(z - at) < 1.2 / along);
    if (round > (ring ? 1.18 : 0.98)) return null;
    if (mouth && z > 1 - 2.5 / along && round < 0.45) return z > 1 - 1 / along ? null : 0.2;
    return ring ? 0.66 : y > 0.4 ? 1.25 : 1;
  });
  const wheelSolid = (width, radius) => cubeSolid(width + 0.04, radius * 2, radius * 2, 3, 13, 13, (x, y, z) => {
    const round = Math.hypot(y, z);
    if (round > 1.04) return null;
    if (round > 0.72) return 0.48;
    if (round < 0.3) return 0.7;
    if (Math.abs(x) > 0.4) return null;
    return Math.abs(y) < 0.1 || Math.abs(z) < 0.1 || Math.abs(Math.abs(y) - Math.abs(z)) < 0.12 ? 1.25 : null;
  });

  const lit = mesh => {
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const add = (to, w, h, d, color, x, y, z) => {
    const mesh = lit(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color })));
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };
  const solid = (to, geometry, color, x, y, z) => {
    const mesh = lit(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, vertexColors: true })));
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };
  const ball = (to, size, x, y, z, color = BALL) => solid(to, cubeSolid(size, size, size, 5, 5, 5, (a, b, c) =>
    Math.hypot(a, b, c) > 1.12 ? null : b > 0.3 ? 1.35 : 1), color, x, y, z);

  // ---------- The two cannons as they are in the game today ----------
  function carriage(type, team) {
    const root = new THREE.Group(), long = type === 'culverin';
    const radius = long ? 0.575 : 0.45, width = long ? 0.14 : 0.18;
    const wheels = (long ? [-0.55, 0.55] : [-0.65, 0.65]).map(px => {
      const wheel = solid(root, wheelSolid(width, radius), long ? 0x7a5a36 : DEEP, px, long ? 0.58 : 0.45, long ? -0.1 : 0);
      add(wheel, width + 0.14, 0.12, 0.12, IRON, 0, 0, 0);
      return wheel;
    });
    const barrels = [];
    if (!long) {
      add(root, 1.1, 0.25, 1.1, WOOD, 0, 0.55, -0.1);
      barrels.push(solid(root, tube(0.55, 1.9, 7, 21, [-0.9, -0.3, 0.35]), IRON, 0, 0.95, 0.35),
        solid(root, tube(0.68, 0.25, 8, 4, [], true), DARKIRON, 0, 0.95, 1.3));
      add(root, 0.2, 0.2, 1.1, WOOD, 0, 0.3, -0.95);
      add(root, 1.4, 0.14, 0.14, IRON, 0, 0.45, 0);
      for (const x of [-0.37, 0.37]) {
        add(root, 0.16, 0.22, 0.95, WOOD, x, 0.78, -0.08);
        add(root, 0.16, 0.14, 0.5, WOOD, x, 0.95, 0.04);
        add(root, 0.18, 0.07, 0.22, IRON, x, 1.05, 0.04);
        for (const z of [-0.45, 0.3]) add(root, 0.18, 0.26, 0.08, IRON, x, 0.77, z);
        add(root, 0.04, 0.16, 0.34, team, x * 1.24, 0.78, -0.2);
      }
      add(root, 0.36, 0.16, 0.14, DEEP, 0, 0.72, -0.62);
      add(root, 0.2, 0.2, 0.16, IRON, 0, 0.95, -0.66);
      add(root, 0.3, 0.14, 0.26, IRON, 0, 0.2, -1.42);
      add(root, 0.06, 0.06, 1.3, DEEP, 0.56, 0.72, -0.2);
      add(root, 0.13, 0.13, 0.2, ROPE, 0.56, 0.72, 0.52);
    } else {
      add(root, 0.85, 0.2, 1.2, DEEP, 0, 0.68, -0.2);
      barrels.push(solid(root, tube(0.3, 3.1, 4, 41, [-0.95]), 0x55585f, 0, 1.05, 0.75));
      for (const [i, pz] of [-0.6, 0.5, 2.2].entries()) barrels.push(solid(root, tube(0.42, 0.14, 6, 2, [], i === 2), DARKIRON, 0, 1.05, pz));
      add(root, 0.16, 0.16, 1.3, DEEP, 0, 0.3, -1.1);
      add(root, 1.18, 0.12, 0.12, IRON, 0, 0.58, -0.1);
      for (const x of [-0.29, 0.29]) {
        add(root, 0.13, 0.22, 1.05, WOOD, x, 0.86, -0.18);
        add(root, 0.13, 0.12, 0.45, WOOD, x, 1.02, -0.1);
        for (const z of [-0.6, 0.22]) add(root, 0.15, 0.24, 0.07, BRASS, x, 0.85, z);
        add(root, 0.04, 0.14, 0.4, team, x * 1.3, 0.86, -0.3);
      }
      add(root, 0.18, 0.18, 0.16, BRASS, 0, 1.05, -0.88);
      add(root, 0.1, 0.1, 0.1, BRASS, 0, 1.05, -1.0);
      add(root, 0.26, 0.12, 0.24, IRON, 0, 0.2, -1.7);
    }
    return { root, wheels, barrels, type };
  }

  // ---------- The small touches ----------
  // iron tyres with brass hubs, a brass lip at the mouth, a band in the town's colour and a little
  // pile of shot. Gives back what kicks with the barrel.
  function polish(root, wheels, type, team) {
    const long = type === 'culverin', radius = long ? 0.575 : 0.45, width = long ? 0.14 : 0.18, kicks = [];
    const tyre = cubeSolid(width + 0.08, radius * 2.08, radius * 2.08, 1, 19, 19, (x, y, z) => {
      const round = Math.hypot(y, z);
      return round > 1.03 || round < 0.86 ? null : 1;
    });
    for (const wheel of wheels) {
      solid(wheel, tyre, 0x2b2d33, 0, 0, 0);
      add(wheel, width + 0.19, 0.085, 0.085, BRASS, 0, 0, 0);
      for (let n = 0; n < 8; n++) {                                  // nail heads round the tyre
        const a = (n + 0.5) / 8 * Math.PI * 2;
        add(wheel, width + 0.1, 0.035, 0.035, 0x9aa0aa, 0, Math.sin(a) * radius * 0.95, Math.cos(a) * radius * 0.95);
      }
    }
    const y = long ? 1.05 : 0.95;
    kicks.push(solid(root, tube(long ? 0.46 : 0.74, 0.08, 9, 1, [], false), BRASS, 0, y, long ? 2.31 : 1.46));
    add(kicks[0], long ? 0.16 : 0.3, long ? 0.16 : 0.3, 0.02, 0x121316, 0, 0, 0.04);
    kicks.push(solid(root, tube(long ? 0.38 : 0.62, 0.13, 8, 1), team, 0, y, long ? 1.35 : 0.62));
    // a little pile of shot on the trail, where it can be seen from either side
    const size = long ? 0.15 : 0.17, deck = long ? 0.38 : 0.4;
    add(root, 0.24, 0.04, 0.44, DEEP, 0, deck + 0.02, -0.82);
    for (const [dz, up] of [[-0.73, 0], [-0.91, 0], [-0.82, 1]]) ball(root, size, 0, deck + 0.04 + size * (0.5 + up * 0.8), dz);
    return kicks;
  }

  // ---------- One horse to pull them ----------
  const TROT = { rate: 1.6, beats: [0, 0.5, 0.5, 0], reach: 0.46, fold: 1.25, bob: 1.1, pitch: 0.02, speed: 5 };
  function horseTeam(team, type) {
    const root = new THREE.Group(), back = type === 'culverin' ? 0.3 : 0;
    const h = R.horse({ coat: 0x8b5a2b, mane: 0x2b1b10, muzzle: 0xc49a6c, sock: 0xf4f1e6, cloth: team, team, draft: true });
    h.root.scale.setScalar(SIZE);
    h.root.rotation.y = Math.PI;                                     // the gun travels barrel to the back
    h.root.position.z = -2.5 - back;
    root.add(h.root);
    for (const side of [-1, 1]) {
      add(root, 0.07, 0.07, 1.85 + back, DEEP, side * 0.31, 0.66, -2.03 - back / 2);             // the shafts
      add(root, 0.09, 0.09, 0.09, BRASS, side * 0.31, 0.66, -2.98 - back);
    }
    add(root, 0.75, 0.08, 0.08, DEEP, 0, 0.66, -1.14);                                           // the bar across them
    add(root, 0.1, 0.1, 0.36 + back, DEEP, 0, 0.52, -1.24 - back / 2);                           // and its tie down to the trail
    add(root, 0.1, 0.3, 0.1, IRON, 0, 0.52, -1.14 - back);
    return { root, h, step: (clock, moving) => R.move(h, clock, moving ? TROT : null) };
  }

  // ---------- The mortar ----------
  // a bed of timber, a short fat barrel that tips on it, and two poles to carry it all by
  const BEDY = 9;                                                    // where the barrel turns, above the bed's foot
  function mortar(team) {
    const root = new THREE.Group(), bed = new THREE.Group();
    root.add(bed);
    const timber = (x, y, z) => hash(x + Math.floor(z / 5), y * 3, 17) < 0.3 ? DEEP : WOOD;
    const base = sculpt().box(-8, 8, 0, 5, -11, 11, timber)
      .box(-9, 9, 1, 4, -9, -7, IRON).box(-9, 9, 1, 4, 7, 9, IRON);
    for (const x of [-9, 8]) base.box(x, x + 1, 1, 4, -5, 5, team);
    for (const x of [-8, 6]) base.box(x, x + 2, 5, 11, -4, 4, timber).box(x, x + 2, 11, 12, -2, 2, IRON);
    for (const z of [-9, 7]) base.box(-12, 12, 0, 2, z, z + 2, DEEP);                 // the bars that rest on the poles
    thing(bed, base);

    const tubeShape = sculpt();
    for (let z = -7; z < 13; z++) {
      const r = z < -4 ? 5.2 : z >= 10 ? 7.2 : z === 2 || z === 3 ? 7 : 6.2;
      for (let x = -8; x < 8; x++) {
        for (let y = -8; y < 8; y++) {
          const d = Math.hypot(x + 0.5, y + 0.5);
          if (d > r || (z >= 9 && d < 4.2)) continue;
          tubeShape.set(x, y, z, z >= 11 && d < 7.3 ? BRASS : z === 2 || z === 3 ? DARKIRON : z === 8 && d < 4.2 ? 0x0e0f11
            : y > 2 ? 0x50545c : IRON);
        }
      }
    }
    tubeShape.box(-2, 2, -2, 2, -9, -7, BRASS);
    const barrel = thing(bed, tubeShape);
    barrel.position.set(0, BEDY * U, 0);
    for (const side of [-1, 1]) add(bed, U * 2, U * 3, U * 3, BRASS, side * 8.6 * U, BEDY * U, 0);       // trunnion pins

    const poles = [-1, 1].map(side => {
      const pole = add(root, U * 2.2, U * 2.2, U * 56, DEEP, side * 10.5 * U, 0, 0);
      for (const end of [-1, 1]) add(pole, U * 2.8, U * 2.8, U * 3, LEATHER, 0, 0, end * 22 * U);
      return pole;
    });
    return { root, bed, barrel, poles };
  }

  // ---------- Its two men ----------
  const cap = () => sculpt().ball(0, 52.5, 0, 6.9, 6.6, 6.9, (x, y) => y >= 57 ? LEATHER2 : LEATHER, 2.6, (x, y) => y >= 52)
    .loft(52, 54, () => [7.7, 7.6], LEATHER2, 2.8).box(-1, 1, 54, 56, 6, 8, BRASS);
  const gunner = beard => team => ({
    trousers: 0x4a4036, cuff: LEATHER, shirt: team, sleeve: tone(team, 0.62), glove: LEATHER, beard, hat: cap,
    dress(body, t, hips) {
      body.paint((x, y, z) => z > 0 && y >= 26 && y < 36 && Math.abs(x + 0.5) < 4.2, LEATHER);       // leather apron
      body.layer(1, (x, y) => y >= 26 && y < 28, LEATHER2);
      hips.layer(1, (x, y) => y >= 16 && y < 26 && Math.abs(x + 0.5) < 4.6, LEATHER);
    },
  });
  const MEN = ['moustache', 'full'];
  function crew(team) {
    return MEN.map(beard => {
      const f = P.build(team, gunner(beard)(team));
      const root = f.root;
      return { f, root };
    });
  }

  function make(team) {
    const root = new THREE.Group(), gun = mortar(team), men = crew(team);
    root.scale.setScalar(SIZE);
    root.add(gun.root);
    for (const man of men) root.add(man.root);
    // the shell in hand, the stack beside it, the match on its staff, and what the shot leaves
    const shell = () => {
      const g = new THREE.Group();
      ball(g, U * 6.4, 0, 0, 0);
      add(g, U, U * 2, U, ROPE, 0, U * 4, 0);
      return g;
    };
    const held = shell(), flying = shell(), stack = new THREE.Group();
    for (const [x, y, z] of [[0, 3, 0], [6, 3, 1], [2, 3, 6], [3, 8, 2]]) {
      const s = shell();
      s.position.set((10 + x) * U, (y + 1) * U, (19 + z) * U);
      stack.add(s);
    }
    add(stack, U * 12, U, U * 12, DEEP, 13.5 * U, U * 0.5, 22 * U);                 // the board under them
    const match = new THREE.Group();
    add(match, U * 1.4, U * 1.4, U * 22, DEEP, 0, 0, U * 7);
    const ember = add(match, U * 2.4, U * 2.4, U * 2.4, 0xff8a1f, 0, 0, U * 18.5);
    const flash = thing(root, sculpt().ball(0, 0, 0, 7, 7, 7, 0xfff1a8, 2).ball(0, 0, 6, 4.5, 4.5, 8, 0xffa531, 2));
    const smoke = Array.from({ length: 24 }, (_, i) => {
      const puff = new THREE.Mesh(new THREE.BoxGeometry(U * 4, U * 4, U * 4), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xd9d6cf : 0xb2afa9, transparent: true }));
      root.add(puff);
      return puff;
    });
    root.add(held, flying, stack, match);
    const it = { root, gun, men, held, flying, stack, match, ember, flash, smoke };
    still(it);
    return it;
  }

  const straighten = f => {
    for (const { hip, knee, ankle } of f.legs) for (const joint of [hip, knee, ankle]) joint.rotation.set(0, 0, 0, 'XYZ');
    for (const { shoulder, elbow } of f.arms) for (const joint of [shoulder, elbow]) joint.rotation.set(0, 0, 0, 'XYZ');
    for (const joint of [f.spine, f.head, f.pelvis]) joint.rotation.set(0, 0, 0, 'XYZ');
  };
  const still = it => {
    it.held.visible = it.flying.visible = it.flash.visible = false;
    for (const puff of it.smoke) puff.visible = false;
  };
  // a point of the mortar's ground (cubes) as this man's body sees it, and his hand put there
  const reach = (man, i, x, y, z) => {
    const { f, root } = man;
    const p = V(x, y, z).sub(root.position.clone().divideScalar(U)).applyAxisAngle(V(0, 1, 0), -root.rotation.y)
      .sub(f.body.position.clone().divideScalar(U));
    return reachArm(f.arms[i], fromWaist(f, p));
  };

  // carried between them: they walk in step, one ahead and one behind, and it rides on the poles
  function march(it, clock, moving) {
    still(it);
    const { gun, men } = it, stride = P.CALM[2];
    let low = 0;
    men.forEach((man, i) => {
      const { f, root } = man;
      straighten(f);
      root.position.set(0, 0, (i ? -22 : 22) * U);
      root.rotation.y = 0;
      P.pose(f, clock + i, moving ? (clock * stride.rate) % 1 : 0, moving ? 1 : 0, moving ? stride : P.WALK);
      f.spine.updateMatrix();
      low += f.body.position.y / U / 2;
    });
    const y = 22.5 + low;
    men.forEach(man => {
      for (const i of [0, 1]) reach(man, i, (i ? 10.5 : -10.5), y, man.root.position.z / U);
      man.f.eyes.scale.y = clock % 3.6 < 0.13 ? 0.12 : 1;
    });
    gun.poles.forEach(pole => { pole.position.y = y * U; });
    gun.bed.position.set(0, (y - 0.9) * U, 0);
    gun.barrel.rotation.x = -0.22;
    it.stack.visible = it.match.visible = false;
  }

  // set down and at work: one brings a shell to the mouth, the other puts the match to it
  const SHOT = 0.66;
  // `bare`: the game flies its own shell and makes its own smoke
  function fire(it, clock, period = 4, waiting = false, bare = false) {
    still(it);
    const { gun, men, held, flying, match, flash, smoke } = it, t = waiting ? 0 : (clock % period) / period;
    const since = (t - SHOT) * period, kick = !waiting && since > 0 ? Math.exp(-since * 7) : 0;
    const tip = 0.88;
    gun.poles.forEach(pole => { pole.position.y = 1.1 * U; });
    gun.poles[0].position.x = -15 * U;
    gun.poles[1].position.x = -19 * U;
    gun.bed.position.set(0, -kick * 1.2 * U, -kick * 1.5 * U);
    gun.barrel.rotation.x = -tip + kick * 0.16;
    const mouth = V(0, BEDY + Math.sin(tip) * 13, Math.cos(tip) * 13);
    it.stack.visible = true;

    const [loader, firer] = men;
    for (const man of men) straighten(man.f);
    loader.root.position.set(17 * U, 0, 9 * U);
    loader.root.rotation.y = -Math.PI / 2;
    firer.root.position.set(-13 * U, 0, -14 * U);
    firer.root.rotation.y = Math.PI / 4;

    // the loader: down for a shell, up with it to the mouth, in it goes, and he leans away
    const stoop = waiting ? 0 : t < 0.22 ? ease(Math.min(1, t / 0.16)) : t < 0.36 ? 1 - ease((t - 0.22) / 0.14) : 0;
    const give = waiting ? 0 : t < 0.3 ? 0 : t < 0.48 ? ease((t - 0.3) / 0.18) : t < 0.58 ? 1 - ease((t - 0.48) / 0.1) : 0;
    const flinch = waiting || t < 0.56 ? 0 : t < 0.68 ? ease((t - 0.56) / 0.1) : t < 0.86 ? 1 : 1 - ease((t - 0.86) / 0.14);
    stance(loader.f, stoop * 6, [0, -flinch * 2], [[-4, 0], [4, 1]]);
    torso(loader.f, stoop * 0.75 + give * 0.3 - flinch * 0.16, stoop * 0.85 - flinch * 0.2, 0.1 + stoop * 0.2, flinch * 0.5);
    const carry = V(8, 25, 9), pile = V(13, 10, 20), into = V(mouth.x, mouth.y + 2, mouth.z);
    const at = carry.clone().lerp(pile, stoop).lerp(into, give);
    const holding = !waiting && t > 0.19 && t < 0.49;
    if (holding) {
      held.visible = true;
      held.position.copy(at).multiplyScalar(U);
    }
    if (flinch > 0.3) for (const i of [0, 1]) reach(loader, i, 14, 44 - 1, 9 + (i ? 7 : -7));     // hands to his ears
    else if (stoop || give || holding) for (const i of [0, 1]) reach(loader, i, at.x + 1, at.y, at.z + (i ? 3 : -3));
    else for (const i of [0, 1]) reach(loader, i, 14, 24, 9 + (i ? 8 : -8));

    // the firer: holds the match up, lowers it to the breech, then turns from the noise
    const light = waiting ? 0 : t < 0.5 ? 0 : t < 0.63 ? ease((t - 0.5) / 0.13) : t < 0.72 ? 1 - ease((t - 0.63) / 0.09) : 0;
    stance(firer.f, light * 3, [0, 0], [[-4.5, -2], [4.5, 3]]);
    torso(firer.f, light * 0.45 - kick * 0.2, light * 0.2, light * 0.2, flinch * -0.6);
    const grip = V(-13, 25, -8).lerp(V(-7, 17, -8), light), tipAt = V(-9, 40, -6).lerp(V(0, 16, -5), light);
    const along = tipAt.clone().sub(grip).normalize();
    match.visible = true;
    match.position.copy(grip).multiplyScalar(U);
    match.quaternion.setFromUnitVectors(V(0, 0, 1), along);
    reach(firer, 0, grip.x, grip.y, grip.z);
    reach(firer, 1, grip.x + along.x * 6, grip.y + along.y * 6, grip.z + along.z * 6);
    it.ember.scale.setScalar(0.8 + 0.35 * Math.abs(Math.sin(clock * 11)));
    for (const man of men) man.f.eyes.scale.y = flinch > 0.3 ? 0.12 : clock % 3.6 < 0.13 ? 0.12 : 1;

    if (waiting || since < 0) return;
    if (since < 0.09) {
      flash.visible = true;
      flash.position.copy(mouth).multiplyScalar(U);
      flash.rotation.x = -tip;
      flash.scale.setScalar(1 + since * 6);
    }
    if (bare) return;
    const out = V(0, Math.sin(tip), Math.cos(tip));
    if (since < 0.55) {                                                // the shell, away and up
      flying.visible = true;
      flying.position.copy(mouth).addScaledVector(out, since * 150).add(V(0, -since * since * 40, 0)).multiplyScalar(U);
    }
    if (since < 1.3) {
      const k = since / 1.3;
      smoke.forEach((puff, i) => {
        const a = hash(i, 3, 7) - 0.5, b = hash(i, 5, 9) - 0.5, far = hash(i, 8, 2);
        puff.visible = true;
        puff.position.copy(mouth).addScaledVector(out, (3 + far * 22) * ease(Math.min(1, k * 2)))
          .add(V(a * 22 * k, b * 16 * k + k * k * 10, a * b * 20 * k)).multiplyScalar(U);
        puff.scale.setScalar(mix(0.7, 2.4, k));
        puff.material.opacity = 0.85 * (1 - k);
      });
    }
  }

  return { carriage, polish, horseTeam, TROT, mortar: { make, march, fire, SHOT }, SIZE };
})();
