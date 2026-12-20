'use strict';
// ---------- The computer player ----------
let brains = [];
const makeBrain = (player, level) => ({ player, level: AI_LEVELS[level] ?? AI_LEVELS.normal, clock: 1 + Math.random(), time: 0,
  known: new Map(), skip: {}, seenFoes: [], waves: 0, attacking: false, sent: 0, scoutAt: 150 * waitLeft(), horses: false, raids: 0, raid: null, scoutTarget: 0, scout: null, heroClock: 8, orderClock: 0 });

const idleVillager = v => !v.gather && !v.farm && !v.job && !v.board && !v.target && !v.path.length && !v.working && !v.queue?.length && !v.chart;

function updateAI(dt) {
  for (const brain of brains) {
    brain.time += dt;
    if ((brain.clock -= dt) > 0) continue;
    brain.clock = brain.level.tick;
    if (!brain.player.out) try { think(brain); } catch (error) { console.error('computer player', error); }
  }
}

function think(brain) {
  const P = brain.player, level = brain.level, send = command => execute(P, command);
  const mine = units.filter(u => u.owner === P);
  const villagers = mine.filter(u => u.type === 'villager');
  const army = mine.filter(u => MILITARY.includes(u.type) || u.type === 'giant');
  const built = type => buildings.filter(b => b.owner === P && b.type === type && b.progress >= 1);
  const planned = type => buildings.filter(b => b.owner === P && b.type === type);
  const centre = built('townCenter')[0];
  if (!centre) return;
  const rich = cost => affords(cost, P) && Object.keys(cost).every(kind => P.stock[kind] - cost[kind] >= level.reserve * (kind === 'wood' ? 1 : 0));

  // What it can see of the enemy: buildings and soldiers, remembered by their last place
  for (const b of buildings) {
    if (b.owner.team !== P.team && teamSees(P.team, b.x, b.z)) brain.known.set(b.id, b);
  }
  for (const [id, b] of brain.known) if (!buildings.includes(b)) brain.known.delete(id);
  const foes = units.filter(u => u.owner.team !== P.team && (u.damage || u.type === 'mortar') && teamSees(P.team, u.group.position.x, u.group.position.z));
  brain.horses ||= foes.some(f => GROUPS.horse.includes(f.type) && f.type !== 'scout');

  // the map's own things
  const from = p => (a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
  const deer = bears.filter(b => b.deer && Math.hypot(b.group.position.x - centre.x, b.group.position.z - centre.z) < 45)
    .sort((a, b) => Math.hypot(a.group.position.x - centre.x, a.group.position.z - centre.z) - Math.hypot(b.group.position.x - centre.x, b.group.position.z - centre.z));
  const iron = nodes.filter(n => n.kind === 'metal' && Math.hypot(n.x - centre.x, n.z - centre.z) < 90).sort(from(centre));

  // the sleeping giant: once he can be paid for, ten places are kept free for him
  const known = site => opened(site.x, site.z, P.team) && Math.hypot(site.x - centre.x, site.z - centre.z) < HEART;
  const sleeper = sites.filter(s => s.kind === 'giant' && !s.done && known(s)).sort(from(centre))[0];
  const fed = sleeper && P.stock.food >= GIANT_COST.food + 100;

  // ---- Houses first, so that there is always room
  const used = popUsed(P), cap = popCap(P);
  const builders = n => villagers.filter(v => idleVillager(v) || v.gather?.kind === 'wood').slice(0, n).map(v => v.id);
  const spotFor = (kind, around, lo, hi, tries = 80) => {
    for (let t = 0; t < tries; t++) {
      const angle = Math.random() * Math.PI * 2, d = lo + Math.random() * (hi - lo);
      const x = Math.round(around.x + Math.cos(angle) * d), z = Math.round(around.z + Math.sin(angle) * d);
      if (onMap(x, z) && opened(x, z, P.team) && canPlace(kind, x, z, P)) return { x, z };
    }
    return null;
  };
  const construct = (kind, around, lo, hi, workers = 2) => {
    if (!unlocked(kind, P) || !rich(COSTS[kind])) return false;
    const who = builders(workers), spot = who.length && spotFor(kind, around, lo, hi);
    if (!spot) return false;
    send({ type: 'place', kind, x: spot.x, z: spot.z, builders: who });
    return true;
  };

  const roomy = cap < POP_MAX && used >= cap - Math.max(3, Math.round(villagers.length / 6));
  const housesBuilding = planned('house').filter(b => b.progress < 1).length;
  if (roomy && housesBuilding < 2 && construct('house', centre, 8, 24, 1)) return;

  // ---- The order things are built in
  const count = type => planned(type).length;
  const want = [
    ['lumberCamp', 1, () => villagers.length >= 8 && nodes.some(n => n.kind === 'wood' && Math.hypot(n.x - centre.x, n.z - centre.z) > 18 && Math.hypot(n.x - centre.x, n.z - centre.z) < 50)],
    ['mill', 1, () => villagers.length >= 7],
    ['huntingLodge', 1, () => P.age >= 2 && villagers.length >= 16 && deer.length >= 3],
    ['barracks', 1, () => villagers.length >= 10],
    ['miningCamp', 1, () => villagers.length >= 14 && nodes.some(n => n.kind === 'gold' && Math.hypot(n.x - centre.x, n.z - centre.z) < 70)],
    ['mill', 2, () => villagers.length >= 12],
    ['stable', 1, () => P.age >= 3 && army.length >= 6],
    ['cottonFarm', 1, () => P.age >= 2 && villagers.length >= 18],
    ['barracks', 2, () => villagers.length >= 24 && army.length >= 8],
    ['blacksmith', 1, () => P.age >= 3 && villagers.length >= 20],
    ['tower', 2, () => P.age >= 2 && villagers.length >= 20],
    ['miningCamp', 2, () => P.age >= 3 && villagers.length >= 20 && iron.length > 0],   // the second one is for iron
    ['library', 1, () => P.age >= 3 && army.length >= 8],
    ['workshop', 1, () => P.age >= 4 && army.length >= (TRAINS.workshop.includes('mortar') ? 9 : 14)],      // the mortar is worth having sooner
    ['mill', 3, () => villagers.length >= 20],
    ['cottonFarm', 2, () => P.age >= 2 && villagers.length >= 32],
    ['barracks', 3, () => villagers.length >= 36 && P.age >= 3],
  ];
  for (const [kind, number, ready] of want) {
    if (count(kind) >= number || (brain.skip[kind] ?? 0) > brain.time || !ready() || !unlocked(kind, P)) continue;
    if (TRAINS[kind] && !TRAINS[kind].length) continue;          // nothing can be made there just now
    const near = kind === 'lumberCamp' ? nodes.filter(n => n.kind === 'wood').sort((a, b) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z)).find(n => Math.hypot(n.x - centre.x, n.z - centre.z) > 14) ?? centre
      : kind === 'huntingLodge' ? deer[0].group.position            // beside the herd, so the meat has no way to go
      : kind === 'miningCamp' ? (count(kind) ? iron[0] : nodes.filter(n => n.kind === 'gold').sort(from(centre))[0]) ?? centre : centre;
    const far = near === centre ? [14, 34] : [4, 9];
    if (!rich(COSTS[kind])) break;               // wait for money rather than build something later in the list first
    if (construct(kind, near, far[0], far[1], kind === 'mill' ? 3 : 2)) break;
    brain.skip[kind] = brain.time + 40;          // no room or no builder just now: try the next thing
  }

  // ---- Ages: moving on needs people at work and food in hand
  const next = AGES[P.age];
  if (next && P.advancing === null && villagers.length >= 10 + P.age * 5 && army.length >= 3 * (P.age - 1) && affords(next.cost, P)) send({ type: 'action', building: centre.id, name: 'advance' });

  // while saving for the next age, nothing is bought that would eat into what that age costs
  const ready = next && P.advancing === null && villagers.length >= 10 + P.age * 5 && army.length >= 3 * (P.age - 1);
  const saving = Boolean(ready && !affords(next.cost, P));
  const spare = item => !saving || Object.entries(COSTS[item]).every(([k, v]) => !next.cost[k] || P.stock[k] - v >= next.cost[k]);

  // ---- Upgrades from the blacksmith, one at a time when there is plenty
  const smith = built('blacksmith')[0];
  if (smith && army.length >= 8) {
    const wanted = ['soldierWeapon', 'archerWeapon', 'soldierArmour', 'archerArmour', 'tools', 'horsemanWeapon', 'horsemanArmour', 'horseArcherWeapon', 'horseArcherArmour', 'cannonWeapon'];
    const name = wanted.find(n => !P.upgrades.has(n) && unlocked(n, P) && (!UPGRADES[n].needs || P.upgrades.has(UPGRADES[n].needs)));
    if (name && spare(name) && Object.entries(COSTS[name]).every(([k, v]) => P.stock[k] >= v + 100)) send({ type: 'action', building: smith.id, name });
  }

  const library = built('library')[0];
  if (library) {
    const tech = ['libCarry', 'libDrill', 'libHunting', 'libScholars', 'libMaps'].find(n => !P.upgrades.has(n) && unlocked(n, P));
    if (tech && spare(tech) && Object.entries(COSTS[tech]).every(([k, v]) => P.stock[k] >= v + 100)) send({ type: 'action', building: library.id, name: tech });
  }
  // a crate from home of whatever is shortest, when the XP is there
  const crate = Object.entries(SHIPMENTS).filter(([name, { kind }]) => P.stock.xp >= COSTS[name].xp && (kind !== 'metal' || P.age >= 3))
    .sort((a, b) => P.stock[a[1].kind] - P.stock[b[1].kind])[0];
  if (crate) send({ type: 'action', building: centre.id, name: crate[0] });
  // and hands to unpack what has arrived
  const waiting = nodes.find(n => n.crate && Math.hypot(n.x - centre.x, n.z - centre.z) < 30 && !villagers.some(v => v.gather === n));
  if (waiting) {
    const hands = villagers.filter(v => !v.job && !v.target && !v.board && !v.cargo?.amount).slice(0, 3).map(v => v.id);
    if (hands.length) send({ type: 'order', units: hands, source: waiting.id, x: waiting.x, z: waiting.z });
  }

  // ---- People: more villagers while there is room
  const target = level.villagers;
  const queued = built('townCenter').reduce((n, b) => n + b.queue.length, 0);
  for (const hall of built('townCenter')) if (!saving && villagers.length + queued < target && hall.queue.length < 2) send({ type: 'train', building: hall.id, unit: 'villager' });

  const scouts = mine.filter(u => u.type === 'scout');
  const coming = type => army.filter(u => u.type === type).length + buildings.reduce((n, b) => n + (b.owner === P ? b.queue.filter(t => t === type).length : 0), 0);
  if (!scouts.length && !coming('scout') && villagers.length >= 10 && !saving && rich(COSTS.scout)) send({ type: 'train', building: centre.id, unit: 'scout' });

  // ---- Soldiers once the economy is moving
  if (villagers.length >= Math.min(10, target * 0.5)) {
    // whichever kind the army is shortest of, among those it may train and can pay for
    const keep = fed ? popCost('giant') : 0;
    const shortest = wanted => wanted.filter(([type]) => unlocked(type, P) && affords(COSTS[type], P) && spare(type) && popUsed(P) + popCost(type) <= popCap(P) - keep)
      .sort((a, b) => coming(a[0]) / a[1] - coming(b[0]) / b[1])[0]?.[0];
    for (const b of built('barracks')) {
      if (b.queue.length >= 2) continue;
      const unit = shortest([['soldier', 3], ['archer', 3], ['halberdier', brain.horses ? 2.5 : 1], ['musketeer', 3]]);
      if (unit) send({ type: 'train', building: b.id, unit });
    }
    for (const b of built('stable')) {
      const unit = b.queue.length < 1 && shortest([['horseman', 2], ['horseArcher', 2], ['knight', 3]]);
      if (unit) send({ type: 'train', building: b.id, unit });
    }
    // with a mortar on offer it keeps two of those, and fills up with cannons, now and then a long one
    const mortars = mine.filter(u => u.type === 'mortar').length;
    const gun = () => !TRAINS.workshop.includes('mortar') ? (Math.random() < 0.6 ? 'cannon' : 'ram')
      : mortars < 2 ? 'mortar' : Math.random() < 0.65 ? 'cannon' : 'culverin';
    for (const b of built('workshop')) if (b.queue.length < 1 && P.stock.gold > 350 && P.stock.metal > 450) send({ type: 'train', building: b.id, unit: gun() });
  }

  // ---- Putting villagers to work: wood, food from mills, gold
  // deer near a hunting lodge are worth the arrows; further off they cost more than the meat is worth
  const lodge = built('huntingLodge')[0];
  const quarry = lodge ? deer.filter(d => Math.hypot(d.group.position.x - lodge.x, d.group.position.z - lodge.z) < 22) : [];
  const mined = P.age >= 3 && iron.length > 0;        // from the Castle age there is a use for iron
  const roles = { wood: 0, food: 0, gold: 0, metal: 0 };
  const roleOf = v => v.gather?.kind ?? (v.farm ? (v.farm.type === 'mill' ? 'food' : 'gold') : v.target?.deer ? 'food' : null);
  for (const v of villagers) {
    const kind = roleOf(v);
    if (kind in roles) roles[kind]++;
  }
  let hunters = villagers.filter(v => v.target?.deer).length;
  const share = mined ? { wood: 0.3, food: 0.4, gold: 0.2, metal: 0.1 } : { wood: 0.33, food: 0.42, gold: 0.25, metal: 0 };
  const mills = built('mill'), cotton = built('cottonFarm');
  const workable = { wood: true, food: mills.length > 0 || quarry.length > 0 || nodes.some(n => n.kind === 'food' && !n.fish), gold: nodes.some(n => n.kind === 'gold') || cotton.length > 0, metal: mined };
  const total = Math.max(1, villagers.length);
  const nearest = (kind, from) => nodes.filter(n => n.kind === kind && !n.fish).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
  const assign = (v, need) => {
    let sent = false;
    if (need === 'metal') {
      const ore = nearest('metal', built('miningCamp')[1] ?? centre);
      if (ore) { send({ type: 'order', units: [v.id], source: ore.id, x: ore.x, z: ore.z }); sent = true; }
    } else if (need === 'food' && hunters < 2 && quarry.length) {        // a couple hunt; the meat is carried in after
      const { x, z } = quarry[0].group.position;
      send({ type: 'order', units: [v.id], prey: quarry[0].id, x, z });
      hunters++;
      sent = true;
    } else if (need === 'food') {
      const mill = mills.find(m => units.filter(u => u.farm === m).length < COTTON_WORKERS);
      if (mill) { send({ type: 'order', units: [v.id], cotton: mill.id, x: mill.x, z: mill.z }); sent = true; }
      else { const berries = nearest('food', centre); if (berries) { send({ type: 'order', units: [v.id], source: berries.id, x: berries.x, z: berries.z }); sent = true; } }
    } else if (need === 'gold') {
      const farm = cotton.find(m => units.filter(u => u.farm === m).length < COTTON_WORKERS);
      if (farm) { send({ type: 'order', units: [v.id], cotton: farm.id, x: farm.x, z: farm.z }); sent = true; }
      else { const ore = nearest('gold', centre); if (ore) { send({ type: 'order', units: [v.id], source: ore.id, x: ore.x, z: ore.z }); sent = true; } }
    }
    if (!sent) {
      const camp = built('lumberCamp')[0] ?? centre;
      const tree = nearest('wood', camp);
      if (tree) send({ type: 'order', units: [v.id], source: tree.id, x: tree.x, z: tree.z });
    }
    roles[need]++;
  };
  const lack = k => roles[k] / total - share[k] + (P.stock[k] < 150 ? -0.3 : P.stock[k] > Math.max(700, next?.cost[k] ?? 0) ? 0.3 : 0);       // whatever is short gets the next worker
  const neediest = () => Object.keys(roles).filter(k => workable[k]).sort((a, b) => lack(a) - lack(b))[0] ?? 'wood';
  for (const v of villagers.filter(idleVillager)) assign(v, neediest());
  // and now and then one worker moves from what is piling up to what has run out
  const poor = Object.keys(roles).find(k => workable[k] && P.stock[k] < 100), surplus = Object.keys(roles).find(k => P.stock[k] > Math.max(600, next?.cost[k] ?? 0) && roles[k] > 3);
  if (poor && surplus && poor !== surplus) {
    const mover = villagers.find(v => roleOf(v) === surplus && !v.cargo?.amount);
    if (mover) { roles[surplus]--; assign(mover, poor); }
  }

  // ---- The Discoverer: ruins, relics, trading posts, the sleeping giant, and new land
  const hero = mine.find(u => u.type === 'discoverer');
  if (hero && (brain.heroClock -= brain.level.tick) <= 0) {
    brain.heroClock = 6;
    const at = hero.group.position;
    const near = (site, reach) => Math.hypot(site.x - at.x, site.z - at.z) <= reach;
    const walk = (x, z) => send({ type: 'order', units: [hero.id], x, z });
    const carrying = sites.some(s => s.kind === 'relic' && !s.done && s.built && near(s, 1.5));
    // nothing moves while another side's Discoverer stands there too, or the owner's people guard it
    const blocked = s => units.some(u => u.owner.team !== P.team && u.type === 'discoverer' && Math.hypot(u.group.position.x - s.x, u.group.position.z - s.z) <= SITE_REACH) ||
      Boolean(s.owner) && units.some(u => u.owner.team === s.owner.team && s.owner.team !== P.team && Math.hypot(u.group.position.x - s.x, u.group.position.z - s.z) <= GUARD_REACH);
    const waiting = sites.some(s => s.progress > 0 && near(s, SITE_REACH) && !blocked(s));      // standing by something, counting
    if (carrying) walk(centre.x, centre.z + centre.half + 1.5);
    else if (!hero.chart && !hero.buildPost && !hero.path.length && !waiting) {
      const find = test => sites.filter(s => known(s) && test(s)).sort(from(centre))[0];
      const giant = fed && popUsed(P) + popCost('giant') <= popCap(P) && sleeper;
      const plot = find(s => s.kind === 'post' && !s.built);
      const relic = find(s => s.kind === 'relic' && !s.done && !s.built);
      const theirs = find(s => s.kind === 'post' && s.built && s.owner && s.owner.team !== P.team && !blocked(s));
      const ruin = find(s => s.kind === 'ruin' && !s.done && s.manned && !guardsOf(s.id).length);
      if (giant && wakerFor(P, [hero])) send({ type: 'feed', units: [hero.id] });
      else if (giant) walk(giant.x + 4, giant.z + 2);
      else if (plot && affords(POST_COST, P)) send({ type: 'post', site: plot.id, units: [hero.id] });
      else if (relic) walk(relic.x, relic.z);
      else if (ruin) walk(ruin.x + 3, ruin.z + 2);
      else if (theirs) walk(theirs.x + 3, theirs.z + 3);
      else {
        for (let t = 0; t < 12; t++) {            // a dark square next to the land already open
          const angle = Math.random() * Math.PI * 2, d = HEART / 2 + CHART * (0.5 + Math.random());
          const x = Math.cos(angle) * d, z = Math.sin(angle) * d;
          if (!onMap(x, z) || opened(x, z, P.team)) continue;
          send({ type: 'order', units: [hero.id], x, z, survey: true, seen: false });
          break;
        }
      }
    }
  }

  // ---- A scout goes to look at where the other towns probably are
  if (scouts[0]) brain.scout = scouts[0];              // a real scout keeps going round
  else if (!brain.scout || !units.includes(brain.scout) || brain.scout.type === 'scout') {
    brain.scout = null;
    if (brain.time > brain.scoutAt && !brain.known.size) {
      brain.scout = army.find(u => u.type === 'horseman' || u.type === 'horseArcher') ?? army.find(u => u.type === 'soldier');
      brain.scoutAt = brain.time + 60;
    }
  }
  if (brain.scout && !brain.scout.path.length) {
    const others = STARTS.filter(st => Math.hypot(st.x - centre.x, st.z - centre.z) > 30)
      .sort((a, b) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z));
    const goal = others[brain.scoutTarget++ % others.length];
    if (goal) send({ type: 'order', units: [brain.scout.id], x: goal.x + 12, z: goal.z + 12 });
  }

  // ---- Soldiers: defend first, then attack in waves
  const fighters = army.filter(u => u !== brain.scout && !u.water);
  const home = fighters.filter(u => u.type !== 'mortar');       // mortars are told what to do on their own
  const lobbers = fighters.filter(u => u.type === 'mortar');
  const threat = foes.find(f => buildings.some(b => b.owner === P && Math.hypot(b.x - f.group.position.x, b.z - f.group.position.z) < (f.type === 'mortar' ? 36 : 28)));       // a mortar shells from further off
  brain.orderClock -= brain.level.tick;
  if (threat) {
    if (brain.orderClock <= 0 && home.length) {
      brain.orderClock = 6;
      send({ type: 'order', march: true, units: home.map(u => u.id), x: threat.group.position.x, z: threat.group.position.z });
    }
    return;
  }
  const strength = home.reduce((n, u) => n + popCost(u.type), 0);
  // before each wave the army clears the guardians off one ruin, for the Discoverer to open
  const need = level.wave + brain.waves * level.grow;
  if (brain.raid && (!guardsOf(brain.raid.id).length || brain.time > brain.raid.until)) { brain.raid = null; brain.raids++; }
  if (!brain.attacking && !brain.raid && brain.raids <= brain.waves && strength >= 8) {
    const ruin = sites.filter(s => s.kind === 'ruin' && !s.done && known(s) && guardsOf(s.id).length &&
      Math.hypot(s.x - centre.x, s.z - centre.z) < 190).sort(from(centre))[0];
    if (ruin) brain.raid = { id: ruin.id, until: brain.time + 120 * waitLeft() + 40 };
  }
  if (brain.raid && !brain.attacking) {
    if (brain.orderClock <= 0) {
      brain.orderClock = 7;
      const guard = guardsOf(brain.raid.id)[0];
      send({ type: 'order', units: home.map(u => u.id), prey: guard.id, x: guard.group.position.x, z: guard.group.position.z });
    }
    return;
  }
  if (!brain.attacking && brain.time > level.first * waitLeft() && strength >= need) { brain.attacking = true; brain.sent = strength; brain.waves++; brain.orderClock = 0; }
  if (brain.attacking) {
    if (strength < brain.sent * 0.3) {                        // it has lost most of them: back home
      brain.attacking = false;
      send({ type: 'order', units: fighters.map(u => u.id), x: centre.x + 8, z: centre.z + 10 });
      return;
    }
    if (brain.orderClock > 0) return;
    brain.orderClock = 7;
    const goals = [...brain.known.values()].sort((a, b) => Math.hypot(a.x - centre.x, a.z - centre.z) - Math.hypot(b.x - centre.x, b.z - centre.z));
    const goal = goals[0];
    // Mortars walk, and alone they never arrive: those with the army march in its midst until the goal is
    // nearly in range. Then, like any that are coming up behind, they are told to shell it.
    const middle = axis => home.reduce((n, u) => n + u.group.position[axis], 0) / home.length;
    const escorted = goal && home.length ? lobbers.filter(u => Math.hypot(u.group.position.x - middle('x'), u.group.position.z - middle('z')) < 30 &&
      Math.hypot(u.group.position.x - goal.x, u.group.position.z - goal.z) > 40) : [];
    const ids = [...home, ...escorted].map(u => u.id);
    const heavy = lobbers.filter(u => !escorted.includes(u) && !u.fighting && !(u.target && u.target === goal)).map(u => u.id);
    if (goal && heavy.length) send({ type: 'order', units: heavy, target: goal.id, x: goal.x, z: goal.z });
    if (goal) {
      const near = home.filter(u => Math.hypot(u.group.position.x - goal.x, u.group.position.z - goal.z) < 26).length > home.length * 0.5;
      if (near) send({ type: 'order', units: ids, target: goal.id, x: goal.x, z: goal.z });
      else send({ type: 'order', march: true, units: ids, x: goal.x, z: goal.z });
    } else {                                                  // nothing found yet: march towards the nearest unseen town
      const guess = STARTS.filter(st => Math.hypot(st.x - centre.x, st.z - centre.z) > 30)[brain.scoutTarget++ % Math.max(1, STARTS.length - 1)];
      if (guess) send({ type: 'order', march: true, units: ids, x: guess.x, z: guess.z });
    }
  } else if (home.length && brain.orderClock <= 0) {          // wait together in front of the town
    brain.orderClock = 20;
    const idle = fighters.filter(u => !u.path.length && !u.target && Math.hypot(u.group.position.x - centre.x, u.group.position.z - centre.z) > 40);
    if (idle.length) send({ type: 'order', units: idle.map(u => u.id), x: centre.x + 6, z: centre.z + 12 });
  }
}

