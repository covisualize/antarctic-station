/** Two independent pointers allow walking and looking at the same time. */
export function bindTouch(canvas, pad, rig) {
  const thumb = pad.firstElementChild;
  let moveId = null, lookId = null, x = 0, y = 0;
  function move(e) {
    const b = pad.getBoundingClientRect(), radius = b.width * 0.34;
    const dx = (e.clientX - b.left - b.width / 2) / radius;
    const dy = (e.clientY - b.top - b.height / 2) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    const mx = dx / length, my = dy / length;
    thumb.style.transform = `translate(${mx * radius}px, ${my * radius}px)`;
    rig.setMove(mx, -my);
  }
  function stopMove() {
    moveId = null;
    thumb.style.transform = '';
    rig.setMove(0, 0);
  }
  pad.addEventListener('pointerdown', e => {
    if (moveId !== null || !rig.free) return;
    moveId = e.pointerId;
    pad.setPointerCapture(moveId);
    move(e);
  });
  pad.addEventListener('pointermove', e => { if (moveId === e.pointerId) move(e); });
  canvas.addEventListener('pointerdown', e => {
    if (lookId !== null || !rig.free || e.pointerType === 'mouse') return;
    lookId = e.pointerId;
    x = e.clientX; y = e.clientY;
    canvas.setPointerCapture(lookId);
  });
  canvas.addEventListener('pointermove', e => {
    if (lookId !== e.pointerId) return;
    rig.look(e.clientX - x, e.clientY - y);
    x = e.clientX; y = e.clientY;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pad.addEventListener(type, e => { if (moveId === e.pointerId) stopMove(); });
    canvas.addEventListener(type, e => { if (lookId === e.pointerId) lookId = null; });
  }
  return () => { stopMove(); lookId = null; };
}
