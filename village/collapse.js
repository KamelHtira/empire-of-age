'use strict';
// Part of the game (game.html): a building that is pulled down or destroyed breaks into bricks that
// tumble outwards, heap up and shrink away, the foot giving way first. The game's own files are not
// changed: this wraps removeBuilding (the host's demolish and a friend's screen both end there) and
// updateCorpses (once a frame). Walls, gates and bridges just keep the dust.
(() => {
  const SKIP = new Set(['wall', 'gate', 'bridge']);
  const BASE = 0.26, CAP = 2600, AT_ONCE = 4;       // brick size for a small building; most bricks one building may break into; most falls at a time
  const shown = root => {
    const out = [];
    root.traverseVisible(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position?.count && !o.material.transparent && !o.material.isMeshBasicMaterial) out.push(o); });
    return out;
  };

  function collapse(b) {
    if (lowGraphics || SKIP.has(b.type) || b.progress < 1 || !b.group.visible || Shatter.counts().length >= AT_ONCE) return;
    const ground = heightAt(b.x, b.z);
    b.group.updateMatrixWorld(true);
    const meshes = shown(b.group);
    for (const extra of b.stage?.extras ?? []) if (extra.visible) meshes.push(...shown(extra));
    // bigger buildings break into bigger bricks, so a town hall is not tens of thousands of pieces
    let size = BASE * Math.max(1, Math.sqrt(b.half / 1.5));
    let cubes = Shatter.cubesOf(meshes, size, p => p.y > ground + 0.05);
    if (cubes.length > CAP) {
      size *= Math.sqrt(cubes.length / CAP) * 1.05;
      cubes = Shatter.cubesOf(meshes, size, p => p.y > ground + 0.05);
    }
    if (!cubes.length) return;
    const top = Math.max(...cubes.map(c => c.at.y), ground + 1);
    Shatter.burst(cubes, size, { middle: new THREE.Vector3(b.x, ground, b.z), push: 1.1, spread: [-1.2, 0.8], lift: 0.9,
      wait: p => (p.y - ground) / top * 0.45 + Math.random() * 0.18, stay: 3 });
  }

  const gameRemove = removeBuilding;
  removeBuilding = building => {
    try { collapse(building); } catch (error) { console.warn('collapse failed', error); }
    gameRemove(building);
  };
  const gameCorpses = updateCorpses;
  updateCorpses = dt => {
    gameCorpses(dt);
    Shatter.update(dt);
  };
  window.__collapse = { collapse, shown };
})();
