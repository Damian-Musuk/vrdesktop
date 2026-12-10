(() => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const colors = ['#ffe34d', '#48b9ef', '#ff5e65', '#6ee38a', '#c685ff', '#ff9e43', '#46e0d0', '#f26bb4'];

  let active = false, phase = 'title', clock = 0, goTime = 0, roadTravel = 0, steer = 0, speed = 0,
    playerLane = 0, turbo = 1, damage = 0, flash = 0, mountainSway = 0,
    raceProgress = -0.012, racePosition = 1, winner = 0, layout = null;

  const keys = new Set(), cars = [], rivals = [], held = new Map();

  const shift = (z, sg, sep) => ((0.5 - z) * sg * sep * 1.22);

  function enter() { active = true; phase = 'title'; clock = 0; keys.clear(); held.clear(); }
  function exit() { active = false; keys.clear(); held.clear(); }

  function reset() {
    clock = 0; goTime = 0; roadTravel = 0; steer = 0; speed = 0; playerLane = 0;
    turbo = 1; damage = 0; flash = 0; mountainSway = 0; raceProgress = -0.012;
    racePosition = 1; winner = 0; cars.length = 0; rivals.length = 0;

    for (let i = 0; i < 7; i++) {
      cars.push({ z: 0.12 + i * 0.115, lane: [-0.58, 0.05, 0.58][i % 3], color: colors[i + 1], hit: false, cruise: 0.055 + Math.random() * 0.08 });
    }
    for (let i = 0; i < 7; i++) {
      rivals.push({
        number: i + 2, progress: -0.035 - i * 0.012, lane: (i % 3) - 1, targetLane: (i % 3) - 1,
        pace: 0.030 + (i % 4) * 0.0014, boost: 0.7, boosting: false, boostTime: 0,
        cooldown: 2 + i * 0.73, phase: i * 1.71
      });
    }
    phase = 'lights';
  }

  function depth(z) { return (Math.exp(3.2 * clamp(z, 0, 1)) - 1) / (Math.exp(3.2) - 1); }

  // Figure-8 curve that matches the mini-map
  function curveAt(z) {
    const t = (roadTravel * 0.9 + z * 1.6) % (Math.PI * 2);
    return Math.sin(t) * 0.34 + Math.sin(t * 2) * 0.19;
  }

  function hillAt() { return Math.sin(roadTravel * 0.065) * 0.055 + Math.sin(roadTravel * 0.023 + 1) * 0.025; }

  function participants() {
    return [{ number: 1, progress: raceProgress, lane: clamp(Math.round(playerLane * 1.4), -1, 1) },
    ...rivals.map(a => ({ number: a.number, progress: a.progress, lane: Math.round(a.lane) }))];
  }

  function crossing(progress) {
    const phase = ((progress % 1) + 1) % 1;
    const nearStart = Math.min(phase, 1 - phase);
    const nearHalf = Math.abs(phase - 0.5);
    return nearStart < nearHalf ? { id: 0, distance: nearStart } : { id: 1, distance: nearHalf };
  }

  function update(dt) {
    if (!active) return;
    dt = Math.min(dt, 0.05);
    clock += dt;
    if (phase === 'lights') { if (clock > 4.2) { phase = 'race'; goTime = clock; } return; }
    if (phase !== 'race') return;

    const accel = keys.has('accel'), brake = keys.has('brake'), boost = keys.has('turbo') && turbo > 0;
    const max = boost ? 1.35 : 1;
    speed = clamp(speed + (accel ? 1.15 : -0.19) * dt - (brake ? 1.9 * dt : 0), 0, max);
    if (boost) { turbo = Math.max(0, turbo - dt * 0.34); speed = Math.min(max, speed + dt * 0.75); }
    else turbo = Math.min(1, turbo + dt * 0.045);

    steer += (Number(keys.has('left')) - Number(keys.has('right')) - steer) * Math.min(1, dt * 8);
    playerLane = clamp(playerLane - steer * dt * (0.45 + speed * 0.72), -0.72, 0.72);
    roadTravel += speed * dt * 0.12;

    const oldPlayer = raceProgress;
    raceProgress += speed * 0.034 * dt;

    let field = participants();
    for (const ai of rivals) {
      const currentLane = Math.round(ai.lane);
      const blocked = field.some(p => p.number !== ai.number && p.lane === currentLane && Math.abs(p.progress - ai.progress) < 0.052);
      if (blocked) {
        const open = [-1, 0, 1].filter(l => l !== currentLane && field.every(p => p.number === ai.number || p.lane !== l || Math.abs(p.progress - ai.progress) >= 0.065));
        if (open.length) ai.targetLane = open[(ai.number + Math.floor(clock * 1.6)) % open.length];
      } else if (currentLane !== 0 && field.every(p => p.number === ai.number || p.lane !== 0 || Math.abs(p.progress - ai.progress) >= 0.065)) {
        ai.targetLane = 0;
      }
      ai.lane += (ai.targetLane - ai.lane) * Math.min(1, dt * 2.2);
      ai.cooldown -= dt;
      if (!ai.boosting && ai.cooldown <= 0 && ai.boost > 0.12) {
        ai.boosting = true; ai.boostTime = 1.1 + (Math.sin(ai.phase) * 0.5 + 0.5) * 1.3;
      }
      let pace = ai.pace;
      if (ai.boosting) {
        pace += 0.014; ai.boost = Math.max(0, ai.boost - dt * 0.42); ai.boostTime -= dt;
        if (ai.boostTime <= 0 || ai.boost <= 0) { ai.boosting = false; ai.cooldown = 3.5 + (Math.sin(ai.phase + clock) * 0.5 + 0.5) * 4; }
      } else ai.boost = Math.min(0.7, ai.boost + dt * 0.045);
      if (blocked && Math.round(ai.targetLane) === currentLane) pace *= 0.68;
      ai.progress += pace * (1 + Math.sin(clock * 0.31 + ai.phase) * 0.035) * dt;
      field = participants();
    }

    const playerCross = crossing(raceProgress), wasCross = crossing(oldPlayer);
    if (playerCross.distance < 0.014 && (wasCross.id === playerCross.id || wasCross.distance < 0.014)) {
      const crash = participants().some(p => p.number !== 1 && Math.abs(p.lane - participants()[0].lane) <= 1 &&
        crossing(p.progress).id !== playerCross.id && crossing(p.progress).distance < 0.014);
      if (crash) { speed = 0; phase = 'crash'; keys.clear(); held.clear(); return; }
    }

    const standings = participants().sort((a, b) => b.progress - a.progress);
    racePosition = standings.findIndex(r => r.number === 1) + 1;

    for (const car of cars) {
      car.z -= dt * car.cruise; car.hit = false;
      if (car.z < -0.04) {
        car.z = 1.08 + Math.random() * 0.12;
        car.lane = [-0.58, 0.05, 0.58][Math.random() * 3 | 0];
        car.cruise = 0.055 + Math.random() * 0.08;
      }
    }

    if (flash > 0) flash -= dt;
    for (const car of cars) {
      if (car.z > 0.88 && car.z < 0.99 && Math.abs(car.lane - playerLane) < 0.22 && !car.hit) {
        speed *= 0.45; damage = Math.min(1, damage + 0.35); flash = 0.45; car.hit = true; car.z = -0.15;
      }
    }
    damage = Math.max(0, damage - dt * 0.012);

    const finisher = participants().filter(r => r.progress >= 3).sort((a, b) => a.progress - b.progress)[0];
    if (finisher) { winner = finisher.number; phase = 'finished'; keys.clear(); held.clear(); }

    mountainSway += (-curveAt(0.85) * 1.1 - mountainSway) * (1 - Math.exp(-dt * 1.4));
  }

  function poly(c, p, color) {
    c.beginPath(); c.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
    c.closePath(); c.fillStyle = color; c.fill();
  }

  function car(c, x, y, w, h, color, player = false, bank = 0) {
    c.save(); c.translate(x, y); c.rotate(bank * 0.13);
    c.fillStyle = 'rgba(0,0,0,.36)'; c.fillRect(-w * 0.56, h * 0.65, w * 1.12, h * 0.2);
    c.fillStyle = '#171a23';
    c.fillRect(-w * 0.48, h * 0.38, w * 0.18, h * 0.35);
    c.fillRect(w * 0.3, h * 0.38, w * 0.18, h * 0.35);
    poly(c, [[-w * 0.5, h * 0.3], [-w * 0.43, -h * 0.09], [-w * 0.24, -h * 0.32], [w * 0.2, -h * 0.32], [w * 0.43, -h * 0.06], [w * 0.52, h * 0.3], [w * 0.43, h * 0.54], [-w * 0.43, h * 0.54]], color);
    poly(c, [[-w * 0.29, -h * 0.08], [-w * 0.16, -h * 0.26], [w * 0.16, -h * 0.26], [w * 0.3, -h * 0.07]], '#94c8d1');
    c.fillStyle = player ? '#f7d64c' : '#ff786a';
    c.fillRect(-w * 0.39, h * 0.28, w * 0.16, h * 0.12);
    c.fillRect(w * 0.23, h * 0.28, w * 0.16, h * 0.12);
    if (player) {
      c.fillStyle = '#f6d54b'; c.fillRect(-w * 0.11, -h * 0.31, w * 0.22, h * 0.83);
      c.fillStyle = '#283042'; c.fillRect(-w * 0.26, h * 0.46, w * 0.52, h * 0.08);
    }
    c.restore();
  }

  function draw(c, sg, W, OP, sep = 34) {
    layout = { OP, W, sep };
    const { x, y, w, h } = OP, H = y + h, hor = y + h * (0.35 + hillAt()), mid = x + w * 0.5;

    let sky = c.createLinearGradient(0, y, 0, hor);
    sky.addColorStop(0, '#168de1'); sky.addColorStop(1, '#f3ba83');
    c.fillStyle = sky; c.fillRect(x, y, w, hor - y);

    const roadTop = hor + h * 0.15, groundY = hor + h * 0.13;
    c.fillStyle = '#b9d649'; c.fillRect(x, hor, w, h * 0.36);
    c.fillStyle = '#79aa32'; c.fillRect(x, groundY + h * 0.18, w, H - groundY - h * 0.18);

    for (let r = 0; r < 3; r++) {
      const z = 0.035 + r * 0.04, dy = shift(z, sg, sep) + mountainSway * w * 0.42 * (1 - z), ridgeY = roadTop + r * h * 0.008;
      c.save(); c.translate(dy, 0); c.fillStyle = ['#a8459a', '#ca5b92', '#d88c80'][r];
      c.beginPath(); c.moveTo(x, ridgeY);
      for (let i = 0; i <= 16; i++) c.lineTo(x + w * i / 16, ridgeY - h * (0.035 + Math.sin(i * 2.4 + r) * 0.012));
      c.lineTo(x + w, ridgeY + h * 0.035); c.fill(); c.restore();
    }

    const roadBottom = H, topHalf = w * 0.035, bottomHalf = w * 0.47;
    const edge = (z, side) => mid + curveAt(z) * w * 0.55 + shift(depth(z), sg, sep) + (side < 0 ? -1 : 1) * (topHalf + (bottomHalf - topHalf) * depth(z));

    for (let i = 0; i < 26; i++) {
      const z = ((i / 26 + roadTravel * 0.65) % 1), z2 = Math.min(1, z + 0.014), pz = depth(z), pz2 = depth(z2);
      const yy = roadTop + (roadBottom - roadTop) * pz, yy2 = roadTop + (roadBottom - roadTop) * pz2;
      for (const side of [-1, 1]) {
        const inner = edge(z, side) + side * w * 0.012, inner2 = edge(z2, side) + side * w * 0.012;
        const outer = x + (side < 0 ? 0 : w);
        poly(c, [[inner, yy], [outer, yy], [outer, yy2], [inner2, yy2]], i % 2 ? 'rgba(235,245,166,.19)' : 'rgba(70,133,44,.14)');
      }
    }

    poly(c, [[edge(0, -1), roadTop], [edge(0, 1), roadTop], [edge(1, 1), roadBottom], [edge(1, -1), roadBottom]], '#565664');

    for (let i = 0; i < 24; i++) {
      const z = ((i / 24 + roadTravel * 0.65) % 1), z2 = Math.min(1, z + 0.012);
      const yy = roadTop + (roadBottom - roadTop) * depth(z), yy2 = roadTop + (roadBottom - roadTop) * depth(z2);
      if (i % 2 === 0) poly(c, [[edge(z, -1), yy], [edge(z, 1), yy], [edge(z2, 1), yy2], [edge(z2, -1), yy2]], 'rgba(255,255,255,.08)');
      for (const side of [-1, 1]) {
        const inset = w * 0.008;
        poly(c, [[edge(z, side), yy], [edge(z, side) - side * inset, yy], [edge(z2, side) - side * inset, yy2], [edge(z2, side), yy2]], i % 2 ? '#eee6c7' : '#d74e60');
      }
    }

    for (let lane = 1; lane < 3; lane++) {
      for (let i = 0; i < 16; i++) {
        const z = ((i / 16 + roadTravel * 0.72) % 1);
        if (i % 2) continue;
        const z2 = Math.min(1, z + 0.012), pz = depth(z), pz2 = depth(z2);
        const y1 = roadTop + (roadBottom - roadTop) * pz, y2 = roadTop + (roadBottom - roadTop) * pz2;
        const xx = (edge(z, -1) + edge(z, 1)) * 0.5 + (edge(z, 1) - edge(z, -1)) * (lane - 1) * 0.31;
        const xx2 = (edge(z2, -1) + edge(z2, 1)) * 0.5 + (edge(z2, 1) - edge(z2, -1)) * (lane - 1) * 0.31;
        const th = w * (0.001 + 0.004 * pz);
        poly(c, [[xx - th, y1], [xx + th, y1], [xx2 + th * 1.5, y2], [xx2 - th * 1.5, y2]], '#f2edda');
      }
    }

    for (let i = 0; i < 18; i++) {
      const z = ((i / 18 + roadTravel * 0.45) % 1), pz = depth(z);
      const yy = roadTop + (roadBottom - roadTop) * pz;
      const size = h * (0.006 + Math.pow(pz, 1.55) * 0.34);
      const bend = curveAt(z) * w * 0.55;
      for (const side of [-1, 1]) {
        const tx = mid + bend + side * (topHalf + (bottomHalf - topHalf) * pz + size * 0.72) + shift(pz, sg, sep);
        c.fillStyle = '#75412d'; c.fillRect(tx - size * 0.055, yy - size * 0.22, size * 0.11, size * 0.28);
        poly(c, [[tx, yy - size], [tx - size * 0.4, yy - size * 0.2], [tx + size * 0.4, yy - size * 0.2]], i % 2 ? '#168a73' : '#20a97c');
        poly(c, [[tx, yy - size * 0.68], [tx - size * 0.33, yy - size * 0.08], [tx + size * 0.33, yy - size * 0.08]], '#17735f');
      }
    }

    cars.slice().sort((a, b) => a.z - b.z).forEach(o => {
      const z = clamp(o.z, 0, 1), pz = depth(z);
      const yy = roadTop + (roadBottom - roadTop) * pz;
      const roadW = topHalf + (bottomHalf - topHalf) * pz;
      const xx = mid + curveAt(z) * w * 0.55 + roadW * o.lane + shift(pz, sg, sep);
      const scale = 0.012 + 0.12 * pz;
      const cw = w * scale, ch = h * scale * 1.08;
      car(c, xx, yy - ch * 0.43, cw, ch, o.color, false, curveAt(z));
    });

    // Player car - Yellow (#1)
    const playerScale = 0.012 + 0.12 * depth(1);
    const pw = w * playerScale, ph = h * playerScale * 1.08;
    const px = mid + curveAt(1) * w * 0.55 + bottomHalf * playerLane + shift(1.2, sg, sep);
    car(c, px, H - h * 0.15, pw, ph, '#ffe34d', true, steer);

    hud(c, x, y, w, h);
    drawRaceWidgets(c, OP);
    if (phase === 'lights') drawLights(c, x, y, w, h, clock);
  }

  // ... (rest of the functions: hud, drawRaceOrder, drawLights, drawForeground, button, drawRestart, drawSteeringWheel, drawPedal, drawMiniMap, drawSpeedometer, drawRaceWidgets, drawTouchControls, controlsAt, pointerDown, pointerMove, pointerUp, keyDown, keyUp remain exactly the same as original)

  function hud(c, x, y, w, h) {
    c.save(); c.font = `bold ${Math.max(12, w * 0.022)}px monospace`;
    c.textBaseline = 'top'; c.textAlign = 'left'; c.lineWidth = 4;
    c.strokeStyle = '#28212a'; c.fillStyle = '#fff';
    const lap = clamp(Math.floor(raceProgress) + 1, 1, 3);
    const label = `LAP ${lap}/3`;
    c.strokeText(label, x + 12, y + 12); c.fillText(label, x + 12, y + 12);
    drawRaceOrder(c, x, y, w, h);
    if (damage) { c.fillStyle = `rgba(255,35,24,${damage * 0.18})`; c.fillRect(x, y, w, h); }
    c.restore();
  }

  function drawRaceOrder(c, x, y, w, h) {
    const order = participants().sort((a, b) => b.progress - a.progress);
    const rowH = Math.max(15, Math.min(22, h * 0.035));
    const boxW = Math.min(w * 0.22, 170);
    const bx = x + w - boxW - 12, by = y + 12;
    c.save(); c.fillStyle = 'rgba(13,20,31,.74)';
    c.beginPath(); c.roundRect(bx, by, boxW, rowH * 9, 8); c.fill();
    c.textBaseline = 'middle'; c.textAlign = 'left';
    c.font = `bold ${Math.max(10, rowH * 0.58)}px sans-serif`;
    c.fillStyle = '#fff'; c.fillText('RACE ORDER', bx + 8, by + rowH * 0.55);
    order.forEach((r, i) => {
      const yy = by + rowH * (i + 1.5);
      c.fillStyle = colors[r.number - 1];
      c.beginPath(); c.arc(bx + 13, yy, Math.max(3, rowH * 0.23), 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.fillText(`${i + 1}.  ${r.number}`, bx + 23, yy);
    });
    c.restore();
  }

  function drawLights(c, x, y, w, h, t) {
    const cx = x + w / 2, cy = y + h * 0.4;
    c.fillStyle = 'rgba(14,18,28,.75)';
    c.fillRect(cx - w * 0.16, cy - h * 0.08, w * 0.32, h * 0.19);
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.arc(cx + (i - 1) * w * 0.085, cy, w * 0.024, 0, Math.PI * 2);
      c.fillStyle = t > i * 1.15 ? '#4a251f' : '#f3372d'; c.fill();
      c.strokeStyle = '#fff0ce'; c.lineWidth = 2; c.stroke();
    }
    c.textAlign = 'center'; c.font = `bold ${w * 0.055}px monospace`;
    c.lineWidth = 5; c.strokeStyle = '#24151a'; c.fillStyle = '#fff';
    const s = t < 3.6 ? 'GET READY' : t < 4.2 ? 'GO!' : 'RACE!';
    c.strokeText(s, cx, cy + h * 0.12); c.fillText(s, cx, cy + h * 0.12);
  }

  function drawForeground(c, sg, W, OP) {
    if (phase === 'title') {
      c.fillStyle = 'rgba(7,14,24,.78)';
      c.fillRect(OP.x, OP.y + OP.h * 0.34, OP.w, OP.h * 0.34);
      c.textAlign = 'center'; c.fillStyle = '#ffe56d';
      c.font = `bold ${Math.max(25, OP.w * 0.065)}px monospace`;
      c.fillText('3D RACER', OP.x + OP.w / 2, OP.y + OP.h * 0.44);
      c.fillStyle = '#fff'; c.font = `${Math.max(13, OP.w * 0.025)}px sans-serif`;
      c.fillText('Tap START · steer · accelerate · brake · turbo', OP.x + OP.w / 2, OP.y + OP.h * 0.51);
      button(c, 'START', OP.x + OP.w * 0.39, OP.y + OP.h * 0.55, OP.w * 0.22, OP.h * 0.075);
    } else if (phase === 'pause') {
      c.fillStyle = 'rgba(0,0,0,.68)';
      c.fillRect(OP.x, OP.y + OP.h * 0.42, OP.w, OP.h * 0.15);
      c.fillStyle = '#fff'; c.textAlign = 'center';
      c.font = `bold ${OP.w * 0.045}px monospace`;
      c.fillText('PAUSED · TAP TO RESUME', OP.x + OP.w / 2, OP.y + OP.h * 0.51);
    } else if (phase === 'finished' || phase === 'crash') {
      c.fillStyle = 'rgba(5,10,18,.82)';
      c.fillRect(OP.x + OP.w * 0.2, OP.y + OP.h * 0.36, OP.w * 0.6, OP.h * 0.3);
      c.textAlign = 'center';
      c.fillStyle = phase === 'crash' ? '#ff6868' : winner === 1 ? '#ffe34d' : '#fff';
      c.font = `bold ${Math.max(20, OP.w * 0.045)}px monospace`;
      const result = phase === 'crash' ? '💥 CRASH! GAME OVER' : winner === 1 ? '🏁 YOU WIN!' : `🏁 CAR ${winner} WINS`;
      c.fillText(result, OP.x + OP.w * 0.5, OP.y + OP.h * 0.43);
      c.fillStyle = '#fff'; c.font = `bold ${Math.max(14, OP.w * 0.025)}px monospace`;
      c.fillText(phase === 'crash' ? 'CROSSING COLLISION' : `FINAL POSITION ${racePosition}/8`, OP.x + OP.w * 0.5, OP.y + OP.h * 0.5);
      button(c, 'RESTART RACE', OP.x + OP.w * 0.35, OP.y + OP.h * 0.55, OP.w * 0.3, OP.h * 0.075);
    }
    if (phase === 'race') { drawTouchControls(c, OP); drawRestart(c, OP); }
  }

  function button(c, label, x, y, w, h, selected = false) {
    c.save();
    c.fillStyle = selected ? 'rgba(255,207,82,.94)' : 'rgba(18,26,39,.82)';
    c.strokeStyle = selected ? '#fff0b8' : 'rgba(255,255,255,.9)';
    c.lineWidth = 2; c.beginPath(); c.roundRect(x, y, w, h, Math.min(w, h) * 0.2);
    c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold ${Math.max(11, h * 0.24)}px sans-serif`;
    c.fillText(label, x + w / 2, y + h * 0.5); c.restore();
  }

  function drawRestart(c, OP) {
    const { x, y, w } = OP;
    const bw = Math.min(w * 0.18, 138), bh = Math.max(26, Math.min(OP.h * 0.045, 38));
    button(c, 'RESTART RACE', x + 12, y + 43, bw, bh);
  }

  function drawSteeringWheel(c, cx, cy, r, direction) {
    c.save(); c.translate(cx, cy); c.rotate(direction * 0.22);
    c.strokeStyle = '#f5f2e9'; c.lineWidth = Math.max(3, r * 0.13);
    c.beginPath(); c.arc(0, 0, r * 0.58, 0, Math.PI * 2); c.stroke();
    c.lineWidth = Math.max(2, r * 0.1);
    c.beginPath(); c.moveTo(0, r * 0.05); c.lineTo(0, r * 0.53);
    c.moveTo(-r * 0.5, -r * 0.05); c.lineTo(0, r * 0.12); c.lineTo(r * 0.5, -r * 0.05); c.stroke();
    c.fillStyle = '#ffc94c'; c.beginPath(); c.arc(0, 0, r * 0.13, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function drawPedal(c, x, y, w, h, label, icon, color, selected) {
    c.save();
    c.fillStyle = selected ? 'rgba(255,207,82,.96)' : 'rgba(18,26,39,.82)';
    c.strokeStyle = selected ? '#fff0b8' : color; c.lineWidth = 3;
    c.beginPath(); c.roundRect(x, y, w, h, Math.min(w, h) * 0.2); c.fill(); c.stroke();
    c.fillStyle = color; c.beginPath(); c.roundRect(x + w * 0.16, y + h * 0.12, w * 0.68, h * 0.55, Math.min(w, h) * 0.12); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; c.font = `bold ${Math.max(18, h * 0.34)}px sans-serif`;
    c.fillText(icon, x + w * 0.5, y + h * 0.39);
    c.font = `bold ${Math.max(10, h * 0.16)}px sans-serif`;
    c.fillText(label, x + w * 0.5, y + h * 0.83); c.restore();
  }

  function drawMiniMap(c, cx, cy, mapW, mapH) {
    c.save();
    const rx = mapW * 0.34, ry = mapH * 0.34, laneGap = mapW * 0.045;
    const px = t => cx + rx * Math.sin(t);
    const py = t => cy + ry * Math.sin(2 * t);

    c.fillStyle = 'rgba(14,22,32,.88)';
    c.strokeStyle = 'rgba(255,255,255,.82)';
    c.lineWidth = 2;
    c.beginPath(); c.roundRect(cx - mapW * 0.5, cy - mapH * 0.5, mapW, mapH, 10);
    c.fill(); c.stroke();

    const point = (t, off) => {
      const dx = rx * Math.cos(t), dy = 2 * ry * Math.cos(2 * t);
      const len = Math.hypot(dx, dy) || 1;
      return [px(t) - dy / len * off, py(t) + dx / len * off];
    };

    const track = (off, color, width, dash = []) => {
      c.beginPath();
      for (let i = 0; i <= 200; i++) {
        const t = i / 200 * Math.PI * 2;
        const [xx, yy] = point(t, off);
        if (i === 0) c.moveTo(xx, yy); else c.lineTo(xx, yy);
      }
      c.closePath(); c.strokeStyle = color; c.lineWidth = width;
      c.setLineDash(dash); c.stroke(); c.setLineDash([]);
    };

    track(0, '#f4f4ed', mapW * 0.34);
    track(0, '#343a44', mapW * 0.31);
    track(-laneGap, 'rgba(255,255,255,.72)', Math.max(1, mapW * 0.012), [mapW * 0.035, mapW * 0.03]);
    track(laneGap, 'rgba(255,255,255,.72)', Math.max(1, mapW * 0.012), [mapW * 0.035, mapW * 0.03]);

    const participantsList = participants();
    for (const m of participantsList) {
      const t = ((m.progress % 1) + 1) % 1 * Math.PI * 2;
      const [mx, my] = point(t, m.lane * laneGap);
      const isPlayer = m.number === 1;

      if (isPlayer) {
        c.fillStyle = '#ffe34d';
        c.strokeStyle = '#fff';
        c.lineWidth = 2;
        const rad = Math.max(6, mapW * 0.055);
        c.beginPath(); c.arc(mx, my, rad, 0, Math.PI * 2); c.fill(); c.stroke();

        const dirX = rx * Math.cos(t) * 0.6;
        const dirY = 2 * ry * Math.cos(2 * t) * 0.6;
        c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + dirX, my + dirY); c.stroke();
      } else {
        const rad = Math.max(4, mapW * 0.045);
        c.fillStyle = colors[m.number - 1];
        c.beginPath(); c.arc(mx, my, rad, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#17202c'; c.lineWidth = 1.5; c.stroke();
      }

      c.fillStyle = isPlayer ? '#211d11' : '#fff';
      c.font = `bold ${Math.max(7, mapW * 0.08)}px sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(m.number), mx, my);
    }
    c.restore();
  }

  function drawSpeedometer(c, cx, cy, r) {
    c.save();
    c.fillStyle = 'rgba(14,22,32,.86)';
    c.strokeStyle = 'rgba(255,255,255,.88)';
    c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold ${Math.max(15, r * 0.56)}px monospace`;
    c.fillText(`${Math.round(speed * 230)}`, cx, cy - r * 0.08);
    c.font = `${Math.max(9, r * 0.22)}px sans-serif`;
    c.fillText('MPH', cx, cy + r * 0.43);
    c.restore();
  }

  function drawRaceWidgets(c, OP) {
    const { x, y, w, h } = OP;
    const steerY = y + h * 0.61;
    const leftCx = x + w * 0.135, rightCx = x + w * 0.865;
    const mapW = Math.min(w * 0.29, 150);
    const mapH = Math.min(h * 0.34, mapW * 1.55);
    const mapCy = Math.max(y + mapH * 0.54, steerY - mapH * 0.62 - 12);
    const speedR = Math.min(mapW * 0.27, Math.min(w, h) * 0.075);

    c.save();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.font = `bold ${Math.max(11, mapW * 0.11)}px monospace`;
    c.fillText(`POSITION ${racePosition}/8`, leftCx, mapCy - mapH * 0.5 - 2);
    c.restore();

    drawMiniMap(c, leftCx, mapCy, mapW, mapH);
    drawSpeedometer(c, rightCx, mapCy, speedR);
  }

  function drawTouchControls(c, OP) {
    const { x, y, w, h } = OP;
    const steerW = Math.min(w * 0.2, h * 0.14);
    const steerH = Math.min(h * 0.13, 78);
    const steerY = y + h * 0.61;
    const r = Math.min(steerW, steerH) * 0.34;
    const leftCx = x + w * 0.135, rightCx = x + w * 0.865;

    button(c, '', x + w * 0.035, steerY, steerW, steerH, keys.has('left'));
    drawSteeringWheel(c, leftCx, steerY + steerH * 0.42, r, -1);
    button(c, '', x + w * 0.965 - steerW, steerY, steerW, steerH, keys.has('right'));
    drawSteeringWheel(c, rightCx, steerY + steerH * 0.42, r, 1);

    const pedalW = Math.min(w * 0.16, h * 0.12);
    const pedalH = Math.min(h * 0.115, 68);
    const base = y + h - pedalH - 12;
    const gap = Math.max(8, w * 0.018);
    const leftX = x + 12;

    drawPedal(c, leftX, base, pedalW, pedalH, 'TURBO', '🚀', '#54e3ff', keys.has('turbo'));

    const meterX = leftX + pedalW + gap;
    const meterY = base + pedalH * 0.36;
    const meterW = Math.min(w * 0.13, Math.max(36, w * 0.13));
    c.fillStyle = 'rgba(36,30,44,.82)';
    c.beginPath(); c.roundRect(meterX, meterY, meterW, Math.max(10, pedalH * 0.27), 6); c.fill();
    c.fillStyle = '#54e3ff';
    c.beginPath(); c.roundRect(meterX + 3, meterY + 3, (meterW - 6) * turbo, Math.max(4, pedalH * 0.27 - 6), 4); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'top';
    c.font = `bold ${Math.max(9, pedalH * 0.14)}px sans-serif`;
    c.fillText('BOOST', meterX + meterW / 2, meterY + pedalH * 0.31);

    const rightX = x + w - 12 - pedalW;
    const brakeX = rightX - pedalW - gap;
    drawPedal(c, brakeX, base, pedalW, pedalH, 'BRAKE', '↑', '#f08a72', keys.has('brake'));
    drawPedal(c, rightX, base, pedalW, pedalH, 'GAS', '↑', '#7be0a4', keys.has('accel'));
  }

  function controlsAt(x, y) {
    if (!layout) return null;
    const { OP } = layout;
    const { x: ox, y: oy, w, h } = OP;
    const steerW = Math.min(w * 0.2, h * 0.14);
    const steerH = Math.min(h * 0.13, 78);
    const steerY = oy + h * 0.61;

    if (y >= steerY && y <= steerY + steerH) {
      if (x >= ox + w * 0.035 && x <= ox + w * 0.035 + steerW) return 'left';
      if (x >= ox + w * 0.965 - steerW && x <= ox + w * 0.965) return 'right';
    }

    const pedalW = Math.min(w * 0.16, h * 0.12);
    const pedalH = Math.min(h * 0.115, 68);
    const base = oy + h - pedalH - 12;
    const gap = Math.max(8, w * 0.018);
    const leftX = ox + 12;
    const rightX = ox + w - 12 - pedalW;
    const brakeX = rightX - pedalW - gap;

    if (y >= base && y <= base + pedalH) {
      if (x >= leftX && x <= leftX + pedalW) return 'turbo';
      if (x >= brakeX && x <= brakeX + pedalW) return 'brake';
      if (x >= rightX && x <= rightX + pedalW) return 'accel';
    }
    return null;
  }

  function pointerDown(x, y, W, OP, sep, id) {
    if (phase === 'title') { reset(); return; }
    if (phase === 'lights') return;
    if (phase === 'pause') { phase = 'race'; return; }
    if (phase === 'race') {
      const bw = Math.min(OP.w * 0.18, 138), bh = Math.max(26, Math.min(OP.h * 0.045, 38));
      const bx = OP.x + 12, by = OP.y + 43;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { reset(); return; }
    }
    if (phase === 'finished' || phase === 'crash') {
      const bx = OP.x + OP.w * 0.35, by = OP.y + OP.h * 0.55;
      const bw = OP.w * 0.3, bh = OP.h * 0.075;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) reset();
      return;
    }
    const k = controlsAt(x, y);
    if (k) { held.set(id, k); keys.add(k); }
  }

  function pointerMove(x, y, id) {
    if (!held.has(id) || !layout) return;
    const old = held.get(id);
    const k = controlsAt(x, y);
    if (old) keys.delete(old);
    if (k) { held.set(id, k); keys.add(k); } else held.delete(id);
  }

  function pointerUp(id) {
    const k = held.get(id);
    if (k) keys.delete(k);
    held.delete(id);
  }

  function keyDown(key) {
    if (!active) return false;
    const k = key.toLowerCase();
    if (k === 'escape') { if (phase === 'race') phase = 'pause'; else exit(); return true; }
    if (k === 'r' && phase !== 'title') { reset(); return true; }
    if (k === 'enter' || (k === ' ' && phase !== 'race')) {
      if (phase === 'title' || phase === 'finished' || phase === 'crash') reset();
      else if (phase === 'pause') phase = 'race';
      return true;
    }
    if (k === 'arrowleft' || k === 'a') keys.add('left');
    else if (k === 'arrowright' || k === 'd') keys.add('right');
    else if (k === 'arrowup' || k === 'w') keys.add('accel');
    else if (k === 'arrowdown' || k === 's') keys.add('brake');
    else if (k === 'shift' || k === 'x' || k === ' ') keys.add('turbo');
    else return false;
    return true;
  }

  function keyUp(key) {
    const k = key.toLowerCase();
    if (['arrowleft', 'a'].includes(k)) keys.delete('left');
    if (['arrowright', 'd'].includes(k)) keys.delete('right');
    if (['arrowup', 'w'].includes(k)) keys.delete('accel');
    if (['arrowdown', 's'].includes(k)) keys.delete('brake');
    if (['shift', 'x', ' '].includes(k)) keys.delete('turbo');
  }

  window.ThreeDRacer = {
    isActive: () => active,
    enter, exit, update, draw, drawForeground,
    pointerDown, pointerMove, pointerUp, keyDown, keyUp
  };
})();
