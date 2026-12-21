'use strict';
// ---------- Ruins and trading posts ----------
// Only a Discoverer can use them, by standing next to them. Ruins pay out once;
// a trading post earns gold for whoever claimed it last.
const SITE_REACH = 5.2, GUARD_REACH = 7;
const EXPLORE_TIME = 5, BUILD_TIME = 12, CLAIM_TIME = 6, SEIZE_TIME = 10;
const CART_XP = 40, RUIN_XP = 12;          // per cart passing a post, per ruin
const RELIC_XP = 20, RELIC_XP_RATE = 0.1, RELIC_GOLD = 1; // on bringing it home, then per second

// Adds what has built up to the stock once there is a whole one
function trickle(site, kind, amount) {
  const held = (site[kind + 'Held'] ?? 0) + amount, whole = Math.floor(held);
  site[kind + 'Held'] = held - whole;
  if (!whole) return;
  site.owner.stock[kind] += whole;
  if (site.owner === me) showStock();
}
const myHeroes = () => units.filter(u => u.selected && u.owner === me && u.type === 'discoverer');
// The empty plot under the mouse, if any
function plotUnder(e) {
  aim(e);
  const hit = raycaster.intersectObjects([catcher, ...hillMeshes])[0];
  return hit && sites.find(s => s.kind === 'post' && !s.built && s.group.visible &&
    Math.abs(hit.point.x - s.x) <= 3.5 && Math.abs(hit.point.z - s.z) <= 4.5);
}
const sites = [];

// The relic: a golden figure with a crown, arms raised, on a stone block of two steps
const RELIC_V = 0.12;
let relicParts = null;
function relicShapes() {
  if (relicParts) return relicParts;
  const fill = (set, x1, x2, y1, y2, z1, z2, colour) => {
    for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) for (let z = z1; z <= z2; z++) set(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
  };
  const plinth = voxelShape(set => {
    fill(set, -6, 6, 0, 2, -6, 6, (x, y, z) => hash(x + 9, z + y * 5, 95) < 0.5 ? 0x8f897a : 0x9d9786);
    fill(set, -4, 4, 3, 4, -4, 4, (x, y, z) => hash(x + 9, z + y * 5, 96) < 0.5 ? 0xa9a392 : 0xb8b2a0);
  }, RELIC_V);
  const idol = voxelShape(set => {
    fill(set, -3, 3, 0, 3, -2, 2, (x, y) => y === 0 || y === 3 ? 0xd9a21c : 0xf2c230);        // the robe
    fill(set, -2, 2, 4, 9, -1, 1, (x, y, z) => (x + y + z) % 5 === 0 ? 0xffd454 : 0xf2c230);   // the body
    fill(set, 3, 4, 8, 9, 0, 0, 0xf2c230); fill(set, -4, -3, 8, 9, 0, 0, 0xf2c230);            // arms out
    fill(set, 4, 4, 10, 12, 0, 0, 0xffd454); fill(set, -4, -4, 10, 12, 0, 0, 0xffd454);        // and up
    fill(set, -1, 1, 10, 12, -1, 1, 0xffd454);                                                 // the head
    for (const x of [-1, 1]) set(x, 11, 1, 0x2a1d12);                                          // eyes
    fill(set, -2, 2, 13, 13, -2, 2, 0xd9a21c);                                                 // the crown
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, 0]]) set(x, 14, z, 0xffd454);
    set(0, 15, 0, 0xfff3b0);
  }, RELIC_V);
  return relicParts = [plinth, idol];
}

// The ruin: a cracked stone floor, four columns broken at different heights, a fallen one, rubble and moss
let ruinGeometry = null;
function ruinShape() {
  return ruinGeometry ??= voxelShape(set => {
    const stone = [0x9a9484, 0x8f897a, 0xa39d8c, 0x858071], pale = [0xbdb6a4, 0xb0a998, 0xc8c1af], moss = [0x5e7d3a, 0x6b8a43];
    const pick = (list, x, z, salt) => list[Math.floor(hash(x + 40, z + 40, salt) * list.length)];
    for (let x = -14; x <= 14; x++) {
      for (let z = -14; z <= 14; z++) {
        const edge = Math.max(Math.abs(x), Math.abs(z));
        if (edge > 11 && hash(x + 40, z + 40, 81) < (edge - 11) * 0.3) continue;           // ragged edge
        if (hash(x + 40, z + 40, 82) < 0.04) continue;                                     // holes
        set(x, 0, z, hash(x + 40, z + 40, 83) < 0.12 ? pick(moss, x, z, 84) : (x >> 2) % 2 === (z >> 2) % 2 ? pick(stone, x, z, 85) : pick(pale, x, z, 86));
        if (edge <= 10 && hash(x + 40, z + 40, 87) < 0.5) set(x, 1, z, pick(stone, x, z, 88));
      }
    }
    // the columns: tall, broken at the top, stub, tall with its cap
    [[-9, -9, 15], [9, -9, 9], [-9, 9, 4], [9, 9, 13]].forEach(([cx, cz, high], i) => {
      for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) set(x, 2, z, 0x8f897a);        // base
      for (let y = 3; y < high; y++) {
        for (let x = cx - 1; x <= cx + 1; x++) {
          for (let z = cz - 1; z <= cz + 1; z++) {
            if (y > high - 3 && hash(x + y * 3, z + i * 7, 89) < 0.35 && i % 2) continue;     // a jagged break
            set(x, y, z, y % 4 === 0 ? 0xa9a392 : pick(pale, x + y, z, 90));
          }
        }
      }
      if (high >= 13) for (let x = cx - 2; x <= cx + 2; x++) for (let z = cz - 2; z <= cz + 2; z++) set(x, high, z, 0xa9a392);   // the cap
    });
    // one column lying on its side, and blocks that fell from it
    for (let x = -8; x <= 4; x++) for (let y = 2; y <= 4; y++) for (let z = -13; z <= -11; z++) set(x, y, z, x % 4 === 0 ? 0x9d9786 : pick(pale, x, z + y, 91));
    for (const [x, z, n] of [[6, -12, 3], [-12, 2, 2], [12, 3, 2], [-3, 12, 3], [3, 11, 2], [-12, -3, 2]]) {
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < (i + j) % 2 + 1; k++) set(x + i, 2 + k, z + j, pick(stone, x + i, z + j, 92));
    }
    // the stone in the middle
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 2; y <= (Math.abs(x) + Math.abs(z) <= 4 ? 4 : 3); y++) set(x, y, z, y === 4 ? 0x9d9786 : 0x7c776a);
    for (let i = 0; i < 40; i++) {                                                         // moss over everything
      const x = Math.floor(hash(i, 1, 93) * 25) - 12, z = Math.floor(hash(i, 2, 93) * 25) - 12;
      set(x, 1, z, pick(moss, x, z, 94));
    }
  }, 0.19);
}

// A piece of the post that is not a voxel layer: it joins the ones that drop in
function add2(group, site, w, h, d, color, x, y, z, name = null) {
  const mesh = box(w, h, d, color);
  mesh.position.set(x, y, z);
  group.add(mesh);
  site.pieces.push(mesh);
  if (name) site[name] = mesh;
  return mesh;
}

// One band of the trading post, from layer lo to hi: two little shops either side of the road,
// and a gateway of timber over it
const POST_V = 0.15;
function postShape(lo, hi) {
  return voxelShape(set => {
    const put = (x, y, z, colour) => { if (y >= lo && y <= hi) set(x, y, z, colour); };
    const fill = (x1, x2, y1, y2, z1, z2, colour) => {
      for (let y = Math.max(y1, lo); y <= Math.min(y2, hi); y++) {
        for (let x = x1; x <= x2; x++) for (let z = z1; z <= z2; z++) put(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
      }
    };
    const pick = (list, x, y, z, salt) => list[Math.floor(hash(x + 50, z * 3 + y + 50, salt) * list.length)];
    const plaster = [0xd8c39a, 0xcfb98a, 0xe0cda4], stone = [0xa39e92, 0x8f897a, 0xb3ad9d], tile = [0xb5482f, 0xc45538, 0x9c3d28];
    for (const side of [-1, 1]) {
      const at = (x, y, w, colour) => put(x, y, side * w, colour);
      const box = (x1, x2, y1, y2, w1, w2, colour) => fill(x1, x2, y1, y2, Math.min(side * w1, side * w2), Math.max(side * w1, side * w2), (x, y, z) => typeof colour === 'function' ? colour(x, y, Math.abs(z)) : colour);
      // walls: a stone course, plaster above, timber at the corners and posts, and a beam under the roof
      box(-14, 14, 0, 11, 14, 26, (x, y, w) => y <= 1 ? pick(stone, x, y, w, 1)
        : (Math.abs(x) % 7 === 0 || y === 6 || y === 11) ? 0x6b4226 : pick(plaster, x, y, w, 2));
      // the front: a door, a shop window with shutters, an awning and a counter with goods
      box(-10, -6, 0, 9, 14, 14, 0x3b2a1a);
      box(-9, -7, 4, 5, 14, 14, 0x5c3d22);
      box(2, 12, 4, 9, 14, 14, 0x4a331f);
      box(3, 11, 5, 8, 14, 14, 0xffd56a);
      box(1, 1, 4, 9, 14, 14, 0x8a5a2b); box(13, 13, 4, 9, 14, 14, 0x8a5a2b);
      box(1, 13, 10, 10, 11, 13, 0xc9a04a);
      box(3, 11, 0, 3, 11, 13, 0x8a6236);
      [[4, 0xf2c230], [6, 0xe0486a], [8, 0xf4f1e6], [10, 0x7fb069]].forEach(([x, colour]) => box(x, x + 1, 4, 5, 11, 12, colour));
      // the roof: four stepped layers of red tile, and a ridge
      box(-17, 17, 12, 13, 11, 29, (x, y, w) => pick(tile, x, y, w, 3));
      box(-15, 15, 14, 15, 13, 27, (x, y, w) => pick(tile, x, y, w, 4));
      box(-12, 12, 16, 17, 15, 25, (x, y, w) => pick(tile, x, y, w, 5));
      box(-9, 9, 18, 19, 17, 23, (x, y, w) => pick(tile, x, y, w, 6));
      box(-5, 5, 20, 20, 19, 21, 0x8a3a28);
      // crates and a barrel at the side
      box(-20, -17, 0, 3, 17, 20, 0xa87d4a); box(-19, -18, 4, 5, 18, 19, 0x946a3c);
      box(17, 20, 0, 4, 18, 21, 0x7a4e2a); box(17, 20, 1, 1, 18, 21, 0x3a3d42); box(17, 20, 3, 3, 18, 21, 0x3a3d42);
      // the gateway posts over the road
      box(-1, 1, 0, 29, 11, 13, 0x5c3d22);
    }
    fill(-1, 1, 27, 29, -13, 13, 0x5c3d22);                                          // the beam across
    fill(-2, 2, 30, 30, -14, 14, 0x4a331f);
  }, POST_V);
}

function createSite(kind, x, z) {
  let group = new THREE.Group();
  const add = (w, h, d, color, px, py, pz) => {
    const mesh = box(w, h, d, color);
    mesh.position.set(px, py, pz);
    group.add(mesh);
    return mesh;
  };
  const site = { kind, x, z, owner: null, progress: 0, done: false, built: false, reward: 0, purse: 0, id: nextId++ };
  if (kind === 'giant') {                                         // sat asleep, with z's rising off him
    site.model = makeGiantModel(group);
    paintScuff(campOf(site), heartBox(), groundCanvas, groundTexture);        // the earth he has flattened; it stays when he goes
    site.model.sash.visible = false;                              // he has taken nobody's colour yet
    site.zs = [0, 1, 2].map(() => {
      const z = new THREE.Group();
      for (const [w, h, y, lean] of [[0.4, 0.09, 0.18, 0], [0.09, 0.46, 0, -0.8], [0.4, 0.09, -0.18, 0]]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        bar.position.y = y;
        bar.rotation.z = lean;
        z.add(bar);
      }
      group.add(z);
      return z;
    });
  } else if (kind === 'relic') {                                         // a golden idol on a stepped stone block, all of little cubes
    const [plinth, idol] = relicShapes();
    group.add(new THREE.Mesh(plinth, new THREE.MeshLambertMaterial({ vertexColors: true })));
    site.idol = new THREE.Group();
    site.idol.position.y = 5 * RELIC_V;
    site.idol.add(new THREE.Mesh(idol, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a2800 })));
    const gem = box(0.24, 0.24, 0.24, 0xb98cff);
    gem.material.emissive.set(0x6a3fb0);
    gem.position.y = 17 * RELIC_V;
    site.idol.add(gem);
    group.add(site.idol);
  } else if (kind === 'ruin') {                                   // a broken temple of little cubes round a glowing stone
    group.add(new THREE.Mesh(ruinShape(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    const [chest, loot] = treasureShapes().map(shape => new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ vertexColors: true })));
    loot.material.emissive.set(0x2a1c00);
    chest.position.y = loot.position.y = 0.95;
    group.add(chest, loot);
    site.loot = loot;
  } else {
    // Marked out on the road: four stakes. What the Discoverer puts up straddles it.
    for (const [px, pz] of [[-2.6, -3.6], [2.6, -3.6], [-2.6, 3.6], [2.6, 3.6]]) {
      add(0.22, 0.9, 0.22, 0x7a4e2a, px, 0.45, pz);
      add(0.4, 0.22, 0.1, 0xf2c230, px, 0.95, pz);
    }
    const plot = group;
    group = new THREE.Group();
    // built in layers that drop into place one after another while it goes up
    site.pieces = [];
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const [lo, hi] of [[0, 1], [2, 4], [5, 7], [8, 11], [12, 13], [14, 15], [16, 18], [19, 22], [23, 29]]) {
      const mesh = new THREE.Mesh(postShape(lo, hi), material);
      group.add(mesh);
      site.pieces.push(mesh);
    }
    add2(group, site, 0.14, 1, 2.4, 0xf4f1e6, 0, 3.75, 0, 'cloth');             // the banner that takes the owner's colour
    add2(group, site, 0.16, 1.4, 0.16, 0xdddddd, 0, 5.3, 0);
    add2(group, site, 0.9, 0.55, 0.08, 0xf4f1e6, 0.5, 5.65, 0, 'pennant');
    group.scale.y = 1.2;                                            // a little taller
    site.house = group;
    // planks and poles all round it while it goes up, taken away when it is done
    site.scaffold = new THREE.Group();
    const plank = (w, h, d, px, py, pz, turn = 0, colour = 0xb08a55) => {
      const mesh = box(w, h, d, colour);
      mesh.position.set(px, py, pz);
      mesh.rotation.z = turn;
      site.scaffold.add(mesh);
      return mesh;
    };
    for (const side of [-1, 1]) {
      const near = 1.4, far = 4.7, edge = 3.4;
      for (const [px, pz] of [[-edge, near], [edge, near], [-edge, far], [edge, far]]) plank(0.2, 4.4, 0.2, px, 2.2, side * pz, 0, 0x8a6236);   // poles
      for (const y of [1.2, 2.5, 3.8]) {
        plank(edge * 2, 0.22, 0.12, 0, y, side * (near - 0.06), 0, 0xc19a62);                        // boards on the front
        plank(edge * 2, 0.22, 0.12, 0, y + 0.3, side * (far + 0.06), 0, 0xa98350);                   // and the back
        for (const px of [-edge - 0.06, edge + 0.06]) plank(0.12, 0.22, far - near, px, y, side * (near + far) / 2, 0, 0xb08a55);   // and the ends
      }
      plank(edge * 2 - 0.4, 0.14, 0.5, 0, 2.55, side * (near - 0.4), 0, 0xd0a96c);                    // a walkway
      for (const px of [-2, 2]) plank(0.12, 1.6, 0.12, px, 1.85, side * (near - 0.06), px < 0 ? 0.9 : -0.9, 0x8a6236);   // braces
      plank(0.9, 0.12, 0.35, -2.2, 0.1, side * (far + 0.9), 0, 0xc19a62);                             // planks piled on the ground
      plank(0.9, 0.12, 0.35, -2.2, 0.24, side * (far + 0.9), 0, 0xb08a55);
      plank(0.8, 0.12, 0.35, -2.1, 0.38, side * (far + 0.9), 0, 0xd0a96c);
      plank(0.25, 0.25, 0.25, 2.2, 0.13, side * (far + 0.9), 0, 0x7a4e2a);
    }
    site.scaffold.visible = false;
    plot.add(site.scaffold);
    plot.add(group);
    group = plot;
    group.rotation.y = -Math.atan((roadV(Math.abs(x) + 1) - roadV(Math.abs(x) - 1)) / 2) * Math.sign(x) * Math.sign(z);
  }
  site.group = group;
  group.position.set(x, heightAt(x, z), z);
  scene.add(group);
  site.bar = createHealthBar(heightAt(x, z) + (kind === 'post' ? 6.6 : 3.9));
  site.bar.position.x = x;
  site.bar.position.z = z;
  scene.add(site.bar);
  sites.push(site);
  siteChanged(site);
  return site;
}

function removeSites() {
  for (const site of sites.splice(0)) scene.remove(site.group, site.bar);
}

// Open, flat, clear of trees and away from the towns, in all four quarters at once
function freeSpot(big) {
  const [startU, startV, home] = big ? [84 * SPREAD, 90 * SPREAD, 30] : [38, 40, 15];
  const half = HEART / 2;
  for (let tries = 0; tries < 2000; tries++) {
    const u = 15 + Math.random() * (half - 22), v = 8 + Math.random() * (half - 16);
    if (Math.hypot(u - startU, v - startV) < home) continue;
    const fine = [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([sx, sz]) => {
      const x = sx * u, z = sz * v;
      return roadGap(x, z) > 4 && level(x, z, 2) && heightAt(x, z) < 0.3 &&
        nodes.every(n => Math.hypot(n.x - x, n.z - z) > 3.5) &&
        sites.every(s => Math.hypot(s.x - x, s.z - z) > (big ? 16 : 9));
    });
    if (fine) return [u, v];
  }
  return null;
}

// Mirrored like the land, and each set of four ruins holds the same thing
function placeSites() {
  const big = BIG_LAYOUT;
  const mirrored = (kind, u, v, reward = 0) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) createSite(kind, sx * u, sz * v).reward = reward;
  };
  for (const u of postSlots()) mirrored('post', u, roadV(u));
  // nothing that grows or gets mined under a plot
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (sites.some(s => Math.abs(node.x - s.x) < 4 && Math.abs(node.z - s.z) < 5)) scene.remove(...(treeGrid = null, navGrids = {}, nodes).splice(i, 1).map(n => n.group));
  }
  if (ENGINE.on) {                       // not mirrored: scattered ruins, spaced apart, each with its own prize
    const count = Math.round(HEART / 80);
    // every town gets the same number of ruins at the same distance, with the same prizes; the ones left over lie anywhere
    const each = Math.floor(count / STARTS.length);
    ENGINE.ruins = STARTS.map(() => 0);
    for (let i = 0; i < each; i++) {
      STARTS.forEach((start, k) => {
        let spot = null;
        for (const [wider, tighter] of [[1, 1], [1.25, 0.85], [1.6, 0.7], [2, 0.55]]) {
          for (let t = 0; t < 40 && !spot; t++) {
            const pick = enginePick(start, [44, 70 * wider], 30 * tighter, 10);
            if (pick && level(pick[0], pick[1], 2)) spot = pick;
          }
          if (spot) break;
        }
        if (!spot) return;
        createSite('ruin', spot[0], spot[1]).reward = (i * 2) % REWARDS.length;
        ENGINE.ruins[k]++;
      });
    }
    for (let i = each * STARTS.length; i < count; i++) {
      let spot = null;
      for (let t = 0; t < 80 && !spot; t++) {
        const pick = enginePick(null, [0, 0], 30, 40);
        if (pick && level(pick[0], pick[1], 2)) spot = pick;
      }
      if (spot) createSite('ruin', spot[0], spot[1]).reward = Math.floor(Math.random() * REWARDS.length);
    }
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i];
      if (sites.some(s => Math.abs(node.x - s.x) < 4 && Math.abs(node.z - s.z) < 5)) scene.remove(...(treeGrid = null, navGrids = {}, nodes).splice(i, 1).map(n => n.group));
    }
    return;
  }
  const first = Math.floor(Math.random() * REWARDS.length);
  for (let i = 0; i < (big ? 2 : Math.random() < 0.6 ? 1 : 0); i++) {
    const spot = freeSpot(big);
    if (spot) mirrored('ruin', ...spot, (first + i * 2) % REWARDS.length);
  }
}

const heroNear = site => units.filter(u => u.type === 'discoverer' &&
  Math.hypot(u.group.position.x - site.x, u.group.position.z - site.z) <= SITE_REACH);

function placeRelic(square) {
  const { x0, z0 } = regionBox(square);
  for (let tries = 0; tries < 200; tries++) {
    const x = x0 + 6 + Math.random() * (CHART - 12), z = z0 + 6 + Math.random() * (CHART - 12);
    if (clear(x, z, 1.4) && heightAt(x, z) < 0.3 && nodes.every(n => Math.hypot(n.x - x, n.z - z) > 2.5)) return createSite('relic', x, z);
  }
}

function updateRelic(site, dt) {
  if (site.done) {
    if (site.owner && !site.owner.out) {
      trickle(site, 'gold', RELIC_GOLD * dt);
      trickle(site, 'xp', RELIC_XP_RATE * dt);
    }
    return;
  }
  if (site.carrier && !units.includes(site.carrier)) site.carrier = null;       // fell: it stays where they were
  const hero = site.carrier ??= units.find(u => u.type === 'discoverer' && !sites.some(s => s.carrier === u) &&
    Math.hypot(u.group.position.x - site.x, u.group.position.z - site.z) <= SITE_REACH);
  if (hero && !site.built) tell(hero.owner, 'Relic found: carry it to your town center');
  site.built = Boolean(hero);
  if (!hero) return;
  const { x, z } = hero.group.position;
  Object.assign(site, { x, z });
  const town = buildings.find(b => b.type === 'townCenter' && b.owner === hero.owner && b.progress >= 1 &&
    Math.max(Math.abs(x - b.x), Math.abs(z - b.z)) - b.half <= RELIC_DELIVER);
  if (!town) return;
  const held = sites.filter(s => s.kind === 'relic' && s.done && s.owner === hero.owner).length;
  Object.assign(site, { done: true, built: false, carrier: null, owner: hero.owner,
    x: town.x - town.half + 0.6 + (held % 4) * 1.1, z: town.z + town.half + 0.7 + Math.floor(held / 4) * 1.1 });
  hero.owner.stock.xp += RELIC_XP;
  if (hero.owner === me) showStock();
  tell(hero.owner, `Relic brought home: +${RELIC_XP} XP, and it keeps earning`);
}

// Run by the host
function updateSites(dt) {
  for (const site of sites) {
    if (site.kind === 'giant') continue;                          // he wakes when fed, not by waiting
    if (site.kind === 'relic') {
      updateRelic(site, dt);
      continue;
    }
    if (site.kind === 'post') {
      if (site.owner?.out) site.owner = null;
    }
    if (site.done) continue;
    if (site.kind === 'ruin' && !site.manned) {
      site.manned = true;
      placeGuards(site);
    }
    const heroes = heroNear(site);
    const teams = new Set(heroes.map(h => h.owner.team));
    const building = site.kind === 'post' && !site.built;
    const hero = heroes.find(h => building ? h.buildPost === site.id : h.owner.team !== site.owner?.team);
    // two sides at once, or the owner's people standing guard: nothing happens
    const guarded = site.owner && units.some(u => u.owner.team === site.owner.team &&
      Math.hypot(u.group.position.x - site.x, u.group.position.z - site.z) <= GUARD_REACH);
    if (!hero) {
      site.progress = Math.max(0, site.progress - dt / (CLAIM_TIME * waitLeft()));
      continue;
    }
    if (teams.size > 1 || guarded) continue;
    if (site.kind === 'ruin' && guardsOf(site.id).length) {
      if (!site.warned) tell(hero.owner, 'The treasure is guarded: defeat its guardians first');
      site.warned = true;
      continue;
    }
    if (building && missing(POST_COST, hero.owner).length) {
      if (!site.warned) tell(hero.owner, `A trading post needs ${costText(POST_COST)}`);
      site.warned = true;
      continue;
    }
    site.warned = false;
    if (building && !hero.path.length) {                      // the Discoverer works on it with a hammer
      hero.hammering = true;
      hero.group.rotation.y = Math.atan2(site.x - hero.group.position.x, site.z - hero.group.position.z);
    }
    site.progress += dt / ((site.kind === 'ruin' ? EXPLORE_TIME : building ? BUILD_TIME : site.owner ? SEIZE_TIME : CLAIM_TIME) * waitLeft());
    if (site.progress < 1) continue;
    site.progress = 0;
    if (site.kind === 'ruin') explore(site, hero.owner);
    else {
      if (site.owner) tell(site.owner, 'A trading post has been seized!');
      if (building) {
        pay(POST_COST, hero.owner);
        if (hero.owner === me) showStock();
      }
      site.built = true;
      hero.buildPost = null;
      site.owner = hero.owner;
      site.purse = 0;
      tell(site.owner, `Trading post ${building ? 'built' : 'claimed'}: +${CART_PAY} gold and +${CART_XP} XP each time a trade cart passes`);
    }
  }
}

function explore(site, player) {
  site.done = true;
  player.stock.xp += RUIN_XP;
  if (player === me) showStock();
  const reward = REWARDS[site.reward];
  if (reward.unit) {
    spawn(reward.unit, site.x, site.z + 2.6, player);
    tell(player, `A ${TITLES[reward.unit].toLowerCase()} from the ruins joins you`);
  } else {
    player.stock[reward.stock] += reward.amount;
    if (player === me) showStock();
    tell(player, `The ruins held ${reward.amount} ${reward.stock}`);
  }
  updateStatus();
}

// Run by every screen: progress bars, flags and the glow. Out of sight they keep their last look.
let feedShown = false;
function showSites(dt) {
  const near = Boolean(wakerFor(me, selectedUnits()));
  if (near !== feedShown) {
    feedShown = near;
    updateStatus();
    if (near) showMessage('A giant sleeps here. Feed him 2000 food and he joins you');
  }
  for (const site of sites) {
    site.group.visible = me.out || opened(site.x, site.z, me.team) || uncovered(site.x, site.z);
    if (site.kind === 'giant') {
      site.bar.visible = false;
      if (site.done) { site.group.visible = false; continue; }
      const clock = performance.now() / 1000;
      poseGiantModel(site.model, clock, 0, 0, null, true);
      site.group.position.y = heightAt(site.x, site.z) - 1.26;    // he sits on the ground
      site.zs.forEach((z, i) => {
        const t = (clock * 0.35 + i / 3) % 1;
        z.position.set(0.7 + t * 1.2, 4.6 + t * 1.8, 0.8);
        z.scale.setScalar(0.4 + t * 0.9);
        z.quaternion.copy(camera.quaternion);
      });
      continue;
    }
    // your own side's posts report in even when nobody is there
    if (site.kind === 'relic') {                  // rides above the head of whoever carries it
      if (site.built) site.group.visible = watched(site.x, site.z);
      else if (site.done && site.owner?.team === me.team) site.group.visible = true;
      site.group.position.set(site.x, heightAt(site.x, site.z) + (site.built ? 2.1 : 0), site.z);
      site.group.scale.setScalar(site.built ? 0.5 : 1);
      site.idol.rotation.y += dt * 1.5;
      site.bar.visible = false;
      continue;
    }
    const ours = [site.owner, site.shown].some(p => p && p.team === me.team);
    if (ours || watched(site.x, site.z)) Object.assign(site, { shown: site.owner, looted: site.done, standing: site.built, rising: site.built ? 1 : site.progress });
    const busy = site.progress > 0.01 && watched(site.x, site.z);
    site.bar.visible = busy;
    if (busy) setBar(site.bar, site.progress, 2.2);
    if (busy) site.bar.fill.material.color.set(0xffd23c);
    if (site.house) {
      // it rises out of the ground while being built
      const grown = site.standing ? 1 : site.rising ?? 0;
      site.house.visible = grown > 0.02;
      site.scaffold.visible = !site.standing && grown > 0.02;
      const count = site.pieces.length, shown = site.standing ? count : Math.ceil(grown * count - 0.001);
      site.pieces.forEach((piece, i) => {
        piece.userData.homeY ??= piece.position.y;
        if (i >= shown) { piece.visible = false; piece.userData.drop = 0; return; }
        if (!piece.visible) { piece.visible = true; piece.userData.drop = 1; }
        const before = piece.userData.drop ?? 0, drop = piece.userData.drop = Math.max(0, before - dt * 2.5);
        piece.position.y = piece.userData.homeY + drop * drop * 2.5;
        if (before > 0 && drop === 0 && Math.random() < 0.5) puff(site.x, 0.4, site.z, 2);
      });
      for (const flag of [site.cloth, site.pennant]) flag.material.color.set(site.shown?.color ?? 0xf4f1e6);
    }
    if (site.loot) site.loot.visible = !site.looted;
  }
}

// ---------- Trade carts ----------
// One on each road, going end to end and back. It pays the owner of every post it
// passes, and gathers goods on the way, which whoever wrecks it takes.
const CART_SPEED = 5, CART_EVERY = 120, CART_HP = 150, CART_PAY = 40;
const CART_LOAD = 60, CART_GAIN = 20, CART_FULL = 240, CART_RETURN = 60;
const carts = [];
let cartWait = [];                       // [road, way, seconds] of each wrecked one

// How far out along the road a cart goes: to the edge, or to where the sea or a mountain meets the road
let endFor = null;
function cartEnd() {
  if (!ENGINE.on) return HEART / 2 - 4;
  if (endFor?.grid === landGrid && endFor.road === ENGINE.params.road) return endFor.end;
  let end = HEART / 2 - 4;
  for (const sign of [1, -1]) for (const road of [1, -1]) {
    for (let x = 0; x <= end; x += 2) {
      if (landAt(sign * x, road * roadV(x))) { end = Math.min(end, x - 6); break; }
    }
  }
  endFor = { grid: landGrid, road: ENGINE.params.road, end: Math.max(30, end) };
  return endFor.end;
}
const cartZ = (road, x) => road * roadV(Math.abs(x));

// The horsemen's horse without a rider, wearing a harness collar instead of a saddle; returns its moving parts
function cartHorse(parent) {
  const coat = 0x8b5a2b, dark = 0x2b1b10, gold = 0xf0c040;
  const body = joint(parent, 0, 0, 0);
  part(body, 0.6, 0.5, 1.1, coat, 0, 0.92, -0.02);
  part(body, 0.66, 0.56, 0.36, coat, 0, 0.95, 0.46);
  part(body, 0.66, 0.54, 0.38, coat, 0, 0.96, -0.5);
  part(body, 0.68, 0.1, 0.5, 0x5c3d22, 0, 1.2, -0.08);                       // harness pad on the back
  part(body, 0.72, 0.5, 0.14, 0xb5482f, 0, 0.95, 0.66);                      // the collar
  part(body, 0.74, 0.08, 0.1, 0x3a2a1a, 0, 0.9, 0.0);                        // girth strap
  const hips = [], knees = [];
  for (const [lx, lz] of [[-0.23, 0.48], [0.23, 0.48], [-0.23, -0.52], [0.23, -0.52]]) {
    const hip = joint(body, lx, 0.74, lz);
    part(hip, 0.19, 0.4, 0.22, coat, 0, -0.17, 0);
    const knee = joint(hip, 0, -0.36, 0);
    part(knee, 0.13, 0.32, 0.14, coat, 0, -0.15, 0);
    part(knee, 0.17, 0.11, 0.2, BOOT, 0, -0.32, 0.01);
    part(knee, 0.15, 0.12, 0.16, 0xf4f1e6, 0, -0.21, 0);                     // white sock
    hips.push(hip);
    knees.push(knee);
  }
  const neck = joint(body, 0, 1.08, 0.58);
  part(neck, 0.28, 0.64, 0.3, coat, 0, 0.26, 0.1).rotation.x = 0.45;
  part(neck, 0.1, 0.62, 0.12, dark, 0, 0.32, -0.08).rotation.x = 0.45;
  part(neck, 0.3, 0.3, 0.5, coat, 0, 0.6, 0.38);
  part(neck, 0.24, 0.22, 0.18, 0xc49a6c, 0, 0.55, 0.71);
  for (const side of [-1, 1]) {
    part(neck, 0.09, 0.17, 0.08, coat, side * 0.1, 0.82, 0.22);
    part(neck, 0.02, 0.07, 0.07, BOOT, side * 0.155, 0.66, 0.46);
  }
  part(neck, 0.13, 0.09, 0.11, dark, 0, 0.8, 0.22);                          // forelock
  for (const t of [-0.24, -0.08, 0.09, 0.26]) part(neck, 0.13, 0.13, 0.12, dark, 0, 0.32 + t * 0.9, -0.13 + t * 0.43);
  part(neck, 0.09, 0.02, 0.4, 0xf4f1e6, 0, 0.756, 0.42);                     // blaze
  for (const x of [-0.06, 0.06]) part(neck, 0.05, 0.05, 0.02, dark, x, 0.57, 0.805);
  part(neck, 0.32, 0.32, 0.05, 0x5c3d22, 0, 0.6, 0.55);                      // bridle
  for (const x of [-0.165, 0.165]) part(neck, 0.02, 0.07, 0.07, gold, x, 0.6, 0.55);
  const tail = joint(body, 0, 1.14, -0.68);
  part(tail, 0.15, 0.6, 0.15, dark, 0, -0.26, -0.05);
  part(tail, 0.2, 0.3, 0.18, dark, 0, -0.42, -0.07);
  return { body, hips, knees, neck, tail };
}

// Two horses pull a big open wagon, all of little cubes. Legs and wheels are apart so they can move.
const CART_V = 0.13;
let cartShapes = null;
function makeCartShapes() {
  const V = CART_V, skin = new THREE.MeshLambertMaterial({ vertexColors: true });
  const brown = [0x8a5a33, 0x7e4f2c, 0x93623a];
  const fill = (set, x1, x2, y1, y2, z1, z2, colour) => {
    for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) for (let z = z1; z <= z2; z++) set(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
  };
  const wagon = voxelShape(set => {
    fill(set, -8, 7, 8, 9, -25, -1, (x, y, z) => z % 3 === 0 ? 0x7a4e2a : 0x8a5a2b);          // planks
    for (const x of [-8, 7]) fill(set, x, x, 10, 14, -25, -1, (xx, y, z) => (y + (z >> 2)) % 2 ? 0x8a5a2b : 0x7a4e2a);
    fill(set, -8, 7, 10, 14, -1, -1, 0x7a4e2a);                                  // front board
    fill(set, -8, 7, 10, 12, -25, -25, 0x7a4e2a);                                // tail board
    for (const x of [-8, 7]) for (const z of [-1, -25]) fill(set, x, x, 10, 17, z, z, 0x5c3d22);   // corner posts
    for (const z of [-7, -13, -19]) {                                            // hoops for a cover
      for (let t = 0; t <= 16; t++) {
        const a = t / 16 * Math.PI, x = Math.round(-0.5 + Math.cos(a) * 7.5), y = Math.round(14 + Math.sin(a) * 6);
        set(x, y, z, 0xb89a62);
      }
    }
    fill(set, -4, 3, 11, 12, -4, -3, 0x5c3d22);                                  // the driver's bench
    for (const z of [-7, -20]) fill(set, -9, 8, 6, 6, z, z, 0x3b2a1a);           // axles
    fill(set, -1, 0, 6, 7, -1, 18, 0x6b4226);                                    // pole
    fill(set, -7, 6, 12, 13, 19, 20, 0x5c3d22);                                  // yoke
  }, V);
  const wheel = voxelShape(set => {
    for (let y = 0; y <= 10; y++) {
      for (let z = -5; z <= 5; z++) {
        const d = Math.hypot(y - 5, z);
        if (d > 5.4) continue;
        const colour = d <= 1.6 ? 0x8a5a2b : d >= 4.2 ? 0x3b2a1a : (y === 5 || z === 0 || Math.abs(y - 5) === Math.abs(z)) ? 0x6b4226 : null;
        if (colour === null) continue;
        set(0, y, z, colour);
        set(1, y, z, colour);
      }
    }
  }, V).translate(-0.5 * V, -5.5 * V, 0);
  return cartShapes = { skin, wagon, wheel };
}

function createCart(road, x, way) {
  const { skin, wagon, wheel } = cartShapes ?? makeCartShapes(), V = CART_V;
  const group = new THREE.Group();
  const put = (geometry, px, py, pz, to = group) => {
    const mesh = new THREE.Mesh(geometry, skin);
    mesh.position.set(px, py, pz);
    to.add(mesh);
    return mesh;
  };
  put(wagon, 0, 0, 0);
  const legs = [];
  for (const side of [-1, 1]) {                       // the same horse the horsemen ride, in harness
    const horse = new THREE.Group();
    legs.push(cartHorse(horse));
    horse.position.set(side * 0.46, 0, 1.85);
    group.add(horse);
  }
  const wheels = [];
  for (const side of [-1, 1]) for (const wz of [-7, -20]) wheels.push(put(wheel, side * 9.5 * V, 5.5 * V, wz * V));
  // goods, piled higher the more it carries
  const add = (w, h, d, color, px, py, pz) => {
    const mesh = box(w, h, d, color);
    mesh.position.set(px, py, pz);
    group.add(mesh);
    return mesh;
  };
  const goods = [[0.6, 0.5, 0.6, 0xd8c39a, -0.5, 1.55, -1], [0.55, 0.5, 0.55, 0xa87d4a, 0.5, 1.55, -1],
    [0.5, 0.45, 0.5, 0xc45538, -0.5, 1.5, -1.8], [0.5, 0.45, 0.5, 0xf2c230, 0.5, 1.5, -1.9],
    [0.5, 0.4, 0.5, 0xd8c39a, -0.45, 1.5, -2.6], [0.45, 0.4, 0.45, 0xa87d4a, 0.45, 1.5, -2.7],
    [0.45, 0.8, 0.45, 0xf2c230, 0, 1.8, -1.9], [0.5, 0.7, 0.5, 0xc45538, 0, 1.65, -2.6]].map(part => add(...part));

  const cart = { type: 'cart', road, way, x, hp: CART_HP, maxHp: CART_HP, load: CART_LOAD, radius: 1.6,
    group, legs, wheels, goods, id: nextId++ };
  group.position.set(x, heightAt(x, cartZ(road, x)), cartZ(road, x));
  scene.add(group);
  carts.push(cart);
  return cart;
}

// One each way, so neither bank is served first
// A new cart sets out every two minutes, taking the four roads and directions in turn, and leaves at the far end.
let cartClock = CART_EVERY, cartTurn = 0;
const CART_ROUTES = [[-1, 1], [1, -1], [-1, -1], [1, 1]];       // [road, way]
function startCarts() {
  cartWait = [];
  cartClock = CART_EVERY;
  cartTurn = 2;
  createCart(-1, -cartEnd(), 1);
  createCart(1, cartEnd(), -1);
}

// Run by the host
function updateCarts(dt) {
  if ((cartClock -= dt) <= 0) {
    cartClock += CART_EVERY;
    const [road, way] = CART_ROUTES[cartTurn++ % CART_ROUTES.length];
    createCart(road, -way * cartEnd(), way);
  }
  for (let i = cartWait.length - 1; i >= 0; i--) {
    const wait = cartWait[i];
    if ((wait[2] -= dt) > 0) continue;
    cartWait.splice(i, 1);
    createCart(wait[0], -wait[1] * cartEnd(), wait[1]);
  }
  for (const cart of [...carts]) {
    const at = cart.group.position;
    const before = cart.x;
    const slope = (cartZ(cart.road, before + 0.5) - cartZ(cart.road, before - 0.5));
    cart.x += cart.way * CART_SPEED * dt / Math.hypot(1, slope);
    if (Math.abs(cart.x) >= cartEnd()) {          // it has reached the end of the road and leaves
      carts.splice(carts.indexOf(cart), 1);
      scene.remove(cart.group);
      continue;
    }
    at.set(cart.x, heightAt(cart.x, cartZ(cart.road, cart.x)), cartZ(cart.road, cart.x));
    for (const site of sites) {
      if (site.kind !== 'post' || !site.built || Math.sign(site.z) !== cart.road) continue;
      if ((before - site.x) * (cart.x - site.x) > 0 || before === site.x) continue;
      cart.load = Math.min(CART_FULL, cart.load + CART_GAIN);
      if (!site.owner || site.owner.out) continue;
      site.owner.stock.gold += CART_PAY;
      site.owner.stock.xp += CART_XP;
      if (site.owner === me) showStock();
      tell(site.owner, `A trade cart passed your post: +${CART_PAY} gold, +${CART_XP} XP`);
    }
  }
}

function raidCart(cart, raider) {
  const i = carts.indexOf(cart);
  if (i < 0) return;
  carts.splice(i, 1);
  cartWait.push([cart.road, cart.way, CART_RETURN]);
  wreckCart(cart);
  raider.stock.gold += cart.load;
  if (raider === me) showStock();
  tell(raider, `You raided the trade cart: +${cart.load} gold`);
  for (const u of units) {
    if (u.target !== cart) continue;
    u.target = null;
    u.path = [];
  }
}

function wreckCart(cart) {
  scene.remove(cart.group);
  if (!cart.group.visible || Math.abs(cart.x) > cartEnd() - 6) return;       // one that reached the end just leaves
  for (let i = 0; i < 14; i++) {
    const { x, z } = cart.group.position;
    puff(x + (Math.random() - 0.5) * 2, Math.random() * 1.5, z + (Math.random() - 0.5) * 2, 1, 0x8a6236);
  }
}

// Run by every screen: walking, turning wheels and what can be seen
function showCarts(dt) {
  for (const cart of carts) {
    const { group } = cart, z = cartZ(cart.road, cart.x);
    if (guest) {                                   // glide toward where the host last put it
      const ease = Math.min(1, dt * 8);
      group.position.x += (cart.x - group.position.x) * ease;
      group.position.z += (z - group.position.z) * ease;
      group.position.y = heightAt(group.position.x, group.position.z);
    }
    const slope = cartZ(cart.road, cart.x + 0.5) - cartZ(cart.road, cart.x - 0.5);
    group.rotation.y = Math.atan2(cart.way, cart.way * slope);
    const moved = Math.abs(cart.x - (cart.shown ?? cart.x));
    cart.shown = cart.x;
    cart.walked = (cart.walked ?? 0) + moved;
    // the same trot the horsemen use
    const stride = cart.walked * 1.7, pace = moved ? 1 : 0, time = performance.now() / 1000 + cart.id;
    for (const { body, hips, knees, neck, tail } of cart.legs) {
      [0, Math.PI, Math.PI, 0].forEach((offset, i) => {
        hips[i].rotation.x = Math.sin(stride + offset) * 0.6 * pace;
        knees[i].rotation.x = Math.max(0, -Math.cos(stride + offset)) * 1.1 * pace;
      });
      body.position.y = Math.abs(Math.sin(stride)) * pace * 0.09;
      neck.rotation.x = Math.sin(stride * 2) * 0.09 * pace + Math.sin(time * 1.3) * 0.04;
      tail.rotation.set(0.3 + 0.55 * pace, 0, Math.sin(time * 2.2) * 0.25);
    }
    for (const wheel of cart.wheels) wheel.rotation.x = cart.walked / 0.7;
    cart.goods.forEach((bundle, i) => { bundle.visible = i < Math.ceil(cart.load / CART_FULL * cart.goods.length); });
    group.visible = watched(group.position.x, group.position.z);
  }
}

const cartEntry = c => [c.id, c.road, Math.round(c.x * 100) / 100, c.way, Math.round(c.hp), c.load];
function applyCarts(entries) {
  const listed = new Set(entries.map(entry => entry[0]));
  for (const cart of carts.filter(c => !listed.has(c.id))) {
    carts.splice(carts.indexOf(cart), 1);
    wreckCart(cart);
  }
  for (const [id, road, x, way, hp, load] of entries) {
    let cart = carts.find(c => c.id === id);
    if (!cart) {
      cart = createCart(road, x, way);
      cart.id = id;
    }
    Object.assign(cart, { x, way, hp, load });
  }
}

const siteEntry = s => [s.id, s.kind, s.x, s.z, players.indexOf(s.owner), round(s.progress), s.done ? 1 : 0, s.built ? 1 : 0];
function applySites(entries) {
  for (const [id, kind, x, z, owner, progress, done, built] of entries) {
    let site = sites.find(s => s.id === id);
    if (!site) {
      site = createSite(kind, x, z);
      site.id = id;
    }
    Object.assign(site, { x, z, owner: players[owner] ?? null, progress, done: Boolean(done), built: Boolean(built) });
  }
}

// ---------- Scenery ----------
const TONES = {
  grass: [0x477f36, 0x4f8a3c, 0x579441, 0x609e47].map(c => new THREE.Color(c)),
  dry: [0x7f9240, 0x8b9a46], dirt: [0x8a7446, 0x7c673d], sand: [0xcbb878, 0xbda968],
  wood: [0x3b6a2e, 0x456f31, 0x55603a], stone: [0x6d6a60, 0x767368],
  road: [0xb89a66, 0xad8f5c, 0xc2a672], slope: [0x52893a, 0x5b9340, 0x659c45], crown: [0x76ac4c, 0x80b653, 0x8abf5a],
};

// Metres of dry land between a spot and the water (below zero means in it)
const shore = (x, z) => Math.abs(x - riverX(z)) - RIVER_HALF;

const scuffs = [];          // the footprint of everything this screen has seen built
const TRODDEN = [[190, 160, 108], [202, 172, 119], [176, 147, 98]];
// The bare earth a giant has lain on: darker where it is pressed down, with an olive rim where the grass takes over
const CAMP_CORE = [[122, 94, 62], [112, 86, 56], [132, 102, 68]], CAMP_RIM = [[128, 108, 64], [116, 100, 58], [122, 104, 60]];
const campOf = site => ({ x: site.x, z: site.z + 0.6, half: 3.9, camp: true });
function paintScuff(s, box, canvas, texture) {
  const reach = s.camp ? s.half * 1.4 + 1.2 : s.half + 1.3;
  const i0 = Math.max(0, Math.floor((s.x - reach - box.x0) / PIXEL)), i1 = Math.min(canvas.width, Math.ceil((s.x + reach - box.x0) / PIXEL));
  const j0 = Math.max(0, Math.floor((s.z - reach - box.z0) / PIXEL)), j1 = Math.min(canvas.height, Math.ceil((s.z + reach - box.z0) / PIXEL));
  if (i0 >= i1 || j0 >= j1) return;
  const paint = canvas.getContext('2d'), image = paint.getImageData(i0, j0, i1 - i0, j1 - j0);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const x = box.x0 + (i + 0.5) * PIXEL, z = box.z0 + (j + 0.5) * PIXEL;
      const gx = Math.floor(x / PIXEL), gz = Math.floor(z / PIXEL);
      let out = Math.max(Math.abs(x - s.x), Math.abs(z - s.z)) - s.half;
      if (s.camp) {                                                   // a wobbly oval, a little wider than deep
        const dx = (x - s.x) / 1.1, dz = z - s.z, turn = Math.atan2(dz, dx);
        out = Math.hypot(dx, dz) - s.half * (0.82 + 0.1 * Math.sin(turn * 3 + 1) + 0.07 * Math.sin(turn * 5 + 2));
      }
      if (out > 0.25 + hash(gx, gz, 33) * 0.9 || landAt(x, z) === LAKE) continue;
      const tones = s.camp ? (out < -0.9 ? CAMP_CORE : CAMP_RIM) : TRODDEN;
      const tone = tones[Math.floor(hash(gx, gz, 34) * tones.length)];
      image.data.set([...tone, 255], ((j - j0) * (i1 - i0) + i - i0) * 4);
    }
  }
  paint.putImageData(image, i0, j0);
  texture.needsUpdate = true;
}
function trample(b) {
  const s = { x: b.x, z: b.z, half: b.half };
  scuffs.push(s);
  paintScuff(s, heartBox(), groundCanvas, groundTexture);
  for (const [i, area] of grown) paintScuff(s, regionBox(i), area.canvas, area.texture);
}

// The heartland, or one square of the frontier on its own canvas
function paintGround(box = heartBox(), canvas = groundCanvas, texture = groundTexture) {
  const paint = canvas.getContext('2d');
  const wide = canvas.width, deep = canvas.height;
  const image = paint.createImageData(wide, deep);
  const gi = Math.round(box.x0 / PIXEL), gj = Math.round(box.z0 / PIXEL);      // so the grain runs on across squares
  const rgb = hex => [hex >> 16, (hex >> 8) & 255, hex & 255];
  const hexOf = color => (typeof color === 'number' ? color : color.getHex());
  // where trees stand, the floor is darker
  const shade = new Uint8Array(wide * deep);
  for (const node of nodes) {
    if (node.kind !== 'wood' || node.x < box.x0 - 4 || node.x > box.x1 + 4 || node.z < box.z0 - 4 || node.z > box.z1 + 4) continue;
    const cx = (node.x - box.x0) / PIXEL, cz = (node.z - box.z0) / PIXEL;
    for (let j = Math.floor(cz - 5); j <= cz + 5; j++) {
      for (let i = Math.floor(cx - 5); i <= cx + 5; i++) {
        if (i >= 0 && j >= 0 && i < wide && j < deep && Math.hypot(i - cx, j - cz) < 3 + hash(i + gi, j + gj, 11) * 2.5) shade[j * wide + i] = 1;
      }
    }
  }
  for (let j = 0; j < deep; j++) {
    for (let i = 0; i < wide; i++) {
      const x = box.x0 + (i + 0.5) * PIXEL, z = box.z0 + (j + 0.5) * PIXEL;
      const grain = hash(i + gi, j + gj, 1), bank = shore(x, z);
      const meadow = noise(x, z, 17) * 0.65 + noise(x, z, 5, 1) * 0.35;
      let tones = TONES.grass, pick = THREE.MathUtils.clamp((meadow - 0.3) * 8 + (grain - 0.5) * 1.3, 0, 3);
      const patch = noise(x, z, 9, 2) * 0.75 + noise(x, z, 3, 3) * 0.25;
      if (patch > 0.72 + grain * 0.04) tones = TONES.dirt, pick = grain * 2;
      else if (patch > 0.66 + grain * 0.06) tones = TONES.dry, pick = grain * 2;
      if (ENGINE.on && sandiness(x, z, grain)) {                      // the coast: sand with dry scrub in patches
        tones = patch > 0.6 ? TONES.dry : TONES.sand;
        pick = grain * 2;
      }
      if (shade[j * wide + i]) tones = TONES.wood, pick = grain * grain * 3;
      if (bank < 0.6 + noise(x, z, 4, 4) * 0.9) tones = TONES.sand, pick = grain * 2;
      if ([[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].some(([dx, dz]) => landAt(x + dx, z + dz) === LAKE)) tones = TONES.sand, pick = grain * 2;
      const kind = landAt(x, z);
      if (kind === ROCK || pitAt(x, z)) tones = TONES.stone, pick = grain * 2;
      const rise = heightAt(x, z);
      if (rise > 0.1 && !shade[j * wide + i]) {
        const crown = rise > HILL_HEIGHT - 0.15;
        tones = crown ? TONES.crown : TONES.slope, pick = grain * 3;
        if (!crown && noise(x, z, 3, 12) + grain * 0.12 > 0.8) tones = TONES.stone, pick = grain * 2;
      }
      if (kind !== LAKE && roadGap(x, z) < 1.5 + noise(x, z, 3, 13) * 0.7) tones = TONES.road, pick = grain * 3;
      const [r, g, b] = rgb(hexOf(tones[Math.min(tones.length - 1, Math.floor(pick))]));
      image.data.set([r, g, b, 255], (j * wide + i) * 4);
    }
  }
  paint.putImageData(image, 0, 0);
  texture.needsUpdate = true;
  for (const s of scuffs) paintScuff(s, box, canvas, texture);
  for (const site of sites) if (site.kind === 'giant') paintScuff(campOf(site), box, canvas, texture);
}

// Tufts, flowers, pebbles and shrubs. Only for looks: people walk over them.
const scenery = [];
const SCENERY_TILE = 24;        // small squares, so a camera only draws the tufts it can see
let sown = null;                  // the area being scattered over
function boxGeometry(boxes) {
  const position = [], normal = [], color = [];
  for (const [w, h, d, shade, x, y, z] of boxes) {
    const shape = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
    position.push(...shape.attributes.position.array);
    normal.push(...shape.attributes.normal.array);
    const tone = new THREE.Color(shade);
    for (let i = 0; i < shape.attributes.position.count; i++) color.push(tone.r, tone.g, tone.b);
    shape.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}
function scatter(thickness, salt, boxes, tints, fits, place) {
  if (lowGraphics) return;
  const count = Math.round(thickness * (sown.x1 - sown.x0) * (sown.z1 - sown.z0) / 160 ** 2);
  const made = natureNow === 'voxel' && PLANTS[salt];
  const geometry = made ? voxelShape(made, 0.075) : boxGeometry(boxes);
  const spots = [], dummy = new THREE.Object3D();
  for (let i = 0; spots.length < count && i < count * 6; i++) {
    const [x, z] = place ? place(i) : [sown.x0 + hash(i, salt + sown.salt, 21) * (sown.x1 - sown.x0), sown.z0 + hash(i, salt + sown.salt, 22) * (sown.z1 - sown.z0)];
    if (x < sown.x0 || x > sown.x1 || (sown.area >= 0 && regionAt(x, z) !== sown.area)) continue;
    if (rough(x, z, 0.5) || roadGap(x, z) < 2.2 || !fits(x, z, i)) continue;
    dummy.position.set(x, heightAt(x, z), z);
    dummy.rotation.y = hash(i, salt, 23) * Math.PI * 2;
    dummy.scale.setScalar(0.7 + hash(i, salt, 24) * 0.7);
    dummy.updateMatrix();
    spots.push({ x, z, matrix: dummy.matrix.clone(), tint: new THREE.Color(tints[Math.floor(hash(i, salt, 25) * tints.length)]) });
  }
  const tiles = new Map();
  for (const spot of spots) {
    const tile = `${Math.floor(spot.x / SCENERY_TILE)} ${Math.floor(spot.z / SCENERY_TILE)}`;
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push(spot);
  }
  for (const near of tiles.values()) {
    const mesh = new THREE.InstancedMesh(geometry, natureMaterial, near.length);
    near.forEach((spot, i) => {
      mesh.setMatrixAt(i, spot.matrix);
      mesh.setColorAt(i, spot.tint);
    });
    mesh.computeBoundingSphere();
    mesh.userData.noShadow = true;
    scene.add(mesh);
    scenery.push({ mesh, spots: near, salt });
  }
}

let cleared = '';
function scatterScenery(box = null, square = 0) {
  if (!box) {
    for (const { mesh } of scenery.splice(0)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
  sown = box ? { ...box, area: square, salt: (square + 1) * 100 } : { x0: -HEART / 2 + 1, z0: -HEART / 2 + 1, x1: HEART / 2 - 1, z1: HEART / 2 - 1, salt: 0 };
  cleared = '';
  const land = (x, z) => shore(x, z) > 2.2;
  const meadow = (x, z, i) => land(x, z) && noise(x, z, 9, 2) < 0.62 && noise(x, z, 13, 8) + hash(i, 2) * 0.25 > 0.55;
  // grass tufts
  scatter(winter ? 1500 : 2600, 1, winter
    ? [[0.07, 0.3, 0.07, 0xa39a74, 0, 0.15, 0], [0.07, 0.2, 0.07, 0x948b68, -0.17, 0.1, 0.08], [0.09, 0.07, 0.09, 0xe6eef4, 0, 0.33, 0], [0.07, 0.06, 0.07, 0xdbe6ee, -0.17, 0.23, 0.08]]
    : [[0.09, 0.34, 0.09, 0x6fae4c, 0, 0.17, 0], [0.08, 0.24, 0.08, 0x5b9a40, -0.17, 0.12, 0.08], [0.08, 0.27, 0.08, 0x64a345, 0.15, 0.13, -0.1]],
    winter ? [0xffffff, 0xeaeaea, 0xdcdcdc] : [0xffffff, 0xe6f0d0, 0xc8e0b8], (x, z, i) => land(x, z) && noise(x, z, 7, 9) + hash(i, 3) * 0.3 > 0.55);
  // flowers, in drifts of one colour
  if (winter) {                                         // no flowers under the snow: low drifts, and a few holly berries
    for (const [salt, berry] of [[2, 0xd63157], [3, 0xc23a3a]]) {
      scatter(salt === 2 ? 240 : 90, salt, salt === 2
        ? [[0.7, 0.18, 0.5, 0xdfe8ee, 0, 0.09, 0], [0.4, 0.14, 0.36, 0xeaf1f5, 0.3, 0.07, 0.16], [0.3, 0.1, 0.3, 0xd2dde6, -0.36, 0.05, -0.1]]
        : [[0.36, 0.24, 0.36, 0x2f5a3a, 0, 0.12, 0], [0.3, 0.1, 0.3, 0xe2eaf0, 0, 0.27, 0], [0.07, 0.07, 0.07, berry, 0.16, 0.2, 0.12], [0.07, 0.07, 0.07, berry, -0.12, 0.18, 0.15]],
        [0xffffff, 0xf2f2f2], (x, z, i) => meadow(x, z, i) && noise(x, z, 12, 30 + salt) > 0.5);
    }
  } else for (const [salt, petal] of [[2, 0xf4f1e6], [3, 0xf2c230], [4, 0xb98ae0]]) {
    scatter(170, salt, [[0.06, 0.22, 0.06, 0x4f8a3c, 0, 0.11, 0], [0.18, 0.12, 0.18, petal, 0, 0.27, 0],
      [0.06, 0.18, 0.06, 0x4f8a3c, 0.22, 0.09, 0.14], [0.14, 0.1, 0.14, petal, 0.22, 0.22, 0.14]], [0xffffff],
      (x, z, i) => meadow(x, z, i) && noise(x, z, 12, 30 + salt) > 0.6);
  }
  // pebbles and small stones
  scatter(420, 5, winter
    ? [[0.34, 0.16, 0.28, 0x8f8f86, 0, 0.07, 0], [0.18, 0.11, 0.18, 0xa5a59a, 0.28, 0.05, 0.16], [0.3, 0.05, 0.24, 0xe6eef4, 0, 0.17, 0]]
    : [[0.34, 0.16, 0.28, 0x8f8f86, 0, 0.07, 0], [0.18, 0.11, 0.18, 0xa5a59a, 0.28, 0.05, 0.16]],
    [0xffffff, 0xd8d0c0], (x, z) => shore(x, z) > 0.6);
  // low shrubs
  scatter(240, 6, winter
    ? [[0.6, 0.3, 0.55, 0x4a5a48, 0, 0.15, 0], [0.36, 0.22, 0.36, 0x56674f, 0.12, 0.38, -0.05], [0.3, 0.2, 0.34, 0x3f4e3f, -0.34, 0.1, 0.2],
      [0.62, 0.1, 0.57, 0xe4ecf2, 0, 0.35, 0], [0.38, 0.08, 0.38, 0xdbe5ec, 0.12, 0.5, -0.05]]
    : [[0.6, 0.3, 0.55, 0x3d7a33, 0, 0.15, 0], [0.36, 0.22, 0.36, 0x4b8c3c, 0.12, 0.38, -0.05], [0.3, 0.2, 0.34, 0x356b2c, -0.34, 0.1, 0.2]],
    winter ? [0xffffff, 0xeaeaea] : [0xffffff, 0xe0ecc8], (x, z) => land(x, z) && noise(x, z, 10, 40) > 0.58);
  // reeds at the water's edge
  scatter(320, 7, winter
    ? [[0.06, 0.7, 0.06, 0xb4a878, 0, 0.35, 0], [0.06, 0.55, 0.06, 0xa39868, 0.15, 0.27, 0.05], [0.1, 0.18, 0.1, 0x6b5a40, 0, 0.7, 0], [0.12, 0.05, 0.12, 0xe6eef4, 0, 0.8, 0]]
    : [[0.06, 0.7, 0.06, 0x8aa04a, 0, 0.35, 0], [0.06, 0.55, 0.06, 0x7c9440, 0.15, 0.27, 0.05], [0.1, 0.18, 0.1, 0x7a5230, 0, 0.7, 0]],
    [0xffffff], (x, z) => shore(x, z) > 0.05 && noise(x, z, 6, 50) > 0.5,
    i => {                                              // only along the two banks
      const z = sown.z0 + hash(i, 7 + sown.salt, 22) * (sown.z1 - sown.z0);
      const side = hash(i, 7, 26) < 0.5 ? -1 : 1;
      return [riverX(z) + side * (RIVER_HALF + 0.15 + hash(i, 7, 21) * 0.8), z];
    });
}

// Nothing small pokes up through a floor, a field or a doorway
function clearScenery() {
  const key = buildings.map(b => b.id).join() + ' ' + sites.map(s => s.id).join();
  if (key === cleared) return;
  cleared = key;
  const floors = [...buildings, ...sites.filter(s => s.kind !== 'relic').map(s => ({ x: s.x, z: s.z, half: s.kind === 'post' ? 3.8 : 1.6 }))];
  const none = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const { mesh, spots } of scenery) {
    spots.forEach((spot, i) => {
      const covered = floors.some(f => Math.abs(spot.x - f.x) < f.half + 0.3 && Math.abs(spot.z - f.z) < f.half + 0.3);
      mesh.setMatrixAt(i, covered ? none : spot.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
}

