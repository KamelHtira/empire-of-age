'use strict';
// ---------- Blasts ----------
// A cannon ball marks the ground it hurt: a ring at the edge of the blast, a flash and a scorch
const blasts = [];
const FIRE_TIME = 0.45, WAVE_TIME = 0.35, SCORCH_TIME = 5;
const FIRE_SHAPE = new THREE.BoxGeometry(1, 1, 1), SCORCH_SHAPE = new THREE.PlaneGeometry(1, 1), WAVE_SHAPE = new THREE.RingGeometry(0.88, 1, 40);
const DEBRIS_COLOURS = [0x4a3524, 0x5b4630, 0x2c2420, 0xff8a2a, 0x7a6a50];

function flat(geometry, color, opacity, height) {
  const mesh = new THREE.Mesh(geometry,
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  scene.add(mesh);
  return mesh;
}

// A ball hits: a fireball, a quick shock ring, flung lumps of earth, smoke, and ragged scorch marks that fade
function blast(x, z, radius) {
  if (!watched(x, z)) return;
  const ground = heightAt(x, z);
  const fire = new THREE.Mesh(FIRE_SHAPE, new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, depthWrite: false }));
  fire.position.set(x, ground + 0.3, z);
  scene.add(fire);
  const wave = flat(WAVE_SHAPE, 0xffd9a0, 0.6, 0.12);
  wave.position.set(x, ground + 0.12, z);
  wave.scale.setScalar(radius * 0.3);
  const scorch = [];
  for (let i = 0; i < 9; i++) {
    const angle = Math.random() * Math.PI * 2, far = Math.sqrt(Math.random()) * radius * 0.85, size = 0.5 + Math.random() * 0.8;
    const patch = flat(SCORCH_SHAPE, 0x1b1410, 0.45, 0.07);
    const px = x + Math.cos(angle) * far, pz = z + Math.sin(angle) * far;
    patch.position.set(px, heightAt(px, pz) + 0.07 + i * 0.002, pz);
    patch.rotation.z = Math.random() * Math.PI;
    patch.scale.set(size, size, 1);
    scorch.push(patch);
  }
  const debris = [];
  for (let i = 0; i < 14; i++) {
    const size = 0.14 + Math.random() * 0.2;
    const mesh = new THREE.Mesh(FIRE_SHAPE, new THREE.MeshBasicMaterial({ color: DEBRIS_COLOURS[i % DEBRIS_COLOURS.length] }));
    mesh.scale.setScalar(size);
    mesh.position.set(x, ground + 0.3, z);
    scene.add(mesh);
    const angle = Math.random() * Math.PI * 2, power = (0.4 + Math.random() * 0.6) * radius * 2.2;
    debris.push({ mesh, vx: Math.cos(angle) * power, vy: 5 + Math.random() * 5, vz: Math.sin(angle) * power, spin: Math.random() * 10 });
  }
  blasts.push({ fire, wave, scorch, debris, age: 0, radius, ground });
  playSound('boom', x, z);
  puff(x, ground + 0.5, z, 10, 0x6f6458);
  puff(x, ground + 1.2, z, 8, 0x3a332c);
  puff(x, ground + 0.4, z, 6, 0xff8a2a);
}

// While a cannon of yours is selected, a circle shows what its next shot will catch
const aimRings = [];

function updateBlasts(dt) {
  for (let i = blasts.length - 1; i >= 0; i--) {
    const b = blasts[i];
    b.age += dt;
    const heat = Math.min(1, b.age / FIRE_TIME);
    const size = b.radius * 0.85 * Math.min(1, 0.2 + b.age / 0.1) * (1 - heat * 0.4);
    b.fire.scale.setScalar(size);
    b.fire.position.y = b.ground + size * 0.5;
    b.fire.rotation.y = b.age * 3;
    b.fire.material.color.setHex(heat < 0.35 ? 0xffe08a : 0xff6a1f);
    b.fire.material.opacity = 0.8 * Math.max(0, 1 - heat ** 2);
    b.fire.visible = heat < 1;
    const sweep = Math.min(1, b.age / WAVE_TIME);
    b.wave.scale.setScalar(b.radius * (0.3 + 0.75 * sweep));
    b.wave.material.opacity = 0.6 * Math.max(0, 1 - sweep);
    b.wave.visible = sweep < 1;
    for (const patch of b.scorch) patch.material.opacity = 0.45 * Math.max(0, 1 - b.age / SCORCH_TIME);
    for (const d of b.debris) {
      if (!d.mesh.visible) continue;
      d.vy -= 16 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.spin * dt;
      d.mesh.rotation.z += d.spin * dt;
      if (d.vy < 0 && d.mesh.position.y <= heightAt(d.mesh.position.x, d.mesh.position.z) + 0.05) d.mesh.visible = false;
    }
    if (b.age < SCORCH_TIME) continue;
    for (const mesh of [b.fire, b.wave, ...b.scorch, ...b.debris.map(d => d.mesh)]) {
      scene.remove(mesh);
      mesh.material.dispose();
    }
    blasts.splice(i, 1);
  }

  const aiming = units.filter(v => v.selected && v.owner === me && v.splash && v.target && alive(v.target));
  aiming.forEach((v, i) => {
    aimRings[i] ??= flat(new THREE.RingGeometry(0.9, 1, 48), 0xffa200, 0.9, 0.15);
    const at = v.target.group.position;
    aimRings[i].position.set(at.x, heightAt(at.x, at.z) + 0.15, at.z);
    aimRings[i].scale.setScalar(v.splash);
    aimRings[i].visible = v.target.group.visible;
  });
  for (let i = aiming.length; i < aimRings.length; i++) aimRings[i].visible = false;
}

// ---------- Arrows ----------
const arrows = [];
const shots = [];               // arrows fired since the last message to friends


// A shot flies to where its target stood when it was loosed, and never turns: whoever walks off is missed
function shoot(shooter, victim, offset = 0, told, dz = 0) {
  // a building can set `shot` (its own damage and splash) just before each of a volley; the arrow keeps it
  const attacker = shooter.shot ? Object.create(shooter, { damage: { value: shooter.shot.damage }, splash: { value: shooter.shot.splash } }) : shooter;
  const splash = Boolean(attacker.splash), heavy = splash || attacker.type === 'culverin';
  const lob = attacker.type === 'mortar';
  const speed = splash || lob ? BALL_SPEED : heavy ? 32 : ARCING.includes(attacker.type) ? BOW_SPEED : ARROW_SPEED;
  const homes = Boolean(victim.half || victim.deer);       // a wall stands still, and a hunter's arrow finds its deer
  const spot = victim.group.position.clone();
  if (!homes && told) spot.set(told[0], heightAt(told[0], told[1]), told[1]);
  else if (!homes && !guest) aimShot(attacker, victim, spot, speed, heavy);          // the host decides; friends only watch
  const mesh = lob ? box(0.45, 0.45, 0.45, 0x15161a)
    : heavy ? (attacker.splash ? box(0.4, 0.4, 0.4, 0x15161a) : box(0.2, 0.2, 0.2, 0x15161a))
    : attacker.type === 'discoverer' ? box(0.12, 0.12, 0.3, 0x2a2a2e)
    : attacker.fire ? box(0.18, 0.18, 0.8, 0xff7a1a) : box(0.08, 0.08, 0.7, 0xf5e6b8);
  mesh.position.copy(attacker.group.position).setY(attacker.group.position.y + (attacker.muzzle ?? 1));
  mesh.position.x += offset;
  mesh.position.z += dz;
  scene.add(mesh);
  if (!guest && players.some(player => player.conn)) {
    const { x, y, z } = attacker.group.position;
    shots.push([x, y, z, attacker.muzzle ?? 1, offset, attacker.splash ?? 0, attacker.type ?? '', attacker.fire ? 1 : 0, victim.id,
      Math.round(spot.x * 100) / 100, Math.round(spot.z * 100) / 100, dz]);
  }
  arrows.push({ mesh, attacker, victim, speed, spot, homes, from: mesh.position.clone(), flown: 0,
    arc: lob ? MORTAR_ARC : ARCING.includes(attacker.type) ? ARC : 0 });
}

// Where to send it. A walker is led: aimed at where its path takes it while the shot is in the air, so only a change
// of course gets clear. A poor shot comes down a little way off.
function aimShot(attacker, victim, spot, speed, heavy) {
  const from = attacker.group.position, here = victim.group.position;
  if (victim.path?.length) {
    const pace = (victim.target ? victim.speed : victim.groupSpeed ?? victim.speed) * (victim.slowed > 0 ? 1 - HIT_SLOW : 1);
    for (let pass = 0; pass < 2; pass++) {                  // twice: the longer flight to the new spot counts too
      let ahead = pace * Math.hypot(spot.x - from.x, spot.z - from.z) / speed, x = here.x, z = here.z;
      for (const next of victim.path) {
        const dx = next.x - x, dz = next.y - z, leg = Math.hypot(dx, dz);
        if (leg >= ahead) {
          if (leg) { x += dx / leg * ahead; z += dz / leg * ahead; }
          break;
        }
        x = next.x; z = next.y; ahead -= leg;
      }
      spot.set(x, heightAt(x, z), z);
    }
  }
  if (heavy || !attacker.owner) return;
  const far = Math.hypot(spot.x - from.x, spot.z - from.z) / (attacker.range ?? 10);
  const chance = Math.min(0.95, Math.max(0.3, (ACCURACY[attacker.type] ?? 0.9) - 0.3 * far));
  if (Math.random() <= chance) return;
  const turn = Math.random() * Math.PI * 2, off = 0.5 + Math.random() * (0.5 + far);
  spot.x += Math.cos(turn) * off;
  spot.z += Math.sin(turn) * off;
}

// A shot with a blast hurts whoever is near where it comes down; the rest hurt the one they hit
function land(attacker, victim, centre = victim.group.position, part = 1) {
  if (guest) return;              // only the host decides what gets hurt
  const caught = o => Math.hypot(o.group.position.x - centre.x, o.group.position.z - centre.z)
    <= (GROUPS.horse.includes(o.type) ? Math.min(HORSE_SPLASH, attacker.splash) : attacker.splash);
  const hit = attacker.splash
    ? [...(victim.half || caught(victim) ? [victim] : []), ...[...bears, ...units.filter(u => isEnemy(attacker, u))]
      .filter(o => o !== victim && caught(o))]
    : [victim];
  for (const other of hit) if (other.hp > 0 && alive(other)) damage(other, attacker, part);
}

// The first body of the side being shot at that the shot touched while moving from one point to the next
function struckBy(victim, ax, ay, az, bx, by, bz) {
  const beasts = !victim.owner, side = victim.owner?.team;
  const dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz || 1;
  let found = null, first = Infinity;
  for (const o of beasts ? bears : units) {
    if (beasts ? o.deer : o.owner.team !== side) continue;
    const { x, y, z } = o.group.position;
    const t = Math.min(1, ((x - ax) * dx + (z - az) * dz) / length);
    // Already passed. Others are cleared if the shot is over their heads; the one it was meant for is not, or
    // walking straight at a bow would slip under every long shot.
    if (t <= 0 || (o !== victim && ay + (by - ay) * t - y > ARROW_HEAD + o.radius - BODY_RADIUS)) continue;
    if (t < first && Math.hypot(x - ax - dx * t, z - az - dz * t) < o.radius + ARROW_GRAZE) [found, first] = [o, t];
  }
  return found;
}

function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const arrow = arrows[i], { mesh, attacker, victim, speed, spot, from, arc, homes } = arrow;
    const living = victim.hp > 0 && alive(victim);
    if (living && homes) spot.copy(victim.group.position);
    const goal = spot.clone().setY(spot.y + 0.8);
    const far = Math.max(0.01, Math.hypot(goal.x - from.x, goal.z - from.z));
    const left = far - arrow.flown, was = mesh.position.clone();
    arrow.flown += speed * dt;
    const t = Math.min(1, arrow.flown / far), peak = arc * far;
    mesh.position.lerpVectors(from, goal, t).y += 4 * peak * t * (1 - t);        // up, then down
    mesh.lookAt(mesh.position.x + goal.x - from.x, mesh.position.y + goal.y - from.y + 4 * peak * (1 - 2 * t),
      mesh.position.z + goal.z - from.z);
    // Only the last stretch can hit: before that it is high, or still among the shooter's own
    const struck = !homes && !attacker.splash && left - speed * dt < ARROW_STRETCH
      ? struckBy(victim, was.x, was.y, was.z, mesh.position.x, mesh.position.y, mesh.position.z) : null;
    if (!struck && t < 1) continue;
    scene.remove(mesh);
    arrows.splice(i, 1);
    if (struck) land(attacker, struck, spot, struck === victim ? 1 : STRAY_DAMAGE);
    else if (attacker.splash) {
      blast(spot.x, spot.z, attacker.splash);
      land(attacker, victim, spot);
    } else if (homes && living) {
      if (attacker.type === 'mortar') puff(mesh.position.x, mesh.position.y + 0.5, mesh.position.z, 16, 0x8a7a62);
      land(attacker, victim);
    }
    else puff(spot.x, heightAt(spot.x, spot.z) + 0.2, spot.z, attacker.type === 'culverin' ? 4 : 2, 0x8a7a62);        // it sticks in the ground
  }
}

