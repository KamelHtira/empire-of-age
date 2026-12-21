'use strict';
// ---------- Gathering ----------
function gather(workers, target) {
  for (const v of workers) {
    v.board = v.unload = v.farm = null;
    v.belled = false;
    v.job = null;
    v.queue = [];
    v.target = null;
    v.gather = target;
    v.cut = false;
    if (v.cargo.kind !== target.kind) v.cargo = { kind: target.kind, amount: 0 };
    v.path = [];
  }
}

function showStock() {
  for (const kind in me.stock) document.getElementById(kind).textContent = unlimited ? '\u221e' : me.stock[kind];
  COSTS.advance = AGES[me.age]?.cost ?? {};
  // Fade the buttons you cannot pay for
  for (const button of menu.children) {
    const cost = COSTS[button.dataset.build ?? button.dataset.train ?? button.dataset.action];
    button.classList.toggle('poor', Boolean(cost) && missing(cost).length > 0);
  }
}

const costText = cost => Object.entries(cost).map(([kind, amount]) => `${amount} ${kind}`).join(', ');
const missing = (cost, player = me) => unlimited ? [] : Object.keys(cost).filter(kind => player.stock[kind] < cost[kind]);

let messageTimer;
function showMessage(text) {
  const message = document.getElementById('message');
  message.textContent = text;
  message.hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { message.hidden = true; }, 2000);
}

// Says something to one player, if they are the one at this screen
function tell(player, text) {
  if (player === me) showMessage(text);
  else deliver(player.conn, { t: 'msg', text });
}

function affords(cost, player = me) {
  const short = missing(cost, player);
  if (short.length) tell(player, `Not enough ${short.join(' and ')} (needs ${costText(cost)})`);
  return !short.length;
}

// Takes the resources, or says what is short
function pay(cost, player = me) {
  if (!affords(cost, player)) return false;
  if (!unlimited) for (const kind in cost) player.stock[kind] -= cost[kind];
  showStock();
  return true;
}

// Nearest spot beside a building that accepts this resource
function dropOff(v) {
  const { x, z } = v.group.position;
  const accepts = buildings.filter(b => b.owner === v.owner && b.progress >= 1 && (v.water
    ? b.type === 'dock'
    : b.type === 'townCenter' || (b.type === 'huntingLodge' ? Boolean(v.cargo.meat) : { mill: ['food'], lumberCamp: ['wood'], miningCamp: ['gold', 'metal'] }[b.type]?.includes(v.cargo.kind))));
  let best = null;
  for (const b of accepts) {
    const reach = b.half + UNIT_RADIUS + CORNER_MARGIN;
    const spot = v.water ? toWater(new THREE.Vector2(b.x, b.z)) : new THREE.Vector2(
      THREE.MathUtils.clamp(x, b.x - reach, b.x + reach),
      THREE.MathUtils.clamp(z, b.z - reach, b.z + reach)
    );
    const distance = Math.hypot(spot.x - x, spot.y - z);
    if (!best || distance < best.distance) best = { spot, distance, building: b };
  }
  return best;
}

// Is this spot on the same stretch of open ground as the unit, so it can really get there?
function joinsGround(v, x, z) {
  if (v.water) return true;
  const side = sideOf(v), grid = navGridFor(side), half = MAP_SIZE / 2;
  const cell = (px, pz) => {
    const i = Math.round(px + half), j = Math.round(pz + half);
    return i >= 0 && j >= 0 && i < CELLS && j < CELLS ? j * CELLS + i : -1;
  };
  const a = cell(v.group.position.x, v.group.position.z), b = cell(x, z);
  return a < 0 || b < 0 || !grid.areas[a] || grid.areas[a] === grid.areas[b];
}

// A free place to stand beside a source: nearest side first, and not where someone else works
function gatherPlace(v, node) {
  const pos = v.group.position, reach = node.radius + 0.7;
  const from = Math.atan2(pos.x - node.x, pos.z - node.z);
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const angle = from + turn * Math.PI / 4;
    const x = node.x + Math.sin(angle) * reach, z = node.z + Math.cos(angle) * reach;
    if (!walkable(x, z, sideOf(v)) || !joinsGround(v, x, z)) continue;
    if (nodes.some(n => n !== node && !n.fish && Math.hypot(n.x - x, n.z - z) < 0.85)) continue;
    if (units.some(u => u !== v && u.gather && u.perch?.node === u.gather && Math.hypot(u.perch.x - x, u.perch.z - z) < 0.95)) continue;
    return { node, x, z };
  }
  return null;
}

// Keep a place at the source, or move on to a neighbouring one when it is full
function takePlace(v) {
  const node = v.gather;
  if (v.perch?.node === node) return;
  v.perch = gatherPlace(v, node);
  if (v.perch) return;
  const near = n => Math.hypot(n.x - node.x, n.z - node.z);
  for (const next of nodes.filter(n => n !== node && n.kind === node.kind && !n.fish && near(n) < WORK_REACH).sort((a, b) => near(a) - near(b))) {
    const place = gatherPlace(v, next);
    if (place) { v.gather = next; v.perch = place; return; }
  }
  halt(v);                                  // everywhere round here is taken
  tell(v.owner, 'No room to work there');
}

function updateGathering(dt) {
  for (const v of units) {
    v.working = false;
    if (!v.gather || v.target) continue;
    const pos = v.group.position;

    // A used-up source: move on to a similar one close by
    if (v.gather.left <= 0) {
      const old = v.gather;
      const distance = n => Math.hypot(n.x - old.x, n.z - old.z);
      const next = nodes.filter(n => n.kind === old.kind && n.fish === old.fish && distance(n) < (n.fish ? 40 : WORK_REACH))
          .sort((a, b) => distance(a) - distance(b))[0];
      if (next) v.gather = next;
      else if (!v.cargo.amount) { v.gather = null; continue; }
    }
    // A tree buried inside the forest cannot be reached: chop the nearest one on the edge instead
    if (v.gather.kind === 'wood' && !v.path.length && !v.working && !v.perch) {
      const near = edgeTree(v.gather, v);
      if (near !== v.gather) { v.gather = near; v.path = []; }
    }
    const node = v.gather;

    const load = carryOf(v) * (node.crate ? CRATE_LOAD : 1);
    if (v.cargo.amount >= load || node.left <= 0) {
      const drop = dropOff(v);
      if (!drop) continue;
      if (drop.distance < (v.water ? 2 : 0.6)) {
        // Meat brought to a hunting lodge is worth a quarter more, and hunting lore adds another quarter
        const bonus = v.cargo.meat ? (drop.building.type === 'huntingLodge' ? LODGE_MEAT : 0) + (v.owner.upgrades.has('libHunting') ? LIBRARY.meat : 0) : 0;
        const brought = Math.round(v.cargo.amount * (1 + bonus));
        v.owner.stock[v.cargo.kind] += brought;
        v.owner.tally.earned += brought;
        v.cargo.amount = 0;
        v.cargo.meat = false;
        v.path = [];
        v.perch = null;
        showStock();
      } else if (!v.path.length) {
        walkTo(v, drop.spot);
      }
      continue;
    }

    const spread = !node.fish;
    if (spread) {
      takePlace(v);
      const perch = v.perch;
      if (perch && !perch.tried) {
        perch.tried = true;
        walkTo(v, new THREE.Vector2(perch.x, perch.z));
        continue;
      }
      if (v.gather !== node) continue;          // gone to a neighbouring one
    }

    const dx = node.x - pos.x, dz = node.z - pos.z;
    const distance = Math.hypot(dx, dz);
    const arrived = !spread || !v.path.length || (v.perch && Math.hypot(v.perch.x - pos.x, v.perch.z - pos.z) < 0.3);
    // Work from beside the source
    const inReach = arrived && distance <= node.radius + (node.fish ? 2 : 1.4);
    if (inReach) {
      v.path = [];
      v.working = true;
      v.work = (v.work ?? 0) + dt * GATHER_RATE * gatherPace() * (node.crate ? CRATE_RATE : 1) * (v.owner.upgrades.has('tools') && v.type === 'villager' ? UPGRADE : 1);
      v.group.rotation.y = Math.atan2(dx, dz);
      while (v.work >= 1 && node.left > 0 && v.cargo.amount < load) {
        v.work -= 1;
        node.left -= 1;
        v.cargo.amount += 1;
        v.cargo.meat = Boolean(node.meat);
      }
      node.group.scale.setScalar(0.5 + 0.5 * node.left / node.max);
      if (node.left <= 0) {
        scene.remove(node.group);
        nodes.splice(nodes.indexOf(node), 1);
        if (node.kind === 'wood') treeFelled(node);                     // a gap in the forest
        else if (solidOf(node) > 0) solidGone(node);                   // a mine or a bush that is used up
      }
    } else if (!v.path.length && performance.now() < (v.retryAt ?? 0)) {
      continue;
    } else if (!v.path.length) {
      v.retryAt = performance.now() + 1000;
      const stop = (node.radius + 0.7) / distance;
      walkTo(v, spread && v.perch ? new THREE.Vector2(v.perch.x, v.perch.z) : new THREE.Vector2(node.x - dx * stop, node.z - dz * stop));
    }
  }
}

// Show the right tool for the job, and move it while working
function updateTools(dt) {
  for (const v of units) {
    if (v.type !== 'villager' && v.type !== 'discoverer') continue;
    // Walking with something: the load shows in place of the tool
    const carried = !v.working && !v.hammering && !v.farm && v.cargo.amount > 0 ? v.cargo.kind : null;
    const held = v.gather?.kind === 'metal' ? 'gold' : v.gather?.kind;          // metal is dug with the same pick
    const hunting = v.type === 'villager' && Boolean(v.target);          // the bow comes out for any shooting
    if (hunting) huntBow(v).visible = true;
    else if (v.huntBow) v.huntBow.visible = false;
    const kind = hunting ? null : v.hammering ? 'hammer' : v.farm && v.working ? 'farm' : carried ? (carried === 'food' ? 'food' : null) : held;
    for (const name of ['wood', 'gold', 'food', 'farm', 'hammer']) v.tools[name].visible = name === kind;
    for (const name in v.tools.load) v.tools.load[name].visible = name === carried;
    v.tools.berries.visible = v.cargo.amount > 0;
    if (v.gear?.spear) v.gear.spear.visible = !v.hammering;           // the staff is put down for the hammer

    v.swing = v.working || v.hammering ? (v.swing ?? 0) + dt * 8 : 0;
    v.hammered = v.hammering;
    v.hammering = false;
  }
}

// ---------- Animation ----------
// A swing: draw back (below zero), strike out to 1 at the halfway point, then recover
const lunge = p => p < 0.35 ? -0.5 * p / 0.35 : p < 0.5 ? -0.5 + 10 * (p - 0.35) : 2 * (1 - p);
const lift = p => p < 0.3 ? p / 0.3 : p < 0.6 ? 1 : (1 - p) / 0.4;       // raise, hold, lower

// Move some parts by an amount that replaces last frame's, wherever an upgrade has since put them
function shift(v, meshes, axis, amount) {
  for (const mesh of meshes) mesh.position[axis] += amount - (v.offset ?? 0);
  v.offset = amount;
}

const childrenAt = (v, ...indices) => indices.map(i => v.group.children[i]);

function poseStrike(v, p) {
  const t = p === null ? 0 : lunge(p), up = p === null ? 0 : lift(p);
  const arms = v.rig?.arms ?? v.mount?.arms;
  const bowGear = v.huntBow?.visible ? { bow: v.huntBow, arrow: v.huntArrow } : v.gear;       // a hunting villager has one too
  if (bowGear?.bow) {                                         // archers, on foot or horseback
    if (p !== null) {
      arms[0].rotation.x = -1.55 * up;
      arms[1].rotation.x = -1.55 * up * (p < 0.5 ? 1 - p * 1.4 : 0.3);      // drawing the string back
    }
    bowGear.bow.rotation.x = -arms[0].rotation.x;                           // the bow stays upright
    bowGear.arrow.visible = p !== null && p < 0.5;
  } else if (v.mount) {                                       // the horse surges in behind the lance
    if (p !== null) {
      arms[1].rotation.x = -0.15 - 0.8 * t;
      const surge = Math.max(0, t);
      v.mount.body.position.z = 0.3 * surge;
      v.mount.body.rotation.x = -0.12 * surge;
      for (const i of [0, 1]) v.mount.hips[i].rotation.x = -0.7 * surge;
      v.mount.neck.rotation.x = 0.35 * surge;
    }
    v.gear.lance.rotation.x = -arms[1].rotation.x;           // kept level
    v.gear.lance.position.z = 0.04 + 0.6 * t;
  } else if (v.gear?.gun) {                                   // shoulders the gun, fires, smoke
    if (p !== null) arms[0].rotation.x = arms[1].rotation.x = -1.5 * up;
    v.gear.gun.rotation.x = -arms[1].rotation.x - 1.2 * (1 - up);           // slung upright when not aiming
    const fired = p !== null && p >= 0.5;
    if (fired && !v.smoked) puff(v.group.position.x + Math.sin(v.group.rotation.y) * 1.5, 1.3,
      v.group.position.z + Math.cos(v.group.rotation.y) * 1.5, 7, 0xd9d9d9);
    v.smoked = fired;
  } else if (v.type === 'discoverer' && p !== null && v.target && !heroClose(v, v.target)) {     // the pistol
    arms[0].rotation.x = -1.5 * up;
    const fired = p >= 0.5;
    if (fired && !v.smoked) puff(v.group.position.x + Math.sin(v.group.rotation.y) * 1.3, 1.4,
      v.group.position.z + Math.cos(v.group.rotation.y) * 1.3, 5, 0xd9d9d9);
    v.smoked = fired;
    if (v.gear?.spear) v.gear.spear.rotation.x = 0;
  } else if (v.rig) {
    if (p !== null) {
      arms[1].rotation.x = -(0.25 + 1.35 * t);
      v.rig.legs[1].rotation.x = -0.45 * Math.max(0, t);
    }
    // a spear is carried upright and levelled to thrust
    if (v.gear?.spear) v.gear.spear.rotation.x = up * 1.5 - arms[1].rotation.x * (1 - up);
  } else if (v.type === 'cannon' || v.type === 'culverin') {
    const kick = p !== null && p >= 0.5 ? 0.5 * 2 * (1 - p) : 0;               // recoil as it fires
    shift(v, childrenAt(v, ...(v.type === 'cannon' ? [3, 4] : [3, 4, 5, 6])), 'z', -kick);
    if (kick && !v.smoked) puff(v.group.position.x + Math.sin(v.group.rotation.y) * 1.7, 1.1,
      v.group.position.z + Math.cos(v.group.rotation.y) * 1.7, 8, 0xd9d9d9);
    v.smoked = kick > 0;
  } else if (v.type === 'bear') shift(v, v.muzzleParts, 'z', 0.45 * t);
}

// The dead fall where they stood, then sink out of sight
const corpses = [];
const FALL_TIME = 0.4, LIE_TIME = 1.4, SINK_TIME = 1.2;

function fall(v) {
  discUnits.delete(v);
  plainUnit(v);                                              // a body on the ground is drawn on its own                                      // its team disc goes at once
  if (!v.group.visible) return scene.remove(v.group);       // nobody saw
  v.healthBar.visible = false;
  if (v.horses) v.horses.visible = false;
  for (const piece of v.group.children) {
    const kind = piece.geometry?.type;
    if (kind === 'RingGeometry' || kind === 'CircleGeometry') piece.visible = false;
  }
  scene.add(v.group);
  playSound('death', v.group.position.x, v.group.position.z);
  corpses.push({ v, age: 0, y: v.group.position.y, shape: inOnePiece(v.group) });
}

// A body falls, lies and sinks without moving a limb, so its shapes are joined into one to draw
function inOnePiece(group) {
  group.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert(), pieces = [];
  group.traverseVisible(o => {
    if (o.isMesh && !o.isInstancedMesh && o.material.isMeshLambertMaterial && !o.material.map) pieces.push(o);
  });
  if (pieces.length < 2) return null;
  const corners = g => (g.index ?? g.attributes.position).count;
  const total = pieces.reduce((sum, piece) => sum + corners(piece.geometry), 0);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), color = new Float32Array(total * 3);
  // copied number by number: a death must not cost a frame
  const place = new THREE.Matrix4(), turn = new THREE.Matrix3();
  let at = 0;
  for (const { geometry, material, matrixWorld } of pieces) {
    const e = place.multiplyMatrices(inverse, matrixWorld).elements, f = turn.getNormalMatrix(place).elements;
    const order = geometry.index?.array, from = geometry.attributes.position.array, facing = geometry.attributes.normal.array;
    const own = material.vertexColors ? geometry.attributes.color.array : null, { r, g, b } = material.color;
    for (let k = 0, n = corners(geometry); k < n; k++, at += 3) {
      const i = (order ? order[k] : k) * 3, x = from[i], y = from[i + 1], z = from[i + 2];
      position[at] = e[0] * x + e[4] * y + e[8] * z + e[12];
      position[at + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      position[at + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const u = facing[i], v = facing[i + 1], w = facing[i + 2];
      normal[at] = f[0] * u + f[3] * v + f[6] * w;
      normal[at + 1] = f[1] * u + f[4] * v + f[7] * w;
      normal[at + 2] = f[2] * u + f[5] * v + f[8] * w;
      color[at] = r * (own ? own[i] : 1);
      color[at + 1] = g * (own ? own[i + 1] : 1);
      color[at + 2] = b * (own ? own[i + 2] : 1);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  shape.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const body = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.castShadow = body.receiveShadow = true;
  for (const piece of pieces) piece.removeFromParent();
  group.add(body);
  return body;
}

function updateCorpses(dt) {
  for (let i = corpses.length - 1; i >= 0; i--) {
    const corpse = corpses[i], { group } = corpse.v;
    corpse.age += dt;
    const down = Math.min(1, corpse.age / FALL_TIME) ** 2;
    if (corpse.v.rig || corpse.v.giant || corpse.v.guard) group.rotation.x = -down * Math.PI / 2;
    else if (corpse.v.mount || corpse.v.paws) group.rotation.z = down * Math.PI / 2;
    const gone = Math.max(0, corpse.age - FALL_TIME - LIE_TIME) / SINK_TIME;
    group.position.y = corpse.y + (corpse.v.water ? -corpse.age * 0.6 : down * 0.2 - gone * 0.5);
    if (gone > 0) {
      // A body fades in its own copy of the colouring: what it is made of is shared with everyone alive, and fading
      // that made whole armies vanish
      if (!corpse.paint) {
        corpse.paint = [];
        group.traverseVisible(piece => {
          if (!piece.isMesh) return;
          if (piece !== corpse.shape) piece.material = piece.material.clone();
          piece.material.transparent = true;
          corpse.paint.push(piece.material);
        });
      }
      for (const material of corpse.paint) material.opacity = Math.max(0, 1 - gone);
    }
    if (gone >= 1) {
      scene.remove(group);
      corpse.shape?.geometry.dispose();
      for (const material of corpse.paint ?? []) material.dispose();
      corpses.splice(i, 1);
    }
  }
}

// Each screen works this out from how things move, so it looks the same for friends.
// A white glint over a unit for a moment after it is hit
function flashUnit(v, dt) {
  if (!v.glint) {
    const size = { x: v.radius * 1.7, y: v.giant ? 5 : v.mount ? 2.1 : v.siege || v.splash ? 1.3 : 1.5, z: v.radius * 1.7 };
    v.glint = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    v.glint.position.set(0, size.y * 0.5, 0);
    v.glint.raycast = () => {};
    v.group.add(v.glint);
  }
  v.flash = Math.max(0, v.flash - dt);
  v.glint.material.opacity = v.flash / 0.14 * 0.55;
  v.glint.visible = v.flash > 0;
}

// The two horses that pull a gun. Their legs bend at hip and knee like a ridden horse's, all of them
// drawn from two shapes (thighs and shins), so a team is still only three draw calls.
const teamShapes = new Map();
function teamBox(w, h, d, c, x, y, z) {
  const geometry = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const tone = new THREE.Color(c), shades = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < shades.length; i += 3) tone.toArray(shades, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  return geometry;
}
const TEAM_COATS = [[-0.52, 0x8b5a2b], [0.52, 0x6b4423]];
function teamShape(colour, long) {
  const key = `${colour} ${long}`;
  if (teamShapes.has(key)) return teamShapes.get(key);
  const list = [], legs = [], back = long ? 0.3 : 0;          // the long gun has a longer trail
  for (const [x, coat] of TEAM_COATS) {
    const at = -2.75 - back, b = (w, h, d, c, dx, y, z) => list.push(teamBox(w, h, d, c, x + dx, y, at - z));
    b(0.48, 0.46, 1.05, coat, 0, 0.86, 0);
    b(0.26, 0.6, 0.28, coat, 0, 1.2, 0.56);                    // neck, head, muzzle, mane
    b(0.28, 0.28, 0.46, coat, 0, 1.52, 0.74);
    b(0.2, 0.18, 0.14, 0xc49a6c, 0, 1.46, 1.02);
    b(0.1, 0.55, 0.12, 0x2b1b10, 0, 1.3, 0.4);
    for (const side of [-0.09, 0.09]) b(0.07, 0.14, 0.07, coat, side, 1.72, 0.58);
    b(0.14, 0.52, 0.14, 0x2b1b10, 0, 0.78, -0.6);              // tail
    b(0.52, 0.16, 0.44, colour, 0, 1.08, -0.05);               // cloth in the player's colour
    b(0.54, 0.54, 0.1, 0x3a2412, 0, 0.9, 0.48);                // collar
    list.push(teamBox(0.06, 0.06, 1.1, 0x3a2412, x * 0.62, 0.7, -1.75 - back));      // the trace to the gun
    // front left, front right, back left, back right, stepping in the same order as a ridden horse
    [[-0.17, 0.38, 0], [0.17, 0.38, Math.PI], [-0.17, -0.38, Math.PI], [0.17, -0.38, 0]].forEach(([lx, lz, step]) =>
      legs.push({ x: x - lx, z: at - lz, step, coat }));
  }
  list.push(teamBox(1.2, 0.07, 0.07, 0x5c3d22, 0, 0.7, -1.3 - back));
  const shin = [teamBox(0.13, 0.32, 0.14, 0xffffff, 0, -0.15, 0), teamBox(0.17, 0.11, 0.2, 0x2b1b10, 0, -0.32, 0.01)];
  const shape = { body: mergeGeometries(list), thigh: teamBox(0.19, 0.4, 0.22, 0xffffff, 0, -0.17, 0), shin: mergeGeometries(shin), legs };
  teamShapes.set(key, shape);
  return shape;
}

function makeTeam(v) {
  const shape = teamShape(v.owner.color, v.type === 'culverin');
  const material = new THREE.MeshLambertMaterial({ vertexColors: true }), team = new THREE.Group(), coat = new THREE.Color();
  const body = new THREE.Mesh(shape.body, material);
  const [thighs, shins] = [shape.thigh, shape.shin].map(geometry => {
    const mesh = new THREE.InstancedMesh(geometry, material, shape.legs.length);
    shape.legs.forEach((leg, i) => mesh.setColorAt(i, coat.set(leg.coat)));      // thigh and shin in the horse's coat
    return mesh;
  });
  team.add(body, thighs, shins);
  for (const mesh of team.children) mesh.userData.unit = v;
  team.userData = { body, thighs, shins, material, legs: shape.legs };
  return team;
}

// The same trot as a ridden horse (see poseHorse)
const hipJoint = new THREE.Object3D(), kneeJoint = new THREE.Object3D();
hipJoint.rotation.order = 'YXZ';
hipJoint.add(kneeJoint);
kneeJoint.position.y = -0.36;
function trot(team, stride, pace) {
  const { body, thighs, shins, legs } = team.userData;
  const lift = Math.abs(Math.sin(stride)) * pace * 0.09;
  body.position.y = lift;
  legs.forEach((leg, i) => {
    hipJoint.position.set(leg.x, 0.74 + lift, leg.z);
    hipJoint.rotation.set(Math.sin(stride + leg.step) * 0.6 * pace, Math.PI, 0);       // the team faces back along the gun
    kneeJoint.rotation.x = Math.max(0, -Math.cos(stride + leg.step)) * 1.1 * pace;     // folds as it swings forward
    hipJoint.updateMatrixWorld(true);
    thighs.setMatrixAt(i, hipJoint.matrixWorld);
    shins.setMatrixAt(i, kneeJoint.matrixWorld);
  });
  thighs.instanceMatrix.needsUpdate = shins.instanceMatrix.needsUpdate = true;
}

function updateGunTeams() {
  for (const v of units) {
    if (!isGun(v)) continue;
    const left = (v.shift ?? 0) / GUN_SHIFT, shown = v.hitched ? 1 - left : left;      // 0: no horses at all
    if (shown <= 0) { if (v.horses) v.horses.visible = false; continue; }
    if (!v.horses) v.group.add(v.horses = makeTeam(v));
    v.horses.visible = true;
    v.horses.position.z = -(1 - shown) * 3;                    // they trot in from ahead, and off again
    const { material } = v.horses.userData, see = Math.min(1, shown * 1.5);
    if (material.transparent !== see < 1) { material.transparent = see < 1; material.needsUpdate = true; }
    material.opacity = see;
    // a gun has no saddle, so its stride is counted like a walker's: scaled to a horse's here
    trot(v.horses, shown < 1 ? shown * 9 : (v.stride ?? 0) * 1.7 / 2.8, shown < 1 ? 1 : (v.pace ?? 0));
  }
  const button = menu.querySelector('[data-gun]');
  if (!button.hidden) setLabel(button, myGuns().every(u => !u.hitched) ? 'Hitch horses (G)' : 'Ready to fire (G)');
}

// What the camera can see, so lower graphics need not move the limbs of anyone off screen
const view = new THREE.Frustum(), viewMatrix = new THREE.Matrix4(), viewBall = new THREE.Sphere(new THREE.Vector3(), 4);
const onScreen = pos => {
  viewBall.center.copy(pos);
  return view.intersectsSphere(viewBall);
};

function updateAnimations(dt) {
  if (lowGraphics) view.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  updateCorpses(dt);
  updateCrowd(dt);
  updateGunTeams();
  for (const v of [...units, ...bears]) {
    const pos = v.group.position;
    if (v.hp < (v.shownHp ?? v.hp)) {                                                       // a hit
      puff(pos.x, pos.y + 1.1, pos.z, 3, 0xfff0b8);
      v.flash = 0.14;
      v.hurtAt = performance.now();
      if (v.group.visible) playSound(hitSound(v), pos.x, pos.z);
    }
    v.shownHp = v.hp;
    if (v.flash > 0) flashUnit(v, dt);
    if (v.water) continue;
    if ((v.swings ?? 0) !== (v.shownSwings ?? 0)) {
      v.shownSwings = v.swings;
      v.act = 0;
      if (v.giant) v.slam = 0;
    }
    if (v.act != null && (v.act += dt) >= SWING_TIME) v.act = null;
    const last = v.last ??= pos.clone();
    const moved = Math.hypot(pos.x - last.x, pos.z - last.z);
    last.copy(pos);
    const walking = moved > 0.4 * dt && moved < 2;          // a jump is not a step
    if (walking) v.stride = (v.stride ?? 0) + moved * (v.giant ? 1.1 : v.mount ? 1.7 : 2.8);
    v.pace = (v.pace ?? 0) + ((walking ? 1 : 0) - (v.pace ?? 0)) * Math.min(1, dt * 10);
    const swing = Math.sin(v.stride ?? 0) * v.pace;
    if (lowGraphics && !onScreen(pos)) continue;

    if (v.rig) posePerson(v, swing);
    else if (v.mount) poseHorse(v, dt);
    else if (v.giant) poseGiant(v, dt);
    else if (v.deer) poseDeer(v, dt, moved < 2 ? moved / dt : 0);
    else if (v.guard) poseGuard(v, swing);
    else if (v.paws) poseBear(v, dt, moved);
    if (v.wheels && walking) for (const wheel of v.wheels) wheel.rotation.x += moved / wheel.radius * (v.hitched ? -1 : 1);
    poseStrike(v, v.act == null ? null : v.act / SWING_TIME);
    if (v.lodOn) {                                    // the frozen mesh still bobs when walking and lunges when it strikes
      const lunge = v.act == null ? 0 : Math.sin(Math.min(1, v.act / SWING_TIME) * Math.PI) * 0.3;
      v.lod.position.set(0, Math.abs(Math.sin(v.stride ?? 0)) * 0.07 * v.pace, lunge);
    }
  }
}

// A trot: opposite corners step together, and the horse and rider bounce with it
function poseHorse(v, dt) {
  const { body, rider, arms, hips, knees, neck, tail } = v.mount;
  const stride = v.stride ?? 0, pace = v.pace;
  const time = v.clock = (v.clock ?? Math.random() * 20) + dt;
  [0, Math.PI, Math.PI, 0].forEach((offset, i) => {
    hips[i].rotation.x = Math.sin(stride + offset) * 0.6 * pace;
    knees[i].rotation.x = Math.max(0, -Math.cos(stride + offset)) * 1.1 * pace;      // folds as it swings forward
  });
  const bounce = Math.abs(Math.sin(stride)) * pace;
  body.position.set(0, bounce * 0.09, 0);
  body.rotation.x = 0;
  rider.position.y = 1.28 + bounce * 0.07;
  rider.rotation.x = 0.16 * pace;
  // standing about, a horse now and then lowers its head to graze
  const graze = v.target ? 0 : Math.max(0, Math.sin(time * 0.45) - 0.6) * 2.2 * (1 - pace);
  neck.rotation.x = graze + Math.sin(stride * 2) * 0.09 * pace + Math.sin(time * 1.3) * 0.04;
  tail.rotation.set(0.3 + 0.55 * pace, 0, Math.sin(time * 2.2) * 0.25);
  arms[0].rotation.x = v.gear.bow ? -0.25 : -0.4;            // reins, or the bow at rest
  arms[1].rotation.x = -0.15;
}

function posePerson(v, swing) {
  const { legs, arms } = v.rig;
  legs[0].rotation.x = swing * 0.75;
  legs[1].rotation.x = -swing * 0.75;
  let left = -swing * 0.6, right = swing * (v.gear?.spear ? 0.2 : 0.6);

  if (v.type === 'villager' || v.type === 'discoverer') {
    const tool = ['wood', 'gold', 'farm', 'hammer'].find(name => v.tools[name].visible);
    const busy = v.working || v.hammered;
    const wave = Math.sin((v.swing ?? 0) * (v.hammered ? 1.4 : 1));
    if (tool) {
      v.tools[tool].rotation.x = busy ? 1.4 : 0.9;
      if (busy) right = tool === 'farm' ? -(0.6 + wave * 0.5) : -(1.3 + wave * 0.9);
    }
    if (Object.values(v.tools.load).some(load => load.visible)) left = right = -0.95;     // both arms under it
    if (v.tools.food.visible) {
      left = right = -0.9 + (v.working ? wave * 0.35 : 0);
      v.tools.food.position.y = 0.78 + (v.working ? wave * 0.12 : 0);
    }
  }
  arms[0].rotation.x = left;
  arms[1].rotation.x = right;
}

