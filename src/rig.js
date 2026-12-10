/** First-person rig: guided walk (default) or free pointer-lock walking, with handheld sway. */
import * as THREE from 'three';

const EYE = 1.42;
const TOUR = [[12, 14], [4, 4], [-1, -3], [0, -14], [6, -22], [3, -38], [2, -48], [-6, -54], [-8, -48], [0, -30], [12, 0]];

/**
 * @param {HTMLElement} canvas pointer-lock target
 * @param {(x:number,z:number)=>number} hAt terrain height
 * @param {{x:number,z:number,r:number}[]} obstacles circles to avoid
 */
export function createRig(camera, canvas, hAt, obstacles) {
  const tour = new THREE.CatmullRomCurve3(TOUR.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.3);
  const pos = new THREE.Vector3(12, EYE, 14), keys = {};
  let yaw = 0.6, pitch = -0.02, free = false, tourT = 0, bob = 0;
  const q = new URLSearchParams(location.search);
  const fixed = q.get('cam')?.split(',').map(Number);               // ?cam=x,y,z,yaw,pitch  (for screenshots)
  if (fixed) { pos.set(fixed[0], fixed[1], fixed[2]); yaw = fixed[3] ?? 0; pitch = fixed[4] ?? 0; }

  addEventListener('keydown', e => { keys[e.code] = true; });
  addEventListener('keyup', e => { keys[e.code] = false; });
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== canvas) return;
    yaw -= e.movementX * 0.0022; pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.4, 1.4);
  });
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3();
  let strafe = 0, forward = 0;
  addEventListener('blur', () => { for (const k of Object.keys(keys)) delete keys[k]; });

  return {
    get free() { return free; },
    get speed() { return bob; },
    pos,
    setMove(x, y) { strafe = x; forward = y; },
    look(dx, dy) { yaw -= dx * 0.004; pitch = THREE.MathUtils.clamp(pitch - dy * 0.004, -1.4, 1.4); },
    setFree(v) { free = v; if (!v) { let best = 0, bd = 1e9; for (let i = 0; i < 200; i++) { const d = tour.getPointAt(i / 200).distanceTo(pos); if (d < bd) { bd = d; best = i / 200; } } tourT = best; } },
    /** Advance rig by dt seconds; t is absolute time for sway. */
    update(dt, t) {
      let moving = false;
      if (fixed) { /* locked camera */ }
      else if (free) {
        const sp = (keys.ShiftLeft ? 6.5 : 3.0) * dt;
        fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        mv.copy(right).multiplyScalar(strafe).addScaledVector(fwd, forward);
        if (keys.KeyW || keys.ArrowUp) mv.add(fwd); if (keys.KeyS || keys.ArrowDown) mv.sub(fwd);
        if (keys.KeyD || keys.ArrowRight) mv.add(right); if (keys.KeyA || keys.ArrowLeft) mv.sub(right);
        if (sp > 0 && mv.lengthSq() > 0) { if (mv.lengthSq() > 1) mv.normalize(); pos.addScaledVector(mv, sp); moving = true; }
        for (const o of obstacles) {                                  // push out of obstacle circles
          const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), min = o.r + 0.4;
          if (d < min && d > 1e-4) { pos.x = o.x + (dx / d) * min; pos.z = o.z + (dz / d) * min; }
        }
        pos.x = THREE.MathUtils.clamp(pos.x, -150, 150); pos.z = THREE.MathUtils.clamp(pos.z, -150, 70);
      } else {
        tourT = (tourT + dt / 120) % 1; moving = true;
        const p = tour.getPointAt(tourT), look = tour.getPointAt((tourT + 0.012) % 1).sub(p);
        pos.x = p.x; pos.z = p.z;
        const ty = Math.atan2(-look.x, -look.z); let dy = ty - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        yaw += dy * Math.min(1, dt * 2.2); pitch += (-0.03 - pitch) * Math.min(1, dt * 2);
      }
      bob = moving ? bob + dt * (keys.ShiftLeft && free ? 11 : 7.5) : bob;
      const step = moving ? Math.sin(bob) : 0;
      const hb = step * 0.05;
      pos.y = fixed ? pos.y : hAt(pos.x, pos.z) + EYE + hb;
      // chest mount: a few degrees of roll, leaning into the wind, plus step bounce
      const roll = 0.05 + Math.sin(t * 0.8) * 0.02 + step * 0.02;
      const sx = Math.sin(t * 0.7) * 0.006 + Math.sin(t * 2.3) * 0.003 + step * 0.012;
      const sy = Math.sin(t * 0.55 + 1) * 0.006 + Math.sin(t * 1.9) * 0.0025;
      camera.position.copy(pos);
      camera.rotation.set(pitch - 0.04 + sx, yaw + sy, roll, 'YXZ');
    },
  };
}
