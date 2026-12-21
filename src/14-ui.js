'use strict';
// ---------- Unit stats panel ----------
const statsPanel = document.getElementById('stats');
const BUILDING_NAMES = { fortress: 'Fortress', townCenter: 'Town center', house: 'House', mill: 'Mill',
  barracks: 'Barracks', dock: 'Dock', wall: 'Wall', gate: 'Gate',
  lumberCamp: 'Lumber camp', miningCamp: 'Mining camp', mine: 'Mine', market: 'Market', cottonFarm: 'Cotton farm', bridge: 'Bridge', stable: 'Stable',
  workshop: 'Siege workshop', blacksmith: 'Blacksmith', tower: 'Watchtower', healer: "Healer's hut", lighthouse: 'Lighthouse', outpost: 'Outpost', huntingLodge: 'Hunting lodge', library: 'Library' };
const BUILDING_NOTES = { fortress: 'Looses volleys of arrows; people can shelter inside, and more of them means more arrows', lumberCamp: 'Villagers drop wood here', miningCamp: 'Villagers drop gold and metal here', mine: 'Send villagers inside to dig gold and iron; uses wood',
  market: `Sells 100 for ${SALE_GOLD} gold`, tower: 'Shoots bears that come close',
  huntingLodge: 'Hunters drop meat here: +25% food', library: 'Research that helps everyone',
  healer: 'Heals units nearby', lighthouse: 'Only by the water. Sees far; twice the area from a hill, two and a half times over water', outpost: 'Sees far; twice the area from a hill' };
const TITLES = { giant: 'War giant', discoverer: 'Discoverer', culverin: 'Long cannon', mortar: 'Mortar', ram: 'Battering ram', villager: 'Villager', soldier: 'Soldier', archer: 'Archer', boat: 'Fishing boat', warboat: 'War boat',
  horseman: 'Horseman', horseArcher: 'Horse archer', cannon: 'Cannon', knight: 'Knight', musketeer: 'Musketeer', scout: 'Scout', bear: 'Bear', halberdier: 'Halberdier' };

function activity(v) {
  if (v.shift > 0) return v.hitched ? 'Hitching the horses' : 'Setting up to fire';
  if (v.board) return 'Going inside';
  if (v.farm && !v.target) return WORKPLACES[v.farm.type]?.[v.path.length ? 'going' : 'doing'];
  if (v.target) return v.target.half ? 'Battering' : v.target.deer ? 'Hunting' : 'Fighting';
  if (v.gather) {
    if (v.gather.fish) return 'Fishing';
    if (v.gather.meat) return 'Butchering a deer';
    if (v.gather.crate) return 'Unpacking a crate';
    return { wood: 'Chopping wood', gold: 'Mining gold', metal: 'Mining metal', food: 'Picking berries' }[v.gather.kind];
  }
  if (v.job) return 'Building';
  return v.path.length ? (v.water ? 'Sailing' : 'Walking') : 'Idle';
}

const fmt = n => (Math.round(n * 100) / 100).toString();

// The top bar: what you have, how many villagers work on each, what comes in each second, and the population
function showEconomy() {
  if (!started || lab) return;
  const mine = everyone().filter(u => u.owner === me);
  const villagers = mine.filter(u => u.type === 'villager');
  const tools = me.upgrades.has('tools') ? UPGRADE : 1;
  const per = { wood: 0, food: 0, gold: 0, metal: 0 }, workers = { wood: 0, food: 0, gold: 0, metal: 0 };
  let busy = 0, woodUse = 0;
  for (const v of villagers) {
    if (v.gather) { const k = v.gather.kind ?? v.cargo.kind; if (k in per) { per[k] += GATHER_RATE * gatherPace() * tools; workers[k]++; busy++; } }
    else if (v.farm) { const k = WORKPLACES[v.farm.type]?.kind; if (k) { workers[k]++; busy++; } }
    else if (v.job) busy++;
  }
  for (const b of buildings) {
    if (b.owner !== me || b.progress < 1) continue;
    if (b.type === 'mine' && b.passengers.length && !mineStalled(b)) {
      if (!unlimited) woodUse += b.passengers.length * mineWood(me);
      per.metal += b.passengers.length * MINE_RATE * gatherPace(); per.gold += b.passengers.length * MINE_RATE * gatherPace() / 2;
      workers.metal += b.passengers.length; busy += b.passengers.length;
    }
    if (WORKPLACES[b.type]) per[WORKPLACES[b.type].kind] += farmers(b).length * WORKPLACES[b.type].rate(me);
  }
  for (const kind of ['gold', 'food', 'wood', 'metal']) {
    const w = workers[kind], r = per[kind];
    const use = kind === 'wood' ? woodUse : 0;
    document.getElementById(kind + '-info').textContent = w || r || use ? `${w} \u2692 \u00b7 +${fmt(Math.round(r * 10) / 10)}${use ? ` \u2212${fmt(use)}` : ''}/s` : '';
  }
  const used = popUsed(), cap = popCap();
  document.getElementById('pop').textContent = `${used}/${cap}`;
  document.getElementById('pop').parentElement.classList.toggle('full', used >= cap);
  const idle = Math.max(0, villagers.length - busy);
  document.getElementById('pop-info').textContent = `${villagers.length} villagers \u00b7 ${idle} idle`;
  const next = AGES[me.age];
  document.getElementById('age-info').textContent = next ? `next: ${costText(next.cost)}` : '';
}
setInterval(showEconomy, 500);

let lastStats = '';
function setStatsText(text) {
  if (lastStats === 't' + text) return;
  lastStats = 't' + text;
  statsPanel.classList.remove('card');
  statsPanel.textContent = text;
}
function setStatsHtml(html) {
  if (lastStats === 'h' + html) return;
  lastStats = 'h' + html;
  statsPanel.classList.add('card');
  statsPanel.innerHTML = html;
}

let inspected = null;       // an enemy or friend's unit you clicked: shown in the card, never ordered
function updateStats() {
  let selected = selectedUnits();
  if (inspected && !units.includes(inspected) && !bears.includes(inspected)) inspected = null;
  if (!selected.length && !activeBuilding && inspected) selected = [inspected];
  statsPanel.hidden = selected.length === 0 && !activeBuilding;
  if (statsPanel.hidden) return;
  if (!selected.length) {
    const b = activeBuilding;
    const builders = units.filter(v => v.job === b).length;
    const lines = [BUILDING_NAMES[b.type]];
    if (groupBuildings.length > 1 && groupBuildings.includes(b)) {
      lines[0] = `${groupBuildings.length} ${BUILDING_NAMES[b.type].toLowerCase()}s selected`;
      lines.push(`Queued in all: ${groupBuildings.reduce((sum, g) => sum + g.queue.length, 0)}`, 'A unit goes to the shortest queue');
    }
    if (b.owner !== me) lines.push(`${b.owner.name} player (${b.owner.team === me.team ? 'ally' : 'enemy'})`);
    if (b.type === 'townCenter') lines.push(`${AGES[b.owner.age - 1].name} age (${b.owner.age} of ${AGES.length})`);
    if (b.type === 'townCenter' && b.owner === me && me.heroBack) lines.push(`Discoverer returns in ${Math.ceil(me.heroBack)}s`);
    if (b.progress < 1) lines.push(`Under construction: ${Math.floor(b.progress * 100)}%`, `Builders: ${builders}`);
    else lines.push(b.queue?.length ? `Training: ${b.queue.length} queued` : BUILDING_NOTES[b.type] ?? 'Ready');
    lines.push(`Health: ${Math.ceil(b.hp)} / ${b.maxHp}`);
    if (b.progress >= 1 && CAPACITY[b.type]) {
      lines.push(`Inside: ${b.passengers.length}${b.type === 'townCenter' ? '' : ` / ${CAPACITY[b.type]}`}`);
    }
    if (b.draw) lines.push(b.raised ? 'Raised' : 'Lowered');
    if (b.type === 'mine' && b.progress >= 1) {
      lines.push(mineStalled(b) && b.passengers.length ? 'STOPPED: no wood' : `Uses ${fmt(b.passengers.length * mineWood(b.owner))} wood per second (${fmt(mineWood(b.owner))} per villager)`);
      const dig = mineStalled(b) ? 0 : b.passengers.length * MINE_RATE * gatherPace();
      lines.push(`Digging now: ${fmt(dig)} iron + ${fmt(dig / 2)} gold per second`, `Each villager inside: ${fmt(MINE_RATE * gatherPace())} iron + ${fmt(MINE_RATE * gatherPace() / 2)} gold per second`, `Gold and metal made: ${b.made ?? 0}`);
    }
    if (WORKPLACES[b.type] && b.progress >= 1) {
      const work = WORKPLACES[b.type], each = work.rate(b.owner), name = work.kind === 'gold' ? 'gold' : 'food';
      lines.push(`Workers: ${farmers(b).length} / ${COTTON_WORKERS}`, `Making now: ${fmt(farmers(b).length * each)} ${name} per second`, `Each worker: ${fmt(each)} ${name} per second`, `${name === 'gold' ? 'Gold' : 'Food'} made: ${b.made ?? 0}`);
    }
    if (b.gate) lines.push(`Width: ${b.gate.cells.length}`);
    if (ownWall(b)) lines.push(`Picked: ${pickedWalls.length} / ${GATE_MAX} (Shift+click adds)`);
    setStatsText(lines.join('\n'));
    return;
  }

  const health = list => `${Math.ceil(list.reduce((sum, v) => sum + v.hp, 0))} / ${list.reduce((sum, v) => sum + v.maxHp, 0)}`;
  if (selected.length === 1) {
    const v = selected[0];
    const ups = MATCHUPS[v.type] ? [...MATCHUPS[v.type].rules.map(([g, f]) => [GROUP_NAMES[g], f]), ...(MATCHUPS[v.type].other !== 1 ? [['everything else', MATCHUPS[v.type].other]] : [])] : [];
    const weak = Object.keys(MATCHUPS).map(t => [t, matchup(t, v.type)]).filter(([, f]) => f > 1).map(([t, f]) => [TITLES[t], f]);
    const chip = ([name, f], kind) => `<span class="chip ${kind ?? (f > 1 ? 'up' : f < 1 ? 'down' : '')}">\u00d7${f} ${name}</span>`;
    const extra = [
      ...(v.damage && !v.water && !v.siege && v.owner === me ? [`Stance: ${STANCES[v.stance ?? 'aggressive']} (E)`] : []),
      ...(onHigh(v) ? [`High ground: hits 25% harder downhill, sees farther${v.range ? '; +10% range and damage' : ''}`] : []),
      ...(isGun(v) ? [v.hitched ? 'Hitched: fast, cannot fire (G)' : 'Ready to fire (G). Long moves hitch the horses'] : []),
      ...(v.giant ? ['Hammer hits everyone round the blow; strong against buildings'] : []),
      ...(v.splash ? ['Hits everything in a circle'] : v.type === 'culverin' ? ['Hits one target'] : v.type === 'mortar' ? ['Only hurts buildings'] : []),
      ...(v.type === 'discoverer' ? ['Hero: returns if it falls \u00b7 F builds a trading post'] : []),
      ...(v.queue?.length ? [`${v.queue.filter(b => b.progress < 1).length} more to build`] : []),
      ...(v.type === 'villager' || v.type === 'boat' ? [`Carrying: ${v.cargo.amount ? `${v.cargo.amount} ${v.cargo.kind}` : 'nothing'}`] : []),
      ...(v.type === 'warboat' ? [`Aboard: ${v.passengers.length} / ${CAPACITY.warboat}`] : []),
    ];
    const html = `<div class="uname">${v.deer ? 'Deer' : v.guard ? 'Guardian' : TITLES[v.type]}</div>` + (v.owner !== me ? `<div class="head">${v.owner ? relation(v.owner) : 'Wild'}</div>` : '') +
      `<div class="hp"><div style="width:${Math.max(0, Math.min(100, v.hp / v.maxHp * 100))}%"></div><span>${Math.ceil(v.hp)} / ${v.maxHp}</span></div>` +
      `<div class="grid"><span>${v.siege ? 'Vs buildings' : 'Attack'}<b>${v.siege ?? Math.round(v.damage * shooterBonus(v) * 10) / 10}</b></span><span>Range<b>${rangeOf(v) ?? `melee ${v.reach ?? 0.5}`}</b></span>` +
      `<span>Armor<b>${armorOf(v.type, 'melee')} / ${armorOf(v.type, 'pierce')}</b></span><span>Speed<b>${isGun(v) ? fmt(v.speed * (v.hitched ? GUN_HITCHED : GUN_PUSH)) : v.speed}</b></span></div>` +
      (ups.length ? `<div class="head">Damage multipliers</div><div class="chips">${ups.map(u => chip(u)).join('')}</div>` : '') +
      (weak.length ? `<div class="head">Weak to</div><div class="chips">${weak.map(u => chip(u, 'weak')).join('')}</div>` : '') +
      `<div class="doing">${[...extra, `Doing: ${activity(v)}`].join('<br>')}</div>`;
    setStatsHtml(html);
    return;
  }
  // A group: how many of each kind, and their health together
  // (click a kind to keep only those)
  const rows = Object.keys(TITLES).map(type => [type, selected.filter(v => v.type === type)]).filter(([, list]) => list.length);
  setStatsHtml(`<div class="uname">${selected.length} units</div>` +
    `<div class="hp"><div style="width:${Math.max(0, Math.min(100, selected.reduce((s, v) => s + v.hp, 0) / selected.reduce((s, v) => s + v.maxHp, 0) * 100))}%"></div><span>${health(selected)}</span></div>` +
    `<div class="chips">${rows.map(([type, list]) => `<span class="chip pick" data-type="${type}">${TITLES[type]} \u00d7${list.length}</span>`).join('')}</div>` +
    `<div class="head">Click a kind to pick only those</div>`);
}
statsPanel.addEventListener('click', e => {
  const type = e.target.closest?.('[data-type]')?.dataset.type;
  if (type) selectOnly(selectedUnits().filter(v => v.type === type));
});

// ---------- Build menu ----------
const menu = document.getElementById('menu');
const trainButtons = menu.querySelectorAll('[data-train]');
for (const [key, name] of Object.entries(UPGRADES).map(([key, upgrade]) => [key, upgrade.name])) {
  const button = document.createElement('button');
  button.dataset.action = key;
  button.textContent = name;
  menu.append(button);
}
for (const [key, { name }] of Object.entries(SHIPMENTS)) {
  const button = document.createElement('button');
  button.dataset.action = key;
  button.textContent = name;
  menu.append(button);
}
menu.append(menu.querySelector('[data-action="demolish"]'));   // always last
const ghost = box(1, 1, 1, 0xffffff);
ghost.material.transparent = true;
ghost.material.opacity = 0.45;
ghost.visible = false;
scene.add(ghost);
let placing = null;     // building type being placed
let wallStart = null;   // where a wall drag began
const wallGhosts = [];

// Every wall block on a straight line between two blocks
function wallLine(from, to) {
  const size = BUILDINGS.wall.size;
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.z - from.z)) / size;
  return Array.from({ length: Math.round(steps) + 1 }, (_, i) => {
    const t = steps ? i / steps : 0;
    const snap = v => Math.floor(v / size) * size + size / 2;
    return { x: snap(from.x + (to.x - from.x) * t), z: snap(from.z + (to.z - from.z) * t) };
  });
}
let mouse = null;       // last mouse position over the game

function startPlacing(type) {
  if (!(type === 'post' ? myHeroes() : selectedVillagers()).length) return;
  if (!unlocked(type)) return showMessage(needsAge(type));
  if (placing === type && DESIGNS[type]) {                    // the same key again: the next design
    const list = DESIGNS[type];
    pickDesign(type, list[(list.indexOf(designOf(type)) + 1) % list.length].key);
  }
  placing = type;
  const size = BUILDINGS[type]?.size;
  if (size) ghost.scale.set(size, 1.5, size);
  for (const button of menu.children) {
    button.classList.toggle('active', button.dataset.build === type);
  }
  showDesigns(type);
}

const designBar = document.getElementById('designs');
function showDesigns(type) {
  designBar.hidden = true;                    // the picture menu is gone; pressing the build key again still cycles the design
  return;
  const list = DESIGNS[type];
  designBar.replaceChildren(...list.map(design => {
    const button = document.createElement('button'), image = new Image(), label = document.createElement('span');
    image.src = pictureOf(type, design);
    label.textContent = design.name;
    button.append(image, label);
    button.classList.toggle('active', design === designOf(type));
    button.addEventListener('click', () => {
      button.blur();
      pickDesign(type, design.key);
      showDesigns(type);
    });
    return button;
  }));
  designBar.style.bottom = `${menu.getBoundingClientRect().height + 20}px`;
}

function cancelPlacing() {
  aiming = false;
  placing = null;
  wallStart = null;
  ghost.visible = false;
  for (const extra of wallGhosts) extra.visible = false;
  for (const button of menu.children) button.classList.remove('active');
  document.getElementById('designs').hidden = true;
}

// Grid position under the mouse
function placementSpot(e) {
  aim(e);
  const hit = raycaster.intersectObjects([catcher, ...hillMeshes])[0];
  if (!hit) return hit;
  const z = Math.round(hit.point.z);
  let x = Math.round(hit.point.x);
  // A dock snaps to the bank when the mouse is near the river
  const offset = hit.point.x - riverX(z);
  if (placing === 'dock' && Math.abs(offset) < RIVER_HALF + 8) x = dockX(Math.sign(offset) || -1, z);
  if (placing === 'bridge') {
    const rope = ropeAt(hit.point.x, hit.point.z);             // over a ravine it snaps to the way across
    if (rope) return { x: rope.x, z: rope.z };
  }
  if (placing === 'bridge' && Math.abs(hit.point.x - riverX(hit.point.z)) > RIVER_HALF + 2 && streamNear(hit.point.x, hit.point.z, 7)) {
    const across = Math.round(hit.point.x), span = streamSpanAt(across, hit.point.z);       // over a branch: north to south
    if (span) return { x: across, z: span.z };
  }
  if (placing === 'bridge') {
    // Lines up with the river rows and centres itself on the water
    const row = Math.round(hit.point.z / RIVER_BLOCK) * RIVER_BLOCK;
    const span = bridgeSpan(row);
    return { x: Math.abs(hit.point.x - span.x) < RIVER_HALF + 8 ? span.x : Math.round(hit.point.x), z: row };
  }
  if (isBarrier(placing)) {
    // Walls sit exactly on the ground squares
    const size = BUILDINGS.wall.size;
    const snap = v => Math.floor(v / size) * size + size / 2;
    return { x: snap(hit.point.x), z: snap(hit.point.z) };
  }
  if (placing === 'dock') return { x, z };
  if (placing === 'mine') {
    const fits = [];
    for (let dx = -8; dx <= 8; dx += 2) {
      for (let dz = -8; dz <= 8; dz += 2) {
        const at = { x: Math.round(hit.point.x / 2) * 2 + dx, z: Math.round(hit.point.z / 2) * 2 + dz };
        if (mineFacing(at.x, at.z)) fits.push(at);
      }
    }
    const gap = q => Math.hypot(q.x - hit.point.x, q.z - hit.point.z);
    const found = fits.sort((a, b) => gap(a) - gap(b)).find(q => canPlace('mine', q.x, q.z));
    if (found) return found;
  }
  const half = BUILDINGS[placing].size / 2;
  const edge = v => Math.round(v - half) + half;
  return { x: edge(hit.point.x), z: edge(hit.point.z) };
}

function updateGhost() {
  // Preview the whole line while dragging a wall
  for (const extra of wallGhosts) extra.visible = false;
  if (wallStart && mouse) {
    const end = placementSpot(mouse) ?? wallStart;
    wallLine(wallStart, end).forEach((spot, i) => {
      if (!wallGhosts[i]) {
        const extra = new THREE.Mesh(ghost.geometry, ghost.material.clone());
        scene.add(extra);
        wallGhosts.push(extra);
      }
      wallGhosts[i].scale.set(2, 1.5, 2);
      wallGhosts[i].position.set(spot.x, heightAt(spot.x, spot.z) + 0.75, spot.z);
      wallGhosts[i].material.color.set(canPlace('wall', spot.x, spot.z) ? 0x44ff44 : 0xff3333);
      wallGhosts[i].visible = true;
    });
    ghost.visible = false;
    return;
  }
  if (placing === 'post') {                    // the outline snaps to a free plot
    const site = mouse && plotUnder(mouse);
    ghost.visible = Boolean(site);
    if (!site) return;
    ghost.position.set(site.x, heightAt(site.x, site.z) + 0.75, site.z);
    ghost.scale.set(5.2, 1.5, 7.2);
    ghost.material.color.set(missing(COSTS.post).length ? 0xff3333 : 0x44ff44);
    return;
  }
  const spot = placing && mouse && placementSpot(mouse);
  ghost.visible = Boolean(spot);
  if (!spot) return;
  ghost.position.set(spot.x, heightAt(spot.x, spot.z) + 0.75, spot.z);
  if (placing === 'bridge') {
    const rope = ropeAt(spot.x, spot.z), long = rope ? rope.span + ROPE_ANCHOR * 2 : 0;
    if (rope) {
      ghost.position.y = rope.top + 0.6;
      ghost.scale.set(rope.axis === 'h' ? long : ROPE_WIDTH, 0.4, rope.axis === 'h' ? ROPE_WIDTH : long);
    } else if (bridgeAxis(spot.x, spot.z) === 'v') ghost.scale.set(BRIDGE_WIDTH, 0.6, streamSpanAt(spot.x, spot.z)?.length ?? 8);
    else ghost.scale.set(bridgeSpan(spot.z).length, 0.6, BRIDGE_WIDTH);
  }
  let ok = explored(spot.x, spot.z) && canPlace(placing, spot.x, spot.z) && !missing(COSTS[placing]).length;
  ghost.material.color.set(ok ? 0x44ff44 : 0xff3333);
}

menu.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  button.blur();
  if (button.dataset.snipe) startAiming();
  else if (button.dataset.feed) issue({ type: 'feed', units: selectedUnits().map(u => u.id) });
  else if (button.dataset.gun) toggleGuns();
  else if (button.dataset.train) train(button.dataset.train);
  else if (button.dataset.action) act(button.dataset.action);
  else startPlacing(button.dataset.build);
});

const myGuns = () => selectedUnits().filter(u => u.owner === me && isGun(u));
let faceUntil = 0;                          // just after setting up, a right click says which way to face
function toggleGuns() {
  const guns = myGuns();
  if (!guns.length) return;
  const on = guns.every(u => !u.hitched);
  issue({ type: 'limber', on, units: guns.map(u => u.id) });
  faceUntil = on ? 0 : performance.now() + 3000;
  if (!on) showMessage('Right-click to choose which way they face');
}

function setSelected(villager, value) {
  villager.selected = value;
  villager.ring.visible = value;
}

// Room for people: the lesser of what the houses give and 150
function popCap(player = me) {
  const houses = buildings.filter(b => b.owner === player && b.type === 'house' && b.progress >= 1).length;
  const centres = buildings.filter(b => b.owner === player && b.type === 'townCenter' && b.progress >= 1).length;
  return Math.min(POP_MAX, centres * POP_PER_CENTRE + houses * POP_PER_HOUSE + (player.age - 1) * POP_PER_AGE);
}
// Everyone alive, and everyone being trained
function popUsed(player = me) {
  let used = 0;
  for (const u of everyone()) if (u.owner === player) used += popCost(u.type);
  for (const b of buildings) if (b.owner === player) for (const type of b.queue) used += popCost(type);
  return used;
}

function updateStatus() {
  const count = selectedUnits().length;
  const builders = selectedVillagers().length;
  const total = type => everyone().filter(u => u.owner === me && u.type === type).length;
  const done = type => buildings.filter(b => b.owner === me && b.type === type && b.progress >= 1).length;
  document.getElementById('status').textContent =
    `Selected: ${count} \u00b7 Population: ${popUsed()}/${popCap()} \u00b7 Villagers: ${total('villager')} \u00b7 Soldiers: ${total('soldier') + total('halberdier')} \u00b7 Archers: ${total('archer') + total('musketeer')} \u00b7 Cavalry: ${total('horseman') + total('horseArcher') + total('knight')} \u00b7 Siege: ${total('cannon') + total('culverin') + total('ram') + total('mortar')} \u00b7 Boats: ${total('boat') + total('warboat')} \u00b7 ` +
    `Houses: ${done('house')} \u00b7 Mills: ${done('mill')} \u00b7 Barracks: ${done('barracks')} \u00b7 Bears: ${bears.filter(b => !b.guard && !b.deer).length}`;

  for (const button of menu.children) {
    const ready = activeBuilding?.progress >= 1 && activeBuilding.owner === me ? activeBuilding.type : null;
    button.hidden = button.dataset.gun ? !myGuns().length
      : button.dataset.feed ? !wakerFor(me, selectedUnits())
      : button.dataset.snipe ? !myHeroes().length
      : button.dataset.action
      ? !((ready || button.dataset.action === 'demolish') && actionsFor(activeBuilding).includes(button.dataset.action))
      : button.dataset.build
      ? (button.dataset.build === 'post' ? !myHeroes().length : builders === 0)
      : !TRAINS[ready]?.includes(button.dataset.train);
  }
  for (const button of menu.children) {
    const key = button.dataset.build ?? button.dataset.train ?? button.dataset.action;
    button.classList.toggle('locked', !unlocked(key));
    if (!unlocked(key)) button.dataset.lock = `\u{1F512} ${AGES[AGE_OF[key] - 1].name}`;
    if (UPGRADES[key]) {
      const bought = me.upgrades.has(key);
      button.disabled = bought;
      setLabel(button, `${UPGRADES[key].name}${bought ? '' : upgradeNote(key)}\n${bought ? 'bought' : costText(COSTS[key])}`);
    }
  }
  updateAdvanceButton();
  const armed = doomed?.building === activeBuilding && performance.now() < doomed?.until;
  const lastCentre = activeBuilding?.type === 'townCenter' &&
    buildings.filter(b => b.owner === me && b.type === 'townCenter').length === 1;
  setLabel(menu.querySelector('[data-action="demolish"]'),
    armed ? (lastCentre ? 'Press again: you lose' : 'Press again to demolish') : 'Demolish (Del)');
  menu.hidden = [...menu.children].every(button => button.hidden);
  tabs.hidden = !(activeBuilding?.type === 'blacksmith' && activeBuilding.owner === me && activeBuilding.progress >= 1);
  for (const button of tabs.children) button.classList.toggle('active', button.dataset.tab === smithTab);
  tabs.style.bottom = `${menu.offsetHeight + 18}px`;
  // Keep the unit panel and messages above however many rows the menu has
  const clearance = menu.hidden ? 14 : menu.offsetHeight + 22 + (tabs.hidden ? 0 : 36);
  statsPanel.style.bottom = document.getElementById('message').style.bottom = `${clearance}px`;
  if (placing === 'post' ? !myHeroes().length : builders === 0) cancelPlacing();
  updateTrainButton();
}

function setLabel(button, text) {
  const label = button.querySelector('span') ?? button;
  if (label.textContent !== text) label.textContent = text;
}

function updateTrainButton() {
  if (!activeBuilding) return;
  const { queue, trained } = activeBuilding;
  for (const button of trainButtons) {
    const type = button.dataset.train;
    const crew = groupBuildings.includes(activeBuilding) ? groupBuildings : [activeBuilding];
    const count = crew.reduce((sum, b) => sum + b.queue.filter(t => t === type).length, 0);
    let label = UNIT_NAMES[type];
    if (count) label += ` x${count}`;
    if (queue[0] === type) label += ` ${Math.floor(trained / trainTime(type) * 100)}%`;
    label += `\n${costText(COSTS[type])}`;
    setLabel(button, label);
  }
}

// ---------- Barracks ----------
let activeBuilding = null;
const selectionRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.05, 64),
  new THREE.MeshBasicMaterial({ color: 0x7CFC00, side: THREE.DoubleSide })
);
selectionRing.rotation.x = -Math.PI / 2;
selectionRing.visible = false;
scene.add(selectionRing);

// Up to three of your wall blocks can be picked at once, to make a gate of them
let pickedWalls = [];
const ownWall = b => b?.type === 'wall' && b.owner === me;
const wallRings = Array.from({ length: GATE_MAX }, () => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.8, 4, 1, Math.PI / 4), selectionRing.material);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  return ring;
});
function showPickedWalls() {
  wallRings.forEach((ring, i) => {
    const wall = pickedWalls[i];
    ring.visible = Boolean(wall);
    if (wall) ring.position.set(wall.x, heightAt(wall.x, wall.z) + 0.12, wall.z);
  });
}
function pickWalls(walls) {
  if (walls.length > GATE_MAX) showMessage(`A gate takes up to ${GATE_MAX} wall blocks`);
  const kept = walls.slice(0, GATE_MAX);
  selectBuilding(kept.at(-1) ?? null);
  pickedWalls = kept;
  showPickedWalls();
}

// Double click a building and all your finished buildings of that kind join in: training then goes to all of them
let groupBuildings = [];
const groupRings = [];
function showGroup() {
  groupBuildings = groupBuildings.filter(b => buildings.includes(b));
  groupRings.forEach(r => { r.visible = false; });
  if (groupBuildings.length < 2) return;
  groupBuildings.forEach((b, i) => {
    if (!groupRings[i]) { const r = selectionRing.clone(); scene.add(r); groupRings.push(r); }
    const r = groupRings[i];
    r.visible = true;
    r.position.set(b.x, heightAt(b.x, b.z) + 0.1, b.z);
    r.scale.setScalar(b.half * 1.5);
  });
}
function selectSimilar(building) {
  groupBuildings = buildings.filter(b => b.owner === me && b.type === building.type && b.progress >= 1);
  showGroup();
  if (groupBuildings.length > 1) showMessage(`${groupBuildings.length} ${BUILDING_NAMES[building.type].toLowerCase()}s selected`);
  updateStatus();
}

function selectBuilding(building) {
  activeBuilding = building;
  groupBuildings = [];
  showGroup();
  pickedWalls = ownWall(building) ? [building] : [];
  showPickedWalls();
  selectionRing.visible = Boolean(building) && !pickedWalls.length;
  if (building) {
    selectionRing.position.set(building.x, heightAt(building.x, building.z) + 0.1, building.z);
    const reach = building.type === 'tower' || building.type === 'fortress' ? building.range : building.type === 'healer' ? HEAL_RANGE : null;
    selectionRing.scale.setScalar(reach ?? building.half * 1.5);
  }
}

function train(type) {
  const building = activeBuilding;
  if (!TRAINS[building?.type]?.includes(type) || building.owner !== me) return;
  const crew = groupBuildings.filter(b => buildings.includes(b) && b.progress >= 1 && TRAINS[b.type]?.includes(type));
  if (crew.length < 2 || !crew.includes(building)) return issue({ type: 'train', building: building.id, unit: type });
  // One press makes ONE unit, in whichever selected building has the shortest queue (Shift: five presses, spread the same way)
  const now = performance.now();
  if (now - recentTrain.at > 600) recentTrain.sent.clear();
  recentTrain.at = now;
  const length = b => Math.max(b.queue.length, recentTrain.sent.get(b) ?? 0);
  const open = crew.filter(b => length(b) < queueMax(b)).sort((a, c) => length(a) - length(c));
  if (!open.length) return showMessage('Every queue is full');
  recentTrain.sent.set(open[0], length(open[0]) + 1);       // a friend's game has not answered yet: count it ourselves
  issue({ type: 'train', building: open[0].id, unit: type });
}
const recentTrain = { at: 0, sent: new Map() };

// Adds a box to a unit that already exists
function attach(unit, w, h, d, color, x, y, z, parent = unit.group) {
  const mesh = part(parent, w, h, d, color, x, y, z);
  mesh.userData.unit = unit;
  return mesh;
}

const STEEL = 0xcfd6dd, IRON = 0x565c66, LEATHER = 0x7a5230, GOLD = 0xf2c230;
const paint = (meshes, color) => meshes.forEach(mesh => mesh.material.color.set(color));
const boxesOf = (unit, ...indices) => indices.map(i => unit.group.children[i]);

// What each upgrade looks like
const LOOKS = {
  culverinWeapon: u => {
    for (const pz of [0, 1.1, 1.65]) attach(u, 0.38, 0.38, 0.1, GOLD, 0, 1.05, pz);
    attach(u, 0.12, 0.2, 0.5, GOLD, 0, 1.3, -0.3);              // brass sight
  },
  ramWeapon: u => {
    for (const [x, y] of [[-0.2, 0.7], [0.2, 0.7], [-0.2, 1.1], [0.2, 1.1], [0, 0.9]]) {
      const spike = box(0.14, 0.14, 0.45, STEEL);
      spike.position.set(x, y, 2.2);
      spike.userData.unit = u;
      u.log.add(spike);
    }
  },
  tools: u => paint(u.tools.heads, STEEL),
  soldierWeapon: u => {
    const { spear, tip } = u.gear;
    tip.scale.set(1.5, 2, 1.5);
    paint([tip], 0xffffff);
    attach(u, 0.5, 0.08, 0.14, STEEL, 0, 1.25, 0, spear);
  },
  soldierArmour: u => {
    attach(u, 0.66, 0.5, 0.48, STEEL, 0, 0.85, 0);                          // breastplate
    for (const [i, arm] of u.rig.arms.entries()) attach(u, 0.26, 0.2, 0.32, IRON, (i ? 1 : -1) * 0.02, 0.02, 0, arm);
    paint([u.gear.shield], IRON);
    u.gear.boss.scale.set(1.4, 1.4, 1.4);
    paint([u.gear.boss], GOLD);
    attach(u, 0.12, 0.22, 0.42, 0xc0392b, 0, 1.7, 0);                       // helmet crest
  },
  archerWeapon: u => {
    paint(u.gear.limbs, 0x7a1f1f);
    u.gear.bow.scale.y = 1.35;
    attach(u, 0.13, 0.2, 0.13, GOLD, 0, 0, 0, u.gear.bow);
  },
  archerArmour: u => {
    attach(u, 0.62, 0.46, 0.44, LEATHER, 0, 0.84, 0);
    for (const arm of u.rig.arms) attach(u, 0.24, 0.17, 0.3, IRON, 0, 0.01, 0, arm);
    attach(u, 0.5, 0.08, 0.5, STEEL, 0, 1.62, -0.02);
  },
  horsemanWeapon: u => {
    const { lance, shaft, tip } = u.gear;
    paint([shaft], 0x3a2a1a);
    shaft.scale.z = 1.25;
    tip.position.z = 2.02;
    tip.scale.set(1.6, 1.6, 1.4);
    paint([tip], 0xffffff);
    attach(u, 0.05, 0.3, 0.55, 0xc0392b, 0, -0.18, 1.45, lance);           // pennant
  },
  horsemanArmour: u => {
    const { body, neck, rider } = u.mount;
    attach(u, 0.74, 0.36, 1.42, IRON, 0, 0.86, -0.02, body);               // barding
    attach(u, 0.34, 0.1, 0.52, STEEL, 0, 0.78, 0.4, neck);                 // horse's head plate
    attach(u, 0.34, 0.36, 0.34, IRON, 0, 0.24, 0.1, neck);
    attach(u, 0.54, 0.44, 0.4, STEEL, 0, 0.3, 0, rider);
    attach(u, 0.11, 0.24, 0.4, 0xc0392b, 0, 1.12, 0, rider);
    paint([u.gear.shield], IRON);
  },
  horseArcherWeapon: u => {
    paint(u.gear.limbs, 0x7a1f1f);
    u.gear.bow.scale.y = 1.35;
    attach(u, 0.13, 0.2, 0.13, GOLD, 0, 0, 0, u.gear.bow);
  },
  horseArcherArmour: u => {
    const { body, neck, rider } = u.mount;
    attach(u, 0.72, 0.32, 1.38, LEATHER, 0, 0.86, -0.02, body);
    attach(u, 0.34, 0.1, 0.5, LEATHER, 0, 0.78, 0.4, neck);
    attach(u, 0.52, 0.42, 0.38, LEATHER, 0, 0.3, 0, rider);
    attach(u, 0.48, 0.07, 0.48, STEEL, 0, 1.03, -0.02, rider);
  },
  cannonWeapon: u => {
    const [barrel, muzzle] = boxesOf(u, 3, 4);
    paint([barrel], 0xc8862e);
    paint([muzzle], 0x9c6420);
    barrel.scale.set(1.2, 1.2, 1.2);
    muzzle.scale.set(1.2, 1.2, 1.2);
    muzzle.position.z = 1.45;
  },
  cannonArmour: u => {
    paint(boxesOf(u, 0, 1), IRON);
    attach(u, 1.7, 0.9, 0.14, IRON, 0, 1.05, 0.55);                         // gun shield
    for (const px of [-0.7, 0.7]) attach(u, 0.12, 0.12, 0.08, STEEL, px, 1.35, 0.65);
  },
  boatWeapon: u => {
    attach(u, 0.45, 0.25, 0.45, LEATHER, 0, 0.68, 0.75);
    attach(u, 0.26, 0.26, 1, 0x222428, 0, 0.88, 1);
  },
  boatTwin: u => {
    for (const side of [-1, 1]) {
      for (const pz of [-0.25, 0.45]) attach(u, 0.6, 0.2, 0.2, 0x222428, side * 0.75, 0.55, pz);
    }
  },
  boatSails: u => {
    attach(u, 0.1, 1.5, 0.1, 0xdddddd, 0, 1.2, 0.65);
    attach(u, 0.9, 0.8, 0.06, 0xf4f1e6, 0, 1.45, 0.65);
    attach(u, 0.4, 0.18, 0.05, 0xf2c230, 0, 2.05, 0.65);
  },
  boatArmour: u => {
    for (const side of [-1, 1]) attach(u, 0.14, 0.4, 2.1, IRON, side * 0.56, 0.42, 0);
    attach(u, 0.7, 0.4, 0.14, IRON, 0, 0.42, 1.48);
    attach(u, 0.08, 0.6, 0.6, 0xc0392b, 0, 1.55, -0.45);                    // painted sail
  },
};

// Everyone, including those inside a boat or a tower
const everyone = () => [...units, ...[...buildings, ...units].flatMap(host => host.passengers ?? [])];

function strengthen(unit, key) {
  const upgrade = UPGRADES[key];
  if (!upgrade.unit || unit.type !== upgrade.unit) return;
  if (upgrade.stat === 'damage') unit.damage = Math.round(unit.damage * UPGRADE * 10) / 10;
  if (upgrade.stat === 'hp') {
    const extra = Math.round(unit.maxHp * (UPGRADE - 1));
    unit.maxHp += extra;
    unit.hp += extra;
  }
  if (upgrade.stat === 'speed') unit.speed = Math.round(unit.speed * SPEED_UP * 10) / 10;
  if (upgrade.stat === 'siege') unit.siege = Math.round(unit.siege * UPGRADE * 10) / 10;
  if (unit.group.userData.baked) unit.group.remove(unit.group.userData.baked);
  LOOKS[key](unit);
  bake(unit);
}

let smithTab = 'units';

// In each chain only the next step shows; the last one stays once bought
const smithList = (player = me) => Object.keys(UPGRADES).filter(key => {
  const upgrade = UPGRADES[key];
  return !upgrade.library && Boolean(upgrade.building) === (smithTab === 'buildings') &&
    (!upgrade.needs || player.upgrades.has(upgrade.needs)) &&
    !(player.upgrades.has(key) && Object.values(UPGRADES).some(next => next.needs === key));
});

const tabs = document.getElementById('tabs');
function showTab(tab) {
  smithTab = tab;
  updateStatus();
}
tabs.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  button.blur();
  showTab(button.dataset.tab);
});

// What building upgrades add to towers and mills
const BUILDING_LOOKS = {                  // the fortress is not here: its upgrades change how it fights, not how it looks
  cottonFarm: {
    cottonGin: [                          // a gin loft, a drive wheel, more bales and fuller plants
      [1.1, 0.8, 1.1, 0xd8b98a, 0, 3.2, -0.2], [1.4, 0.25, 1.4, 0x2a6bd4, 0, 3.72, -0.2],
      [0.4, 0.4, 0.08, 0x3b5a7a, 0, 3.25, 0.37],
      [0.14, 1.1, 1.1, 0x5c3d22, 1.45, 0.9, -0.2], [0.18, 0.5, 0.5, 0xf2c230, 1.47, 0.9, -0.2],
      ...[[1.2, 0.38, 1.3], [1.2, 0.83, 1.3], [-1.2, 0.83, 1.3], [-1.35, 0.38, -1.5]].flatMap(([x, y, z]) =>
        [[0.6, 0.45, 0.5, 0xf1efe4, x, y, z], [0.62, 0.1, 0.52, 0x8a5a2b, x, y, z]]),
      ...COTTON_PLANTS.filter((_, i) => i % 3 === 0).map(([x, z]) => [0.2, 0.2, 0.2, 0xffffff, x + 0.16, 0.86, z]),
    ],
  },
  tower: {
    towerHeight: [[2.3, 0.5, 2.3, 0x6f6f68, 0, 0.45, 0], [1.4, 0.5, 1.4, 0x7a2e2e, 0, 5.2, 0],
      [0.7, 0.6, 0.7, 0x7a2e2e, 0, 5.75, 0], [0.2, 0.5, 0.2, 0xf2c230, 0, 6.3, 0]],
    towerArrows: [[3, 0.14, 0.14, 0x5c3d22, 0, 4.25, 0.95], [0.14, 0.14, 3, 0x5c3d22, 0.95, 4.25, 0],
      [3, 0.14, 0.14, 0x5c3d22, 0, 4.25, -0.95], [0.14, 0.14, 3, 0x5c3d22, -0.95, 4.25, 0],
      [1.9, 0.25, 1.9, 0x3a3d42, 0, 2.9, 0]],
    towerFire: [-1.2, 1.2].flatMap(x => [-1.2, 1.2].flatMap(z => [
      [0.4, 0.2, 0.4, 0x222428, x, 3.95, z], [0.28, 0.35, 0.28, 0xff7a1a, x, 4.22, z],
      [0.14, 0.25, 0.14, 0xffd75e, x, 4.5, z]])),
  },
  mill: {
    millPlough: [[1, 0.12, 0.3, 0x5c3d22, 1.5, 0.75, 1.5], [0.12, 0.35, 0.25, 0xcfd6dd, 1.9, 0.55, 1.5],
      [0.4, 0.4, 0.12, 0x222428, 1.15, 0.6, 1.66], [0.6, 0.5, 0.45, 0xe8dcb0, 1.5, 0.65, -1.4]],
    millSails: [[0.5, 0.5, 0.5, 0xf2c230, 0, 4.9, 0]],
  },
};

function dressBuilding(b) {
  const looks = BUILDING_LOOKS[b.type];
  if (!looks) return;
  b.dressed ??= new Set();
  for (const key in looks) {
    if (!b.owner.upgrades.has(key) || b.dressed.has(key)) continue;
    b.dressed.add(key);
    for (const [w, h, d, color, x, y, z] of looks[key]) {
      const mesh = box(w, h, d, color === BLUE || (color === 0x7a2e2e && designOf(b.type, b.look)?.voxel) ? b.owner.color : color);
      mesh.position.set(x, y - (b.group.userData.sunk ?? 0), z);
      mesh.userData.building = b;
      b.group.add(mesh);
    }
    // White cloth on the turning blades
    if (key === 'millSails' && b.blades) {
      for (const [w, h, x, y] of [[1.5, 0.7, 0.85, 0.5], [1.5, 0.7, -0.85, -0.5], [0.7, 1.5, -0.5, 0.85], [0.7, 1.5, 0.5, -0.85]]) {
        const sail = box(w, h, 0.06, 0xf4f1e6);
        sail.position.set(x, y, 0.08);
        sail.userData.building = b;
        b.blades.add(sail);
      }
    }
  }
  if (b.type === 'tower') b.range = TOWER.range + (b.owner.upgrades.has('towerHeight') ? 3 : 0);
  if (b.type === 'fortress') b.range = FORTRESS.range + (b.owner.upgrades.has('fortressKeep') ? 3 : 0);
}


const actionsFor = building => building?.owner === me ? [...specialActions(building), 'demolish'] : [];
const specialActions = (building, player = me) => ({
  ...ACTIONS, blacksmith: smithList(player),
  library: Object.keys(UPGRADES).filter(key => UPGRADES[key].library && !player.upgrades.has(key)),
  bridge: building?.draw ? ['toggle'] : [], tower: ['eject'], mine: ['eject'], fortress: ['eject'], townCenter: [...(player.age < AGES.length ? ['advance', 'eject'] : ['eject']), ...Object.keys(SHIPMENTS)], wall: ['makeGate'],
})[building.type] ?? [];

function act(name) {
  const building = activeBuilding;
  if (!actionsFor(building).includes(name)) return;
  if (name === 'demolish') return askDemolish();
  issue({ type: 'action', building: building.id, name, walls: pickedWalls.map(w => w.id) });
}

// A fortress answers with a volley: several arrows loosed one after another from along its walls, at the nearest few foes.
// The great keep makes each arrow hit harder, the cannon turrets make every fourth shot a cannon ball.
function planVolley(fort, prey) {
  const near = (u, x, z) => Math.hypot(u.group.position.x - x, u.group.position.z - z);
  const foes = [...units.filter(u => isEnemy(fort, u) && near(u, fort.x, fort.z) <= fort.range),
    ...bears.filter(b => !b.deer && near(b, fort.x, fort.z) <= fort.range)]
    .sort((a, b) => near(a, fort.x, fort.z) - near(b, fort.x, fort.z)).slice(0, 3);
  if (!foes.length) foes.push(prey);
  const count = FORTRESS.arrows + Math.floor(fort.passengers.length / 5);
  fort.cooldown = fort.reload;
  fort.volley = Array.from({ length: count }, (_, i) => ({ wait: i * 0.08 + Math.random() * 0.05, prey: foes[i % foes.length], i }));
}
function fireVolley(fort, dt) {
  if (!fort.volley.length) return;
  const { upgrades } = fort.owner, ring = fort.half - 1;
  for (const arrow of fort.volley) arrow.wait -= dt;
  const ready = fort.volley.filter(a => a.wait <= 0);
  fort.volley = fort.volley.filter(a => a.wait > 0);
  for (const { prey, i } of ready) {
    if (!(prey.hp > 0) || !alive(prey)) continue;
    const cannon = upgrades.has('fortressGuns') && i % 4 === 3;
    const damage = FORTRESS.damage + (upgrades.has('fortressKeep') ? 1.5 : 0);
    fort.shot = { damage: cannon ? damage * 2.4 : damage, splash: cannon ? 2.5 : undefined };
    // from the battlements on the side the foe is on, spread along it
    const at = prey.half ? prey : prey.group.position;
    const away = Math.atan2(at.x - fort.x, (prey.half ? prey.z : at.z) - fort.z) + (Math.random() - 0.5) * 1.1;
    shoot(fort, prey, Math.sin(away) * ring, undefined, Math.cos(away) * ring);
  }
  fort.shot = null;
}

// Watchtowers shoot and healers mend, once built
function updateSupport(building, dt) {
  if (building.owner.out) return;
  const { upgrades } = building.owner;
  if (building.type === 'tower' || building.type === 'fortress') {
    const fort = building.type === 'fortress';
    if (fort) fireVolley(building, dt);
    building.cooldown = Math.max(0, building.cooldown - dt);
    if (building.cooldown) return;
    const prey = nearestFoe(building, building.x, building.z, building.range) ?? bears.find(bear => !bear.deer &&
      Math.hypot(bear.group.position.x - building.x, bear.group.position.z - building.z) <= building.range);
    if (!prey) return;
    building.cooldown = building.reload;
    if (fort) return planVolley(building, prey);
    building.fire = upgrades.has('towerFire');
    building.damage = TOWER.damage + building.passengers.length * 0.9 + (building.fire ? 1.8 : 0);
    shoot(building, prey);
    if (upgrades.has('towerArrows')) shoot(building, prey, 0.7);
  } else if (building.type === 'healer') {
    for (const u of units) {
      if (u.water || u.hp >= u.maxHp || isEnemy(building, u)) continue;
      if (Math.hypot(u.group.position.x - building.x, u.group.position.z - building.z) > HEAL_RANGE) continue;
      u.hp = Math.min(u.maxHp, u.hp + HEAL_RATE * dt);
    }
  }
}

function updateTraining(building, dt) {
  if (!building.queue?.length) return;
  building.trained += dt * (building.owner.upgrades.has('libDrill') ? LIBRARY.training : 1);
  if (building.trained >= trainTime(building.queue[0])) {
    building.trained = 0;
    const type = building.queue.shift();
    if (type === 'warboat' || type === 'boat') {
      const spot = toWater(new THREE.Vector2(building.x, building.z));
      const ship = spawn(type, spot.x, spot.y, building.owner);
      // A fishing boat heads straight for the closest fish
      const distance = n => Math.hypot(n.x - spot.x, n.z - spot.y);
      const fish = type === 'boat' && nodes.filter(n => n.fish).sort((a, b) => distance(a) - distance(b))[0];
      if (building.rally) followRally(ship, building.rally);
      else if (fish) gather([ship], fish);
    } else {
      // Appear at the door, then step out into the yard
      const unit = spawn(type, building.x, building.z + building.half + UNIT_RADIUS, building.owner);
      if (building.rally) {
        followRally(unit, building.rally);
      } else {
        walkTo(unit, new THREE.Vector2(
          building.x + (Math.random() - 0.5) * 3,
          building.z + building.half + 1.5
        ));
      }
    }
    updateStatus();
  }
  if (building === activeBuilding) updateTrainButton();
}

// ---------- Ages ----------
// Each age has a town hall of its own, which takes the place of the one before
const hallHeight = group => new THREE.Box3().setFromObject(group).max.y - group.position.y;
function newHall(building) {
  const { group } = building;
  for (const { mesh } of building.merged ?? []) group.remove(mesh);
  building.merged = null;
  group.remove(...group.children.filter(piece => piece.userData.slice));
  for (const piece of [...createTownHall(building.x, building.z, building.owner).group.children]) {
    piece.userData.building = building;
    group.add(piece);
  }
  const before = building.tall;
  building.tall = hallHeight(group);
  if (building.healthBar) building.healthBar.position.y += building.tall - before;
}

function updateAdvanceButton() {
  const button = menu.querySelector('[data-action="advance"]');
  const next = AGES[me.age];
  if (!next) return;
  const label = me.advancing === null
    ? `Advance to ${next.name} (Z)\n${costText(next.cost)}`
    : `Advancing to ${next.name} ${Math.floor(me.advancing / next.time * 100)}%`;
  setLabel(button, label);
}

function startAdvance(player) {
  if (player.advancing !== null || !AGES[player.age] || !pay(AGES[player.age].cost, player)) return;
  player.advancing = 0;
  updateStatus();
}

function updateAge(dt) {
  for (const player of players) {
    if (player.advancing === null) continue;
    player.advancing += dt * (player.upgrades.has('libScholars') ? LIBRARY.ages : 1);
    if (player.advancing < AGES[player.age].time) {
      if (player === me) updateAdvanceButton();
      continue;
    }
    player.advancing = null;
    player.age += 1;
    for (const b of buildings) if (b.type === 'townCenter' && b.owner === player) newHall(b);
    tell(player, `You reached the ${AGES[player.age - 1].name} age!`);
    if (player !== me) continue;
    document.getElementById('age').textContent = AGES[me.age - 1].name;
    showStock();
    updateStatus();
  }
}

// ---------- Menu pictures ----------
// Each button gets a small snapshot of the real model
function addMenuPictures() {
  const view = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  view.setSize(128, 96, false);
  const stage = new THREE.Scene();
  stage.add(new THREE.AmbientLight(0xffffff, 1.2), sun.clone());
  const lens = new THREE.PerspectiveCamera(35, 4 / 3, 0.1, 200);

  const barrier = type => {
    const model = { type, x: 999, z: 999, group: new THREE.Group(), owner: me, join: 3 };
    model.gate = { axis: 'x', cells: [model] };
    dress(model);
    return model;
  };
  const models = {
    bridge: () => createBridge(riverX(0), 0),
    wall: () => barrier('wall'),
  };

  // Frame whatever is visible and take a picture of it
  const snap = group => {
    stage.add(group);
    group.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    group.traverseVisible(part => { if (part.isMesh) bounds.expandByObject(part); });
    const centre = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const reach = Math.max(size.length() * 1.2, size.y * 2.2);      // tall things need more room
    lens.position.set(0.55, 0.6, 1).setLength(reach).add(centre);
    lens.lookAt(centre);
    view.render(stage, lens);
    stage.remove(group);
    return view.domElement.toDataURL();
  };
  for (const type in DESIGNS) designPictures[type] = {};
  pictureOf = (type, design) => designPictures[type][design.key] ??= (() => {
    const { group } = design.create();
    if (!design.voxel) decorate(group, type);
    return snap(group);
  })();
  const building = type => {
    if (DESIGNS[type]) return pictureOf(type, designOf(type));
    const { group } = models[type]();
    decorate(group, type);
    return snap(group);
  };
  // A throwaway unit, wearing an upgrade if one is named
  const createUnit = { villager: createVillager, soldier: createSoldier, archer: createArcher, boat: createBoat,
    scout: createScout, horseman: createHorseman, horseArcher: createHorseArcher, cannon: createCannon, warboat: createWarBoat,
    culverin: createCulverin, ram: createRam, mortar: createMortar, knight: createKnight, musketeer: createMusketeer, giant: createGiant,
    discoverer: createDiscoverer, halberdier: createHalberdier };
  const unit = (type, upgrade) => {
    const model = createUnit[type](0, 0);
    units.splice(units.indexOf(model), 1);
    if (VOXEL_FOLK.includes(type) || VOXEL_RIDERS.includes(type) || VOXEL_SIEGE.includes(type) || VOXEL_BOATS.includes(type)) {
      voxelUnit(model);
      bake(model);
      plainUnit(model);                 // a picture needs its own meshes, not a share of the crowd's
    }
    if (upgrade) LOOKS[upgrade](model);
    if (upgrade === 'tools') model.tools.wood.visible = true;
    return snap(model.group);
  };
  const withUpgrades = (names, take) => {
    names.forEach(name => me.upgrades.add(name));
    const picture = take();
    names.forEach(name => me.upgrades.delete(name));
    return picture;
  };
  const coin = [0.9, 0.9, 0.25, 0xf2c230, 0.9, 1.1, 0.4];

  const actions = {
    sellWood: () => snap(fromBoxes([...[-0.5, 0, 0.5].map(z => [1.8, 0.45, 0.45, 0x8a5a2b, -0.4, 0.25, z]),
      [1.8, 0.45, 0.45, 0xa87d4a, -0.4, 0.7, 0], coin]).group),
    sellFood: () => snap(fromBoxes([[1.6, 0.6, 1.1, 0xc08a45, -0.4, 0.3, 0],
      ...[-0.9, -0.4, 0.1].map(x => [0.4, 0.4, 0.4, 0xd63b5b, x, 0.8, 0.1]), coin]).group),
    eject: () => snap(fromBoxes([[0.3, 2, 0.4, STONE, -0.8, 1, 0], [0.3, 2, 0.4, STONE, 0.8, 1, 0],
      [1.9, 0.3, 0.4, STONE, 0, 2.1, 0], [1.3, 1.9, 0.1, 0x2b1b10, 0, 0.95, -0.2],
      [0.6, 0.8, 0.5, 0x2a6bd4, 0.1, 0.4, 0.6], [0.4, 0.4, 0.4, 0xf1c27d, 0.1, 1.05, 0.6]]).group),
    toggle: () => {
      const bridge = createDrawbridge(8);
      bridge.leaves.forEach(leaf => { leaf.rotation.z = -leaf.userData.side * 1.1; });
      return snap(bridge.group);
    },
    makeGate: () => {
      const wide = { axis: 'x', cells: [] };
      const all = new THREE.Group();
      for (const x of [-2, 0, 2]) wide.cells.push({ type: 'gate', x: 999 + x, z: 999, gate: wide, group: new THREE.Group(), owner: me });
      wide.cells.forEach((cell, i) => {
        dress(cell);
        cell.group.position.x = i * 2;
        all.add(cell.group);
      });
      return snap(all);
    },
    advance: () => snap(TOWN_HALLS[1]().group),
    fortressKeep: () => building('fortress'),                     // the fortress looks the same after both of its upgrades
    fortressGuns: () => building('fortress'),
    stoneWall: () => withUpgrades(['stoneWall'], () => snap(barrier('wall').group)),
    drawbridge: () => snap(createDrawbridge(8).group),
    mineBraces: () => snap(fromBoxes([[0.35, 2, 0.35, 0x8a6236, -0.9, 1, 0], [0.35, 2, 0.35, 0x8a6236, 0.9, 1, 0],
      [2.5, 0.35, 0.45, 0x6e4a28, 0, 2.15, 0], [1.45, 1.8, 0.2, 0x1d1a17, 0, 0.9, -0.15], [0.5, 0.3, 0.5, 0xf2c230, 0.3, 0.15, 0.4]]).group),
    libCarry: () => snap(fromBoxes([[1.6, 0.9, 1.2, 0xc08a45, 0, 0.45, 0], [1.7, 0.15, 1.3, 0x8a6236, 0, 0.95, 0],
      [0.15, 0.9, 0.15, 0x8a6236, -0.7, 1.4, 0.55], [0.15, 0.9, 0.15, 0x8a6236, 0.7, 1.4, 0.55], [1.55, 0.15, 0.15, 0x8a6236, 0, 1.85, 0.55],
      [0.5, 0.4, 0.4, 0xd63b5b, -0.3, 1.2, 0.1], [0.5, 0.4, 0.4, 0xf2c230, 0.4, 1.2, 0.1]]).group),
    libMaps: () => snap(fromBoxes([[2.2, 0.12, 1.5, 0xe9dfc0, 0, 0.2, 0], [0.2, 0.2, 1.6, 0x8a6236, -1.15, 0.25, 0], [0.2, 0.2, 1.6, 0x8a6236, 1.15, 0.25, 0],
      [0.7, 0.14, 0.12, 0xc0392b, -0.3, 0.3, 0.2], [0.12, 0.14, 0.7, 0xc0392b, 0.2, 0.3, 0.1], [0.4, 0.14, 0.4, 0x3b5a7a, 0.6, 0.3, -0.3],
      [0.3, 0.3, 1.8, 0x3a3d42, 0.3, 0.9, 0.5], [0.4, 0.4, 0.2, 0xf0c040, 0.3, 0.9, 1.5]]).group),
    libHunting: () => snap(fromBoxes([[0.15, 1.8, 0.15, 0x8a6236, -0.9, 0.9, 0], [0.15, 0.15, 0.15, 0xe9dfc0, -0.9, 0.1, 0],
      [0.15, 0.7, 0.15, 0x8a6236, -0.75, 1.9, 0], [0.15, 0.7, 0.15, 0x8a6236, -0.75, 0.2, 0], [0.05, 1.8, 0.05, 0xe9dfc0, -0.5, 0.9, 0],
      [1.6, 0.1, 0.1, 0x6b4a2b, 0.3, 0.9, 0], [0.3, 0.2, 0.3, 0x9fb2c4, 1.2, 0.9, 0], [0.35, 0.15, 0.1, 0xc0392b, -0.4, 0.9, 0]]).group),
    libDrill: () => snap(fromBoxes([[1.6, 0.3, 1.2, 0x2154ae, 0, 0.15, 0], [1.5, 0.3, 1.1, 0xe9dfc0, 0.05, 0.45, 0], [1.6, 0.3, 1.2, 0x9c3a30, 0, 0.75, 0],
      [0.2, 0.9, 1.2, 0x6a4428, -0.8, 0.45, 0], [0.5, 0.1, 0.5, 0xf0c040, 0, 0.95, 0]]).group),
    libScholars: () => snap(fromBoxes([[1.8, 0.3, 1.3, 0x6a4428, 0, 0.15, 0], [1.6, 0.3, 1.2, 0x2154ae, 0.05, 0.45, 0], [1.7, 0.3, 1.2, 0x9c3a30, -0.05, 0.75, 0],
      [1.5, 0.3, 1.1, 0x5e9a3c, 0, 1.05, 0], [0.7, 0.7, 0.7, 0xf0c040, 0, 1.55, 0], [0.12, 0.5, 0.12, 0xf0c040, 0, 2.15, 0]]).group),
    post: () => snap(fromBoxes([[3.2, 0.3, 2.4, 0x8d8a80, 0, 0.15, 0], [2.8, 1.5, 1.8, 0xd8c39a, 0, 1.05, -0.1],
      [3.4, 0.35, 2.6, 0xb5482f, 0, 1.98, 0], [2.6, 0.35, 1.8, 0xc45538, 0, 2.32, 0], [1.2, 0.12, 0.7, 0xc9a04a, 0.5, 1.45, 1.1],
      [1.1, 0.5, 0.4, 0x8a6236, 0.5, 0.55, 1.1], [0.3, 0.2, 0.3, 0xf2c230, 0.2, 0.9, 1.1], [0.3, 0.2, 0.3, 0xe0486a, 0.7, 0.9, 1.1],
      [0.6, 1, 0.1, 0x3b2a1a, -0.8, 0.8, 0.82], [0.14, 1.4, 0.14, 0xdddddd, 1.4, 2.9, 0], [0.8, 0.5, 0.08, 0xf2c230, 1.85, 3.3, 0]]).group),
    demolish: () => snap(fromBoxes([[2, 0.4, 1.6, STONE, 0, 0.2, 0], [0.8, 0.9, 0.7, 0x9a9a92, -0.5, 0.75, 0],
      [1.6, 0.2, 0.3, 0x5c3d22, 0.3, 0.6, 0.6], [0.5, 0.4, 0.5, 0xa83c2e, 0.6, 0.6, -0.3],
      [0.3, 0.3, 0.3, STONE, 1.3, 0.15, 0.7], [0.14, 1.4, 0.14, 0x5c3d22, 0.2, 1, -0.5]]).group),
    ...Object.fromEntries(Object.entries(BUILDING_LOOKS).flatMap(([type, looks]) =>
      Object.keys(looks).map(key => [key, () => withUpgrades([key], () => {
        const model = { type, owner: me, ...(designOf(type)?.create ?? models[type])() };
        if (!designOf(type)?.voxel) decorate(model.group, type);
        dressBuilding(model);
        return snap(model.group);
      })]))),
  };

  for (const button of menu.children) {
    const { build, train, action } = button.dataset;
    const picture = document.createElement('img');
    picture.alt = '';
    picture.src = build === 'post' ? actions.post()           // not a building of the usual kind
      : build ? building(build)
      : train ? unit(train)
      : button.dataset.gun ? unit('cannon')
      : button.dataset.feed ? unit('giant')
      : button.dataset.snipe ? unit('discoverer')
      : SHIPMENTS[action] ? snap(crateGroup(SHIPMENTS[action].kind))
      : UPGRADES[action]?.unit ? unit(UPGRADES[action].unit, action)
      : actions[action]();
    const label = document.createElement('span');
    label.textContent = button.textContent;
    button.textContent = '';
    button.append(picture, label);
  }
}

