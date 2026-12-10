(() => {
  'use strict';

  const FLOOR_COUNT = 5, CENTER = 8.5, SECTORS = 24, STEP = Math.PI * 2 / SECTORS;
  const OUTER_RADIUS = 7.25, RINGS = [.55, 1.85, 3.25, 4.65, OUTER_RADIUS], WALL_THICK = .055;
  const DOOR_SECTORS = [3, 9, 18], CENTER_GAP_SECTOR = 6, PORTAL_HALF = STEP * .55;
  const EXIT_SECTORS = [9, 3, 9, 3, 9];
  const DOOR_ANGLES = Object.fromEntries(DOOR_SECTORS.map(s => [s, (s + .5) * STEP]));
  // Hand-built routes join the center treasure to each of the three tower doors.
  const FIXED_PATHS = [
    [
      [[3, 18], [3, 19], [3, 20], [3, 21], [2, 21], [2, 20], [2, 19], [2, 18], [1, 18], [1, 17], [1, 16], [1, 15], [1, 14], [1, 13], [1, 12], [1, 11], [1, 10], [1, 9], [1, 8], [1, 7], [1, 6], [0, 6]],
      [[0, 6], [1, 6], [1, 7], [1, 8], [1, 9], [2, 9], [2, 10], [2, 11], [2, 12], [2, 13], [3, 13], [3, 12], [3, 11], [3, 10], [3, 9]],
      [[0, 6], [1, 6], [1, 5], [1, 4], [1, 3], [2, 3], [2, 2], [2, 1], [3, 1], [3, 2], [3, 3]]
    ],
    [
      [[3, 18], [3, 17], [3, 16], [3, 15], [3, 14], [3, 13], [2, 13], [2, 12], [2, 11], [2, 10], [2, 9], [1, 9], [1, 8], [1, 7], [1, 6], [0, 6]],
      [[0, 6], [1, 6], [1, 7], [1, 8], [1, 9], [2, 9], [3, 9]],
      [[0, 6], [1, 6], [1, 5], [1, 4], [1, 3], [2, 3], [2, 2], [2, 1], [3, 1], [3, 2], [3, 3]]
    ],
    [
      [[3, 18], [3, 19], [3, 20], [3, 21], [3, 22], [2, 22], [2, 21], [2, 20], [2, 19], [1, 19], [1, 18], [1, 17], [1, 16], [1, 15], [1, 14], [1, 13], [1, 12], [1, 11], [1, 10], [1, 9], [1, 8], [1, 7], [1, 6], [0, 6]],
      [[0, 6], [1, 6], [1, 7], [1, 8], [1, 9], [2, 9], [2, 10], [2, 11], [2, 12], [2, 13], [3, 13], [3, 12], [3, 11], [3, 10], [3, 9]],
      [[0, 6], [1, 6], [1, 5], [1, 4], [1, 3], [2, 3], [2, 2], [2, 1], [3, 1], [3, 2], [3, 3]]
    ],
    [
      [[3, 18], [3, 17], [3, 16], [3, 15], [3, 14], [3, 13], [2, 13], [2, 12], [2, 11], [2, 10], [2, 9], [1, 9], [1, 8], [1, 7], [1, 6], [0, 6]],
      [[0, 6], [1, 6], [1, 7], [1, 8], [1, 9], [2, 9], [3, 9]],
      [[0, 6], [1, 6], [1, 5], [1, 4], [1, 3], [2, 3], [2, 2], [2, 1], [3, 1], [3, 2], [3, 3]]
    ],
    [
      [[3, 18], [3, 19], [3, 20], [3, 21], [2, 21], [2, 20], [2, 19], [2, 18], [1, 18], [1, 17], [1, 16], [1, 15], [1, 14], [1, 13], [1, 12], [1, 11], [1, 10], [1, 9], [1, 8], [1, 7], [1, 6], [0, 6]],
      [[0, 6], [1, 6], [1, 7], [1, 8], [1, 9], [2, 9], [2, 10], [2, 11], [2, 12], [2, 13], [3, 13], [3, 12], [3, 11], [3, 10], [3, 9]],
      [[0, 6], [1, 6], [1, 5], [1, 4], [1, 3], [2, 3], [2, 2], [2, 1], [3, 1], [3, 2], [3, 3]]
    ]
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let active = false, screen = 'tower', mazes = [], floor = 0, entrySector = 18, lastExitSector = 9, treasures = [], notice = '', noticeTime = 0, finalExit = false;
  let px = CENTER, py = CENTER, angle = 0, clock = 0, layout = null;
  const held = new Set(), pointers = new Map();

  function makeFloor(index) {
    const openRadial = new Set(), openAngular = new Set();
    for (const path of FIXED_PATHS[index]) for (let i = 1; i < path.length; i++) {
      const [r0, s0] = path[i - 1], [r1, s1] = path[i];
      if (r0 !== r1) openRadial.add(`${Math.min(r0, r1)},${s0}`);
      else if ((s1 + SECTORS - s0) % SECTORS === 1) openAngular.add(`${r0},${s0}`);
      else if ((s0 + SECTORS - s1) % SECTORS === 1) openAngular.add(`${r0},${s1}`);
      else throw new Error('Invalid fixed maze link');
    }
    return { openRadial, openAngular };
  }
  function solutionRoutes() {
    const paths = FIXED_PATHS[floor];
    const toCenter = entrySector === 18 ? paths[0] : entrySector === 9 ? paths[1].slice().reverse() : paths[2].slice().reverse();
    const fromCenter = exitSector() === 9 ? paths[1] : paths[2];
    const xy = ([ring, sector]) => {
      const r = (RINGS[ring] + RINGS[ring + 1]) * .5, a = (sector + .5) * STEP;
      return [CENTER + Math.cos(a) * r, CENTER + Math.sin(a) * r];
    };
    const doorPoint = sector => [CENTER + Math.cos(DOOR_ANGLES[sector]) * (OUTER_RADIUS - .08), CENTER + Math.sin(DOOR_ANGLES[sector]) * (OUTER_RADIUS - .08)];
    return {
      inRoute: [doorPoint(entrySector), ...toCenter.map(xy), [CENTER, CENTER]],
      outRoute: [[CENTER, CENTER], ...fromCenter.slice(1).map(xy), doorPoint(exitSector())]
    };
  }

  function reset() {
    mazes = Array.from({ length: FLOOR_COUNT }, (_, i) => makeFloor(i));
    floor = 0; entrySector = 18; lastExitSector = 9; treasures = Array(FLOOR_COUNT).fill(false); notice = ''; noticeTime = 0; finalExit = false;
    clock = 0; screen = 'tower'; clearControls();
  }
  function startMaze() { spawnAtEntrance(); screen = 'play'; clearControls() }
  function doorNumber(sector) { return sector === 18 ? 2 : sector === 9 ? 1 : 3 }
  function exitSector() { return EXIT_SECTORS[floor] }
  function nextFloor() {
    if (finalExit) { screen = 'won'; return }
    floor++; entrySector = lastExitSector; screen = 'tower'; clearControls(); clock += .35;
    notice = `You emerged at Entrance ${doorNumber(entrySector)}. Find the next treasure.`; noticeTime = 4;
  }
  function spawnAtEntrance() {
    const r = OUTER_RADIUS - .08;
    const a = DOOR_ANGLES[entrySector];
    px = CENTER + Math.cos(a) * r; py = CENTER + Math.sin(a) * r;
    angle = (a + Math.PI) % (Math.PI * 2);
  }
  function angleDistance(a, b) { return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) }
  function doorAt(theta) { return DOOR_SECTORS.find(s => angleDistance(theta, DOOR_ANGLES[s]) < PORTAL_HALF) ?? null }
  function clearControls() { held.clear(); pointers.clear() }
  function enter() { active = true; reset() }
  function exit() { active = false; clearControls() }
  function wallAt(x, y) {
    const maze = mazes[floor];
    if (!maze) return false;
    const dx = x - CENTER, dy = y - CENTER, radius = Math.hypot(dx, dy);
    let theta = Math.atan2(dy, dx); if (theta < 0) theta += Math.PI * 2;
    const sector = Math.floor(theta / STEP) % SECTORS;
    const door = doorAt(theta);
    if (radius >= OUTER_RADIUS - WALL_THICK &&
      (radius > OUTER_RADIUS + .2 || door === null || door !== exitSector() || !treasures[floor])) return true;
    for (let boundary = 0; boundary < 4; boundary++) {
      const open = boundary === 0 ? sector === CENTER_GAP_SECTOR : maze.openRadial.has(`${boundary - 1},${sector}`);
      if (Math.abs(radius - RINGS[boundary]) < WALL_THICK && !open) return true;
    }
    if (radius >= RINGS[0] - WALL_THICK && radius <= OUTER_RADIUS) {
      let ring = 3;
      for (let i = 0; i < 4; i++) if (radius < RINGS[i + 1]) { ring = i; break }
      const boundaryIndex = Math.round(theta / STEP) % SECTORS;
      const boundaryAngle = boundaryIndex * STEP;
      const crossTrack = radius * Math.abs(Math.sin(theta - boundaryAngle));
      const edgeSector = (boundaryIndex + SECTORS - 1) % SECTORS;
      if (crossTrack < WALL_THICK && !maze.openAngular.has(`${ring},${edgeSector}`)) return true;
    }
    return false;
  }
  function move(dx, dy) {
    const length = Math.hypot(dx, dy), steps = Math.max(1, Math.ceil(length / .035));
    for (let i = 0; i < steps; i++) {
      const nx = px + dx / steps, ny = py + dy / steps;
      if (wallAt(nx, ny)) break;
      px = nx; py = ny;
    }
  }
  function update(dt) {
    if (!active || screen !== 'play') return;
    dt = Math.min(dt, .05); clock += dt;
    if (noticeTime > 0) noticeTime = Math.max(0, noticeTime - dt);
    const turn = Number(held.has('right')) - Number(held.has('left'));
    angle = (angle + turn * 2.1 * dt + Math.PI * 2) % (Math.PI * 2);
    const forward = Number(held.has('forward')) - Number(held.has('back'));
    const strafe = Number(held.has('strafeRight')) - Number(held.has('strafeLeft'));
    if (forward || strafe) {
      const speed = (held.has('shift') ? 3.3 : 2.35) * dt;
      move((Math.cos(angle) * forward - Math.sin(angle) * strafe) * speed,
        (Math.sin(angle) * forward + Math.cos(angle) * strafe) * speed);
    }
    const radius = Math.hypot(px - CENTER, py - CENTER);
    if (!treasures[floor] && radius < RINGS[0] - .08) {
      treasures[floor] = true; notice = `Treasure found! Follow the gold route to Entrance ${doorNumber(exitSector())}.`; noticeTime = 4;
    }
    const door = doorAt(Math.atan2(py - CENTER, px - CENTER));
    if (treasures[floor] && radius > OUTER_RADIUS + .02 && door === exitSector()) {
      lastExitSector = door; finalExit = floor === FLOOR_COUNT - 1; clearControls(); screen = 'emerged';
    }
  }

  function draw(c, sg = 0, W = window.innerWidth, OP = null, sep = 34) {
    if (!OP) OP = { x: 0, y: 0, w: W, h: 900 };
    layout = { W, OP, sep };
    if (screen === 'tower' || screen === 'emerged' || screen === 'won') { drawTower(c, OP); return }
    const { x, y, w, h } = OP;
    const horizon = y + h * (.48 + Math.sin(clock * 1.5) * .004);
    const eyeShift = sg * sep * .0012;
    const ox = px - Math.sin(angle) * eyeShift, oy = py + Math.cos(angle) * eyeShift;
    const sky = c.createLinearGradient(0, y, 0, horizon);
    sky.addColorStop(0, ['#101d35', '#1b203b', '#292039', '#1b302d', '#34243b'][floor]); sky.addColorStop(1, '#66727a');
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
      const base = ['#d5955d', '#8f9bd1', '#e0c777', '#78b5a2', '#be88d2'][floor];
      c.globalAlpha = light;
      c.fillStyle = base; c.fillRect(x + i * strip, top, strip + 1, wallH);
      c.globalAlpha = .22 * light; c.fillStyle = '#fff'; c.fillRect(x + i * strip, top, strip + 1, Math.max(1, wallH * .025));
      c.globalAlpha = .16; c.fillStyle = '#171b28'; c.fillRect(x + i * strip, top + wallH * .5, strip + 1, Math.max(1, wallH * .012));
      c.globalAlpha = 1;
    }
    drawStairGlow(c, OP, sg, sep);
  }

  function drawTower(c, OP) {
    const { x, y, w, h } = OP, horizon = y + h * .77;
    const sky = c.createLinearGradient(0, y, 0, horizon);
    sky.addColorStop(0, '#6ab8e8'); sky.addColorStop(1, '#d2efff'); c.fillStyle = sky; c.fillRect(x, y, w, h);
    c.fillStyle = '#78b85d'; c.beginPath(); c.moveTo(x, horizon); c.quadraticCurveTo(x + w * .5, horizon - 45, x + w, horizon); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.fill();
    const tw = Math.min(w * .58, 520), th = h * .76, tx = x + (w - tw) / 2, ty = y + h * .11, cx = x + w * .5;
    const tower = c.createLinearGradient(tx, 0, tx + tw, 0);
    tower.addColorStop(0, '#655344'); tower.addColorStop(.18, '#b59a78'); tower.addColorStop(.5, '#dac6a5'); tower.addColorStop(.82, '#b59a78'); tower.addColorStop(1, '#574536');
    c.beginPath(); c.moveTo(tx + tw * .08, ty); c.quadraticCurveTo(cx, ty - 28, tx + tw * .92, ty);
    c.lineTo(tx + tw * .9, ty + th); c.quadraticCurveTo(cx, ty + th + 18, tx + tw * .1, ty + th); c.closePath();
    c.fillStyle = tower; c.fill(); c.strokeStyle = '#49372a'; c.lineWidth = 6; c.stroke();
    c.save(); c.beginPath(); c.rect(tx + tw * .1, ty, tw * .8, th); c.clip();
    for (let row = 0; row < 13; row++) {
      const by = ty + row * th / 12;
      c.strokeStyle = 'rgba(65,45,30,.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(tx + tw * .1, by); c.lineTo(tx + tw * .9, by); c.stroke();
      for (let col = 0; col < 6; col++) {
        const bx = tx + tw * .1 + col * tw * .8 / 6 + (row % 2) * tw * .8 / 12;
        c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + th / 12); c.stroke();
      }
    }
    const levelYs = Array.from({ length: FLOOR_COUNT }, (_, i) => ty + th * (.84 - i * .17));
    for (let i = 0; i < levelYs.length; i++) {
      const ly = levelYs[i], selected = i === floor;
      const doors = DOOR_SECTORS.map(s => ({ sector: s, num: doorNumber(s), pos: s === 9 ? .28 : s === 18 ? .5 : .72 }));
      doors.forEach(d => {
        const dw = tw * .12, dh = th * .135, dx = cx + (d.pos - .5) * tw - dw / 2, dy = ly - dh;
        const litDoor = screen === 'tower' ? entrySector : lastExitSector;
        const lit = selected && d.sector === litDoor;
        c.fillStyle = '#392519'; c.beginPath(); c.roundRect(dx - 4, dy - 5, dw + 8, dh + 10, dw * .45); c.fill();
        c.fillStyle = lit ? '#f7c55e' : '#84502e'; c.beginPath(); c.roundRect(dx, dy, dw, dh, dw * .44); c.fill();
        c.fillStyle = 'rgba(255,240,180,.45)'; c.fillRect(dx + dw * .13, dy + dh * .25, dw * .16, dh * .65);
        text(c, String(d.num), dx + dw / 2, dy + dh * .46, Math.max(12, dw * .28), '#ffe6a0');
        if (lit) { c.strokeStyle = '#fff0a0'; c.lineWidth = 4; c.beginPath(); c.roundRect(dx - 8, dy - 9, dw + 16, dh + 18, dw * .48); c.stroke() }
      });
      c.fillStyle = '#694226'; c.fillRect(tx + tw * .04, ly, tw * .92, th * .027);
      c.strokeStyle = '#57371f'; c.lineWidth = 4; c.beginPath(); c.moveTo(tx + tw * .04, ly - th * .07); c.lineTo(tx + tw * .96, ly - th * .07); c.stroke();
      for (let post = 0; post <= 12; post++) { const bx = tx + tw * .04 + post * tw * .92 / 12; c.beginPath(); c.moveTo(bx, ly - th * .07); c.lineTo(bx, ly + th * .01); c.stroke() }
      if (i < levelYs.length - 1) {
        c.strokeStyle = '#704627'; c.lineWidth = Math.max(6, tw * .014); c.beginPath(); c.moveTo(cx - tw * .2, ly + th * .025); c.lineTo(cx + tw * .17, levelYs[i + 1] + th * .02); c.stroke();
        c.strokeStyle = '#c18a51'; c.lineWidth = 3; c.stroke();
      }
    }
    c.restore();
    if (screen === 'tower' || screen === 'emerged') {
      const heroDoor = screen === 'emerged' ? lastExitSector : entrySector;
      const heroPos = heroDoor === 9 ? .28 : heroDoor === 18 ? .5 : .72;
      const heroY = screen === 'tower' && floor === 0 ? y + h * .9 : levelYs[floor] + th * .04;
      text(c, '🧍', cx + (heroPos - .5) * tw, heroY, Math.max(28, tw * .075), '#fff');
    }
    if (screen === 'won') {
      const roofY = ty - th * .06;
      c.fillStyle = '#7b6248'; c.beginPath(); c.moveTo(tx - 22, roofY); c.lineTo(cx, roofY - 72); c.lineTo(tx + tw + 22, roofY); c.closePath(); c.fill();
      c.fillStyle = '#d7c29e'; c.fillRect(tx + tw * .08, roofY - 44, tw * .84, 48);
      for (let i = 0; i < 6; i++) c.fillRect(tx + tw * (.1 + i * .15), roofY - 58, tw * .09, 18);
      text(c, '👸', cx, roofY - 45, Math.max(32, tw * .09), '#ffe8a0');
    }
    text(c, `FLOOR ${floor + 1} · BALCONY`, cx, ty + 22, Math.max(15, tw * .035), '#fff1cf');
  }

  function drawStairGlow(c, OP, sg, sep) {
    let tx = CENTER, ty = CENTER;
    if (treasures[floor]) {
      const target = exitSector();
      tx = CENTER + Math.cos(DOOR_ANGLES[target]) * (OUTER_RADIUS - .08);
      ty = CENTER + Math.sin(DOOR_ANGLES[target]) * (OUTER_RADIUS - .08);
    }
    const dx = tx - px, dy = ty - py;
    const dist = Math.hypot(dx, dy), delta = Math.atan2(dy, dx) - angle;
    const normalized = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (dist < .35 || Math.abs(normalized) > .62) return;
    const sx = OP.x + OP.w * (.5 + normalized / 1.2) + sg * sep * .4;
    const sy = OP.y + OP.h * .48, size = Math.min(OP.h * .14, OP.h * .55 / dist);
    c.save(); c.translate(sx, sy);
    if (!treasures[floor]) {
      c.fillStyle = '#f4bb45'; c.globalAlpha = .9;
      c.fillRect(-size * .32, -size * .04, size * .64, size * .43);
      c.strokeStyle = '#fff1a1'; c.lineWidth = Math.max(2, size * .04);
      c.beginPath(); c.ellipse(0, -size * .03, size * .32, size * .15, 0, Math.PI, Math.PI * 2); c.stroke();
      c.fillStyle = '#fff3b4'; c.fillRect(-size * .06, size * .05, size * .12, size * .11);
    } else {
      c.fillStyle = '#72f1dd'; c.globalAlpha = .8;
      c.beginPath(); c.moveTo(-size * .28, size * .5); c.lineTo(-size * .28, -size * .45);
      c.lineTo(size * .28, -size * .45); c.lineTo(size * .28, size * .5); c.closePath(); c.fill();
    }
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
  function exitButtonRect(OP) {
    return screen === 'play'
      ? { x: OP.x + 14, y: OP.y + 98, w: 104, h: 38 }
      : { x: OP.x + OP.w - 112, y: OP.y + 18, w: 94, h: 38 };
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
    if (screen === 'tower') {
      c.save(); c.fillStyle = 'rgba(9,18,28,.82)'; c.beginPath(); c.roundRect(OP.x + OP.w * .2, OP.y + OP.h * .035, OP.w * .6, 88, 16); c.fill();
      text(c, `TOWER FLOOR ${floor + 1} / ${FLOOR_COUNT}`, OP.x + OP.w / 2, OP.y + OP.h * .075, 21, '#ffe8a0');
      text(c, `Find the glowing Entrance ${doorNumber(entrySector)} and enter the maze`, OP.x + OP.w / 2, OP.y + OP.h * .12, 15, '#fff');
      if (noticeTime > 0) text(c, notice, OP.x + OP.w / 2, OP.y + OP.h * .18, 15, '#ffe99a');
      button(c, { x: OP.x + OP.w * .32, y: OP.y + OP.h * .82, w: OP.w * .36, h: 56 }, `ENTER ENTRANCE ${doorNumber(entrySector)}`, 18);
      button(c, exitButtonRect(OP), 'EXIT GAME', 13);
      c.restore(); return;
    }
    if (screen === 'emerged') {
      c.save();
      c.fillStyle = 'rgba(9,18,28,.8)'; c.beginPath(); c.roundRect(OP.x + OP.w * .22, OP.y + OP.h * .08, OP.w * .56, 82, 16); c.fill();
      text(c, `You emerged from Entrance ${doorNumber(lastExitSector)}`, OP.x + OP.w / 2, OP.y + OP.h * .12, 22, '#ffe8a0');
      text(c, finalExit ? 'All floors complete · every treasure collected' : `Ready to climb to Floor ${floor + 2}`, OP.x + OP.w / 2, OP.y + OP.h * .16, 15, '#fff');
      button(c, { x: OP.x + OP.w * .34, y: OP.y + OP.h * .82, w: OP.w * .32, h: 56 }, finalExit ? 'FINISH' : `CLIMB TO FLOOR ${floor + 2}`, 18);
      button(c, exitButtonRect(OP), 'EXIT GAME', 13);
      c.restore(); return;
    }
    if (screen === 'won') {
      c.save(); c.fillStyle = 'rgba(8,15,25,.68)'; c.fillRect(OP.x, OP.y, OP.w, OP.h);
      const card = { x: OP.x + OP.w * .2, y: OP.y + OP.h * .16, w: OP.w * .6, h: OP.h * .32 };
      c.fillStyle = 'rgba(14,24,38,.92)'; c.beginPath(); c.roundRect(card.x, card.y, card.w, card.h, 18); c.fill();
      text(c, 'SURPRISE AT THE SUMMIT!', OP.x + OP.w / 2, card.y + card.h * .3, Math.max(24, OP.w * .04), '#ffe38c');
      text(c, 'You found the princess!', OP.x + OP.w / 2, card.y + card.h * .58, Math.max(17, OP.w * .027), '#fff');
      button(c, { x: OP.x + OP.w * .36, y: card.y + card.h + 24, w: OP.w * .28, h: 52 }, 'PLAY AGAIN', 18);
      c.restore(); return;
    }
    c.save(); c.fillStyle = 'rgba(6,12,22,.82)'; c.fillRect(OP.x + 12, OP.y + 12, 250, 78);
    text(c, `TOWER FLOOR ${floor + 1} / ${FLOOR_COUNT}`, OP.x + 26, OP.y + 29, 17, '#ffe8a0', 'left');
    text(c, `TREASURES ${treasures.filter(Boolean).length} / ${FLOOR_COUNT}`, OP.x + 26, OP.y + 51, 13, '#fff', 'left');
    text(c, treasures[floor] ? `Gold route → Entrance ${doorNumber(exitSector())}` : `Entrance ${doorNumber(entrySector)} → aqua route → chest`, OP.x + 26, OP.y + 72, 12, '#fff', 'left');
    if (noticeTime > 0) text(c, notice, OP.x + OP.w * .5, OP.y + OP.h * .17, 17, '#ffe99a');
    if (screen === 'play') button(c, exitButtonRect(OP), 'EXIT GAME', 13);
    drawMap(c, OP);
    const ctl = controls(OP);
    Object.entries(ctl).forEach(([key, r]) => button(c, r, ({ left: '◀', right: '▶', forward: '▲', back: '▼' })[key], 22));
    if (screen === 'title' || screen === 'won') {
      c.fillStyle = 'rgba(4,8,15,.77)'; c.fillRect(OP.x, OP.y, OP.w, OP.h);
      const cardW = Math.min(OP.w * .72, 620), cardH = Math.min(OP.h * .48, 330);
      const bx = OP.x + (OP.w - cardW) / 2, by = OP.y + (OP.h - cardH) / 2;
      c.fillStyle = 'rgba(15,24,38,.96)'; c.beginPath(); c.roundRect(bx, by, cardW, cardH, 20); c.fill();
      text(c, '3D TOWER MAZE', OP.x + OP.w / 2, by + cardH * .25, Math.max(27, Math.min(OP.w, OP.h) * .065), '#ffe8a0');
      text(c, 'Find the treasure, then leave by another tower door.', OP.x + OP.w / 2, by + cardH * .46, Math.max(15, Math.min(OP.w, OP.h) * .03));
      text(c, 'WASD / arrows to move · mouse or buttons to turn', OP.x + OP.w / 2, by + cardH * .59, Math.max(13, Math.min(OP.w, OP.h) * .024), '#bde6fa');
      const start = { x: OP.x + OP.w / 2 - cardW * .27, y: by + cardH * .7, w: cardW * .54, h: cardH * .19 };
      button(c, start, 'START', 19);
    }
    c.restore();
  }
  function drawMap(c, OP) {
    const maze = mazes[floor], size = Math.min(170, OP.w * .22), radius = size * .48;
    const x = OP.x + OP.w - size - 18, y = OP.y + 18, cx = x + size / 2, cy = y + size / 2;
    const scale = radius / OUTER_RADIUS, sx = wx => cx + (wx - CENTER) * scale, sy = wy => cy + (wy - CENTER) * scale;
    c.save(); c.globalAlpha = .94; c.fillStyle = '#101725'; c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.clip();
    if (maze) {
      const { inRoute, outRoute } = solutionRoutes();
      const trace = (points, color) => {
        c.beginPath(); c.strokeStyle = color; c.lineWidth = 4; c.lineJoin = 'round'; c.lineCap = 'round';
        points.forEach(([wx, wy], i) => i ? c.lineTo(sx(wx), sy(wy)) : c.moveTo(sx(wx), sy(wy)));
        c.stroke();
      };
      trace(inRoute, 'rgba(67,224,196,.62)'); trace(outRoute, 'rgba(255,197,90,.66)');
    }
    c.strokeStyle = '#a9b1b6'; c.lineWidth = 5; c.lineCap = 'round';
    if (maze) {
      for (let boundary = 0; boundary < 4; boundary++) {
        const rr = RINGS[boundary] * scale;
        for (let s = 0; s < SECTORS; s++) {
          const open = boundary === 0 ? s === CENTER_GAP_SECTOR : maze.openRadial.has(`${boundary - 1},${s}`);
          if (open) continue;
          c.beginPath(); c.arc(cx, cy, rr, s * STEP, (s + 1) * STEP); c.stroke();
        }
      }
      for (let ring = 0; ring < 4; ring++) for (let edge = 0; edge < SECTORS; edge++) {
        if (maze.openAngular.has(`${ring},${edge}`)) continue;
        const a = (edge + 1) * STEP, r0 = RINGS[ring] * scale, r1 = RINGS[ring + 1] * scale;
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.stroke();
      }
      c.strokeStyle = '#d4c59f'; c.lineWidth = 6;
      for (let s = 0; s < SECTORS; s++) {
        if (s === entrySector || s === exitSector()) continue;
        c.beginPath(); c.arc(cx, cy, radius - 2, s * STEP, (s + 1) * STEP); c.stroke();
      }
    }
    c.restore();
    for (const s of DOOR_SECTORS) {
      const a = DOOR_ANGLES[s]; c.fillStyle = s === entrySector ? '#55f3d3' : s === exitSector() ? '#ffcf68' : '#858b95';
      c.beginPath(); c.arc(cx + Math.cos(a) * (radius - 2), cy + Math.sin(a) * (radius - 2), 5, 0, Math.PI * 2); c.fill();
      text(c, String(doorNumber(s)), cx + Math.cos(a) * (radius + 11), cy + Math.sin(a) * (radius + 11), 10, '#fff');
    }
    c.fillStyle = treasures[floor] ? '#73e6aa' : '#ffe88c'; c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff735e'; c.beginPath(); c.arc(sx(px), sy(py), 4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx(px), sy(py));
    c.lineTo(sx(px + Math.cos(angle) * .34), sy(py + Math.sin(angle) * .34)); c.stroke();
    c.restore();
  }
  function hit(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h }
  function pointerDown(x, y, W, OP, sep, id) {
    if ((screen === 'play' || screen === 'tower' || screen === 'emerged') && hit(x, y, exitButtonRect(OP))) { exit(); return }
    if (screen === 'title' || screen === 'won') { reset(); return }
    if (screen === 'tower') { startMaze(); return }
    if (screen === 'emerged') { nextFloor(); return }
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
    if (screen === 'tower') { if (k === 'enter' || k === ' ' || k === 'w') startMaze(); return true }
    if (screen === 'emerged') { if (k === 'enter' || k === ' ') nextFloor(); return true }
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
