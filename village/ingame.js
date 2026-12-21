'use strict';
// Part of the game (game.html): the new figures worn over its units. Loaded after
// all of the game's files; it wraps a few of their functions and changes none of the files themselves.
(() => {
  const P = window.People, M = window.Moves, F = window.Fighters, R = window.Riders, H = window.Heroes, G = window.Guns;
  const { U, ease } = P;
  const SIZE = 0.88, STRIDE = 1.72;                          // the chosen size, and the ground one walk cycle covers
  const RUN_STRIDE = 1.77;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const [CHOP, MINE, WHEAT, COTTON] = P.JOBS;
  const JOBS = { chop: CHOP, mine: MINE, wheat: WHEAT, cotton: COTTON, hammer: M.HAMMER, berries: M.BERRIES };
  // how far through its own strike each figure's blow lands (the game lands it WINDUP after the swing starts)
  const HIT = { spear: 0.5, sword: 0.52, pike: 0.55, bow: 0.64, shortbow: 0.64, musket: 0.3, lance: 0.52, sabre: 0.53, longsword: 0.53, knife: 0.53, pistol: 0.45 };

  // ---------- Making them ----------
  // the things one villager's jobs need, made once so that everyone of a town shares their shapes
  function kit(f, names) {
    const kits = {};
    for (const name of names) {
      const before = new Set([...f.body.children, ...f.root.children]);
      for (const key of ['tool', 'bits', 'standing', 'bunch', 'basket', 'berry', 'sack', 'picked']) delete f[key];
      JOBS[name].make(f);
      kits[name] = {
        parts: {
          tool: f.tool, bits: f.bits, standing: f.standing, bunch: f.bunch, basket: f.basket, berry: f.berry, sack: f.sack, picked: f.picked,
          tree: new THREE.Object3D(), rock: new THREE.Object3D(),            // the real ones are the game's
        },
        own: [...f.body.children, ...f.root.children].filter(o => !before.has(o)),
      };
    }
    return kits;
  }

  const foot = (designs, pick) => team => {
    const f = F.make(designs[pick], team);
    return { f, root: f.root };
  };
  const rider = (list, pick) => team => R.make(R.DESIGNS[list][pick], team);
  const MAKE = {
    villager: team => {
      const f = F.make({ arms: 'shortbow', look: () => ({ tilt: [-0.04, 0, 0.13] }) }, team);
      const gear = [f.weapon, ...f.strings, f.arrow];
      return { f, root: f.root, gear, kits: kit(f, ['chop', 'mine', 'wheat', 'cotton', 'berries', 'hammer']) };
    },
    soldier: foot(F.DESIGNS.soldier, 2),
    archer: foot(F.DESIGNS.archer, 0),
    halberdier: foot(F.DESIGNS.spikeman, 1),
    musketeer: foot(F.DESIGNS.musketeer, 2),
    horseman: rider('melee', 0),                    // the spearman's look, mounted: no old horsemen about
    horseArcher: rider('archers', 0),
    knight: rider('knights', 1),                    // the Royal knight, sword in hand
    mortar: team => G.mortar.make(team),
    cannonTeam: team => G.horseTeam(team, 'cannon'),          // the one horse in front of a gun
    culverinTeam: team => G.horseTeam(team, 'culverin'),
    scout: team => H.KINDS.scout.make(H.KINDS.scout.designs[2], team),
    discoverer: team => {
      const fig = H.KINDS.discoverer.make(H.KINDS.discoverer.designs[2], team);
      fig.kits = kit(fig.f, ['hammer']);
      if (fig.glow) {                                        // the lantern on his staff shines: a halo that swells as it gets dark
        const halo = new THREE.Sprite(nightGlow.halo);
        halo.position.copy(fig.glow.position);
        halo.scale.setScalar(fig.glow.geometry.parameters.width * 14);
        fig.staff.add(halo);
      }
      return fig;
    },
  };

  // one of each is built per colour; the rest are copies that share its shapes, so they are drawn together
  const made = new Map();
  function copy(type, team) {
    const key = `${type} ${team}`;
    if (!made.has(key)) made.set(key, MAKE[type](team));
    const first = made.get(key), root = first.root.clone(true), twin = new Map();
    const pair = (a, b) => {
      twin.set(a, b);
      if (a.tall !== undefined) b.tall = a.tall;
      a.children.forEach((child, i) => pair(child, b.children[i]));
    };
    pair(first.root, root);
    const remap = value => {
      if (value instanceof THREE.Object3D) return twin.get(value) ?? value.clone(true);
      if (Array.isArray(value)) return value.map(remap);
      if (value && value.constructor === Object) return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, k === 'design' ? x : remap(x)]));
      return value;
    };
    return remap(first);
  }

  // ---------- Putting one on a unit ----------
  // the game's own shapes go unseen, all but what a villager carries home and the team circle
  function hideOld(unit) {
    const keep = new Set();
    for (const group of [unit.tools?.food, ...Object.values(unit.tools?.load ?? {})]) group?.traverse(o => keep.add(o));
    unit.group.traverse(o => {
      const shape = o.geometry?.type;
      if (o.isMesh && !o.userData.tryout && !keep.has(o) && shape !== 'RingGeometry' && shape !== 'CircleGeometry') o.visible = false;
    });
    if (unit.lod) {                                            // nor its far-away stand-in
      unit.group.remove(unit.lod);
      unit.lod = null;
      unit.lodParts = [];
    }
  }
  function drawTogether(unit) {
    instUnits.delete(unit);
    unit.inst = [];
    unit.tryout.fig.root.traverse(o => {
      if (!o.isMesh || o.material.transparent) return;         // smoke is drawn by itself
      o.userData.tryout = true;
      o.visible = false;
      unit.inst.push({ mesh: o, parent: o.parent });
    });
    instUnits.add(unit);
  }
  function dress(unit) {
    if (unit.tryout || !MAKE[unit.type] || !unit.owner) return;
    const fig = copy(unit.type, unit.owner.color);
    plainUnit(unit);
    const grown = unit.group.scale.x;                          // the game draws the Discoverer a size up already
    fig.root.scale.setScalar(SIZE * (unit.type === 'discoverer' ? 1.1 : 1) / grown);
    fig.root.traverse(o => {
      o.userData.unit = unit;
      if (o.isMesh) o.userData.tryout = true;
    });
    unit.tryout = { fig, mounted: Boolean(fig.h), now: performance.now() / 1000, clock: Math.random() * 20, dist: 0,
      last: unit.group.position.clone(), swings: unit.swings ?? 0, since: Infinity, mode: '', blend: 1, pose: null, from: null };
    unit.group.add(fig.root);
    hideOld(unit);
    drawTogether(unit);
    if (unit.type === 'discoverer' && !lowGraphics) {          // and lights the ground round him
      const pool = new THREE.Mesh(glowPlane, nightGlow.lamp);
      pool.rotation.x = -Math.PI / 2;
      pool.scale.setScalar(8 / grown);
      pool.position.y = 0.08 / grown;
      Object.assign(pool.userData, { tryout: true, noShadow: true });
      pool.raycast = () => {};
      unit.group.add(pool);
    }
    unit.healthBar.position.y = (fig.h ? 2.75 : unit.type === 'discoverer' ? 2.5 : 2.25) / grown;
    animate(unit);
  }

  // ---------- Moving them ----------
  function straighten(f) {
    for (const { hip, knee, ankle } of f.legs) for (const joint of [hip, knee, ankle]) joint.rotation.set(0, 0, 0, 'XYZ');
    for (const { shoulder, elbow } of f.arms) for (const joint of [shoulder, elbow]) joint.rotation.set(0, 0, 0, 'XYZ');
    for (const joint of [f.spine, f.head, f.pelvis]) joint.rotation.set(0, 0, 0, 'XYZ');
  }
  // from one thing to the next without a jump
  const jointsOf = f => [f.body, f.spine, f.head, ...f.legs.flatMap(l => [l.hip, l.knee, l.ankle]), ...f.arms.flatMap(a => [a.shoulder, a.elbow])];
  function blend(t, joints, mode, dt, over = 0.16) {
    if (mode !== t.mode) Object.assign(t, { mode, blend: 0, from: t.pose });
    t.blend = Math.min(1, t.blend + dt / over);
    if (t.from && t.blend < 1) {
      const k = ease(t.blend);
      joints.forEach((joint, i) => {
        joint.quaternion.slerpQuaternions(t.from[i].turn, joint.quaternion.clone(), k);
        joint.position.lerpVectors(t.from[i].at, joint.position.clone(), k);
      });
    }
    t.pose = joints.map(joint => ({ turn: joint.quaternion.clone(), at: joint.position.clone() }));
  }
  const quiet = fig => { for (const puff of fig.f.smoke ?? fig.smoke ?? []) puff.visible = false; };     // the game makes its own smoke

  const walk = (v, t, fig, walking) => {
    const phase = walking ? (t.dist / STRIDE) % 1 : 0;
    P.pose(fig.f, t.clock, phase, walking ? Math.min(1, v.pace ?? 1) : 0, P.CALM[2]);
    return phase;
  };
  function strike(fig, kind, phase) {
    F.STRIKES[kind].pose(fig.f, phase);
    if ((kind === 'bow' || kind === 'shortbow') && phase >= HIT.bow) fig.f.arrow.visible = false;           // the game's arrow takes over
    quiet(fig);
  }
  const phaseOf = (v, t, kind) => {
    const full = Math.min(v.reload ?? ATTACK_COOLDOWN, 3.4), hit = HIT[kind];
    const phase = t.since < WINDUP ? hit * t.since / WINDUP : hit + (1 - hit) * Math.min(1, (t.since - WINDUP) / Math.max(0.25, full - WINDUP));
    return Math.min(0.999, phase);
  };

  function jobOf(v) {
    if (v.hammered) return 'hammer';
    if (!v.working) return null;
    if (v.farm) return v.farm.type === 'cottonFarm' ? 'cotton' : 'wheat';
    const kind = v.gather?.kind;
    return kind === 'wood' ? 'chop' : kind === 'food' ? 'berries' : kind ? 'mine' : null;
  }
  function doJob(t, fig, name) {
    for (const [other, { own }] of Object.entries(fig.kits)) for (const part of own) part.visible = other === name;
    if (!name) return;
    Object.assign(fig.f, fig.kits[name].parts);
    JOBS[name].pose(fig.f, (t.clock / JOBS[name].period) % 1);
  }

  // carried while it moves; set down, it loads so that the match goes in as the game's shell leaves
  function serve(v, t, fig, walking, dt) {
    const period = v.reload ?? 7, { fire, march, SHOT } = G.mortar;
    let mode = 'set';
    if (walking) {
      mode = 'walk';
      march(fig, t.dist / STRIDE / P.CALM[2].rate, true);
    } else if (t.since < period + 0.1) {
      mode = 'serve';
      fire(fig, (SHOT * period + t.since - WINDUP + period) % period, period, false, true);
    } else if (v.target && v.cooldown > 0) {                    // just set down: the first shell is on its way in
      mode = 'serve';
      fire(fig, (SHOT * period - v.cooldown - WINDUP + period) % period, period, false, true);
    } else fire(fig, t.clock, period, true, true);
    const { bed, barrel, poles } = fig.gun;
    blend(t, [bed, barrel, ...poles, ...fig.men.flatMap(m => [m.root, ...jointsOf(m.f)])], mode, dt, 0.35);
  }

  function animate(v) {
    const t = v.tryout, now = performance.now() / 1000, dt = Math.min(0.1, now - t.now);
    t.now = now;
    t.clock += dt;
    if ((v.swings ?? 0) !== t.swings) Object.assign(t, { swings: v.swings ?? 0, since: 0 });
    else t.since += dt;
    const at = v.group.position, moved = Math.hypot(at.x - t.last.x, at.z - t.last.z);
    t.last.copy(at);
    if (moved < 2) t.dist += moved;                            // a jump is not a step
    const walking = (v.pace ?? 0) > 0.25;
    const attacking = !walking && t.since < Math.min(v.reload ?? ATTACK_COOLDOWN, 3.4);
    const { fig } = t, { type } = v;
    if (v.huntBow) v.huntBow.visible = false;                  // made by the game after we dressed them
    if (type === 'mortar') return serve(v, t, fig, walking, dt);

    if (t.mounted) {
      straighten(fig.f);
      const pace = walking ? 'gallop' : null, gait = R.GAITS.gallop;
      if (type === 'scout') {
        const kind = 'knife', look = !walking && !attacking && (t.clock % 14) < 5;
        const what = attacking ? 'Attack' : walking ? 'Run' : look ? 'Special' : 'Idle';
        H.KINDS.scout.act(fig, attacking ? phaseOf(v, t, kind) * R.STRIKES[kind].period : walking ? t.dist / gait.speed : look ? t.clock % 14 : t.clock, what);
      } else if (attacking) {
        const kind = fig.f.kind;
        R.strike(fig, phaseOf(v, t, kind) * R.STRIKES[kind].period);
        if (kind === 'bow' && phaseOf(v, t, kind) >= HIT.bow) fig.f.arrow.visible = false;
      } else R.ride(fig, walking ? t.dist / gait.speed : t.clock, pace);
      return;
    }

    straighten(fig.f);
    let mode = walking ? 'walk' : attacking ? 'attack' : 'idle';
    if (type === 'discoverer') {
      const job = !walking && v.hammered ? 'hammer' : null;
      fig.staff.visible = fig.pistol.visible = !job;
      if (job) {
        doJob(t, fig, job);
        mode = job;
      } else {
        doJob(t, fig, null);
        const what = attacking ? 'Attack' : walking ? 'Run' : v.chart ? 'Special' : 'Idle';
        H.KINDS.discoverer.act(fig, attacking ? phaseOf(v, t, 'pistol') * 2.2 : walking ? t.dist / RUN_STRIDE / 2.6 : t.clock, what);
        quiet(fig);
        mode = what;
      }
    } else if (type === 'villager') {
      const hunting = Boolean(v.target), job = walking || hunting ? null : jobOf(v);
      for (const part of fig.gear) part.visible = hunting;
      doJob(t, fig, job);
      if (job) {
        mode = job;
        if (v.tools?.food) v.tools.food.visible = false;       // one basket is enough
      } else if (hunting && attacking) strike(fig, 'shortbow', phaseOf(v, t, 'shortbow'));
      else {
        const phase = walk(v, t, fig, walking);
        if (hunting) F.carry(fig.f, phase, walking ? 1 : 0);
        else if (v.cargo?.amount > 0) M.carry(fig.f);
      }
      if (!hunting) fig.f.arrow.visible = false;
    } else if (attacking) strike(fig, fig.f.kind, phaseOf(v, t, fig.f.kind));
    else F.carry(fig.f, walk(v, t, fig, walking), walking ? 1 : 0);
    blend(t, jointsOf(fig.f), mode, dt);
    fig.f.eyes.scale.y = t.clock % 3.6 < 0.13 ? 0.12 : 1;
  }

  // ---------- Hooking on ----------
  const gameOwn = own, gameBake = bake, gameStrike = poseStrike;
  own = (unit, player) => {
    const done = gameOwn(unit, player);
    dress(unit);
    return done;
  };
  bake = unit => {                                              // an upgrade adds armour to the old shapes
    gameBake(unit);
    if (!unit.tryout) return;
    hideOld(unit);
    drawTogether(unit);
  };
  poseStrike = (v, p) => {
    gameStrike(v, p);
    if (!v.tryout) return;
    if (!lowGraphics || onScreen(v.group.position)) animate(v);
  };
  // the game's drawing of many at once, made to take each piece where it is rather than where its joint is
  updateInstances = () => {
    if (!instUnits.size && !instPool.size) return;
    instMaterial ??= new THREE.MeshLambertMaterial({ vertexColors: true });
    camera.updateMatrixWorld();
    instFrustum.setFromProjectionMatrix(instView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const slot of instPool.values()) slot.n = 0;
    for (const u of instUnits) {
      const { group } = u;
      if (!group.parent) { instUnits.delete(u); continue; }
      if (!group.visible) continue;
      instBall.set(group.position, 8);
      if (!instFrustum.intersectsSphere(instBall)) continue;
      group.updateMatrixWorld(true);
      for (const { mesh } of u.inst) {
        let shown = true;
        for (let p = mesh.parent; shown && p && p !== group; p = p.parent) shown = p.visible;
        if (!shown) continue;
        const slot = instanceSlot(mesh.geometry);
        if (mesh.userData.tryout) slot.mesh.material = mesh.material;
        slot.mesh.setMatrixAt(slot.n++, mesh.matrixWorld);
      }
    }
    for (const [geometry, slot] of instPool) {
      if (!slot.mesh) continue;
      slot.mesh.count = slot.n;
      slot.mesh.visible = slot.n > 0;
      slot.mesh.instanceMatrix.needsUpdate = true;
      slot.idle = slot.n ? 0 : slot.idle + 1;
      if (slot.idle > 240) {                                    // nobody uses this shape any more
        scene.remove(slot.mesh);
        slot.mesh.dispose();
        instPool.delete(geometry);
      }
    }
  };
  // the see-through-mountains outline draws each unit again, piece by piece: with this much detail that
  // is most of the frame, so only those really behind rock go into it
  const gameOutline = outlineHidden;
  outlineHidden = () => {
    const clear = units.filter(u => u.tryout && u.owner === me && !behindRock(u));
    for (const u of clear) u.owner = null;
    gameOutline();
    for (const u of clear) u.owner = me;
  };
  // ---------- Rules that came with the new figures ----------
  // siege is the two cannons and the mortar; no ram here, nor its blacksmith upgrade
  TRAINS.workshop = ['cannon', 'culverin', 'mortar'];
  UPGRADES.ramWeapon.needs = 'ramWeapon';                      // needs itself, so it is never offered

  // ---------- The cannons: the game's own, with the touches, and one horse in shafts ----------
  const gameSiege = voxelSiege;
  voxelSiege = unit => {                                        // added before the pieces are joined for drawing
    const done = unit.voxel;
    gameSiege(unit);
    if (done || unit.type === 'ram') return;
    const before = new Set(unit.group.children), barrel = unit.group.children[3];
    const kicks = G.polish(unit.group, unit.wheels, unit.type, unit.owner?.color ?? BLUE);
    for (const piece of kicks) {                                // the lip and band ride back with the barrel
      piece.position.sub(barrel.position);
      barrel.add(piece);
    }
    for (const piece of [barrel, ...unit.wheels, ...unit.group.children.filter(o => !before.has(o))]) piece.traverse(o => { o.userData.unit = unit; });
  };
  // The horse is not part of the gun's turn: it trots in from the side (or off to it) in the world, on a
  // straight line, and only settles into the shafts as the gun finishes swinging round.
  const SIDE_IN = 5.5, smooth = THREE.MathUtils.smoothstep;
  updateGunTeams = () => {
    for (const v of units) {
      if (!isGun(v)) continue;
      const left = (v.shift ?? 0) / GUN_SHIFT, shown = v.hitched ? 1 - left : left;      // 0: no horse at all
      if (shown <= 0) { if (v.horses) v.horses.visible = false; if (v.team) v.team.prev = 0; continue; }
      if (!v.team) {
        v.team = Object.assign(copy(`${v.type}Team`, v.owner.color), { dist: 0, prev: shown, last: v.group.position.clone() });
        v.team.root.traverse(o => { o.userData.unit = v; });
        v.group.add(v.horses = v.team.root);
      }
      const { team } = v, at = v.group.position, moved = Math.hypot(at.x - team.last.x, at.z - team.last.z), root = team.root;
      team.last.copy(at);
      if (moved < 2) team.dist += moved;
      root.visible = true;
      if (shown < 1) {
        const side = (v.id ?? 0) % 2 ? 1 : -1, sx = side * SIDE_IN, sz = -1, len = Math.hypot(sx, sz);
        const turn = (v.hitched ? v.turnTo : v.turnFrom) - v.group.rotation.y;           // the hitched pose, seen from the gun now
        const c = Math.cos(turn), s = Math.sin(turn), x = sx * (1 - shown), z = sz * (1 - shown);
        root.position.set(x * c + z * s, 0, -x * s + z * c);
        // it faces the way it walks, and squares up to the shafts on arriving (or turns to leave at once)
        const face = v.hitched ? Math.atan2(sx, sz) * (1 - smooth(shown, 0.3, 1)) : Math.atan2(-sx, -sz) * smooth(1 - shown, 0, 0.7);
        root.rotation.y = turn + face;
        root.scale.setScalar(Math.max(0.02, smooth(shown, 0, 0.25)));
        team.dist += Math.abs(shown - team.prev) * len;
      } else {
        root.position.set(0, 0, 0);
        root.rotation.y = 0;
        root.scale.setScalar(1);
      }
      team.prev = shown;
      R.move(team.h, team.dist / G.TROT.speed, shown < 1 || (v.pace ?? 0) > 0.25 ? G.TROT : null);
    }
    const button = menu.querySelector('[data-gun]');
    if (!button.hidden) setLabel(button, myGuns().every(u => !u.hitched) ? 'Hitch horse (G)' : 'Ready to fire (G)');
  };
  window.__tryout = { made, dress };
})();
