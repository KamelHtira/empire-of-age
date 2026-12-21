'use strict';
// ---------- Rally points: where new units go ----------
const rallyFlag = new THREE.Group();
{
  const pole = box(0.12, 2.2, 0.12, 0xeeeeee);
  pole.position.y = 1.1;
  const cloth = box(0.9, 0.55, 0.08, 0xffe033);
  cloth.position.set(0.5, 1.9, 0);
  rallyFlag.add(pole, cloth);
  rallyFlag.visible = false;
  scene.add(rallyFlag);
}

// The building the mouse points at, if any (call aim first)
const buildingUnder = () => [raycaster.intersectObjects(buildings.filter(known).flatMap(b => [b.group, b.foundation ?? []].flat()))
  .find(h => !h.object.isSprite)?.object.userData.building].filter(Boolean);

// Whatever was right clicked becomes the order for units from this building
function setRally(e) {
  const bear = pickAt(e, bears, 0.8, 45);
  const site = raycaster.intersectObjects(
    buildings.filter(b => b.progress < 1).flatMap(b => [b.group, b.foundation]))[0];
  const node = pickAt(e, nodes, 0.8, 30);
  const hit = raycaster.intersectObjects([catcher, ...hillMeshes])[0];
  if (!hit) return;
  const foe = pickAt(e, units.filter(u => isEnemy(activeBuilding, u)), 0.9, 30) ??
    buildingUnder().find(b => isEnemy(activeBuilding, b));
  const gang = groupBuildings.includes(activeBuilding) ? groupBuildings : [activeBuilding];      // a selected group shares one rally point
  for (const b of gang) issue({ type: 'rally', building: b.id, bear: bear?.id, node: node?.id, foe: foe?.id,
    site: site?.object.userData.building.id, x: hit.point.x, z: hit.point.z });
}

function followRally(unit, rally) {
  const { bear, site, point } = rally;
  let { node } = rally;
  // A used-up source: take another of the same sort close by
  if (node && !nodes.includes(node)) {
    node = nodes.find(n => n.kind === node.kind && n.fish === node.fish &&
      Math.hypot(n.x - node.x, n.z - node.z) < WORK_REACH);
  }

  const { foe } = rally;
  if (foe && alive(foe) && (unit.damage || (unit.siege && foe.half))) {
    if (unit.siege) siege([unit], foe);
    else attack([unit], foe);
  } else if (bear && bears.includes(bear) && unit.damage) attack([unit], bear);
  else if (site && site.progress < 1 && buildings.includes(site) && unit.type === 'villager') buildWith([unit], site);
  else if (node && (node.fish ? unit.type === 'boat' : unit.type === 'villager')) gather([unit], node);
  else if (unit.type === 'villager' && !node) {            // a rally point on open ground: the closest work to it
    const work = nearbyWork(unit, point.x, point.y);
    if (work) startWork(unit, work);
    else walkTo(unit, point.clone());
  } else walkTo(unit, point.clone());
}

function updateFlag() {
  const rally = activeBuilding?.owner === me ? activeBuilding.rally : null;
  rallyFlag.visible = Boolean(rally);
  if (!rally) return;
  const target = rally.bear && bears.includes(rally.bear) ? rally.bear.group.position : null;
  const fx = target?.x ?? rally.point.x, fz = target?.z ?? rally.point.y;
  rallyFlag.position.set(fx, heightAt(fx, fz), fz);
}

// ---------- Selection shortcuts ----------
const groups = {};
let lastPress = { id: null, time: 0 };

// True when the same thing is pressed twice quickly
function pressedTwice(id, time) {
  const twice = lastPress.id === id && time - lastPress.time < DOUBLE_PRESS;
  lastPress = { id: twice ? null : id, time };
  return twice;
}

function selectOnly(list) {
  inspected = null;
  units.forEach(v => setSelected(v, false));
  list.forEach(v => setSelected(v, true));
  selectBuilding(null);
  updateStatus();
}

function centreOn(list) {
  if (!list.length) return;
  cameraFocus.set(
    list.reduce((sum, v) => sum + v.group.position.x, 0) / list.length, 0,
    list.reduce((sum, v) => sum + v.group.position.z, 0) / list.length);
}

let idleIndex = 0;
function nextIdleVillager() {
  const idle = units.filter(v => v.owner === me && v.type === 'villager' && !v.path.length && !v.job && !v.gather && !v.target && !v.board && !v.farm);
  if (!idle.length) return showMessage('No idle villagers');
  const villager = idle[idleIndex++ % idle.length];
  selectOnly([villager]);
  centreOn([villager]);
}

// Select your town center and look at it
function goHome() {
  selectOnly([]);
  const home = buildings.find(b => b.owner === me && b.type === 'townCenter');
  selectBuilding(home ?? null);
  updateStatus();
  if (home) cameraFocus.set(home.x, 0, home.z + 3);
}

// Testing only, until the lobby exists: take over the other town
function switchPlayer() {
  if (guest || players.some(player => player.friend)) return;
  cancelPlacing();
  resetFog();
  units.forEach(v => setSelected(v, false));
  me = players[(players.indexOf(me) + 1) % players.length];
  document.getElementById('who').textContent = me.name;
  document.getElementById('age').textContent = AGES[me.age - 1].name;
  document.getElementById('bell').classList.toggle('ringing', me.ringing);
  showStock();
  goHome();
  showMessage(`You are now playing ${me.name}`);
}

function shortcut(e) {
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (digit && (e.ctrlKey || e.metaKey)) {                 // Ctrl+1-9 makes a group, Shift+1-9 adds to it
    e.preventDefault();
    groups[digit] = selectedUnits().filter(v => v.owner === me);
    showMessage(`Group ${digit}: ${groups[digit].length} units`);
  } else if (digit && e.altKey && e.shiftKey) {            // Alt+Shift+1-9 takes the selected units out of the group
    groups[digit] = (groups[digit] ?? []).filter(v => !v.selected);
    showMessage(`Group ${digit}: ${groups[digit].length} units`);
  } else if (digit && e.altKey) {                          // Alt+1-9 looks at the group
    e.preventDefault();
    centreOn((groups[digit] ?? []).filter(v => units.includes(v)));
  } else if (digit && e.shiftKey) {
    groups[digit] = [...new Set([...(groups[digit] ?? []), ...selectedUnits().filter(v => v.owner === me)])];
    showMessage(`Group ${digit}: ${groups[digit].length} units`);
  } else if (digit) {
    const members = (groups[digit] ?? []).filter(v => units.includes(v) && v.owner === me);
    if (!members.length) return;
    selectOnly(members);
    if (pressedTwice(`group${digit}`, e.timeStamp)) centreOn(members);
  } else if (e.code === 'Period') {
    nextIdleVillager();
  } else if (e.code === 'Comma') {
    selectOnly(units.filter(v => v.owner === me && !v.water && v.type !== 'villager'));
  } else if (e.code === 'Space') {
    e.preventDefault();
    goHome();
  } else if (e.code === 'Backquote') {
    switchPlayer();
  } else if (e.code === 'Slash') {
    e.preventDefault();
    startAiming();
  } else if (e.code === 'KeyQ') {
    const help = document.getElementById('hud');
    help.hidden = !help.hidden;
  }
}

// ---------- What this player can see ----------
let fogged = false;                             // the lobby's fog of war setting, once playing
const memory = new Map();                       // things seen before -> a frozen copy while out of sight
let fogClock = 0;

const unitSight = u => SIGHT[u.type] + (u.owner.upgrades?.has('libMaps') ? LIBRARY.sight : 0);
function sightOf(b) {
  const high = heightAt(b.x, b.z) > 1;
  if ((b.type === 'lighthouse' || b.type === 'outpost') && b.progress >= 1) return high ? LOOKOUT_WIDE : LOOKOUT_SIGHT;
  return baseSight(b) + (high ? HIGH_SIGHT : 0);
}
// How far a building sees over water, where that is more than on land: a lighthouse, three times the area
const waterSightOf = b => b.type === 'lighthouse' && b.progress >= 1 ? sightOf(b) * Math.sqrt(WATER_AREA) : 0;
const isWaterAt = (x, z) => Math.abs(x - riverX(z)) < RIVER_HALF || landAt(x, z) === LAKE || streamWet(x, z);
function baseSight(b) {
  if (b.progress < 1) return b.half + BUILDING_SIGHT.unfinished;
  if (b.type === 'townCenter') return BUILDING_SIGHT.townCenter;
  if (b.type === 'tower' || b.type === 'fortress') return b.range + BUILDING_SIGHT.shooter;
  return isBarrier(b.type) ? BUILDING_SIGHT.barrier : b.half + BUILDING_SIGHT.other;
}

// Is any unit or building of this team watching the spot? (The host asks before firing.)
const teamSees = (team, x, z) =>
  units.some(u => u.owner.team === team && Math.hypot(u.group.position.x - x, u.group.position.z - z) <= unitSight(u) + (onHigh(u) ? HIGH_SIGHT : 0)) ||
  buildings.some(b => {
    if (b.owner.team !== team) return false;
    const away = Math.hypot(b.x - x, b.z - z);
    return away <= sightOf(b) || (away <= waterSightOf(b) && isWaterAt(x, z));
  });

const fogIndex = (x, z) => {
  const cell = v => THREE.MathUtils.clamp(Math.floor((v + MAP_SIZE / 2) / FOG_CELL), 0, FOG_CELLS - 1);
  return (cell(z) * FOG_CELLS + cell(x)) * 4;
};
const fogActive = () => fogged && !me.out;       // once you are out you may watch everything
const watched = (x, z) => (me.out || opened(x, z, me.team)) && (!fogActive() || fogPixels[fogIndex(x, z)] === FOG_CLEAR);
const explored = (x, z) => (me.out || opened(x, z, me.team)) && (!fogActive() || fogPixels[fogIndex(x, z)] !== FOG_DARK);
// On screen now, or remembered
const known = item => item.group.visible || Boolean(memory.get(item));

function lookAround() {
  for (let i = 0; i < fogPixels.length; i += 4) if (fogPixels[i] === FOG_CLEAR) fogPixels[i] = FOG_DIM;
  const eyes = [
    ...units.filter(u => u.owner.team === me.team).map(u => [u.group.position.x, u.group.position.z, unitSight(u) + (onHigh(u) ? HIGH_SIGHT : 0)]),
    ...buildings.filter(b => b.owner.team === me.team).map(b => [b.x, b.z, sightOf(b), waterSightOf(b)]),
  ];
  const half = MAP_SIZE / 2;
  for (const [x, z, sight, wide = 0] of eyes) {
    const reach = Math.max(sight, wide);
    for (let gz = Math.max(-half, z - reach); gz <= Math.min(half - 0.01, z + reach + FOG_CELL); gz += FOG_CELL) {
      for (let gx = Math.max(-half, x - reach); gx <= Math.min(half - 0.01, x + reach + FOG_CELL); gx += FOG_CELL) {
        const i = fogIndex(gx, gz);
        const col = (i / 4) % FOG_CELLS, row = Math.floor(i / 4 / FOG_CELLS);
        const cx = col * FOG_CELL + 1 - half, cz = row * FOG_CELL + 1 - half, away = Math.hypot(cx - x, cz - z);
        if (away <= sight || (away <= wide && isWaterAt(cx, cz))) fogPixels[i] = FOG_CLEAR;
      }
    }
  }
  fogTexture.needsUpdate = true;
}

// A still copy of how something looks at this moment
function picture(object) {
  const copy = object.isMesh ? new THREE.Mesh(object.geometry, object.material) : new THREE.Group();
  copy.position.copy(object.position);
  copy.quaternion.copy(object.quaternion);
  copy.scale.copy(object.scale);
  copy.visible = object.visible;
  for (const child of object.children) if (!child.isSprite) copy.add(picture(child));
  return copy;
}

function forget(item) {
  const still = memory.get(item);
  if (still) scene.remove(...still.parts);
  memory.delete(item);
}

// Show something live, as last seen, or not at all
function reveal(item, parts, seen) {
  if (seen) {
    const still = memory.get(item);
    if (still) scene.remove(...still.parts);
    memory.set(item, null);
  } else if (memory.has(item) && !memory.get(item)) {
    const copies = parts.map(part => {           // it just went out of sight
      const shown = part.visible;
      part.visible = true;
      const copy = picture(part);
      part.visible = shown;
      scene.add(copy);
      return copy;
    });
    memory.set(item, { parts: copies, spot: [parts[0].position.x, parts[0].position.z] });
  }
  for (const part of parts) part.visible = seen;
}

let revealClock = 0;
function updateFog(dt) {
  if (!started) return;
  fogUniforms.fogAmount.value = fogActive() ? 1 : 0;
  if (fogActive() && (fogClock -= dt) <= 0) {
    fogClock = 0.2;
    lookAround();
  }
  // What the fog hides of the trees, rocks and berries only changes as people walk about, so it is worked out five times a
  // second (at once for a new one); in between each keeps what it was told, still minus the trees off the screen
  const sweep = (revealClock -= dt) <= 0;
  if (sweep) revealClock = 0.2;
  for (const node of nodes) {
    if (sweep || node.seen === undefined) {
      node.seen = watched(node.x, node.z);
      reveal(node, [node.group], node.seen);
      node.veil = Boolean(veiled.size) && uncovered(node.x, node.z);
    }
    node.group.visible = (node.seen || node.veil) && !node.off;    // off: a tree off the screen (see cullTrees)
  }
  for (const b of buildings) {
    const h = b.half - 0.2;
    const seen = b.owner.team === me.team ||
      [[0, 0], [-h, -h], [h, -h], [-h, h], [h, h]].some(([dx, dz]) => watched(b.x + dx, b.z + dz));
    reveal(b, b.type === 'bridge' && b.progress >= 1 ? [b.group] : [b.group, b.foundation], seen);
    if (seen && !b.trodden && b.type !== 'bridge') { b.trodden = true; trample(b); }
    if (b.healthBar && !seen) b.healthBar.visible = false;
    for (const extra of b.stage?.extras ?? []) extra.visible = seen;
  }
  // Something that was destroyed out of sight stays on the map until you look again
  if (sweep && memory.size) {
    const current = new Set([...buildings, ...nodes]);
    for (const [item, still] of memory) {
      if (current.has(item)) continue;
      if (!still || watched(...still.spot)) forget(item);
    }
  }
  for (const u of units) u.group.visible = u.owner.team === me.team || watched(u.group.position.x, u.group.position.z);
  for (const bear of bears) bear.group.visible = watched(bear.group.position.x, bear.group.position.z);
  for (const { mesh } of [...arrows, ...jumps]) mesh.visible = watched(mesh.position.x, mesh.position.z);
  if (activeBuilding && !activeBuilding.group.visible) {
    selectBuilding(null);
    updateStatus();
  }
}

// Starting over, when the testing key moves you to another town
function resetFog() {
  for (const item of [...memory.keys()]) forget(item);
  fogPixels.fill(0);
  fogClock = revealClock = 0;
  newToMe.clear();
  veiled.clear();
}

// ---------- Player commands ----------
// Everything a player does to the world arrives here as a plain message. Selecting, the camera
// and placement previews stay on each screen. Online, only the host will run these, so each one
// checks for itself that the player is allowed to do it.
const unitsOf = (player, ids = []) => units.filter(u => u.owner === player && ids.includes(u.id));
const buildingOf = (player, id) => buildings.find(b => b.id === id && b.owner === player);
const byId = (list, id) => list.find(item => item.id === id);
const onMap = (x, z) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= MAP_SIZE / 2 && Math.abs(z) <= MAP_SIZE / 2;
const villagersOf = (player, ids) => unitsOf(player, ids).filter(u => u.type === 'villager');

const COMMANDS = {
  snipe(player, c) {
    const hero = unitsOf(player, c.units).find(u => u.type === 'discoverer'), prey = byId(bears, c.prey);
    if (!hero || !prey || player.snipeWait > 0) return;
    hero.march = hero.resume = hero.chart = hero.buildPost = null;
    attack([hero], prey);
    hero.snipe = prey;
  },

  // A right click with units selected: what it means depends on what was under the mouse
  // Shift+right-click: one more stop on the unit's route (a unit standing still starts at once)
  order(player, c) {
    let chosen = unitsOf(player, c.units);
    if (!chosen.length) return;
    if (c.queue && onMap(c.x, c.z) && !c.foe && !c.target && !c.prey && !c.friend && !c.tower && !c.cotton && !c.site && !c.source) {
      for (const u of chosen.filter(v => !v.giant || true)) {
        if (u.type === 'villager' && !u.path.length && !u.route?.length && u.gather) continue;
        (u.route ??= []).push({ x: c.x, z: c.z, march: Boolean(c.march) && Boolean(u.damage || u.siege) });
        u.patrol = null;
      }
      return;
    }
    for (const u of chosen) {                                              // a new order replaces the old one
      u.route = u.patrol = null;
      u.march = u.resume = u.chart = u.buildPost = null;
      u.cut = false;
      u.known = Boolean(c.seen);          // could the player see where they pointed?
    }
    const own = (id, fits) => [buildingOf(player, id)].find(b => b && fits(b));
    const hit = onMap(c.x, c.z) ? { x: c.x, z: c.z } : null;
    const foe = units.find(u => u.id === c.foe && u.owner.team !== player.team);
    const target = buildings.find(b => b.id === c.target && b.owner.team !== player.team);
    const prey = byId(bears, c.prey);
    const friend = units.find(u => u.id === c.friend && u.owner === player && u.type === 'warboat');
    const tower = own(c.tower, b => ['tower', 'fortress', 'mine'].includes(b.type) && b.progress >= 1);
    const cotton = own(c.cotton, b => WORKPLACES[b.type] && b.progress >= 1);
    const site = own(c.site, b => b.progress < 1);
    const source = edgeTree(byId(nodes, c.source), chosen[0]);

    // A right click into the undiscovered sends the Discoverer to open it
    if (hit && c.survey && !opened(hit.x, hit.z, player.team)) {
      for (const hero of chosen.filter(u => u.type === 'discoverer')) startChart(player, hero, hit);
      chosen = chosen.filter(u => u.type !== 'discoverer');
    }

    const fighters = chosen.filter(u => u.damage);
    const walkers = chosen.filter(u => !u.water);
    const boats = chosen.filter(u => u.water);
    const rams = chosen.filter(u => u.siege);
    const villagers = chosen.filter(u => u.type === 'villager');
    const soldiers = chosen.filter(u => FOOT.includes(u.type));

    if (foe && fighters.length) {
      attack(fighters, foe);
    } else if (target && (rams.length || (fighters.length && target.type !== 'bridge'))) {
      siege(rams, target);
      attack(fighters, target);
    } else if (prey && fighters.length) {
      attack(fighters, prey);
    } else if (friend && walkers.length) {
      boardOrder(walkers.filter(u => !u.giant), friend);        // no boat would hold him
    } else if ((tower?.type === 'tower' || tower?.type === 'mine') && villagers.length) {
      boardOrder(villagers, tower);
    } else if (tower?.type === 'fortress' && soldiers.length) {
      boardOrder(soldiers, tower);
    } else if (cotton && villagers.length) {
      assignFarm(villagers, cotton);
    } else if (site && villagers.length) {
      buildNow(villagers, site);
    } else if (source?.fish && boats.some(b => b.type === 'boat')) {
      gather(boats.filter(b => b.type === 'boat'), source);
    } else if (source && !source.fish && villagers.length) {
      gather(villagers, source);
    } else if (hit && c.march) {
      // Attack-move: go there, fighting whatever turns up on the way
      moveUnits(chosen, hit);
      for (const u of chosen) {
        if (u.type === 'villager' || !(u.damage || u.siege)) continue;
        u.march = (u.formDest ?? u.path.at(-1))?.clone() ?? new THREE.Vector2(hit.x, hit.z);
        u.marchTries = 0;
      }
    } else if (hit) {
      // A loaded boat told to go to dry land puts its passengers there
      const ashore = Math.abs(hit.x - riverX(hit.z)) > RIVER_HALF;
      const ferries = ashore ? boats.filter(b => b.passengers.length) : [];
      ferries.forEach(boat => unloadOrder(boat, hit));
      moveUnits(chosen.filter(u => !ferries.includes(u)), hit);
    }
  },

  // The Discoverer, standing by the sleeping giant, gives him his meal
  feed(player, c) {
    const site = wakerFor(player, unitsOf(player, c.units));
    if (!site) return;
    if (popUsed(player) + popCost('giant') > popCap(player)) return tell(player, `The giant needs ${popCost('giant')} population: build houses`);
    if (!pay(GIANT_COST, player)) return tell(player, `The giant wants ${costText(GIANT_COST)}`);
    site.done = true;
    site.owner = player;
    siteChanged(site);                                        // he is up: nothing to walk round
    spawn('giant', site.x, site.z, player);
    for (const each of players) tell(each, each === player ? 'The war giant wakes and joins you' : `The war giant has joined ${player.name}`);
    updateStatus();
  },

  // Guns: horses on (c.on) or set up to fire
  limber(player, c) {
    for (const u of unitsOf(player, c.units).filter(isGun)) {
      u.march = u.resume = u.formGroup = null;
      u.path = [];
      u.groupSpeed = null;
      if (c.on) {
        u.target = null;
        setHitched(u, true);
        continue;
      }
      const at = u.group.position;                      // set up, turning on to the nearest enemy in reach
      const foe = nearestFoe(u, at.x, at.z, rangeOf(u) + 6,
        o => !fogged || teamSees(player.team, o.group.position.x, o.group.position.z));
      const face = foe ? angleTo(at, foe.group.position) : null;
      if (u.hitched) setHitched(u, false, face ?? undefined);
      else if (face !== null) u.faceTo = face;
    }
  },

  face(player, c) {
    if (!onMap(c.x, c.z)) return;
    for (const u of unitsOf(player, c.units).filter(isGun)) {
      u.march = u.resume = u.formGroup = u.target = null;
      u.path = [];
      const want = angleTo(u.group.position, c);
      if (u.hitched) setHitched(u, false, want);
      else if (u.shift > 0) u.turnTo = want;
      else u.faceTo = want;
    }
  },

  stance(player, c) {
    if (!Object.hasOwn(STANCES, c.value)) return;
    for (const u of unitsOf(player, c.units)) if (u.damage && !u.water && !u.siege) u.stance = c.value;
  },

  rally(player, c) {
    const building = buildingOf(player, c.building);
    if (!building || !TRAINS[building.type] || !onMap(c.x, c.z)) return;
    building.rally = {
      bear: byId(bears, c.bear),
      node: edgeTree(byId(nodes, c.node), units.find(u => u.owner === player)),
      foe: [...units, ...buildings].find(o => o.id === c.foe && isEnemy(building, o)),
      site: buildingOf(player, c.site),
      point: new THREE.Vector2(c.x, c.z),
    };
    tell(player, 'Rally point set');
  },

  post(player, c) {
    const site = sites.find(s => s.id === c.site && s.kind === 'post' && !s.built);
    const heroes = unitsOf(player, c.units).filter(u => u.type === 'discoverer');
    if (!site || !heroes.length || !opened(site.x, site.z, player.team)) return;
    if (missing(POST_COST, player).length) return tell(player, `A trading post needs ${costText(POST_COST)}`);
    for (const hero of heroes) {
      halt(hero);
      hero.chart = null;
      // he works from beside it, along the road, not from inside it
      const turn = site.group.rotation.y, along = [Math.cos(turn), -Math.sin(turn)];
      const side = ((hero.group.position.x - site.x) * along[0] + (hero.group.position.z - site.z) * along[1]) < 0 ? -1 : 1;
      walkTo(hero, new THREE.Vector2(site.x + along[0] * 4.7 * side, site.z + along[1] * 4.7 * side));
      hero.buildPost = site.id;
    }
  },

  place(player, c) {
    const { kind, x, z } = c;
    if (!Object.hasOwn(BUILDINGS, kind) || isBarrier(kind) || !onMap(x, z) || !unlocked(kind, player)) return;
    const builders = villagersOf(player, c.builders);
    if (!builders.length) return;
    if (canPlace(kind, x, z, player) && pay(COSTS[kind], player)) {
      queueBuild(builders, placeBuilding(kind, x, z, undefined, player, String(c.look ?? '')));
    }
  },

  // A dragged line of wall, paid for block by block
  walls(player, c) {
    if (!onMap(c.from?.x, c.from?.z) || !onMap(c.to?.x, c.to?.z) || !unlocked('wall', player)) return;
    const builders = villagersOf(player, c.builders);
    if (!builders.length) return;
    const placed = [];
    placeTogether(() => {
      for (const spot of wallLine(c.from, c.to)) {
        if (!canPlace('wall', spot.x, spot.z, player)) continue;
        if (!pay(COSTS.wall, player)) break;
        placed.push(placeBuilding('wall', spot.x, spot.z, undefined, player));
      }
    });
    for (const wall of placed) queueBuild(builders, wall);      // only now, so routes allow for all of it
  },

  train(player, c) {
    const building = buildingOf(player, c.building);
    const type = c.unit;
    if (!building || !TRAINS[building.type]?.includes(type) || building.progress < 1 || building.queue.length >= queueMax(building)) return;
    if (!unlocked(type, player)) return tell(player, needsAge(type));
    if (popUsed(player) + popCost(type) > popCap(player)) {
      return tell(player, popCap(player) >= POP_MAX ? 'Population limit reached (150)' : 'Not enough room: build a house');
    }
    if (!pay(COSTS[type], player)) return;
    building.queue.push(type);
    if (player === me) updateStatus();
    if (building === activeBuilding) updateTrainButton();
  },

  // Walk the given route over and over: out along the points, then back to where they stood
  patrol(player, c) {
    for (const u of unitsOf(player, c.units)) {
      if (u.type === 'villager' || u.water && !u.damage) continue;
      const here = { x: u.group.position.x, z: u.group.position.z };
      const points = (c.points ?? []).filter(q => onMap(q.x, q.z)).map(q => ({ x: q.x, z: q.z, march: Boolean(u.damage) }));
      if (!points.length) continue;
      u.patrol = [...points, { ...here, march: Boolean(u.damage) }];
      u.route = u.patrol.map(q => ({ ...q }));
    }
  },

  // Halt: drop the walk, the chase, the route and the job
  stop(player, c) {
    for (const u of unitsOf(player, c.units)) {
      u.route = u.patrol = null;
      u.march = u.resume = u.chart = u.buildPost = u.target = u.formGroup = null;
      u.gather = u.farm = null;
      if (!u.board && !u.unload) u.path = [];
    }
  },

  // Everything in a building's menu: upgrades, selling, the age, gates, bridges and shelters
  action(player, c) {
    const building = buildingOf(player, c.building);
    const { name } = c;
    if (!building || building.progress < 1 || player.upgrades.has(name)) return;
    const offered = building.type === 'blacksmith'
      ? Object.hasOwn(UPGRADES, name) : specialActions(building, player).includes(name);
    if (!offered) return;
    if (name === 'toggle') return toggleBridge(building);
    if (name === 'eject') return ejectAll(building);
    if (name === 'makeGate') return makeGate(player, c.walls);
    if (name === 'advance') return startAdvance(player);
    if (SHIPMENTS[name]) return sendShipment(player, building, name);
    if (!unlocked(name, player)) return tell(player, needsAge(name));
    const needs = UPGRADES[name]?.needs;
    if (needs && !player.upgrades.has(needs)) return tell(player, `First buy: ${UPGRADES[needs].name}`);
    if (!pay(COSTS[name], player)) return;
    if (building.type === 'market') {
      player.stock.gold += SALE_GOLD;
    } else {
      player.upgrades.add(name);
      everyone().filter(u => u.owner === player).forEach(u => strengthen(u, name));
      dressBarriers();
      buildings.forEach(dressBuilding);
      buildings.forEach(groundChanged);
      tell(player, 'Upgrade bought');
      updateStatus();
    }
    showStock();
  },

  demolish(player, c) {
    const building = buildingOf(player, c.building);
    if (building) demolish(building);
  },

  bell(player) {
    ringBell(player);
  },

  // A setting for the whole game, which only the host will be able to change
  unlimited(player, c) {
    unlimited = Boolean(c.on);
    document.getElementById('unlimited').textContent = `Unlimited: ${unlimited ? 'on' : 'off'}`;
    showStock();
  },
};

function execute(player, command) {
  if (command?.type === 'unlimited' && player !== players[0]) return;     // the host's setting
  if (!player.out && Object.hasOwn(COMMANDS, command?.type)) COMMANDS[command.type](player, command);
}

// The host carries a command out here; a friend sends it to the host
function issue(command) {
  // only this screen knows what its player has seen
  if (command.type === 'order' && command.x !== undefined) {
    command.survey = borderSeen(regionAt(command.x, command.z));
    command.seen = explored(command.x, command.z);
  }
  const plain = JSON.parse(JSON.stringify(command));     // nothing but data
  notePlan(plain);
  if (plain.type === 'order') marker.material.color.set(plain.march ? 0xff3b30 : 0xffff00);
  if (!guest) return execute(me, plain);
  if (!net?.host?.open) return showMessage('Not connected to the host');
  deliver(net.host, { t: 'cmd', command: plain });
  if (plain.type === 'order' && plain.x != null) {
    marker.position.set(plain.x, heightAt(plain.x, plain.z) + 0.06, plain.z);
    marker.visible = true;
    markerTime = 0.8;
  }
}

// ---------- Mouse ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const selectBox = document.getElementById('selectBox');
const canvas = renderer.domElement;
let dragStart = null;

function aim(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
}

// Pixel position of a point at this height above an object
function screenPosition(object, height) {
  const p = object.position.clone().setY(object.position.y + height).project(camera);
  return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight };
}

// The closest thing to the mouse, so that a near miss still counts
function pickAt(e, list, height, range) {
  let nearest = null, best = range;
  for (const item of list) {
    if (!known(item)) continue;
    let d = Infinity;
    for (const up of item.giant ? [1, 2.5, 4] : [height]) {
      const p = screenPosition(item.group, up);
      d = Math.min(d, Math.hypot(p.x - e.clientX, p.y - e.clientY) / (item.giant ? 2 : 1));
    }
    if (d < best) { best = d; nearest = item; }
  }
  return nearest;
}

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  mouse = { clientX: e.clientX, clientY: e.clientY };

  if (gallery) {                                      // here a click only looks a building over
    aim(e);
    const hit = raycaster.intersectObjects(gallery.items.map(item => item.building.group))[0];
    if (hit) showCard(gallery.items.find(item => item.building === hit.object.userData.building));
    return;
  }

  if (aiming) {
    if (e.button !== 0) return cancelPlacing();
    const prey = pickAt(e, bears, 0.8, 45);
    if (!prey) return showMessage('Sharpshooter only takes bears and guardians');
    issue({ type: 'snipe', units: myHeroes().map(u => u.id), prey: prey.id });
    return cancelPlacing();
  }

  if (placing) {
    if (e.button === 2) cancelPlacing();
    if (placing === 'post') {
      const site = e.button === 0 && plotUnder(e);
      if (!site) { if (e.button === 0) showMessage('Trading posts go on the marked plots on the road'); return; }
      if (!affords(COSTS.post)) return;
      issue({ type: 'post', site: site.id, units: myHeroes().map(u => u.id) });
      cancelPlacing();
      return;
    }
    const spot = e.button === 0 && placementSpot(e);
    if (!spot) return;
    if (placing === 'wall') {
      wallStart = spot;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (!explored(spot.x, spot.z) || !canPlace(placing, spot.x, spot.z) || !affords(COSTS[placing])) return;
    issue({ type: 'place', kind: placing, x: spot.x, z: spot.z, look: designOf(placing)?.key,
      builders: selectedVillagers().map(v => v.id) });
    if (!e.shiftKey) cancelPlacing();
    return;
  }

  aim(e);
  if (e.button === 0) {
    dragStart = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  } else if (e.button === 2) {
    if (activeBuilding?.owner === me && TRAINS[activeBuilding.type]?.length && !selectedUnits().length) return setRally(e);
    const chosen = selectedUnits();
    if (!chosen.length) {                        // a right click with the mine picked calls everyone out
      if (activeBuilding?.owner === me && activeBuilding.type === 'mine') act('eject');
      return;
    }
    const mine = buildings.filter(b => b.owner === me);
    const sites = mine.filter(b => b.progress < 1).flatMap(b => [b.group, b.foundation]);
    const site = raycaster.intersectObjects(sites)[0]?.object.userData.building;
    const hit = raycaster.intersectObjects([catcher, ...hillMeshes])[0];
    const prey = pickAt(e, bears, 0.8, 45);
    const source = pickAt(e, nodes, 0.8, 30);
    const friend = pickAt(e, units.filter(u => u.owner === me && u.type === 'warboat'), 0.7, 40);
    const towers = mine.filter(b => ['tower', 'fortress', 'mine'].includes(b.type) && b.progress >= 1).map(b => b.group);
    const tower = raycaster.intersectObjects(towers)[0]?.object.userData.building;
    const cotton = hit && mine.find(b => WORKPLACES[b.type] && b.progress >= 1 &&
      Math.abs(hit.point.x - b.x) <= b.half && Math.abs(hit.point.z - b.z) <= b.half);
    const foe = pickAt(e, units.filter(u => u.owner.team !== me.team), 0.9, 30);
    const [aimed] = buildingUnder();
    const turning = performance.now() < faceUntil && myGuns().length && hit && !foe && !aimed && !prey;
    faceUntil = 0;
    if (turning) return issue({ type: 'face', units: myGuns().map(u => u.id), x: hit.point.x, z: hit.point.z });
    issue({ type: 'order', march: e.ctrlKey || e.altKey || e.metaKey, queue: e.shiftKey, units: chosen.map(u => u.id), x: hit?.point.x, z: hit?.point.z,
      foe: foe?.id, target: aimed?.id, prey: prey?.id, friend: friend?.id, tower: tower?.id,
      cotton: cotton?.id, site: site?.id, source: source?.id });
  }
});

canvas.addEventListener('pointermove', e => {
  mouse = { clientX: e.clientX, clientY: e.clientY };
  if (!dragStart) return;
  Object.assign(selectBox.style, {
    display: 'block',
    left: Math.min(e.clientX, dragStart.x) + 'px',
    top: Math.min(e.clientY, dragStart.y) + 'px',
    width: Math.abs(e.clientX - dragStart.x) + 'px',
    height: Math.abs(e.clientY - dragStart.y) + 'px',
  });
});

canvas.addEventListener('pointerup', e => {
  if (e.button === 0 && wallStart) {
    const end = placementSpot(e) ?? wallStart;
    issue({ type: 'walls', from: wallStart, to: end, builders: selectedVillagers().map(v => v.id) });
    wallStart = null;
    if (!e.shiftKey) cancelPlacing();
    return;
  }
  if (e.button !== 0 || !dragStart) return;
  if (!e.shiftKey) { units.forEach(v => setSelected(v, false)); inspected = null; }
  const walls = e.shiftKey ? [...pickedWalls] : [];              // Shift adds to the walls picked
  selectBuilding(null);

  const isDrag = Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 5;
  if (isDrag) {
    const [x1, x2] = [dragStart.x, e.clientX].sort((a, b) => a - b);
    const [y1, y2] = [dragStart.y, e.clientY].sort((a, b) => a - b);
    for (const v of units.filter(u => u.owner === me)) {
      const { x: sx, y: sy } = screenPosition(v.group, 0.7);
      if (sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) setSelected(v, true);
    }
    if (!selectedUnits().length) {                               // a box over nothing but wall picks it
      for (const b of buildings.filter(ownWall)) {
        const { x: sx, y: sy } = screenPosition(b.group, 1);
        if (!walls.includes(b) && sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) walls.push(b);
      }
      if (walls.length) pickWalls(walls);
    }
  } else {
    aim(e);
    // Include buildings so you cannot click units through them
    const live = [...buildings, ...units, ...bears].filter(item => item.group.visible);
    const solid = live.map(item => item.group).concat(live.flatMap(item => item.foundation ?? []));
    const hit = raycaster.intersectObjects(solid)
      .find(h => !h.object.isSprite && h.object.geometry.type !== 'RingGeometry');
    const { building } = hit?.object.userData ?? {};
    const unit = hit?.object.userData.unit ?? hit?.object.userData.bear;
    if (unit) {
      if (unit.owner === me) setSelected(unit, true);
      else { inspected = unit; selectBuilding(null); }                // someone else's unit: just look at its card
      if (unit.owner === me && pressedTwice(unit, e.timeStamp)) {
        const centre = unit.group.position;
        units.filter(v => v.owner === me && v.type === unit.type && v.group.position.distanceTo(centre) <= SAME_TYPE_RADIUS)
          .forEach(v => setSelected(v, true));
      }
    }
    else if (building) {
      units.forEach(v => setSelected(v, false));
      if (walls.length && ownWall(building)) {
        pickWalls(walls.includes(building) ? walls.filter(w => w !== building) : [...walls, building]);
      } else {
        selectBuilding(building);
        if (building.owner === me && building.progress >= 1 && TRAINS[building.type] && pressedTwice(building.id, e.timeStamp)) selectSimilar(building);
      }
    } else if (walls.length) pickWalls(walls);
  }

  dragStart = null;
  selectBox.style.display = 'none';
  updateStatus();
});

canvas.addEventListener('pointercancel', () => {
  dragStart = null;
  selectBox.style.display = 'none';
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + Math.sign(e.deltaY) * 4, 12, 90);
}, { passive: false });

// ---------- Pointers ----------
// Small pixel pictures, drawn twice the size: a sword to attack, a hammer to build, a compass to discover
function drawPointer(rows, colors, hotX, hotY) {
  const image = document.createElement('canvas');
  image.width = image.height = 32;
  const paint = image.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (!colors[letter]) return;
    paint.fillStyle = colors[letter];
    paint.fillRect(x * 2, y * 2, 2, 2);
  }));
  return `url(${image.toDataURL()}) ${hotX} ${hotY}, pointer`;
}
const POINTERS = {
  attack: drawPointer([
    'kkk.............', 'kwwk............', 'kwwwk...........', '.kwwwk..........', '..kwwwk.........',
    '...kwwwk........', '....kwwwk.......', '.....kwwwk..kk..', '......kwwwkkyk..', '.......kwwwyk...',
    '........kwyk....', '.......kyykbk...', '......kyk.kbbk..', '......kk...kbbk.', '............kyk.', '.............k..',
  ], { k: '#1b1b1b', w: '#e8eef2', y: '#d8a92e', b: '#7a4a24' }, 1, 1),
  build: drawPointer([
    '................', '...kkkkkk.......', '..kggggggk......', '.kgggggggk......', '.kggkkgggk......',
    '.kkk..kbbk......', '.......kbk......', '.......kbbk.....', '........kbbk....', '.........kbbk...',
    '..........kbbk..', '...........kbbk.', '............kbk.', '.............k..', '................', '................',
  ], { k: '#1b1b1b', g: '#b9c0c6', b: '#8a5a2b' }, 6, 6),
  discover: drawPointer([
    '......kkkk......', '....kkyyyykk....', '...kyywwwwyyk...', '..kywwwrrwwwyk..', '.kywwwwrrwwwwyk.',
    '.kywwwwrrwwwwyk.', 'kywwwwwrrwwwwwyk', 'kywwwwwkkwwwwwyk', 'kywwwwwggwwwwwyk', 'kywwwwwggwwwwwyk',
    '.kywwwwggwwwwyk.', '.kywwwwggwwwwyk.', '..kywwwggwwwyk..', '...kyywwwwyyk...', '....kkyyyykk....', '......kkkk......',
  ], { k: '#1b1b1b', y: '#d8a92e', w: '#f4ecd8', r: '#d63a3a', g: '#5a6470' }, 16, 16),
};

let pointerClock = 0;
function updatePointer(dt) {
  if ((pointerClock -= dt) > 0) return;
  pointerClock = 0.1;
  const kind = pointerKind();
  if (canvas.dataset.pointer !== kind) {
    canvas.dataset.pointer = kind;
    canvas.style.cursor = POINTERS[kind] ?? '';
  }
}
function pointerKind() {
  if (!started || !mouse || dragStart) return '';
  if (placing) return 'build';
  if (aiming) return 'attack';
  const chosen = selectedUnits().filter(u => u.owner === me);
  if (!chosen.length) return '';
  if (chosen.some(u => u.type === 'discoverer') && pointedArea() >= 0) return 'discover';
  aim(mouse);
  const under = buildingUnder()[0];
  if (chosen.some(u => u.damage || u.siege) && (pickAt(mouse, units.filter(u => u.owner.team !== me.team), 0.9, 30) ||
    pickAt(mouse, bears, 0.8, 45) || (under && under.owner.team !== me.team))) return 'attack';
  if (chosen.some(u => u.type === 'villager') && under?.owner === me && under.progress < 1) return 'build';
  return '';
}

// ---------- Keyboard ----------
const keys = new Set();
addEventListener('keydown', e => {
  if (!started) return;
  keys.add(e.code);
  if (e.repeat) return;
  shortcut(e);
  if (macro(e)) return;
  const times = e.shiftKey ? queueMax(activeBuilding ?? {}) : 1;
  const queue = type => { for (let i = 0; i < times; i++) train(type); };
  if (e.code === 'KeyH') startPlacing('house');
  if (e.code === 'KeyM') startPlacing('mill');
  if (e.code === 'KeyF') startPlacing('post');
  if (e.code === 'KeyK') startPlacing('dock');
  if (e.code === 'KeyL') startPlacing('wall');
  if (e.code === 'Digit0') startPlacing('townCenter');
  if (e.code === 'Minus') startPlacing('cottonFarm');
  const extra = { KeyU: 'lumberCamp', KeyI: 'miningCamp', KeyP: 'market', KeyJ: 'bridge', KeyY: 'stable',
    KeyO: 'workshop', KeyN: 'blacksmith', BracketLeft: 'tower', BracketRight: 'healer', Backslash: 'outpost' }[e.code];
  if (extra) startPlacing(extra);
  if (e.code === 'Semicolon') startPlacing('mine');
  const actions = { KeyZ: ['sellWood', 'toggle', 'makeGate', 'advance'], KeyX: ['sellFood', 'eject'] }[e.code];
  if (activeBuilding?.type === 'blacksmith' && (e.code === 'KeyZ' || e.code === 'KeyX')) showTab(e.code === 'KeyZ' ? 'units' : 'buildings');
  if ((e.code === 'Delete' || e.code === 'Backspace') && activeBuilding) act('demolish');
  if (e.code === 'Equal') startPlacing('fortress');
  for (const name of actions ?? []) for (let i = 0; i < times; i++) act(name);
  if (e.code === 'KeyG') queue('boat');
  if (e.code === 'KeyG') toggleGuns();
  if (e.code === 'KeyB') startPlacing('barracks');
  if (e.code === 'KeyV') queue('villager');
  if (e.code === 'KeyT') {
    queue('soldier');
    queue('warboat');
  }
  if (e.code === 'KeyR') queue('archer');
  if (e.code === 'KeyZ') {
    queue('horseman');
    queue('culverin');
  }
  if (e.code === 'KeyX') {
    queue('horseArcher');
    queue('ram');
    queue('mortar');
  }
  if (e.code === 'KeyC') {
    queue('cannon');
    queue('scout');
    queue('musketeer');
    queue('knight');
  }
  if (e.code === 'Enter') {
    e.preventDefault();
    issue({ type: 'bell' });
  }
  if (e.code === 'Quote') {
    soundOn = !soundOn;
    try { localStorage.setItem('empireSound', soundOn ? 'on' : 'off'); } catch { /* private windows */ }
    showMessage(`Sound ${soundOn ? 'on' : 'off'}`);
  }
  if (e.code === 'KeyE') {                    // the next stance for the selected soldiers
    const army = selectedUnits().filter(u => u.owner === me && u.damage && !u.water && !u.siege);
    if (army.length) {
      const names = Object.keys(STANCES);
      const value = names[(names.indexOf(army[0].stance ?? 'aggressive') + 1) % names.length];
      issue({ type: 'stance', units: army.map(u => u.id), value });
      for (const u of army) u.stance = value;
      showMessage(`Stance: ${STANCES[value]}`);
    }
  }
  if (e.code === 'Escape') {
    if (placing || aiming) cancelPlacing();
    else selectOnly([]);
  }
});
addEventListener('keyup', e => {
  if (e.code.startsWith('Alt')) e.preventDefault();       // Alt is used for attack-move, not the browser menu
  keys.delete(e.code);
});
addEventListener('blur', () => keys.clear());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- Minimap ----------
const minimap = document.getElementById('minimap');
const mapPaint = minimap.getContext('2d');
const mapLand = document.createElement('canvas');        // ground and river, painted once
const mapShade = document.createElement('canvas');       // the darkness
mapLand.width = mapLand.height = minimap.width;
let mapClock = 0;
const onMinimap = v => (v / MAP_SIZE + 0.5) * minimap.width;

function paintMapLand() {
  const paint = mapLand.getContext('2d'), size = minimap.width, scale = size / MAP_SIZE;
  const open = [...grown.keys()].filter(i => me.out || isOpen(i, me.team));
  paint.fillStyle = '#000';
  paint.fillRect(0, 0, size, size);
  const picture = (canvas, box) => paint.drawImage(canvas, onMinimap(box.x0), onMinimap(box.z0),
    (box.x1 - box.x0) * scale + 0.5, (box.z1 - box.z0) * scale + 0.5);
  picture(groundCanvas, heartBox());
  for (const i of open) picture(grown.get(i).canvas, regionBox(i));
  const seen = (x, z) => inHeart(x, z) || me.out || opened(x, z, me.team);
  for (const hill of hills) {
    if (!seen(hill.x, hill.z)) continue;
    paint.fillStyle = '#8fbc58';
    paint.beginPath();
    paint.arc(onMinimap(hill.x), onMinimap(hill.z), (hill.flat + hill.slope * 0.6) * scale, 0, Math.PI * 2);
    paint.fill();
  }
  paint.fillStyle = '#c9aa70';
  for (let x = -HEART / 2; x < HEART / 2; x += 2) {
    for (const z of [-roadV(Math.abs(x)), roadV(Math.abs(x))]) paint.fillRect(onMinimap(x), onMinimap(z) - 2, 2 * scale + 1, 4);
  }
  landGrid.forEach((kind, i) => {
    if (!kind) return;
    const x = (i % LAND_CELLS) * BLOCK - MAP_SIZE / 2, z = Math.floor(i / LAND_CELLS) * BLOCK - MAP_SIZE / 2;
    if (!seen(x + 1, z + 1)) return;
    paint.fillStyle = kind === ROCK ? '#8d8a80' : '#2f7fc1';
    paint.fillRect(onMinimap(x), onMinimap(z), BLOCK * scale + 0.5, BLOCK * scale + 0.5);
  });
  for (const c of cliffs) {
    if (!seen((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)) continue;
    paint.fillStyle = '#85827a';
    paint.fillRect(onMinimap(c.x0), onMinimap(c.z0), (c.x1 - c.x0) * scale, (c.z1 - c.z0) * scale);
  }
  for (const r of ravines) {
    if (!seen((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)) continue;
    paint.fillStyle = '#3f3d36';
    paint.fillRect(onMinimap(r.x0), onMinimap(r.z0), (r.x1 - r.x0) * scale, (r.z1 - r.z0) * scale);
  }
  if (streamMask) {
    paint.fillStyle = '#2f7fc1';
    for (let j = 0; j < streamSide; j += 2) for (let i = 0; i < streamSide; i += 2) {
      if (streamMask[j * streamSide + i] && seen(i / 2 - HEART / 2, j / 2 - HEART / 2)) paint.fillRect(onMinimap(i / 2 - HEART / 2), onMinimap(j / 2 - HEART / 2), scale * 1 + 0.6, scale * 1 + 0.6);
    }
  }
  const strip = (z1, z2, color) => {
    paint.fillStyle = color;
    for (let z = z1; z < z2; z += RIVER_BLOCK) {
      if (!seen(riverX(z), z + 0.5)) continue;
      paint.fillRect(onMinimap(riverX(z) - RIVER_HALF), onMinimap(z), RIVER_HALF * 2 * scale, RIVER_BLOCK * scale + 1);
    }
  };
  strip(-MAP_SIZE / 2, MAP_SIZE / 2, '#2f7fc1');
  for (const z of FORDS) strip(z - FORD_HALF, z + FORD_HALF, '#8fc7d9');
}

// Where the edges of the screen meet the ground
const corner = new THREE.Raycaster();
const flatGround = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function viewCorners() {
  return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => {
    corner.setFromCamera(new THREE.Vector2(x, y), camera);
    return corner.ray.intersectPlane(flatGround, new THREE.Vector3()) ?? cameraFocus.clone();
  });
}

function drawMinimap(dt) {
  if ((mapClock -= dt) > 0) return;
  mapClock = 0.15;
  const size = minimap.width, scale = size / MAP_SIZE;
  const dot = (x, z, half, color) => {
    mapPaint.fillStyle = color;
    mapPaint.fillRect(onMinimap(x) - half, onMinimap(z) - half, half * 2, half * 2);
  };
  const colour = hex => '#' + hex.toString(16).padStart(6, '0');
  mapPaint.drawImage(mapLand, 0, 0);
  for (const node of nodes) {
    if (node.kind !== 'wood' && !node.fish) dot(node.x, node.z, 2, node.kind === 'gold' ? '#ffd23c' : node.kind === 'metal' ? '#b9cbdc' : '#e0486a');
  }
  if (fogActive()) {
    if (mapShade.width !== FOG_CELLS) mapShade.width = mapShade.height = FOG_CELLS;
    const paint = mapShade.getContext('2d'), image = paint.createImageData(FOG_CELLS, FOG_CELLS);
    for (let i = 0; i < fogPixels.length; i += 4) image.data[i + 3] = 255 - fogPixels[i];
    paint.putImageData(image, 0, 0);
    mapPaint.drawImage(mapShade, 0, 0, size, size);
  }
  // remembered buildings stay marked, unseen ones never show
  for (const b of buildings) {
    if (known(b)) dot(b.x, b.z, Math.max(3, b.half * scale), colour(b.owner.color));
  }
  for (const site of sites) {
    if (!explored(site.x, site.z)) continue;
    const x = onMinimap(site.x), y = onMinimap(site.z);
    if (site.kind === 'giant') {
      if (!site.done) {
        mapPaint.fillStyle = '#e0702f';
        mapPaint.fillRect(x - 4, y - 4, 8, 8);
      }
    } else if (site.kind === 'relic') {
      if (!site.done && site.group.visible) {
        mapPaint.fillStyle = '#d9a8ff';
        mapPaint.fillRect(x - 3, y - 3, 6, 6);
      }
    } else if (site.kind === 'post') {
      mapPaint.fillStyle = '#fff';
      mapPaint.fillRect(x - 5, y - 5, 10, 10);
      mapPaint.fillStyle = site.shown ? colour(site.shown.color) : site.standing ? '#8a6236' : '#c9aa70';
      mapPaint.fillRect(x - 3, y - 3, 6, 6);
    } else {
      mapPaint.fillStyle = site.looted ? '#77746a' : '#4fe3d0';
      mapPaint.beginPath();
      mapPaint.moveTo(x, y - 6); mapPaint.lineTo(x + 6, y); mapPaint.lineTo(x, y + 6); mapPaint.lineTo(x - 6, y);
      mapPaint.fill();
    }
  }
  for (const u of units) {
    if (!u.group.visible) continue;
    const { x, z } = u.group.position, hero = u.type === 'discoverer';
    if (hero) dot(x, z, 4.5, '#ffd23c');
    dot(x, z, hero ? 3 : 2.5, colour(u.owner.color));
  }
  for (const bear of bears) if (bear.group.visible) dot(bear.group.position.x, bear.group.position.z, 2, bear.guard ? '#e0a020' : bear.deer ? '#c9a46a' : '#5a3418');
  for (const cart of carts) if (cart.group.visible) dot(cart.group.position.x, cart.group.position.z, 3, '#ffffff');

  mapPaint.strokeStyle = '#fff';
  mapPaint.lineWidth = 2;
  mapPaint.beginPath();
  viewCorners().forEach((p, i) => mapPaint[i ? 'lineTo' : 'moveTo'](onMinimap(p.x), onMinimap(p.z)));
  mapPaint.closePath();
  mapPaint.stroke();
}

function minimapSpot(e) {
  const rect = minimap.getBoundingClientRect(), limit = MAP_SIZE / 2 - 1;
  const at = (v, from, length) => THREE.MathUtils.clamp(((v - from) / length - 0.5) * MAP_SIZE, -limit, limit);
  return { x: at(e.clientX, rect.left + 3, rect.width - 6), z: at(e.clientY, rect.top + 3, rect.height - 6) };
}
function lookThere(e) {
  const { x, z } = minimapSpot(e);
  cameraFocus.set(x, 0, z);
  mapClock = 0;
}
minimap.addEventListener('pointerdown', e => {
  e.preventDefault();
  e.stopPropagation();
  if (e.button === 2) {
    const ids = units.filter(u => u.selected && u.owner === me).map(u => u.id);
    if (ids.length) issue({ type: 'order', units: ids, ...minimapSpot(e) });
    return;
  }
  minimap.setPointerCapture(e.pointerId);
  lookThere(e);
});
minimap.addEventListener('pointermove', e => { if (minimap.hasPointerCapture(e.pointerId)) lookThere(e); });
minimap.addEventListener('contextmenu', e => e.preventDefault());


// ---------- Button tips ----------
// Right-click a menu button for a small card about it (it never does the button's job)
const tipCard = document.createElement('div');
Object.assign(tipCard.style, { position: 'fixed', zIndex: 20, display: 'none', pointerEvents: 'none', background: 'rgba(40,24,10,.94)',
  border: '2px solid #c9a35a', borderRadius: '6px', color: '#fff', font: '12px/1.35 sans-serif', padding: '6px 9px', maxWidth: '250px' });
document.body.append(tipCard);
const relation = owner => owner === me ? 'yours' : owner.team === me.team ? `${owner.name} (ally)` : `${owner.name} (enemy)`;

// A tip over each menu button: what it is, what it does, how strong it is
const costWords = cost => Object.entries(cost ?? {}).map(([k, n]) => `${n} ${k === 'metal' ? 'iron' : k}`).join(', ');
function tipFor(button) {
  const { build, train, action } = button.dataset;
  const key = build ?? train ?? action;
  if (build) {
    const cost = costWords(COSTS[build]);
    return [`<b>${BUILDING_NAMES[build] ?? build}</b>`, BUILDING_NOTES[build], cost && `Costs ${cost}`, BUILDING_HP[build] && `Health ${BUILDING_HP[build]} · builds in ${BUILDINGS[build]?.buildTime ?? '?'} s (one villager)`];
  }
  if (train) {
    const s = STATS[train] ?? {};
    const range = s.range ? ` · range ${s.range}` : '';
    return [`<b>${TITLES[train] ?? train}</b>`, `Costs ${costWords(COSTS[train])} · ${popCost(train)} pop · trains in ${TRAIN_TIMES[train] ?? DEFAULT_TRAIN_TIME} s`,
      `Health ${s.hp} · attack ${s.siege ?? s.damage}${range} · speed ${s.speed}`, `Armor ${armorOf(train, 'melee')} / ${armorOf(train, 'pierce')} (melee / pierce)`];
  }
  if (UPGRADES[key]) return [`<b>${UPGRADES[key].name}</b>`, upgradeNote(key).replace(/^ \(|\)$/g, ''), `Costs ${costWords(COSTS[key])}`, UPGRADES[key].needs && `Needs ${UPGRADES[UPGRADES[key].needs].name}`];
  if (SHIPMENTS[key]) return [`<b>${SHIPMENTS[key].name}</b>`, 'A crate arrives at the town center; villagers unpack it', `Costs ${SHIPMENTS[key].xp} xp`];
  if (key === 'advance') return [`<b>Advance to the next age</b>`, 'Unlocks new buildings, units and upgrades', `Costs ${costWords(COSTS.advance)}`];
  return [];
}
menu.addEventListener('contextmenu', e => {
  e.preventDefault();
  const button = e.target.closest('button');
  const lines = button ? tipFor(button).filter(Boolean) : [];
  if (!lines.length) { tipCard.style.display = 'none'; return; }
  tipCard.innerHTML = lines.join('<br>');
  tipCard.style.display = 'block';
  const r = button.getBoundingClientRect();
  tipCard.style.left = Math.max(4, Math.min(r.left, innerWidth - 260)) + 'px';
  tipCard.style.top = Math.max(4, r.top - tipCard.offsetHeight - 8) + 'px';
});
addEventListener('pointerdown', () => { tipCard.style.display = 'none'; }, true);

// ---------- Routes, patrol, finders ----------
// Each unit keeps a list of stops (u.route); when it is standing free, it sets off for the next one
function startLeg(u, point) {
  moveUnits([u], point);
  if (point.march && (u.damage || u.siege) && u.type !== 'villager') {
    u.march = (u.formDest ?? u.path.at(-1))?.clone() ?? new THREE.Vector2(point.x, point.z);
    u.marchTries = 0;
  }
}
function updateRoutes() {
  for (const u of units) {
    if (!u.route && !u.patrol) continue;
    if (u.board || u.unload || u.target || u.march || u.path.length || u.formGroup) continue;      // nor while lining up with a block
    if (!u.route?.length && u.patrol) u.route = u.patrol.map(q => ({ ...q }));
    if (!u.route?.length) { u.route = null; continue; }
    startLeg(u, u.route.shift());
  }
}

// This screen's own record of the stops it has given, so it can draw them (a friend's game does not send them)
const plans = new Map();
function notePlan(c) {
  if (c.type === 'stop') { for (const id of c.units) plans.delete(id); return; }
  if (c.type !== 'order' || c.x == null) return;
  const queued = c.queue && !c.foe && !c.target && !c.prey && !c.friend && !c.tower && !c.cotton && !c.site && !c.source;
  for (const id of c.units) plans.set(id, queued ? [...(plans.get(id) ?? []), { x: c.x, z: c.z }] : [{ x: c.x, z: c.z }]);
}
const planLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffe14a, depthTest: false }));
planLine.renderOrder = 10;
planLine.frustumCulled = false;
scene.add(planLine);
const planDots = [];
function drawPlans() {
  for (const [id, points] of plans) {
    const u = units.find(v => v.id === id);
    if (!u || !u.group.visible && u.owner !== me) { plans.delete(id); continue; }
    while (points.length && Math.hypot(points[0].x - u.group.position.x, points[0].z - u.group.position.z) < 2.5) points.shift();
    if (!points.length) plans.delete(id);
  }
  const leader = selectedUnits().find(v => plans.get(v.id)?.length > 1 || (v.route?.length || v.patrol));
  const points = leader ? plans.get(leader.id) ?? [] : [];
  planDots.forEach(d => { d.visible = false; });
  if (!leader || points.length < 2) { planLine.visible = false; return; }
  const path = [leader.group.position, ...points.map(q => new THREE.Vector3(q.x, heightAt(q.x, q.z) + 0.3, q.z))];
  planLine.geometry.setFromPoints(path.map(q => new THREE.Vector3(q.x, q.y + 0.3, q.z)));
  planLine.visible = true;
  points.forEach((q, i) => {
    if (!planDots[i]) { planDots[i] = box(0.5, 0.5, 0.5, 0xffe14a); planDots[i].material = planDots[i].material.clone(); scene.add(planDots[i]); }
    planDots[i].visible = true;
    planDots[i].position.set(q.x, heightAt(q.x, q.z) + 0.5, q.z);
  });
}

// Attack-move by key: press, then left-click the ground
let marchArmed = false;
canvas.addEventListener('pointerdown', e => {
  if (!marchArmed) return;
  marchArmed = false;
  if (e.button !== 0) return;
  e.stopImmediatePropagation();
  aim(e);
  const hit = raycaster.intersectObjects([catcher, ...hillMeshes])[0];
  const mine = selectedUnits().filter(v => v.owner === me);
  if (hit && mine.length) issue({ type: 'order', march: true, queue: e.shiftKey, units: mine.map(u => u.id), x: hit.point.x, z: hit.point.z });
}, true);

const idleSoldier = v => v.owner === me && v.damage && v.type !== 'villager' && !v.water && !v.path.length && !v.target && !v.march && !v.board && !v.route?.length;
const myArmy = () => units.filter(v => v.owner === me && v.damage && v.type !== 'villager' && !v.water);
let idleSoldierIndex = 0;
function macro(e) {
  const ctrl = e.ctrlKey || e.metaKey;
  const act = fn => { e.preventDefault(); fn(); return true; };
  if (ctrl && e.shiftKey) {
    if (e.code === 'KeyS') return act(() => {
      const mine = selectedUnits().filter(v => v.owner === me);
      if (mine.length) issue({ type: 'stop', units: mine.map(u => u.id) });
    });
    if (e.code === 'KeyZ') return act(() => {
      if (!selectedUnits().some(v => v.owner === me)) return;
      marchArmed = true;
      showMessage('Attack-move: left-click the ground (Shift adds a stop)');
    });
    if (e.code === 'KeyP') return act(() => {
      const mine = selectedUnits().filter(v => v.owner === me && v.type !== 'villager');
      const points = plans.get(mine[0]?.id) ?? [];
      if (!points.length) return showMessage('Shift+right-click some stops first, then patrol');
      issue({ type: 'patrol', units: mine.map(u => u.id), points });
      showMessage('Patrolling: out along the stops and back');
    });
    if (e.code === 'Backquote') return act(() => {
      const idle = units.filter(v => v.owner === me && v.type === 'villager' && !v.path.length && !v.job && !v.gather && !v.target && !v.board && !v.farm);
      if (!idle.length) return showMessage('No idle villagers');
      selectOnly(idle);
      centreOn(idle);
    });
    if (e.code === 'F3') return act(() => {
      const army = myArmy();
      if (!army.length) return showMessage('No military units');
      selectOnly(army);
    });
  }
  if (ctrl && e.code === 'F3') return act(() => {
    const idle = units.filter(idleSoldier);
    if (!idle.length) return showMessage('No idle military');
    selectOnly(idle);
  });
  if (!ctrl && !e.shiftKey && !e.altKey) {
    if (e.code === 'F4') return act(() => {
      const idle = units.filter(idleSoldier);
      if (!idle.length) return showMessage('No idle military');
      const one = idle[idleSoldierIndex++ % idle.length];
      selectOnly([one]);
      centreOn([one]);
    });
    if (e.code === 'F3') return act(() => {
      const hero = units.find(v => v.owner === me && v.type === 'discoverer');
      if (!hero) return showMessage('No Discoverer');
      selectOnly([hero]);
      centreOn([hero]);
    });
    if (e.code === 'F1') return act(goHome);
  }
  return false;
}

// ---------- Trees outside the screen are not drawn ----------
// Three would skip each off-screen tree anyway, but only after visiting it; with thousands of trees it is cheaper to leave
// them out of the walk altogether. This only marks them (node.off); the fog pass, which sets every node's visibility each
// frame, then hides the marked ones. The margin keeps the shadows of trees just off the screen.
const cullFrustum = new THREE.Frustum(), cullMatrix = new THREE.Matrix4(), cullSphere = new THREE.Sphere();
let cullFrame = 0;
function cullTrees() {
  if (!started || gallery || (cullFrame++ & 1)) return;           // twice a second is plenty at 60 frames; every other frame
  camera.updateMatrixWorld();
  cullFrustum.setFromProjectionMatrix(cullMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  cullSphere.radius = 11;
  for (const node of nodes) {
    if (node.kind !== 'wood') continue;
    cullSphere.center.set(node.x, 0, node.z);
    node.off = !cullFrustum.intersectsSphere(cullSphere);
  }
}
