'use strict';
// Part of the game (game.html): the seasons. A new season arrives every 20 minutes of play (two days of ten minutes),
// and it arrives the way weather does: at dusk the first snow, leaves or rain begin to fall, the next morning the land is
// half changed (in patches that spread), and by the second night the season has settled. Spring is the game's usual look
// and the first season; then summer, autumn and winter, round and round.
// The look itself is drawn by the shader in src/03-scene.js from a few numbers kept here (snowAmount, autumnAmount,
// summerAmount, iceAmount). This file keeps the clock, the numbers, the light, the weather, the shapes that have to
// change (bare trees, drifts) and the label. The lobby's "Winter map" box is winter all game long, with no clock.
// The host's clock is sent with every update to friends (seasonSync), and the day cycle follows it.
(() => {
  const NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
  const FIRST = 910;                  // the first change starts at dusk of the second night
  const PERIOD = 1200;                // seconds from one change to the next
  const RAMP = [[0, 0], [200, 0.5], [590, 0.58], [800, 1]];   // how far the change has got: dusk, morning (half), day, next night
  const ramp = tau => {
    if (tau >= RAMP.at(-1)[0]) return 1;
    for (let i = 1; i < RAMP.length; i++) {
      if (tau < RAMP[i][0]) { const [t0, a] = RAMP[i - 1], [t1, b] = RAMP[i]; return a + (b - a) * (tau - t0) / (t1 - t0); }
    }
    return 1;
  };
  const mixHex = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
  const SNOW = [0xe4ecf2, 0xdbe5ec, 0xeaf1f5, 0xd3dee7];

  // ---------- Where the year is ----------
  let fixedWinter = false;            // the lobby's Winter map box: winter all game, no clock
  const calm = { w: [1, 0, 0, 0], from: 0, to: 0, p: 1, changing: false, left: 0 };
  function yearAt(clock) {
    if (fixedWinter) return { w: [0, 0, 0, 1], from: 3, to: 3, p: 1, changing: false, left: 0, fixed: true };
    if (!seasons) return calm;
    const u = clock - FIRST;
    if (u < 0) return { ...calm, left: -u };
    const j = Math.floor(u / PERIOD) + 1, tau = u - PERIOD * (j - 1), p = ramp(tau);
    const from = (j - 1) % 4, to = j % 4, w = [0, 0, 0, 0];
    w[from] += 1 - p;
    w[to] += p;
    return { w, from, to, p, changing: tau < RAMP.at(-1)[0], left: PERIOD - tau };
  }
  let year = calm;
  const amounts = () => ({
    snow: year.w[3], autumn: year.w[2], summer: year.w[1], cold: Math.max(year.w[3], year.w[2] * 0.7),
  });

  // ---------- Trees and small plants that change shape ----------
  const ORIGINAL = {};
  for (const name of ['oak', 'birch']) ORIGINAL[name] = NATURE_SHAPES[name][1];
  const channels = c => [c >> 16, (c >> 8) & 255, c & 255];
  const leafy = c => { const [r, g, b] = channels(c); return g > r && g >= b; };
  const collect = (make, i) => {
    const cells = new Map();
    make((x, y, z, c) => { if (y >= 0) cells.set(`${x} ${y} ${z}`, [x, y, z, c]); }, i);
    return cells;
  };
  const open = (cells, x, y, z) => !cells.has(`${x} ${y + 1} ${z}`);
  const snowAt = (x, y, z, salt) => SNOW[Math.floor(hash(x * 3 + y, z * 5 - y, salt) * SNOW.length)];
  // a bare branch: a line of bark cells that climbs, forking twice at its end
  function limb(cells, x, y, z, angle, length, climb, bark, depth = 0) {
    for (let s = 1; s <= length; s++) {
      const cx = x + Math.round(Math.cos(angle) * s), cz = z + Math.round(Math.sin(angle) * s), cy = y + Math.round(climb * s);
      cells.set(`${cx} ${cy} ${cz}`, [cx, cy, cz, bark]);
      if (depth < 2 && s === length - 1) {
        for (const turn of [-0.8, 0.8]) limb(cells, cx, cy, cz, angle + turn, Math.max(2, length - 2), climb + 0.2, bark, depth + 1);
      }
    }
  }
  // winter oaks and birches have lost their leaves (the snow on them is the shader's)
  const BARE = {
    oak: (set, i) => {
      const cells = new Map([...collect(ORIGINAL.oak, i)].filter(([, cell]) => !leafy(cell[3])));
      const bark = 0x5f4a38;
      for (let n = 0; n < 6; n++) limb(cells, n % 2, 5, n % 3 ? 0 : 1, hash(n, i, 81) * 6.28, 4 + Math.floor(hash(n, i, 82) * 3), 0.55 + hash(n, i, 83) * 0.4, bark);
      for (let y = 6; y < 9; y++) cells.set(`0 ${y} 0`, [0, y, 0, bark]);
      limb(cells, 0, 8, 0, hash(i, 1, 84) * 6.28, 3, 0.6, bark);
      for (const [x, y, z, c] of cells.values()) set(x, y, z, c);
    },
    birch: (set, i) => {
      const cells = new Map([...collect(ORIGINAL.birch, i)].filter(([, cell]) => !leafy(cell[3])));
      const bark = 0x4b4238;
      for (let n = 0; n < 4; n++) limb(cells, 0, 6 + (n % 2) * 2, 0, hash(n, i, 91) * 6.28, 3 + Math.floor(hash(n, i, 92) * 3), 0.7 + hash(n, i, 93) * 0.4, bark);
      for (const [x, y, z, c] of cells.values()) set(x, y, z, c);
    },
  };
  const ORIGINAL_PLANTS = { 1: PLANTS[1], 2: PLANTS[2], 3: PLANTS[3], 7: PLANTS[7] };
  const WINTER_PLANTS = {
    1: set => {                                              // dead grass with a cap of snow
      for (const [x, z, high] of [[0, 0, 5], [-2, 1, 3], [2, -1, 4], [1, 2, 2], [-1, -2, 2]]) {
        for (let y = 0; y < high; y++) set(x, y, z, y === high - 1 ? 0xb3aa84 : 0x978e6a);
        if (high > 2) set(x, high, z, 0xe6eef4);
      }
    },
    2: set => {                                              // a low drift
      for (let x = -3; x <= 3; x++) for (let z = -2; z <= 2; z++) {
        const high = Math.round(2.6 - Math.hypot(x / 1.5, z / 1.2) * 1.1 + (hash(x, z, 120) - 0.5) * 0.8);
        for (let y = 0; y < high; y++) set(x, y, z, SNOW[(x + z + y + 8) % SNOW.length]);
      }
    },
    3: set => {                                              // holly: dark leaves, snow on top, red berries
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
        if (Math.hypot(x, z) > 2.3) continue;
        const high = 3 - Math.floor(Math.hypot(x, z) * 0.8);
        for (let y = 0; y < high; y++) set(x, y, z, y === high - 1 && hash(x, z, 121) < 0.8 ? SNOW[(x + z + 8) % SNOW.length] : (hash(x, z + y, 122) < 0.5 ? 0x2f5a3a : 0x264b30));
      }
      for (const [x, z] of [[-1, 1], [1, 0], [0, -1], [1, 1]]) set(x, 2, z, 0xd63157);
    },
    7: set => {
      for (const [x, z, high] of [[0, 0, 8], [2, 1, 6], [-2, 1, 6], [1, -2, 5]]) {
        for (let y = 0; y < high; y++) set(x, y, z, 0xb4a878);
        for (let y = high; y < high + 2; y++) set(x, y, z, 0x6b5a40);
        set(x, high + 2, z, 0xe6eef4);
      }
    },
  };

  const COAT = 0x4a5057;
  const lighten = (group, amount) => group.traverse(o => { if (o.isMesh && o.material?.emissive) o.material.emissive.setHex(COAT).multiplyScalar(amount); });
  const gameDeerLook = deerMaterial.emissive.getHex();

  // Which shapes the world wears: the winter ones (bare trees, drifts) or the usual
  let looked = false;
  function dressLook(on) {
    if (on === looked) return;
    looked = on;
    winter = on || fixedWinter;                              // the shapes and scenery ask `winter` which to make
    for (const name of Object.keys(BARE)) NATURE_SHAPES[name][1] = on ? BARE[name] : ORIGINAL[name];
    for (const key of Object.keys(WINTER_PLANTS)) PLANTS[key] = on ? WINTER_PLANTS[key] : ORIGINAL_PLANTS[key];
    voxelShapes.clear();
    if (!started) return;
    // done once, in the dark of the night that brings (or takes away) the snow
    for (const node of nodes) if (!node.fish && !node.meat && !node.crate) dressNode(node.group.children[0], node.kind, node.x, node.z);
    cleared = '';
    scatterScenery();
    for (const [i, area] of grown) {
      if (toPaint.includes(i)) continue;
      const before = scenery.length;
      scatterScenery(regionBox(i), i);
      for (const { mesh } of scenery.slice(before)) area.group.add(mesh);
    }
    clearScenery();
  }

  // ---------- Snow on roofs ----------
  const gameVoxelMaterial = voxelMaterial;
  voxelMaterial = (built, team) => {
    const material = gameVoxelMaterial(built, team);
    material.userData.snow ??= 0.88;
    return material;
  };

  // ---------- Ice ----------
  function iceTile() {
    const size = 64, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#a9cde0';
    paint.fillRect(0, 0, size, size);
    for (let i = 0; i < 120; i++) {                            // frozen bubbles and frost
      paint.fillStyle = ['#b9d8e8', '#9cc2d8', '#c9e2ee', '#d6eaf3'][i % 4];
      paint.fillRect(Math.floor(hash(i, 11) * size), Math.floor(hash(i, 12) * size), 2 + Math.floor(hash(i, 13) * 5), 1 + (i % 3 === 0 ? 1 : 0));
    }
    const crack = (x, y, angle, length, depth) => {            // a crack that wanders and sometimes forks
      for (let s = 0; s < length; s++) {
        angle += (hash(x + s, y, 14) - 0.5) * 0.9;
        x += Math.cos(angle) * 2;
        y += Math.sin(angle) * 2;
        const px = Math.round(((x % size) + size) % size), py = Math.round(((y % size) + size) % size);
        paint.fillStyle = '#7fa8c0';
        paint.fillRect(px, py, 1, 1);
        paint.fillStyle = '#e4f1f8';
        paint.fillRect(px + 1, py, 1, 1);
        if (depth < 2 && s > 3 && hash(x, y, 15) < 0.16) crack(x, y, angle + (hash(x, y, 16) < 0.5 ? 0.9 : -0.9), length - s - 4, depth + 1);
      }
    };
    for (let k = 0; k < 4; k++) crack(hash(k, 17) * size, hash(k, 18) * size, hash(k, 19) * 6.3, 16 + Math.floor(hash(k, 20) * 12), 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }
  seasonIce = iceTile();

  // ---------- The light ----------
  const BASE = { sunny: { ...LIGHTS.sunny }, sunset: { ...LIGHTS.sunset } };
  const MOOD = [                                               // spring is the usual light
    {},
    { sunny: { sun: 0xffe2b0, power: 2.9, sky: 0xa6c8ff, fill: 1.08, exposure: 1.02 }, sunset: { sun: 0xffa050, power: 3.8 } },
    { sunny: { sun: 0xffc890, power: 2.5, sky: 0xb0b8e0, earth: 0x86684a, fill: 1.1 }, sunset: { sun: 0xff8a50, sky: 0xa89ad8, earth: 0x7a5238 } },
    { sunny: { sky: 0xaac2ee, earth: 0x98a6bc, fill: 1.15, sun: 0xfff0e4, power: 2.15, exposure: 0.92 },
      sunset: { sky: 0x98a0e0, earth: 0x88788a, fill: 1.5, sun: 0xff9a78, power: 3.2, exposure: 0.98 } },
  ];
  function seasonLight() {
    for (const key of ['sunny', 'sunset']) {
      const looks = MOOD.map(m => ({ ...BASE[key], ...(m[key] ?? {}) }));
      const into = LIGHTS[key];
      for (const part of ['sky', 'earth', 'sun']) {
        const c = new THREE.Color(0, 0, 0);
        looks.forEach((look, i) => c.add(new THREE.Color(look[part]).multiplyScalar(year.w[i])));
        into[part] = c.getHex();
      }
      for (const part of ['fill', 'power', 'exposure']) into[part] = looks.reduce((sum, look, i) => sum + (look[part] ?? 1) * year.w[i], 0);
    }
  }

  // ---------- Warm windows, coats ----------
  const gameApply = applyLook;
  applyLook = look => {
    const cold = amounts().cold;
    gameApply(cold > 0.05 ? { ...look, windows: Math.max(look.windows ?? 0, 0.3 * cold), dark: look.dark ?? look.windows ?? 0 } : look);     // fires are lit all day
  };
  const gameBear = createBear;
  createBear = (...args) => {
    const before = bears.length;
    gameBear(...args);
    if (bears.length > before && amounts().snow > 0.05) lighten(bears.at(-1).group, amounts().snow);
  };

  // ---------- Chimney smoke (when it is cold) ----------
  const CHIMNEYS = {
    house: () => [[0.65, 3.55, -0.05]],
    blacksmith: () => [[0.95, 4.1, -0.85]],
    huntingLodge: () => [[0.45, 2.65, -0.15]],
    library: () => [[-2.05, 3.65, -0.35], [1.95, 3.65, -0.35]],
    miningCamp: () => [[-0.05, 2.45, -0.85]],
    workshop: () => [[0.65, 4.25, -1.25]],
    cottonFarm: () => [[0.75, 3.15, -0.55]],
    townCenter: b => b.owner?.age === 1 ? [[1.65, 6.45, -2.25]] : b.owner?.age === 3 ? [[-2.75, 7.85, -2.25], [2.65, 7.85, -2.25]] : [],
  };
  const PUFFS = 7, MAX_SMOKE = 60, SMOKE_LIFE = 3.4;
  const smokeAt = new Float32Array(MAX_SMOKE * PUFFS * 3), smokeTone = new Float32Array(MAX_SMOKE * PUFFS * 4);
  const smokeShape = new THREE.BufferGeometry();
  smokeShape.setAttribute('position', new THREE.BufferAttribute(smokeAt, 3));
  smokeShape.setAttribute('color', new THREE.BufferAttribute(smokeTone, 4));
  const smoke = new THREE.Points(smokeShape, new THREE.PointsMaterial({ map: glowMap, size: 8, vertexColors: true, transparent: true, depthWrite: false }));
  smoke.frustumCulled = false;
  smoke.visible = false;
  smokeAt.fill(-50);
  scene.add(smoke);
  function smokeUp(t, cold) {
    smoke.visible = cold > 0.15 && started;
    if (!smoke.visible) return;
    let n = 0;
    const near = [];
    for (const b of buildings) {
      if (b.progress < 1 || !CHIMNEYS[b.type] || !b.group.visible || b.hp <= 0) continue;
      if (Math.hypot(b.x - cameraFocus.x, b.z - cameraFocus.z) > 60) continue;
      for (const off of CHIMNEYS[b.type](b)) near.push([b, off]);
    }
    for (const [b, [ox, oy, oz]] of near.slice(0, MAX_SMOKE)) {
      for (let p = 0; p < PUFFS; p++, n++) {
        const age = ((t / SMOKE_LIFE + p / PUFFS + (b.x * 7.3 + b.z * 3.1 + ox)) % 1 + 1) % 1;
        const k = n * 3;
        smokeAt[k] = b.x + ox + age * (0.9 + Math.sin(t * 0.6 + p) * 0.12);
        smokeAt[k + 1] = b.group.position.y + oy + age * 3.4;
        smokeAt[k + 2] = b.z + oz + Math.sin(age * 5 + p * 2) * 0.12 + age * 0.25;
        const fade = Math.min(1, age * 6) * (1 - age) ** 1.5;
        const c = n * 4, grey = 0.2 + age * 0.1 - darkness * 0.1;
        smokeTone[c] = grey + 0.03; smokeTone[c + 1] = grey; smokeTone[c + 2] = grey - 0.02; smokeTone[c + 3] = 0.95 * fade * Math.min(1, cold * 2);
      }
    }
    for (let i = n * 3; i < smokeAt.length; i += 3) smokeAt[i + 1] = -50;
    smokeShape.attributes.position.needsUpdate = smokeShape.attributes.color.needsUpdate = true;
  }

  // ---------- Weather: snow, falling leaves, rain ----------
  const BOX = 46, TOP = 24;
  function fall(count, size, material, shape = 'points') {
    const at = new Float32Array(count * (shape === 'points' ? 3 : 6)), speed = new Float32Array(count), sway = new Float32Array(count);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const object = shape === 'points' ? new THREE.Points(geometry, material) : new THREE.LineSegments(geometry, material);
    object.frustumCulled = false;
    object.visible = false;
    scene.add(object);
    for (let i = 0; i < count; i++) { speed[i] = 1 + Math.random() * 0.6; sway[i] = Math.random() * 20; }
    return { count, at, speed, sway, geometry, object, seeded: false, shape };
  }
  const flakes = fall(650, 0.13, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.9, depthWrite: false }));
  const leafColour = new Float32Array(240 * 3);
  const leaves = fall(240, 0.22, new THREE.PointsMaterial({ size: 0.24, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }));
  for (let i = 0; i < 240; i++) {
    const c = new THREE.Color([0xb8501c, 0xd9781e, 0xd9b32a, 0x8c3a1c, 0xc2461f][i % 5]);
    leafColour.set([c.r, c.g, c.b], i * 3);
  }
  leaves.geometry.setAttribute('color', new THREE.BufferAttribute(leafColour, 3));
  const rain = fall(420, 0, new THREE.LineBasicMaterial({ color: 0xa9bccd, transparent: true, opacity: 0.5, depthWrite: false }), 'lines');
  function weather(system, density, dt, t, { drop, drift, wobble }) {
    const { count, at, speed, sway, geometry, object, shape } = system;
    const shown = Math.floor(count * Math.max(0, Math.min(1, density)));
    object.visible = shown > 0 && started && !lowGraphics;
    if (!object.visible) return;
    geometry.setDrawRange(0, shape === 'points' ? shown : shown * 2);
    const cx = cameraFocus.x, cz = cameraFocus.z, stride = shape === 'points' ? 3 : 6;
    for (let i = 0; i < shown; i++) {
      const k = i * stride;
      if (!system.seeded) { at[k] = cx + (Math.random() - 0.5) * BOX; at[k + 1] = Math.random() * TOP; at[k + 2] = cz + (Math.random() - 0.5) * BOX; }
      at[k + 1] -= drop * speed[i] * dt;
      at[k] += Math.sin(t * 0.7 + sway[i]) * wobble * dt + drift * dt;
      at[k + 2] += Math.cos(t * 0.5 + sway[i]) * wobble * 0.6 * dt;
      if (at[k + 1] < 0) at[k + 1] += TOP;
      if (at[k] - cx > BOX / 2) at[k] -= BOX; else if (at[k] - cx < -BOX / 2) at[k] += BOX;
      if (at[k + 2] - cz > BOX / 2) at[k + 2] -= BOX; else if (at[k + 2] - cz < -BOX / 2) at[k + 2] += BOX;
      if (shape === 'lines') { at[k + 3] = at[k] - 0.07; at[k + 4] = at[k + 1] + 0.7; at[k + 5] = at[k + 2]; }
    }
    system.seeded = true;
    geometry.attributes.position.needsUpdate = true;
  }
  function weatherUp(dt, t) {
    const night = 0.35 + 0.65 * darkness;
    const into = year.to, active = year.changing && year.p > 0 && year.p < 1;
    const snowD = year.fixed ? 0.55 : active && into === 3 ? night : year.w[3] > 0.99 ? 0.3 : 0;
    const leafD = active && into === 2 ? night * 0.8 : year.w[2] > 0.99 ? 0.25 : 0;
    const rainD = active && into === 0 ? night : 0;
    weather(flakes, snowD, dt, t, { drop: 1.3, drift: 0.25, wobble: 0.35 });
    weather(leaves, leafD, dt, t, { drop: 0.8, drift: 0.7, wobble: 1.1 });
    weather(rain, rainD, dt, t, { drop: 15, drift: 0.8, wobble: 0 });
    flakes.object.material.opacity = 0.9 * (1 - darkness * 0.45);
  }

  // ---------- The label ----------
  const label = document.createElement('div');
  label.id = 'seasonLabel';
  label.style.cssText = 'position:fixed;top:78px;left:50%;transform:translateX(-50%);z-index:5;padding:3px 12px;border-radius:12px;' +
    'background:#5a3b1c;border:2px solid #c9a35a;color:#ffe9b8;font:600 13px system-ui,sans-serif;pointer-events:none;display:none;white-space:nowrap';
  document.body.appendChild(label);
  const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function updateLabel() {
    if (!started || (!seasons && !fixedWinter)) { label.style.display = 'none'; return; }
    label.style.display = '';
    if (year.fixed) label.textContent = 'Winter map';
    else if (year.changing && year.p < 1) label.textContent = `${NAMES[year.from]} \u2192 ${NAMES[year.to]}`;
    else {
      const season = NAMES[year.to];
      label.textContent = `${season} \u00b7 changes in ${clockText(year.left)}`;
    }
  }

  // ---------- Each frame ----------
  let lastReal = performance.now(), slow = 0, snowSet = false;
  const gameLight = updateLight;
  updateLight = step => {
    const now = performance.now(), dt = Math.min(0.25, (now - lastReal) / 1000);
    lastReal = now;
    if (started && seasons) {
      seasonClock += dt;
      dayTime = seasonClock;                                   // the day cycle follows the year, so friends see the same night
    }
    gameLight(step);
    year = yearAt(seasonClock);
    const a = amounts();
    fogUniforms.snowAmount.value = a.snow;
    fogUniforms.autumnAmount.value = a.autumn;
    fogUniforms.summerAmount.value = a.summer;
    fogUniforms.iceAmount.value = a.snow;
    snowLine.value = 22 - a.snow * 16;
    // the sky's mood: summer is clear, autumn hazy and warm, winter pale and grey
    const raining = year.changing && year.to === 0 && year.p > 0 && year.p < 1 ? 1 - Math.abs(year.p - 0.5) * 1.6 : 0;
    const mix = list => list.reduce((sum, value, i) => sum + value * year.w[i], 0);
    hazeBoost = mix([1, 0.7, 1.2, 1.35]) + raining * 0.5;
    cloudBoost = mix([0.85, 0.55, 1, 0.8]) + raining * 0.3;
    hazeTint.setRGB(mix([1, 1, 1.12, 0.9]), mix([1, 1, 0.92, 0.94]), mix([1, 1, 0.74, 1]));
    // bare trees and drifts come in the dark of the night, once the snow is well on its way (and go out the same way)
    if (!snowSet && a.snow > 0.3) { snowSet = true; dressLook(true); }
    else if (snowSet && a.snow < 0.25 && !fixedWinter) { snowSet = false; dressLook(false); }
    slow += dt;
    if (slow > 0.4) {
      slow = 0;
      seasonLight();
      deerMaterial.emissive.setHex(gameDeerLook).add(new THREE.Color(COAT).multiplyScalar(a.snow));
      for (const bear of bears) lighten(bear.group, a.snow);
      updateLabel();
    }
    const t = now / 1000;
    weatherUp(Math.min(step, 0.1), t);
    smokeUp(t, a.cold);
  };

  // ---------- The switches ----------
  const gameSetWinter = setWinter;
  setWinter = on => {
    gameSetWinter(on);
    fixedWinter = Boolean(on);
    if (fixedWinter) { snowSet = true; dressLook(true); }
    else if (!seasons) { snowSet = false; dressLook(false); }
  };
  const gameSetSeasons = setSeasons;
  setSeasons = on => {
    gameSetSeasons(on && !fixedWinter);
    year = yearAt(0);
    if (seasons) { snowSet = false; dressLook(false); }
  };
  seasonSync = clock => { if (seasons && Math.abs(clock - seasonClock) > 1.5) seasonClock = clock; };
  window.__seasons = { jump: t => { seasonClock = t; }, state: () => year, flakes: flakes.object, leaves: leaves.object, rain: rain.object };
})();
