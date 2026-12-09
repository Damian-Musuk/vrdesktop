(() => {
  'use strict';

  const SAVE_KEY = 'vrdesktop-space-cockpit-save';
  const WEAPONS = [
    { name: 'LASER', cooldown: .17, damage: 1, speed: 1.3, color: '#75f5ff' },
    { name: 'CANNON', cooldown: .62, damage: 2, speed: .9, color: '#ffd36a' },
    { name: 'ROCKETS', cooldown: 1.05, damage: 4, speed: .64, color: '#ff8d55' },
    { name: 'EMP', cooldown: 7, damage: 0, speed: 0, color: '#c591ff' }
  ];
  const stars = Array.from({ length: 230 }, (_, i) => ({ u: ((i * 7919) % 997) / 997, v: ((i * 3571 + 17) % 991) / 991, z: .05 + (i % 20) / 20, r: .35 + (i % 5) * .42 }));
  const STAR_DEPTH = 1000;
  const cockpitStars = Array.from({ length: 400 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: 1 + Math.random() * (STAR_DEPTH - 1) }));
  const titleImage = new Image(); titleImage.src = 'games/image.jpeg';
  const EXTRA_SHIP_SCORES = [10000, 30000, 60000, 100000];
  let active = false, screen = 'welcome', view = 'flight', score = 0, lives = 3, wave = 1, weapon = 0;
  let asteroids = [], saucers = [], shots = [], enemyShots = [], particles = [];
  let extraShipsEarned = 0, bonusShipTimer = 0, hitTimer = 0, gameoverTime = 0;
  let player = { u: .5, v: .82, vx: 0, vy: 0, cruise: .2, thrust: 0 }, aim = { u: .5, v: .43 };
  let cockpitTilt = 0, cockpitTiltTarget = 0;
  let held = new Set(), joystick = null, controlVector = { x: 0, y: 0 }, joystickPointer = null, fireAimPointer = null, rapidTapPointer = null, rapidTapOrigin = null, lastFireTap = 0, rapidFire = false, firePointers = new Set(), fireKey = false, firing = false;
  let phoneTilt = { x: 0, y: 0, enabled: false };
  let spawnAsteroid = 0, spawnSaucer = 3, shotTimer = 0, empTimer = 0, fireFlash = 0, lastTime = 0, saveTimer = 0;
  let layout = null, saved = null, travelSpeed = .3;
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') } catch { saved = null }
  if (!saved || saved.version !== 1) saved = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const deadZone = v => Math.abs(v) < .08 ? 0 : Math.sign(v) * (Math.abs(v) - .08) / .92;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const visualNow = () => screen === 'gameover' ? gameoverTime * 1000 : performance.now();
  // z=0 is behind the frame; larger z approaches and passes the viewer.
  const shift = (z, sg, sep) => (.5 - z) * sg * sep * 1.22;
  const wrap01 = u => ((u % 1) + 1) % 1;
  const screenU = u => view === 'cockpit' ? wrap01(u - (player.u - .5)) : u;
  const hasContinue = () => !!saved && Number.isFinite(saved.score);
  const save = () => {
    if (screen !== 'play' && screen !== 'paused') return;
    saved = { version: 1, score, lives, wave, view, weapon };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)) } catch { }
  };
  function begin(fresh) {
    if (!fresh && hasContinue()) {
      score = saved.score; lives = clamp(saved.lives || 3, 1, 99); wave = Math.max(1, saved.wave || 1);
      view = saved.view === 'cockpit' ? 'cockpit' : 'flight'; weapon = clamp(saved.weapon || 0, 0, WEAPONS.length - 1);
    } else { score = 0; lives = 3; wave = 1; weapon = 0; view = view === 'cockpit' ? 'cockpit' : 'flight' }
    weapon = 0;
    extraShipsEarned = EXTRA_SHIP_SCORES.filter(points => score >= points).length; bonusShipTimer = 0; hitTimer = 0; gameoverTime = 0; rapidFire = false; lastFireTap = 0;
    asteroids = []; saucers = []; shots = []; enemyShots = []; particles = [];
    player = { u: .5, v: .82, vx: 0, vy: 0, cruise: .2, thrust: 0 }; aim = { u: .5, v: .43 }; cockpitTilt = cockpitTiltTarget = 0; travelSpeed = 1;
    spawnAsteroid = .2; spawnSaucer = 2.8; shotTimer = 0; empTimer = 0; fireFlash = 0; saveTimer = 0;
    screen = 'play'; lastTime = 0;
  }
  function clearControls() { held.clear(); joystick = null; controlVector = { x: 0, y: 0 }; joystickPointer = null; fireAimPointer = null; rapidTapPointer = null; rapidTapOrigin = null; cockpitTiltTarget = 0; firePointers.clear(); fireKey = false; firing = rapidFire }
  function enter() { active = true; screen = 'welcome'; clearControls() }
  function exit() { save(); active = false; clearControls() }
  function togglePause() {
    if (screen === 'play') { screen = 'paused'; save(); clearControls() }
    else if (screen === 'paused') { screen = 'play'; lastTime = 0 }
  }
  function circle(c, x, y, r, fill, stroke, line = 2) {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill() }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke() }
  }
  function text(c, s, x, y, size, color = '#fff', align = 'center', weight = 600) {
    c.font = `${weight} ${size}px system-ui,Segoe UI,sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, size * .12); c.strokeStyle = 'rgba(0,0,0,.72)'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y);
  }
  function rounded(c, x, y, w, h, r, fill, stroke) {
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke() }
  }
  function bounds(OP) { return { x: OP.x + 18, y: OP.y + 18, w: OP.w - 36, h: OP.h - 36 } }
  function button(c, box, label, selected = false, size = 19) {
    rounded(c, box.x, box.y, box.w, box.h, 12, selected ? 'rgba(255,205,94,.9)' : 'rgba(18,32,50,.82)', selected ? '#fff1bd' : 'rgba(210,235,255,.72)');
    text(c, label, box.x + box.w / 2, box.y + box.h / 2, size, selected ? '#202332' : '#fff');
  }
  function controls(OP, W) {
    const s = clamp(W / 900, .72, 1), r = 46 * s;
    return {
      stick: { x: OP.x + r + 12, y: OP.y + OP.h - r - 20, r },
      fire: { x: OP.x + OP.w - r - 16, y: OP.y + OP.h - r - 20, r },
      flight: { x: OP.x + 18, y: OP.y + 28, w: 112, h: 32 },
      cockpit: { x: OP.x + 18, y: OP.y + 66, w: 112, h: 32 },
      leave: { x: OP.x + OP.w - 112, y: OP.y + 28, w: 94, h: 32 },
      pause: { x: OP.x + OP.w - 112, y: OP.y + 66, w: 94, h: 32 }
    };
  }
  function drawBackground(c, sg, W, OP, sep) {
    if (view === 'cockpit') {
      const cockpitBg = c.createLinearGradient(0, OP.y, 0, OP.y + OP.h);
      cockpitBg.addColorStop(0, '#101831'); cockpitBg.addColorStop(.5, '#090f22'); cockpitBg.addColorStop(1, '#171124');
      c.fillStyle = cockpitBg; c.fillRect(OP.x, OP.y, OP.w, OP.h);
      const cockpitGlow = c.createRadialGradient(OP.x + OP.w * .52, OP.y + OP.h * .38, 3, OP.x + OP.w * .52, OP.y + OP.h * .38, OP.w * .72);
      cockpitGlow.addColorStop(0, 'rgba(54,77,135,.22)'); cockpitGlow.addColorStop(1, 'rgba(10,14,30,0)');
      c.fillStyle = cockpitGlow; c.fillRect(OP.x, OP.y, OP.w, OP.h);
      c.save(); c.beginPath(); c.rect(OP.x, OP.y, OP.w, OP.h); c.clip();
      const centerX = OP.x + OP.w * (.5 - (player.u - .5) * .35), centerY = OP.y + OP.h * .5, scale = clamp(W / 900, .72, 1);
      for (const star of cockpitStars) {
        const progress = 1 - star.z / STAR_DEPTH, factor = STAR_DEPTH / star.z;
        const x = centerX + star.x * OP.w * factor * .5 + shift(progress, sg, sep);
        const y = centerY + star.y * OP.h * factor * .5;
        if (x < OP.x || x > OP.x + OP.w || y < OP.y || y > OP.y + OP.h) continue;
        const size = Math.max(.8, progress * 3.5) * scale, brightness = 72 + Math.floor(progress * 183);
        c.fillStyle = `rgb(${brightness},${brightness},${brightness})`; c.fillRect(x, y, size, size);
      }
      c.restore();
      return;
    }
    const g = c.createLinearGradient(0, OP.y, 0, OP.y + OP.h);
    g.addColorStop(0, '#101831'); g.addColorStop(.5, '#090f22'); g.addColorStop(1, '#171124');
    c.fillStyle = g; c.fillRect(OP.x, OP.y, OP.w, OP.h);
    const gx = OP.x + OP.w * .52, gy = OP.y + OP.h * .38;
    const glow = c.createRadialGradient(gx, gy, 3, gx, gy, OP.w * .72);
    glow.addColorStop(0, 'rgba(54,77,135,.22)'); glow.addColorStop(1, 'rgba(10,14,30,0)'); c.fillStyle = glow; c.fillRect(OP.x, OP.y, OP.w, OP.h);
    for (const st of stars) {
      const lateral = view === 'cockpit' ? (player.u - .5) * st.z * .58 : 0;
      const u = ((st.u - lateral) % 1 + 1) % 1, x = OP.x + u * OP.w + shift(st.z, sg, sep), y = OP.y + st.v * OP.h;
      c.globalAlpha = .12 + st.z * .82;
      const streaking = travelSpeed > 1.08;
      if (streaking && st.z > .38) {
        const boost = clamp(.22 + (travelSpeed - 1) * .45, .22, 5.4);
        c.strokeStyle = `rgba(205,230,255,${Math.min(.92, (.15 + boost * .26) * st.z)})`; c.lineWidth = st.r * (.55 + st.z);
        c.beginPath(); c.moveTo(x, y - st.r * boost * st.z * 7); c.lineTo(x, y + st.r); c.stroke();
      } else circle(c, x, y, st.r * (.55 + st.z * .75), st.z > .72 ? '#eef9ff' : '#a9c9ed');
    }
    c.globalAlpha = 1;
  }
  function advanceStars(dt) {
    for (const st of stars) {
      st.v += dt * travelSpeed * (.004 + st.z * st.z * .025);
      if (st.v > 1) { st.v -= 1; st.u = rnd(0, 1) }
    }
    advanceCockpitStars(dt);
  }
  function advanceCockpitStars(dt) {
    for (const star of cockpitStars) {
      star.z -= 900 * dt * travelSpeed * .65;
      let leftView = false;
      if (layout?.OP && star.z > 1) {
        const { OP } = layout, factor = STAR_DEPTH / star.z;
        const x = OP.x + OP.w * (.5 - (player.u - .5) * .35) + star.x * OP.w * factor * .5;
        const y = OP.y + OP.h * .5 + star.y * OP.h * factor * .5;
        leftView = x < OP.x || x > OP.x + OP.w || y < OP.y || y > OP.y + OP.h;
      }
      if (star.z <= 1 || leftView) { star.x = rnd(-1, 1); star.y = rnd(-1, 1); star.z = STAR_DEPTH }
    }
  }
  function asteroidPoint(seed, i, n) {
    const a = Math.PI * 2 * i / n, k = 1 + Math.sin(seed * 9.1 + i * 17.3) * .16 + Math.cos(seed * 4.7 + i * 8.1) * .12;
    return [Math.cos(a) * k, Math.sin(a) * k];
  }
  function drawAsteroid(c, a, x, y, size, t) {
    const n = 9; c.save(); c.translate(x, y); c.rotate(a.rot + t * a.spin); c.beginPath();
    for (let i = 0; i < n; i++) { const [px, py] = asteroidPoint(a.seed, i, n); if (!i) c.moveTo(px * size, py * size); else c.lineTo(px * size, py * size) }
    c.closePath(); c.fillStyle = a.hit > 0 ? '#ddad86' : '#7c859a'; c.fill(); c.strokeStyle = '#cbd2df'; c.lineWidth = Math.max(1, size * .07); c.stroke();
    c.fillStyle = 'rgba(31,38,55,.6)'; circle(c, -size * .24, -size * .1, size * .17, 'rgba(34,40,58,.55)'); circle(c, size * .2, size * .2, size * .12, 'rgba(34,40,58,.55)'); c.restore();
  }
  function drawShip(c, x, y, size, thrust = 0, bank = 0, heightScale = 1) {
    c.save(); c.translate(x, y); c.rotate(bank * .65); c.scale(1, heightScale * (1 - Math.abs(bank) * .28));
    const flicker = .82 + Math.sin(visualNow() / 54) * .18, glow = clamp(thrust, .18, 1) * flicker;
    if (glow > .2) {
      c.save(); c.globalAlpha = glow; c.shadowColor = '#55cfff'; c.shadowBlur = size * .35;
      for (const ex of [-.58, 0, .58]) {
        const eg = c.createLinearGradient(ex * size, size * .32, ex * size, size * (.9 + flicker * .28));
        eg.addColorStop(0, '#fff4c3'); eg.addColorStop(.24, '#67ddff'); eg.addColorStop(1, 'rgba(89,94,255,0)');
        c.fillStyle = eg; c.beginPath(); c.moveTo(ex * size - size * .12, size * .32); c.lineTo(ex * size, size * (.85 + flicker * .3)); c.lineTo(ex * size + size * .12, size * .32); c.closePath(); c.fill();
      }
      c.restore();
    }
    // Broad swept wings, three engine pods and a raised central spine echo the reference craft.
    const hull = [[0,-.72],[.18,-.12],[1.02,.28],[1.08,.39],[.88,.48],[.43,.27],[.36,.54],[.18,.47],[0,.58],[-.18,.47],[-.36,.54],[-.43,.27],[-.88,.48],[-1.08,.39],[-1.02,.28],[-.18,-.12]];
    const steel = c.createLinearGradient(-size, -size * .2, size, size * .45); steel.addColorStop(0,'#34536c'); steel.addColorStop(.28,'#d5e1e6'); steel.addColorStop(.52,'#647f92'); steel.addColorStop(.78,'#cad6dc'); steel.addColorStop(1,'#29475f');
    c.beginPath(); hull.forEach(([px,py],i)=>{ if (!i) c.moveTo(px*size,py*size); else c.lineTo(px*size,py*size) }); c.closePath();
    c.fillStyle = '#142432'; c.fill(); c.strokeStyle = '#73d9ff'; c.lineWidth = size * .035; c.stroke();
    c.save(); c.shadowColor = 'rgba(0,0,0,.85)'; c.shadowBlur = size * .12; c.shadowOffsetY = size * .055;
    c.scale(.94,.94); c.beginPath(); hull.forEach(([px,py],i)=>{ if (!i) c.moveTo(px*size,py*size); else c.lineTo(px*size,py*size) }); c.closePath(); c.fillStyle = steel; c.fill(); c.restore();
    // Raised wing facets and engraved panel lines add depth to the low-poly hull.
    c.save(); c.globalAlpha = .46;
    const facet = c.createLinearGradient(0, -size*.3, 0, size*.45); facet.addColorStop(0,'rgba(255,255,255,.52)'); facet.addColorStop(1,'rgba(13,35,54,.62)');
    c.fillStyle = facet;
    for (const side of [-1,1]) {
      c.beginPath(); c.moveTo(side*.18*size,-.12*size); c.lineTo(side*1.02*size,.28*size); c.lineTo(side*.88*size,.48*size); c.lineTo(side*.43*size,.27*size); c.closePath(); c.fill();
      c.strokeStyle='rgba(13,35,54,.75)'; c.lineWidth=size*.012; c.beginPath(); c.moveTo(side*.28*size,.03*size); c.lineTo(side*.48*size,.3*size); c.lineTo(side*.84*size,.39*size); c.stroke();
      c.strokeStyle='rgba(235,252,255,.75)'; c.lineWidth=size*.012; c.beginPath(); c.moveTo(side*.22*size,-.02*size); c.lineTo(side*.93*size,.3*size); c.stroke();
    }
    c.restore();
    c.fillStyle = '#405b70'; c.beginPath(); c.moveTo(0,-.61*size); c.lineTo(.2,-.05*size); c.lineTo(.13,.34*size); c.lineTo(0,.46*size); c.lineTo(-.13,.34*size); c.lineTo(-.2,-.05*size); c.closePath(); c.fill();
    const glass = c.createLinearGradient(-size*.12,-size*.39,size*.12,-size*.02); glass.addColorStop(0,'#a8f6ff'); glass.addColorStop(.4,'#3288b5'); glass.addColorStop(1,'#132a43');
    c.fillStyle = glass; c.beginPath(); c.ellipse(0,-size*.2,size*.12,size*.19,0,0,Math.PI*2); c.fill(); c.strokeStyle='#d4fbff'; c.lineWidth=size*.018; c.stroke();
    for (const ex of [-.58,0,.58]) { c.fillStyle='#1a2c38'; c.beginPath(); c.roundRect(ex*size-size*.11,size*.31,size*.22,size*.17,size*.05); c.fill(); circle(c,ex*size,size*.38,size*.066,glow>.2?'#68ddff':'#617b89','#c2f5ff',size*.014) }
    c.fillStyle='rgba(255,170,76,.84)'; c.fillRect(-size*.03,-size*.5,size*.06,size*.22);
    if (hitTimer > 0) {
      const phase = visualNow() / 70, intensity = clamp(hitTimer / .85, 0, 1);
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = intensity * (.65 + Math.sin(phase) * .25);
      c.shadowColor = '#8beeff'; c.shadowBlur = size * .1;
      for (let i = 0; i < 10; i++) {
        const a = phase * (i % 2 ? .7 : 1) + i * 9.7;
        const x0 = Math.sin(a) * .88, y0 = Math.cos(a * 1.31) * .42;
        const x1 = Math.sin(a + 2.2) * .88, y1 = Math.cos(a * 1.31 + 2.4) * .42;
        c.beginPath(); c.moveTo(x0 * size, y0 * size);
        for (let j = 1; j <= 4; j++) {
          const t = j / 5, jitter = Math.sin(a * 2 + j * 8.3) * .09;
          c.lineTo((x0 + (x1 - x0) * t + jitter) * size, (y0 + (y1 - y0) * t - jitter * .7) * size);
        }
        c.lineTo(x1 * size, y1 * size); c.strokeStyle = i % 3 ? '#a8f5ff' : '#fff6ba'; c.lineWidth = size * (i % 3 ? .018 : .028); c.stroke();
      }
      c.restore();
    }
    c.restore();
  }
  function drawSaucer(c, s, x, y, size, t) {
    c.save(); c.translate(x, y); c.scale(1, .62); circle(c, 0, 0, size, '#899cb5', '#dcecff', 2);
    c.fillStyle = '#3a506c'; c.beginPath(); c.ellipse(0, 0, size * 1.55, size * .52, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#d4eaff'; c.lineWidth = 2; c.stroke();
    for (let i = -2; i <= 2; i++) { circle(c, i * size * .48, size * .18, size * .09, Math.sin(t * 8 + i) > 0 ? '#ff535d' : '#ffd36a') }
    c.restore();
  }
  function drawMissileOrb(c, x, y, r, z) {
    c.save(); c.shadowColor = '#ff526f'; c.shadowBlur = 5 + z * 8;
    const g = c.createRadialGradient(x - r * .32, y - r * .34, r * .05, x, y, r);
    g.addColorStop(0, '#fff4d8'); g.addColorStop(.18, '#ff9a9e'); g.addColorStop(.55, '#e83e63'); g.addColorStop(1, '#6e183c');
    circle(c, x, y, r, g, 'rgba(255,224,232,.95)', Math.max(1, r * .12));
    c.shadowBlur = 0; circle(c, x - r * .32, y - r * .34, Math.max(1, r * .16), 'rgba(255,255,255,.9)'); c.restore();
  }
  function addBurst(u, v, color, count = 12) {
    for (let i = 0; i < count; i++) { const a = Math.PI * 2 * i / count + rnd(-.08, .08), sp = rnd(.08, .3); particles.push({ u, v, du: Math.cos(a) * sp, dv: Math.sin(a) * sp, life: rnd(.25, .6), max: .6, size: rnd(2, 5), color }) }
  }
  function addSaucerExplosion(u, v) {
    addBurst(u, v, '#fff9bf', 18); addBurst(u, v, '#ffcf55', 18);
    addBurst(u, v, '#ff5b78', 16); addBurst(u, v, '#9b7bff', 14); addBurst(u, v, '#74efff', 14);
  }
  function addMissileExplosion(u, v) {
    addBurst(u, v, '#fff3a0', 12); addBurst(u, v, '#ff5148', 16); addBurst(u, v, '#d91f3d', 12);
  }
  function spawnRock() { asteroids.push({ u: rnd(.08, .92), z: 0, speed: rnd(.2, .34) + wave * .008, size: rnd(13, 23), hp: 1 + (wave > 2 && Math.random() < .35 ? 1 : 0), seed: Math.random() * 1000, rot: rnd(0, 6), spin: rnd(-1.2, 1.2), hit: 0 }) }
  function spawnShip() { saucers.push({ u: rnd(.12, .88), z: .02, speed: rnd(.22, .34) + wave * .004, vx: rnd(-.5, .5) || .3, phase: rnd(0, 6), fire: rnd(.9, 1.7), hp: 2, emp: 0, retreat: false }) }
  function fire() {
    fireFlash = .14;
    const w = WEAPONS[weapon];
    if (weapon === 3) {
      if (empTimer > 0) return;
      empTimer = w.cooldown; saucers.forEach(s => { s.emp = 3.2 }); addBurst(player.u, player.v - .1, w.color, 30); return;
    }
    if (view === 'cockpit') {
      const offset = player.u - .5, u = .5 + offset, v = .82, du = aim.u + offset - u, dv = aim.v - v, mag = Math.hypot(du, dv) || 1;
      shots.push({ u: .5, v, z: 1.1, du: du / mag, dv: dv / mag, aimed: true, screenLocked: true, speed: w.speed, damage: w.damage, color: w.color, radius: weapon === 2 ? .022 : .009, rocket: weapon === 2 });
    } else shots.push({ u: player.u, v: player.v - .035, z: 1.1, speed: w.speed, damage: w.damage, color: w.color, radius: weapon === 2 ? .022 : .009, rocket: weapon === 2 });
  }
  function update(dt, now) {
    if (!active) return;
    dt = Math.min(.04, Math.max(0, dt));
    cockpitTilt += (cockpitTiltTarget - cockpitTilt) * Math.min(1, dt * 7);
    if (screen === 'welcome') { travelSpeed = .38 + Math.sin(now * .0007) * .12; advanceStars(dt); return }
    if (screen === 'gameover') { travelSpeed = 0; return }
    if (screen !== 'play') { travelSpeed = .08; advanceStars(dt); return }
    hitTimer = Math.max(0, hitTimer - dt); bonusShipTimer = Math.max(0, bonusShipTimer - dt);
    const pad = navigator.getGamepads?.()?.[0];
    let dx = (held.has('ArrowRight') || held.has('d') ? 1 : 0) - (held.has('ArrowLeft') || held.has('a') ? 1 : 0);
    let dy = (held.has('ArrowDown') || held.has('s') ? 1 : 0) - (held.has('ArrowUp') || held.has('w') ? 1 : 0);
    firing = firePointers.size > 0 || fireKey || rapidFire;
    if (pad) firing ||= !!pad.buttons?.[0]?.pressed;
    if (joystick) { dx = joystick.x; dy = joystick.y }
    if (phoneTilt.enabled) { dx = deadZone(phoneTilt.x); dy = deadZone(phoneTilt.y) }
    if (pad) { if (Math.abs(pad.axes?.[0] || 0) > .18) dx = pad.axes[0]; if (Math.abs(pad.axes?.[1] || 0) > .18) dy = pad.axes[1] }
    if (joystick) { dx = joystick.x; dy = joystick.y }
    controlVector = { x: dx, y: dy };
    if (view === 'cockpit' && (phoneTilt.enabled || joystickPointer !== null || held.has('a') || held.has('d') || held.has('ArrowLeft') || held.has('ArrowRight'))) {
      const bank = Math.abs(dx) < .08 ? 0 : Math.sign(dx) * (Math.abs(dx) - .08) / .92;
      cockpitTiltTarget = clamp(bank * .8, -.62, .62);
    }
    const coast = Math.abs(dy) < .12 ? .2 : 0;
    player.cruise = clamp(player.cruise - dy * 1.15 * dt - coast * dt, .2, 2.5);
    if (view === 'flight') {
      const depth = clamp(1.12 - (.82 - player.v) * 1.15, .58, 1.12), agility = .55 + depth * .45;
      player.vx = (player.vx + dx * 2.25 * agility * dt) * Math.exp(-2.6 * dt);
      player.vy = (player.vy + dy * 2.25 * agility * dt) * Math.exp(-2.1 * dt);
      if (dy >= -.12 && player.v < .82) player.vy += .34 * dt; // gentle drift back toward the viewer after forward thrust
      player.u += player.vx * dt; player.v += player.vy * dt;
      if (player.u < .07 || player.u > .93) player.vx = 0;
      if (player.v < .48 || player.v > .9) player.vy = 0;
      player.u = clamp(player.u, .07, .93); player.v = clamp(player.v, .48, .9);
      player.thrust = dy < -.12 ? Math.min(1, player.thrust + dt * 3) : Math.max(0, player.thrust - dt * .5);
    } else {
      player.u += dx * .58 * dt; // unbounded steering keeps scrolling continuously in either direction
      player.thrust = dy < -.12 ? Math.min(1, player.thrust + dt * 2.5) : Math.max(0, player.thrust - dt * .5);
    }
    travelSpeed = player.cruise / .2;
    advanceStars(dt);
    shotTimer = Math.max(0, shotTimer - dt); empTimer = Math.max(0, empTimer - dt); fireFlash = Math.max(0, fireFlash - dt);
    if (firing && shotTimer <= 0) { fire(); shotTimer = WEAPONS[weapon].cooldown }
    spawnAsteroid -= dt; if (spawnAsteroid <= 0 && asteroids.length < 12) { spawnRock(); spawnAsteroid = Math.max(.42, 1.1 - wave * .035) }
    spawnSaucer -= dt; if (spawnSaucer <= 0 && saucers.length < 3) { spawnShip(); spawnSaucer = rnd(3.5, 6) }
    for (const a of asteroids) { a.z += a.speed * dt * travelSpeed; a.hit = Math.max(0, a.hit - dt) }
    for (const s of saucers) {
      if (s.retreat) s.z = Math.max(0, s.z - dt * (.48 + Math.min(travelSpeed, 3) * .08));
      else s.z = Math.min(1.1, s.z + s.speed * dt * travelSpeed);
      s.u += s.vx * dt * (1 + s.z * .7) + Math.sin(now * .001 + s.phase) * dt * .08;
      if (s.u < .05 || s.u > .95) s.vx *= -1; s.u = clamp(s.u, .05, .95); s.fire -= dt; s.emp = Math.max(0, s.emp - dt);
      if (!s.retreat && s.fire <= 0 && s.emp <= 0) {
        const sv = .12 + s.z * .56, targetU = view === 'cockpit' ? wrap01(player.u) : player.u, targetV = view === 'cockpit' ? .84 : player.v, du = targetU - s.u, dv = targetV - sv, mag = Math.hypot(du, dv) || 1;
        enemyShots.push({ u: s.u, v: sv, z: s.z, du: du / mag * .36, dv: dv / mag * .36, speed: .85 }); s.retreat = true;
      }
    }
    for (const b of shots) {
      if (b.aimed) { b.u += b.du * b.speed * dt; b.v += b.dv * b.speed * dt; b.z = Math.max(.1, b.z - b.speed * dt * 1.15) }
      else { b.v -= b.speed * dt; b.z = clamp(.12 + b.v * 1.18, .1, 1.1) }
    }
    for (const b of enemyShots) { b.u += b.du * dt * travelSpeed; b.v += b.dv * dt * travelSpeed; b.z = Math.min(1.8, b.z + b.speed * dt * travelSpeed) }
    for (const p of particles) { p.u += p.du * dt; p.v += p.dv * dt; p.life -= dt }
    particles = particles.filter(p => p.life > 0);
    for (const b of shots) {
      const bScreenU = b.screenLocked ? b.u : screenU(b.u);
      for (const a of asteroids) if (a.hp > 0 && Math.abs(bScreenU - screenU(a.u)) < .035 + a.z * .045 && Math.abs(b.v - (.06 + a.z * .82)) < .035 + a.z * .045) {
        a.hp -= b.damage; a.hit = .12; b.v = -1; if (a.hp <= 0) { score += 100; addBurst(a.u, .06 + a.z * .82, '#ffcb74', 10) } break;
      }
      for (const s of saucers) if (s.hp > 0 && Math.abs(bScreenU - screenU(s.u)) < .055 + s.z * .035 && Math.abs(b.v - (.12 + s.z * .5)) < .055 + s.z * .035) {
        s.hp -= b.damage; b.v = -1; if (s.hp <= 0) { score += 1000; addSaucerExplosion(s.u, .12 + s.z * .5) } break;
      }
      if (b.v >= 0) for (const missile of enemyShots) {
        if (Math.abs(bScreenU - screenU(missile.u)) < .018 + missile.z * .018 && Math.abs(b.v - missile.v) < .018 + missile.z * .018) {
          addMissileExplosion(missile.u, missile.v); missile.v = 2; b.v = -1; break;
        }
      }
    }
    while (extraShipsEarned < EXTRA_SHIP_SCORES.length && score >= EXTRA_SHIP_SCORES[extraShipsEarned]) {
      lives++; extraShipsEarned++; bonusShipTimer = 2.2;
    }
    asteroids = asteroids.filter(a => a.hp > 0 && a.z < 1.38);
    saucers = saucers.filter(s => s.hp > 0 && (s.retreat ? s.z > .015 : s.z < 1.15));
    shots = shots.filter(b => b.v > -.1 && b.v < 1.15 && b.u > -.1 && b.u < 1.1); enemyShots = enemyShots.filter(b => b.v < 1.38 && b.u > -.1 && b.u < 1.1);
    const targetU = view === 'cockpit' ? .5 : player.u, targetV = view === 'cockpit' ? .84 : player.v;
    for (const a of asteroids) if (a.z > .82 && Math.abs(screenU(a.u) - targetU) < .055 + a.z * .035 && Math.abs((.06 + a.z * .82) - targetV) < .075) { a.hp = 0; loseLife(); break }
    for (const b of enemyShots) if (Math.hypot(screenU(b.u) - targetU, b.v - targetV) < .045 + b.z * .02) { b.v = 2; loseLife(); break }
    if (score >= wave * 1200) wave++;
    saveTimer += dt; if (saveTimer > 4) { save(); saveTimer = 0 }
  }
  function loseLife() {
    lives--; hitTimer = .85; addBurst(player.u, player.v, '#8beaff', 18);
    if (view === 'cockpit') { player.u = .5; player.v = .82 }
    else { player.vx = 0; player.vy = 0 }
    if (lives <= 0) { screen = 'gameover'; gameoverTime = performance.now() / 1000; save(); saved = { version: 1, score, lives: 3, wave, view, weapon }; try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)) } catch { } }
  }
  function draw(c, sg, W, OP, sep = 34) {
    if (!active || !layout) layout = { W, OP, sep };
    else layout = { W, OP, sep };
    drawBackground(c, sg, W, OP, sep);
    const B = bounds(OP), scale = clamp(W / 900, .72, 1), tick = visualNow() / 1000;
    if (screen === 'welcome') { drawWelcome(c, sg, B, scale, controls(OP, W)); return }
    const hudY = OP.y + 160;
    text(c, `SCORE  ${String(score).padStart(6, '0')}`, OP.x + OP.w / 2, hudY, 18 * scale, '#d7efff');
    text(c, `WAVE ${wave}   SHIPS ${lives}`, OP.x + 18, hudY + 26 * scale, 14 * scale, '#ffcfb8', 'left');
    const nextShipScore = EXTRA_SHIP_SCORES[extraShipsEarned];
    if (nextShipScore) text(c, `NEXT SHIP ${nextShipScore.toLocaleString()}`, OP.x + 18, hudY + 45 * scale, 10 * scale, '#ffe37a', 'left');
    const warp = player.cruise / .2, maxWarp = player.cruise >= 2.5;
    text(c, `WARP ${warp.toFixed(1)}`, OP.x + OP.w - 18, hudY + 26 * scale, 14 * scale, maxWarp ? '#ffd36a' : '#d7efff', 'right');
    if (maxWarp) text(c, 'MAX WARP!', OP.x + OP.w - 18, hudY + 44 * scale, 10 * scale, '#ffd36a', 'right', 800);
    if (bonusShipTimer > 0) text(c, 'NEW SHIP!', OP.x + OP.w / 2, hudY + 48 * scale, 13 * scale, '#ffe37a', 'center', 800);
    const ctl = controls(OP, W);
    for (const a of asteroids) {
      const z = a.z, x = OP.x + screenU(a.u) * OP.w + shift(z, sg, sep), y = OP.y + OP.h * (.06 + z * .82), r = a.size * (.28 + Math.pow(z, 1.55) * 2.85) * scale;
      drawAsteroid(c, a, x, y, r, tick);
    }
    for (const s of saucers) {
      const z = s.z, x = OP.x + screenU(s.u) * OP.w + shift(z, sg, sep), y = OP.y + OP.h * (.1 + z * .53), r = (8 + Math.pow(z, 1.35) * 44) * scale;
      drawSaucer(c, s, x, y, r, tick);
      if (s.emp > 0) { c.strokeStyle = 'rgba(190,140,255,.75)'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r * 1.8 + Math.sin(tick * 8) * 4, 0, Math.PI * 2); c.stroke() }
    }
    for (const b of shots) {
      const z = b.z, x = OP.x + (b.screenLocked ? b.u : screenU(b.u)) * OP.w + shift(z, sg, sep), y = OP.y + b.v * OP.h;
      const r = (b.rocket ? 8 : 5) * (.35 + z * .9) * scale, dx = b.aimed ? b.du : 0, dy = b.aimed ? b.dv : -1;
      c.strokeStyle = b.color; c.lineWidth = Math.max(1.2, r * .38); c.shadowColor = b.color; c.shadowBlur = r * 1.8; c.beginPath(); c.moveTo(x - dx * r * 1.8, y - dy * r * 1.8); c.lineTo(x, y); c.stroke();
      circle(c, x, y, r, b.color, 'rgba(255,255,255,.85)', Math.max(1, r * .12)); c.shadowBlur = 0;
    }
    for (const b of enemyShots) { const z = b.z, x = OP.x + screenU(b.u) * OP.w + shift(z, sg, sep), y = OP.y + b.v * OP.h, r = (3 + z * 8.5) * scale; drawMissileOrb(c, x, y, r, z) }
    for (const p of particles) { const x = OP.x + screenU(p.u) * OP.w + shift(.75, sg, sep), y = OP.y + p.v * OP.h; c.globalAlpha = clamp(p.life / p.max, 0, 1); circle(c, x, y, (p.size || 3) * scale, p.color); c.globalAlpha = 1 }

    const shipDepth = clamp(1.12 - (.82 - player.v) * 1.15, .58, 1.12);
    const px = OP.x + player.u * OP.w + shift(view === 'flight' ? shipDepth : 1.22, sg, sep), py = OP.y + (view === 'cockpit' ? .78 : player.v) * OP.h;
    if (view === 'flight') drawShip(c, px, py, 43 * scale * (.72 + shipDepth * .43), player.thrust, clamp(player.vx * .42, -.42, .42));
    else drawCockpit(c, OP, sg, sep, scale, aim);
    button(c, ctl.flight, 'F · FLIGHT', view === 'flight', 11 * scale);
    button(c, ctl.cockpit, 'C · COCKPIT', view === 'cockpit', 11 * scale);
    drawPlayControls(c, OP, W, scale);
    button(c, ctl.leave, 'EXIT', false, 12 * scale);
    button(c, ctl.pause, screen === 'paused' ? 'RESUME' : 'PAUSE', false, 12 * scale);
    if (screen === 'paused') drawPause(c, B, scale);
    if (screen === 'gameover') drawGameOver(c, B, scale);
  }
  function drawForeground(c, sg, W, OP, sep = 34) {
    if (!active || screen !== 'play') return;
    const scale = clamp(W / 900, .72, 1), tick = performance.now() / 1000, edgeY = OP.y + OP.h;
    for (const a of asteroids) {
      if (a.z < 1.08) continue;
      const progress = clamp((a.z - 1.08) / .3, 0, 1), depth = 1.12 + progress * .38;
      const x = OP.x + screenU(a.u) * OP.w + shift(depth, sg, sep * (1.75 + progress * .25));
      const y = edgeY + (a.z - 1.08) * OP.h * .68;
      const r = a.size * (.28 + Math.pow(a.z, 1.55) * 2.85) * scale * (1 + progress * .24);
      c.save(); c.shadowColor = 'rgba(139,205,255,.85)'; c.shadowBlur = 10 + progress * 18; drawAsteroid(c, a, x, y, r, tick); c.restore();
    }
    for (const b of enemyShots) {
      if (b.v < 1.02) continue;
      const progress = clamp((b.v - 1.02) / .36, 0, 1), depth = 1.12 + progress * .38;
      const x = OP.x + screenU(b.u) * OP.w + shift(depth, sg, sep * (1.75 + progress * .25));
      const y = edgeY + (b.v - 1.02) * OP.h * .58, r = (3 + b.z * 8.5) * scale * (1 + progress * .45);
      drawMissileOrb(c, x, y, r, b.z + progress);
    }
  }
  function drawCockpit(c, OP, sg, sep, scale, target) {
    const cx = OP.x + OP.w / 2 + shift(1.22, sg, sep), cy = OP.y + OP.h * .78;
    const size = Math.min(OP.w * .44, 240) * scale;
    // The same swept-wing, three-engine craft fills the near foreground like the reference ship.
    drawShip(c, cx, cy, size, player.thrust, cockpitTilt, .5);
    const px=OP.x+target.u*OP.w+shift(.08,sg,sep), py=OP.y+target.v*OP.h, reticle=7*scale;
    c.strokeStyle='rgba(153,232,255,.72)'; c.lineWidth=1.2*scale; c.beginPath(); c.arc(px,py,reticle,0,Math.PI*2); c.moveTo(px-reticle*1.8,py); c.lineTo(px-reticle*.8,py); c.moveTo(px+reticle*.8,py); c.lineTo(px+reticle*1.8,py); c.moveTo(px,py-reticle*1.8); c.lineTo(px,py-reticle*.8); c.moveTo(px,py+reticle*.8); c.lineTo(px,py+reticle*1.8); c.stroke();
  }
  function drawPlayControls(c, OP, W, scale) {
    const ctl = controls(OP, W), s = ctl.stick;
    circle(c, s.x, s.y, s.r, 'rgba(14,27,45,.64)', 'rgba(205,232,255,.72)', 3);
    circle(c, s.x, s.y, s.r * .63, null, 'rgba(205,232,255,.3)', 2);
    const vector = joystick || controlVector, jx = vector.x * s.r * .48, jy = vector.y * s.r * .48;
    circle(c, s.x + jx, s.y + jy, s.r * .34, 'rgba(107,199,238,.78)', '#e1f7ff', 2);
    circle(c, ctl.fire.x, ctl.fire.y, ctl.fire.r, rapidFire ? '#8c38d6' : firing || fireFlash > 0 ? 'rgba(255,99,86,.96)' : 'rgba(171,54,64,.72)', rapidFire ? '#efccff' : '#ffe2d6', 3);
    text(c, rapidFire ? 'RAPID' : 'FIRE', ctl.fire.x, ctl.fire.y, 13 * scale, '#fff', 'center', 800);
  }
  function drawWelcome(c, sg, B, scale, ctl) {
    const sweep = (Math.sin(performance.now() * .0013) + 1) / 2, compact = B.h < 560;
    button(c, ctl.leave, '×', false, 20 * scale);
    rounded(c, B.x + B.w * .06, B.y + B.h * .16, B.w * .88, B.h * .68, 22, 'rgba(6,14,29,.86)', 'rgba(151,210,255,.8)');
    const art = { x: B.x + B.w * .07, y: B.y + B.h * .17, w: B.w * .86, h: B.h * (compact ? .14 : .21) };
    c.save(); c.beginPath(); c.roundRect(art.x, art.y, art.w, art.h, 14 * scale); c.clip();
    if (titleImage.complete && titleImage.naturalWidth) {
      const cover = Math.max(art.w / titleImage.naturalWidth, art.h / titleImage.naturalHeight), dw = titleImage.naturalWidth * cover, dh = titleImage.naturalHeight * cover;
      c.drawImage(titleImage, art.x + (art.w - dw) / 2, art.y + (art.h - dh) / 2, dw, dh);
    } else { c.fillStyle = '#071225'; c.fillRect(art.x, art.y, art.w, art.h) }
    c.fillStyle = 'rgba(3,9,20,.22)'; c.fillRect(art.x, art.y, art.w, art.h);
    const shade = c.createLinearGradient(0, art.y, 0, art.y + art.h); shade.addColorStop(0, 'rgba(3,9,20,.08)'); shade.addColorStop(1, 'rgba(3,9,20,.55)'); c.fillStyle = shade; c.fillRect(art.x, art.y, art.w, art.h);
    c.restore();
    c.save(); c.globalAlpha = .88; c.strokeStyle = `rgba(98,221,255,${.25 + sweep * .5})`; c.lineWidth = 2 * scale;
    c.beginPath(); c.ellipse(B.x + B.w / 2, art.y + art.h * .12, B.w * (.24 + sweep * .035), B.h * .025, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.restore();
    c.save(); c.shadowColor = '#55dfff'; c.shadowBlur = 15 * scale;
    text(c, 'SPACE COCKPIT', B.x + B.w / 2, B.y + B.h * (compact ? .34 : .405), Math.min(36, 31 * scale), '#bcecff', 'center', 800);
    c.restore();
    text(c, 'ASTEROIDS  ·  SAUCER ATTACK', B.x + B.w / 2, B.y + B.h * (compact ? .385 : .45), 13 * scale, '#d8d7ed');
    const gap = 10, w = (B.w * .7 - gap) / 2, h = (compact ? 34 : 42) * scale, x = B.x + B.w * .15, y = B.y + B.h * (compact ? .42 : .49);
    button(c, viewBox(0, x, y, w, h), 'FLIGHT', view === 'flight', 14 * scale);
    button(c, viewBox(1, x + w + gap, y, w, h), 'COCKPIT', view === 'cockpit', 14 * scale);
    const big = { x: B.x + B.w * .17, y: y + h + (compact ? 8 : 14), w: B.w * .66, h: (compact ? 40 : 48) * scale };
    button(c, big, 'NEW GAME', true, 17 * scale);
    const cont = { x: big.x, y: big.y + big.h + (compact ? 6 : 9), w: big.w, h: (compact ? 34 : 42) * scale };
    button(c, cont, hasContinue() ? 'CONTINUE' : 'NO SAVED RUN', false, 16 * scale);
    if (hasContinue()) text(c, `Saved run · Wave ${saved.wave} · Score ${saved.score}`, B.x + B.w / 2, cont.y + cont.h + 20, 11 * scale, '#b9cce3');
    else {
      text(c, 'Move: stick / phone tilt / WASD · Double-tap FIRE = RAPID', B.x + B.w / 2, cont.y + cont.h + 15, 10 * scale, '#b9cce3');
      text(c, 'WASD / arrows move · Space fire · P pause · Esc exit', B.x + B.w / 2, cont.y + cont.h + 32, 10 * scale, '#b9cce3');
    }
  }
  function viewBox(index, x, y, w, h) { return { id: index === 0 ? 'view-flight' : 'view-cockpit', x, y, w, h } }
  function drawPause(c, B, scale) {
    rounded(c, B.x + B.w * .2, B.y + B.h * .34, B.w * .6, B.h * .32, 18, 'rgba(5,10,22,.88)', '#b7d9f0');
    text(c, 'PAUSED', B.x + B.w / 2, B.y + B.h * .43, 25 * scale, '#fff');
    button(c, { id: 'resume', x: B.x + B.w * .29, y: B.y + B.h * .5, w: B.w * .42, h: 42 * scale }, 'RESUME', true, 16 * scale);
  }
  function drawGameOver(c, B, scale) {
    rounded(c, B.x + B.w * .16, B.y + B.h * .34, B.w * .68, B.h * .32, 18, 'rgba(5,10,22,.9)', '#ffb6a2');
    text(c, 'SHIP LOST', B.x + B.w / 2, B.y + B.h * .43, 24 * scale, '#ffc3b1');
    text(c, `FINAL SCORE  ${score}`, B.x + B.w / 2, B.y + B.h * .50, 15 * scale, '#fff');
    button(c, { id: 'restart', x: B.x + B.w * .29, y: B.y + B.h * .55, w: B.w * .42, h: 40 * scale }, 'NEW GAME', true, 15 * scale);
  }
  function hitBox(x, y, b) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h }
  function startFirePointer(pointerId) {
    firePointers.add(pointerId); firing = true; fireFlash = .14;
    if (shotTimer <= 0) { fire(); shotTimer = WEAPONS[weapon].cooldown }
  }
  function handleAction(x, y) {
    if (!layout) return false;
    const { W, OP } = layout, B = bounds(OP), ctl = controls(OP, W);
    if (screen === 'welcome') {
      if (hitBox(x, y, ctl.leave)) { exit(); return true }
      const gap = 10, w = (B.w * .7 - gap) / 2, h = 42 * clamp(W / 900, .72, 1), bx = B.x + B.w * .15, by = B.y + B.h * .41;
      if (x >= bx && x <= bx + w && y >= by && y <= by + h) { view = 'flight'; return true }
      if (x >= bx + w + gap && x <= bx + B.w * .7 && y >= by && y <= by + h) { view = 'cockpit'; return true }
      const big = { x: B.x + B.w * .17, y: by + h + 14, w: B.w * .66, h: 48 * clamp(W / 900, .72, 1) };
      const cont = { x: big.x, y: big.y + big.h + 9, w: big.w, h: 42 * clamp(W / 900, .72, 1) };
      if (hitBox(x, y, big)) { begin(true); return true }
      if (hitBox(x, y, cont) && hasContinue()) { begin(false); return true }
      return true;
    }
    if (hitBox(x, y, ctl.leave)) { exit(); return true }
    if ((screen === 'play' || screen === 'paused') && hitBox(x, y, ctl.flight)) { view = 'flight'; player.u = .5; player.v = .82; player.vx = player.vy = 0; return true }
    if ((screen === 'play' || screen === 'paused') && hitBox(x, y, ctl.cockpit)) { view = 'cockpit'; player.u = .5; aim = { u: .5, v: .43 }; return true }
    if ((screen === 'play' || screen === 'paused') && hitBox(x, y, ctl.pause)) { togglePause(); return true }
    if (screen === 'paused') {
      const resume = { x: B.x + B.w * .29, y: B.y + B.h * .5, w: B.w * .42, h: 42 * clamp(W / 900, .72, 1) };
      if (hitBox(x, y, resume)) togglePause(); return true;
    }
    if (screen === 'gameover') {
      const restart = { x: B.x + B.w * .29, y: B.y + B.h * .55, w: B.w * .42, h: 40 * clamp(W / 900, .72, 1) };
      if (hitBox(x, y, restart)) begin(true); return true;
    }
    return false;
  }
  function pointerDown(x, y, W, OP, sep, pointerId = 0, pointerType = 'mouse') {
    layout = { W, OP, sep };
    if (handleAction(x, y)) return true;
    if (screen === 'play') {
      const ctl = controls(OP, W);
      if (Math.hypot(x - ctl.stick.x, y - ctl.stick.y) <= ctl.stick.r * 1.35) { joystickPointer = pointerId; joystick = { x: 0, y: 0 }; return true }
      if (Math.hypot(x - ctl.fire.x, y - ctl.fire.y) <= ctl.fire.r * 1.4) {
        const touchCockpit = view === 'cockpit' && pointerType !== 'mouse';
        if (rapidFire) {
          if (touchCockpit) { rapidTapPointer = pointerId; rapidTapOrigin = { x, y }; fireAimPointer = pointerId; updateTouchAim(x, y, OP, W) }
          else { rapidFire = false; lastFireTap = 0; fireFlash = .14 }
          return true;
        }
        const now = performance.now(), isDoubleTap = lastFireTap > 0 && now - lastFireTap < 380;
        if (isDoubleTap) { rapidFire = true; firing = true; fireFlash = .14; lastFireTap = 0 }
        else { startFirePointer(pointerId); lastFireTap = now }
        if (touchCockpit) { fireAimPointer = pointerId; updateTouchAim(x, y, OP, W) }
        return true;
      }
      if (view === 'cockpit') {
        aim = { u: clamp((x - OP.x) / OP.w, .04, .96), v: clamp((y - OP.y) / OP.h, .12, .78) };
        if (pointerType === 'mouse') cockpitTiltTarget = clamp((aim.u - .5) * .9, -.45, .45);
        if (pointerType === 'mouse') startFirePointer(pointerId);
        return true;
      }
      startFirePointer(pointerId); return true;
    }
    return true;
  }
  function pointerMove(x, y, pointerId = 0, pointerType = 'mouse') {
    if (pointerId === rapidTapPointer && rapidTapOrigin && Math.hypot(x - rapidTapOrigin.x, y - rapidTapOrigin.y) > 10) { rapidTapPointer = null; rapidTapOrigin = null }
    if (active && screen === 'play' && view === 'cockpit' && pointerId === fireAimPointer && layout) updateTouchAim(x, y, layout.OP, layout.W);
    if (active && screen === 'play' && view === 'cockpit' && pointerType === 'mouse' && layout) {
      const { OP, W } = layout, ctl = controls(OP, W);
      const onControl = hitBox(x, y, ctl.flight) || hitBox(x, y, ctl.cockpit) || hitBox(x, y, ctl.pause) || hitBox(x, y, ctl.leave) || Math.hypot(x - ctl.fire.x, y - ctl.fire.y) < ctl.fire.r * 1.4;
      if (!onControl && x >= OP.x && x <= OP.x + OP.w && y >= OP.y && y <= OP.y + OP.h) {
        aim = { u: clamp((x - OP.x) / OP.w, .04, .96), v: clamp((y - OP.y) / OP.h, .12, .78) };
        cockpitTiltTarget = clamp((aim.u - .5) * .9, -.45, .45);
      }
    }
    if (pointerId !== joystickPointer || !layout) return;
    const s = controls(layout.OP, layout.W).stick, dx = x - s.x, dy = y - s.y, mag = Math.hypot(dx, dy) || 1, lim = s.r * .72;
    joystick = { x: clamp(dx / lim, -1, 1), y: clamp(dy / lim, -1, 1) };
  }
  function updateTouchAim(x, y, OP, W) {
    const fireControl = controls(OP, W).fire, dx = x - fireControl.x, dy = y - fireControl.y;
    aim = { u: clamp(.5 + dx / fireControl.r * .48, .04, .96), v: clamp(.45 + dy / fireControl.r * .34, .12, .78) };
  }
  function pointerUp(pointerId = 0) {
    if (pointerId === joystickPointer) { joystickPointer = null; joystick = null; if (view === 'cockpit') cockpitTiltTarget = 0 }
    if (pointerId === fireAimPointer) fireAimPointer = null;
    if (pointerId === rapidTapPointer) { rapidFire = false; lastFireTap = 0; rapidTapPointer = null; rapidTapOrigin = null }
    firePointers.delete(pointerId); firing = firePointers.size > 0 || fireKey || rapidFire;
  }
  function keyDown(key) {
    if (!active) return false;
    if (key === 'r' || key === 'R' || key === 'F5') { window.location.reload(); return true }
    if (key === 'Escape') { if (screen === 'play' || screen === 'paused') togglePause(); else exit(); return true }
    if (key === ' ' || key === 'Enter') { if (screen === 'welcome') begin(true); else if (screen === 'play' && key === ' ') { fireKey = true; firing = true; fireFlash = .14; if (shotTimer <= 0) { fire(); shotTimer = WEAPONS[weapon].cooldown } } else if (screen === 'paused') togglePause(); return true }
    if (key === 'p' || key === 'P') { togglePause(); return true }
    if (key === 'c' || key === 'C') { view = 'cockpit'; player.u = .5; aim = { u: .5, v: .43 }; return true }
    if (key === 'f' || key === 'F') { view = 'flight'; player.u = .5; player.v = .82; player.vx = player.vy = 0; return true }
    if (screen === 'play') held.add(key.length === 1 ? key.toLowerCase() : key);
    return screen !== 'welcome';
  }
  function keyUp(key) {
    held.delete(key.length === 1 ? key.toLowerCase() : key);
    if (view === 'cockpit' && ['a', 'A', 'd', 'D', 'ArrowLeft', 'ArrowRight'].includes(key) && joystickPointer === null) cockpitTiltTarget = 0;
    if (key === ' ') { fireKey = false; firing = firePointers.size > 0 || rapidFire }
  }
  function setPhoneTilt(x, y, enabled = true) {
    phoneTilt.enabled = enabled;
    if (!enabled) { phoneTilt.x = phoneTilt.y = 0; if (view === 'cockpit') cockpitTiltTarget = 0; return }
    phoneTilt.x += (clamp(x, -1, 1) - phoneTilt.x) * .22;
    phoneTilt.y += (clamp(y, -1, 1) - phoneTilt.y) * .22;
  }
  window.SpaceCockpit = { isActive: () => active, enter, exit, update, draw, drawForeground, pointerDown, pointerMove, pointerUp, keyDown, keyUp, setPhoneTilt, getScreen: () => screen };
})();
