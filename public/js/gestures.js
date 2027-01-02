// Pildorix — pure swipe/tap gesture recogniser for the touch bottles.
// No DOM: feed it pointer coordinates and timestamps, get game actions back.
//
//   tap                 -> 'rotate' (clockwise)
//   drag left / right   -> 'left' / 'right' once per cell of travel
//   slow drag down      -> 'down' (soft drop) once per cell of travel
//   fast flick down     -> 'drop' (hard drop)

export function createGestures({
  step = 32, // px of travel that equal one cell/action; number or () => number
  tapMs = 260, // max press duration still counted as a tap
  tapSlop = 14, // max travel still counted as a tap
  flickMin = 26, // minimum downward travel for a flick
  flickSpeed = 0.55, // px/ms from which a downward swipe counts as a hard drop
} = {}) {
  const stepOf = typeof step === 'function' ? step : () => step;

  let active = false;
  let startX = 0;
  let startY = 0;
  let startT = 0;
  let originX = 0; // horizontal travel is consumed from here
  let originY = 0; // vertical travel is consumed from here
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let speedY = 0; // fastest downward speed seen during the gesture
  let slidX = false;
  let slidY = false;

  function down(x, y, t = 0) {
    active = true;
    startX = originX = lastX = x;
    startY = originY = lastY = y;
    startT = lastT = t;
    speedY = 0;
    slidX = false;
    slidY = false;
  }

  function move(x, y, t = 0) {
    if (!active) return [];
    const out = [];
    const s = Math.max(8, Number(stepOf()) || 32);
    const dt = Math.max(1, t - lastT);
    const sp = (y - lastY) / dt;
    if (sp > speedY) speedY = sp;

    const dx = x - originX;
    if (Math.abs(dx) >= s) {
      const dir = dx > 0 ? 1 : -1;
      const n = Math.min(Math.floor(Math.abs(dx) / s), 8);
      for (let i = 0; i < n; i++) out.push(dir > 0 ? 'right' : 'left');
      originX += dir * n * s;
      originY = y; // a horizontal drag resets vertical travel
      slidX = true;
    } else if (!slidX) {
      const dy = y - originY;
      if (dy >= s) {
        if (sp >= flickSpeed) {
          // Looks like a hard-drop flick: don't soft-drop on the way down.
          slidY = true;
        } else {
          const n = Math.min(Math.floor(dy / s), 4);
          for (let i = 0; i < n; i++) out.push('down');
          originY += n * s;
          slidY = true;
        }
      }
    }

    lastX = x;
    lastY = y;
    lastT = t;
    return out;
  }

  function up(x, y, t = 0) {
    if (!active) return [];
    active = false;
    const out = [];
    const s = Math.max(8, Number(stepOf()) || 32);
    const dt = Math.max(1, t - startT);
    const totalX = x - startX;
    const totalY = y - startY;
    const releaseSpeed = (y - lastY) / Math.max(1, t - lastT);
    const peakSpeed = Math.max(speedY, releaseSpeed);

    if (!slidX && totalY >= flickMin && peakSpeed >= flickSpeed && Math.abs(totalX) < s) {
      out.push('drop');
    } else if (!slidX && !slidY && dt <= tapMs && Math.hypot(totalX, totalY) <= tapSlop) {
      out.push('rotate');
    }
    return out;
  }

  function cancel() {
    active = false;
  }

  return { down, move, up, cancel, get active() { return active; } };
}

// Map a virtual-joystick vector (nipplejs: x right, y up, magnitude 0..1)
// to a cardinal direction, or null when the thumb is inside the dead zone.
export function stickDirection(x, y, threshold = 0.45) {
  if (Math.hypot(x, y) < threshold) return null;
  return Math.abs(x) >= Math.abs(y) ? (x > 0 ? 'right' : 'left') : y < 0 ? 'down' : 'up';
}
