'use strict';
// ---------- Bears ----------
const bears = [];

// The bear's pieces, each worked out once: little cubes, y up and z towards its nose
const BEAR_FUR = [0x6b4226, 0x6b4226, 0x74492a, 0x5f3a20];
const bearShapes = new Map();
function bearShape(name) {
  if (bearShapes.has(name)) return bearShapes.get(name);
  const fur = (x, y, z) => BEAR_FUR[Math.floor(hash(x + y * 7, z + y * 3, 81) * BEAR_FUR.length)];
  const block = (set, x0, x1, y0, y1, z0, z1, colour) => {
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) set(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
      }
    }
  };
  const make = {
    body: set => {                                       // rounded, with a hump over the shoulders and a stub tail
      block(set, -4, 4, 0, 7, -7, 7, (x, y, z) => y < 2 ? 0x8a5c38 : fur(x, y, z));
      for (const x of [-4, 4]) for (const y of [0, 7]) for (let z = -7; z <= 7; z++) set.gone(x, y, z);
      for (const x of [-4, 4]) for (let y = 0; y <= 7; y++) for (const z of [-7, 7]) set.gone(x, y, z);
      for (let x = -4; x <= 4; x++) for (const y of [0, 7]) for (const z of [-7, 7]) set.gone(x, y, z);
      block(set, -3, 3, 8, 8, 0, 5, fur);
      block(set, -2, 2, 9, 9, 1, 4, fur);
      block(set, -1, 1, 4, 6, -9, -8, 0x5f3a20);
    },
    head: set => {
      block(set, -3, 3, 0, 6, -3, 3, (x, y, z) => Math.abs(x) === 3 && (y === 0 || y === 6) ? null : fur(x, y, z));
      for (const x of [-2, 2]) {                                      // eyes, each with a glint, under a brow
        set(x, 4, 4, 0x120c08);
        set(x - Math.sign(x), 4, 4, 0xf4ead8);
        set(x, 5, 4, 0x4a2c18);
      }
      block(set, -3, 3, 2, 2, 3, 3, (x) => Math.abs(x) === 3 ? 0x8a5c38 : 0x74492a);
    },
    snout: set => {
      block(set, -2, 2, 0, 2, 0, 3, 0xc49a6c);
      block(set, -1, 1, 2, 2, 3, 3, 0x1a120c);
      set(0, 1, 3, 0x1a120c);
      block(set, -1, 1, 0, 0, 3, 3, 0x6a3f30);
    },
    ear: set => { block(set, -1, 1, 0, 2, 0, 0, 0x4a2c18); set(0, 0, 0, 0xc49a6c); set(0, 1, 0, 0xc49a6c); },
    leg: set => {
      block(set, -1, 1, 0, 3, -1, 1, (x, y) => y < 1 ? 0x3a2212 : 0x4a2c18);
      block(set, -1, 1, 0, 0, 2, 2, x => x ? 0xe8dcc0 : 0x3a2212);                        // claws
    },
  }[name];
  const cubes = new Map();
  const set = (x, y, z, colour) => { if (colour !== null) cubes.set(`${x} ${y} ${z}`, [x, y, z, colour]); };
  set.gone = (x, y, z) => cubes.delete(`${x} ${y} ${z}`);
  make(set);
  bearShapes.set(name, voxelShape(put => { for (const cube of cubes.values()) put(...cube); }, 0.1));
  return bearShapes.get(name);
}

function createBear(x, z) {
  if (heightAt(x, z) > 0.3) return;
  const group = new THREE.Group();
  const fur = new THREE.MeshLambertMaterial({ vertexColors: true });     // one each, so that a dead one can fade
  const piece = (name, px, py, pz, parent = group) => {
    const mesh = new THREE.Mesh(bearShape(name), fur);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };
  // Shapes are built from the ground up, so each is lowered to sit round its own middle
  const lowered = (name, by) => {
    const key = `${name} low`;
    if (!bearShapes.has(key)) bearShapes.set(key, bearShape(name).clone().translate(0, -by, 0));
    return key;
  };
  // The body, head and ears move as one (the torso, which rolls and bobs as the bear walks); the head
  // hangs from a neck of its own, so that it can swing against the shoulders. The legs are on the ground.
  const torso = new THREE.Group(), neck = new THREE.Group();
  torso.position.set(0, 0.75, 0);
  neck.position.set(0, 0.35, 0.75);
  group.add(torso);
  torso.add(neck);
  piece(lowered('body', 0.4), 0, 0, 0, torso);
  piece(lowered('head', 0.35), 0, 0, 0.2, neck);
  piece(lowered('snout', 0.15), 0, -0.1, 0.5, neck);
  for (const side of [-1, 1]) {
    piece(lowered('ear', 0.1), side * 0.24, 0.42, 0.15, neck);
    for (const end of [-1, 1]) piece(lowered('leg', 0.4), side * 0.33, 0.4, end * 0.5);      // swung from the top
  }

  const bear = { type: 'bear', ...STATS.bear, maxHp: STATS.bear.hp, group, path: [], best: Infinity,
    stuck: 0, cooldown: 0, target: null, repath: 0, home: new THREE.Vector2(x, z), idle: Math.random() * 3 };
  group.traverse(part => { part.userData.bear = bear; });
  bear.paws = group.children.filter(piece => piece.position.y === 0.4);       // rear and front on one side, then the other
  bear.torso = torso;
  bear.neck = neck;
  bear.muzzleParts = [neck];                                                   // lunges with the head
  group.rotation.order = 'YXZ';
  bear.healthBar = createHealthBar(2.1);
  group.add(bear.healthBar);
  group.position.set(x, 0, z);
  scene.add(group);
  makeLod(bear, true);
  bear.id = nextId++;
  bears.push(bear);
}

// A bear's walk: four beats (hind foot, the fore foot on its side, then the other side), a heavy roll from
// shoulder to shoulder and a head that swings against it. Running, the pairs bound together and it humps.
const BEAR_STEP = 1.0, BEAR_BOUND = 2.0;                // ground covered by one whole step cycle, walking and running
const WALK_BEATS = [0, 0.25, 0.5, 0.75], BOUND_BEATS = [0, 0.2, 0, 0.2];
function poseBear(v, dt, moved) {
  const speed = v.bearSpeed = (v.bearSpeed ?? 0) + ((moved < 2 ? moved / dt : 0) - (v.bearSpeed ?? 0)) * Math.min(1, dt * 6);
  const run = THREE.MathUtils.smoothstep(speed, 1.9, 2.7), pace = v.pace ?? 0;
  if (moved > 0.4 * dt && moved < 2) v.bearPhase = ((v.bearPhase ?? 0) + moved / (BEAR_STEP + (BEAR_BOUND - BEAR_STEP) * run)) % 1;
  const phase = v.bearPhase ?? 0, tau = Math.PI * 2, mix = (a, b) => a + (b - a) * run;
  const amplitude = mix(0.62, 0.95) * pace;
  v.paws.forEach((leg, i) => {
    const turn = tau * (phase + mix(WALK_BEATS[i], BOUND_BEATS[i]));
    leg.rotation.x = Math.sin(turn) * amplitude;                         // a foot goes back while it is down
    leg.position.y = 0.4 + Math.max(0, -Math.cos(turn)) * 0.07 * pace;   // and up while it comes forward
  });
  const bob = mix(Math.cos(phase * tau * 2) * 0.02, Math.sin(phase * tau + 0.6) * 0.07) * pace;
  const roll = mix(Math.sin(phase * tau + 0.3) * 0.06, 0.01) * pace;
  const pitch = mix(Math.sin(phase * tau * 2 + 1) * 0.025, Math.sin(phase * tau + 0.3) * 0.13) * pace;
  const yaw = mix(Math.sin(phase * tau) * 0.05, 0) * pace;
  v.torso.position.y = 0.75 + bob;
  v.torso.rotation.set(pitch, yaw, roll);
  v.neck.rotation.set(-pitch * 1.6 + Math.sin(phase * tau * 2 + 2) * 0.03 * pace, -yaw * 1.5, -roll * 1.3);   // the head stays level
}

// ---------- Deer ----------
// Herds graze and wander. A hit sends the herd running; two arrows from a villager bring one down, and it leaves meat to gather.
// They are handled like bears (the host moves them, friends are told), but never fight.
const DEER_S = 0.075;                                  // one cube of the deer
const deerShapes = new Map();
const deerMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
const DEER_FUR = [0xb07a45, 0xa97242, 0xb8824b], DEER_BACK = [0x8a5a30, 0x935f34], DEER_BELLY = [0xe6d3ae, 0xdcc7a0], DEER_RUMP = [0xf3e8d0, 0xece0c6];
const DEER_LEG = [0xa06c3c, 0x976535], DEER_SHIN = [0x6e4727, 0x65401f], DEER_HOOF = 0x211812, DEER_NOSE = 0x2a2220, DEER_EYE = 0x15110e;
const DEER_EAR = [0xb07a45, 0x9d6a3b], DEER_EARIN = 0xdfb892, DEER_HORN = [0xd9c9a0, 0xcdb98a, 0xe2d4ae];
const HIND_HIP = 0.42, HIND_HOCK = -0.38;
const deerMix = (list, a, b, c) => list[Math.floor(hash(a, b, c) * list.length)];
const deerFill = (set, x0, x1, y0, y1, z0, z1, colour) => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, typeof colour === 'function' ? colour(x, y, z) : colour);
};
// A part is built in whole-deer cube coordinates and hangs from a pivot, so it can turn there
function deerLimb(parent, parentAt, at, key, build) {
  const pivot = new THREE.Group(), S = DEER_S;
  pivot.position.set((at[0] - parentAt[0]) * S, (at[1] - parentAt[1]) * S, (at[2] - parentAt[2]) * S);
  if (build) {
    if (!deerShapes.has(key)) deerShapes.set(key, voxelShape(build, S));
    const mesh = new THREE.Mesh(deerShapes.get(key), deerMaterial);
    mesh.position.set(-at[0] * S, -at[1] * S, -at[2] * S);
    pivot.add(mesh);
  }
  parent.add(pivot);
  return pivot;
}
function deerRig(stag) {
  const root = new THREE.Group(), R = {}, B = [0, 11, 0], S = DEER_S;
  const F = deerFill;
  R.body = deerLimb(root, [0, 0, 0], B, 'body', set => {
    F(set, -1, 1, 9, 14, -7, 6, (x, y, z) => y === 14 ? deerMix(DEER_BACK, x, z, 1) : y === 9 ? deerMix(DEER_BELLY, x, z, 2) : y === 10 && Math.abs(x) < 1 ? deerMix(DEER_BELLY, x, z, 3) : deerMix(DEER_FUR, x, y * 3 + z, 4));
    F(set, -1, 1, 10, 13, -7, -7, (x, y) => deerMix(DEER_RUMP, x, y, 5));
    F(set, -1, 1, 13, 13, -6, -6, (x, y) => deerMix(DEER_RUMP, x, y, 6));
    F(set, -1, 1, 9, 12, 6, 6, (x, y) => y < 11 ? deerMix(DEER_BELLY, x, y, 7) : deerMix(DEER_FUR, x, y, 8));
    for (const [x, y, z] of [[-1, 12, -2], [1, 11, 1], [-1, 11, 3], [1, 13, -4]]) set(x, y, z, 0xc99358);
  });
  R.legs = {};
  for (const [name, x, z, hind] of [['FL', -1, 4, false], ['FR', 1, 4, false], ['BL', -1, -5, true], ['BR', 1, -5, true]]) {
    const hip = deerLimb(R.body, B, [x, 9, z], `hip ${x} ${z}`, set => {
      F(set, x, x, 8, 10, z - 1, z + 1, (X, Y, Z) => deerMix(DEER_LEG, X, Y + Z, 9));
      F(set, x, x, 5, 7, z, z, (X, Y) => deerMix(DEER_LEG, X, Y, 21));
    });
    const knee = deerLimb(hip, [x, 9, z], [x, 5, z], `knee ${x} ${z}`, set => F(set, x, x, 1, 4, z, z, (X, Y) => deerMix(DEER_SHIN, X, Y, 10)));
    const hoof = deerLimb(knee, [x, 5, z], [x, 1, z + 0.5], `hoof ${x} ${z}`, set => F(set, x, x, 0, 0, z, z + 1, DEER_HOOF));
    if (hind) hip.position.y -= 0.34 * S;
    R.legs[name] = { hip, knee, hoof, hind };
  }
  const shoulder = [0, 13, 5];
  R.neck = deerLimb(R.body, B, shoulder, 'neck', set => {
    for (const [y0, y1, z0, z1, w] of [[12, 15, 4, 6, 1], [15, 17, 5, 7, 1], [17, 19, 6, 8, 0], [19, 21, 7, 9, 0]]) {
      F(set, -w, w, y0, y1, z0, z1, (x, y, z) => y < 15 && z > 5 ? deerMix(DEER_FUR, x, y, 11) : y < 18 ? deerMix(DEER_FUR, x, z, 12) : deerMix(DEER_LEG, x, y, 13));
    }
    F(set, 0, 0, 14, 18, 7, 8, (x, y, z) => deerMix(DEER_BELLY, y, z, 14));
  });
  const headAt = [0, 20, 8];
  R.head = deerLimb(R.neck, shoulder, headAt, 'head', set => {
    F(set, -1, 1, 19, 22, 8, 11, (x, y, z) => deerMix(DEER_LEG, x, y + z, 15));
    F(set, 0, 0, 19, 20, 12, 14, (x, y, z) => deerMix(DEER_LEG, y, z, 16));
    F(set, 0, 0, 19, 19, 14, 14, DEER_NOSE);
    F(set, 0, 0, 18, 18, 12, 13, (x, y, z) => deerMix(DEER_BELLY, y, z, 17));
    set(-1, 21, 10, DEER_EYE); set(1, 21, 10, DEER_EYE);
    set(0, 20, 14, DEER_NOSE);
  });
  for (const s of [-1, 1]) {
    R['ear' + s] = deerLimb(R.head, headAt, [s * 1.5, 22, 9], `ear ${s}`, set => {
      F(set, s * 2, s * 2, 22, 24, 8, 9, (x, y, z) => z === 9 && y < 24 ? DEER_EARIN : deerMix(DEER_EAR, x, y, 19));
    });
  }
  if (stag) {
    R.antlers = deerLimb(R.head, headAt, [0, 22, 9], 'antlers', set => {
      for (const s of [-1, 1]) {
        const beam = [[1, 22, 9], [1, 23, 9], [1, 24, 8], [2, 25, 8], [2, 26, 8], [2, 27, 7], [3, 28, 7], [3, 29, 7], [3, 30, 7]];
        const tines = [[1, 23, 10], [1, 24, 11], [2, 26, 9], [2, 27, 10], [3, 28, 8], [4, 29, 7], [4, 30, 7], [3, 31, 6], [2, 29, 8]];
        for (const [x, y, z] of [...beam, ...tines]) set(s * x, y, z, deerMix(DEER_HORN, x * s, y, z));
      }
    });
  }
  R.tail = deerLimb(R.body, B, [0, 14, -7], 'tail', set => { F(set, 0, 0, 12, 14, -9, -8, (x, y, z) => deerMix(DEER_RUMP, y, z, 20)); set(0, 11, -8, 0xcfc2a6); });
  R.bodyY = B[1] * S;
  return { root, R };
}

function createDeer(x, z, stag = Math.random() < 0.4, force = false) {
  if (!force && heightAt(x, z) > 0.3) return null;
  const { root, R } = deerRig(stag);
  const deer = { type: 'bear', deer: stag ? 2 : 1, ...STATS.deer, maxHp: STATS.deer.hp, group: root, path: [], best: Infinity,
    stuck: 0, cooldown: 0, target: null, repath: 0, home: new THREE.Vector2(x, z), idle: Math.random() * 8, muzzleParts: [], deerRig: R, clock: Math.random() * 40 };
  root.traverse(part => { part.userData.bear = deer; });
  root.rotation.order = 'YXZ';
  root.rotation.y = Math.random() * Math.PI * 2;
  deer.healthBar = createHealthBar(1.7);
  root.add(deer.healthBar);
  root.position.set(x, 0, z);
  scene.add(root);
  makeLod(deer, true);
  deer.id = nextId++;
  bears.push(deer);
  return deer;
}

const deerEase = (value, goal, rate) => value + (goal - value) * Math.min(1, rate);
// Every screen works the gait out from how fast the deer is moving: grazing, standing, alert, walking or running
function poseDeer(v, dt, speed) {
  const R = v.deerRig, L = R.legs, t = v.clock += dt, k = Math.min(1, dt * 7);
  const run = speed > 2.4, walk = !run && speed > 0.25;
  const pose = v.dpose ??= { neck: 0.2, head: 0, pitch: 0, bob: 0, yaw: 0 };
  v.dphase = (v.dphase ?? 0) + speed * dt * (run ? 2.0 : 4.7);
  const phase = v.dphase;
  const cycle = (t * 0.5 + (v.id ?? 0) * 3.1) % 24;
  const mode = run ? 'run' : walk ? 'walk' : cycle < 13 ? 'graze' : cycle < 19 ? 'idle' : 'alert';
  const target = { neck: 0.15, head: 0, pitch: 0, bob: 0, yaw: 0 };
  const legs = { FL: [0, 0], FR: [0, 0], BL: [0, 0], BR: [0, 0] };
  let earSpread = [0.55, 0.55], earTurn = 0, tailGoal = 0.1, chew = 0;
  if (mode === 'idle') {
    target.neck = 0.12 + Math.sin(t * 0.9) * 0.03;
    target.yaw = Math.sin(t * 0.45) * 0.55;
    tailGoal = Math.sin(t * 3) * 0.25 * (Math.sin(t * 0.7) > 0.85 ? 1 : 0.1);
    if (Math.sin(t * 1.3) > 0.93) earSpread[0] = 0.1;
    if (Math.sin(t * 1.1 + 2) > 0.95) earSpread[1] = 0.1;
  } else if (mode === 'walk') {
    const pair = p => ({ hip: Math.sin(p) * 0.5, knee: Math.max(0, -Math.cos(p)) * 0.85 });
    const a = pair(phase), b = pair(phase + Math.PI);
    legs.FL = [a.hip, a.knee]; legs.BR = [a.hip * 0.9, a.knee * 1.1];
    legs.FR = [b.hip, b.knee]; legs.BL = [b.hip * 0.9, b.knee * 1.1];
    target.bob = Math.abs(Math.sin(phase)) * 0.02;
    target.pitch = Math.sin(phase * 2) * 0.02;
    target.neck = 0.1 + Math.sin(phase * 2 + 1) * 0.07;
    target.head = Math.sin(phase * 2 + 2) * 0.1;
    tailGoal = Math.sin(phase) * 0.15;
  } else if (mode === 'run') {
    const leg = p => [Math.sin(p) * 0.95, Math.max(0, -Math.cos(p) + 0.1) * 1.25];
    legs.FL = leg(phase); legs.FR = leg(phase + 0.35); legs.BL = leg(phase - 1.5); legs.BR = leg(phase - 1.85);
    target.bob = Math.max(0, Math.sin(phase - 0.4)) * 0.13;
    target.pitch = Math.sin(phase - 0.9) * 0.1;
    target.neck = 0.62 + Math.sin(phase - 0.4) * 0.1;
    target.head = -0.35 + Math.sin(phase) * 0.06;
    tailGoal = -0.9;
    earSpread = [0.2, 0.2]; earTurn = -0.5;
  } else if (mode === 'graze') {
    target.neck = 1.62 + Math.sin(t * 0.9) * 0.04;
    target.head = 0.55;
    target.pitch = 0.05;
    chew = Math.sin(t * 11) * 0.05;
    tailGoal = Math.sin(t * 2.3) * 0.3 * (Math.sin(t * 0.6) > 0.3 ? 1 : 0.15);
    if (Math.sin(t * 1.9) > 0.9) earSpread[0] = 0.15;
    if (Math.sin(t * 1.5 + 1) > 0.92) earSpread[1] = 0.15;
  } else {
    target.neck = -0.18 + Math.sin(t * 1.2) * 0.015;
    target.head = -0.08;
    target.yaw = Math.sin(t * 0.8) > 0.6 ? 0.4 : Math.sin(t * 0.8) < -0.6 ? -0.4 : 0;
    earSpread = [0.35, 0.35]; earTurn = 0.55;
    tailGoal = -1.15;
    const c = (t % 3.2) / 3.2, stamp = c < 0.3 ? Math.sin(c / 0.3 * Math.PI * 3) : 0;
    legs.FR = [-0.35 + (c < 0.3 ? -0.25 : 0), c < 0.3 ? 0.9 + stamp * 0.3 : 0];
    target.pitch = -0.03;
  }
  for (const key in pose) pose[key] = deerEase(pose[key], target[key], k);
  R.body.position.y = R.bodyY + pose.bob;
  R.body.rotation.x = pose.pitch;
  R.neck.rotation.set(pose.neck, pose.yaw, 0);
  R.head.rotation.set(pose.head + chew, 0, 0);
  R.tail.rotation.set(deerEase(R.tail.rotation.x, tailGoal, k), Math.sin(t * 5) * (mode === 'idle' || mode === 'graze' ? 0.18 : 0.05), 0);
  const quick = walk || run ? 1 : k;
  for (const name in legs) {
    const leg = L[name], [hip, knee] = legs[name];
    const goal = leg.hind ? [HIND_HIP + hip, HIND_HOCK - knee * 0.9] : [hip, knee];
    leg.hip.rotation.x = deerEase(leg.hip.rotation.x, goal[0], quick);
    leg.knee.rotation.x = deerEase(leg.knee.rotation.x, goal[1], quick);
    leg.hoof.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * (leg.hind ? 0.85 : 0.5);
  }
  [-1, 1].forEach((s, i) => {
    const ear = R['ear' + s];
    ear.rotation.z = deerEase(ear.rotation.z, s * earSpread[i], k * 2);
    ear.rotation.x = deerEase(ear.rotation.x, earTurn, k * 2);
  });
}

// ---------- Hunting ----------
// A hit sends the herd running away from whoever shot
function scareDeer(deer, from) {
  const p = deer.group.position;
  for (const d of bears) {
    if (!d.deer || d.fleeing && d !== deer) continue;
    if (d !== deer && Math.hypot(d.group.position.x - p.x, d.group.position.z - p.z) > DEER_HERD) continue;
    d.scareFrom = { x: from.x, z: from.z };
    d.alarm = true;
  }
}
function runFrom(deer) {
  const p = deer.group.position, from = deer.scareFrom ?? { x: p.x + 1, z: p.z }, limit = MAP_SIZE / 2 - 3;
  const away = Math.atan2(p.x - from.x, p.z - from.z);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const a = away + turn + (Math.random() - 0.5) * 0.3;
    const x = THREE.MathUtils.clamp(p.x + Math.sin(a) * DEER_RUN, -limit, limit), z = THREE.MathUtils.clamp(p.z + Math.cos(a) * DEER_RUN, -limit, limit);
    if (rough(x, z, 0.8)) continue;
    deer.fleeing = true;
    walkTo(deer, new THREE.Vector2(x, z));
    deer.home.set(x, z);
    return;
  }
}
function updateDeer(dt) {
  for (const d of bears) {
    if (!d.deer) continue;
    if (!d.alarm) {                                         // a hunter creeping up spooks it too
      const p = d.group.position, hunter = units.find(u => u.target === d && Math.hypot(u.group.position.x - p.x, u.group.position.z - p.z) < DEER_SPOOK);
      if (hunter) scareDeer(d, hunter.group.position);
    }
    if (d.alarm) {
      d.alarm = false;
      runFrom(d);
    }
    if (d.fleeing && !d.path.length) d.fleeing = false;
  }
}

// What is left lying where a deer fell: its meat, for villagers to gather
function createCarcass(x, z) {
  const { root, R } = deerRig(hash(Math.round(x), Math.round(z), 78) < 0.5);
  R.neck.rotation.set(0.5, 0.3, 0);
  R.head.rotation.x = 0.3;
  R.legs.FL.hip.rotation.x = 0.7; R.legs.FR.hip.rotation.x = 0.4; R.legs.FL.knee.rotation.x = 0.5; R.legs.FR.knee.rotation.x = 0.8;
  R.legs.BL.hip.rotation.x = 1.1; R.legs.BR.hip.rotation.x = 0.9; R.legs.BL.knee.rotation.x = -0.6; R.legs.BR.knee.rotation.x = -0.2;
  R.body.position.y = R.bodyY;
  const lying = new THREE.Group();
  lying.add(root);
  root.rotation.z = Math.PI / 2;
  root.position.set(R.bodyY * 0.78, 0.1, 0);
  const group = new THREE.Group();
  group.add(lying);
  group.rotation.y = hash(Math.round(x * 3), Math.round(z * 3), 79) * Math.PI * 2;
  group.position.set(x, heightAt(x, z), z);
  scene.add(group);
  const node = { kind: 'food', meat: true, group, x, z, radius: 0.9, left: DEER_FOOD, max: DEER_FOOD, id: nextId++ };
  nodes.push(node);
  return node;
}

// Deer in herds, near every town but not by it, and more further out
function placeDeer() {
  const herd = (cx, cz) => {
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const x = cx + (Math.random() - 0.5) * 5, z = cz + (Math.random() - 0.5) * 5;
      if (!rough(x, z, 0.8)) createDeer(x, z);
    }
  };
  for (const start of STARTS) {
    for (const [dx, dz] of [[16, -19], [-27, 21]]) {
      const [x, z] = nearStart(start, dx, dz);
      if (!rough(x, z, 1.5)) { herd(x, z); break; }              // one herd near each town
    }
  }
  const wanted = Math.max(2, Math.round(HEART / 90)), limit = HEART / 2 - 10;
  for (let made = 0, tries = 0; made < wanted && tries < 80; tries++) {
    const x = (Math.random() * 2 - 1) * limit, z = (Math.random() * 2 - 1) * limit;
    if (rough(x, z, 1.5) || STARTS.some(s => Math.hypot(s.x - x, s.z - z) < 30)) continue;
    herd(x, z);
    made++;
  }
}

// The villager takes a bow out to hunt, put away again afterwards
function huntBow(v) {
  if (v.huntBow) return v.huntBow;
  const bow = joint(v.rig.arms[0], -0.02, -0.45, 0.12);
  for (const [w, h, d, y, z2] of [[0.08, 0.6, 0.08, 0, 0], [0.08, 0.3, 0.08, 0.4, -0.08], [0.08, 0.3, 0.08, -0.4, -0.08]]) part(bow, w, h, d, 0xc08a45, 0, y, z2);
  part(bow, 0.02, 1.05, 0.02, 0xeeeeee, 0, 0, -0.14);
  v.huntArrow = part(bow, 0.05, 0.05, 0.6, 0xf5e6b8, 0, 0, 0.1);
  v.huntArrow.visible = false;
  return v.huntBow = bow;
}

// The same number around every start area, none close to a town
function placeBears() {
  const spots = [[-6, -26], [14, 26], [-30, 8]].slice(0, BEAR_COUNT / 4);
  if (BIG_LAYOUT && !ENGINE.on) spots.push(...WILD_BEARS);
  for (const [x, z] of wildBears) if (!rough(x, z, 1)) createBear(x, z);
  for (const start of STARTS) {
    for (const [dx, dz] of spots) {
      const [x, z] = nearStart(start, dx, dz);
      if (!rough(x, z, 1)) createBear(x, z);
    }
  }
}

// ---------- Ruin guardians ----------
// A ruin's treasure is watched over by one to three guardians: a soldier's and an archer's strength and more.
// They sit by it until struck, chase no further than their leash, then walk back and mend.
// The game handles them as it does bears (nobody's side, never starting a fight), with a look of their own.
const GUARD_LEASH = 15, GUARD_HEAL = 10;         // how far from the ruin they will follow; health back each second
const GUARD_SEATS = [[[0, 1.8]], [[-1.2, 1.4], [0.6, 1.9]], [[-1.6, 1], [-0.45, 1.9], [0.85, 1.9]]];     // clear of the tall column
const GUARD_KINDS = [['soldier'], ['soldier', 'archer'], ['soldier', 'archer', 'soldier']];
// the better the treasure, the more of them
const guardsFor = reward => reward.unit ? 3 : reward.stock === 'gold' || reward.stock === 'metal' ? 2 : 1;

const guardShapes = new Map();
function guardShape(name) {
  if (guardShapes.has(name)) return guardShapes.get(name);
  const slate = 0x3f4652, dark = 0x2b303a, gold = 0xd9a21c, bright = 0xf2c230, red = 0x8e2434, deep = 0x6a1a28,
    skin = 0xcfa87c, hood = 0x24483f, glow = 0x6fffe8, wood = 0x5c3d22;
  let drop = 0;                                   // how far the piece is lowered, so it turns about its top or grip
  const geometry = voxelShape(set => {
    const fill = (x0, x1, y0, y1, z0, z1, colour) => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, colour);
    };
    if (name === 'soldier' || name === 'archer') {
      const archer = name === 'archer';
      fill(-3, 3, 7, 13, -1, 1, slate);                                      // chest
      fill(-3, 3, 7, 7, -2, 2, gold);                                        // belt
      fill(-1, 1, 5, 12, 2, 2, red);                                         // tabard
      fill(0, 0, 9, 11, 2, 2, bright);
      fill(-3, 3, 5, 12, -2, -2, deep);                                      // cloak
      for (const x of [-4, 4]) fill(x, x, 12, 13, -2, 2, archer ? hood : gold);   // shoulders
      fill(-2, 2, 14, 17, -2, 2, skin);                                      // head
      for (const x of [-1, 1]) set(x, 16, 2, glow);                          // eyes that shine
      fill(-1, 1, 14, 14, 3, 3, archer ? hood : dark);
      if (archer) {
        fill(-3, 3, 18, 18, -3, 2, hood); fill(-2, 2, 19, 19, -3, 1, hood);
        fill(-3, -3, 13, 17, -3, 1, hood); fill(3, 3, 13, 17, -3, 1, hood); fill(-2, 2, 13, 17, -3, -3, hood);
        fill(-2, 2, 18, 18, 3, 3, gold);
        fill(2, 3, 9, 15, -4, -3, wood); for (const x of [2, 3]) set(x, 16, -4, red);   // quiver
      } else {
        fill(-3, 3, 17, 18, -3, 3, gold); fill(-2, 2, 19, 19, -2, 2, bright);
        for (const x of [-3, 3]) fill(x, x, 14, 16, -2, 1, gold);            // cheek plates
        fill(0, 0, 20, 21, -3, 2, red); fill(0, 0, 18, 19, -4, -4, red);     // crest
      }
    } else if (name === 'leg') {
      drop = 0.7;
      fill(-1, 1, 2, 6, -1, 1, dark);
      fill(-1, 1, 0, 1, -1, 2, wood);
      fill(-1, 1, 2, 2, -1, 1, gold);
    } else if (name === 'arm') {
      drop = 0.55;
      fill(-1, 0, 2, 6, -1, 0, slate);
      fill(-1, 0, 1, 2, -1, 0, gold);
      fill(-1, 0, 0, 0, -1, 0, skin);
    } else if (name === 'shield') {
      drop = 0.45;
      for (let y = 0; y <= 8; y++) for (let z = -4; z <= 4; z++) {
        const d = Math.hypot(y - 4, z);
        if (d <= 4.3) set(0, y, z, d > 3.2 ? bright : d < 1.2 ? glow : red);
      }
    } else if (name === 'bow') {
      drop = 0.7;
      for (let y = 0; y <= 14; y++) {
        const bend = Math.round(3 * Math.sin(y / 14 * Math.PI));
        set(0, y, bend, y > 5 && y < 9 ? gold : wood);
        set(0, y, 0, 0xe9dfc0);
      }
    } else if (name === 'spear') {
      drop = 0.9;
      fill(0, 0, 0, 22, 0, 0, wood);
      fill(-1, 1, 21, 21, 0, 0, gold);
      fill(0, 0, 23, 26, 0, 0, bright);
      fill(-1, 1, 23, 23, 0, 0, bright);
    }
  }, 0.1);
  if (drop) geometry.translate(0, -drop, 0);
  guardShapes.set(name, geometry);
  return geometry;
}

function createGuard(x, z, kind, site) {
  const group = new THREE.Group(), body = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ vertexColors: true });     // one each, so that a dead one can fade
  const piece = (name, parent, px = 0, py = 0, pz = 0) => {
    const mesh = new THREE.Mesh(guardShape(name), skin);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  };
  group.add(body);
  piece(kind, body);
  const legs = [-0.18, 0.18].map(px => piece('leg', body, px, 0.7, 0));
  const arms = [-0.46, 0.5].map(px => piece('arm', body, px, 1.3, 0));
  piece(kind === 'archer' ? 'bow' : 'shield', arms[0], -0.16, -0.4, 0.05);
  const spear = kind === 'archer' ? null : piece('spear', arms[1], 0.05, -0.45, 0.1);

  const stats = STATS[kind === 'archer' ? 'guardArcher' : 'guardSoldier'];
  const guard = { type: 'bear', guard: kind, site, ...stats, maxHp: stats.hp, group, path: [], best: Infinity,
    stuck: 0, cooldown: 0, target: null, repath: 0, home: new THREE.Vector2(x, z), idle: 0,
    pose: { body, legs, arms, spear }, muzzleParts: [] };
  group.traverse(part => { part.userData.bear = guard; });
  group.rotation.order = 'YXZ';
  guard.healthBar = createHealthBar(2.5);
  group.add(guard.healthBar);
  group.position.set(x, 0, z);
  scene.add(group);
  makeLod(guard, true);
  guard.id = nextId++;
  bears.push(guard);
  return guard;
}

function placeGuards(site) {
  const number = guardsFor(REWARDS[site.reward]);
  GUARD_KINDS[number - 1].forEach((kind, i) => {
    const [dx, dz] = GUARD_SEATS[number - 1][i];
    createGuard(site.x + dx, site.z + dz, kind, site.id);
  });
}
const guardsOf = site => bears.filter(b => b.guard && b.site === site);
const inLeash = (guard, u) => Math.hypot(u.group.position.x - guard.home.x, u.group.position.z - guard.home.y) <= GUARD_LEASH;

// Run by the host: give up on whoever got away, take on whoever is still at them, walk home and mend
function updateGuards(dt) {
  for (const g of bears) {
    if (!g.guard) continue;
    if (g.target && (!alive(g.target) || !inLeash(g, g.target))) {
      g.target = null;
      g.path = [];
    }
    g.target ??= units.find(u => u.target?.guard && u.target.site === g.site && u.fighting && inLeash(g, u)) ?? null;
    if (g.target) continue;
    g.hp = Math.min(g.maxHp, g.hp + GUARD_HEAL * dt);
    if (g.path.length) continue;
    const { x, z } = g.group.position;
    if (Math.hypot(g.home.x - x, g.home.y - z) <= 0.5) g.group.rotation.y = 0;     // sat facing the front
    else if ((g.repath -= dt) <= 0) {
      g.repath = 1;
      walkTo(g, g.home.clone());
    }
  }
}

// Every screen: sat by the treasure, on their feet, or striking
function poseGuard(v, swing) {
  const { body, legs, arms, spear } = v.pose;
  const sitting = !v.target && !v.path.length &&
    Math.hypot(v.group.position.x - v.home.x, v.group.position.z - v.home.y) <= 0.6;
  const blow = v.act == null ? 0 : Math.sin(Math.min(1, v.act / SWING_TIME) * Math.PI);
  body.position.y = sitting ? -0.3 : 0;
  legs.forEach((leg, i) => { leg.rotation.x = sitting ? -1.5 : swing * (i ? -0.7 : 0.7); });
  arms.forEach((arm, i) => { arm.rotation.x = sitting ? -0.3 : -swing * (i ? -0.4 : 0.4); });
  if (blow) {
    if (spear) arms[1].rotation.x = -1.3 * blow;
    else arms[0].rotation.x = arms[1].rotation.x = -1.5 * blow;
  }
  if (spear) spear.rotation.x = blow * Math.PI / 2 - arms[1].rotation.x;
}

// The treasure on the ruin's middle stone: an open chest, and the gold and gems that go once it is taken
let treasureGeometry = null;
function treasureShapes() {
  if (treasureGeometry) return treasureGeometry;
  const wood = 0x7a4a26, dark = 0x5c3418, band = 0x3a3d42, gold = 0xf2c230, deep = 0xd9a21c, pale = 0xffe27a;
  const box3 = (set, x0, x1, y0, y1, z0, z1, colour) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) set(x, y, z, colour);
  };
  const chest = voxelShape(set => {
    box3(set, -6, 6, 0, 0, -3, 3, dark);
    for (let y = 1; y <= 5; y++) for (let x = -6; x <= 6; x++) for (let z = -3; z <= 3; z++) {
      if (Math.abs(x) === 6 || Math.abs(z) === 3) set(x, y, z, Math.abs(x) === 4 || Math.abs(x) === 6 && Math.abs(z) === 3 ? band : y === 5 ? deep : y % 2 ? wood : dark);
    }
    box3(set, -1, 1, 3, 5, 4, 4, deep); set(0, 4, 4, band);                        // the lock
    for (let y = 6; y <= 12; y++) for (let x = -6; x <= 6; x++) {                  // the lid, thrown back
      const rim = Math.abs(x) === 6 || y === 6 || y === 12;
      set(x, y, -4, Math.abs(x) === 4 ? band : rim ? deep : dark);
      if (y > 7 && y < 11) set(x, y, -5, Math.abs(x) === 4 ? band : wood);
    }
  }, 0.1);
  const loot = voxelShape(set => {
    for (let x = -5; x <= 5; x++) for (let z = -2; z <= 2; z++) {
      const high = 4 + Math.round(3 * Math.max(0, 1 - Math.hypot(x / 6, z / 3))) - (hash(x + 20, z + 20, 61) < 0.3 ? 1 : 0);
      for (let y = 1; y <= high; y++) set(x, y, z, [gold, gold, deep, pale][Math.floor(hash(x + y * 5 + 30, z + 30, 62) * 4)]);
    }
    box3(set, -3, -2, 7, 8, 0, 1, 0xd63b5b); box3(set, 2, 3, 6, 7, 1, 2, 0x4fe3d0); box3(set, 0, 0, 8, 9, -1, 0, 0xb98cff);
    box3(set, 3, 4, 6, 6, -2, -1, pale); box3(set, 3, 3, 7, 8, -2, -2, pale); box3(set, 2, 4, 9, 10, -3, -1, gold);    // a goblet
    for (const [x, z, n] of [[-8, 1, 2], [8, 0, 3], [-7, 4, 1], [4, 5, 2], [-3, 5, 1], [7, 4, 1], [-8, -2, 1]]) {      // spilled coins
      box3(set, x, x + 1, 0, n - 1, z, z + 1, hash(x + 20, z + 20, 63) < 0.5 ? gold : deep);
    }
  }, 0.1);
  return treasureGeometry = [chest, loot];
}

