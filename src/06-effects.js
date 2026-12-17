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


function shoot(attacker, victim, offset = 0) {
  const heavy = Boolean(attacker.splash) || attacker.type === 'culverin';
  let miss = false;
  if (!guest && attacker.owner && !heavy && !victim.half && !victim.deer) {             // the host decides; friends only watch
    const from = attacker.group.position, to = victim.group.position;
    const dx = to.x - from.x, dz = to.z - from.z, length = Math.hypot(dx, dz) || 1;
    let along = length;
    if (Math.random() < BLOCK_CHANCE) {
      for (const u of units) {
        if (u === victim || u.water || !isEnemy(attacker, u)) continue;
        const px = u.group.position.x - from.x, pz = u.group.position.z - from.z;
        const t = (px * dx + pz * dz) / length;
        if (t < 1.5 || t >= along - 0.3) continue;
        if (Math.abs(px * dz - pz * dx) / length < u.radius * 0.9) [victim, along] = [u, t];
      }
    }
    const aim = victim.group.position;
    const far = Math.hypot(aim.x - from.x, aim.z - from.z) / (attacker.range ?? 10);
    const chance = Math.min(0.95, Math.max(0.3, (ACCURACY[attacker.type] ?? 0.9) - 0.3 * far - (victim.path?.length ? 0.1 : 0)));
    miss = Math.random() > chance;
  }
  const mesh = heavy ? (attacker.splash ? box(0.4, 0.4, 0.4, 0x15161a) : box(0.2, 0.2, 0.2, 0x15161a))
    : attacker.type === 'discoverer' ? box(0.12, 0.12, 0.3, 0x2a2a2e)
    : attacker.fire ? box(0.18, 0.18, 0.8, 0xff7a1a) : box(0.08, 0.08, 0.7, 0xf5e6b8);
  mesh.position.copy(attacker.group.position).setY(attacker.group.position.y + (attacker.muzzle ?? 1));
  mesh.position.x += offset;
  scene.add(mesh);
  if (!guest && players.some(player => player.conn)) {
    const { x, y, z } = attacker.group.position;
    shots.push([x, y, z, attacker.muzzle ?? 1, offset, attacker.splash ?? 0, attacker.type ?? '', attacker.fire ? 1 : 0, victim.id]);
  }
  const spot = victim.group.position.clone();
  if (miss) {                                              // it flies past, a little to one side and beyond
    const from = attacker.group.position, dx = spot.x - from.x, dz = spot.z - from.z, length = Math.hypot(dx, dz) || 1;
    const beyond = 0.5 + Math.random() * 1.5, aside = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.9);
    spot.x += dx / length * beyond - dz / length * aside;
    spot.z += dz / length * beyond + dx / length * aside;
  }
  arrows.push({ mesh, attacker, victim, miss, speed: attacker.splash ? 16 : heavy ? 32 : ARROW_SPEED, spot });
}

function land(attacker, victim, centre = victim.group.position) {
  if (guest) return;              // only the host decides what gets hurt
  const caught = o => Math.hypot(o.group.position.x - centre.x, o.group.position.z - centre.z)
    <= (GROUPS.horse.includes(o.type) ? Math.min(HORSE_SPLASH, attacker.splash) : attacker.splash);
  const hit = attacker.splash
    ? [victim, ...[...bears, ...units.filter(u => isEnemy(attacker, u))]
      .filter(o => o !== victim && caught(o))]
    : [victim];
  for (const other of hit) if (other.hp > 0 && alive(other)) damage(other, attacker);
}

function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const { mesh, attacker, victim, speed, spot, miss } = arrows[i];
    const living = victim.hp > 0 && alive(victim);
    if (living && !miss) spot.copy(victim.group.position);
    const aimAt = spot.clone().setY(spot.y + 0.8);
    const step = speed * dt;
    mesh.lookAt(aimAt);
    // a shot whose target has died carries on to where it stood, rather than vanishing in mid air
    if (mesh.position.distanceTo(aimAt) > step) {
      mesh.position.add(aimAt.sub(mesh.position).setLength(step));
      continue;
    }
    scene.remove(mesh);
    arrows.splice(i, 1);
    if (miss) {
      puff(spot.x, heightAt(spot.x, spot.z) + 0.2, spot.z, 2, 0x8a7a62);        // it sticks in the ground
      continue;
    }
    if (attacker.splash) blast(spot.x, spot.z, attacker.splash);
    if (living || attacker.splash) land(attacker, victim, spot);
    else {                                                                     // the target fell on the way: it hits the ground, or whoever stepped in
      puff(spot.x, heightAt(spot.x, spot.z) + 0.2, spot.z, attacker.type === 'culverin' ? 4 : 2, 0x8a7a62);
      if (attacker.type === 'culverin' && !guest) {
        const near = units.find(u => isEnemy(attacker, u) && u.hp > 0 && Math.hypot(u.group.position.x - spot.x, u.group.position.z - spot.z) < 1);
        if (near) land(attacker, near, spot);
      }
    }
  }
}

