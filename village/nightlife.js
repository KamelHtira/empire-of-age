'use strict';
// Part of the game (game.html): soft things that belong to the night. Fireflies drift over the grass, the water
// twinkles under the moon and a low mist lies on it, and the braziers at the town hall and the fortress gate burn
// with a flickering flame and rising sparks. The game's own files only lend their light and water:
// this hooks updateLight (once a frame) and placeBuilding (to hang torches on the buildings that have them).
// Everything follows the camera, so a handful of lights is all it ever costs; lower graphics has none of it.
(() => {
  const REACH = 38;                              // how far round the camera things are kept
  const WATER_Y = 0.12;
  const smooth = THREE.MathUtils.smoothstep;
  const hidden = -50;                            // where an unused light waits
  const glowAdd = { map: glowMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

  // A place on the ground near the camera, or null if the dice found nothing fit
  function spotNear(fits, tries = 8) {
    for (let i = 0; i < tries; i++) {
      const angle = Math.random() * Math.PI * 2, far = Math.sqrt(Math.random()) * REACH;
      const x = cameraFocus.x + Math.cos(angle) * far, z = cameraFocus.z + Math.sin(angle) * far;
      if (Math.abs(x) < MAP_SIZE / 2 - 2 && Math.abs(z) < MAP_SIZE / 2 - 2 && fits(x, z)) return [x, z];
    }
    return null;
  }
  const away = (x, z) => Math.hypot(x - cameraFocus.x, z - cameraFocus.z) > REACH * 1.1;

  // ---- A swarm of lights: points that blink, drawn together ----
  function swarm(count, size, tint) {
    const position = new Float32Array(count * 3), colour = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ ...glowAdd, size, vertexColors: true }));
    points.frustumCulled = false;
    points.visible = false;
    position.fill(hidden);
    scene.add(points);
    return { count, position, colour, points, tint, geometry };
  }
  const shine = (s, i, level) => {
    s.colour[i * 3] = s.tint[0] * level;
    s.colour[i * 3 + 1] = s.tint[1] * level;
    s.colour[i * 3 + 2] = s.tint[2] * level;
  };
  const touch = s => { s.geometry.attributes.position.needsUpdate = s.geometry.attributes.color.needsUpdate = true; };

  // ---- Fireflies ----
  const flies = swarm(90, 0.9, [0.8, 1, 0.35]);
  const fly = Array.from({ length: flies.count }, () => ({ on: false, phase: Math.random() * 20, rate: 0.5 + Math.random() * 0.9, turn: Math.random() * 6, h: 0.4 + Math.random() * 1.9, ground: 0 }));
  const onLand = (x, z) => !isWaterAt(x, z);
  function updateFlies(t, dt, night) {
    const amount = smooth(night, 0.3, 0.8);
    flies.points.visible = amount > 0.01;
    if (!flies.points.visible) return;
    fly.forEach((f, i) => {
      const p = flies.position, k = i * 3;
      if (!f.on || away(p[k], p[k + 2])) {
        const at = spotNear(onLand, 3);
        f.on = Boolean(at);
        if (!at) { p[k + 1] = hidden; shine(flies, i, 0); return; }
        [p[k], p[k + 2]] = at;
      }
      f.turn += (Math.random() - 0.5) * dt * 4;
      p[k] += Math.cos(f.turn) * 0.45 * dt;
      p[k + 2] += Math.sin(f.turn) * 0.45 * dt;
      p[k + 1] = heightAt(p[k], p[k + 2]) + f.h + Math.sin(t * f.rate + f.phase) * 0.3;
      shine(flies, i, Math.max(0, Math.sin(t * f.rate * 1.7 + f.phase)) ** 2 * 1.5 * amount);
    });
    touch(flies);
  }

  // ---- Moonlight on the water ----
  const glints = swarm(110, 0.7, [0.7, 0.86, 1]);
  const glint = Array.from({ length: glints.count }, () => ({ life: 0, span: 1, retry: Math.random() }));
  function updateGlints(dt, night) {
    glints.points.visible = night > 0.05;
    if (!glints.points.visible) return;
    glint.forEach((g, i) => {
      const p = glints.position, k = i * 3;
      g.life += dt;
      if (g.life >= g.span || away(p[k], p[k + 2])) {
        shine(glints, i, 0);
        p[k + 1] = hidden;
        if ((g.retry -= dt) > 0) return;
        const at = spotNear(isWaterAt, 6);
        g.retry = 0.4;
        if (!at) return;
        [p[k], p[k + 2]] = at;
        p[k + 1] = WATER_Y;
        g.life = 0;
        g.span = 0.6 + Math.random() * 1.4;
        return;
      }
      shine(glints, i, Math.sin(Math.PI * g.life / g.span) ** 2 * night);
    });
    touch(glints);
  }

  // ---- A low mist over the water ----
  const mists = Array.from({ length: 12 }, () => {
    const mesh = new THREE.Mesh(glowPlane, new THREE.MeshBasicMaterial({ map: glowMap, color: 0x9db4d4, transparent: true, depthWrite: false, opacity: 0 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = hidden;
    mesh.raycast = () => {};
    mesh.visible = false;
    mesh.userData = { noShadow: true, life: Math.random() * 20, span: 1, retry: Math.random() * 2, drift: [0, 0], size: 10 };
    scene.add(mesh);
    return mesh;
  });
  function updateMist(dt, night) {
    for (const m of mists) {
      const d = m.userData;
      d.life += dt;
      if (night < 0.05 && m.material.opacity < 0.005) { m.visible = false; continue; }
      if (d.life >= d.span || away(m.position.x, m.position.z)) {
        m.material.opacity = 0;
        m.visible = false;
        if ((d.retry -= dt) > 0) continue;
        const at = spotNear(isWaterAt, 6);
        d.retry = 1;
        if (!at) continue;
        Object.assign(d, { life: 0, span: 14 + Math.random() * 12, size: 7 + Math.random() * 7, drift: [(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.3] });
        m.position.set(at[0], 0.3 + Math.random() * 0.15, at[1]);
        m.rotation.z = Math.random() * 6;
        m.visible = true;
      }
      m.position.x += d.drift[0] * dt;
      m.position.z += d.drift[1] * dt;
      m.scale.setScalar(d.size * (1 + 0.08 * Math.sin(d.life * 0.4)));
      m.material.opacity = Math.sin(Math.PI * Math.min(1, d.life / d.span)) * night * 0.3;
    }
  }

  // ---- Torches: a flame that flickers and sparks that rise ----
  // where the flames are, from the middle of the building: across, up, towards the front, and how big (1 if left out)
  const TORCHES = {
    townCenter: [[-2.35, 1.6, 3.55], [2.25, 1.6, 3.55]],        // the braziers either side of the steps
    fortress: [[-0.95, 2.45, 5.75, 1.6], [0.95, 2.45, 5.75, 1.6]],        // at the gate
  };
  const flameMaterial = new THREE.SpriteMaterial({ ...glowAdd, color: 0xff9a3c, opacity: 0.6 });
  const coreMaterial = new THREE.SpriteMaterial({ ...glowAdd, color: 0xffe2a0, opacity: 0.8 });
  const sparkMaterial = new THREE.PointsMaterial({ ...glowAdd, size: 0.18, vertexColors: true });
  const SPARKS = 8;
  const torches = [];
  function addTorches(b) {
    for (const [x, y, z, size = 1] of TORCHES[b.type] ?? []) {
      const flame = new THREE.Sprite(flameMaterial), core = new THREE.Sprite(coreMaterial);
      flame.position.set(x, y, z);
      core.position.set(x, y - 0.05, z);
      const position = new Float32Array(SPARKS * 3).fill(hidden), colour = new Float32Array(SPARKS * 3);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
      const sparks = new THREE.Points(geometry, sparkMaterial);
      sparks.frustumCulled = false;
      for (const part of [flame, core, sparks]) { part.userData.noShadow = true; part.raycast = () => {}; b.group.add(part); }
      torches.push({ b, x, y, z, size, flame, core, sparks, position, colour, geometry, phase: Math.random() * 20,
        spark: Array.from({ length: SPARKS }, () => ({ life: Math.random() * 1.4, span: 0.8 + Math.random() * 0.9, dx: 0, dz: 0, rise: 0 })) });
    }
  }
  const gamePlace = placeBuilding;
  placeBuilding = (...args) => {
    const b = gamePlace(...args);
    if (b && TORCHES[b.type]) addTorches(b);
    return b;
  };

  function updateTorches(t, dt, night) {
    flameMaterial.opacity = 0.45 + 0.45 * night;               // they burn by day too, but show most in the dark
    coreMaterial.opacity = 0.5 + 0.4 * night;
    for (let n = torches.length - 1; n >= 0; n--) {
      const T = torches[n];
      if (!T.b.group.parent) { torches.splice(n, 1); T.geometry.dispose(); continue; }       // the building is gone
      const built = T.b.progress >= 1;
      T.flame.visible = T.core.visible = built;
      T.sparks.visible = built && night > 0.1 && !lowGraphics;
      if (!built) continue;
      const flick = 1 + Math.sin(t * 13 + T.phase) * 0.08 + Math.sin(t * 7.3 + T.phase * 2) * 0.07 + Math.sin(t * 29 + T.phase) * 0.03;
      T.flame.scale.set(1.2 * flick * T.size, 1.4 * flick * T.size, 1);
      T.core.scale.set(0.5 * flick * T.size, 0.62 * flick * T.size, 1);
      if (!T.sparks.visible || away(T.b.x, T.b.z)) continue;
      T.spark.forEach((s, i) => {
        const k = i * 3;
        s.life += dt;
        if (s.life >= s.span) {
          Object.assign(s, { life: 0, span: 0.8 + Math.random() * 0.9, dx: (Math.random() - 0.5) * 0.5, dz: (Math.random() - 0.5) * 0.5, rise: 0.8 + Math.random() * 0.9 });
        }
        const age = s.life / s.span;
        T.position[k] = T.x + s.dx * age + Math.sin(t * 6 + i) * 0.05;
        T.position[k + 1] = T.y + 0.1 + s.rise * s.life;
        T.position[k + 2] = T.z + s.dz * age;
        const level = (1 - age) ** 1.5 * night;
        T.colour[k] = 1 * level;
        T.colour[k + 1] = 0.6 * level;
        T.colour[k + 2] = 0.25 * level;
      });
      T.geometry.attributes.position.needsUpdate = T.geometry.attributes.color.needsUpdate = true;
    }
  }

  let clockTime = 0;
  function nightLife(step) {
    if (!started || lowGraphics) {
      flies.points.visible = glints.points.visible = false;
      for (const m of mists) m.visible = false;
      for (const T of torches) T.sparks.visible = false;
      return;
    }
    clockTime += step;
    updateFlies(clockTime, step, darkness);
    updateGlints(step, darkness);
    updateMist(step, darkness);
    updateTorches(clockTime, step, darkness);
  }
  const gameLight = updateLight;
  updateLight = step => {
    gameLight(step);
    nightLife(step);
  };
  window.__nightlife = { flies, glints, mists, torches };
})();
