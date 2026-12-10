(() => {
  'use strict';

  const SIZE = 17, FLOOR_COUNT = 3, CELL = 1;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let active = false, screen = 'title', floors = [], floor = 0;
  let px = 1.5, py = 1.5, angle = 0, clock = 0, layout = null;
  const held = new Set(), pointers = new Map();
  const dirs = [[0, -2], [2, 0], [0, 2], [-2, 0]];

  function makeFloor(seed) {
    const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(1));
    const stack = [[1, 1]], seen = new Set(['1,1']);
    grid[1][1] = 0;
    let n = seed;
    const random = () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296 };
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const options = dirs.map(([dx, dy]) => [x + dx, y + dy, x + dx / 2, y + dy / 2])
        .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < SIZE - 1 && ny < SIZE - 1 && !seen.has(`${nx},${ny}`));
      if (!options.length) { stack.pop(); continue }
      const [nx, ny, wx, wy] = options[Math.floor(random() * options.length)];
      grid[wy][wx] = grid[ny][nx] = 0; seen.add(`${nx},${ny}`); stack.push([nx, ny]);
    }
    // A clear route to the stairs and rooftop keeps every floor reachable.
    for (let x = 1; x <= SIZE - 2; x++) grid[1][x] = 0;
    if (seed === 3) for (let y = 1; y <= SIZE - 2; y++) grid[y][SIZE - 2] = 0;
    return grid;
  }

  function reset() {
    floors = Array.from({ length: FLOOR_COUNT }, (_, i) => makeFloor(i + 1));
    floor = 0; px = py = 1.5; angle = 0; clock = 0; screen = 'play'; clearControls();
  }
  function clearControls() { held.clear(); pointers.clear() }
  function enter() { active = true; screen = 'title'; clearControls() }
  function exit() { active = false; clearControls() }
  function wallAt(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    return !floors[floor] || iy < 0 || iy >= SIZE || ix < 0 || ix >= SIZE || floors[floor][iy][ix] === 1;
  }
  function move(dx, dy) {
    const radius = .2;
    if (!wallAt(px + dx + Math.sign(dx) * radius, py) && !wallAt(px + dx, py - radius) && !wallAt(px + dx, py + radius)) px += dx;
    if (!wallAt(px, py + dy + Math.sign(dy) * radius) && !wallAt(px - radius, py + dy) && !wallAt(px + radius, py + dy)) py += dy;
  }
  function update(dt) {
    if (!active || screen !== 'play') return;
    dt = Math.min(dt, .05); clock += dt;
    const turn = Number(held.has('right')) - Number(held.has('left'));
    angle = (angle + turn * 2.1 * dt + Math.PI * 2) % (Math.PI * 2);
    const forward = Number(held.has('forward')) - Number(held.has('back'));
    const strafe = Number(held.has('strafeRight')) - Number(held.has('strafeLeft'));
    if (forward || strafe) {
      const speed = (held.has('shift') ? 3.3 : 2.35) * dt;
      move((Math.cos(angle) * forward - Math.sin(angle) * strafe) * speed,
        (Math.sin(angle) * forward + Math.cos(angle) * strafe) * speed);
    }
    const tx = Math.floor(px), ty = Math.floor(py);
    if (floor < FLOOR_COUNT - 1 && tx === SIZE - 2 && ty === 1) { floor++; px = py = 1.5; angle = 0; clock += .35 }
    else if (floor === FLOOR_COUNT - 1 && tx === SIZE - 2 && ty === SIZE - 2) screen = 'won';
  }

  function draw(c, sg = 0, W = window.innerWidth, OP = null, sep = 34) {
    if (!OP) OP = { x: 0, y: 0, w: W, h: 900 };
    layout = { W, OP, sep };
    const { x, y, w, h } = OP;
    const horizon = y + h * (.48 + Math.sin(clock * 1.5) * .004);
    const eyeShift = sg * sep * .0012;
    const ox = px - Math.sin(angle) * eyeShift, oy = py + Math.cos(angle) * eyeShift;
    const sky = c.createLinearGradient(0, y, 0, horizon);
    sky.addColorStop(0, ['#101d35', '#1b203b', '#292039'][floor]); sky.addColorStop(1, '#66727a');
    c.fillStyle = sky; c.fillRect(x, y, w, horizon - y);
    const ground = c.createLinearGradient(0, horizon, 0, y + h);
    ground.addColorStop(0, '#464346'); ground.addColorStop(1, '#17191e');
    c.fillStyle = ground; c.fillRect(x, horizon, w, y + h - horizon);
    const rays = Math.ceil(w / 3), fov = Math.PI / 2.75, strip = w / rays;
    for (let i = 0; i < rays; i++) {
      const camera = ((i + .5) / rays - .5) * fov;
      const a = angle + camera, dx = Math.cos(a), dy = Math.sin(a);
      let d = .06, hitX = 0, hitY = 0, hit = false;
      while (d < 24) {
        const tx = ox + dx * d, ty = oy + dy * d;
        if (wallAt(tx, ty)) { hitX = tx; hitY = ty; hit = true; break }
        d += .045;
      }
      if (!hit) continue;
      const corrected = Math.max(.12, d * Math.cos(camera));
      const wallH = Math.min(h * 1.5, h * .92 / corrected);
      const top = horizon - wallH * .5;
      const edge = Math.abs((dx > 0 ? hitY : hitX) % 1 - .5) > .46;
      const light = clamp(1.06 - corrected * .045 - (edge ? .14 : 0), .22, 1);
      const base = ['#d5955d', '#8f9bd1', '#e0c777'][floor];
      c.globalAlpha = light;
      c.fillStyle = base; c.fillRect(x + i * strip, top, strip + 1, wallH);
      c.globalAlpha = .22 * light; c.fillStyle = '#fff'; c.fillRect(x + i * strip, top, strip + 1, Math.max(1, wallH * .025));
      c.globalAlpha = .16; c.fillStyle = '#171b28'; c.fillRect(x + i * strip, top + wallH * .5, strip + 1, Math.max(1, wallH * .012));
      c.globalAlpha = 1;
    }
    drawStairGlow(c, OP, sg, sep);
  }

  function drawStairGlow(c, OP, sg, sep) {
    const tx = SIZE - 2 + .5, ty = floor === FLOOR_COUNT - 1 ? SIZE - 2 + .5 : 1.5, dx = tx - px, dy = ty - py;
    const dist = Math.hypot(dx, dy), delta = Math.atan2(dy, dx) - angle;
    const normalized = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (dist < .35 || Math.abs(normalized) > .62) return;
    const sx = OP.x + OP.w * (.5 + normalized / 1.2) + sg * sep * .4;
    const sy = OP.y + OP.h * .48, size = Math.min(OP.h * .14, OP.h * .55 / dist);
    c.save(); c.translate(sx, sy); c.fillStyle = floor === FLOOR_COUNT - 1 ? '#fff2a0' : '#72f1dd';
    c.globalAlpha = .72; c.beginPath(); c.moveTo(-size * .25, size * .5); c.lineTo(-size * .25, -size * .45);
    c.lineTo(size * .25, -size * .45); c.lineTo(size * .25, size * .5); c.closePath(); c.fill();
    c.globalAlpha = .28; c.fillRect(-size * .55, size * .46, size * 1.1, size * .07); c.restore();
  }

  function text(c, s, x, y, size, color = '#fff', align = 'center') {
    c.font = `bold ${size}px system-ui, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, size * .1); c.strokeStyle = 'rgba(0,0,0,.75)'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y);
  }
  function button(c, r, label, size = 17) {
    c.fillStyle = 'rgba(15,24,38,.78)'; c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * .18); c.fill(); c.stroke();
    text(c, label, r.x + r.w / 2, r.y + r.h / 2, size);
  }
  function controls(OP) {
    const s = clamp(OP.w / 900, .65, 1), gap = 12 * s, bw = 68 * s, bh = 54 * s, by = OP.y + OP.h - bh - 16 * s;
    const cx = OP.x + OP.w / 2;
    return {
      left: { x: cx - bw * 1.55 - gap, y: by, w: bw, h: bh },
      right: { x: cx - bw * .5, y: by, w: bw, h: bh },
      forward: { x: cx + bw * .55 + gap, y: by - bh - gap, w: bw, h: bh },
      back: { x: cx + bw * .55 + gap, y: by, w: bw, h: bh }
    };
  }
  function drawForeground(c, sg, W = window.innerWidth, OP = null) {
    if (!OP) OP = { x: 0, y: 0, w: W, h: 900 };
    c.save(); c.fillStyle = 'rgba(6,12,22,.78)'; c.fillRect(OP.x + 12, OP.y + 12, 230, 54);
    text(c, `TOWER ${floor + 1} / ${FLOOR_COUNT}`, OP.x + 28, OP.y + 31, 18, '#ffe8a0', 'left');
    text(c, floor === FLOOR_COUNT - 1 ? 'Find the rooftop exit ↑' : 'Find the glowing stairs ↑', OP.x + 28, OP.y + 51, 13, '#fff', 'left');
    if (screen === 'play') button(c, { x: OP.x + OP.w - 112, y: OP.y + 18, w: 94, h: 38 }, 'EXIT GAME', 13);
    drawMap(c, OP);
    const ctl = controls(OP);
    Object.entries(ctl).forEach(([key, r]) => button(c, r, ({ left: '◀', right: '▶', forward: '▲', back: '▼' })[key], 22));
    if (screen === 'title' || screen === 'won') {
      c.fillStyle = 'rgba(4,8,15,.77)'; c.fillRect(OP.x, OP.y, OP.w, OP.h);
      const cardW = Math.min(OP.w * .72, 620), cardH = Math.min(OP.h * .48, 330);
      const bx = OP.x + (OP.w - cardW) / 2, by = OP.y + (OP.h - cardH) / 2;
      c.fillStyle = 'rgba(15,24,38,.96)'; c.beginPath(); c.roundRect(bx, by, cardW, cardH, 20); c.fill();
      text(c, screen === 'won' ? 'ROOFTOP REACHED!' : '3D TOWER MAZE', OP.x + OP.w / 2, by + cardH * .25, Math.max(27, Math.min(OP.w, OP.h) * .065), '#ffe8a0');
      text(c, screen === 'won' ? 'You escaped the tower.' : 'Climb three floors to find the rooftop exit.', OP.x + OP.w / 2, by + cardH * .46, Math.max(15, Math.min(OP.w, OP.h) * .03));
      text(c, 'WASD / arrows to move · mouse or buttons to turn', OP.x + OP.w / 2, by + cardH * .59, Math.max(13, Math.min(OP.w, OP.h) * .024), '#bde6fa');
      const start = { x: OP.x + OP.w / 2 - cardW * .27, y: by + cardH * .7, w: cardW * .54, h: cardH * .19 };
      button(c, start, screen === 'won' ? 'PLAY AGAIN' : 'START', 19);
    }
    c.restore();
  }
  function drawMap(c, OP) {
    const size = Math.min(148, OP.w * .19), cell = size / SIZE, x = OP.x + OP.w - size - 18, y = OP.y + 18;
    c.save(); c.globalAlpha = .88; c.fillStyle = '#101725'; c.fillRect(x - 6, y - 6, size + 12, size + 12);
    for (let gy = 0; gy < SIZE; gy++) for (let gx = 0; gx < SIZE; gx++) {
      c.fillStyle = floors[floor]?.[gy]?.[gx] ? '#607080' : '#202a37'; c.fillRect(x + gx * cell, y + gy * cell, cell + .5, cell + .5);
    }
    c.fillStyle = floor === FLOOR_COUNT - 1 ? '#ffe88c' : '#55f3d3';
    const targetY = floor === FLOOR_COUNT - 1 ? SIZE - 2 : 1;
    c.fillRect(x + (SIZE - 2) * cell, y + targetY * cell, cell, cell);
    c.fillStyle = '#ff735e'; c.beginPath(); c.arc(x + px * cell, y + py * cell, Math.max(3, cell * .38), 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + px * cell, y + py * cell); c.lineTo(x + (px + Math.cos(angle) * .8) * cell, y + (py + Math.sin(angle) * .8) * cell); c.stroke();
    c.restore();
  }
  function hit(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h }
  function pointerDown(x, y, W, OP, sep, id) {
    if (screen === 'play' && hit(x, y, { x: OP.x + OP.w - 112, y: OP.y + 18, w: 94, h: 38 })) { exit(); return }
    if (screen === 'title' || screen === 'won') { reset(); return }
    const c = controls(OP);
    for (const [key, r] of Object.entries(c)) if (hit(x, y, r)) { pointers.set(id, key); held.add(key); return }
    // Touching either side of the view turns toward that side; center advances.
    if (x < OP.x + OP.w * .32) { pointers.set(id, 'left'); held.add('left') }
    else if (x > OP.x + OP.w * .68) { pointers.set(id, 'right'); held.add('right') }
    else { pointers.set(id, 'forward'); held.add('forward') }
  }
  function pointerUp(id) { const key = pointers.get(id); if (key) held.delete(key); pointers.delete(id) }
  function pointerMove(x, y, id) { if (!pointers.has(id) || !layout) return }
  function keyDown(key) {
    if (!active) return false;
    const k = key.toLowerCase();
    if (k === 'escape') { exit(); return true }
    if (screen === 'title' || screen === 'won') { if (k === 'enter' || k === ' ') reset(); return true }
    if (['w', 'arrowup'].includes(k)) held.add('forward');
    else if (['s', 'arrowdown'].includes(k)) held.add('back');
    else if (['a', 'arrowleft', 'q'].includes(k)) held.add('left');
    else if (['d', 'arrowright', 'e'].includes(k)) held.add('right');
    else if (k === 'shift') held.add('shift');
    else return false;
    return true;
  }
  function keyUp(key) {
    const k = key.toLowerCase();
    if (['w', 'arrowup'].includes(k)) held.delete('forward');
    if (['s', 'arrowdown'].includes(k)) held.delete('back');
    if (['a', 'arrowleft', 'q'].includes(k)) held.delete('left');
    if (['d', 'arrowright', 'e'].includes(k)) held.delete('right');
    if (k === 'shift') held.delete('shift');
  }
  window.TowerMaze = { isActive: () => active, enter, exit, update, draw, drawForeground, pointerDown, pointerMove, pointerUp, keyDown, keyUp };
})();
