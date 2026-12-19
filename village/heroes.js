'use strict';
// Design attempts for the scout (on the riders' horse), the Discoverer (on the townsfolk's body) and
// the war giant (a body of his own, in bigger cubes). Lengths are in the little cubes.
window.Heroes = (() => {
  const P = window.People, F = window.Fighters, R = window.Riders;
  const { U, sculpt, thing, torso, stance, track, hash } = P;
  const { place, hand } = F.grip;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tone = (color, by) => new THREE.Color(color).multiplyScalar(by).getHex();
  const speckle = (a, b, share = 0.4) => (x, y, z) => hash(x * 3 + Math.floor(y / 2), z * 5 + y, 29) < share ? b : a;
  const TURN = Math.PI * 2;
  const IRON = 0x8d97a5, EDGE = 0xd5dde8, STEEL = 0x6c737e, GOLD = 0xf2c545, BRASS = 0xc99a3b;
  const WOOD = 0x8a5a2b, WOOD2 = 0x6b4226, LEATHER = 0x5a3620, LEATHER2 = 0x43281a, TAN = 0x8a6238, LINEN = 0xe9dfc2;
  const WHITE = 0xf4f1e6, BLACK = 0x2a2a32, RED = 0xd23b3b, DARK = 0x2b1b10, BONE = 0xf4ead0;

  // a thing in the hand: its grip at the origin, +y along it
  const prop = (parent, shape) => {
    const group = new THREE.Group();
    thing(group, shape);
    parent.add(group);
    return group;
  };
  const belt = (body, color = LEATHER, buckle = GOLD) => {
    body.paint((x, y) => y >= 26 && y < 28, color);
    for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 28, color);
    body.layer(1, (x, y) => y === 26 && Math.abs(x + 0.5) < 1.6, buckle);
  };
  const strap = (body, color = LEATHER) => body.layer(1, (x, y) => y >= 27 && y < 38 && Math.abs(x + 0.5 - (y - 32.5) * 0.9) < 1, color);
  // cloth hung from the shoulders down the back; it lifts when he hurries
  const cloak = (f, color, long = 24) => {
    const s = sculpt().loft(13 - long, 13, y => [5.4 + (13 - y) * 0.12, 1.5, 0, -6], (x, y) => y < 15 - long ? tone(color, 0.7) : color, 4);
    f.cloak = thing(f.spine, s, [0, 13, -5]);
  };

  const spyglass = () => sculpt().box(-1, 1, -3, 2, 1, 4, BRASS).box(-1, 1, 2, 7, 1, 3, BLACK).box(-2, 2, 7, 9, 0, 4, BRASS).box(-1, 1, -4, -3, 1, 3, DARK);
  const horn = () => {
    const s = sculpt();
    for (let i = 0; i < 12; i++) s.box(-1, 1, i - 3, i - 2, Math.round((i - 6) ** 2 * 0.12), Math.round((i - 6) ** 2 * 0.12) + 2 + Math.floor(i / 4), i % 5 === 4 ? GOLD : BRASS);
    return s.box(-3, 3, 9, 11, 3, 9, GOLD).box(-2, 2, 10, 11, 4, 8, DARK);
  };

  // ---------- Scouts ----------
  const SCOUTS = [
    { name: 'Outrider', note: 'the game\'s scout', arms: 'knife', gear: spyglass, special: 'spy',
      horse: team => ({ coat: 0xd8c9a0, mane: 0x8a7a52, muzzle: 0x8a6a58, sock: WHITE, cloth: 0x6f8a52, trim: team }),
      look: team => ({
        hair: 0x6b3f1d, hair2: 0x4a2a12, trousers: 0x5a4a34, cuff: LEATHER, shirt: 0x6f8a52, sleeve: 0x6f8a52, glove: LEATHER, beard: 'none',
        hat: () => sculpt().loft(54, 58, y => [7.6 - (y - 54) * 0.5, 7.4 - (y - 54) * 0.5], 0x6b4a2b, 2.6).loft(54, 55, () => [8, 9, 0, 0.8], 0x4a3018, 2.4)
          .box(6, 8, 56, 63, -3, -1, RED).box(6, 8, 61, 67, -5, -3, RED),
        dress(body) { strap(body); belt(body); body.loft(37, 40, () => [4.4, 4], team, 2.4); },
      }),
      extra(f) { cloak(f, 0x56703f); },
      load(h) { thing(h.body, sculpt().loft(18, 27, () => [2.4, 3.6, -9, -12], 0xc08a45, 2.6).loft(25, 28, () => [2.8, 4, -9, -12], 0x8a6236, 2.6).box(-12, -11, 22, 24, -13, -11, GOLD)); },
    },
    { name: 'Pathfinder', note: '', arms: 'hatchet', special: 'point',
      horse: team => ({ coat: (x, y, z) => hash(Math.floor(x / 5), Math.floor((y + z) / 6), 4) < 0.45 ? 0xf1ebdd : 0x7a4a26, mane: 0x2b1b10, muzzle: 0x3d2c1e, sock: 0xf1ebdd, cloth: 0x8a5538, trim: team }),
      look: team => ({
        hair: 0x3a2414, hair2: 0x2c1b0f, trousers: 0x8a6238, cuff: LEATHER, shirt: 0xb08850, sleeve: 0xb08850, glove: LEATHER,
        hat: () => {
          const fur = speckle(0x6b4a2b, 0x4a3018, 0.5);
          const s = sculpt().loft(53, 56, () => [8, 7.8], fur, 2.6).ball(0, 56, 0, 6.6, 4, 6.4, fur, 2.4, (x, y) => y >= 55);
          for (let i = 0; i < 9; i++) s.box(3, 6, 53 - i * 2, 55 - i * 2, -10, -7, i % 2 ? 0x2b1b10 : 0x9a7a55);
          return s;
        },
        dress(body, t, hips) {
          body.paint((x, y) => y === 33 && (x & 1) === 0, 0x6d4a2c);
          body.layer(1, (x, y) => y === 32 && (x & 1) === 0, 0x8a6238);
          belt(body, team, BONE);
          hips.loft(19, 25, () => [7.2, 4.8], (x, y, z) => y === 19 && (x + z) % 2 ? 0x6d4a2c : 0xb08850, 2.6);
        },
      }),
      extra(f) { thing(f.spine, sculpt().loft(-1, 18, () => [2, 2, -3, -7], LEATHER, 2.4).loft(17, 19, () => [2.4, 2.4, -3, -7], TAN, 2.4).box(-4, -2, 19, 22, -8, -6, LINEN)); },
      load(h) { thing(h.body, sculpt().loft(28, 33, () => [8.5, 2.6, 0, -11], speckle(0x7d7468, 0x6a6258), 2.4).box(-3, -2, 28, 33, -14, -8, LEATHER).box(2, 3, 28, 33, -14, -8, LEATHER)); },
    },
    { name: 'Herald', note: '', arms: 'knife', gear: horn, special: 'horn',
      horse: team => ({ coat: 0x3a2b26, mane: 0x17100d, muzzle: 0x2a201c, sock: WHITE, cloth: team, trim: WHITE }),
      look: team => ({
        hair: 0xc78a3a, hair2: 0x9c6a2a, trousers: WHITE, cuff: BLACK, shirt: team, sleeve: team, glove: WHITE, beard: 'moustache',
        hat: () => sculpt().loft(55, 56, () => [11, 10.4], BLACK, 2.2).loft(56, 60, () => [6.8, 6.6], BLACK, 2.6).loft(56, 57, () => [7, 6.8], team, 2.6)
          .ball(-6, 61, -3, 2, 3, 5, WHITE, 2).ball(-6, 63, -8, 1.8, 2.4, 3.6, team, 2),
        dress(body, t, hips) {
          body.layer(1, (x, y) => y >= 28 && y < 39 && Math.abs(x + 0.5) < 0.9, WHITE);
          for (let y = 30; y < 38; y += 3) body.layer(1, (x, iy) => iy === y && Math.abs(Math.abs(x + 0.5) - 2) < 0.6, GOLD);
          body.loft(38, 41, () => [4.2, 3.8], WHITE, 2.4);
          belt(body);
          hips.loft(18, 25, y => [7.4 - (y - 18) * 0.06, 5.2], (x, y) => y === 18 ? WHITE : team, 2.6);
        },
      }),
    },
  ];

  function scout(design, team) {
    const r = R.make(design, team);
    design.load?.(r.h);
    if (design.gear) r.gear = prop(r.f.body, design.gear());
    return { ...r, design };
  }
  // what: 'Idle', 'Walk', 'Run', 'Attack' or 'Special'
  function scoutAct(v, clock, what) {
    const { f, design } = v;
    const pace = what === 'Walk' ? 'walk' : what === 'Run' ? 'gallop' : null;
    if (what === 'Attack') R.strike(v, clock);
    else R.ride(v, clock, pace);
    const gait = R.GAITS[pace], swing = gait ? Math.sin(clock * gait.rate * TURN) : 0;
    let at = what === 'Attack' ? V(5, 29, 11) : V(5, 28 + swing * 0.5, 11 + swing), along = V(0, 0.25, 1);
    if (what === 'Special') {
      // up with it, a long look about, and down again
      const t = (clock / 5) % 1;
      const [k, turn] = track(t, [[0, 0, 0], [0.14, 1, -0.3], [0.45, 1, 0.45], [0.66, 1, -0.45], [0.82, 1, 0], [0.95, 0, 0], [1, 0, 0]]);
      const to = { spy: V(5, 46, 10), point: V(7.5, 40, 14), horn: V(2.5, 43, 10) }[design.special];
      torso(f, design.special === 'horn' ? -0.08 * k : 0.012, turn * k, design.special === 'horn' ? -0.3 * k : 0, design.special === 'point' ? -turn * 0.3 : 0);
      f.spine.updateMatrix();
      at = at.lerp(to, k).applyAxisAngle(V(0, 1, 0), turn * k);
      along = along.lerp(design.special === 'horn' ? V(0, 0.45, 1) : V(0, 0, 1), k).applyAxisAngle(V(0, 1, 0), turn * k);
      v.short = hand(f, 1, at);
      R.rein(v, V(1, 30, 8));
    }
    if (v.gear) place(v.gear, at, along, V(0, 1, 0));
    if (f.cloak) f.cloak.rotation.x = pace === 'gallop' ? 0.45 + Math.sin(clock * 11) * 0.1 : pace ? 0.12 : 0.03;
    return what === 'Special' ? v.short : 0;
  }

  // ---------- Discoverers ----------
  const rolled = (body, color) => body.loft(1, 14, () => [4.6, 2.4, 0, -7.4], color, 2.6);
  const staffShaft = () => sculpt().box(-1, 1, -26, 30, -1, 1, WOOD).box(-1, 1, -27, -26, -1, 1, STEEL).box(-1, 1, -2, 4, -1, 1, LEATHER);
  const pistol = () => sculpt().box(-1, 1, -1, 9, -1, 1, 0x3a3d42).box(-1, 1, -2, 5, 1, 2, WOOD).box(-1, 1, -3, 0, 1, 5, WOOD2)
    .box(-1, 1, 8, 9, -1, 1, GOLD).box(-1, 1, 1, 3, 2, 3, GOLD).box(-1, 1, -2, -1, -2, 0, STEEL);

  const EXPLORERS = [
    { name: 'Explorer', note: 'the game\'s Discoverer', special: 'map',
      staff: team => staffShaft().box(-1, 1, 30, 34, -1, 1, GOLD).box(0, 1, 20, 29, -10, -1, team).box(0, 1, 22, 27, -13, -10, team),
      look: team => ({
        hair: 0x6b3f1d, hair2: 0x4a2a12, trousers: 0x6b5236, cuff: LEATHER, shirt: 0xd9c08a, sleeve: 0xd9c08a, glove: LEATHER, beard: 'moustache',
        hat: () => sculpt().loft(54, 55, () => [11, 11.6], 0xcdb27a, 2.2).ball(0, 55, 0, 7.6, 7, 7.4, 0xd9c08a, 2.3, (x, y) => y >= 55)
          .loft(55, 57, () => [7.8, 7.6], GOLD, 2.3).box(-1, 1, 61, 63, -1, 1, 0xcdb27a),
        dress(body) {
          strap(body, 0x6b4a2b);
          belt(body);
          body.loft(37, 40, () => [4.6, 4.2], RED, 2.4);
          body.layer(1, (x, y) => y >= 32 && y < 38 && x >= 0 && x < 2, RED);
          body.layer(1, (x, y) => y >= 25 && y < 28 && x >= -5 && x < -2, GOLD);       // the compass
        },
      }),
      extra(f, team) {
        cloak(f, team, 26);
        thing(f.spine, rolled(sculpt(), 0x6b4a2b).loft(14, 18, () => [6.4, 2.6, 0, -7.4], 0x8a5a2b, 2.2).box(-5, -4, 13, 19, -10, -5, LEATHER2).box(4, 5, 13, 19, -10, -5, LEATHER2));
      },
    },
    { name: 'Navigator', note: '', special: 'spy', gear: spyglass,
      staff: () => staffShaft().ball(0, 34, 0, 1.6, 5, 5, BRASS, 2, (x, y, z) => Math.hypot(y + 0.5 - 34, z + 0.5) > 2.6).box(-1, 1, 31, 38, 0, 1, GOLD),
      look: team => ({
        hair: 0x9a958c, hair2: 0x77726a, trousers: 0xd9d2bd, cuff: BLACK, shirt: team, sleeve: team, glove: WHITE,
        hat: () => sculpt().loft(54, 56, () => [10.4, 10], (x, y, z) => Math.hypot(x, z) > 8.4 ? GOLD : BLACK, 2)
          .loft(56, 60, () => [7, 6.8], BLACK, 2.4).box(-9, -6, 56, 60, -6, 3, BLACK).box(6, 9, 56, 60, -6, 3, BLACK).box(-6, 6, 56, 60, 6, 8, BLACK)
          .box(-1, 1, 57, 59, 8, 9, GOLD),
        dress(body, t, hips) {
          for (let y = 29; y < 37; y += 3) body.layer(1, (x, iy) => iy === y && Math.abs(Math.abs(x + 0.5) - 2.5) < 0.6, GOLD);
          body.layer(1, (x, y) => y >= 33 && y < 39 && Math.abs(x + 0.5) < 1.8, WHITE);
          body.loft(38, 41, () => [4.2, 3.8], WHITE, 2.4);
          belt(body);
          hips.loft(14, 25, y => [8.2 - (y - 14) * 0.09, 6 - (y - 14) * 0.07], (x, y, z) => y === 14 ? GOLD : z > 2 && Math.abs(x + 0.5) < 3 ? 0xd9d2bd : team, 2.6);
        },
      }),
      extra(f) {
        thing(f.spine, sculpt().loft(-2, 19, () => [2.4, 2.4, 3, -7], LEATHER, 2.4).loft(17, 19, () => [2.8, 2.8, 3, -7], BRASS, 2.4).box(2, 4, 19, 23, -8, -6, LINEN));
        thing(f.spine, sculpt().ball(7.4, 0, 2, 1.4, 3, 3, BRASS, 2, (x, y, z) => Math.hypot(y + 0.5, z - 1.5) > 1.2).box(7, 8, 2, 4, 2, 3, GOLD));
      },
    },
    { name: 'Mountaineer', note: '', special: 'lantern', lamp: true,
      staff: () => staffShaft().box(-1, 1, 29, 31, -1, 9, STEEL).box(-1, 1, 27, 29, 6, 8, STEEL)
        .box(-3, 3, 26, 27, 4, 10, STEEL).box(-3, 3, 18, 20, 4, 10, STEEL).box(-3, -2, 20, 26, 4, 5, STEEL).box(2, 3, 20, 26, 4, 5, STEEL)
        .box(-3, -2, 20, 26, 9, 10, STEEL).box(2, 3, 20, 26, 9, 10, STEEL),
      look: team => ({
        hair: 0x3a2414, hair2: 0x2c1b0f, trousers: 0x3d4450, cuff: 0x6b4a32, shirt: 0x7a5434, sleeve: 0x7a5434, glove: LEATHER2,
        hat: () => sculpt().ball(0, 54, 0, 8, 8, 7.8, 0x6b4a2b, 2.5, (x, y) => y >= 54).loft(53, 56, () => [8.6, 8.4], speckle(0xd9c9a8, 0xb9a184, 0.5), 2.6)
          .box(-6, -1, 56, 59, 7, 9, STEEL).box(1, 6, 56, 59, 7, 9, STEEL).box(-5, -2, 57, 58, 8, 10, 0x9fd8e8).box(2, 5, 57, 58, 8, 10, 0x9fd8e8),
        dress(body, t, hips) {
          body.loft(36, 41, () => [5.6, 4.8], speckle(0xd9c9a8, 0xb9a184, 0.5), 2.4);
          body.layer(1, (x, y) => y >= 26 && y < 36 && Math.abs(x + 0.5) < 0.9, LEATHER2);
          body.layer(1, (x, y) => y >= 31 && y < 40 && x >= 1 && x < 4, team);             // scarf end
          body.loft(38, 40, () => [6, 5.2], team, 2.4);
          belt(body);
          hips.loft(17, 25, y => [7.8 - (y - 17) * 0.08, 5.6 - (y - 17) * 0.06], (x, y) => y < 19 ? 0xd9c9a8 : 0x7a5434, 2.6);
        },
      }),
      extra(f, team) {
        thing(f.spine, sculpt().loft(-2, 17, () => [6, 3.2, 0, -8], 0x56703f, 2.8).loft(14, 17, () => [6.3, 3.5, 0, -8], 0x3d5230, 2.8)
          .loft(17, 21, () => [7, 2.4, 0, -8], team, 2.2).box(-8, -6, 2, 12, -11, -6, 0xc9a96a).box(-9, -8, 4, 10, -10, -7, 0xa88a52)
          .box(6, 8, -2, 18, -9, -7, WOOD).box(6, 8, 16, 18, -13, -3, IRON).box(6, 8, 15, 16, -13, -11, EDGE));
      },
    },
  ];

  function explorer(design, team) {
    const look = design.look(team);
    look.tilt ??= [0, 0, 0];
    const f = P.build(team, look);
    design.extra(f, team);
    const v = { f, design, root: f.root, staff: prop(f.body, design.staff(team)), pistol: prop(f.body, pistol()) };
    if (design.gear) v.gear = prop(f.body, design.gear());
    v.map = prop(f.body, sculpt().box(-8, 8, 0, 11, 0, 1, (x, y) => (x + y * 3) % 7 === 0 ? 0x8a6238 : hash(Math.floor(x / 3), Math.floor(y / 3), 8) < 0.25 ? 0xa8b86a : 0xe9dfc2)
      .box(-9, -8, -1, 12, -1, 2, WOOD2).box(8, 9, -1, 12, -1, 2, WOOD2).box(2, 4, 6, 8, -1, 0, RED));
    if (design.lamp) {
      v.glow = new THREE.Mesh(new THREE.BoxGeometry(4 * U, 6 * U, 4 * U), new THREE.MeshBasicMaterial({ color: 0xffd35a }));
      v.glow.position.set(0, 23 * U, 7 * U);
      v.staff.add(v.glow);
    }
    v.flash = prop(f.body, sculpt().ball(0, 0, 0, 2.6, 2.6, 3.4, 0xfff1a8, 2).ball(0, 0, 3, 1.6, 1.6, 2.6, 0xffa531, 2).box(-4, 4, -1, 1, 0, 2, 0xffd75e));
    v.smoke = Array.from({ length: 10 }, (_, i) => {
      const puff = new THREE.Mesh(new THREE.BoxGeometry(U * 2.4, U * 2.4, U * 2.4), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xd9d6cf : 0xb9b6b0, transparent: true }));
      f.body.add(puff);
      return puff;
    });
    return v;
  }

  const RUN = () => ({ ...P.CALM[2], rate: 2.6 });
  function explorerAct(v, clock, what) {
    const { f, design } = v;
    const walking = what === 'Walk' || what === 'Run', stride = what === 'Run' ? RUN() : P.CALM[2];
    const phase = walking ? (clock * stride.rate) % 1 : 0, swing = walking ? Math.sin(phase * TURN) : 0;
    v.flash.visible = v.map.visible = false;
    for (const puff of v.smoke) puff.visible = false;
    if (v.gear) v.gear.visible = false;
    P.pose(f, clock, phase, walking ? 1 : 0, stride);
    if (what === 'Run') f.spine.rotation.x += 0.14;
    if (f.cloak) f.cloak.rotation.x = what === 'Run' ? 0.6 + Math.sin(clock * 9) * 0.1 : walking ? 0.14 : 0.04;
    let short = 0, staffAt = V(11.5, 27, 5 + swing * 1.5), lean = what === 'Run' ? 0.25 : 0.06;
    let pistolAt = V(-10.5, 23, 3 - swing * 2.5), pitch = -1.25;

    if (what === 'Attack') {
      const t = (clock / 2.2) % 1;
      const [x, y, z, up] = track(t, [[0, -10, 25, 6, -1.1], [0.2, -6.5, 38, 13, 0], [0.45, -6.5, 38, 13, 0], [0.52, -7, 41, 10, 0.75],
        [0.68, -6.5, 38, 12, 0.08], [1, -10, 25, 6, -1.1]]);
      short = stance(f, 1.6, [0, 0], [[-2, -3], [2, 4]]);
      torso(f, 0.04, -0.28, 0.04, 0.28);
      pistolAt = V(x, y, z);
      pitch = up;
      staffAt = V(12, 27, 5);
      const since = (t - 0.45) * 2.2, muzzle = V(-6.5, 38.5, 23);
      if (since >= 0 && since < 0.09) {
        v.flash.visible = true;
        v.flash.position.copy(muzzle).multiplyScalar(U);
      }
      if (since >= 0 && since < 1) {
        v.smoke.forEach((puff, i) => {
          const far = 1 - Math.exp(-since * 5);
          puff.visible = true;
          puff.position.set(muzzle.x + (hash(i, 61) - 0.5) * 9 * far, muzzle.y + (hash(i, 62) - 0.3) * 7 * far + since * 5, muzzle.z + (1 + hash(i, 63) * 12) * far).multiplyScalar(U);
          puff.scale.setScalar(0.5 + since * 1.5);
          puff.material.opacity = Math.max(0, 0.9 - since * 0.9);
        });
      }
    }
    f.spine.updateMatrix();

    if (what === 'Special') {
      const t = (clock / 6) % 1;
      if (design.special === 'map') {                       // head down over the chart, then up to find the place
        const [down, turn] = track(t, [[0, 0.3, 0], [0.45, 0.34, 0.12], [0.58, -0.08, -0.55], [0.72, -0.08, 0.55], [0.85, 0.3, 0], [1, 0.3, 0]]);
        torso(f, 0.05, 0, down, turn);
        f.spine.updateMatrix();
        v.map.visible = true;
        place(v.map, V(0, 27, 11.5), V(0, 0.85, 0.5), V(0, -0.5, 0.85));
        short = Math.max(hand(f, 0, V(-8, 31, 11)), hand(f, 1, V(8, 31, 11)));
        place(v.staff, V(15, 27, 4), V(0, 1, 0), V(0, 0, 1));
        v.pistol.position.set(-6 * U, 27 * U, -4 * U);
        v.pistol.visible = false;
        return short;
      }
      const [k, turn] = track(t, [[0, 0, 0], [0.15, 1, -0.35], [0.45, 1, 0.45], [0.68, 1, -0.45], [0.82, 1, 0], [0.95, 0, 0], [1, 0, 0]]);
      torso(f, 0.01, turn * k, 0, 0);
      f.spine.updateMatrix();
      const about = at => at.applyAxisAngle(V(0, 1, 0), turn * k);
      if (design.special === 'spy') {
        v.gear.visible = true;
        const at = about(V(-10.5, 24, 4).lerp(V(-5, 46, 10), k));
        place(v.gear, at, about(V(0, 0.2, 1).lerp(V(0, 0, 1), k)), V(0, 1, 0));
        short = hand(f, 0, at);
        v.pistol.visible = false;
      } else {                                             // the lantern held up high
        staffAt = about(staffAt.clone().lerp(V(9, 40, 11), k));
        v.pistol.visible = true;
      }
    } else v.pistol.visible = true;

    place(v.staff, staffAt, V(walking ? 0.02 : 0, 1, walking ? 0.1 + swing * 0.08 : 0), V(0, 0, 1));
    short = Math.max(short, hand(f, 1, staffAt));
    if (v.pistol.visible) {
      place(v.pistol, pistolAt, V(0, Math.sin(pitch), Math.cos(pitch)), V(0, -Math.cos(pitch), Math.sin(pitch)));
      short = Math.max(short, hand(f, 0, pistolAt));
    }
    if (v.glow) v.glow.scale.setScalar(0.94 + Math.sin(clock * 13) * 0.04 + Math.sin(clock * 7.3) * 0.03);
    return short;
  }

  // ---------- War giants ----------
  const BIG = 1.7;                                          // his cubes are this many times the others'
  function joint(parent, pivot, under, ...shapes) {
    const g = new THREE.Group();
    g.position.set((pivot[0] - under[0]) * U, (pivot[1] - under[1]) * U, (pivot[2] - under[2]) * U);
    for (const shape of shapes) thing(g, shape, pivot).position.set(0, 0, 0);
    parent.add(g);
    return g;
  }
  const hammer = () => sculpt().box(-2, 2, -8, 26, -2, 2, WOOD2).box(-3, 3, -10, -8, -3, 3, STEEL).box(-2, 2, -2, 6, -3, 3, LEATHER)
    .box(-7, 7, 24, 38, -11, 11, speckle(0x83868c, 0x6f7278)).box(-8, 8, 23, 39, -8, -5, 0x4f555f).box(-8, 8, 23, 39, 5, 8, 0x4f555f)
    .box(-3, 3, 38, 40, -3, 3, GOLD);
  const trunkClub = () => {
    const bark = speckle(0x6b4424, 0x57361c, 0.45);
    return sculpt().loft(-9, 40, y => y < 8 ? [2.4, 2.4] : [2.4 + (y - 8) * 0.19, 2.4 + (y - 8) * 0.19], bark, 2.6).loft(40, 42, () => [7.4, 7.4], 0xe3bd82, 2.6)
      .box(5, 13, 26, 30, -1, 2, bark).box(11, 14, 30, 34, -1, 2, bark).ball(13, 36, 0, 4, 3.4, 4, 0x4f8a2f, 2)
      .box(-13, -5, 33, 36, -2, 1, bark).ball(0, 30, 6, 4.5, 6, 3, 0x567a2c, 2);
  };
  const mace = () => {
    const s = sculpt().box(-2, 2, -8, 24, -2, 2, STEEL).box(-2, 2, -2, 6, -3, 3, LEATHER).box(-3, 3, -10, -8, -3, 3, GOLD)
      .ball(0, 31, 0, 9, 9, 9, speckle(0x5b616b, 0x4a4f58), 2.2).box(-3, 3, 21, 24, -3, 3, GOLD);
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      for (let i = 8; i < 14; i++) {
        const w = i < 11 ? 2 : 1;
        s.box(x ? x * i - 1 : -w, x ? x * i + 1 : w, 31 + (y ? y * i - 1 : -w), 31 + (y ? y * i + 1 : w), z ? z * i - 1 : -w, z ? z * i + 1 : w, EDGE);
      }
    }
    return s;
  };

  const GIANTS = [
    { name: 'Hammer giant', note: 'the game\'s giant', weapon: hammer, reach: 31,
      skin: speckle(0xb5715a, 0xa96750, 0.3), shade: 0x935642, hair: speckle(0xb4451f, 0x963a1a), cloth: 0x3f3a38,
      head(s) {
        s.ball(0, 83, 3, 10.4, 6, 10.2, 0x6d737c, 2.4, (x, y) => y >= 82).loft(81, 84, () => [10.8, 10.6, 0, 3], 0x4f555f, 2.4).box(-1, 1, 75, 82, 13, 15, 0x6d737c);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 9; i++) s.ball(side * (10 + i * 0.9), 83 + i * i * 0.13, 2, 2.6 - i * 0.2, 2.2 - i * 0.12, 2.4 - i * 0.18, BONE, 2);
        }
      },
      body(parts, team) {
        parts.torso.ball(-22, 66, 0, 10, 7, 11, 0x6d737c, 2.4, (x, y) => y >= 64).box(-30, -27, 68, 74, -4, -1, EDGE).box(-30, -27, 68, 74, 3, 6, EDGE);
      },
    },
    { name: 'Forest giant', note: '', weapon: trunkClub, reach: 30,
      skin: speckle(0x8c9a78, 0x7d8a6a, 0.45), shade: 0x66735a, hair: speckle(0xd9d6cf, 0xb9b6b0), cloth: 0x6b4a2b,
      head(s) {
        const leaf = speckle(0x4f8a2f, 0x3d7226, 0.5);
        s.ball(0, 85, 1, 9.6, 6, 9.6, leaf, 2, (x, y) => y >= 82).ball(-6, 86, -3, 5, 4, 5, leaf, 2).ball(7, 85, -2, 4, 4, 4, leaf, 2);
        for (const side of [-1, 1]) for (let i = 0; i < 8; i++) s.box(side * (8 + (i > 3 ? i - 3 : 0)) - 1, side * (8 + (i > 3 ? i - 3 : 0)) + 1, 84 + i, 85 + i, 0, 2, 0x6b4424);
        s.loft(48, 70, y => [2 + (y - 48) * 0.28, 2.6, 0, 13], speckle(0xd9d6cf, 0xb9b6b0), 2.4);     // a long beard down his chest
      },
      body(parts) {
        const moss = speckle(0x567a2c, 0x46671f, 0.5);
        for (const side of [-1, 1]) parts.torso.ball(side * 14, 70, -3, 9, 5, 9, moss, 2.2, (x, y) => y >= 68);
        parts.torso.ball(0, 62, -11, 11, 12, 4, moss, 2.2);
        parts.torso.paint((x, y, z) => y >= 41 && y < 44 && (x + y) % 3 === 0, 0x4f8a2f);
      },
    },
    { name: 'Iron giant', note: '', weapon: mace, reach: 31, shield: true,
      skin: speckle(0xc08a68, 0xb37d5c, 0.3), shade: 0x9a6649, hair: speckle(0x2b1b10, 0x3a2414), cloth: 0x4f555f,
      head(s, team) {
        const plate = speckle(0x8d97a5, 0x828c9a, 0.3);
        s.ball(0, 79, 3, 11, 11.6, 10.8, plate, 2.6, (x, y, z) => y >= 80 || z < 6 || Math.abs(x + 0.5) > 7)
          .loft(80, 82, () => [11.2, 11, 0, 3], 0x5b616b, 2.6).box(-1, 1, 74, 82, 13, 15, 0x5b616b)
          .box(-2, 2, 89, 96, -6, 10, team).box(-2, 2, 84, 92, -11, -6, team);
      },
      body(parts, team) {
        const plate = speckle(0x8d97a5, 0x828c9a, 0.3);
        parts.torso.ball(0, 57, 0.5, 20, 13.5, 13, plate, 2.8, (x, y, z) => y >= 46 && y < 66).paint((x, y, z) => y === 46 || y === 65, GOLD);
        parts.torso.paint((x, y, z) => z > 8 && Math.abs(x + 0.5) < 6 && y >= 49 && y < 63, (x, y) => Math.abs(x + 0.5) < 1.5 || Math.abs(y - 57) < 1.5 ? GOLD : team);
        for (const side of [-1, 1]) parts.upper[side < 0 ? 0 : 1].ball(side * 23, 65, 0, 10, 7.5, 9.5, plate, 2.3, (x, y) => y >= 63).ball(side * 24, 72, 0, 2, 3.4, 2, EDGE, 1.6);
        for (const shin of parts.shin) shin.paint((x, y) => y >= 9 && y < 22, plate);
        for (const fore of parts.fore) fore.paint((x, y) => y >= 30 && y < 41, plate);
      },
    },
  ];

  function giant(design, team) {
    const { skin, shade, hair, cloth } = design;
    const root = new THREE.Group(), model = new THREE.Group(), body = new THREE.Group();
    model.scale.setScalar(BIG);
    root.add(model);
    model.add(body);

    // the shapes first, so that each design can add to them
    const parts = { thigh: [], shin: [], foot: [], upper: [], fore: [] };
    for (const side of [-1, 1]) {
      const x = side * 9;
      parts.thigh.push(sculpt().loft(18, 38, y => [5.6 + (y - 18) * 0.09, 6.4 + (y - 18) * 0.05, x, 0], skin, 2.6));
      parts.shin.push(sculpt().loft(5, 22, y => [4.6 + Math.max(0, y - 14) * 0.12, 5.2, x, 0], skin, 2.6).loft(7, 10, () => [5.4, 6, x, 0], cloth, 2.6));
      const foot = sculpt().loft(0, 6, y => [6.6, 10 - Math.max(0, y - 3) * 1.6, x, 3.4 - Math.max(0, y - 3) * 0.8], shade, 2.6);
      for (const t of [-4, 0, 4]) foot.box(x + t - 1, x + t + 2, 0, 3, 13, 15, skin);
      parts.foot.push(foot);
      parts.upper.push(sculpt().ball(side * 22, 62, 0, 8, 8, 8, skin, 2.4).loft(43, 61, y => [4.8 + (y - 43) * 0.08, 5.6 + (y - 43) * 0.06, side * 23, 0], skin, 2.6));
      const fore = sculpt().loft(29, 47, y => [6.4 - Math.abs(y - 39) * 0.16, 7 - Math.abs(y - 39) * 0.17, side * 23.5, 0.3], skin, 2.6)
        .loft(31, 36, () => [6, 6.4, side * 23.5, 0.3], cloth, 2.8)
        .ball(side * 23.5, 27, 1, 5.8, 5.6, 6.4, skin, 3).box(side * 23.5 - 1 - side * 6, side * 23.5 + 1 - side * 6, 26, 30, 2, 6, shade);
      parts.fore.push(fore);
    }
    const pelvis = sculpt().loft(32, 42, y => [13.6 + (y - 32) * 0.06, 9, 0, 0], cloth, 2.8)
      .box(-7, 7, 20, 34, 8, 10, 0x2f2a28).box(-9, 9, 22, 34, -10, -8, 0x2f2a28).box(-7, 7, 20, 22, 8, 10, 0x1f1b19);
    for (let x = -13; x < 13; x += 3) pelvis.box(x, x + 2, 29 - (x & 1) * 2, 33, 8, 10, 0x2f2a28);
    parts.torso = sculpt().loft(39, 52, y => [12.8 + Math.max(0, y - 46) * 0.5, 9.4, 0, 0], skin, 2.8).ball(0, 57, 0, 19.6, 13, 12.4, skin, 2.6)
      .ball(0, 65, -2, 17, 8, 9.6, skin, 2.4);
    parts.torso.paint((x, y, z) => z > 7 && (y === 52 && Math.abs(x + 0.5) < 14 || Math.abs(x + 0.5) < 0.9 && y >= 40 && y < 63), shade);
    parts.torso.loft(40, 44, () => [14, 10.6], 0x43281a, 2.8).box(-3, 3, 39, 45, 10, 12, GOLD).box(-1, 1, 41, 43, 12, 13, 0x43281a);
    const head = sculpt().ball(0, 77, 4, 9.6, 10, 9.4, skin, 2.8).loft(64, 70, () => [6, 6], skin, 2.4)
      .box(-8, 8, 79, 81, 11, 14, shade).box(-2, 2, 74, 79, 12, 17, shade).box(-4, 4, 70, 72, 12, 14, 0x4a1f16)
      .box(-4, -3, 71, 74, 13, 15, BONE).box(3, 4, 71, 74, 13, 15, BONE);
    for (const side of [-1, 1]) head.ball(side * 10.4, 76, 3, 2.4, 3.8, 2.4, shade, 2.2);
    head.ball(0, 69, 8, 9, 6, 6.4, hair, 2.4, (x, y, z) => y < 70 && z > 4);
    for (const side of [-1, 1]) head.loft(56, 68, y => [2.3 - (68 - y) * 0.08, 2.2, side * 3.8, 13], hair, 2.4).loft(58, 60, () => [2.4, 2.4, side * 3.8, 13], GOLD, 2.4);
    design.head(head, team);
    design.body(parts, team);
    // the town's sash, from shoulder to hip
    parts.torso.layer(1, (x, y) => y >= 42 && y < 70 && Math.abs(x + 0.5 - (y - 55) * 0.95) < 3, team);
    parts.torso.layer(-1, (x, y) => y >= 42 && y < 70 && Math.abs(x + 0.5 - (y - 55) * 0.95) < 3, team);

    const zero = [0, 0, 0], waist = [0, 40, 0], neck = [0, 68, 2];
    joint(body, zero, zero, pelvis);
    const legs = [-1, 1].map((side, i) => {
      const at = [side * 9, 36, 0], mid = [side * 9, 20, 0], low = [side * 9, 6, 0];
      const hip = joint(body, at, zero, parts.thigh[i]), knee = joint(hip, mid, at, parts.shin[i]);
      return { side, hip, knee, ankle: joint(knee, low, mid, parts.foot[i]) };
    });
    const spine = joint(body, waist, zero, parts.torso);
    const skull = joint(spine, neck, waist, head);
    const eyeSpot = sculpt().box(-6, -3, 76, 79, 13, 14, DARK).box(3, 6, 76, 79, 13, 14, DARK);
    const eyes = joint(skull, [0, 77.5, 13], neck, eyeSpot);
    const arms = [-1, 1].map((side, i) => {
      const at = [side * 20, 63, 0], mid = [side * 23.5, 45, 0];
      const shoulder = joint(spine, at, waist, parts.upper[i]);
      shoulder.rotation.order = 'ZXY';
      return { side, shoulder, elbow: joint(shoulder, mid, at, parts.fore[i]) };
    });
    const weapon = prop(arms[0].elbow, design.weapon());
    weapon.position.set(0, -18 * U, 1 * U);
    let shield;
    if (design.shield) {                                    // a town gate on his arm
      const gate = sculpt().box(-13, 13, -20, 18, 0, 3, (x, y) => (x + 26) % 5 === 0 ? 0x57361c : 0x8a5a2b)
        .box(-13, 13, -14, -10, 3, 5, STEEL).box(-13, 13, 8, 12, 3, 5, STEEL).box(-13, 13, 18, 20, 0, 3, STEEL).ball(0, -1, 4, 6, 6, 3, team, 2, (x, y, z) => z >= 3)
        .ball(0, -1, 6, 2.4, 2.4, 2.4, GOLD, 2);
      shield = prop(arms[1].elbow, gate);
    }
    const dust = Array.from({ length: 34 }, (_, i) => {
      const puff = new THREE.Mesh(new THREE.BoxGeometry(U * 4, U * 4, U * 4), new THREE.MeshLambertMaterial({ color: i % 3 ? 0xc9ad7a : 0x9a7a4e, transparent: true }));
      body.add(puff);
      return puff;
    });
    const zees = [0, 1, 2].map(() => prop(body, sculpt().box(-3, 3, 4, 6, 0, 1, WHITE).box(-3, 3, -5, -3, 0, 1, WHITE)
      .box(1, 3, 2, 4, 0, 1, WHITE).box(-1, 1, 0, 2, 0, 1, WHITE).box(-2, 0, -2, 0, 0, 1, WHITE).box(-3, -1, -3, -2, 0, 1, WHITE)));
    return { root, design, body, legs, spine, head: skull, eyes, arms, weapon, shield, dust, zees };
  }

  const X = V(1, 0, 0);
  function giantAct(g, clock, what) {
    const { legs, spine, head, arms, weapon, design } = g;
    const walking = what === 'Walk' || what === 'Run', asleep = what === 'Special';
    const q = clock * 1.2 * TURN, breathe = Math.sin(clock * 1.6);
    for (const puff of g.dust) puff.visible = false;
    for (const zee of g.zees) zee.visible = false;
    let lean = 0.02 + breathe * 0.012, turn = 0, roll = 0, nod = 0, look = Math.sin(clock * 0.5) * 0.4, crouch = 0, pitch = Math.PI - 0.05;
    let right = [-0.15, -0.14, -1.0], left = [0.02 + breathe * 0.03, 0.13, -0.25], wide = 0.04;
    let since = null;
    if (walking) {
      lean = 0.12;
      turn = Math.sin(q) * 0.11;
      roll = Math.cos(q) * 0.05;
      look = -turn;
      right = [-0.45 + Math.sin(q) * 0.06, -0.16, -1.9];
      left = [Math.sin(q) * 0.45 - 0.1, 0.16, -0.35];
      pitch = -1.15 + Math.sin(q * 2) * 0.04;
    }
    if (what === 'Attack') {
      const t = (clock / 2.6) % 1;
      const [shoulder, elbow, bend, down, to, other] = track(t, [[0, -0.45, -1.9, 0.05, 0, -1.15, -0.1], [0.36, -2.7, -0.5, -0.24, 0.1, -0.85, -1.1],
        [0.46, -2.85, -0.45, -0.28, 0.05, -1, -1.2], [0.56, -0.85, -0.15, 0.55, 1, 2.2, 0.5], [0.74, -0.85, -0.15, 0.55, 1, 2.2, 0.5],
        [1, -0.45, -1.9, 0.05, 0, -1.15, -0.1]], [2]);
      right = [shoulder, -0.14, elbow];
      left = [other, 0.22, -0.4];
      [lean, crouch, pitch, look, wide] = [bend, down, to, 0, 0.1];
      since = (t - 0.56) * 2.6;
    }
    if (asleep) {
      lean = 0.07 + breathe * 0.025;
      nod = 0.45 + breathe * 0.05;
      look = 0;
      right = [-0.55, -0.22, -0.3];
      left = [-0.55, 0.22, -0.3];
      pitch = Math.PI / 2;
    }

    let height = 0;
    legs.forEach((leg, i) => {
      let a = 0, b = 0;
      if (walking) {
        a = -Math.sin(q + i * Math.PI) * 0.45;
        b = Math.max(0, Math.cos(q + i * Math.PI)) * 0.8;
      }
      a += -crouch * (i ? 0.75 : 0.35);                     // one foot forward for the blow
      b += crouch * 0.95;
      leg.hip.rotation.set(a, 0, leg.side * wide);
      leg.knee.rotation.x = b;
      leg.ankle.rotation.set(-a - b, 0, -leg.side * wide);
      height = Math.max(height, 16 * Math.cos(a) + 14 * Math.cos(a + b));
      if (asleep) {
        leg.hip.rotation.set(-1.52, 0, leg.side * 0.2);
        leg.knee.rotation.x = 0.04;
        leg.ankle.rotation.set(0.1, 0, 0);
      }
    });
    g.body.position.set(0, (asleep ? -27 : height - 30) * U, 0);
    spine.rotation.set(lean, turn, roll);
    head.rotation.set(nod - lean * 0.6, look, asleep ? 0.16 : 0);
    g.eyes.scale.y = asleep || clock % 4.2 < 0.15 ? 0.15 : 1;
    [right, left].forEach(([x, z, bend], i) => {
      arms[i].shoulder.rotation.set(x, 0, z);
      arms[i].elbow.rotation.x = bend;
    });
    // the weapon keeps the direction asked for, whatever the arm does
    const chain = i => spine.quaternion.clone().multiply(arms[i].shoulder.quaternion).multiply(arms[i].elbow.quaternion).invert();
    weapon.quaternion.copy(chain(0).multiply(new THREE.Quaternion().setFromAxisAngle(X, pitch)));
    if (g.shield) {
      const facing = new THREE.Quaternion().setFromEuler(new THREE.Euler(asleep ? -0.3 : 0, asleep ? 1.3 : 0.55, 0));
      g.shield.quaternion.copy(chain(1).multiply(facing));
      g.shield.position.set(0, -14 * U, 1 * U).add(V(4, 0, 7).multiplyScalar(U).applyQuaternion(g.shield.quaternion));
    }

    if (since !== null && since >= 0 && since < 0.7) {       // the ground jumps where it lands
      g.root.updateMatrixWorld(true);
      const hit = g.body.worldToLocal(weapon.localToWorld(V(0, design.reach * U, 0)));
      const out = 1 - Math.exp(-since * 6);
      g.dust.forEach((puff, i) => {
        const way = i / g.dust.length * TURN * 3, far = (6 + hash(i, 41) * 22) * out;
        puff.visible = true;
        puff.position.set(hit.x + Math.cos(way) * far * U, Math.max(2, hash(i, 42) * 18 * Math.sin(Math.min(1, since * 2.2) * Math.PI)) * U - g.body.position.y, hit.z + Math.sin(way) * far * U);
        puff.scale.setScalar(0.6 + hash(i, 43) * 1.1);
        puff.material.opacity = Math.max(0, 1 - since * 1.4);
      });
    }
    if (walking) {                                           // and under each footfall
      legs.forEach((leg, i) => {
        const after = ((q + i * Math.PI) / TURN - 0.25 + 100) % 1;
        if (after > 0.25) return;
        for (let n = 0; n < 7; n++) {
          const puff = g.dust[i * 7 + n];
          puff.visible = true;
          puff.position.set((leg.side * 9 + Math.cos(n * 0.9) * (6 + after * 30)) * U, (1.5 + after * 14) * U - g.body.position.y, (10 + Math.sin(n * 0.9) * (6 + after * 30)) * U);
          puff.scale.setScalar(0.7 - after * 1.6);
          puff.material.opacity = 0.8 - after * 3;
        }
      });
    }
    if (asleep) {
      g.zees.forEach((zee, i) => {
        const t = (clock * 0.35 + i / 3) % 1;
        zee.visible = true;
        zee.position.set((10 + t * 14 + Math.sin(t * 9) * 2) * U, (92 + t * 26) * U, 8 * U);
        zee.scale.setScalar(0.5 + t * 0.8);
      });
    }
    return 0;
  }

  // ---------- The three kinds ----------
  const KINDS = {
    scout: { title: 'Scout', designs: SCOUTS, make: scout, act: scoutAct },
    discoverer: { title: 'Discoverer', designs: EXPLORERS, make: explorer, act: explorerAct },
    giant: { title: 'War giant', designs: GIANTS, make: giant, act: giantAct },
  };
  return { KINDS, BIG };
})();
