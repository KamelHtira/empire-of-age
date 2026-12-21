'use strict';
// Things break into little bricks that fly apart, pile up and shrink away (used by village/collapse.js for fallen buildings).
window.Shatter = (() => {
  const cube = new THREE.BoxGeometry(1, 1, 1), matte = new THREE.MeshLambertMaterial();
  const pictures = new Map(), piles = [], props = [];
  const rand = (a, b) => a + Math.random() * (b - a);
  const LONG = 1.6, TALL = 0.75, DEEP = 0.85;       // a block's sides, in sizes: longer than it is high, like a brick

  // the dots of a texture, read once
  function pixels(image) {
    let found = pictures.get(image);
    if (!found) {
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const paint = canvas.getContext('2d', { willReadFrequently: true });
      paint.drawImage(image, 0, 0);
      pictures.set(image, found = paint.getImageData(0, 0, image.width, image.height));
    }
    return found;
  }

  // the blocks that meshes are made of: one for each small block of space their faces pass through,
  // in the colour the face has there. `keep` can leave places out.
  function cubesOf(meshes, size, keep = () => true) {
    const cubes = new Map(), corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], at = new THREE.Vector3();
    const [A, B, C] = corner;
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const { position, uv, color } = mesh.geometry.attributes, order = mesh.geometry.index;
      const count = order ? order.count : position.count;
      for (let k = 0; k + 2 < count; k += 3) {
        const ids = [0, 1, 2].map(n => order ? order.getX(k + n) : k + n);
        ids.forEach((id, n) => corner[n].fromBufferAttribute(position, id).applyMatrix4(mesh.matrixWorld));
        if (![A, B, C].some(keep) && !keep(at.copy(A).add(B).add(C).divideScalar(3))) continue;    // none of this face is wanted
        const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const steps = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / (size * TALL) * 1.4));
        // laid along the face, as courses of bricks would be
        const facing = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
        const across = Math.abs(facing.x) > Math.abs(facing.z) && Math.abs(facing.x) > Math.abs(facing.y) * 0.3;
        const wide = size * (across ? DEEP : LONG), high = size * TALL, deep = size * (across ? LONG : DEEP);
        for (let u = 0; u < steps; u++) {
          for (let w = 0; w < steps - u; w++) {
            const s = (u + 1 / 3) / steps, t = (w + 1 / 3) / steps, r = 1 - s - t;
            at.set(0, 0, 0).addScaledVector(A, r).addScaledVector(B, s).addScaledVector(C, t);
            const cell = [Math.round(at.x / wide), Math.round(at.y / high), Math.round(at.z / deep)];
            const key = `${cell}${across}`;
            if (cubes.has(key) || !keep(at)) continue;
            const colour = new THREE.Color(1, 1, 1);
            if (material.map?.image && uv) {
              const picture = pixels(material.map.image);
              const spot = axis => {
                const get = i => axis ? uv.getY(ids[i]) : uv.getX(ids[i]);
                const n = get(0) * r + get(1) * s + get(2) * t;
                return n - Math.floor(n);
              };
              const x = Math.floor(spot(0) * picture.width), y = Math.floor((material.map.flipY ? 1 - spot(1) : spot(1)) * picture.height);
              const o = 4 * (Math.min(picture.height - 1, y) * picture.width + Math.min(picture.width - 1, x));
              if (picture.data[o + 3] < 128) continue;
              colour.setRGB(picture.data[o] / 255, picture.data[o + 1] / 255, picture.data[o + 2] / 255, THREE.SRGBColorSpace);
            } else if (color && material.vertexColors) colour.fromBufferAttribute(color, ids[0]);
            colour.multiply(material.color);
            cubes.set(key, { at: new THREE.Vector3(cell[0] * wide, cell[1] * high, cell[2] * deep), colour, yaw: across ? Math.PI / 2 : 0 });
          }
        }
      }
    }
    return [...cubes.values()];
  }

  // let them go. `middle`: what they are pushed away from (`spread` below nought pushes inwards);
  // `wait(at)`: how long each holds before it falls.
  function burst(cubes, size, { middle, push = 1.5, spread = [0.3, 1.3], lift = 1.5, wait = () => rand(0, 0.08), stay = 2.5 }) {
    if (!cubes.length) return;
    const mesh = new THREE.InstancedMesh(cube, matte, cubes.length);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    const bits = cubes.map(({ at, colour, yaw }, i) => {
      mesh.setColorAt(i, colour);
      const out = new THREE.Vector3(at.x - middle.x, 0, at.z - middle.z).normalize().multiplyScalar(push * rand(...spread));
      return { at: at.clone(), go: new THREE.Vector3(out.x + rand(-0.4, 0.4), lift * rand(0, 1), out.z + rand(-0.4, 0.4)),
        turn: new THREE.Euler(0, yaw, 0), spin: new THREE.Vector3(rand(-5, 5), rand(-4, 4), rand(-5, 5)), long: rand(0.85, 1.15),
        wait: wait(at), down: false, goes: stay + rand(0, 1) };
    });
    scene.add(mesh);
    piles.push({ mesh, size, bits, age: 0, stack: new Map() });
    move(piles.at(-1), 0);
  }
  // one whole thing that falls, a hat
  function drop(object, delay, stay = 3.5) {
    scene.add(object);
    props.push({ object, age: -delay, stay, size: object.scale.x, go: new THREE.Vector3(rand(-0.6, 0.6), 1.2, rand(-0.6, 0.6)), down: false });
  }

  const place = new THREE.Matrix4(), turned = new THREE.Quaternion(), scale = new THREE.Vector3();
  function move(pile, dt) {
    const { mesh, size, bits, stack } = pile;
    pile.age += dt;
    let left = 0;
    bits.forEach((bit, i) => {
      if (pile.age > bit.wait && !bit.down && dt) {
        bit.go.y -= 12 * dt;
        bit.at.addScaledVector(bit.go, dt);
        bit.turn.x += bit.spin.x * dt;
        bit.turn.y += bit.spin.y * dt;
        bit.turn.z += bit.spin.z * dt;
        // they heap up: each comes to rest on what has already landed in its square, a few deep at most
        const key = `${Math.round(bit.at.x / size)},${Math.round(bit.at.z / size)}`;
        const high = size * TALL, ground = heightAt(bit.at.x, bit.at.z) + high / 2, floor = ground + Math.min(stack.get(key) ?? 0, high * 4);
        if (bit.go.y <= 0 && bit.at.y <= floor) {
          bit.at.y = Math.min(floor, Math.max(bit.at.y, ground) + high * 0.5);      // never lifted up a tall heap
          if (bit.go.y < -2.5) {                        // one bounce or two
            bit.go.y *= -0.25;
            bit.go.x *= 0.5;
            bit.go.z *= 0.5;
            bit.spin.multiplyScalar(0.5);
          } else {
            bit.down = true;
            bit.turn.set(0, bit.turn.y, 0);
            stack.set(key, (stack.get(key) ?? 0) + high * 0.8);
          }
        }
      }
      const gone = THREE.MathUtils.clamp((pile.age - bit.wait - bit.goes) / 0.7, 0, 1);
      if (gone < 1) left++;
      if (dt && !gone && (bit.down ? bit.drawn : pile.age <= bit.wait)) return;       // lying still or not yet loose: already drawn
      bit.drawn = bit.down;
      mesh.setMatrixAt(i, place.compose(bit.at, turned.setFromEuler(bit.turn), scale.set(LONG * bit.long, TALL, DEEP).multiplyScalar(size * 0.94 * (1 - gone))));
    });
    mesh.instanceMatrix.needsUpdate = true;
    return left;
  }
  function update(dt) {
    for (let i = piles.length - 1; i >= 0; i--) {
      if (move(piles[i], dt)) continue;
      scene.remove(piles[i].mesh);
      piles[i].mesh.dispose();
      piles.splice(i, 1);
    }
    for (let i = props.length - 1; i >= 0; i--) {
      const prop = props[i], { object } = prop;
      prop.age += dt;
      if (prop.age <= 0) continue;
      if (!prop.down) {
        prop.go.y -= 9 * dt;
        object.position.addScaledVector(prop.go, dt);
        object.rotation.x += 3 * dt;
        const floor = heightAt(object.position.x, object.position.z) + 0.08;
        if (object.position.y <= floor && prop.go.y < 0) {
          object.position.y = floor;
          object.rotation.set(0, object.rotation.y, 0);
          prop.down = true;
        }
      }
      const gone = THREE.MathUtils.clamp((prop.age - prop.stay) / 0.6, 0, 1);
      object.scale.setScalar(prop.size * (1 - gone));
      if (gone >= 1) {
        scene.remove(object);
        props.splice(i, 1);
      }
    }
  }
  function clear() {
    for (const { mesh } of piles.splice(0)) {
      scene.remove(mesh);
      mesh.dispose();
    }
    for (const { object } of props.splice(0)) scene.remove(object);
  }

  return { cubesOf, burst, drop, update, clear, counts: () => piles.map(p => p.bits.length) };
})();
