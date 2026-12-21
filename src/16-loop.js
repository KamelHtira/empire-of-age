'use strict';
// ---------- Game loop ----------
// The view also moves while the mouse rests against an edge of the window
const EDGE = 8;
let edgeMouse = null;
addEventListener('pointermove', e => { edgeMouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; });
document.documentElement.addEventListener('pointerleave', () => { edgeMouse = null; });
addEventListener('blur', () => { edgeMouse = null; });

function updateCamera(dt) {
  const pan = Math.max(20, cameraDistance * 0.8) * dt;
  const at = started ? edgeMouse : null;
  if (keys.has('KeyW') || keys.has('ArrowUp') || (at && at.y <= EDGE)) cameraFocus.z -= pan;
  if (keys.has('KeyS') || keys.has('ArrowDown') || (at && at.y >= innerHeight - 1 - EDGE)) cameraFocus.z += pan;
  if (keys.has('KeyA') || keys.has('ArrowLeft') || (at && at.x <= EDGE)) cameraFocus.x -= pan;
  if (keys.has('KeyD') || keys.has('ArrowRight') || (at && at.x >= innerWidth - 1 - EDGE)) cameraFocus.x += pan;
  const half = MAP_SIZE / 2;
  cameraFocus.x = THREE.MathUtils.clamp(cameraFocus.x, -half, half);
  cameraFocus.z = THREE.MathUtils.clamp(cameraFocus.z, -half, half);

  // never inside a mountain: pull back along the same line of sight until clear of it
  let wanted = cameraDistance;
  const below = rockTop(cameraFocus.x, cameraFocus.z) + 18;          // and well above one when looking down on it
  while (wanted < 120 && Math.max(below > 18 ? below : 0, rockTop(cameraFocus.x, cameraFocus.z + wanted * 0.6) + 3) > wanted * 0.8) wanted += 2;
  shownDistance += (wanted - shownDistance) * Math.min(1, dt * 8);
  camera.position.set(
    cameraFocus.x,
    shownDistance * 0.8,
    cameraFocus.z + shownDistance * 0.6
  );
  camera.lookAt(cameraFocus);
}

// Still on the map: not dead, knocked down, or gone inside something
const alive = o => (o.half ? buildings : o.type === 'bear' ? bears : o.type === 'cart' ? carts : units).includes(o);

function warn(owner) {
  if (performance.now() < (owner.warned ?? 0)) return;
  owner.warned = performance.now() + 8000;
  tell(owner, 'You are under attack!');
}

// The closest enemy unit within reach of a point
function nearestFoe(who, x, z, reach, can = () => true) {
  let best = null;
  for (const u of units) {
    if (!isEnemy(who, u)) continue;
    const d = Math.hypot(u.group.position.x - x, u.group.position.z - z);
    if (d <= reach && can(u)) [best, reach] = [u, d];      // the costly test only for ones close enough
  }
  return best;
}

const soldierly = u => u.damage && u.type !== 'villager' && !u.water;

// The one being hit turns on the attacker, and idle friends nearby join in
function answer(victim, attacker) {
  if (!units.includes(attacker)) return;                  // towers and bears are handled elsewhere
  const x = victim.half ? victim.x : victim.group.position.x;
  const z = victim.half ? victim.z : victim.group.position.z;
  for (const u of units) {
    if (u.owner.team !== victim.owner.team || !soldierly(u) || u.target === attacker) continue;
    if (u.board || u.unload || (u.path.length && !u.target && !u.march)) continue;      // obeying an order to move
    if (u === victim) {
      const held = u.target && !u.target.half && alive(u.target) ? u.target : null;
      if (held) {                                                                       // it keeps its man, as in AoE2: no spinning round to whoever shot last
        const near = f => Math.hypot(f.group.position.x - x, f.group.position.z - z);
        if (u.fighting || u.auto === false || u.lock > 0 || near(attacker) + 4 > near(held)) continue;
      }
      if (u.target?.half) u.resume = u.target;                                          // back to it afterwards
    } else if (u.target || Math.hypot(u.group.position.x - x, u.group.position.z - z) > HELP_RANGE) continue;
    if (!u.range && attacker.water) continue;
    Object.assign(u, { target: attacker, auto: true, repath: 0, lock: 4 });
  }
}

function damage(victim, attacker, part = 1) {
  if (victim.type === 'cart') return;                  // the trade wagon cannot be hurt
  if (victim.deer) {                                    // deer never fight back: they run, and the herd with them
    const from = attacker.group?.position ?? { x: attacker.x, z: attacker.z };
    victim.hp -= attacker.type === 'villager' ? HUNT_DAMAGE : Math.max(HUNT_DAMAGE * 0.4, (attacker.damage ?? 0) * 2);
    scareDeer(victim, from);
    if (victim.hp <= 0) die(victim);
    return;
  }
  if (attacker.owner && victim.owner && isEnemy(victim, attacker)) victim.lastHit = attacker.owner;   // who gets the score if it falls
  if (isEnemy(victim, attacker)) {
    warn(victim.owner);
    answer(victim, attacker);
  }
  // striking downhill hits harder
  const from = attacker.group.position, at = victim.half ? { x: victim.x, z: victim.z } : victim.group.position;
  const downhill = (heightAt(from.x, from.z) - heightAt(at.x, at.z) > 0.8 ? HIGH_BONUS : 1) * shooterBonus(attacker);
  if (victim.half) return damageBuilding(victim, (attacker.siege ?? attacker.damage * (BUILDING_BITE[attacker.type] ?? 0.25)) * downhill);
  const hit = attacker.damage * downhill * matchup(attacker.type, victim.type) * part;
  victim.hp -= Math.max(0.3, hit - armorOf(victim.type, attackKind(attacker.type)));
  if (victim.type !== 'bear') victim.slowed = HIT_SLOW_TIME;     // people and their machines; not bears or guardians
  if (!attacker.half && attacker.group) {                // a shove away from whatever hit it; a kill sends it flying
    const here = victim.group.position, there = attacker.group.position;
    const away = Math.hypot(here.x - there.x, here.z - there.z) || 1;
    const heavy = attacker.type === 'cannon' || attacker.type === 'giant';   // only these knock people back
    const shove = heavy ? (victim.hp <= 0 ? 0.6 : 0.45) / (victim.radius > 0.7 ? 2 : 1) : 0;
    here.x += (here.x - there.x) / away * shove;
    here.z += (here.z - there.z) / away * shove;
  }

  // Bears never start a fight; people defend themselves if they are not busy
  if (victim.guard && !attacker.half && inLeash(victim, attacker)) {
    for (const g of guardsOf(victim.site)) if (!g.target) Object.assign(g, { target: attacker, repath: 0 });
  }
  const provoked = victim.type === 'bear' ? !attacker.half && (!victim.guard || inLeash(victim, attacker))
    : !attacker.half && (attacker.type === 'bear' || isEnemy(victim, attacker)) &&
      victim.damage && victim.type !== 'villager' && !victim.path.length && !victim.job;       // villagers fight only when told to
  if (!victim.target && provoked) {
    victim.target = attacker;
    victim.auto = true;
    victim.repath = 0;
  }
  if (victim.hp <= 0) die(victim);
}

function die(victim) {
  if (victim.passengers?.length) {
    const { x, z } = victim.group.position;
    const side = Math.sign(x - riverX(z)) || -1;
    victim.passengers.splice(0).forEach((v, i) => leave(v, bankSpot(z + (i % 5 - 2) * 0.8, side)));
  }
  const list = victim.type === 'bear' ? bears : units;
  if (!list.includes(victim)) return;
  list.splice(list.indexOf(victim), 1);
  if (victim.lastHit && victim.owner && victim.lastHit.team !== victim.owner.team) victim.lastHit.tally.slain += worth(victim.type);
  if (victim.deer) {                                    // no falling over: it lies there as meat
    scene.remove(victim.group);
    if (!guest) {
      const hunters = units.filter(u => u.type === 'villager' && u.target === victim);
      const meat = createCarcass(victim.group.position.x, victim.group.position.z);
      if (hunters.length) gather(hunters, meat);        // the hunters start on it at once
    }
  } else fall(victim);
  if (victim.type === 'discoverer') {
    victim.owner.heroBack = HERO_RETURN;
    tell(victim.owner, `Your Discoverer has fallen. Back in ${HERO_RETURN} seconds`);
  }
  for (const other of [...units, ...bears]) {
    if (other.target === victim) {
      other.target = null;
      other.path = [];
      if (victim.type !== 'bear' && other.type !== 'bear') nextFoe(other);       // no stopping to look around
    }
  }
  updateStatus();
}

// A fighter whose target just fell goes straight for the closest enemy near it
function nextFoe(v) {
  if (v.type === 'villager' || !v.damage || v.board || v.unload || v.stance === 'hold') return;
  const { x, z } = v.group.position;
  const foe = nearestFoe(v, x, z, Math.max(9, (rangeOf(v) ?? 0) + 1),
    u => (v.range || !u.water) && (!fogged || teamSees(v.owner.team, u.group.position.x, u.group.position.z)));
  if (foe) Object.assign(v, { target: foe, auto: true, repath: 0 });
}

// Idle fighters go for any enemy that comes close
let lookOut = 0;
function updateAggro(dt) {
  if ((lookOut -= dt) > 0) return;
  lookOut = 0.4;
  for (const v of units) {
    if (v.type === 'villager' || v.water && !v.damage || !(v.damage || v.siege) || v.target || v.board || v.unload) continue;
    if (v.resume && !v.path.length) {                      // return to the building they were battering
      const back = v.resume;
      v.resume = null;
      if (buildings.includes(back)) {
        Object.assign(v, { target: back, auto: false, repath: 0 });
        continue;
      }
    }
    if (v.path.length && !v.march) continue;
    const { x, y, z } = v.group.position;
    if (!v.path.length) v.post = { x, z };                  // where it stands guard
    const seen = (px, pz) => !fogged || teamSees(v.owner.team, px, pz);
    const reach = v.stance === 'hold' ? (rangeOf(v) ?? 1) + 1 : Math.max(9, (rangeOf(v) ?? 0) + 1);
    let foe = v.damage ? nearestFoe(v, x, z, reach,
      u => (v.range || !u.water) &&   // swords cannot reach boats or walls
        seen(u.group.position.x, u.group.position.z)) : null;
    if (!foe && v.march) {                                 // on the way somewhere to fight: buildings count too
      let near = Math.max(8, v.range ?? 0);
      for (const b of buildings) {
        if (!isEnemy(v, b) || b.type === 'bridge') continue;
        const d = Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) - b.half;
        if (d < near && seen(b.x, b.z)) [foe, near] = [b, d];
      }
    }
    if (!foe && v.type === 'mortar' && !v.path.length) {
      let near = rangeOf(v) + v.radius;
      for (const b of buildings) {
        if (!isEnemy(v, b) || b.type === 'bridge') continue;
        const d = Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) - b.half;
        if (d <= near && seen(b.x, b.z)) [foe, near] = [b, d];
      }
    }
    if (foe) Object.assign(v, { target: foe, auto: true, repath: 0, marchTries: 0 });
    else if (v.march && !v.path.length && !v.formGroup) {  // carry on to where they were sent, but not ahead of a block lining up
      if (Math.hypot(v.march.x - x, v.march.y - z) > 2 && (v.marchTries = (v.marchTries ?? 0) + 1) <= 5) walkTo(v, v.march.clone());
      else v.march = null;
    }
  }
}

// A player with no town center left is out
function checkDefeat(player) {
  if (player.out || buildings.some(b => b.type === 'townCenter' && b.owner === player)) return;
  player.out = true;
  for (const b of buildings.filter(b => b.owner === player)) {
    b.passengers.splice(0);
    b.queue = [];
  }
  for (const u of units.filter(u => u.owner === player)) {
    u.passengers?.splice(0);
    die(u);
  }
  const left = new Set(players.filter(p => !p.out).map(p => p.team));
  for (const each of players) {
    if (left.size === 1 && left.has(each.team)) announce(each, 'Victory!', 'The enemy has no town center left.');
    else if (each === player) announce(each, 'Defeat', 'You have no town center left.');
    else tell(each, `${player.name} is out`);
  }
}

function announce(player, title, text) {
  if (player === me) showBanner(title, text);
  else deliver(player.conn, { t: 'banner', title, text });
}

function showBanner(title, text) {
  const banner = document.getElementById('banner');
  banner.querySelector('h1').textContent = title;
  banner.querySelector('p').textContent = text;
  banner.hidden = false;
}

function swingRam(v) {
  const since = (v.reload - v.cooldown) / SWING_TIME;
  v.log.position.z = v.cooldown && since < 1 ? Math.sin(since * Math.PI) * 0.6 : 0;
}

// Where a swordsman should stand: a free place beside the target, or null if it is surrounded
function meleeSpot(v, target) {
  const from = v.group.position, at = target.group.position;
  const spots = [];
  if (target.half) {
    const d = target.half + Math.max(v.radius, UNIT_RADIUS) + 0.15;     // nobody can stand closer to a building than that
    const along = Math.max(1, Math.floor(2 * d / (v.radius * 2 + 0.1)));
    for (let i = 0; i <= along; i++) {
      const o = -d + 2 * d * i / along;
      spots.push([o, -d], [o, d], [-d, o], [d, o]);
    }
  } else {
    const r = target.radius + v.radius + 0.1;
    const around = Math.max(4, Math.floor(Math.PI * r / v.radius)) * 3;     // finer than a body, to fill gaps
    for (let i = 0; i < around; i++) spots.push([Math.sin(i / around * 2 * Math.PI) * r, Math.cos(i / around * 2 * Math.PI) * r]);
  }
  const others = [...units, ...bears].filter(o => o !== v && o !== target && (o.fighting || (o.claim && o.target)));
  let best = null, nearest = Infinity;
  for (const [dx, dz] of spots) {
    const x = at.x + dx, z = at.z + dz;
    const d = Math.hypot(x - from.x, z - from.z);
    if (d >= nearest || !clear(x, z, 0, sideOf(v))) continue;
    const taken = others.some(o => {
      const [ox, oz] = o.fighting ? [o.group.position.x, o.group.position.z] : [o.claim.x, o.claim.y];
      return Math.hypot(ox - x, oz - z) < (v.radius + o.radius) * 0.75;
    });
    if (!taken) [best, nearest] = [new THREE.Vector2(x, z), d];
  }
  return best;
}

// The free place is on the far side: walk around the fight, not through it
function circle(v, spot) {
  const from = v.group.position, at = v.target.group.position;
  const start = Math.atan2(from.x - at.x, from.z - at.z);
  let turn = Math.atan2(spot.x - at.x, spot.y - at.z) - start;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));      // the short way round
  if (Math.abs(turn) < 1) return;
  const wide = v.target.radius + v.radius + 1.3;
  const steps = Math.ceil(Math.abs(turn) / 0.6);
  const way = Array.from({ length: steps }, (_, i) => {
    const angle = start + turn * (i + 1) / steps;
    return new THREE.Vector2(at.x + Math.sin(angle) * wide, at.z + Math.cos(angle) * wide);
  });
  if (way.every(p => clear(p.x, p.y, 0, sideOf(v)))) v.path = [...way, spot.clone()];
}

function approach(v) {
  const from = v.group.position, to = v.target.group.position;
  const half = v.target.half;
  if (v.range || rangeOf(v)) {
    const reach = half ? half + UNIT_RADIUS + CORNER_MARGIN : 0;     // head for the nearest side
    v.claim = null;
    return walkTo(v, new THREE.Vector2(THREE.MathUtils.clamp(from.x, to.x - reach, to.x + reach),
      THREE.MathUtils.clamp(from.z, to.z - reach, to.z + reach)));
  }
  let spot = meleeSpot(v, v.target);
  if (!spot && !half && v.type !== 'bear') {        // no room here: take someone else close by
    const other = nearestFoe(v, from.x, from.z, 9, u => u !== v.target && !u.water && meleeSpot(v, u));
    if (other) {
      v.target = other;
      spot = meleeSpot(v, other);
    }
  }
  v.claim = spot;
  if (spot) {
    walkTo(v, spot.clone());
    if (!v.target.half) circle(v, spot);
    return;
  }
  // Surrounded: close up and wait behind
  const goal = v.target.group.position;
  if (Math.hypot(goal.x - from.x, goal.z - from.z) > (half ?? v.target.radius) + 2.4) walkTo(v, new THREE.Vector2(goal.x, goal.z));
  else v.path = [];
}

// How near a foe has to be for the Discoverer to put up the pistol and use the staff
const HERO_CLOSE = 2.4;
function heroClose(hero, foe) {
  const from = hero.group.position, to = foe.half ? foe : foe.group.position;
  return Math.hypot(to.x - from.x, to.z - from.z) - (foe.half ?? foe.radius ?? 0) <= HERO_CLOSE;
}

// Sharpshooter, as the explorer has in Age of Empires III: one shot that kills a bear or a ruin's guardian
const SNIPE_RANGE = 12, SNIPE_WAIT = 60;
function updateSnipes(dt) {
  for (const player of players) if (player.snipeWait > 0) {
    const before = Math.ceil(player.snipeWait);
    player.snipeWait = Math.max(0, player.snipeWait - dt);
    if (player === me && Math.ceil(player.snipeWait) !== before) updateSnipeButton();
  }
  for (const hero of units) {
    const prey = hero.snipe;
    if (!prey) continue;
    if (hero.target !== prey || !bears.includes(prey) || hero.owner.snipeWait > 0) { hero.snipe = null; continue; }     // called off
    const from = hero.group.position, to = prey.group.position;
    if (Math.hypot(to.x - from.x, to.z - from.z) > SNIPE_RANGE) continue;         // still walking up
    hero.snipe = null;
    hero.group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    hero.swings = (hero.swings ?? 0) + 1;
    hero.cooldown = hero.reload ?? ATTACK_COOLDOWN;
    hero.windup = 0;
    hero.owner.snipeWait = SNIPE_WAIT;
    puff(from.x + Math.sin(hero.group.rotation.y) * 1.3, 1.4, from.z + Math.cos(hero.group.rotation.y) * 1.3, 10, 0xffe27a);
    puff(to.x, 1.2, to.z, 16, 0xff8a2a);
    if (prey.guard && inLeash(prey, hero)) for (const g of guardsOf(prey.site)) if (!g.target) Object.assign(g, { target: hero, repath: 0 });
    prey.hp = 0;
    die(prey);
    if (hero.owner === me) updateSnipeButton();
  }
}
function updateSnipeButton() {
  const button = menu.querySelector('[data-snipe]'), left = Math.ceil(me.snipeWait ?? 0);
  button.disabled = left > 0;
  setLabel(button, left > 0 ? `Sharpshooter\n${left}s` : 'Sharpshooter (/)\nbear or guardian');
  if (left > 0 && aiming) cancelPlacing();
}
// pick the button (or press /), then click the bear or guardian
let aiming = false;
function startAiming() {
  if (!myHeroes().length || me.snipeWait > 0) return;
  cancelPlacing();
  aiming = true;
  menu.querySelector('[data-snipe]').classList.add('active');
  showMessage('Sharpshooter: click a bear or a guardian');
}

// Three things that make a swing fairer (each can be switched off for a comparison):
//  refund: a swing that never lands (the target changed or was already dead) costs no reload
//  slack: a hand blow lands only if the foe is still within reach plus this much when it falls (Infinity: always, as before)
//  aimed: the giant's hammer comes down where his foe stood when he began, so that it can be run out of
const COMBAT = { refund: true, slack: 0.7, aimed: true, small: 0.7, commit: true };
// Small fighters (soldiers, horses, knights) keep to their foe: once a blow is begun it lands whatever the foe does,
// and they run on after a runner meanwhile. Only the big ones (a bear) commit to a swing that can be dodged.
const keepsOn = v => v.radius < COMBAT.small;
// A blow with the hand (no bow, no gun): once the swing has begun the fighter stays where it stands until it is over
const handUnit = v => !(v.range || rangeOf(v)) && !isGun(v) && !v.siege;
const swinging = v => COMBAT.commit && v.swingLeft > 0 && v.target && v.aim === v.target && handUnit(v);

// How far from a body's edge to the target's edge (a building is measured from its side, not its middle)
function gapBetween(v, target) {
  const from = v.group.position, to = target.group.position;
  return target.half ? Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)) - target.half
    : Math.hypot(to.x - from.x, to.z - from.z) - target.radius;
}

// Called off if they were told to do something else in the meantime
function strike(v) {
  const victim = v.aim;
  if (v.hp <= 0 || !alive(v)) return;
  if (v.target !== victim || !alive(victim)) {                   // the blow is lost, but the wait for the next one need not be
    if (COMBAT.refund) v.cooldown = 0;
    return;
  }
  if (v.type === 'discoverer' && heroClose(v, victim)) damage(victim, v);
  else if (v.range || rangeOf(v)) shoot(v, victim);
  else if (v.giant) slam(v, victim);
  else if (victim.half || keepsOn(v) || gapBetween(v, victim) <= v.radius + (v.reach ?? 0.5) + COMBAT.slack) damage(victim, v);
  else {                                                         // it stepped out of reach: the blow finds only air
    const turn = v.group.rotation.y, at = v.group.position;
    puff(at.x + Math.sin(turn) * (v.radius + 0.6), at.y + 0.3, at.z + Math.cos(turn) * (v.radius + 0.6), 3, 0xcfc6a8);
  }
}

// The hammer catches everyone round where it lands, friends excepted
function slam(v, victim) {
  const turn = v.group.rotation.y;
  const aimed = COMBAT.aimed && v.slamAt;
  const at = victim.half ? { x: v.group.position.x + Math.sin(turn) * 3, z: v.group.position.z + Math.cos(turn) * 3 }
    : aimed ? v.slamAt : { x: victim.group.position.x, z: victim.group.position.z };
  const caught = [...bears, ...units.filter(u => isEnemy(v, u))].filter(o => (aimed || o !== victim) &&
    Math.hypot(o.group.position.x - at.x, o.group.position.z - at.z) <= GIANT_SLAM + o.radius);
  for (const other of victim.half || !aimed ? [victim, ...caught.filter(o => o !== victim)] : caught) if (other.hp > 0 && alive(other)) damage(other, v);
}

function updateCombat(dt) {
  for (const v of [...units, ...bears]) {
    v.cooldown = Math.max(0, v.cooldown - dt);
    if (v.lock > 0) v.lock -= dt;
    if (v.swingLeft > 0) v.swingLeft -= dt;
    if (v.slowed > 0) v.slowed -= dt;
    v.fighting = false;
    if (v.type === 'mortar' && v.path.length) v.cooldown = Math.max(v.cooldown, MORTAR_SETUP);     // still to be set down
    if (v.windup > 0 && (v.windup -= dt) <= 0) strike(v);
    if (!v.target || v.hp <= 0 || !alive(v)) continue;
    if (!alive(v.target)) {
      v.target = null;
      v.path = [];
      continue;
    }
    // Bears cannot reach anyone up on a wall
    const from = v.group.position, to = v.target.group.position;
    const distance = Math.hypot(to.x - from.x, to.z - from.z);

    // A building is measured from its side, not its middle
    const half = v.target.half;
    const gap = half ? Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)) - half : distance - v.target.radius;
    if (v.log) swingRam(v);
    if (gap <= v.radius + (rangeOf(v) ?? v.reach ?? 0.5)) {
      v.path = [];
      v.fighting = true;
      v.claim = null;
      if (isGun(v)) {
        if (v.hitched || v.shift > 0) { v.fighting = false; continue; }     // updateGuns sets it up first
        const want = angleTo(from, to);
        v.group.rotation.y = turnToward(v.group.rotation.y, want, GUN_TURN * dt);
        if (Math.abs(wrapAngle(want - v.group.rotation.y)) > 0.1) continue;
      } else v.group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      if (v.cooldown === 0) {
        v.cooldown = v.reload ?? ATTACK_COOLDOWN;
        v.swings = (v.swings ?? 0) + 1;
        v.windup = v.giant ? GIANT_WINDUP : WINDUP;
        v.swingLeft = v.giant ? GIANT_WINDUP : SWING_TIME;
        v.aim = v.target;
        v.slamAt = v.giant && !v.target.half ? { x: to.x, z: to.z } : null;
      }
    } else if (v.auto && v.stance === 'hold') {
      v.target = null;                      // it holds its ground: whoever is out of reach is not its business
      v.path = [];
    } else if (v.auto && v.stance === 'defensive' && v.post && Math.hypot(v.post.x - from.x, v.post.z - from.z) > STANCE_LEASH) {
      v.target = null;                      // chased far enough: back to the post
      walkTo(v, new THREE.Vector2(v.post.x, v.post.z));
    } else if ((v.type === 'bear' && distance > 20) || (v.auto && distance > 22)) {
      v.target = null;                      // lost interest
      v.path = [];
    } else if (swinging(v)) {
      // committed to the swing: it does not move until the whole swing is over, whatever the foe does
    } else if ((v.repath -= dt) <= 0) {
      v.repath = distance < 4 ? 0.12 : 0.4;          // close in, keep up with every step the foe takes
      approach(v);
    }
  }
}

function wander(dt) {
  const limit = MAP_SIZE / 2 - 1;
  for (const bear of bears) {
    if (bear.guard || bear.target || bear.path.length || (bear.idle -= dt) > 0) continue;
    bear.idle = bear.deer ? 6 + Math.random() * 14 : 1 + Math.random() * 4;       // deer spend most of their time grazing
    const spread = bear.deer ? 7 : 10;
    walkTo(bear, new THREE.Vector2(
      bear.home.x + (Math.random() - 0.5) * spread,
      bear.home.y + (Math.random() - 0.5) * spread
    ).clampScalar(-limit, limit));
  }
}

// Step out of a fighter's way, sliding past on the side that leads onward
function goAround(v, nx, nz, overlap) {
  const pos = v.group.position;
  pos.x += nx * overlap; pos.z += nz * overlap;
  const next = v.path[0];
  if (!next) return;
  const way = Math.sign(-nz * (next.x - pos.x) + nx * (next.y - pos.z)) || 1;
  pos.x -= nz * way * overlap; pos.z += nx * way * overlap;
}

// Two sizes for a body. The hard one is the real body: nobody is pushed closer than that, so a crowd can
// squeeze through a gap. The soft one is personal space: where there is room, people standing about or
// strolling ease apart to it, gently, and a moving crowd just overrides it. (On; tested with 40-64 soldiers only.)
const BODY = { on: true, hard: 0.8, soft: 1.7, ease: 6 };        // sizes as a share of the two radii added up

// Bodies are sorted into squares of ground, so each is compared only with those close by
const CROWD_SQUARE = 2;
function bumpCrowd(movers, dt) {
  const squares = new Map(), at = v => Math.floor(v / CROWD_SQUARE);
  let widest = 0;
  movers.forEach((m, i) => {
    const { x, z } = m.group.position, key = at(x) * 65536 + at(z);
    const square = squares.get(key);
    if (square) square.push(i);
    else squares.set(key, [i]);
    if (m.radius > widest) widest = m.radius;
  });
  for (let i = 0; i < movers.length; i++) {
    const { x, z } = movers[i].group.position;
    const reach = (movers[i].radius + widest) * (BODY.on ? BODY.soft : 0.88) + 0.5;            // with room for the pushes made on the way through
    for (let u = at(x - reach); u <= at(x + reach); u++) {
      for (let v = at(z - reach); v <= at(z + reach); v++) {
        for (const j of squares.get(u * 65536 + v) ?? []) if (j > i) bump(movers[i], movers[j], dt);
      }
    }
  }
}

// Two bodies that overlap make room for each other
const firm = m => m.fighting || (m.working && !m.path.length);
function bump(first, second, dt) {
  const a = first.group.position, b = second.group.position;
  const dx = b.x - a.x, dz = b.z - a.z;
  const d = Math.hypot(dx, dz);
  const sum = first.radius + second.radius;
  let overlap = sum * (BODY.on ? BODY.hard : 0.88) - d, spare = false;       // a little overlap is fine, as in a crowd
  if (overlap <= 0 && BODY.on && !firm(first) && !firm(second) && !first.fighting && !second.fighting && !first.target && !second.target     // nobody closing in on someone
    && !(first.path.length && second.path.length)) {                          // room to spare: ease apart to personal space
    overlap = sum * BODY.soft - d;
    spare = true;
  }
  if (overlap <= 0) return;
  if (first.farm && first.farm === second.farm) return;
  const nx = d ? dx / d : 1, nz = d ? dz / d : 0;
  if (firm(first) === firm(second)) {
    const deep = d < sum * 0.55;                        // nobody stands inside somebody else
    const total = overlap * (deep ? 2 : spare ? Math.min(1, dt * BODY.ease) : first.fighting ? Math.min(1, dt * 1.5) : Math.min(1, dt * 12));      // otherwise a nudge, not a shove
    const light = first.radius ** 2, heavy = second.radius ** 2;
    const ga = total * heavy / (light + heavy), gb = total * light / (light + heavy);     // a gun gives way less than a person
    a.x -= nx * ga; a.z -= nz * ga;
    b.x += nx * gb; b.z += nz * gb;
    if (first.path.length && second.path.length && Math.cos(first.group.rotation.y - second.group.rotation.y) < 0) {
      a.x -= nz * ga; a.z += nx * ga;
      b.x += nz * gb; b.z -= nx * gb;
    }
    for (const [who, at, push, sign] of [[first, a, ga, 1], [second, b, gb, -1]]) {      // people slide round a gun instead of pressing on it
      const other = who === first ? second : first;
      const next = who.path[0];
      if (!next || other.radius < who.radius * 1.4) continue;
      const way = Math.sign(-nz * sign * (next.x - at.x) + nx * sign * (next.y - at.z)) || 1;
      at.x -= nz * sign * way * push * 1.5; at.z += nx * sign * way * push * 1.5;
    }
  } else if (firm(first)) goAround(second, nx, nz, overlap);
  else goAround(first, -nx, -nz, overlap);
}

function updateVillagers(dt) {
  const movers = [...units, ...bears];
  for (const v of movers) {
    if (!v.path.length) { v.groupSpeed = null; continue; }
    if (v.shift > 0) continue;                             // a gun waits while its horses come or go
    if (swinging(v)) continue;                             // a swing is finished where it began
    const pos = v.group.position;
    const next = v.path[0];
    const dx = next.x - pos.x, dz = next.y - pos.z;
    const dist = Math.hypot(dx, dz);
    // Bears stroll until something angers them
    const step = (v.deer ? (v.fleeing ? v.speed : DEER_WALK) : v.type === 'bear' && !v.guard && !v.target ? 1.5
      : isGun(v) ? (v.hitched ? Math.min(v.speed * GUN_HITCHED, (!v.target && v.groupSpeed) || Infinity) : v.speed * GUN_PUSH)
      : v.target ? v.speed : v.groupSpeed ?? v.speed) * (v.slowed > 0 ? 1 - HIT_SLOW : 1) * dt;

    // Corners only need to be passed nearby, so a group does not fight over one point
    const passedCorner = v.path.length > 1 && dist < UNIT_RADIUS * 2.5 &&
      (v.water || !isBlocked(new THREE.Vector2(pos.x, pos.z), v.path[1], sideOf(v)));

    if (dist <= step || passedCorner) {
      if (!passedCorner) pos.set(next.x, 0, next.y);
      v.path.shift();
      v.best = Infinity;
      v.stuck = 0;
      continue;
    }
    pos.x += dx / dist * step;
    pos.z += dz / dist * step;
    v.group.rotation.y = !isGun(v) ? Math.atan2(dx, dz)                  // the horses lead, barrel to the back
      : turnToward(v.group.rotation.y, Math.atan2(dx, dz) + (v.hitched ? Math.PI : 0), (v.hitched ? 6 : GUN_TURN * 2) * dt);

    // Give up if something keeps us from getting closer
    if (dist < v.best - 0.05) { v.best = dist; v.stuck = 0; }
    else if ((v.stuck += dt) > (v.siege || v.splash || v.giant || v.type === 'culverin' ? 3 : 1.5)) {
      // pressed against something (a tree, a crowd): find another way before giving up
      if (v.dest && (v.replans ?? 0) < 2) { const tries = (v.replans ?? 0) + 1, goal = v.dest.clone(); reroute(v, goal); v.replans = tries; }
      else v.path = [];
    }
  }

  // Keep bodies from standing inside each other or a building
  bumpCrowd(movers, dt);
  for (const v of movers) {
    const point = new THREE.Vector2(v.group.position.x, v.group.position.z);
    const p = v.water ? toWater(point) : pushOut(point, 0, sideOf(v));
    v.group.position.set(p.x, heightAt(p.x, p.y), p.y);
  }
}

// How a building looks right now: rising, turning, or with people looking out
function showBuilding(b, dt) {
  if (b.stage) animateConstruction(b, dt);
  if (b.progress < 1) return;
  if (b.blades) b.blades.rotation.z += dt;
  b.heads?.forEach((head, i) => { head.visible = i < b.passengers.length; });
  if (b.cart && b.passengers.length) b.cart.position.z = 0.2 + Math.sin(performance.now() / 700 + b.id) * 1.4;
  if (b.type === 'bridge') b.foundation.visible = false;
}

function updateBuildings(dt) {
  for (const b of buildings) {
    showBuilding(b, dt);
    if (b.progress >= 1) {
      updateTraining(b, dt);
      updateSupport(b, dt);
      if (b.type === 'mine') updateMine(b, dt);
      continue;
    }
    // Every villager on this job and close enough speeds it up
    const close = ({ x, z }) => b.spots
      ? b.spots.some(spot => Math.hypot(x - spot.x, z - spot.y) < 3.5)
      : Math.max(Math.abs(x - b.x), Math.abs(z - b.z)) - b.half < 2.8;
    const workers = units.filter(v => v.job === b && !v.path.length && close(v.group.position));
    if (!workers.length) continue;

    for (const v of workers) {
      v.hammering = true;
      v.group.rotation.y = Math.atan2(b.x - v.group.position.x, b.z - v.group.position.z);
    }
    b.progress = Math.min(1, b.progress + workers.length * dt / BUILDINGS[b.type].buildTime);
    if (Math.random() < dt * 2.5 * workers.length) {
      puff(b.x + (Math.random() - 0.5) * b.half * 2, 0.2, b.z + (Math.random() - 0.5) * b.half * 2, 1);
    }

    if (b.progress === 1) {
      groundChanged(b);       // a bridge opens a new way across
      const finished = units.filter(v => v.job === b);
      for (const v of finished) v.job = null;
      startNextJobs(finished);
      if (WORKPLACES[b.type]) assignFarm(finished.filter(v => !v.job), b);
      for (const v of finished) {                       // nothing queued: the next building waiting close by
        if (v.job || v.farm || !units.includes(v)) continue;
        const next = nearbyWork(v, v.group.position.x, v.group.position.z, ['site']);
        if (next) startWork(v, next);
      }
      updateStatus();
    }
  }
}

const pricedButtons = [...menu.querySelectorAll('[data-build], [data-action]')].map(button => [button, button.textContent]);
function writePrices() {
  for (const [button, name] of pricedButtons) {
    const cost = COSTS[button.dataset.build ?? button.dataset.action], price = cost ? costText(cost) : '';
    if (price) setLabel(button, `${name}\n${price}`);
  }
}
writePrices();
buildWorld(MAP_SIZE);

// ---------- Starting a game ----------
let starting = false;
const COLOURS = [['Blue', BLUE], ['Red', 0xd63a3a], ['Yellow', 0xd9a520], ['Purple', 0x8e4ec6]];
const fordRows = () => BIG_LAYOUT ? [-48 * SPREAD, 48 * SPREAD] : [-14, 14];

// The road always crosses the river at a shallow place; a game may add more of them
let naturalFords = false;
const roadCrossings = () => [-1, 1].map(side => {
  let z = side * roadV(0);
  for (let i = 0; i < 4; i++) z = side * roadV(Math.abs(riverX(z)));
  return Math.round(z);
});
function layFords(natural) {
  footing = null;
  naturalFords = Boolean(natural);
  FORDS.length = 0;
  FORDS.push(...roadCrossings(), ...(naturalFords ? fordRows() : []));
  for (const z of FORDS) drawFord(z);
}

// Pale water over a stony bed, with a ragged edge and rocks breaking the surface
function drawFord(z) {
  const water = [], foam = [], stones = [];
  for (let a = z - FORD_HALF - 1; a < z + FORD_HALF + 1; a += 0.5) {
    const x = riverX(a + 0.25), beyond = Math.abs(a + 0.25 - z) - FORD_HALF + 1;
    for (let b = -RIVER_HALF; b < RIVER_HALF - 0.01; b += 0.5) {
      // solid in the middle, broken up towards the upstream and downstream edges
      if (beyond > 0 && hash(Math.round(a * 2), Math.round((x + b) * 2), 41) < beyond / 2) continue;
      water.push([x + b, Math.min(x + b + 0.5, x + RIVER_HALF), a, a + 0.5]);
    }
  }
  for (let i = 0; i < 110; i++) {
    const luck = salt => hash(i, z, salt);
    const rim = i < 46;                                   // bigger rocks line the two edges
    const sz = rim ? z + (i % 2 ? 1 : -1) * (FORD_HALF - 0.2 + luck(42) * 0.9) : z + (luck(42) * 2 - 1) * FORD_HALF;
    const x = riverX(sz) + (luck(43) * 2 - 1) * (RIVER_HALF + 0.5);
    const w = rim ? 0.35 + luck(44) * 0.55 : 0.15 + luck(44) * 0.4;
    stones.push({ x, z: sz, w, d: w * (0.7 + luck(45) * 0.6), h: rim ? 0.14 + luck(46) * 0.3 : 0.07 + luck(46) * 0.1, turn: luck(47) * 3,
      color: [0x8f8d85, 0x76746c, 0xa9a596, 0x8a7a62, 0x6c6a63][Math.floor(luck(48) * 5)] });
    if (rim && luck(49) > 0.5) foam.push([x - w * 0.8, x + w * 0.8, sz + w * 0.4, sz + w * 0.4 + 0.14]);
  }
  layRects(water, 0.045, new THREE.MeshLambertMaterial({ map: waterTile(0x74a9a6), userData: { season: 'water' } }));
  if (foam.length) layRects(foam, 0.055, new THREE.MeshLambertMaterial({ color: 0xd8eef0 }));
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), stones.length);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  stones.forEach((s, i) => {
    dummy.position.set(s.x, 0, s.z);
    dummy.rotation.y = s.turn;
    dummy.scale.set(s.w, s.h, s.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.set(s.color));
  });
  mesh.computeBoundingSphere();
  riverMeshes.push(mesh);
  scene.add(mesh);
}

// Teammates start on the same bank; rivals start as far apart as possible
function chooseStarts(seats) {
  const free = [...STARTS], taken = new Map();
  const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const size = seat => seats.filter(s => s.team === seat.team).length;
  for (const seat of [...seats].sort((a, b) => size(b) - size(a) || a.team - b.team)) {
    const mate = [...taken].find(([other]) => other.team === seat.team)?.[1];
    const rivals = [...taken.values()];
    const score = spot => mate ? -apart(spot, mate) - (spot.side === mate.side ? 0 : 500)
      : Math.min(Infinity, ...rivals.map(other => apart(spot, other)));
    const spot = rivals.length ? free.reduce((best, next) => score(next) > score(best) ? next : best) : free[0];
    free.splice(free.indexOf(spot), 1);
    taken.set(seat, spot);
  }
  return taken;
}

// setup: { seats: [{ name, team }], unlimited, fords, guards }. The first seat is this screen.
// After the world is made: can every town reach every other, and every pile, ruin and post? Anything cut off by
// mountains, lakes or forest gets a way cut to it: a pass through the rock, a land bridge, a gap in the trees.
function validateWorld() {
  const report = { cut: 0, fixed: 0, stuck: 0 };
  for (let round = 0; round < 3; round++) {
    footing = null;
    navGrids = {};
    const grid = buildNavGrid('check'), half = MAP_SIZE / 2;
    const cell = (x, z) => {
      const i = Math.round(x + half), j = Math.round(z + half);
      return i >= 0 && j >= 0 && i < CELLS && j < CELLS ? j * CELLS + i : -1;
    };
    // the first town's ground is the main one; a target counts as reached if main ground lies close beside it
    const mainAt = (x, z, reach) => {
      for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
        const c = cell(x + dx, z + dz);
        if (c >= 0 && grid.areas[c] === main) return true;
      }
      return false;
    };
    let main = 0;
    for (let r = 0; r <= 6 && !main; r++) for (let dz = -r; dz <= r && !main; dz++) for (let dx = -r; dx <= r && !main; dx++) {
      const c = cell(STARTS[0].x + dx, STARTS[0].z + dz);
      if (c >= 0 && grid.areas[c]) main = grid.areas[c];
    }
    // a start can sit in a pocket of its own while the others share the biggest area, so take the biggest
    const sizes = new Map();
    for (let i = 0; i < grid.areas.length; i++) if (grid.areas[i]) sizes.set(grid.areas[i], (sizes.get(grid.areas[i]) ?? 0) + 1);
    main = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? main;
    // villagers must be able to walk out from where they appear, below the town center
    const doors = STARTS.map(s => ({ x: Math.round(s.x), z: Math.round(s.z + TC_SIZE / 2 + 4), reach: 1 }));
    const targets = [...STARTS, ...doors, ...nodes.filter(n => n.kind !== 'wood' && !n.fish), ...sites.filter(s => s.kind !== 'relic')];
    const lost = targets.filter(t => !mainAt(t.x, t.z, t.reach ?? (t.side ? 6 : 3)));
    if (!lost.length) return report;
    report.cut += lost.length;
    let carved = false;
    for (const t of lost) {
      // walk outwards from it, through anything, to the first cell of the main ground
      const start = cell(t.x, t.z);
      if (start < 0) { report.stuck++; continue; }
      const from = new Map([[start, -1]]), queue = [start];
      let found = -1;
      for (let head = 0; head < queue.length && found < 0 && head < 90000; head++) {
        const at = queue[head], x = at % CELLS, z = Math.floor(at / CELLS);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const next = (z + dz) * CELLS + x + dx;
          if (x + dx < 0 || x + dx >= CELLS || z + dz < 0 || z + dz >= CELLS || from.has(next)) continue;
          from.set(next, at);
          if (grid.areas[next] === main) { found = next; break; }
          queue.push(next);
        }
      }
      if (found < 0) { report.stuck++; continue; }
      for (let at = from.get(found); at !== -1 && at !== undefined; at = from.get(at)) {
        const x = at % CELLS - half, z = Math.floor(at / CELLS) - half;
        if (streamWet(x, z, 1.2)) {                                                  // a gap in a branch: kept, so friends get it too
          clearStream(x, z, 2.2);
          (ENGINE.params.gaps ??= []).push([x, z]);
          carved = true;
        }
        for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {       // two wide, so a unit fits
          const px = x + dx, pz = z + dz;
          const sq = Math.floor((pz + half) / BLOCK) * LAND_CELLS + Math.floor((px + half) / BLOCK);
          if (landGrid[sq] && Math.abs(px) < HEART / 2 - 2 && Math.abs(pz) < HEART / 2 - 2) { landGrid[sq] = 0; carved = true; }
        }
        for (let i = nodes.length - 1; i >= 0; i--) {
          if (nodes[i].kind === 'wood' && Math.hypot(nodes[i].x - x, nodes[i].z - z) < 1.8) {
            scene.remove(nodes[i].group);
            nodes.splice(i, 1);
            carved = true;
          }
        }
      }
      report.fixed++;
    }
    treeGrid = null;
    if (carved) {
      hills = hills.filter(h => landAt(h.x, h.z) === 0);
      discard(heartLand);
      hillMeshes.length = 0;
      drawLand(heartBox(), heartLand);
      drawCliffs(heartLand);
    }
  }
  footing = null;
  navGrids = {};
  return report;
}

// How even is the map for the towns, from 0 to 100? Looks at what each town has (piles, berries, bears, ruins), how far
// the nearest rival and the nearest outlying gold are, and how much open ground lies round each town.
const FAIR_MIN = 75;
function fairnessScore() {
  const spread = list => { const hi = Math.max(...list), lo = Math.min(...list); return hi ? (hi - lo) / hi : 0; };
  const parts = {};
  const share = ENGINE.share ?? [];
  parts.resources = share.length ? ['gold', 'metal', 'berries', 'bears'].reduce((sum, k) => sum + 15 * spread(share.map(s => s[k])), 0) : 0;
  parts.ruins = ENGINE.ruins?.length ? 10 * spread(ENGINE.ruins) : 0;
  const rival = STARTS.map(a => Math.min(...STARTS.filter(b => b !== a).map(b => Math.hypot(a.x - b.x, a.z - b.z))));
  parts.rivals = 40 * spread(rival);
  const golds = nodes.filter(n => n.kind === 'gold');
  const outer = STARTS.map(s => Math.min(Infinity, ...golds.map(g => Math.hypot(g.x - s.x, g.z - s.z)).filter(d => d > 20)));
  parts.gold = outer.every(Number.isFinite) ? 30 * spread(outer) : 30;
  const open = STARTS.map(s => {
    let free = 0, total = 0;
    for (let dx = -30; dx <= 30; dx += 5) for (let dz = -30; dz <= 30; dz += 5) {
      if (Math.hypot(dx, dz) > 30) continue;
      total++;
      if (!rough(s.x + dx, s.z + dz, 1)) free++;
    }
    return free / total;
  });
  parts.ground = 40 * spread(open) + (Math.min(...open) < 0.5 ? 20 : 0);
  const score = Math.max(0, Math.round(100 - Object.values(parts).reduce((a, b) => a + b, 0)));
  return { score, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v * 10) / 10])) };
}

async function startGame(setup) {
  if (started || starting) return;
  starting = true;
  setSwift(setup.swift);
  setWinter(setup.winter);
  setSeasons(setup.seasons);
  seasonClock = 0;
  writePrices();
  // a fresh layout for every game; an engine map that cannot be made fully reachable, or is too uneven for the towns,
  // is made again from the next seed (the best of the tries is kept)
  const base = setup.seed === null || setup.seed === undefined ? (setup.engine ? Math.floor(Math.random() * 1e9) + 1 : null) : setup.seed;
  const tries = [];
  const make = async attempt => {
    const seed = base === null ? null : base + attempt * 104729;
    await buildWorldWithProgress(setup.size, setup.land, setup.layout, seed, Boolean(setup.engine));
    layFords(setup.fords);
    if (!ENGINE.on) return true;
    document.getElementById('loading').hidden = false;
    document.getElementById('loadingLabel').textContent = 'Checking that everything can be reached and is fair...';
    await nextFrame();
    ENGINE.report = validateWorld();
    ENGINE.fairness = fairnessScore();
    document.getElementById('loading').hidden = true;
    tries.push({ attempt, stuck: ENGINE.report.stuck, score: ENGINE.fairness.score });
    return !ENGINE.report.stuck && ENGINE.fairness.score >= FAIR_MIN;
  };
  let good = false;
  for (let attempt = 0; attempt < 4 && !good; attempt++) good = await make(attempt);
  if (!good && base !== null) {
    const best = [...tries].sort((a, b) => (a.stuck - b.stuck) || (b.score - a.score))[0];
    if (best !== tries.at(-1)) await make(best.attempt);       // none was good enough: build the best of them again
  }
  ENGINE.tries = tries;
  const starts = chooseStarts(setup.seats);
  setup.seats.forEach((seat, i) => {
    const [colour, value] = COLOURS[i];
    players.push(makePlayer(seat.name || colour, value, seat.team));
    Object.assign(players[i], { conn: seat.conn, token: seat.token, friend: Boolean(seat.conn), ai: seat.ai ?? null });
  });
  brains = players.filter(p => p.ai).map(p => makeBrain(p, p.ai));
  me = players[0];
  setup.seats.forEach((seat, i) => {
    const player = players[i], start = starts.get(seat);
    placeBuilding('townCenter', start.x, start.z, undefined, player, i ? '' : picked.townCenter).progress = 1;
    for (let v = 0; v < VILLAGER_COUNT; v++) {
      spawn('villager', start.x + (v - (VILLAGER_COUNT - 1) / 2) * 1.6, start.z + TC_SIZE / 2 + 3, player);
    }
    spawn('discoverer', start.x, start.z + TC_SIZE / 2 + 4.6, player);
    // A test town can be given a few defenders, so there is something to fight
    if (i && setup.guards && !seat.conn && !seat.ai) {
      placeBuilding('tower', ...nearStart(start, 0, -11), undefined, player).progress = 1;
      for (let g = 0; g < 5; g++) spawn(g < 3 ? 'soldier' : 'archer', ...nearStart(start, -5 + g * 2.2, -16), player);
    }
  });
  trimGiants([...starts.values()]);
  startCarts();
  started = true;
  fogged = setup.fog;
  navGrids = {};
  issue({ type: 'unlimited', on: setup.unlimited });
  enterGame();
  if (ENGINE.on) showMessage(`Engine map ${HEART < 200 ? 'small' : HEART < 400 ? 'medium' : 'big'}, seed: ${setup.seedText || setup.seed}`);
  sendStart();
  starting = false;
}

function enterGame() {
  started = true;
  stayAwake();
  if (swift) showMessage('Swift game: everything 70% cheaper and faster');
  else if (winter) showMessage('Winter map');
  document.getElementById('who').textContent = me.name;
  document.getElementById('lobby').hidden = true;
  paintMapLand();
  minimap.hidden = false;
  goHome();
}

// ---------- Start screen and lobby ----------
// role: 'host' runs the lobby, 'guest' is looking at someone else's, 'alone' has no friends
const lobby = { role: 'alone', teams: 0, seats: [], you: 0 };      // teams 0 means everyone for themselves
const field = id => document.getElementById(id);
const defaultTeam = i => lobby.teams ? i % lobby.teams + 1 : i + 1;

function showScreen(name) {
  for (const screen of document.querySelectorAll('#lobby [data-screen]')) screen.hidden = screen.dataset.screen !== name;
}

function openLobby(role) {
  lobby.role = role;
  lobby.teams = 0;
  lobby.you = 0;
  lobby.seats = role === 'guest' ? [] : [{ name: field('hostName').value, team: 1 }];
  field('teams').value = '0';
  field('lobbyTitle').textContent = { host: 'Your game', guest: 'Friend\u2019s game', alone: 'Play alone' }[role];
  field('code').hidden = role !== 'host';
  field('hostName').parentElement.hidden = role === 'guest';
  for (const item of document.querySelectorAll('#lobby .hostOnly')) item.hidden = role === 'guest';
  field('teams').disabled = role === 'guest';
  field('waiting').hidden = role !== 'guest';
  showScreen('lobby');
  drawSeats();
}

function drawSeats() {
  field('seats').replaceChildren(...lobby.seats.map((seat, i) => {
    const row = document.createElement('div');
    const swatch = document.createElement('i');
    swatch.style.background = `#${COLOURS[i][1].toString(16).padStart(6, '0')}`;
    const name = document.createElement('span');
    const mine = i === lobby.you;
    const friend = seat.friend || seat.conn;
    const who = i === 0 ? (mine ? (lobby.role === 'alone' ? 'you' : 'you (host)') : (seat.name ? `${seat.name} (host)` : 'host'))
      : mine ? 'you' : friend ? seat.name || 'friend' : seat.ai ? `computer (${seat.ai})` : 'test town';
    name.textContent = `${COLOURS[i][0]}: ${who}`;
    row.append(swatch, name);
    if (lobby.teams) {
      const side = document.createElement('select');
      for (let team = 1; team <= lobby.teams; team++) side.add(new Option(`Team ${team}`, team));
      side.value = seat.team;
      side.disabled = lobby.role === 'guest' && !mine;
      side.addEventListener('change', () => {
        seat.team = Number(side.value);
        if (lobby.role === 'guest') deliver(net.host, { t: 'team', team: seat.team });
        else { checkSeats(); sendLobby(); }
      });
      row.append(side);
    }
    if (i && lobby.role !== 'guest') {
      const remove = document.createElement('button');
      remove.textContent = friend ? 'Kick' : 'Remove';
      remove.addEventListener('click', () => {
        lobby.seats.splice(lobby.seats.indexOf(seat), 1);
        if (seat.conn) refuse(seat.conn, 'The host removed you from the game');
        drawSeats();
      });
      row.append(remove);
    }
    return row;
  }));
  field('addSeat').disabled = field('addComputer').disabled = lobby.seats.length >= COLOURS.length;
  if (lobby.role !== 'guest') {
    checkSeats();
    sendLobby();
  }
}

// A game with others needs at least two sides
function checkSeats() {
  const oneSide = lobby.teams && lobby.seats.length > 1 && new Set(lobby.seats.map(s => s.team)).size < 2;
  field('start').disabled = Boolean(oneSide);
  field('warning').textContent = oneSide ? 'Put at least one town on another team' : '';
}

field('host').addEventListener('click', () => { openLobby('host'); hostOnline(); });
field('alone').addEventListener('click', () => openLobby('alone'));
field('join').addEventListener('click', () => { field('joinStatus').textContent = ''; showScreen('join'); });
for (const button of document.querySelectorAll('#lobby .back')) {
  button.addEventListener('click', () => { goOffline(); showScreen('menu'); });
}
field('hostName').addEventListener('input', () => {
  if (lobby.seats[0]) lobby.seats[0].name = field('hostName').value;
  sendLobby();
});
field('teams').addEventListener('change', () => {
  lobby.teams = Number(field('teams').value);
  lobby.seats.forEach((seat, i) => { seat.team = defaultTeam(i); });
  drawSeats();
});
field('addComputer').addEventListener('click', () => {
  lobby.seats.push({ name: 'Computer', team: defaultTeam(lobby.seats.length), ai: field('computerLevel').value });
  drawSeats();
});
field('addSeat').addEventListener('click', () => {
  lobby.seats.push({ name: '', team: defaultTeam(lobby.seats.length) });
  drawSeats();
});
// The map list holds the classic maps and the engine's (small, medium, big), which are made from a seed
function mapChoice() {
  const [kind, size] = [...field('optSize').value.match(/^(e?)(\d+)$/)].slice(1);
  const typed = field('optSeed').value.trim();
  const seed = kind ? (typed ? [...typed].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) : Math.floor(Math.random() * 4e9)) : null;
  return { seedText: typed, engine: Boolean(kind), size: Number(size), layout: kind ? (Number(size) >= 320 ? Number(size) : 0) : (Number(size) === BIG_MAP ? BIG_MAP : 0), seed };
}
field('start').addEventListener('click', () => startGame({
  seats: lobby.seats.map((seat, i) => ({ name: (seat.name ?? '').trim(), conn: seat.conn, token: seat.token, ai: seat.ai ?? null, team: lobby.teams ? seat.team : i + 1 })),
  unlimited: field('optUnlimited').checked, swift: field('optSwift').checked, winter: field('optWinter').checked, seasons: field('optSeasons').checked, fords: field('optFords').checked, guards: field('optGuards').checked,
  fog: field('optFog').checked, ...mapChoice(), land: field('optLand').checked,
}));
field('connect').addEventListener('click', () => joinOnline(field('joinName').value, field('joinCode').value));

