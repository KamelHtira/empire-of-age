'use strict';
// ---------- Outlines through mountains ----------
// Whatever of yours a mountain hides is traced in your colour. Off screen, the rocks are drawn for
// their depth only, then your own things where they lie further away than that; the edge of what
// comes out is painted over the finished picture.
const OWN_LAYER = 2;
const unfogged = material => {                  // these are not part of the world, so no fog of war
  material.onBeforeCompile = () => {};
  material.customProgramCacheKey = () => 'outline';
  return material;
};
const depthOnly = unfogged(new THREE.MeshBasicMaterial({ colorWrite: false }));
const behind = unfogged(new THREE.MeshBasicMaterial({ color: 0xffffff, depthFunc: THREE.GreaterDepth, depthWrite: false }));
const hidden = new THREE.WebGLRenderTarget(1, 1);
// Each pass is given just what it draws, not the whole world. These lists only borrow the objects,
// which stay where they are in the real scene and keep the positions worked out there.
const rockPass = new THREE.Scene(), ownPass = new THREE.Scene();
rockPass.matrixWorldAutoUpdate = ownPass.matrixWorldAutoUpdate = false;
rockPass.overrideMaterial = depthOnly;
ownPass.overrideMaterial = behind;
const edges = new THREE.ShaderMaterial({
  uniforms: { mask: { value: hidden.texture }, step: { value: new THREE.Vector2() }, color: { value: new THREE.Color() } },
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D mask;
uniform vec2 step;
uniform vec3 color;
varying vec2 vUv;
void main() {
  float here = texture2D(mask, vUv).a, edge = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    edge = max(edge, abs(texture2D(mask, vUv + step * vec2(x, y)).a - here));
  }
  if (edge < 0.5) discard;
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`,
  depthTest: false, depthWrite: false,
});
const edgeSheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edges);
edgeSheet.frustumCulled = false;                // it covers the screen wherever the camera is
const edgeScene = new THREE.Scene().add(edgeSheet);
const bufferSize = new THREE.Vector2();

// Is a mountain between this and the camera? Looked at a few times a second.
const veils = new WeakMap();
function behindRock(thing) {
  const now = performance.now(), known = veils.get(thing);
  if (known && now < known.until) return known.hidden;
  const at = thing.group.position, wide = thing.half ?? 0.6;
  const low = heightAt(at.x, at.z) + 0.1;
  const hidden = [-wide, 0, wide].some(side => {
    const dx = camera.position.x - at.x - side, dy = camera.position.y - low, dz = camera.position.z - at.z;
    const far = Math.hypot(dx, dz);
    for (let step = 0.5; step < far; step++) {
      const y = low + dy * step / far;
      if (y > 40) break;                                  // higher than any mountain
      if (rockTop(at.x + side + dx * step / far, at.z + dz * step / far) > y) return true;
    }
    return false;
  });
  veils.set(thing, { hidden, until: now + 200 + Math.random() * 100 });
  return hidden;
}

function outlineHidden() {
  if (!started || !rockMeshes.size) return;
  const own = [...units, ...buildings].filter(thing => thing.owner === me && thing.group.parent && (!lowGraphics || behindRock(thing)) &&
    (!glasses || middle.intersectsSphere(glassesBall.set(thing.group.position, thing.half ?? 1))));
  if (!own.length) return;
  for (const thing of own) {
    thing.group.traverse(part => {             // the models, not the discs and rings under them
      if (part.isMesh && !part.material.isMeshBasicMaterial) part.layers.enable(OWN_LAYER);
    });
  }
  renderer.getDrawingBufferSize(bufferSize);
  if (hidden.width !== bufferSize.x || hidden.height !== bufferSize.y) hidden.setSize(bufferSize.x, bufferSize.y);

  for (const thing of own) for (const { mesh } of thing.inst ?? []) mesh.visible = true;     // drawn by themselves for this
  rockPass.children = [...rockMeshes];
  ownPass.children = own.map(thing => thing.group);
  const alpha = renderer.getClearAlpha();
  renderer.info.autoReset = false;               // the meter counts these passes with the picture
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(hidden);
  renderer.clear();
  renderer.autoClear = false;
  renderer.render(rockPass, camera);
  camera.layers.set(OWN_LAYER);                  // leaves out the discs and rings
  renderer.render(ownPass, camera);
  camera.layers.set(0);
  for (const thing of own) for (const { mesh } of thing.inst ?? []) mesh.visible = false;
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(alpha);
  const width = lowGraphics ? 0.6 : 2 * renderer.getPixelRatio();
  edges.uniforms.step.value.set(width / bufferSize.x, width / bufferSize.y);
  edges.uniforms.color.value.set(me.color);
  renderer.render(edgeScene, camera);
  renderer.autoClear = true;
  renderer.info.autoReset = true;
}

// ---------- Glasses ----------
// The whole screen gets the land and, for everything on it, one plain block: all the blocks in a single
// draw call. Only the square in the middle is then drawn properly, and since the camera is narrowed to
// that square, whatever lies outside it is not even sent to be drawn.
const glassesBall = new THREE.Sphere();
const stand = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial(), 6000);
stand.frustumCulled = false;
const roughPass = new THREE.Scene();
roughPass.matrixWorldAutoUpdate = false;                        // it only borrows what it draws
roughPass.background = scene.background;
const standSpot = new THREE.Object3D(), standColour = new THREE.Color(), middleMatrix = new THREE.Matrix4();
const NODE_BLOCKS = { wood: [1.2, 2.2, 0x2f6b34], gold: [1, 0.8, 0xd9b030], metal: [1, 0.8, 0x8a93a0], food: [1, 0.7, 0xa03a4a] };

function standIns() {
  let count = 0;
  const put = (x, z, w, h, d, colour) => {
    if (count >= stand.instanceMatrix.count) return;
    standSpot.position.set(x, heightAt(x, z), z);
    standSpot.scale.set(w, h, d);
    standSpot.updateMatrix();
    stand.setMatrixAt(count, standSpot.matrix);
    stand.setColorAt(count++, standColour.set(colour));
  };
  // shown as it is, or as last seen if the fog has closed over it
  const known = item => item.group.visible || Boolean(memory.get(item));
  for (const node of nodes) {
    const look = !node.fish && NODE_BLOCKS[node.kind];
    if (look && known(node)) put(node.x, node.z, look[0], look[1], look[0], look[2]);
  }
  for (const b of buildings) {
    if (!known(b)) continue;
    const wide = b.half * 1.6, low = b.type === 'bridge';
    put(b.x, b.z, wide, low ? 0.3 : b.type === 'wall' ? 1.6 : 1.8, wide, b.owner.color);
  }
  for (const u of units) {
    if (!u.group.visible) continue;
    const { x, z } = u.group.position, big = u.mount || isGun(u) || u.type === 'ram' || u.water;
    if (u.giant) { put(x, z, 2.4, 4.5, 2, u.selected ? 0xffffff : u.owner.color); continue; }
    put(x, z, big ? 1.2 : 0.6, big ? 1.4 : 1.3, big ? 1.2 : 0.6, u.selected ? 0xffffff : u.owner.color);
  }
  for (const bear of bears) if (bear.group.visible) put(bear.group.position.x, bear.group.position.z, 1, 1, 1, 0x5a3a22);
  stand.count = count;
  stand.instanceMatrix.needsUpdate = true;
  if (stand.instanceColor) stand.instanceColor.needsUpdate = true;
}

function drawThroughGlasses() {
  updateDiscs();
  updateInstances();
  const on = glasses && started && !gallery && !lab;
  document.getElementById('glassesFrame').hidden = !on;
  renderer.info.autoReset = !on;                    // the meter counts both drawings
  if (!on) {
    renderer.render(scene, camera);
    return;
  }
  renderer.info.reset();
  if (glasses === 2) renderer.clear();              // black glasses: nothing at all round the square
  else drawRoughly();
  drawMiddle();
}

function drawRoughly() {
  standIns();
  const tufts = scenery.filter(item => item.mesh.visible);
  for (const { mesh } of tufts) mesh.visible = false;
  roughPass.children = [skyLight, sun, ground, heartLand, ...riverMeshes, ...[...grown.values()].map(area => area.group),
    stand, ghost, marker, rallyFlag];
  const shadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.render(roughPass, camera);
  renderer.shadowMap.autoUpdate = shadows;
  for (const { mesh } of tufts) mesh.visible = true;
}

function drawMiddle() {
  const side = Math.round(innerHeight * GLASSES_SIZE), x = Math.round((innerWidth - side) / 2), top = Math.round((innerHeight - side) / 2);
  camera.setViewOffset(innerWidth, innerHeight, x, top, side, side);
  middle.setFromProjectionMatrix(middleMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  renderer.setViewport(x, innerHeight - top - side, side, side);
  renderer.setScissor(x, innerHeight - top - side, side, side);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, innerWidth, innerHeight);
  camera.clearViewOffset();
}

function showGlassesChoice() {
  document.getElementById('glassesButton').textContent = `Glasses: ${GLASSES_NAMES[glasses]}`;
}
document.getElementById('glassesButton').addEventListener('click', e => {
  e.target.blur();
  glasses = (glasses + 1) % GLASSES_NAMES.length;
  try { localStorage.setItem(GLASSES, String(glasses)); } catch { /* private windows may refuse */ }
  showGlassesChoice();
});
showGlassesChoice();

// ---------- Lower graphics ----------
function applyGraphics() {
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = !lowGraphics;
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
  scene.traverse(part => { for (const material of [part.material].flat()) if (material) material.needsUpdate = true; });
  natureNow = lowGraphics ? 'old' : savedNature();
  rockCubes.value = natureNow === 'voxel' ? 1 : 0;
  for (const node of nodes) if (!node.fish && !node.meat && !node.crate) dressNode(node.group.children[0], node.kind, node.x, node.z);
  cleared = '';
  scatterScenery();
  for (const [i, area] of grown) {                        // and the squares opened since the start
    if (toPaint.includes(i)) continue;
    const before = scenery.length;
    scatterScenery(regionBox(i), i);
    for (const { mesh } of scenery.slice(before)) area.group.add(mesh);
  }
  clearScenery();
  mergeBuildings();
  showGraphicsChoice();
}
function showGraphicsChoice() {
  document.getElementById('lowGraphics').checked = lowGraphics;
  document.getElementById('graphicsButton').textContent = `Graphics: ${lowGraphics ? 'low' : 'high'}`;
}
function setLowGraphics(on) {
  lowGraphics = on;
  try { localStorage.setItem(LOW_GRAPHICS, on ? '1' : '0'); } catch { /* private windows may refuse */ }
  applyGraphics();
}
document.getElementById('lowGraphics').addEventListener('change', e => setLowGraphics(e.target.checked));
document.getElementById('graphicsButton').addEventListener('click', e => { e.target.blur(); setLowGraphics(!lowGraphics); });
showGraphicsChoice();

// ---------- The Gallery ----------
// Every building and every design of it, standing on the ground as it would in a game
let gallery = null;                             // { items, chosen } while it is open
const GALLERY_TYPES = ['house', 'mill', 'townCenter', 'barracks', 'lumberCamp', 'miningCamp', 'market', 'stable',
  'workshop', 'blacksmith', 'tower', 'healer', 'huntingLodge', 'library', 'cottonFarm', 'fortress', 'dock', 'mine', 'lighthouse'];

const titleOf = type => (menu.querySelector(`[data-build="${type}"] span`)?.textContent ??
  menu.querySelector(`[data-build="${type}"]`)?.textContent ?? type).split(/[\n(]/)[0].trim();

function openGallery() {
  if (started) return;
  buildWorld(320, false);                          // roomy enough for every row
  for (const item of [...(treeGrid = null, navGrids = {}, nodes).splice(0), ...bears.splice(0)]) scene.remove(item.group);
  removeSites();
  paintGround();
  scatterScenery();
  fogged = false;
  players.push(makePlayer('Blue', COLOURS[0][1], 1));
  me = players[0];
  started = true;
  gallery = { items: [], chosen: null };
  document.body.classList.add('gallery');
  field('lobby').hidden = true;
  field('gallery').hidden = false;

  // one row for each building with several designs, then the rest four to a row
  const many = GALLERY_TYPES.filter(type => DESIGNS[type]?.length > 1);
  const rows = many.map(type => DESIGNS[type].map(design => [type, design]));
  const single = GALLERY_TYPES.filter(type => !many.includes(type)).map(type => [type, DESIGNS[type]?.[0]]);
  for (let i = 0; i < single.length; i += 4) rows.push(single.slice(i, i + 4));

  let z = -52;
  for (const row of rows) {
    const widest = Math.max(...row.map(([type]) => BUILDINGS[type].size));
    const step = widest + 4;
    z += widest / 2;
    row.forEach(([type, design], i) => {
      const x = -40 + (i - (row.length - 1) / 2) * step;
      const building = placeBuilding(type, x, z, undefined, me, design?.key);
      building.progress = 1;
      const label = document.createElement('div');
      field('galleryLabels').append(label);
      gallery.items.push({ type, design, building, label });
    });
    z += widest / 2 + 7;
  }

  field('galleryJumps').replaceChildren(...GALLERY_TYPES.map(type => {
    const button = document.createElement('button');
    button.textContent = titleOf(type) + (DESIGNS[type]?.length > 1 ? ` (${DESIGNS[type].length})` : '');
    button.addEventListener('click', () => {
      button.blur();
      visit(type);
    });
    return button;
  }));
  // a stand of samples to judge the trees and resources by
  gallery.samples = [...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ['wood', -50 + i * 2.8, -63]),
    ...['food', 'gold', 'metal'].map((kind, i) => [kind, -44 + i * 3.6, -59.5])].map(([kind, x, z], i) => {
    const mesh = new THREE.Mesh(undefined, natureMaterial);
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    return { mesh, kind, x, z, shape: i };
  });
  dressSamples();
  // three villagers and the Discoverer, standing by
  const folk = { villager: createVillager, discoverer: createDiscoverer, soldier: createSoldier, archer: createArcher, musketeer: createMusketeer };
  gallery.people = ['villager', 'discoverer', 'soldier', 'archer', 'musketeer'].map((type, i) => {
    const model = folk[type](-46 + i * 1.9, -56.5);
    units.splice(units.indexOf(model), 1);
    voxelPerson(model);
    bake(model);
    return model;
  });
  for (const [create, i] of [createHorseman, createHorseArcher, createKnight].map((create, i) => [create, i])) {
    const model = create(-33 + i * 2.6, -56.5);
    units.splice(units.indexOf(model), 1);
    voxelUnit(model);
    bake(model);
    gallery.people.push(model);
  }
  [createCannon, createCulverin, createRam].forEach((create, i) => {
    const model = create(-24.5 + i * 3, -56.5);
    units.splice(units.indexOf(model), 1);
    voxelUnit(model);
    bake(model);
    gallery.people.push(model);
  });
  [createBoat, createWarBoat].forEach((create, i) => {
    const model = create(-15 + i * 4, -56.5);
    units.splice(units.indexOf(model), 1);
    voxelUnit(model);
    if (model.type === 'boat') model.net.visible = true;
    model.group.rotation.y = 1.1;                        // broadside on, to show the sails
    bake(model);
    gallery.people.push(model);
  });
  createFish(-7, -56.5);
  nodes.at(-1).group.position.y = 0.4;
  const school = nodes.pop();                           // out of the water, so set out by hand
  school.swimmers.forEach((fish, i) => fish.position.set(i % 2 ? 0.5 : -0.5, 0.1, i < 2 ? -0.5 : 0.5));
  gallery.people.push(school);
  createBear(-35.6, -56.5);
  const sample = bears.pop();
  sample.healthBar.visible = false;
  gallery.people.push(sample);
  const jump = document.createElement('button');
  jump.textContent = 'Trees and people';
  jump.addEventListener('click', () => {
    jump.blur();
    cameraFocus.set(-40, 0, -61);
    cameraDistance = shownDistance = Math.min(90, 30 / camera.aspect);
    showCard(null);
  });
  field('galleryJumps').prepend(jump);
  showLights();
  visit('house');
}

// The samples show every shape, not only what their spot would grow
function dressSamples() {
  for (const { mesh, kind, x, z, shape } of gallery.samples) {
    dressNode(mesh, kind, x, z);
    if (natureNow !== 'voxel' || kind !== 'wood') continue;
    const [name, i] = [['pine', 0], ['pine', 1], ['pine', 2], ['oak', 0], ['oak', 1], ['oak', 2], ['birch', 0], ['birch', 1]][shape];
    mesh.geometry = natureShape(name, i);
    mesh.scale.y = 1;
  }
}
function pickNature(style) {
  natureNow = style;
  try { localStorage.setItem(NATURE, style); } catch { /* private windows may refuse */ }
  rockCubes.value = style === 'voxel' ? 1 : 0;
  dressSamples();
  scatterScenery();
  clearScenery();
}

function showLights() {
  field('galleryLights').replaceChildren('Light:', ...Object.entries(LIGHTS).map(([key, look]) => {
    const button = document.createElement('button');
    button.textContent = look.name;
    button.classList.toggle('active', key === lightNow);
    button.addEventListener('click', () => {
      button.blur();
      pickLight(key);
      showLights();
    });
    return button;
  }), 'Nature:', ...[['voxel', 'Voxel'], ['old', 'Old']].map(([style, name]) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.classList.toggle('active', style === natureNow);
    button.addEventListener('click', () => {
      button.blur();
      pickNature(style);
      showLights();
    });
    return button;
  }));
}

function visit(type) {
  const all = gallery.items.filter(item => item.type === type);
  const chosen = all.find(item => item.design === designOf(type)) ?? all[0];
  const middle = all.reduce((sum, item) => sum + item.building.x, 0) / all.length;
  cameraFocus.set(middle, 0, chosen.building.z + 1);
  cameraDistance = shownDistance = Math.max(18, chosen.building.half * 6, Math.min(90, all.length * 8.5 / camera.aspect));
  showCard(chosen);
}

function showCard(item) {
  gallery.chosen = item;
  const card = field('gallery').querySelector('.card'), button = field('useDesign');
  card.hidden = !item;
  if (!item) return;
  const several = DESIGNS[item.type]?.length > 1, used = !several || item.design === designOf(item.type);
  card.querySelector('h3').textContent = item.design && several ? item.design.name : titleOf(item.type);
  card.querySelector('p').textContent = several ? `${titleOf(item.type)} design` : 'Only one design so far';
  button.hidden = !several;
  button.textContent = used ? '\u2713 Used in your games' : 'Use this in my games';
  button.disabled = used;
}

// Keeps the models moving and the name tags under them
function updateGallery(dt) {
  const spot = new THREE.Vector3();
  for (const { type, design, building, label } of gallery.items) {
    showBuilding(building, dt);
    const several = DESIGNS[type]?.length > 1, used = several && design === designOf(type);
    label.textContent = several ? `${used ? '\u2713 ' : ''}${design.name}` : titleOf(type);
    label.classList.toggle('used', used);
    spot.set(building.x, 0, building.z + building.half + 0.6).project(camera);
    label.hidden = spot.z > 1 || Math.abs(spot.x) > 1.1 || Math.abs(spot.y) > 1.1;
    label.style.left = `${(spot.x + 1) / 2 * innerWidth}px`;
    label.style.top = `${(1 - spot.y) / 2 * innerHeight}px`;
  }
}

// ---------- Combat lab ----------
// Two armies of any troops, on flat ground, with the real fighting rules. Everything is the game's own code:
// the armies are given the same orders a player gives.
let lab = null;
const LAB_UNITS = ['soldier', 'archer', 'horseman', 'horseArcher', 'knight', 'musketeer', 'cannon', 'culverin', 'ram'];
const LAB_SIDES = ['Blue', 'Red'];

function openLab() {
  if (started) return;
  buildWorld(160, false);
  for (const item of [...(treeGrid = null, navGrids = {}, nodes).splice(0), ...bears.splice(0)]) scene.remove(item.group);
  removeSites();
  paintGround();
  scatterScenery();
  fogged = false;
  players.push(makePlayer('Blue', COLOURS[0][1], 1), makePlayer('Red', COLOURS[1][1], 2));
  me = players[0];
  started = true;
  navGrids = {};
  issue({ type: 'unlimited', on: true });
  // a stretch of dry land well away from the river
  const bank = [-1, 1].map(side => riverX(0) + side * 45).find(x => Math.abs(x) < 55) ?? 0;
  lab = { centre: { x: bank, z: 0 }, gap: 24, speed: 1, count: 10, recipe: [{}, {}], stance: ['aggressive', 'aggressive'],
    upgrades: [false, false], saveSpeed: false, charge: 'both', fighting: false, over: false, time: 0, begin: [0, 0], wait: 0 };
  document.body.classList.add('lab');
  field('lobby').hidden = true;
  field('who').textContent = 'Blue';
  selectOnly([]);
  cameraFocus.set(lab.centre.x, 0, lab.centre.z);
  cameraDistance = shownDistance = 50;
  drawLab();
}

const labUnits = side => units.filter(u => u.owner === players[side]);

function labLayout(list, side, back = 0) {
  const sign = side ? 1 : -1, { centre, gap } = lab;
  const spacing = Math.max(1.1, ...list.map(u => u.radius * 2 + 0.5));
  const ordered = [...list].sort((a, b) => formationClass(a) - formationClass(b));         // same order as a marching army
  const width = 12;
  for (let r = 0; r * width < ordered.length; r++) {
    const row = ordered.slice(r * width, (r + 1) * width);
    row.forEach((u, c) => {
      const x = centre.x + sign * (gap / 2 + back + r * spacing), z = centre.z + (c - (row.length - 1) / 2) * spacing;
      Object.assign(u, { path: [], target: null, march: null });
      u.group.position.set(x, heightAt(x, z), z);
      u.group.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    });
  }
}

function labSpawn(side, type, n) {
  const made = [];
  for (let i = 0; i < n; i++) {
    const unit = spawn(type, 0, 0, players[side]);
    if (lab.stance[side] !== 'aggressive') unit.stance = lab.stance[side];
    made.push(unit);
  }
  return made;
}

function labClear(side) {
  for (const u of labUnits(side)) {
    units.splice(units.indexOf(u), 1);
    scene.remove(u.group);
  }
}

// Put a side back as its list says: full health, in a line
function labBuild(side) {
  labClear(side);
  const player = players[side];
  player.upgrades.clear();
  if (lab.upgrades[side]) for (const key in UPGRADES) if (UPGRADES[key].unit && UPGRADES[key].unit !== 'villager') player.upgrades.add(key);
  const list = Object.entries(lab.recipe[side]).flatMap(([type, n]) => labSpawn(side, type, n));
  labLayout(list, side);
}

function labReset() {
  lab.fighting = lab.over = false;
  lab.time = 0;
  for (const arrow of arrows.splice(0)) scene.remove(arrow.mesh);
  labBuild(0);
  labBuild(1);
  selectOnly([]);
}

function labAdd(side, type) {
  lab.recipe[side][type] = (lab.recipe[side][type] ?? 0) + lab.count;
  if (!lab.fighting) return labBuild(side);
  labLayout(labSpawn(side, type, lab.count), side, 14);                  // reinforcements wait behind the line
}

function labFight() {
  if (lab.fighting) return;
  lab.fighting = true;
  lab.begin = [labUnits(0).length, labUnits(1).length];
  [0, 1].forEach(side => {
    const mine = labUnits(side), foes = labUnits(1 - side);
    if (!mine.length || !foes.length) return;
    if (lab.charge === 'blue' && side === 1 || lab.charge === 'red' && side === 0) return;
    const x = foes.reduce((sum, u) => sum + u.group.position.x, 0) / foes.length;
    const z = foes.reduce((sum, u) => sum + u.group.position.z, 0) / foes.length;
    execute(players[side], { type: 'order', march: true, units: mine.map(u => u.id), x, z });
  });
}

function labStance(side, value) {
  lab.stance[side] = value;
  execute(players[side], { type: 'stance', units: labUnits(side).map(u => u.id), value });
}

function drawLab() {
  const panel = field('lab');
  panel.hidden = false;
  panel.replaceChildren();
  const make = (tag, text, parent = panel, click) => {
    const item = document.createElement(tag);
    if (text != null) item.textContent = text;
    if (click) item.addEventListener('click', () => { click(item); item.blur?.(); });
    parent.append(item);
    return item;
  };
  const choose = (parent, label, options, value, change) => {
    const holder = make('label', `${label} `, parent), select = make('select', null, holder);
    for (const [v, name] of options) {
      const option = make('option', name, select);
      option.value = v;
    }
    select.value = String(value);
    select.addEventListener('change', () => { change(select.value); select.blur(); });
  };
  make('h3', 'Combat test');
  const top = make('div'); top.className = 'row';
  make('button', 'Back to menu', top, () => location.reload());
  make('button', 'Fight!', top, () => labFight()).className = 'go';
  make('button', 'Reset', top, () => labReset());
  const how = make('div'); how.className = 'row';
  choose(how, 'Add', [1, 5, 10, 20, 30, 50].map(n => [n, `${n} at a time`]), lab.count, v => { lab.count = Number(v); });
  choose(how, 'Speed', [[0, 'Paused'], [0.25, '0.25x'], [0.5, '0.5x'], [1, '1x'], [2, '2x'], [4, '4x']], lab.speed, v => { lab.speed = Number(v); });
  const set = make('div'); set.className = 'row';
  choose(set, 'Armies start', [[14, 'close'], [24, 'near'], [36, 'far'], [50, 'very far']], lab.gap, v => { lab.gap = Number(v); if (!lab.fighting) { labBuild(0); labBuild(1); } });
  choose(set, 'Who charges', [['both', 'Both'], ['blue', 'Blue only'], ['red', 'Red only']], lab.charge, v => { lab.charge = v; });
  const speedy = make('label', null, set), tick = make('input', null, speedy);
  tick.type = 'checkbox';
  tick.checked = lab.saveSpeed;
  tick.addEventListener('change', () => { lab.saveSpeed = tick.checked; });
  speedy.append(' Simpler look in big crowds (faster)');
  const sides = make('div'); sides.className = 'sides';
  LAB_SIDES.forEach((name, side) => {
    const column = make('div', null, sides);
    column.className = name.toLowerCase();
    make('h4', name, column);
    for (const type of LAB_UNITS) {
      const button = make('button', null, column, () => { labAdd(side, type); drawLab(); });
      button.append(make('span', TITLES[type]), make('span', lab.recipe[side][type] ?? ''));
    }
    make('button', 'Clear army', column, () => { lab.recipe[side] = {}; labClear(side); drawLab(); });
    choose(column, 'Stance', Object.entries(STANCES), lab.stance[side], v => labStance(side, v));
    const check = make('label', null, column), box = make('input', null, check);
    box.type = 'checkbox';
    box.checked = lab.upgrades[side];
    box.addEventListener('change', () => { lab.upgrades[side] = box.checked; if (!lab.fighting) labBuild(side); });
    check.append(' All upgrades');
  });
  const readout = make('div', null);
  readout.className = 'readout';
  readout.id = 'labReadout';
  make('p', 'Click a troop to add it to that army. Drag a box round Blue units and right click to give your own orders (Ctrl or Alt right click is attack-move). Reset puts both armies back.', panel).className = 'note';
}

function updateLab(dt) {
  if (!lab || (lab.wait -= dt) > 0) return;
  lab.wait = 0.2;
  const alive = [0, 1].map(labUnits);
  if (lab.fighting && !lab.over && (!alive[0].length || !alive[1].length)) lab.over = true;
  if (lab.fighting && !lab.over) lab.time += 0.2 * lab.speed;
  const line = side => {
    const list = alive[side], hp = list.reduce((sum, u) => sum + u.hp, 0), full = list.reduce((sum, u) => sum + u.maxHp, 0);
    const types = {};
    for (const u of list) types[u.type] = (types[u.type] ?? 0) + 1;
    const lost = lab.fighting ? lab.begin[side] - list.length : 0;
    return `${LAB_SIDES[side]}: ${list.length} left${lab.fighting ? `, ${lost} lost` : ''} · health ${Math.round(hp)} / ${Math.round(full)}\n   ` +
      (Object.entries(types).map(([t, n]) => `${n} ${TITLES[t].toLowerCase()}`).join(', ') || 'nobody');
  };
  const verdict = lab.over ? (alive[0].length ? 'Blue wins' : alive[1].length ? 'Red wins' : 'Everybody fell') : lab.fighting ? 'Fighting' : 'Ready';
  const box = field('labReadout');
  if (box) box.textContent = `${verdict} · ${lab.time.toFixed(1)} s\n${line(0)}\n${line(1)}`;
}

field('openLab').addEventListener('click', openLab);
field('openGallery').addEventListener('click', openGallery);
field('leaveGallery').addEventListener('click', () => location.reload());
field('useDesign').addEventListener('click', () => {
  const { chosen } = gallery;
  pickDesign(chosen.type, chosen.design.key);
  showCard(chosen);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const step = Math.min(clock.getDelta(), 0.05);
  if (lab && lab.speed !== 1) {                          // the combat lab can slow things down or speed them up
    if (lab.speed === 0) { updateCamera(step); updatePointer(step); }
    else for (let i = 0, n = Math.max(1, Math.ceil(step * lab.speed / 0.05)); i < n; i++) frame(step * lab.speed / n);
  } else frame(step);
  updateLab(step);
  updateLight();
  lap('light');
  drawThroughGlasses();
  outlineHidden();
  lap('draw');
});

// Browsers stop drawing a tab you have switched away from. The host keeps the game going anyway.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
ticker.onmessage = () => {
  checkLinks();
  const idle = (performance.now() - lastFrame) / 1000;
  if (idle < (document.hidden ? 0.06 : 0.15) || guest || !started || !players.some(p => p.friend)) return;
  clock.getDelta();                             // this time is accounted for here
  for (let left = Math.min(idle, 1); left > 0; left -= 0.05) frame(Math.min(left, 0.05));
};
