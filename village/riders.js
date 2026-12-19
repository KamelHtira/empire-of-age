'use strict';
// Design attempts for the mounted fighters: a horse of little cubes with its paces, and the
// townsfolk's body sat on it, to shoot or to charge. Lengths are in the little cubes.
window.Riders = (() => {
  const P = window.People, F = window.Fighters;
  const { U, sculpt, thing, torso, track, hash } = P;
  const { place, hand, guard, strung, hush, between } = F.grip;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tone = (color, by) => new THREE.Color(color).multiplyScalar(by).getHex();
  const speckle = (a, b, share = 0.4) => (x, y, z) => hash(x * 3 + Math.floor(y / 2), z * 5 + y, 23) < share ? b : a;
  const TURN = Math.PI * 2;
  const IRON = 0x8d97a5, STEEL = 0x6c737e, DARKSTEEL = 0x4f555f, GOLD = 0xf2c545, LEATHER = 0x5a3620, LEATHER2 = 0x43281a;
  const WHITE = 0xf4f1e6, BLACK = 0x2a2a32, DARK = 0x2b1b10, HOOF = 0x2e2620;

  // ---------- The horse ----------
  // a part that turns about `pivot`; `under` is where the part it hangs from turns
  function joint(parent, shape, pivot, under = [0, 0, 0]) {
    const g = thing(parent, shape, pivot);
    g.position.set((pivot[0] - under[0]) * U, (pivot[1] - under[1]) * U, (pivot[2] - under[2]) * U);
    return g;
  }
  const NECK = [0, 25, 12], TAIL = [0, 27, -18];
  function horse({ coat, mane, muzzle, sock, cloth, trim = GOLD, armour, caparison, team }) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const hide = typeof coat === 'function' ? coat : speckle(coat, tone(coat, 0.92), 0.25);
    const barrel = sculpt().ball(0, 22, 0, 7.4, 7.4, 15, hide, 3).ball(0, 22.5, 9, 7.8, 8, 7.2, hide, 2.8).ball(0, 23, -11, 8, 8.2, 7.6, hide, 2.8);
    // the saddle cloth in the town's colour, edged
    barrel.ball(0, 22, -1, 8.6, 8.6, 14, (x, y, z) => y === 20 || z === -8 || z === 5 ? trim : cloth, 3.2, (x, y, z) => y >= 20 && z >= -8 && z <= 5);
    if (caparison) {
      const flank = (x, y, z) => y <= 15 ? trim : (Math.floor((z + 40) / 4) + Math.floor(y / 4)) % 2 ? caparison : tone(caparison, 0.78);
      barrel.ball(0, 23, -10, 8.8, 10, 9.4, flank, 3.4, (x, y, z) => y >= 14 && z <= -8).ball(0, 22, 9, 8.6, 10, 8.6, flank, 3.4, (x, y, z) => y >= 14 && z >= 5);
    }
    if (armour) barrel.ball(0, 22.5, 11, 8.7, 8.6, 7.4, armour, 2.8, (x, y, z) => z >= 12).paint((x, y, z) => z >= 12 && y === 22, GOLD);
    // the saddle
    barrel.loft(29, 31, () => [4.4, 5.6, 0, -1], LEATHER, 3).box(-3, 3, 31, 34, -7, -5, LEATHER2).box(-2, 2, 31, 33, 3, 5, LEATHER2);
    for (const side of [-1, 1]) barrel.box(side > 0 ? 8 : -9, side > 0 ? 9 : -8, 16, 27, -1, 0, LEATHER2);        // stirrup leathers
    thing(body, barrel);

    const throat = sculpt();
    for (let i = 0; i <= 6; i++) throat.ball(0, 25 + i * 2.1, 13 + i * 1.35, 3.8 - i * 0.14, 3.8, 5.2 - i * 0.3, hide, 2.6);
    throat.ball(0, 39, 23, 3.9, 4, 4.4, hide, 2.8).ball(0, 36.8, 26.5, 3.2, 3.2, 3.6, hide, 2.6).ball(0, 34.8, 29.2, 2.8, 2.7, 3.2, muzzle, 2.4);
    for (let i = 0; i <= 7; i++) throat.ball(0, 27.5 + i * 2, 9.4 + i * 1.3, 1.3, 2.4, 2.2, mane, 2);
    throat.ball(0, 43, 23.5, 1.6, 1.6, 2.4, mane, 2);
    for (const side of [-1, 1]) {
      throat.box(side > 0 ? 1 : -3, side > 0 ? 3 : -1, 42, 46, 20, 22, hide).box(side > 0 ? 3 : -4, side > 0 ? 4 : -3, 39, 41, 24, 26, DARK)
        .box(side > 0 ? 1 : -2, side > 0 ? 2 : -1, 34, 35, 31, 33, DARK);
      throat.box(side > 0 ? 3 : -4, side > 0 ? 4 : -3, 35, 37, 27, 28, LEATHER2);                                    // bridle
    }
    throat.paint((x, y, z) => y >= 35 && y < 36 && z >= 27 && z < 29, LEATHER2);
    if (armour) {
      for (let i = 0; i <= 4; i++) throat.ball(0, 27 + i * 2.6, 14 + i * 1.65, 4.5 - i * 0.14, 1.7, 5.4 - i * 0.34, i % 2 ? armour : tone(armour, 0.82), 2.6);
      throat.ball(0, 39.6, 24.4, 3.4, 3.2, 3.8, armour, 2.8, (x, y, z) => z > 23).box(-1, 1, 35, 44, 28, 29, GOLD)
        .box(-1, 1, 43, 49, 22, 23, team);
    }
    const neck = joint(body, throat, NECK);

    const brush = sculpt();
    for (let i = 0; i <= 7; i++) brush.ball(0, 27 - i * 2.6, -18.5 - Math.sin(i * 0.45) * 3.4, 2 + Math.sin(i * 0.42) * 0.9, 2.2, 2.2, mane, 2);
    const tail = joint(body, brush, TAIL);

    // front right, front left, hind right, hind left
    const legs = [[-4.6, 11], [4.6, 11], [-4.8, -12], [4.8, -12]].map(([x, z], i) => {
      const fore = i < 2;
      const upper = sculpt().loft(9, fore ? 20 : 21, y => [1.9 + Math.max(0, y - 13) * 0.16, (fore ? 2.1 : 2.3) + Math.max(0, y - 13) * (fore ? 0.2 : 0.34), x, z], hide, 2.4);
      const lower = sculpt().loft(2, 10, () => [1.5, 1.6, x, z], hide, 2.4);
      if (sock !== undefined) lower.paint((px, y) => y < 6, sock);
      lower.loft(0, 2.5, () => [2.1, 2.3, x, z + 0.4], HOOF, 2.6);
      const top = [x, fore ? 18 : 19, z], mid = [x, 9.5, z];
      const hip = joint(body, upper, top);
      return { hip, knee: joint(hip, lower, mid, top), fore };
    });
    return { root, body, neck, tail, legs };
  }

  // how the legs go. Each leg's own beat: walking, one after another; galloping, the hind pair then the fore
  const GAITS = {
    walk: { rate: 1.1, beats: [0.25, 0.75, 0.5, 0], reach: 0.34, fold: 0.9, bob: 0.6, pitch: 0.012, speed: 2 },
    gallop: { rate: 1.75, beats: [0.52, 0.64, 0, 0.12], reach: 0.72, fold: 1.5, bob: 2.2, pitch: 0.085, speed: 6.5 },
  };
  function move(h, clock, gait) {
    for (const [i, leg] of h.legs.entries()) {
      let reach = 0, fold = 0;
      if (gait) {
        const q = (clock * gait.rate + gait.beats[i]) * TURN;
        reach = Math.sin(q) * gait.reach;
        fold = Math.max(0, Math.cos(q)) * gait.fold;                  // folded on the way forward, straight on the way back
      }
      leg.hip.rotation.x = -reach;
      leg.knee.rotation.x = leg.fore ? fold : fold * 0.75;
    }
    const p = gait ? clock * gait.rate * TURN : 0;
    h.body.position.set(0, (gait ? Math.abs(Math.sin(p * (gait === GAITS.walk ? 1 : 0.5) + 0.6)) * gait.bob : Math.sin(clock * 1.6) * 0.25) * U, 0);
    h.body.rotation.x = gait ? Math.sin(p + 2.2) * gait.pitch : 0;
    h.neck.rotation.x = gait ? Math.sin(p * (gait === GAITS.walk ? 2 : 1) + 1) * (gait === GAITS.walk ? 0.06 : 0.14) + (gait === GAITS.gallop ? 0.16 : 0)
      : Math.sin(clock * 0.7) * 0.05 + Math.max(0, Math.sin(clock * 0.31) - 0.85) * 3.2;     // now and then he reaches down
    h.tail.rotation.set(gait ? gait.reach * 0.9 + Math.sin(p) * 0.08 : 0.05, 0, Math.sin(clock * (gait ? 5 : 1.7)) * (gait ? 0.08 : 0.14));
  }

  // ---------- The riders ----------
  const hussarCap = team => sculpt().loft(53, 65, () => [6.6, 6.4], speckle(0x3a2a1c, 0x2c1f14, 0.45), 2.8).ball(5.5, 62, -2, 2.6, 6, 4, team, 2)
    .box(-1, 1, 58, 62, 6, 8, GOLD).ball(0, 68, 3, 1.8, 3.4, 1.8, WHITE, 2).box(-8, -7, 43, 55, 2, 3, GOLD).box(7, 8, 43, 55, 2, 3, GOLD);
  const furCap = team => sculpt().ball(0, 56, 0, 6.4, 6, 6.2, 0x8a5538, 2.4, (x, y) => y >= 55).loft(53, 57, () => [8.4, 8], speckle(0xb9a184, 0x8d7658, 0.5), 2.6)
    .ball(0, 62.5, 0, 1.8, 1.8, 1.8, team, 2).box(-8, -6, 45, 54, -2, 3, 0x8d7658).box(6, 8, 45, 54, -2, 3, 0x8d7658);
  const [spearGuard, , ironGuard] = F.DESIGNS.soldier, [ranger, , warArcher] = F.DESIGNS.archer;

  const DESIGNS = {
    archers: [
      { ...ranger, name: 'Mounted ranger', note: 'your Ranger, mounted', horse: team => ({ coat: 0xc9a06a, mane: 0x4a3018, muzzle: 0x8a6a48, sock: 0xe9dfc2, cloth: 0x2f6b3c, trim: team }) },
      { name: 'Steppe rider', arms: 'shortbow', horse: team => ({ coat: speckle(0xb9bcc2, 0x8f939b, 0.3), mane: 0x55585f, muzzle: 0x4a4c52, cloth: team, trim: 0x8a5538 }),
        look: team => ({
          hair: 0x1f1611, hair2: 0x140e0a, trousers: 0x6a3f2c, cuff: LEATHER, shirt: 0x9a5b34, sleeve: team, glove: LEATHER, beard: 'moustache', hat: furCap,
          dress(body, t, hips) {
            for (const side of [1, -1]) body.layer(side, (x, y) => y >= 27 && y < 39 && Math.abs(x + 0.5) < 5.4, (x, y) => y % 2 ? 0x6d4a2c : (x + y) % 3 ? 0xb08850 : 0x8a6238);
            body.paint((x, y) => y >= 26 && y < 28, team);
            for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 28, team);
            hips.loft(17, 26, y => [7.2 - (y - 17) * 0.05, 5 - (y - 17) * 0.04], 0x9a5b34, 2.6).paint((x, y) => y === 17, 0xb9a184);
          } }),
        extra(f) { thing(f.spine, sculpt().loft(2, 16, () => [2.2, 2, -4, -7], LEATHER, 2.4).box(-5, -4, 16, 20, -8, -6, WHITE).box(-3, -2, 16, 19, -7, -5, 0xd23b3b)); } },
      { ...warArcher, name: 'War rider', note: '', horse: team => ({ coat: 0x8b4a24, mane: 0x3a1d0e, muzzle: 0x3a2a20, sock: 0xe9dfc2, cloth: team, caparison: team, trim: WHITE }) },
    ],
    melee: [
      { ...spearGuard, name: 'Horseman', note: 'the game\'s horseman', arms: 'lance', shield: 'round', horse: team => ({ coat: 0x8b5a2b, mane: 0x2b1b10, muzzle: 0x3d2c1e, sock: 0xe9dfc2, cloth: team }) },
      { ...ironGuard, name: 'Knight', note: 'your Iron guard, mounted', arms: 'lance', shield: 'heater',
        horse: team => ({ coat: 0x34343c, mane: 0x141418, muzzle: 0x26262c, cloth: team, armour: IRON, caparison: team, team }) },
      { name: 'Hussar', note: '', arms: 'sabre', horse: team => ({ coat: speckle(0xece8e0, 0xd2cec6, 0.25), mane: 0x9a968e, muzzle: 0x8f7a72, cloth: team, trim: GOLD }),
        look: team => ({
          trousers: 0x8f2f2f, cuff: BLACK, shirt: team, sleeve: tone(team, 0.7), glove: LEATHER, beard: 'moustache', hat: hussarCap,
          dress(body) {
            for (let y = 29; y < 38; y += 2) body.layer(1, (x, iy) => iy === y && Math.abs(x + 0.5) < 4.4, GOLD);
            body.layer(1, (x, y) => y >= 28 && y < 39 && Math.abs(x + 0.5) < 0.9, GOLD);
            body.loft(38, 41, () => [4, 3.6], GOLD, 2.4);
            body.paint((x, y) => y >= 26 && y < 28, 0x8f2f2f);
            for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 28, 0x8f2f2f);
          } }),
        extra(f) { thing(f.spine, sculpt().ball(7, 9, -3, 3.6, 7, 3.4, BLACK, 2.2).ball(8, 7, -3, 3.2, 5, 3.2, WHITE, 2.2, (x, y) => y < 6)); } },
    ],
  };

  function make(design, team) {
    const h = horse(design.horse(team));
    const f = F.make(design, team);
    f.root.position.set(0, 9.5 * U, -1.5 * U);
    h.body.add(f.root);
    if (f.kind === 'lance') {                              // a pennon below the point
      thing(f.weapon, sculpt().box(0, 1, 38, 44, -11, -1, team).box(0, 1, 40, 42, -14, -11, team).box(0, 1, 41, 42, -9, -5, WHITE));
    }
    const reins = [0, 1].map(() => {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.7 * U, U, 0.7 * U), new THREE.MeshLambertMaterial({ color: LEATHER2 }));
      h.body.add(strap);
      return strap;
    });
    return { h, f, reins, root: h.root };
  }

  // the legs about the horse's ribs, feet in the stirrups
  function sit(f) {
    f.body.position.set(0, 0, 0);
    f.legs.forEach((leg, i) => {
      const side = i ? 1 : -1;
      leg.hip.position.x = side * 7 * U;
      leg.hip.rotation.order = 'ZXY';
      leg.hip.rotation.set(-1.05, 0, side * 0.72);
      leg.knee.rotation.set(1.25, 0, -side * 0.3);
      leg.ankle.rotation.set(-0.2, side * 0.15, -side * 0.3);
    });
  }
  // the reins run from the bit to the hand that has them
  function rein({ h, f, reins }, at) {
    h.neck.updateMatrix();
    const held = at.clone().add(f.root.position.clone().divideScalar(U));
    reins.forEach((strap, i) => {
      const bit = V(i ? 3.4 : -3.4, 36, 27.5).sub(V(...NECK)).multiplyScalar(U).applyMatrix4(h.neck.matrix).divideScalar(U);
      between(strap, bit, held);
    });
  }

  // ---------- At ease, walking and at the gallop ----------
  function ride(r, clock, pace) {
    const { h, f } = r, gait = GAITS[pace] ?? null, p = gait ? clock * gait.rate * TURN : 0, fast = pace === 'gallop';
    move(h, clock, gait);
    sit(f);
    const lean = fast ? 0.34 + Math.sin(p + 1) * 0.07 : pace === 'walk' ? 0.05 + Math.sin(p * 2) * 0.02 : Math.sin(clock * 2) * 0.012;
    torso(f, lean, 0, fast ? -0.26 : 0.02, pace ? 0 : Math.sin(clock * 0.45) * 0.5);
    f.hat.rotation.set(...f.tilt);
    f.body.position.y = (fast ? Math.max(0, Math.sin(p + 2.6)) * 1.6 : pace === 'walk' ? Math.sin(p * 2) * 0.35 : 0) * U;        // lifting out of the saddle
    f.spine.updateMatrix();
    hush(f);
    const swing = gait ? Math.sin(p) : 0;
    let held;
    if (f.kind === 'bow' || f.kind === 'shortbow') {
      const bow = V(11.5, 29, 6 + swing);
      place(f.weapon, bow, V(0.15, 1, fast ? 0.55 : 0.15), V(0, 0, 1));
      hand(f, 1, bow);
      strung(f, bow);
      held = V(-2.5, 27.5 + swing * 0.5, 11 + swing);
      hand(f, 0, held);
    } else {
      held = V(5, 28 + swing * 0.5, 11 + swing);
      if (f.shield) guard(f, V(10.5, 29, 6), V(0.8, 0, 0.6));
      else hand(f, 1, held);
      if (f.shield) held = V(9, 28, 7);
      if (f.kind === 'lance') {
        const grip = V(-11.5, 28, 6 + swing * 0.8);
        place(f.weapon, grip, fast ? V(0, 0.5, 1) : V(0, 1, 0.1), V(0, 0, 1));
        hand(f, 0, grip);
      } else {
        const grip = V(-11.5, fast ? 33 : 27, 6 + swing);
        place(f.weapon, grip, fast ? V(-0.15, 0.55, 0.8) : V(-0.1, 1, -0.28), V(0, 0.2, 1));
        hand(f, 0, grip);
      }
    }
    rein(r, held);
  }

  // ---------- Fighting from the saddle ----------
  const STRIKES = {
    // lance couched under the arm, and man and horse go in behind it
    lance: { period: 1.7, pose(r, t) {
      const { h, f } = r;
      const [z, lift, turn, lean, charge] = track(t, [[0, 3, 0.55, -0.1, 0.06, 0], [0.36, -1, 0.02, -0.35, 0.1, -2], [0.52, 11, -0.06, 0.2, 0.36, 5],
        [0.7, 11, -0.06, 0.2, 0.36, 5], [1, 3, 0.55, -0.1, 0.06, 0]], [2]);
      torso(f, lean, turn, -0.06, -turn);
      f.hat.rotation.set(...f.tilt);
      f.spine.updateMatrix();
      h.body.position.z = charge * U;
      const grip = V(-11.5, 29, z);
      place(f.weapon, grip, V(0.03, Math.sin(lift), Math.cos(lift)), V(1, 0, 0));
      const miss = Math.max(hand(f, 0, grip), guard(f, V(8, 31, 9), V(0.3, 0, 1)));
      rein(r, V(7, 29, 8));
      return miss;
    } },
    // up and back, then down past his right knee
    sabre: { period: 1.3, pose(r, t) {
      const { h, f } = r;
      const [x, y, z, ax, ay, az, turn, lean] = track(t, [[0, -11.5, 31, 6, -0.15, 1, 0.1, -0.1, 0.05], [0.36, -12, 43, -1, -0.3, 0.6, -0.75, -0.45, -0.06],
        [0.53, -13, 29, 10, -0.45, -0.55, 0.7, 0.35, 0.3], [0.69, -13, 29, 10, -0.45, -0.55, 0.7, 0.35, 0.3], [1, -11.5, 31, 6, -0.15, 1, 0.1, -0.1, 0.05]], [2]);
      torso(f, lean, turn, 0.14, -turn * 0.5);
      f.hat.rotation.set(...f.tilt);
      f.spine.updateMatrix();
      h.neck.rotation.x -= 0.06;
      const grip = V(x, y, z), held = V(5, 29, 11);
      place(f.weapon, grip, V(ax, ay, az), V(-0.2, -0.7, 0.65));
      const miss = Math.max(hand(f, 0, grip), hand(f, 1, held));
      rein(r, held);
      return miss;
    } },
    // draw to the jaw and let fly past the horse's ears
    bow: { period: 2.1, pose(r, t) {
      const { f } = r;
      const [bx, by, bz, hx, hy, hz, turn] = track(t, [[0, 8, 30, 10, -7, 43, -5, -0.3], [0.2, 1, 34, 14, -1, 34, 9, -0.55],
        [0.46, -2, 40, 17, -4, 41, 1, -0.95], [0.64, -2, 40, 17, -4, 41, 1, -0.95], [0.68, -2, 40, 17, -7, 42, -2, -0.95],
        [0.84, 4, 33, 13, -7, 43, -5, -0.6], [1, 8, 30, 10, -7, 43, -5, -0.3]]);
      torso(f, 0.08, turn, 0.04, -turn);
      f.hat.rotation.set(...f.tilt);
      f.spine.updateMatrix();
      hush(f);
      const grip = V(bx, by, bz), pull = V(hx, hy, hz);
      place(f.weapon, grip, V(0.1, 1, 0), V(0, 0, 1));
      const miss = Math.max(hand(f, 1, grip), hand(f, 0, pull));
      strung(f, grip, t >= 0.2 && t < 0.64 ? pull : undefined);
      const since = (t - 0.64) * this.period;
      f.arrow.visible = t >= 0.1 && t < 0.64 || since >= 0 && since < 0.2;
      f.arrow.position.copy(since >= 0 ? V(-4, 41, 1 + since * 420) : pull).multiplyScalar(U);
      f.arrow.quaternion.setFromUnitVectors(V(0, 1, 0), (since >= 0 || t < 0.2 ? V(0.08, -0.04, 1) : grip.clone().sub(pull)).normalize());
      rein(r, V(-3, 30, 7));
      return miss;
    } },
  };
  STRIKES.shortbow = STRIKES.bow;
  STRIKES.sword = STRIKES.knife = STRIKES.hatchet = STRIKES.sabre;

  function strike(r, clock) {
    const blow = STRIKES[r.f.kind];
    move(r.h, clock, null);
    sit(r.f);
    hush(r.f);
    return blow.pose(r, (clock / blow.period) % 1);
  }

  return { DESIGNS, GAITS, make, ride, strike, rein, STRIKES };
})();
