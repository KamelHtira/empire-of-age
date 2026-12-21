'use strict';
// ---------- Debug (only with ?debug in the address) ----------
// Lets a test page reach the game's insides: window.__debug. Without ?debug nothing is exposed.
if (new URLSearchParams(location.search).has('debug')) {
  window.__debug = {
    THREE, scene, renderer, units, buildings, nodes, bears, players, cameraFocus,
    spawn, attack, damage, die, issue, placeBuilding, strengthen, simulate, updateArrows, updateCombat, updateVillagers, updateAnimations,
    screenPosition, instPool, instUnits, discUnits, sharedShapes, selectBuilding, popUsed, popCap, updateTrainButton, updateStatus,
    // Puts a building's art on the ground in front of the camera, for judging it (nothing else is made)
    showModel(create, x, z) { const { group } = create(x, z, me); group.position.set(x, heightAt(x, z), z); scene.add(group); return group; },
    createLodge, createLibrary, BODY, COMBAT,
    get me() { return me; },
    get discCount() { return discs ? discs.count : -1; },
    setDist: d => { cameraDistance = d; },
    // Jumps the day to a moment (seconds into it, 0 to DAY_LENGTH) and reports how dark it is
    setDay(seconds) { dayTime = seconds; if (LIGHTS[lightNow].cycle) applyLook(dayNow()); return { dayTime, darkness, windowGlow }; },
    get day() { return { dayTime, darkness, windowGlow, DAY_LENGTH }; },
    // The draw calls of one picture of the scene (the meter on screen adds the shadow and outline passes)
    async drawCalls() {
      const draw = renderer.render.bind(renderer);
      let calls = 0;
      renderer.render = (s, c) => { draw(s, c); if (s === scene) calls = renderer.info.render.calls; };
      await new Promise(r => requestAnimationFrame(r));
      await new Promise(r => requestAnimationFrame(r));
      renderer.render = draw;
      return calls;
    },
  };
}
