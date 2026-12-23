// Puts the camera where a shot in shots.js wants it.
import * as THREE from 'three';

export const LENS = 26;
const rad = THREE.MathUtils.degToRad, mix = THREE.MathUtils.lerp;
const ease = (x) => { const at = Math.min(1, Math.max(0, x)); return at * at * (3 - 2 * at); };

/** Puts the camera in place. subject and whole are { centre, radius }, front is the angle the object is seen from. */
export function aim(camera, cut, time, subject, whole, front) {
  const { move } = cut, plain = (time - cut.from) / (cut.to - cut.from), at = plain * 0.65 + ease(plain) * 0.35;
  let base = front;
  const out = subject.centre.clone().sub(whole.centre).setY(0);
  if (cut.shot.id !== 'person' && out.length() > whole.radius * 0.12) { // look from the side the part is on, but never swing right round
    const wanted = Math.atan2(out.x, out.z) - front;
    base += THREE.MathUtils.clamp(Math.atan2(Math.sin(wanted), Math.cos(wanted)), -1.1, 1.1);
  }
  const turn = base + rad(mix(...move.turn, at)), tilt = rad(mix(...move.tilt, at));
  const way = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
  const distance = subject.radius / Math.sin(rad(LENS / 2)) * 1.12 * mix(...move.far, at), look = subject.centre.clone();
  look.y -= distance * Math.tan(rad(LENS / 2)) * 0.15; // the captions need the bottom of the picture
  camera.position.copy(look).addScaledVector(way, distance);
  camera.lookAt(look);
  const deep = Math.max(whole.radius, subject.radius);
  camera.near = Math.max(deep * 0.01, distance - deep * 5);
  camera.far = distance + deep * 9;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return { distance, way };
}
