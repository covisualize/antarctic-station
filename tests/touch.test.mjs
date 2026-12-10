import test from 'node:test';
import assert from 'node:assert/strict';
import { bindTouch } from '../src/touch.js';

class Surface extends EventTarget {
  firstElementChild = { style: {} };
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
  fire(type, pointerId, clientX, clientY, pointerType = 'touch') {
    this.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, pointerType }));
  }
}
function setup() {
  const canvas = new Surface(), pad = new Surface(), move = [], look = [];
  const rig = { free: true, setMove: (...args) => move.push(args), look: (...args) => look.push(args) };
  return { canvas, pad, move, look, rig, reset: bindTouch(canvas, pad, rig) };
}

test('one pointer walks while a second pointer looks independently', () => {
  const { canvas, pad, move, look } = setup();
  pad.fire('pointerdown', 1, 50, 16);
  canvas.fire('pointerdown', 2, 150, 110);
  canvas.fire('pointermove', 1, 260, 260);
  canvas.fire('pointermove', 2, 160, 115);
  assert.deepEqual(move, [[0, 1]]);
  assert.deepEqual(look, [[10, 5]]);
  pad.fire('pointercancel', 1);
  assert.deepEqual(move.at(-1), [0, 0]);
  assert.equal(pad.firstElementChild.style.transform, '');
  canvas.fire('lostpointercapture', 2);
  canvas.fire('pointermove', 2, 180, 115);
  assert.equal(look.length, 1);
});

test('tour mode ignores gestures and resetting input clears both pointers', () => {
  const { canvas, pad, move, look, rig, reset } = setup();
  rig.free = false;
  pad.fire('pointerdown', 1, 50, 0);
  canvas.fire('pointerdown', 2, 150, 110);
  canvas.fire('pointermove', 2, 160, 115);
  assert.deepEqual([move, look], [[], []]);
  rig.free = true;
  pad.fire('pointerdown', 1, 50, 0);
  canvas.fire('pointerdown', 2, 150, 110);
  reset();
  pad.fire('pointermove', 1, 50, 5);
  canvas.fire('pointermove', 2, 160, 115);
  assert.deepEqual(move, [[0, 1], [0, 0]]);
  assert.deepEqual(look, []);
});
