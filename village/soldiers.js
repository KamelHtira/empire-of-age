'use strict';
// Design attempts for the four fighters, built on the townsfolk's body: what they wear, what they
// carry, how they hold it on the march and how they strike with it. Lengths are in the little cubes.
window.Fighters = (() => {
  const P = window.People;
  const { U, sculpt, thing, stance, torso, reachArm, fromWaist, track, hash } = P;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tone = (color, by) => new THREE.Color(color).multiplyScalar(by).getHex();
  const speckle = (a, b, share = 0.4) => (x, y, z) => hash(x * 3 + Math.floor(y / 2), z * 5 + y, 19) < share ? b : a;

  const IRON = 0x8d97a5, EDGE = 0xd5dde8, STEEL = 0x6c737e, DARKSTEEL = 0x4f555f, GOLD = 0xf2c545, BRASS = 0xc99a3b;
  const WOOD = 0x8a5a2b, WOOD2 = 0x6b4226, LEATHER = 0x5a3620, TAN = 0x8a6238, LINEN = 0xe9dfc2, WHITE = 0xf4f1e6;
  const BLACK = 0x2a2a32, RED = 0xd23b3b, GREEN = 0x2f6b3c, GREEN2 = 0x24522f, DARK = 0x2b1b10;
  const MAIL = speckle(0x9aa2ae, 0x77808d, 0.45);

  // ---------- Things worn ----------
  const belt = (body, color = LEATHER, buckle = GOLD) => {
    body.paint((x, y) => y >= 26 && y < 28, color);
    for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 28, color);
    body.layer(1, (x, y) => y === 26 && Math.abs(x + 0.5) < 1.6, buckle);
  };
  // a cloth hung front and back over the shoulders, with a flap below the belt
  const tabard = (body, hips, color, mark) => {
    for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 38 && Math.abs(x + 0.5) < 4.4, color);
    hips.box(-4, 4, 15, 26, 4, 5, color).box(-4, 4, 15, 26, -5, -4, color).box(-4, 4, 15, 16, 4, 5, tone(color, 0.7));
    if (mark !== undefined) body.layer(1, (x, y) => Math.abs(x + 0.5) < 0.9 && y >= 30 && y < 36 || y >= 33 && y < 34 && Math.abs(x + 0.5) < 2.6, mark);
  };
  const breastplate = (body, color = STEEL) => {
    body.paint((x, y) => y >= 28 && y < 37, color);
    body.layer(1, (x, y) => y >= 29 && y < 37 && Math.abs(x + 0.5) < 5.2, color);
    body.layer(1, (x, y) => y >= 29 && y < 36 && Math.abs(x + 0.5) < 0.9, tone(color, 1.3));
    body.layer(-1, (x, y) => y >= 29 && y < 37 && Math.abs(x + 0.5) < 5, color);
  };
  const pauldrons = (f, color, rim) => f.arms.forEach(({ shoulder, side }) => {
    const s = sculpt().ball(side * 0.6, -0.4, 0, 3.6, 3.2, 3.7, color, 2.4, (x, y) => y >= -2);
    if (rim !== undefined) s.paint((x, y) => y === -2, rim);
    thing(shoulder, s);
  });
  const vambraces = (f, color, rim) => f.arms.forEach(({ elbow }) => {
    const s = sculpt().loft(-8, -2, () => [2.2, 2.4], color, 2.4);
    if (rim !== undefined) s.loft(-3, -2, () => [2.4, 2.6], rim, 2.4);
    thing(elbow, s);
  });
  const greaves = (f, color = IRON) => f.legs.forEach(({ knee }) => {
    thing(knee, sculpt().loft(-8, 0, () => [2.1, 2.1, 0, 0.6], color, 2.4).ball(0, 0, 1.6, 2.2, 2, 1.8, tone(color, 1.25), 2.2));
  });
  // arrows in a leather case, on the back or at the hip
  const quiver = (parent, at, lean) => {
    const [x, y, z] = at;
    const s = sculpt().loft(y, y + 14, () => [2.2, 2, x, z], LEATHER, 2.4).loft(y + 12, y + 14, () => [2.5, 2.3, x, z], TAN, 2.4);
    for (const [i, j, c] of [[-1, 0, WHITE], [1, -1, RED], [0, 1, WHITE]]) {
      s.box(x + i, x + i + 1, y + 14, y + 18, z + j, z + j + 1, WOOD).box(x + i, x + i + 1, y + 16, y + 19, z + j - 1, z + j + 2, c);
    }
    thing(parent, s, at).rotation.z = lean;
  };

  // ---------- Headgear ----------
  const dome = (color, low = 53) => sculpt().ball(0, 54, 0, 7.6, 6.6, 7.3, color, 2.4, (x, y) => y >= low);
  const nasalHelm = team => dome(IRON).loft(53, 55, () => [7.9, 7.6], STEEL, 2.6).box(-1, 1, 47, 54, 7, 8, IRON)
    .box(-1, 1, 59, 62, -1, 1, team);
  const roundHelm = team => dome(STEEL).loft(53, 54, () => [7.9, 7.6], BRASS, 2.6)
    .box(-8, -6, 45, 54, -2, 3, STEEL).box(6, 8, 45, 54, -2, 3, STEEL).box(-1, 1, 54, 63, -6, 5, team);
  const bucketHelm = team => {
    const s = sculpt().loft(42, 59, y => [y > 57 ? 6.4 : 7.4, y > 57 ? 6.2 : 7.4, 0, 0.3], IRON, 3.4);
    s.paint((x, y, z) => z > 3 && y === 50, DARK).paint((x, y, z) => z > 3 && (x === -1 || x === 0) && y >= 43 && y < 55 && y !== 50, BRASS)
      .paint((x, y, z) => z > 3 && y >= 44 && y < 47 && Math.abs(x + 0.5) > 2 && Math.abs(x + 0.5) < 5 && (x + y) % 2 === 0, DARK);
    return s.ball(0, 61, -2, 2.6, 4, 4, team, 2);
  };
  const kettleHat = () => dome(IRON, 54).loft(53, 55, () => [10.4, 10], STEEL, 2.2).loft(55, 56, () => [7.8, 7.5], DARKSTEEL, 2.6);
  const morion = feather => () => {
    const s = dome(IRON, 53).loft(53, 54, () => [8.8, 9.8], STEEL, 2.2);
    for (let z = -11; z < 11; z++) {                      // the brim curls up fore and aft
      const up = Math.round((Math.abs(z + 0.5) / 11) ** 3 * 4);
      if (up) s.box(-3, 3, 53, 54 + up, z, z + 1, STEEL);
    }
    s.ball(0, 58, -0.5, 1.2, 5, 7.5, EDGE, 2, (x, y) => y >= 59);
    if (feather) s.ball(1.5, 63, -6, 1.6, 4, 2.4, feather, 2);
    return s;
  };
  const hood = color => () => sculpt()
    .ball(0, 50, -0.8, 8.4, 9.6, 8, color, 2.8, (x, y, z) => y > 42 && (z < 1 || y > 53 && z < 6 || Math.abs(x + 0.5) > 6.6 && z < 3))
    .ball(0, 57, -5, 3.6, 3.4, 4, tone(color, 0.85), 2);
  const tricorn = team => {
    const s = sculpt();
    for (let z = -10; z < 12; z++) {                      // three corners: two behind the ears, one over the nose
      const half = z < -4 ? 10 : 10 - (z + 4) * 0.62;
      s.box(-Math.round(half), Math.round(half), 54, 55, z, z + 1, BLACK);
      for (const side of [-1, 1]) s.box(side > 0 ? Math.round(half) - 1 : -Math.round(half), side > 0 ? Math.round(half) : -Math.round(half) + 1, 55, 58, z, z + 1, z % 2 ? BLACK : GOLD);
    }
    return s.box(-10, 10, 55, 58, -10, -9, BLACK).loft(55, 59, () => [6.2, 6], tone(BLACK, 1.25), 2.4).ball(-7, 57, 4, 1.8, 1.8, 1.8, team, 2);
  };
  const plumedHat = team => sculpt().loft(54, 55, () => [11.4, 10.8], 0x4a3524, 2).loft(55, 60, y => [y > 58 ? 5 : 6.4, y > 58 ? 4.8 : 6.2], 0x5d4430, 2.4)
    .loft(55, 56, () => [6.6, 6.4], team, 2.4).box(-12, -10, 55, 57, -6, 6, 0x4a3524)
    .ball(7, 59, -3, 2, 3.4, 3, WHITE, 2).ball(8, 61, -7, 2, 3, 4, team, 2);
  const tallCap = team => sculpt().loft(54, 66, y => [y > 63 ? 3.4 : 6.8 - (y - 54) * 0.22, y > 63 ? 3 : 6.4 - (y - 54) * 0.3], team, 2.6)
    .loft(54, 56, () => [7.3, 7], BLACK, 2.6).box(-3, 3, 56, 62, 4, 6, BRASS).box(-1, 1, 62, 65, 3, 5, BRASS).ball(0, 66, 0, 2, 2.2, 2, WHITE, 2)
    .box(-5, 5, 53, 54, 6, 10, BLACK);
  const coif = head => head.ball(0, 48, 0, 7.7, 9.6, 7.2, MAIL, 2.6, (x, y, z) => y < 57 && !(z > 1 && y > 43 && y < 55 && Math.abs(x + 0.5) < 5.6));

  // Under a closed helm there is no head to draw: its hair and ears lay in the same places as the iron
  // and flickered through it. Only the chin below the rim stays.
  const helmed = head => { for (const k of [...head.cells.keys()]) if (Number(k.split(',')[1]) >= 42) head.cells.delete(k); };

  // ---------- The twelve ----------
  // look: what the townsfolk's builder takes; extra: what is strapped on after; arms: what is in his hands
  const DESIGNS = {
    soldier: [
      { name: 'Spear guard', note: 'as in the game now', arms: 'spear', shield: 'round', look: team => ({
        trousers: 0x55504a, cuff: LEATHER, shirt: MAIL, sleeve: 0x77808d, glove: LEATHER, beard: 'moustache', head: coif, hat: nasalHelm,
        dress(body, t, hips) { belt(body); tabard(body, hips, t, GOLD); belt(body); } }),
        extra(f) { vambraces(f, LEATHER, TAN); } },
      { name: 'Swordsman', arms: 'sword', shield: 'kite', look: team => ({
        trousers: 0x3f3a36, cuff: LEATHER, shirt: team, sleeve: tone(team, 0.65), glove: LEATHER, beard: 'full', hat: roundHelm,
        dress(body) { breastplate(body); belt(body, DARKSTEEL); } }),
        extra(f) { pauldrons(f, STEEL, BRASS); vambraces(f, STEEL); greaves(f); } },
      { name: 'Iron guard', arms: 'sword', shield: 'heater', look: team => ({
        trousers: 0x3c3f46, cuff: DARKSTEEL, shirt: MAIL, sleeve: 0x77808d, forearm: 0x77808d, glove: DARKSTEEL, beard: 'none', head: helmed, hat: bucketHelm,
        dress(body, t, hips) {
          for (const side of [1, -1]) body.layer(side, (x, y) => y >= 26 && y < 39, t);
          hips.loft(13, 26, y => [7.6 - (y - 13) * 0.06, 5.4 - (y - 13) * 0.04], t, 2.6).paint((x, y) => y === 13, GOLD);
          belt(body);
        } }),
        extra(f) { pauldrons(f, IRON, DARKSTEEL); vambraces(f, IRON); greaves(f); } },
    ],
    archer: [
      { name: 'Ranger', note: 'as in the game now', arms: 'bow', look: () => ({
        hair: 0x3a2414, hair2: 0x2c1b0f, trousers: 0x4a4034, cuff: LEATHER, shirt: GREEN, sleeve: GREEN2, glove: LEATHER, beard: 'full', hat: hood(GREEN),
        dress(body) {
          body.paint((x, y) => y >= 28 && y < 38 && Math.abs(x + 0.5) < 5.2, TAN);
          body.loft(36, 40, y => [7.4 - (y - 36) * 1.2, 4.8 - (y - 36) * 0.5], GREEN2, 2.4);
          belt(body);
        } }),
        extra(f) { quiver(f.spine, [-4, 2, -7], 0.45); vambraces(f, LEATHER, TAN); } },
      { name: 'Town bowman', arms: 'shortbow', look: team => ({
        hair: 0xb5772f, hair2: 0x95601f, trousers: 0x5b5048, cuff: TAN, shirt: speckle(LINEN, 0xd8c9a4, 0.3), sleeve: team, beard: 'none', hat: hood(team),
        dress(body) {
          for (const side of [1, -1]) body.layer(side, (x, y) => y >= 27 && y < 37 && (x + 40) % 3 === 0, 0xc7b78f, 0);
          body.loft(36, 41, y => [8 - (y - 36) * 1.1, 5.2 - (y - 36) * 0.45], team, 2.4);
          for (const side of [1, -1]) body.layer(side, (x, y) => y >= 28 && y < 38 && Math.abs(x + 0.5 - (y - 33)) < 1.2, LEATHER);
          belt(body);
        } }),
        extra(f) { quiver(f.pelvis, [-9, -5, -1], 0.5); vambraces(f, TAN); } },
      { name: 'War archer', arms: 'bow', look: team => ({
        trousers: 0x46403a, cuff: LEATHER, shirt: speckle(0xc4ab77, 0xab9361, 0.35), sleeve: 0x8d7648, glove: LEATHER, beard: 'moustache', hat: kettleHat,
        dress(body, t, hips) { tabard(body, hips, t, WHITE); belt(body); } }),
        extra(f) { quiver(f.spine, [4, 3, -7], -0.45); vambraces(f, LEATHER, BRASS); greaves(f, TAN); } },
    ],
    spikeman: [
      { name: 'Halberdier', note: 'as in the game now', arms: 'halberd', look: team => ({
        trousers: 0x4a3b2a, cuff: GOLD, shirt: (x, y) => (y + (x > 0 ? 0 : 1)) % 3 === 0 ? GOLD : team, sleeve: GOLD, glove: LEATHER, beard: 'full', hat: morion(RED),
        dress(body) { breastplate(body); belt(body, GOLD, DARK); } }),
        extra(f) { pauldrons(f, STEEL, GOLD); } },
      { name: 'Pikeman', arms: 'pike', look: team => ({
        trousers: team, cuff: WHITE, shirt: team, sleeve: WHITE, glove: LEATHER, beard: 'moustache', hat: morion(0),
        dress(body, t, hips) {
          breastplate(body, IRON);
          for (const x of [-7, 2]) hips.box(x, x + 5, 17, 26, 3, 5, STEEL).box(x, x + 5, 20, 21, 4, 5, DARKSTEEL);
          belt(body);
        } }),
        extra(f) { pauldrons(f, IRON); vambraces(f, IRON); greaves(f); } },
      { name: 'Bill guard', arms: 'glaive', look: team => ({
        trousers: 0x4a4540, cuff: LEATHER, shirt: speckle(team, tone(team, 0.8), 0.3), sleeve: tone(team, 0.6), glove: TAN, beard: 'full', head: coif, hat: kettleHat,
        dress(body, t, hips) {
          for (const side of [1, -1]) body.layer(side, (x, y) => y >= 27 && y < 38 && ((x + y) % 4 === 0 || (x - y) % 4 === 0), tone(t, 0.6), 0);
          hips.loft(16, 26, y => [7.4 - (y - 16) * 0.06, 5.2 - (y - 16) * 0.05], t, 2.6).paint((x, y) => y === 16, tone(t, 0.55));
          belt(body);
        } }),
        extra(f) { vambraces(f, LEATHER, IRON); greaves(f); } },
    ],
    musketeer: [
      { name: 'Town musketeer', note: 'as in the game now', arms: 'musket', look: team => ({
        trousers: 0x2f3340, cuff: WHITE, shirt: team, sleeve: tone(team, 0.55), glove: LEATHER, beard: 'moustache', hat: tricorn,
        dress(body, t, hips) {
          for (const side of [1, -1]) {
            body.layer(side, (x, y) => y >= 28 && y < 40 && (Math.abs(x + 0.5 - (y - 34) * 0.8) < 1.1 || Math.abs(x + 0.5 + (y - 34) * 0.8) < 1.1), WHITE);
          }
          hips.box(-7, -1, 16, 26, -6, -4, t).box(1, 7, 16, 26, -6, -4, t).box(-8, -6, 17, 26, -4, 2, t).box(6, 8, 17, 26, -4, 2, t);
          belt(body, WHITE, BRASS);
        } }),
        extra(f) { thing(f.pelvis, sculpt().box(-11, -8, -2, 4, -5, 1, BLACK).box(-11, -8, 3, 4, -5, 1, BRASS)); } },
      { name: 'Cavalier', arms: 'musket', look: team => ({
        hair: 0x4a2a12, hair2: 0x35190a, trousers: 0x6a4a2c, cuff: LEATHER, shirt: 0xb08850, sleeve: WHITE, glove: LEATHER, beard: 'moustache', hat: plumedHat,
        head(head) { head.ball(0, 45, -3, 7.6, 8, 4.4, speckle(0x4a2a12, 0x35190a), 2.6); head.box(-1, 1, 39, 43, 4, 7, 0x4a2a12); },
        dress(body, t, hips) {
          body.paint((x, y, z) => z > 0 && y >= 28 && y < 38 && Math.abs(x + 0.5) < 0.6, LEATHER);
          for (const side of [1, -1]) body.layer(side, (x, y) => y >= 27 && y < 40 && Math.abs(x + 0.5 - (y - 33) * 0.75) < 1.8, t);
          body.loft(38, 41, () => [4.6, 4], WHITE, 2.4);
          hips.loft(17, 26, y => [7.3 - (y - 17) * 0.06, 5 - (y - 17) * 0.04], 0xb08850, 2.6).paint((x, y, z) => z > 2 && Math.abs(x + 0.5) < 1, LEATHER);
          belt(body);
        } }),
        extra(f) { vambraces(f, LEATHER, TAN); f.legs.forEach(({ knee }) => thing(knee, sculpt().loft(-9, -2, y => [2.3 + (y + 9) * 0.1, 2.3 + (y + 9) * 0.1, 0, 0.3], LEATHER, 2.4))); } },
      { name: 'Grenadier', arms: 'musket', look: team => ({
        trousers: WHITE, cuff: BLACK, shirt: team, sleeve: WHITE, glove: WHITE, beard: 'none', tilt: [0, 0, 0], hat: tallCap,
        dress(body, t, hips) {
          body.layer(1, (x, y) => y >= 27 && y < 39 && Math.abs(x + 0.5) < 3, WHITE);
          body.layer(1, (x, y) => y >= 28 && y < 38 && y % 3 === 0 && Math.abs(Math.abs(x + 0.5) - 1.5) < 0.6, BRASS, 0);
          hips.box(-7, -2, 15, 26, -6, -4, t).box(2, 7, 15, 26, -6, -4, t).box(-8, -6, 16, 26, -4, 3, t).box(6, 8, 16, 26, -4, 3, t);
          belt(body, WHITE, BRASS);
        } }),
        extra(f) {
          for (const { shoulder, side } of f.arms) thing(shoulder, sculpt().ball(side * 0.8, 1, 0, 3.4, 1.4, 2.6, GOLD, 2.4));
          greaves(f, BLACK);
        } },
    ],
  };

  // ---------- What is carried ----------
  function weapon(kind) {
    const s = sculpt();
    const shaft = (from, to) => s.box(-1, 1, from, to, -1, 1, WOOD);
    const point = (from, long, wide, color = EDGE) => {
      for (let y = 0; y < long; y++) {
        const w = Math.max(1, Math.round(wide * Math.min(1, (y + 1) / 2, (long - y) / (long * 0.7))));
        s.box(-1, 1, from + y, from + y + 1, -w, w, color);
      }
    };
    if (kind === 'spear') { shaft(-22, 25); s.box(-1, 1, 23, 25, -2, 2, LEATHER); point(25, 9, 3); }
    if (kind === 'pike') { shaft(-24, 44); s.box(-1, 1, 40, 44, -1, 1, DARKSTEEL); point(44, 8, 2); }
    if (kind === 'halberd') {
      shaft(-22, 32);
      for (let y = 22; y < 33; y++) s.box(-1, 1, y, y + 1, 1, 4 + Math.round(4 * Math.sqrt(1 - ((y - 27) / 6) ** 2)), y % 10 === 2 ? IRON : EDGE);
      s.box(-1, 1, 25, 29, -5, -1, IRON).box(-1, 1, 23, 25, -6, -4, IRON).box(-1, 1, 21, 32, -1, 1, STEEL);
      point(32, 10, 2);
    }
    if (kind === 'glaive') {
      shaft(-22, 27);
      s.box(-1, 1, 25, 28, -3, 3, BRASS);
      for (let y = 28; y < 44; y++) {
        const k = (y - 28) / 16, front = Math.round(2 + 3 * Math.sin(k * Math.PI * 0.8)), back = Math.round(-2 + k * 3);
        s.box(-1, 1, y, y + 1, Math.min(back, front - 1), front, EDGE).box(-1, 1, y, y + 1, back, back + 1, IRON);
      }
      s.box(-1, 1, 32, 34, -4, -1, IRON);
    }
    if (kind === 'sword') {
      s.box(-1, 1, -4, 3, -1, 1, LEATHER).box(-1, 1, -6, -4, -2, 2, GOLD).box(-1, 1, 3, 5, -5, 5, GOLD).box(-1, 1, 5, 23, -2, 2, EDGE)
        .box(-1, 1, 5, 20, -1, 1, IRON).box(-1, 1, 23, 25, -1, 1, EDGE);
    }
    if (kind === 'longsword' || kind === 'greatsword') {          // a knight's: longer and broader, to be seen from far off
      const great = kind === 'greatsword', long = great ? 34 : 28, wide = great ? 3 : 2;
      s.box(-1, 1, -5, 3, -1, 1, LEATHER).box(-1, 1, -8, -5, -2, 2, GOLD).box(-1, 1, 3, 5, great ? -7 : -6, great ? 7 : 6, GOLD);
      s.box(-1, 1, 5, long, -wide, wide, EDGE).box(-1, 1, 5, long - 5, -1, 1, IRON).box(-1, 1, long, long + 2, 1 - wide, wide - 1, EDGE)
        .box(-1, 1, long + 2, long + 4, -1, 1, EDGE);
    }
    if (kind === 'musket') {
      s.box(-1, 1, -11, -7, -5, 1, WOOD2).box(-1, 1, -7, -3, -3, 1, WOOD2).box(-1, 1, -3, 15, -1, 1, WOOD).box(-1, 1, 2, 30, 0, 2, DARKSTEEL)
        .box(-1, 1, 28, 30, -1, 3, IRON).box(-1, 1, -12, -11, -5, 1, BRASS).box(-1, 1, 1, 4, -3, -1, BRASS).box(-1, 1, 13, 15, -1, 2, BRASS);
    }
    if (kind === 'lance') {                              // a horseman's: long, a hand guard, the town's pennon is added by the rider
      s.box(-1, 1, -12, 46, -1, 1, WOOD2).box(-2, 2, 4, 6, -2, 2, IRON).box(-1, 1, -14, -12, -1, 1, DARKSTEEL);
      point(46, 8, 2);
    }
    if (kind === 'sabre') {
      s.box(-1, 1, -4, 3, -1, 1, LEATHER).box(-1, 1, -5, -4, -2, 2, GOLD).box(-1, 1, 3, 4, -3, 4, GOLD).box(-1, 1, -4, 3, 3, 4, GOLD);
      for (let y = 4; y < 27; y++) {
        const back = Math.round(((y - 4) / 23) ** 2 * -5);
        s.box(-1, 1, y, y + 1, back - 1, back + (y > 23 ? 1 : 2), EDGE).box(-1, 1, y, y + 1, back - 1, back, IRON);
      }
    }
    if (kind === 'knife') {
      s.box(-1, 1, -3, 2, -1, 1, LEATHER).box(-1, 1, 2, 3, -3, 3, BRASS).box(-1, 1, 3, 14, -1, 2, EDGE).box(-1, 1, 3, 13, -1, 0, IRON);
    }
    if (kind === 'hatchet') {
      s.box(-1, 1, -4, 16, -1, 1, WOOD).box(-1, 1, -5, -4, -1, 1, LEATHER).box(-1, 1, 11, 17, 1, 5, IRON).box(-1, 1, 10, 18, 5, 7, EDGE);
    }
    const bow = kind === 'bow' || kind === 'shortbow', tall = kind === 'bow' ? 19 : 14;
    if (bow) {
      for (let y = -tall; y < tall; y++) {
        const k = (y + 0.5) / tall, z = -Math.round(k * k * 6) + (Math.abs(k) > 0.85 ? 1 : 0);
        s.box(0, 1, y, y + 1, z - 1, z + 1, Math.abs(y + 0.5) < 3 ? LEATHER : Math.abs(k) > 0.9 ? DARK : kind === 'bow' ? WOOD : TAN);
      }
    }
    const group = new THREE.Group();
    group.add(thing(new THREE.Group(), s));
    group.tall = tall;
    return group;
  }
  function shield(kind, team) {
    const s = sculpt();
    for (let y = -12; y < 11; y++) {
      // half the width at this height
      const half = kind === 'round' ? (Math.abs(y + 0.5) < 9 ? Math.sqrt(81 - (y + 0.5) ** 2) : 0)
        : kind === 'kite' ? (y > 4 ? 7 - (y - 4) ** 2 * 0.1 : 7 + Math.min(0, (y - 4) * 0.4))
          : y > -2 ? 7 : 7 * Math.sqrt(Math.max(0, 1 - ((y + 2) / 10) ** 2));
      for (let x = -Math.round(half); x < Math.round(half); x++) {
        const rim = x === -Math.round(half) || x === Math.round(half) - 1 || y === 10 || Math.abs(x + 0.5) > half - 1.2;
        const cross = kind === 'kite' ? Math.abs(x + 0.5) < 1.2 || y >= 2 && y < 4 : kind === 'heater' ? Math.abs(Math.abs(x + 0.5) - (y + 5) * 0.6) < 1.2 : false;
        const face = kind === 'round' ? (Math.abs(x + 0.5) < 1 || Math.abs(y + 0.5) < 1 ? tone(team, 0.6) : x % 3 === 0 ? tone(team, 0.85) : team) : cross ? GOLD : team;
        s.set(x, y, 2, rim ? (kind === 'round' ? IRON : STEEL) : face).set(x, y, 1, WOOD2);
      }
    }
    if (kind === 'round') s.ball(0, 0, 3.4, 2.8, 2.8, 2, EDGE, 2.2, (x, y, z) => z >= 3);
    const group = new THREE.Group();
    group.add(thing(new THREE.Group(), s));
    return group;
  }
  const stick = (color, w = 0.5) => {                    // a thin rod, a cube long, to be stretched between two points
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * U, U, w * U), new THREE.MeshLambertMaterial({ color }));
    return mesh;
  };
  const between = (mesh, a, b) => {
    const way = b.clone().sub(a);
    mesh.position.copy(a).add(b).multiplyScalar(U / 2);
    mesh.scale.y = Math.max(0.01, way.length());
    mesh.quaternion.setFromUnitVectors(V(0, 1, 0), way.normalize());
  };

  // ---------- Making one ----------
  function make(design, team) {
    const look = design.look(team);
    look.tilt ??= [0, 0, 0];
    const f = P.build(team, look);
    design.extra?.(f, team);
    f.kind = design.arms;
    const kind = design.arms;
    f.weapon = weapon(kind);
    f.body.add(f.weapon);
    if (design.shield) {
      f.shield = shield(design.shield, team);
      f.body.add(f.shield);
    }
    if (kind === 'bow' || kind === 'shortbow') {
      f.strings = [stick(WHITE, 0.4), stick(WHITE, 0.4)];
      f.arrow = new THREE.Group();
      const a = sculpt().box(0, 1, 0, 24, 0, 1, TAN).box(-1, 2, 23, 25, 0, 1, EDGE).box(0, 1, 25, 27, 0, 1, EDGE).box(-1, 2, 1, 6, 0, 1, RED).box(0, 1, 1, 6, -1, 2, WHITE);
      f.arrow.add(thing(new THREE.Group(), a, [0.5, 0, 0.5]));
      f.arrow.children[0].position.set(0, 0, 0);
      f.body.add(...f.strings, f.arrow);
    }
    if (kind === 'musket') {
      f.flash = thing(f.body, sculpt().ball(0, 0, 0, 3, 3, 4, 0xfff1a8, 2).ball(0, 0, 4, 2, 2, 3, 0xffa531, 2).box(-5, 5, -1, 1, 0, 2, 0xffd75e).box(-1, 1, -5, 5, 0, 2, 0xffd75e));
      f.smoke = Array.from({ length: 14 }, (_, i) => {
        const puff = new THREE.Mesh(new THREE.BoxGeometry(U * 2.6, U * 2.6, U * 2.6), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xd9d6cf : 0xb9b6b0, transparent: true }));
        f.body.add(puff);
        return puff;
      });
      f.rod = stick(IRON, 0.8);
      f.body.add(f.rod);
    }
    return f;
  }

  // a weapon's grip at `grip` (cubes, as the body sees it), pointing `along`, its edge toward `face`
  function place(object, grip, along, face) {
    const y = along.clone().normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize();
    object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
    object.position.copy(grip).multiplyScalar(U);
    return t => grip.clone().addScaledVector(y, t);
  }
  // put a hand there; arms[0] is his right. Gives back how far short it falls
  const hand = (f, i, at) => reachArm(f.arms[i], fromWaist(f, at));
  const guard = (f, grip, out) => {                      // the shield arm
    place(f.shield, grip, V(0, 1, 0), out);
    return hand(f, 1, grip);
  };
  function strung(f, grip, nock) {                       // the bowstring, pulled to `nock` (cubes, in the body), or slack
    const tall = f.weapon.tall, local = y => V(0, y, -5).applyQuaternion(f.weapon.quaternion).add(grip);
    const mid = nock ?? local(0);
    between(f.strings[0], local(tall - 1), mid);
    between(f.strings[1], mid, local(1 - tall));
  }
  const hush = f => {
    if (f.flash) {
      f.flash.visible = f.rod.visible = false;
      for (const puff of f.smoke) puff.visible = false;
    }
    if (f.arrow) f.arrow.visible = false;
  };

  // ---------- On the march, and standing ----------
  // after the walking or idling pose: the arms that hold something take hold of it
  function carry(f, phase, pace) {
    f.spine.updateMatrix();
    hush(f);
    const swing = Math.sin(phase * Math.PI * 2) * pace, k = f.kind;
    if (f.shield) guard(f, V(10.5, 26 + swing * 0.5, 4 - swing), V(0.65, 0, 0.75));
    if (k === 'spear' || k === 'pike' || k === 'halberd' || k === 'glaive') {
      const grip = V(-11.5, 24.6 + 2.6 * pace, 3.5 + swing * 1.2);
      place(f.weapon, grip, V(0, 1, 0.02 + 0.08 * pace), V(0, 0, 1));
      hand(f, 0, grip);
    } else if (k === 'sword') {
      const grip = V(-11, 22.5, 3 + swing * 2.5);
      place(f.weapon, grip, V(-0.12, -0.3, 1), V(0, 1, 0.3));
      hand(f, 0, grip);
    } else if (k === 'musket') {
      const grip = V(-10, 27, 6 + swing * 0.5);
      place(f.weapon, grip, V(-0.04, 1, -0.55), V(0, 0.55, 1));
      hand(f, 0, grip);
    } else {
      const grip = V(10.8, 23, 3 - swing * 2.5);
      place(f.weapon, grip, V(0.12, 1, 0.12), V(0, 0, 1));
      hand(f, 1, grip);
      strung(f, grip);
    }
  }

  // ---------- Striking ----------
  // each gives back how far a hand or a boot fell short of its place
  const STRIKES = {
    spear: { period: 1.25, pose(f, t) {
      const [x, y, z, turn, lean] = track(t, [[0, -11, 31, 2, -0.2, 0.08], [0.36, -11.5, 31, -5, -0.5, 0.02], [0.5, -6, 32, 11, 0.3, 0.22],
        [0.66, -6, 32, 11, 0.3, 0.22], [1, -11, 31, 2, -0.2, 0.08]], [2]);
      const short = stance(f, 2.2, [0, (z - 2) * 0.12], [[-1.5, -4], [1.5, 5]]);
      torso(f, lean, turn, 0.04, -turn);
      f.hat.rotation.set(...f.tilt);
      const grip = V(x, y, z);
      place(f.weapon, grip, V(0.05, -0.03, 1), V(1, 0, 0));
      return Math.max(short, hand(f, 0, grip), guard(f, V(6.5, 31, 10), V(0.1, 0, 1)));
    } },
    sword: { period: 1.2, pose(f, t) {
      const [x, y, z, ax, ay, az, turn, lean] = track(t, [[0, -11, 31, 5, -0.1, 1, 0.4, -0.15, 0.06], [0.36, -12, 41, -2, -0.25, 0.5, -0.85, -0.5, -0.04],
        [0.52, -4, 29, 11, 0.6, -0.4, 0.75, 0.35, 0.24], [0.68, -4, 29, 11, 0.6, -0.4, 0.75, 0.35, 0.24], [1, -11, 31, 5, -0.1, 1, 0.4, -0.15, 0.06]], [2]);
      const short = stance(f, 2.2, [0, turn * 1.5], [[-2, -3.5], [2, 4.5]]);
      torso(f, lean, turn, 0.08, -turn * 0.8);
      f.hat.rotation.set(...f.tilt);
      const grip = V(x, y, z);
      place(f.weapon, grip, V(ax, ay, az), V(0.3, -0.7, 0.6));
      return Math.max(short, hand(f, 0, grip), guard(f, V(8, 30 - turn * 2, 9), V(0.3, 0, 1)));
    } },
    // up over the head in both hands, and down
    halberd: { period: 1.7, pose(f, t) {
      const [x, y, z, lift, turn, lean, sit] = track(t, [[0, -5, 30, 6, 0.3, -0.1, 0.06, 1.4], [0.38, -5, 37, 0, -0.7, -0.35, -0.08, 0.8],
        [0.53, -3, 28, 7, 1.75, -0.1, 0.36, 3], [0.7, -3, 28, 7, 1.75, -0.1, 0.36, 3], [1, -5, 30, 6, 0.3, -0.1, 0.06, 1.4]], [2]);
      const short = stance(f, sit, [0, 0], [[-2, -3], [2, 4]]);
      torso(f, lean, turn, 0.2, -turn * 0.8);
      f.hat.rotation.set(...f.tilt);
      const along = V(0, Math.cos(lift), Math.sin(lift));
      const at = place(f.weapon, V(x, y, z), along, V(0, -Math.sin(lift), Math.cos(lift)));
      return Math.max(short, hand(f, 0, at(-3)), hand(f, 1, at(4)));
    } },
    // set low and driven straight in
    pike: { period: 1.5, pose(f, t) {
      const [z, turn, lean, sit] = track(t, [[0, 4, -0.7, 0.1, 2.2], [0.4, 1, -0.85, 0.02, 1.6], [0.55, 9, -0.5, 0.26, 3.4],
        [0.72, 9, -0.5, 0.26, 3.4], [1, 4, -0.7, 0.1, 2.2]], [2]);
      const short = stance(f, sit, [0, (z - 4) * 0.25], [[-2, -5], [2, 5]]);
      torso(f, lean, turn, 0.06, -turn);
      f.hat.rotation.set(...f.tilt);
      const at = place(f.weapon, V(-5, 29, z), V(0.22, 0.02, 1), V(1, 0, -0.22));
      return Math.max(short, hand(f, 0, at(0)), hand(f, 1, at(8)));
    } },
    // a wide level cut from his right across to his left
    glaive: { period: 1.6, pose(f, t) {
      const [x, z, swing, turn, lean] = track(t, [[0, -6, 5, -0.6, -0.3, 0.08], [0.36, -6, 3, -1.2, -0.7, 0.02], [0.56, -2, 8, 0.55, 0.15, 0.22],
        [0.72, -2, 8, 0.6, 0.15, 0.22], [1, -6, 5, -0.6, -0.3, 0.08]], [2]);
      const short = stance(f, 2.4, [-turn, 0], [[-3, -2.5], [2.5, 3.5]]);
      torso(f, lean, turn, 0.1, -turn * 0.8);
      f.hat.rotation.set(...f.tilt);
      const along = V(Math.sin(swing), 0.06, Math.cos(swing));
      const at = place(f.weapon, V(x, 29, z), along, V(Math.cos(swing), 0, -Math.sin(swing)));
      return Math.max(short, hand(f, 0, at(-3)), hand(f, 1, at(3)));
    } },
    // take an arrow, set it on the string, draw to the jaw, hold, let fly
    bow: { period: 2.3, pose(f, t) {
      const [bx, by, bz, hx, hy, hz, turn] = track(t, [[0, 6, 28, 10, -7, 43, -5, -0.3], [0.2, 0, 33, 14, -1, 33, 9, -0.55],
        [0.46, -2, 39, 17, -4, 40, 1, -0.95], [0.64, -2, 39, 17, -4, 40, 1, -0.95], [0.68, -2, 39, 17, -7, 41, -2, -0.95],
        [0.84, 3, 32, 13, -7, 43, -5, -0.6], [1, 6, 28, 10, -7, 43, -5, -0.3]]);
      const short = stance(f, 1.2, [0, 0], [[-2.5, -3], [2, 4]]);
      torso(f, 0.04, turn, 0.04, -turn);
      f.hat.rotation.set(...f.tilt);
      hush(f);
      const grip = V(bx, by, bz), pull = V(hx, hy, hz);
      place(f.weapon, grip, V(0.06, 1, 0), V(0, 0, 1));
      const miss = Math.max(hand(f, 1, grip), hand(f, 0, pull));
      const drawing = t >= 0.2 && t < 0.64;
      strung(f, grip, drawing ? pull : undefined);
      const since = (t - 0.64) * this.period;
      f.arrow.visible = t >= 0.1 && t < 0.64 || since >= 0 && since < 0.2;
      const nock = since >= 0 ? V(-4, 40, 1 + since * 420) : pull;
      const way = since >= 0 || t < 0.2 ? V(0.08, -0.04, 1) : grip.clone().sub(pull).normalize();
      f.arrow.position.copy(nock).multiplyScalar(U);
      f.arrow.quaternion.setFromUnitVectors(V(0, 1, 0), way.normalize());
      return Math.max(short, miss);
    } },
    // level it, fire, take the kick, stand it on its butt and ram home the next
    musket: { period: 3.4, pose(f, t) {
      const [gx, gy, gz, ax, ay, az, turn, lean] = track(t, [[0, -6, 30, 8, 0, 0.5, 1, -0.35, 0.04], [0.14, -4, 38, 5, 0, 0, 1, -0.65, 0.1],
        [0.3, -4, 38, 5, 0, 0, 1, -0.65, 0.1], [0.34, -4, 38.5, 2, 0, 0.14, 1, -0.6, -0.08], [0.46, -4, 36, 4, 0, 0.1, 1, -0.55, 0],
        [0.6, -8, 12, 9, 0.03, 1, -0.06, -0.4, 0.06], [0.9, -8, 12, 9, 0.03, 1, -0.06, -0.4, 0.06], [1, -6, 30, 8, 0, 0.5, 1, -0.35, 0.04]]);
      const short = stance(f, 1.6, [0, 0], [[-2, -3.5], [2, 4]]);
      torso(f, lean, turn, t > 0.6 ? -0.05 : 0.14, -turn * 0.95);
      f.hat.rotation.set(...f.tilt);
      hush(f);
      const grip = V(gx, gy, gz);
      const at = place(f.weapon, grip, V(ax, ay, az), V(0, az, -ay));
      let miss = 0;
      // how far along the gun each hand is: trigger and fore-stock to shoot, up by the mouth to load
      const [right, left] = track(t, [[0, -1, 10], [0.46, -1, 10], [0.53, 7, 15], [0.6, 29, 19], [0.9, 29, 19], [0.95, 1, 12], [1, -1, 10]]);
      if (t > 0.6 && t < 0.9) {                           // the ramrod, up and down
        const stroke = Math.abs(Math.sin((t - 0.6) / 0.3 * Math.PI * 3)), top = at(31 + stroke * 5);
        f.rod.visible = true;
        between(f.rod, at(24), top);
        miss = Math.max(hand(f, 0, top), hand(f, 1, at(19)));
      } else miss = Math.max(hand(f, 0, at(right)), hand(f, 1, at(left)));
      const since = (t - 0.3) * this.period, muzzle = V(-4, 38.5, 5 + 31);
      if (since >= 0 && since < 0.09) {
        f.flash.visible = true;
        f.flash.position.copy(muzzle).multiplyScalar(U);
        f.flash.scale.setScalar(1 + since * 8);
      }
      if (since >= 0 && since < 1.1) {
        f.smoke.forEach((puff, i) => {
          const far = 1 - Math.exp(-since * 5);
          puff.visible = true;
          puff.position.set(muzzle.x + (hash(i, 71) - 0.5) * 12 * far, muzzle.y + (hash(i, 72) - 0.3) * 9 * far + since * 5,
            muzzle.z + (2 + hash(i, 73) * 18) * far).multiplyScalar(U);
          puff.scale.setScalar(0.6 + since * 1.6);
          puff.material.opacity = Math.max(0, 0.9 - since * 0.8);
        });
      }
      return Math.max(short, miss);
    } },
  };
  STRIKES.shortbow = STRIKES.bow;

  // the hands, for those who fight from the saddle
  const grip = { place, hand, guard, strung, hush, between };

  return { DESIGNS, make, grip, carry, strike: (f, clock) => STRIKES[f.kind].pose(f, (clock / STRIKES[f.kind].period) % 1), STRIKES };
})();
