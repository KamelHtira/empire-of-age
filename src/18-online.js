'use strict';
// ---------- Online ----------
// The host's browser runs the only real game. It sends everyone the state of the world,
// and friends send back the same commands a local player gives.
const NET_VERSION = 53;                          // both sides must run the same copy of the game
const GAME_ID = 'empire-of-age-';
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';      // nothing that looks like something else
const SEND_EVERY = 1 / 15;
const WINDOW = 8;                  // most updates on their way to one friend before the host waits for them
const BACKLOG = 256e3;             // bytes still queued on this computer that also make it wait
const SILENT_HOST = 10000, SILENT_FRIEND = 25000;       // ms without a word before a link counts as dead
const RETRY_EVERY = 12000, MAX_TRIES = 15;              // a friend's attempts to get back in
let net = null;                                 // { peer, conns, host, code }
let sentAt = 0, lastHeard = 0, checkedAt = 0;
let hostCopy = {};                              // a friend's copy of the host's lists
// Everything goes over as one string of text: PeerJS's own packing runs out of stack on long lists
const wire = message => JSON.stringify(message);
const unwire = data => typeof data === 'string' ? JSON.parse(data) : data;
// Sends only over a link that is actually open
const deliver = (conn, message) => { if (conn?.open) conn.send(wire(message)); };

const netStatus = (id, text) => { field(id).textContent = text; };

function goOffline() {
  const old = net;
  net = null;
  old?.peer.destroy();
}
// Closing the host's tab ends the game for everyone, so ask first
addEventListener('beforeunload', e => {
  if (started && !guest && players.some(p => p.conn)) e.preventDefault();
});
addEventListener('pagehide', goOffline);

// Keeps the screen on during an online game, since a sleeping computer stops it
const stayAwake = () => { if (net) navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && started) stayAwake(); });

function hostOnline(tries = 0) {
  goOffline();
  if (!window.Peer) return netStatus('code', 'Online play could not load. Check your internet and reload.');
  netStatus('code', 'Getting a join code...');
  const code = Array.from({ length: 5 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
  const mine = net = { peer: new Peer(GAME_ID + code), conns: new Set(), code };
  mine.peer.on('open', () => netStatus('code', `Join code: ${code}. Friends choose Join game and type it in.`));
  mine.peer.on('error', error => {
    if (net !== mine || started) return;          // a running game keeps its links whatever the broker says
    if (error.type === 'unavailable-id' && tries < 3) return hostOnline(tries + 1);
    netStatus('code', `Online play is not available (${error.type}). You can still play with test towns.`);
  });
  // Friends need the host listed to get back in, so keep trying
  mine.peer.on('disconnected', () => setTimeout(() => {
    if (net === mine && !mine.peer.destroyed && mine.peer.disconnected) mine.peer.reconnect();
  }, 2000));
  mine.peer.on('connection', conn => {
    conn.on('data', data => fromGuest(conn, unwire(data)));
    conn.on('close', () => guestLeft(conn));
  });
}

// Turn a friend away, giving the message time to arrive
function refuse(conn, reason) {
  net?.conns.delete(conn);
  conn.send({ t: 'refused', reason });
  setTimeout(() => conn.close(), 500);
}

// Someone who dropped out takes their town back
function rejoin(conn, data) {
  const name = String(data.name ?? '').slice(0, 16), token = String(data.token ?? '');
  const away = players.filter(p => p.friend && !p.conn);
  const player = players.find(p => p.friend && token && p.token === token)
    ?? away.find(p => p.name === name) ?? (away.length === 1 ? away[0] : undefined);
  if (!player) return refuse(conn, 'That game has already started');
  if (player.conn) {                                  // the old link had not been noticed as dead yet
    net.conns.delete(player.conn);
    player.conn.close();
  }
  net.conns.add(conn);
  Object.assign(player, { conn, token });
  welcome(player);
  for (const each of players) if (each !== player) tell(each, `${player.name} is back`);
}

function fromGuest(conn, data) {
  conn.heard = performance.now();
  if (data?.t === 'hello') {
    if (net.conns.has(conn)) return;
    if (data.v !== NET_VERSION) return refuse(conn, 'You and the host have different copies of the game');
    if (started) return rejoin(conn, data);
    if (lobby.seats.length >= COLOURS.length) {
      // A friend takes a test town's place
      const test = lobby.seats.findLastIndex((seat, i) => i && !seat.conn);
      if (test < 0) return refuse(conn, 'That game is full');
      lobby.seats.splice(test, 1);
    }
    net.conns.add(conn);
    lobby.seats.push({ name: String(data.name ?? '').slice(0, 16), team: defaultTeam(lobby.seats.length), conn,
      token: String(data.token ?? '') });
    drawSeats();
  } else if (!net.conns.has(conn)) {
    return;
  } else if (data?.t === 'team' && !started) {
    const seat = lobby.seats.find(s => s.conn === conn);
    if (seat && data.team >= 1 && data.team <= lobby.teams) seat.team = Math.floor(data.team);
    drawSeats();
  } else if (data?.t === 'ack') {
    const link = players.find(p => p.conn === conn)?.link;
    if (link) link.acked = Math.max(link.acked, Number(data.n) || 0);
  } else if (data?.t === 'cmd' && started) {
    const player = players.find(p => p.conn === conn);
    try {
      if (player) execute(player, data.command);
    } catch (error) {
      console.warn('Ignored a bad command', error);
    }
  }
}

function guestLeft(conn) {
  if (!net?.conns.delete(conn)) return;
  if (!started) {
    lobby.seats = lobby.seats.filter(seat => seat.conn !== conn);
    return drawSeats();
  }
  const player = players.find(p => p.conn === conn);
  if (!player) return;
  player.conn = undefined;                        // their town stays and defends itself
  for (const each of players) {
    tell(each, `${player.name} lost connection. ${each === me ? `They can rejoin with code ${net.code}` : 'Their town defends itself'}`);
  }
}

function sendLobby() {
  if (lobby.role !== 'host' || !net || started) return;
  const seats = lobby.seats.map(seat => ({ name: seat.name, team: seat.team, friend: Boolean(seat.conn), ai: seat.ai ?? null }));
  lobby.seats.forEach((seat, you) => deliver(seat.conn, { t: 'lobby', teams: lobby.teams, seats, you }));
}

function joinOnline(name, typed) {
  const code = typed.trim().toUpperCase();
  if (!code) return netStatus('joinStatus', 'Type the code your friend gave you');
  if (!window.Peer) return netStatus('joinStatus', 'Online play could not load. Check your internet and reload.');
  goOffline();
  netStatus('joinStatus', 'Connecting...');
  let token = sessionStorage.getItem('empireToken');          // says which town is ours when we come back
  if (!token) sessionStorage.setItem('empireToken', token = Math.random().toString(36).slice(2));
  const mine = net = { peer: new Peer(), conns: new Set(), code, name, token, tries: 0, lostAt: 0 };
  hostCopy = {};
  connectTo(mine);
  setTimeout(() => {
    if (!mine.joined) failJoin(mine, 'No answer. Check the code, or your network may block the connection.');
  }, 30000);
}

function failJoin(mine, text) {
  if (net !== mine || started) return;
  goOffline();
  showScreen('join');
  netStatus('joinStatus', text);
}

function connectTo(mine) {
  const peer = mine.peer;
  peer.on('error', error => {
    if (mine.peer === peer) failJoin(mine, error.type === 'peer-unavailable' ? 'No game has that code' : `Could not connect (${error.type})`);
  });
  peer.on('open', () => {
    if (net !== mine || mine.peer !== peer) return;
    const conn = mine.host = peer.connect(GAME_ID + mine.code, { reliable: true });
    conn.on('open', () => deliver(conn, { t: 'hello', v: NET_VERSION, name: mine.name, token: mine.token }));
    conn.on('data', data => { if (net === mine && mine.host === conn) fromHost(unwire(data), text => failJoin(mine, text)); });
    conn.on('close', () => {
      if (net !== mine || mine.host !== conn) return;
      if (!started) return failJoin(mine, 'The host closed the game');
      lostHost();
    });
  });
}

function lostHost() {
  if (!net || net.over || net.lostAt) return;
  net.lostAt = performance.now();
  net.tries = 0;
  reconnect();
}

// A fresh connection each time: after a network change the old one is no use
function reconnect() {
  const mine = net;
  if (mine.tries >= MAX_TRIES) return giveUp('Could not get back to the game.');
  mine.tries++;
  mine.tried = performance.now();
  mine.host = null;
  mine.peer.destroy();
  mine.peer = new Peer();
  connectTo(mine);
  showMessage('Connection lost. Reconnecting...');
}

function giveUp(text) {
  net.over = true;
  net.lostAt = 0;
  showBanner('Disconnected', text);
}

// Called about once a second, even in a tab that is not being shown
function checkLinks() {
  const now = performance.now();
  if (now - checkedAt < 1000) return;
  const slept = now - checkedAt > 5000;            // this computer was asleep or stuck: blame nobody yet
  checkedAt = now;
  if (!net || !started) return;
  if (!guest) {
    for (const { conn } of players) {
      if (!conn) continue;
      if (slept) conn.heard = now;
      else if (now - conn.heard > SILENT_FRIEND) {
        guestLeft(conn);
        conn.close();
      }
    }
  } else if (net.over) {
    return;
  } else if (net.lostAt) {
    if (now - net.tried > RETRY_EVERY) reconnect();
  } else if (slept) {
    lastHeard = now;
  } else {
    deliver(net.host, { t: 'ping' });
    if (now - lastHeard > SILENT_HOST) lostHost();
  }
}

function fromHost(data, fail) {
  lastHeard = performance.now();
  if (data.t === 'lobby') {
    const first = !net.joined;
    net.joined = true;
    if (first) openLobby('guest');
    Object.assign(lobby, { teams: data.teams, seats: data.seats, you: data.you });
    field('teams').value = String(data.teams);
    drawSeats();
  } else if (data.t === 'refused') {
    if (started) giveUp(data.reason);
    else fail(data.reason);
  } else if (data.t === 'start' || (data.t === 'state' && guest)) {
    const full = data.t === 'start';
    if (full) hostCopy = {};
    const state = unpack(data.d, full);
    if (data.s !== undefined && !full) seasonSync(data.s);
    net.joined = true;
    if (net.lostAt) {
      net.lostAt = 0;
      showMessage('Back in the game');
    }
    try {
      if (full && !started) becomeGuest({ ...data, state });
      else applyState(state);
    } finally {
      deliver(net.host, { t: 'ack', n: data.n });       // tells the host we have kept up
    }
  } else if (data.t === 'msg') {
    showMessage(data.text);
  } else if (data.t === 'banner') {
    showBanner(data.title, data.text);
  }
}

// ---------- The world, as messages ----------
const round = n => Math.round(n * 100) / 100;
const ref = item => item?.id ?? 0;
const nodeEntry = n => [n.id, n.kind, n.fish ? 1 : 0, n.x, n.z, n.left, n.max, n.meat ? 1 : 0, n.crate ? 1 : 0];

// Each list in the world is made of rows that start with the thing's number. For every friend the host
// remembers what it last sent them: new rows go whole, changed ones as [number, place, value, ...].
const LISTS = ['nodes', 'buildings', 'units', 'bears', 'sites', 'carts'];
const WHOLE = ['unlimited', 'players', 'frontier'];       // sent again only when something in them changes
const comparable = v => v !== null && typeof v === 'object' ? JSON.stringify(v) : v;

function pack(state, sent) {
  const out = { shots: state.shots };
  for (const name of WHOLE) {
    const now = JSON.stringify(state[name]);
    if (sent[name] === now) continue;
    sent[name] = now;
    out[name] = state[name];
  }
  for (const name of LISTS) {
    const before = sent[name] ??= new Map(), present = new Set(), added = [], edited = [], gone = [];
    for (const row of state[name]) {
      const id = row[0], values = row.map(comparable), old = before.get(id);
      present.add(id);
      before.set(id, values);
      if (!old) {
        added.push(row);
        continue;
      }
      const change = [id];
      for (let i = 1; i < values.length; i++) if (!Object.is(values[i], old[i])) change.push(i, row[i]);
      if (change.length > 1) edited.push(change);
    }
    for (const id of before.keys()) {
      if (present.has(id)) continue;
      before.delete(id);
      gone.push(id);
    }
    if (added.length || edited.length || gone.length) out[name] = [added, edited, gone];
  }
  return out;
}

// The other end: a friend's screen rebuilds the whole state from the changes
function unpack(data, full) {
  const state = { shots: data.shots ?? [] };
  for (const name of WHOLE) state[name] = hostCopy[name] = data[name] ?? hostCopy[name];
  for (const name of LISTS) {
    const rows = hostCopy[name] ??= new Map();
    const [added, edited, gone] = data[name] ?? [[], [], []];
    for (const id of gone) rows.delete(id);
    for (const row of added) rows.set(row[0], row);
    const changed = [...added];
    for (const [id, ...pairs] of edited) {
      const row = [...rows.get(id)];
      for (let i = 0; i < pairs.length; i += 2) row[pairs[i]] = pairs[i + 1];
      rows.set(id, row);
      changed.push(row);
    }
    state[name] = name === 'nodes'               // resources are applied as changes, not as a list
      ? { changed, gone: full ? nodes.map(n => n.id).filter(id => !rows.has(id)) : gone }
      : [...rows.values()];
  }
  return state;
}

function snapshot() {
  const held = [...buildings, ...units].flatMap(host => (host.passengers ?? []).map(unit => [unit, host.id]));
  return {
    unlimited,
    players: players.map(p => [p.name, p.color, p.team, p.stock, [...p.upgrades], p.age, p.advancing, p.ringing, p.out, round(p.heroBack ?? 0), Math.ceil(p.snipeWait ?? 0), [p.tally.earned, p.tally.slain, p.tally.razed]]),
    nodes: nodes.map(nodeEntry),
    buildings: buildings.map(b => [b.id, b.type, players.indexOf(b.owner), b.x, b.z, b.progress, round(b.hp), b.queue,
      round(b.trained), b.raised ? 1 : 0, b.gate?.axis ?? '', b.gate ? Math.min(...b.gate.cells.map(c => c.id)) : 0,
      b.made ?? 0, b.range ?? 0, b.rally ? [b.rally.point.x, b.rally.point.y, ref(b.rally.bear)] : 0, b.look]),
    units: [...units.map(unit => [unit, 0]), ...held].map(([v, holder]) => [v.id, v.type, players.indexOf(v.owner), holder,
      round(v.group.position.x), round(v.group.position.y), round(v.group.position.z), round(v.group.rotation.y),
      round(v.hp), v.maxHp, v.path.length ? 1 : 0, v.working ? 1 : 0, v.hammered ? 1 : 0,
      ref(v.job), ref(v.gather), ref(v.target), ref(v.board), ref(v.farm), v.cargo.kind, v.cargo.amount,
      v.damage, v.siege ?? 0, v.speed, round(v.cooldown ?? 0), v.swings ?? 0, v.hitched ? 1 : 0, round(v.shift ?? 0)]),
    bears: bears.map(b => [b.id, round(b.group.position.x), round(b.group.position.z), round(b.group.rotation.y),
      round(b.hp), b.path.length ? 1 : 0, ref(b.target), b.swings ?? 0, b.guard ?? 0, b.guard ? b.home.x : 0, b.guard ? b.home.y : 0, b.deer ?? 0]),
    shots: shots.splice(0),
    sites: sites.map(siteEntry),
    carts: carts.map(cartEntry),
    frontier: frontierEntry(),
  };
}

// Everything a friend needs from nothing: at the start, and when they come back
function welcome(player) {
  player.link = { sent: {}, n: 1, acked: 0 };
  player.conn.heard = performance.now();
  deliver(player.conn, { t: 'start', you: players.indexOf(player), size: HEART, layout: BIG_LAYOUT ? HEART : 0, engine: ENGINE.on ? ENGINE.params : false, land: landList(), river: riverPoints,
    fords: naturalFords, fog: fogged, swift, winter, seasons, s: Math.round(seasonClock), n: 1, d: pack(snapshot(), player.link.sent) });
}

function sendStart() {
  players.filter(p => p.conn).forEach(welcome);
}

// Each friend is sent to at their own pace: a slow one is skipped, and catches up in one go later
function sendState() {
  const ready = players.filter(({ conn, link }) => conn?.open && link.n - link.acked < WINDOW &&
    (conn.dataChannel?.bufferedAmount ?? 0) < BACKLOG);
  if (!ready.length) {
    shots.length = 0;
    return;
  }
  const state = snapshot();
  for (const { conn, link } of ready) deliver(conn, { t: 'state', n: ++link.n, s: Math.round(seasonClock), d: pack(state, link.sent) });
}

// A friend swaps the map made when the page opened for the host's
function becomeGuest(data) {
  if (started) return;
  guest = true;
  setSwift(data.swift);
  setWinter(data.winter);
  setSeasons(data.seasons);
  seasonClock = data.s ?? 0;
  writePrices();
  buildWorld(data.size, data.land, data.layout ?? 0, null, data.engine ?? false);
  players.push(...data.state.players.map(([name, color, team]) => makePlayer(name, color, team)));
  me = players[data.you];
  document.getElementById('unlimited').disabled = true;
  riverPoints.splice(0, riverPoints.length, ...data.river);
  clearRiver();
  drawRiver(-HEART / 2, HEART / 2, 0.03, 0x2f7fc1);
  layFords(data.fords);
  for (const item of [...(treeGrid = null, navGrids = {}, nodes).splice(0), ...bears.splice(0)]) scene.remove(item.group);
  removeSites();
  fogged = data.fog;
  applyState(data.state);
  paintGround();                                 // the host's river and forests
  scatterScenery();
  enterGame();
}

// Makes this screen match what the host says
function applyState(state) {
  unlimited = state.unlimited;
  applyFrontier(state.frontier);
  applySites(state.sites);
  applyCarts(state.carts);
  document.getElementById('unlimited').textContent = `Unlimited: ${unlimited ? 'on' : 'off'}`;

  state.players.forEach(([, , , stock, upgrades, age, advancing, ringing, out, heroBack, snipeWait, tally], i) => {
    const player = players[i];
    const bought = upgrades.filter(key => !player.upgrades.has(key));
    const before = player.age;
    Object.assign(player, { stock, age, advancing, ringing, out, heroBack, snipeWait });
    if (tally) [player.tally.earned, player.tally.slain, player.tally.razed] = tally;
    if (player === me) updateSnipeButton();
    if (age !== before) for (const b of buildings) if (b.type === 'townCenter' && b.owner === player) newHall(b);
    for (const key of bought) {
      player.upgrades.add(key);
      everyone().filter(u => u.owner === player).forEach(u => strengthen(u, key));
    }
    if (!bought.length) return;
    dressBarriers();
    buildings.forEach(dressBuilding);
  });

  const nodeById = new Map(nodes.map(n => [n.id, n]));
  for (const id of state.nodes.gone) {
    const node = nodeById.get(id);
    if (!node) continue;
    scene.remove(node.group);
    (treeGrid = null, navGrids = {}, nodes).splice(nodes.indexOf(node), 1);
  }
  for (const [id, kind, fish, x, z, left, max, meat, crate] of state.nodes.changed) {
    let node = nodeById.get(id);
    if (!node) {
      if (fish) createFish(x, z);
      else if (meat) createCarcass(x, z);
      else if (crate) createCrate(kind, x, z, max);
      else createNode(kind, x, z);
      node = nodes.at(-1);
      node.id = id;
    }
    Object.assign(node, { left, max });
    if (left >= max) continue;
    node.group.scale.setScalar(0.5 + 0.5 * left / max);
  }

  const listed = new Set(state.buildings.map(entry => entry[0]));
  for (const b of buildings.filter(b => !listed.has(b.id))) {
    removeBuilding(b);
    if (b.healthBar) scene.remove(b.healthBar);
    for (let i = 0; i < 16; i++) {
      puff(b.x + (Math.random() - 0.5) * b.half * 2, Math.random() * 2, b.z + (Math.random() - 0.5) * b.half * 2, 1, 0x8a7a62);
    }
  }
  const gates = new Map();
  placeTogether(() => {
    for (const [id, type, owner, x, z, progress, hp, queue, trained, raised, axis, gateKey, made, range, rally, look] of state.buildings) {
      let b = buildings.find(item => item.id === id);
      if (!b) {
        b = placeBuilding(type, x, z, axis ? { axis, cells: [] } : undefined, players[owner], look);
        b.id = id;
      }
      b.worked = progress > b.progress;
      Object.assign(b, { progress, hp, queue, trained, made, raised: Boolean(raised) });
      if (range) b.range = range;
      b.rally = rally ? { point: new THREE.Vector2(rally[0], rally[1]), bear: bears.find(bear => bear.id === rally[2]) } : undefined;
      if (hp < b.maxHp) showHealth(b);
      if (axis) {
        if (!gates.has(gateKey)) gates.set(gateKey, { axis, cells: [] });
        b.gate = gates.get(gateKey);
        b.gate.cells.push(b);
        b.gate.cells.sort((p, q) => p[axis] - q[axis]);
      }
    }
  });

  const known = new Map(everyone().map(u => [u.id, u]));
  const present = new Set(state.units.map(entry => entry[0]));
  for (const [id, unit] of known) {
    if (present.has(id)) continue;
    setSelected(unit, false);
    if (units.includes(unit)) {
      units.splice(units.indexOf(unit), 1);
      fall(unit);
    }
    known.delete(id);
  }
  for (const [id, type, owner, , x, y, z, rot] of state.units) {
    if (known.has(id)) continue;
    const unit = spawn(type, x, z, players[owner]);
    unit.id = id;
    unit.group.position.y = y;
    unit.group.rotation.y = rot;
    known.set(id, unit);
  }

  const bearById = new Map(bears.map(b => [b.id, b]));
  const living = new Set(state.bears.map(entry => entry[0]));
  for (const bear of bears.filter(b => !living.has(b.id))) {
    if (bear.deer) scene.remove(bear.group);
    else fall(bear);
    bears.splice(bears.indexOf(bear), 1);
  }
  for (const [id, x, z, , , , , , guard, homeX, homeZ, deer] of state.bears) {
    if (bearById.has(id)) continue;
    if (guard) createGuard(homeX, homeZ, guard).group.position.set(x, 0, z);
    else if (deer) createDeer(x, z, deer === 2, true);
    else createBear(x, z);
    const bear = bears.at(-1);
    bear.id = id;
    bearById.set(id, bear);
  }

  // Now that everything exists, link it up
  const things = new Map([...nodes, ...buildings, ...bears, ...carts].map(item => [item.id, item]));
  for (const [id, unit] of known) things.set(id, unit);
  const thing = id => things.get(id) ?? null;

  for (const host of [...buildings, ...known.values()]) if (host.passengers) host.passengers.length = 0;
  units.length = 0;
  for (const [id, , , holder, x, y, z, rot, hp, maxHp, moving, working, hammered,
    job, gather, target, board, farm, kind, amount, damage, siege, speed, cooldown, swings, hitched, shift] of state.units) {
    const v = known.get(id);
    Object.assign(v, {
      hp, maxHp, damage: damage ?? undefined, speed, cooldown, working: Boolean(working), net: { x, y, z, rot, hammer: Boolean(hammered) },
      job: thing(job), gather: thing(gather), target: thing(target), board: thing(board), farm: thing(farm),
      cargo: { kind, amount }, path: moving ? [new THREE.Vector2(x, z)] : [],
    });
    if (siege) v.siege = siege;
    v.swings = swings;
    Object.assign(v, { hitched: Boolean(hitched), shift });
    const inside = holder ? thing(holder) : null;
    if (inside) {
      setSelected(v, false);
      scene.remove(v.group);
      v.group.position.set(x, y, z);
      inside.passengers.push(v);
    } else {
      units.push(v);
      if (!v.group.parent) {
        v.group.position.set(x, y, z);
        scene.add(v.group);
        drawAgain(v);
      }
    }
  }

  for (const [id, x, z, rot, hp, moving, target, swings] of state.bears) {
    const bear = bearById.get(id);
    Object.assign(bear, { hp, swings, target: thing(target), net: { x, y: 0, z, rot }, path: moving ? [new THREE.Vector2(x, z)] : [] });
  }

  for (const [x, y, z, muzzle, offset, splash, type, fire, victim, sx, sz, dz] of document.hidden ? [] : state.shots) {
    const at = thing(victim);
    if (at) shoot({ group: { position: new THREE.Vector3(x, y, z) }, muzzle, splash, type, fire }, at, offset, [sx, sz], dz ?? 0);
  }

  showStock();
  document.getElementById('age').textContent = AGES[me.age - 1].name;
  document.getElementById('bell').classList.toggle('ringing', me.ringing);
  updateStatus();
}

// Between messages a friend's screen glides things along and keeps them animated
function mirror(dt) {
  const ease = Math.min(1, dt * 14);
  for (const v of [...units, ...bears]) {
    if (!v.net) continue;
    const pos = v.group.position;
    if (Math.hypot(v.net.x - pos.x, v.net.z - pos.z) > 5) pos.set(v.net.x, v.net.y, v.net.z);
    pos.x += (v.net.x - pos.x) * ease;
    pos.z += (v.net.z - pos.z) * ease;
    if (v.type !== 'boat') pos.y += (v.net.y - pos.y) * ease;       // boats bob on their own
    v.group.rotation.y = v.net.rot;
    v.hammering = v.net.hammer;
    if (v.shift > 0) v.shift = Math.max(0, v.shift - dt);
    if (v.log) {
      v.cooldown = Math.max(0, v.cooldown - dt);
      swingRam(v);
    }
    if (v.farm && v.working && Math.random() < dt) puff(pos.x, 1.6, pos.z, 1, WORKPLACES[v.farm.type]?.sparkle);
  }
  for (const b of buildings) {
    showBuilding(b, dt);
    if (b.worked && b.progress < 1 && Math.random() < dt * 2.5) {
      puff(b.x + (Math.random() - 0.5) * b.half * 2, 0.2, b.z + (Math.random() - 0.5) * b.half * 2, 1);
    }
  }
  if (performance.now() - lastHeard > 4000 && !net?.over) {
    showMessage(net?.lostAt ? 'Connection lost. Reconnecting...' : 'Slow connection, waiting for the host...');
  }
}

document.getElementById('unlimited').addEventListener('click', e => {
  e.target.blur();
  issue({ type: 'unlimited', on: !unlimited });
});
document.getElementById('stay').addEventListener('click', () => { document.getElementById('banner').hidden = true; });
document.getElementById('again').addEventListener('click', () => location.reload());

addMenuPictures();
showStock();
updateStatus();
// Everything that changes the game. Only the host runs this.
function simulate(dt) {
  updateRoutes(); lap('Routes');
  wander(dt); lap('Wander');
  updateDeer(dt); lap('Deer');
  updateGuards(dt); lap('Guards');
  updateGuns(dt); lap('Guns');
  updateSnipes(dt); lap('Snipes');
  updateCombat(dt); lap('Combat');
  updateAggro(dt); lap('Aggro');
  updateHeroes(dt); lap('Heroes');
  updateSites(dt); lap('Sites');
  updateCarts(dt); lap('Carts');
  if (!guest) updateAI(dt);
  lap('AI');
  updateCharting(dt); lap('Charting');
  updateBoarding(); lap('Boarding');
  updateGathering(dt); lap('Gathering');
  updateFarms(dt); lap('Farms');
  updateFormations(dt); lap('Formations');
  updateVillagers(dt); lap('Villagers');
  updateStranded(); lap('Stranded');
  updateBuildings(dt); lap('Buildings');
  updateAge(dt); lap('Age');
}

let lastFrame = performance.now();
function frame(dt) {
  lastFrame = lapAt = performance.now();
  updateCamera(dt); lap('camera');
  cullTrees(); lap('cull');
  updatePointer(dt); lap('pointer');
  drawPlans(); lap('plans');
  if (gallery) updateGallery(dt);
  else if (guest) mirror(dt), lap('mirror');
  else simulate(dt);
  updateGates(dt); lap('gates');
  updateArrows(dt); lap('arrows');
  updateBlasts(dt); lap('blasts');
  updateDust(dt); lap('dust');
  updateFish(); lap('fish');
  updateTools(dt); lap('tools');
  updateAnimations(dt); lap('animations');
  updateFishing(dt); lap('fishing');
  updateStats(); lap('stats');
  updateFlag(); lap('flag');
  updateGhost(); lap('ghost');
  updateHealthBars(); lap('healthbars');
  updateFog(dt); lap('fog');
  flow(dt); lap('flow');
  clearScenery(); lap('scenery');
  if (started && !gallery) drawMinimap(dt);
  lap('minimap');
  showSites(dt);
  showCarts(dt);
  lap('sites');
  if (started && !gallery) showFrontier(), showMeter();
  if (markerTime > 0 && (markerTime -= dt) <= 0) marker.visible = false;
  // by the clock on the wall, so catching up in a hidden tab does not send a burst
  if (!guest && started && performance.now() - sentAt >= SEND_EVERY * 1000 - 4) {
    sentAt = performance.now();
    sendState();
    lap('send');
  }
}

