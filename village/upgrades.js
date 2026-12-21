'use strict';
// Part of the game (game.html): what upgrades add to the watchtower, the mill, the cotton farm and the guns, drawn in little blocks.
//  - The mill's plough and great sails and the cotton farm's gin are the same kind of thing, in soft rounded shapes and cream colours.
//  - Tower upgrades (high roof, twin arrows, fire arrows) are three small voxel models laid over the tower,
//    built on the same grid and middle as the tower, so each fits exactly.
//  - The cannon upgrades used to paint the whole barrel one flat colour; now they add bronze bands, a
//    studded iron shield with a hole for the barrel, and gold bands on the long gun. The barrel itself keeps its look.
(() => {
  // ---------- The watchtower ----------
  // Same grid as the tower (24 across and deep) and the same middle, but taller so a steeple fits above it.
  // Colours (see KIT_COLOURS): 1-4 roof tiles in the owner's colour, 7 timber, 17 brass, 18 iron, 20 cloth, 21 fire, 28 sawn wood.
  const WOOD = 28, IRON = 18, BRASS = 17, CLOTH = 20, FIRE = 21;
  // A margin of 8 blocks all round, so things can hang out past the walls; everything below is written in the tower's own
  // numbers and shifted in here, and the middle stays the tower's middle
  const MARGIN = 8;
  const towerKit = () => {
    const k = voxelKit(24 + MARGIN * 2, 24 + MARGIN * 2, 80), m = MARGIN;
    return {
      put: (x, y, z, colour) => k.put(x + m, y + m, z, colour),
      fill: (x0, x1, y0, y1, z0, z1, colour) => k.fill(x0 + m, x1 + m, y0 + m, y1 + m, z0, z1, colour),
      spire: (cx, cy, half, base, height) => k.spire(cx + m, cy + m, half, base, height),
      done: k.done,
    };
  };
  // A place on one of the four sides of the deck: u runs along the side, v outwards from a post 4 blocks in from the edge
  const onSide = (side, u, v) => ({
    front: [11 + u, 4 - v], back: [12 - u, 19 + v], left: [4 - v, 11 + u], right: [19 + v, 12 - u],
  })[side];
  const SIDES = ['front', 'back', 'left', 'right'];
  const crossbowBolts = [0, 1];                                // twin arrows: two bolts side by side

  // the timber platform and its two braces, in the middle of one wall (shared by the arrows and the fire)
  const platform = put => {
    for (let u = -4; u <= 5; u++) for (let v = 0; v <= 6; v++) put(u, v, 27, (u + v) % 3 ? 28 : 12);   // planks
    for (let v = 0; v <= 6; v += 2) for (const u of [-4, 5]) put(u, v, 26, 7);                          // joists
    for (let u = -4; u <= 5; u++) put(u, 7, 27, 7);                                                      // the front beam
    for (const u of [-3, 4]) for (let t = 0; t <= 5; t++) put(u, t, 21 + t, 7);                      // braces up to it
  };
  const TOWER_PARTS = {
    // a taller steeple: a gilded ball on the old tip, a slim second spire above it, a pole and a pennant
    towerHeight() {
      const k = towerKit(), c = 11.5;
      for (let z = 58; z <= 61; z++) {
        for (let x = 10; x <= 13; x++) {
          for (let y = 10; y <= 13; y++) {
            const corner = (x === 10 || x === 13) && (y === 10 || y === 13);
            if (corner && (z === 58 || z === 61)) continue;      // a rounded ball
            k.put(x, y, z, BRASS);
          }
        }
      }
      k.spire(c, c, 4, 62, 9);
      k.fill(11, 12, 11, 12, 71, 78, BRASS);
      k.fill(13, 19, 11, 11, 74, 77, 2);                           // a pennant in the owner's colour
      k.fill(13, 19, 11, 11, 77, 77, 4);
      return k.done();
    },
    // a timber platform braced out from the middle of each wall, with a crossbow and two bolts on it. It juts out
    // under the deck so it can be seen from the game's camera, which looks down on the roof
    towerArrows() {
      const k = towerKit();
      for (const side of SIDES) {
        const put = (u, v, z, colour) => { const [x, y] = onSide(side, u, v); k.put(x, y, z, colour); };
        platform(put);
        for (const u of [0, 1]) for (const z of [28, 29]) put(u, 3, z, 7);                  // the post it turns on
        for (let v = 1; v <= 6; v++) for (const u of [0, 1]) put(u, v, 30, WOOD);          // stock
        for (let u = -4; u <= 5; u++) put(u, 5, 30, u < -2 || u > 3 ? IRON : WOOD);         // the bow across the front
        for (let u = -3; u <= 4; u++) put(u, 3 + (Math.abs(u - 0.5) > 2.5 ? 1 : 0), 30, CLOTH);   // string, pulled back
        for (const u of crossbowBolts) {
          for (let v = 2; v <= 6; v++) put(u, v, 31, WOOD);
          put(u, 7, 31, IRON);                                                           // iron heads
          put(u, 1, 31, CLOTH); put(u, 1, 32, CLOTH);                                    // feathers
        }
      }
      return k.done();
    },
    // an iron brazier with a real flame at each end of the platform, and flames on the bolt heads
    towerFire() {
      const k = towerKit();
      for (const side of SIDES) {
        const put = (u, v, z, colour) => { const [x, y] = onSide(side, u, v); k.put(x, y, z, colour); };
        for (const u of [-4, 5]) {
          put(u, 6, 28, IRON); put(u, 6, 29, IRON);
          for (const du of [-1, 0, 1]) for (const dv of [-1, 0, 1]) if (du || dv) put(u + du, 6 + dv, 30, IRON);
          put(u, 6, 30, FIRE);
          put(u, 6, 31, FIRE); put(u, 6, 32, FIRE);
          put(u, 6, 33, 19);                                                        // a yellow tip
        }
        for (const u of crossbowBolts) { put(u, 8, 31, FIRE); put(u, 9, 31, FIRE); put(u, 8, 32, FIRE); }
      }
      return k.done();
    },
  };

  // ---------- The mill and the cotton farm: soft, rounded, cream and timber ----------
  const ball = (k, cx, cy, cz, r, colour) => {                  // a rounded heap: whatever is inside a sphere
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
        for (let z = Math.max(0, Math.floor(cz - r)); z <= Math.ceil(cz + r); z++) {
          if (Math.hypot(x - cx, y - cy, (z - cz) * 1.15) <= r) k.put(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
        }
      }
    }
  };
  const SACK = (x, y, z) => (x + y + z) % 5 ? 20 : 5;

  // 80 x 80 blocks of 0.125, like the mill's wheat field and centred the same way. The path to the door runs up the
  // middle of the field (blocks 37 to 43, front at the low end), so the plough stands on it.
  const MILL_PARTS = {
    millPlough() {
      const k = voxelKit(80, 80, 24);
      for (const x of [38, 41]) k.fill(x, x, 6, 18, 0, 1, 28);                          // two long runners
      k.fill(39, 40, 8, 21, 3, 3, 12);                                                    // the beam
      for (const y of [9, 16]) for (const x of [38, 41]) k.fill(x, x, y, y, 2, 3, 28);      // posts joining them
      for (const y of [9, 16]) k.fill(38, 41, y, y, 3, 3, 12);
      for (let t = 0; t < 4; t++) k.fill(39, 40, 4 + t, 4 + t, 0, 1, 29);                 // the share, narrowing to a point
      k.fill(38, 41, 7, 8, 0, 1, 29);
      k.fill(39, 40, 11, 11, 1, 5, 29);                                                   // the coulter, a blade standing up
      for (let t = 0; t <= 5; t++) for (const x of [38, 41]) k.put(x, 18 + t, 3 + t, 12); // the two handles, rising
      k.fill(38, 41, 24, 24, 8, 8, 28);                                                   // and the grip across them
      for (const [x, y] of [[41, 24], [42, 27], [37, 28]]) {                              // a few sacks of seed beside it
        ball(k, x + 1.5, y + 0.5, 1.4, 2.1, SACK);
        k.put(x + 1, y, 3, 13);
      }
      return k.done();
    },
  };
  // One arm of the great sails, pointing up (the mill turns four of them). 14 across, 3 deep, 32 long, of 0.1;
  // its middle is on the spar and the bottom is the hub.
  const sailArm = () => {
    const k = voxelKit(14, 3, 34);
    k.fill(6, 7, 1, 1, 0, 32, 7);                                                         // the spar
    k.fill(6, 7, 1, 1, 31, 33, 18);                                                       // iron tip
    for (let z = 7; z <= 29; z++) {                                                       // soft cloth with a few slats
      const widest = z > 26 ? 5 : z > 24 ? 6 : 7;
      for (let x = 8; x < 8 + widest - 1; x++) {
        const edge = x === 8 + widest - 2;
        k.put(x, 1, z, edge ? 7 : z % 4 === 0 ? 7 : z > 26 ? 3 : (x + z) % 7 === 0 ? 5 : 20);
      }
    }
    k.fill(8, 12, 1, 1, 7, 7, 7);
    return k.done();
  };
  // a brass cap for the middle of the sails: a round disc
  const sailHub = () => {
    const k = voxelKit(8, 4, 8);
    for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) {
      const d = Math.hypot(x - 3.5, z - 3.5);
      if (d < 3.6) k.fill(x, x, 1, 2, z, z, d > 3 ? 7 : 17);
    }
    return k.done();
  };

  // 102 x 102 blocks of 0.1, the farmhouse's own grid. Free ground to the right of the house, in front of the side rows.
  const COTTON_PARTS = {
    cottonGin() {
      const k = voxelKit(102, 102, 40);
      k.walls(66, 71, 47, 57, 5, 8);                                                       // a little gin house beside the farm
      k.roof('x', 64, 73, 45, 59, 9, 0.9, [66, 71, 47, 57]);
      k.fill(67, 70, 46, 46, 0, 5, 12);                                                    // a wide timber door in front
      for (const x of [67, 70]) k.fill(x, x, 46, 46, 0, 5, 7);
      k.fill(67, 70, 46, 46, 6, 6, 7);
      // the drive wheel, round and spoked, in front of its wall
      const cx = 68.5, cz = 8;
      for (let x = 62; x <= 75; x++) for (let z = 2; z <= 15; z++) {
        const d = Math.hypot(x - cx, z - cz);
        if (d > 5.6) continue;
        const spoke = Math.abs(x - cx) < 0.8 || Math.abs(z - cz) < 0.8 || Math.abs(Math.abs(x - cx) - Math.abs(z - cz)) < 0.8;
        if (d > 4.4) k.fill(x, x, 43, 44, z, z, 7);
        else if (d < 1.8) k.fill(x, x, 43, 44, z, z, 17);
        else if (spoke) k.fill(x, x, 44, 44, z, z, 28);
      }
      // a hopper on the ridge, narrowing as it goes down, with a brass rim
      for (let i = 0; i < 4; i++) k.fill(66 + i, 71 - i, 49 + i, 54 - i, 15 + (3 - i), 15 + (3 - i), i ? 18 : 17);
      // heaps of cotton by the door, and two more bales
      ball(k, 62, 40, 2.5, 3.6, (x, y, z) => (x * 3 + y + z) % 6 ? 20 : 5);
      ball(k, 74, 41, 2, 3, (x, y, z) => (x + y * 2 + z) % 6 ? 20 : 5);
      for (const [x, y, z] of [[69, 33, 0], [76, 35, 0], [72, 34, 5]]) {
        k.fill(x, x + 5, y, y + 4, z, z + 4, (i, j, zz) => i === x + 1 || i === x + 4 ? 13 : 20);
      }
      // fuller blooms on every other plant: a puff on top of the plus-shaped head
      COTTON_PLANTS.forEach(([px, pz], n) => {
        if (n % 2) return;
        const x = Math.round(px * 10) + 50, y = 50 - Math.round(pz * 10), tall = 3 + k.luck(n, 3, 21) % 2;
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.put(x + i, y + j, tall + 3, 20);
        k.put(x, y, tall + 4, 20);
      });
      return k.done();
    },
  };
  const builtParts = {};

  const OVERLAYS = {                    // which models each building's upgrades lay over it, and how big their blocks are
    tower: [TOWER_PARTS, 0.1], mill: [MILL_PARTS, 0.125], cottonFarm: [COTTON_PARTS, 0.1],
  };
  const lay = (b, parent, built, owner = b.owner) => {
    const { group } = voxelHouse(built, owner);
    const base = b.group.children.find(piece => piece.isMesh);
    group.traverse(piece => {
      piece.userData.building = b;
      piece.castShadow = base?.castShadow ?? true;
      piece.receiveShadow = base?.receiveShadow ?? true;
    });
    parent.add(group);
    return group;
  };
  // the mill's great sails: four soft cloth arms and a brass hub that turn with the old blades, which are hidden
  const fitSails = b => {
    for (const piece of b.blades.children) if (piece.isGroup) piece.visible = false;
    for (let arm = 0; arm < 4; arm++) {
      const group = lay(b, b.blades, builtParts.sail ??= buildVoxels(sailArm(), 0.1, 1));
      group.rotation.z = arm * Math.PI / 2 + Math.PI / 4;
    }
    const hub = lay(b, b.blades, builtParts.hub ??= buildVoxels(sailHub(), 0.1, 1));
    hub.position.set(0, -0.4, 0.05);                      // centred on the hub, just in front of the cloth
  };

  const gameDress = dressBuilding;
  dressBuilding = b => {
    const blades = b.blades;
    if (b.type === 'mill') b.blades = undefined;           // the game's white cloth on the blades is not wanted
    gameDress(b);
    b.blades = blades;
    const overlay = OVERLAYS[b.type];
    if (!overlay) return;
    b.laidOver ??= new Set();
    const [parts, voxel] = overlay;
    for (const key in parts) {
      if (!b.owner.upgrades.has(key) || b.laidOver.has(key)) continue;
      b.laidOver.add(key);
      const group = lay(b, b.group, builtParts[key] ??= buildVoxels(parts[key](), voxel, 1));
      group.position.y = -(b.group.userData.sunk ?? 0);
    }
    if (b.type === 'mill' && blades && b.owner.upgrades.has('millSails') && !b.laidOver.has('millSails')) {
      b.laidOver.add('millSails');
      fitSails(b);
    }
  };
  for (const type of ['tower', 'mill', 'cottonFarm']) for (const key in BUILDING_LOOKS[type]) BUILDING_LOOKS[type][key] = [];       // the old flat boxes are gone; the names stay for the button pictures

  // ---------- The guns ----------
  const BRONZE = 0xb87333, GILT = 0xf2c230, SHIELD = 0x7d8794;
  // a ring of little cubes round a barrel (it rides back with the barrel), in the colour given
  const ring = (u, barrel, key, width, depth, color, z, y = 0) => {
    const piece = attach(u, 1, 1, 1, color, 0, y, z, barrel);
    reshape(piece, key, tube(width, depth, Math.round(width * 13), 3, [], false));
    return piece;
  };
  LOOKS.cannonWeapon = u => {
    const barrel = u.group.children[3];
    for (const z of [-0.62, -0.12, 0.64]) ring(u, barrel, 'bronze band', 0.7, 0.16, BRONZE, z);
    ring(u, barrel, 'bronze knob', 0.3, 0.24, BRONZE, -0.98);                    // the knob at the breech
  };
  LOOKS.culverinWeapon = u => {
    const barrel = u.group.children[3];
    for (const z of [-0.95, 0, 0.75]) ring(u, barrel, 'gilt band', 0.44, 0.15, GILT, z);
    const sight = attach(u, 0.12, 0.18, 0.12, GILT, 0, 0.3, -0.2, barrel);       // the sight on top
    sight.userData.unit = u;
  };
  // A studded shield with a round hole for the barrel to slide through
  const shieldSolid = () => cubeSolid(1.7, 0.9, 0.16, 16, 9, 2, (x, y, z) => {
    const edge = Math.abs(x) > 0.86 || y < -0.8 || y > 0.8 || Math.hypot(x * 0.85, (y + 0.22) * 0.45) < 0.5 && Math.hypot(x * 0.85, (y + 0.22) * 0.45) > 0.36;
    if (Math.hypot(x * 0.85, (y + 0.22) * 0.45) < 0.36) return null;                // the hole
    if (y > 0.5 && Math.abs(x) > 1 - (y - 0.5) * 1.6) return null;                  // sloped top corners
    const stud = !edge && (Math.round(x * 8) % 4 === 0) && (Math.round(y * 4) % 3 === 0);
    return stud ? 1.45 : edge ? 1.2 : 0.85;
  });
  LOOKS.cannonArmour = u => {
    paint(boxesOf(u, 0, 1), IRON);
    const shield = attach(u, 1, 1, 1, SHIELD, 0, 1.05, 0.55);
    reshape(shield, 'gun shield studded', shieldSolid);
  };
  // the game drew the pictures on the upgrade buttons before any of this was in place: draw them again
  addMenuPictures();
})();
