'use strict';
// How the new townsfolk move, shared by village-preview.html and villager.html: the turns, the easing
// from one thing into the next, and the two jobs that farmhand-preview.html does not have.
window.Moves = (() => {
  const P = window.People;
  const { U, ease } = P;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  const joints = f => [f.body, f.pelvis, f.spine, f.head, f.hat, ...f.legs.flatMap(l => [l.hip, l.knee, l.ankle]),
    ...f.arms.flatMap(a => [a.shoulder, a.elbow])];
  // when what he is doing changes, he moves there from how he last stood instead of jumping
  function blend(v, kind, dt) {
    if (kind !== v.kind) Object.assign(v, { kind, since: 0, from: v.last });
    v.since += dt;
    const all = joints(v.rig), k = ease(Math.min(1, v.since / 0.35));
    if (v.from && k < 1) {
      all.forEach((joint, i) => {
        joint.quaternion.slerpQuaternions(v.from[i].turn, joint.quaternion.clone(), k);
        joint.position.lerpVectors(v.from[i].at, joint.position.clone(), k);
      });
    }
    v.last = all.map(joint => ({ turn: joint.quaternion.clone(), at: joint.position.clone() }));
  }
  // a quick turn, still wound up and down a little; `err`, how far there is still to turn, is what the head goes by
  const TURN_MOST = 11, TURN_EAGER = 12, TURN_WIND = 140;    // radians a second, how sharply it closes in, and how soon it is up to speed
  function turnTo(v, heading, dt) {
    const off = THREE.MathUtils.euclideanModulo(heading - v.root.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    const want = THREE.MathUtils.clamp(off * Math.min(TURN_EAGER, 0.8 / dt), -TURN_MOST, TURN_MOST);      // never past it in one long frame
    v.spin += THREE.MathUtils.clamp(want - v.spin, -dt * TURN_WIND, dt * TURN_WIND);
    v.root.rotation.y += v.spin * dt;
    v.err = off;
    return Math.abs(off);
  }
  // the last touches to any frame: ease into it, look where he is turning, lean into corners, plant the boots.
  // `S`: one of his cubes, in the world's units
  function finish(v, kind, dt, travelled, S) {
    blend(v, kind, dt);
    const ahead = THREE.MathUtils.clamp(v.err, -1.2, 1.2);
    v.look += (ahead - v.look) * Math.min(1, dt * 18);
    v.rig.head.rotation.y += v.look * 0.55;                    // head first, then the shoulders
    v.rig.spine.rotation.y += v.look * 0.22;
    const lean = THREE.MathUtils.clamp(-v.spin * (travelled / dt) * 0.025, -0.08, 0.08);
    v.lean += (lean - v.lean) * Math.min(1, dt * 8);
    v.root.rotation.z = v.lean;
    Feet(v, dt, travelled > 0.004 && v.pace > 0.25, S);
    if (!v.err) v.spin = 0;
    v.err = 0;
  }
  // both arms round what he is taking home
  function carry(f) {
    f.spine.updateMatrix();
    for (const arm of f.arms) P.reachArm(arm, P.fromWaist(f, P.inBody(f, V(arm.side * 9.5, 23, 9))));
  }

  const HAMMER = {
    period: 0.75,
    make(f) {
      f.tool = P.thing(f.body, P.sculpt().box(-1, 1, -1, 10, -1, 1, 0x8a5a2b).box(-1, 1, 8, 11, -3, 4, 0x8d97a5));
    },
    // one hand holds the peg, the other drives it in
    pose(f, t) {
      const [x, y, z, lift] = P.track(t, [[0, -5, 30, 11, 0.2], [0.4, -8, 36, 6, -0.55], [0.55, -3, 26, 14, 1.45], [0.68, -3, 26, 14, 1.45], [1, -5, 30, 11, 0.2]], [2]);
      P.stance(f, 1.2, [0, 0], [[-2, -1], [1, 3]]);
      P.torso(f, 0.14, 0.04, 0.05, 0);
      const hand = V(x, y, z), along = V(0, Math.cos(lift), Math.sin(lift));
      P.hold(f.tool, f, hand, along, V(0, -Math.sin(lift), Math.cos(lift)));
      P.reachArm(f.arms[0], P.fromWaist(f, P.inBody(f, hand)));
      P.reachArm(f.arms[1], P.fromWaist(f, P.inBody(f, V(3, 25, 14))));
    },
  };
  const BERRIES = {
    period: 1.3,
    make(f) {
      f.basket = createTools().food;
      f.basket.visible = true;
      f.body.add(f.basket);
      f.berry = P.thing(f.body, P.sculpt().ball(0, 0, 0, 1.6, 1.6, 1.6, 0xd63157, 2));
    },
    // reach into the bush, pick, drop it in the basket on his arm
    pose(f, t) {
      const [x, y, z] = P.track(t, [[0, 6, 24, 11], [0.34, -4, 23, 17], [0.46, -3, 22, 15], [0.82, 6, 26, 10], [1, 6, 24, 11]]);
      P.stance(f, 1.8, [0, 0], [[-2, -1], [2, 2]]);
      P.torso(f, 0.34, -0.1, 0.12, 0.08);
      const hand = V(x, y, z), basket = V(9, 19, 9);
      f.basket.position.copy(P.inBody(f, basket)).multiplyScalar(U);
      f.berry.visible = t > 0.4 && t < 0.86;
      f.berry.position.copy(P.inBody(f, hand)).multiplyScalar(U);
      P.reachArm(f.arms[0], P.fromWaist(f, P.inBody(f, hand)));
      P.reachArm(f.arms[1], P.fromWaist(f, P.inBody(f, V(9, 25, 8))));
    },
  };

  return { turnTo, finish, carry, HAMMER, BERRIES };
})();
