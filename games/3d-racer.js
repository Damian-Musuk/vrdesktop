(() => {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const colors = ['#ffe34d', '#48b9ef', '#ff5e65', '#6ee38a', '#c685ff', '#ff9e43', '#46e0d0', '#f26bb4'];

  // Shared by the road drawing and the collision logic, so what you see is what can hit you.
  const SCROLL = 3.2;        // how far road features slide in depth (z) per 1.0 of race progress
  const CROSS_ZONE = 0.014;  // progress distance either side of a crossing where a crash is possible

  let active = false, phase = 'title', clock = 0, goTime = 0, roadTravel = 0, steer = 0, speed = 0,
    playerLane = 0, turbo = 1, damage = 0, flash = 0, mountainSway = 0,
    raceProgress = -0.012, racePosition = 1, winner = 0, layout = null,
    crashAnim = null;

  const keys = new Set(), cars = [], rivals = [], held = new Map(), particles = [];

  function enter() { active = true; phase = 'title'; clock = 0; keys.clear(); held.clear(); }
  function exit() { active = false; keys.clear(); held.clear(); }

  function reset() {
    clock = 0; goTime = 0; roadTravel = 0; steer = 0; speed = 0; playerLane = 0;
    turbo = 1; damage = 0; flash = 0; mountainSway = 0; raceProgress = -0.012;
    racePosition = 1; winner = 0; crashAnim = null; cars.length = 0; rivals.length = 0; particles.length = 0;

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

  // Road depth curve: z = 0 is the far end of the road, z = 1 the bottom of the screen.
  function depthRaw(z) { return (Math.exp(3.2 * z) - 1) / (Math.exp(3.2) - 1); }
  function depthInv(p) { return Math.log(1 + p * (Math.exp(3.2) - 1)) / 3.2; }
  function depth(z) { return depthRaw(clamp(z, 0, 1)); }

  // Figure-8 curvature synchronized with race progress, straightening smoothly at crossroads
  function trackCurvature(prog) {
    const phase8 = ((prog % 1) + 1) % 1;
    const t = phase8 * Math.PI * 2;
    const d0 = Math.min(phase8, 1 - phase8);
    const d1 = Math.abs(phase8 - 0.5);
    const distToCross = Math.min(d0, d1);
    const crossStraighten = clamp((distToCross - 0.025) / 0.075, 0, 1);
    const smooth = crossStraighten * crossStraighten * (3 - 2 * crossStraighten);
    return -(Math.sin(t) * 0.85 + Math.sin(t * 2) * 0.45) * smooth;
  }

  function curveAt(z) {
    return trackCurvature(raceProgress + (1 - z) * 0.16);
  }

  function hillAt() {
    return Math.sin(roadTravel * 0.065) * 0.055 + Math.sin(roadTravel * 0.023 + 1) * 0.025;
  }

  function participants() {
    return [
      { number: 1, progress: raceProgress, lane: clamp(Math.round(playerLane * 1.4), -1, 1) },
      ...rivals.map(a => ({ number: a.number, progress: a.progress, lane: Math.round(a.lane) }))
    ];
  }

  function crossing(progress) {
    const p = ((progress % 1) + 1) % 1;
    const nearStart = Math.min(p, 1 - p);
    const nearHalf = Math.abs(p - 0.5);
    return nearStart < nearHalf ? { id: 0, distance: nearStart } : { id: 1, distance: nearHalf };
  }

  function triggerCrashAnimation(hitCar, playerCrossId) {
    const W = layout ? layout.OP.w : window.innerWidth;
    const H = layout ? layout.OP.h : window.innerHeight;
    const x = layout ? layout.OP.x : 0;
    const y = layout ? layout.OP.y : 0;
    const mid = x + W * 0.5;
    const bottomHalf = W * 0.46;
    const playerY = y + H - H * 0.15;
    const px = mid + bottomHalf * playerLane;
    const dir = playerCrossId === 0 ? 1 : -1;
    const impactSpeed = Math.max(0.45, speed);

    crashAnim = {
      t: 0,
      px,
      py: playerY,
      pvx: dir * (130 + impactSpeed * 120) + (Math.random() - 0.5) * 60,
      pvy: -(150 + impactSpeed * 140),
      prot: steer * 0.45,
      pvr: dir * (7.5 + impactSpeed * 5),
      rivalNumber: hitCar.number,
      rivalColor: colors[hitCar.number - 1],
      rivalDir: dir,
      rx: px + dir * 24,
      ry: playerY - 14,
      rvx: dir * (220 + impactSpeed * 160),
      rvy: -(65 + impactSpeed * 80),
      rrot: 0,
      rvr: -dir * (6.2 + impactSpeed * 4)
    };

    // Spawn burst of fiery sparks, car shards, and initial smoke cloud at the impact point
    particles.length = 0;
    for (let i = 0; i < 42; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 340;
      const isDebris = i % 4 === 0;
      particles.push({
        kind: isDebris ? 'debris' : 'spark',
        x: px + dir * 10,
        y: playerY - 10,
        vx: Math.cos(ang) * spd + dir * 60,
        vy: Math.sin(ang) * spd - 110,
        r: isDebris ? 4 + Math.random() * 5 : 2 + Math.random() * 3,
        color: isDebris
          ? (Math.random() < 0.5 ? '#ffe34d' : colors[hitCar.number - 1])
          : (Math.random() < 0.6 ? '#fff275' : '#ff6b2b'),
        life: 0.45 + Math.random() * 0.65,
        maxLife: 1.1,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 18
      });
    }
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 95;
      particles.push({
        kind: 'smoke',
        x: px + dir * 10,
        y: playerY - 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        r: 14 + Math.random() * 14,
        color: 'rgba(55,60,70,0.75)',
        life: 0.8 + Math.random() * 0.5,
        maxLife: 1.3,
        rot: 0, vrot: 0
      });
    }

    speed = 0;
    phase = 'crashing';
    keys.clear();
    held.clear();
  }

  function update(dt) {
    if (!active) return;
    dt = Math.min(dt, 0.05);
    clock += dt;

    // Update active crash particles (sparks, debris, smoke)
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'smoke') p.vy += 420 * dt;
      else { p.vx *= 0.96; p.vy *= 0.96; p.r += 24 * dt; }
      p.rot += p.vrot * dt;
    }

    if (phase === 'crashing' && crashAnim) {
      crashAnim.t += dt;
      const decay = Math.exp(-crashAnim.t * 2.4);
      crashAnim.px += crashAnim.pvx * decay * dt;
      crashAnim.py += crashAnim.pvy * decay * dt;
      crashAnim.prot += crashAnim.pvr * decay * dt;
      crashAnim.rx += crashAnim.rvx * decay * dt;
      crashAnim.ry += crashAnim.rvy * decay * dt;
      crashAnim.rrot += crashAnim.rvr * decay * dt;

      if (crashAnim.t < 1.35 && Math.random() < 0.65) {
        particles.push({
          kind: 'smoke',
          x: crashAnim.px + (Math.random() - 0.5) * 18,
          y: crashAnim.py + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 28,
          vy: -25 - Math.random() * 35,
          r: 8 + Math.random() * 8,
          color: Math.random() < 0.5 ? 'rgba(60,65,75,0.65)' : 'rgba(190,195,205,0.55)',
          life: 0.75 + Math.random() * 0.4,
          maxLife: 1.15,
          rot: 0, vrot: 0
        });
      }
      if (crashAnim.t >= 1.45) {
        phase = 'crash';
      }
      return;
    }

    if (phase === 'lights') { if (clock > 4.2) { phase = 'race'; goTime = clock; } return; }
    if (phase !== 'race') return;

    const accel = keys.has('accel'), brake = keys.has('brake'), boost = keys.has('turbo') && turbo > 0;
    const max = boost ? 1.7 : 1;
    speed = clamp(speed + (accel ? 1.15 : -0.19) * dt - (brake ? 1.9 * dt : 0), 0, max);
    if (boost) { turbo = Math.max(0, turbo - dt * 0.34); speed = Math.min(max, speed + dt * 0.75); }
    else turbo = Math.min(1, turbo + dt * 0.045);

    const steeringInput = speed > 0 ? Number(keys.has('left')) - Number(keys.has('right')) : 0;
    steer += (steeringInput - steer) * Math.min(1, dt * 8);
    const curveForce = trackCurvature(raceProgress) * speed * speed * 0.24;
    if (speed > 0) playerLane = clamp(playerLane - (steer * (0.45 + speed * 0.72) + curveForce) * dt, -0.72, 0.72);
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
    if (playerCross.distance < CROSS_ZONE && (wasCross.id === playerCross.id || wasCross.distance < CROSS_ZONE)) {
      const hitCar = participants().find(p => p.number !== 1 && Math.abs(p.lane - participants()[0].lane) <= 1 &&
        crossing(p.progress).id !== playerCross.id && crossing(p.progress).distance < CROSS_ZONE);
      if (hitCar) {
        triggerCrashAnimation(hitCar, playerCross.id);
        return;
      }
    }

    // Light fender-rub feedback when passing close to rival cars on the main straight
    for (const ai of rivals) {
      let dz = ((ai.progress - raceProgress) % 1 + 1) % 1;
      if (dz > 0.5) dz -= 1;
      const aiLanePos = ai.lane * 0.55;
      const dLane = Math.abs(aiLanePos - playerLane);
      if (Math.abs(dz) < 0.014 && dLane < 0.24) {
        const push = playerLane >= aiLanePos ? 1 : -1;
        playerLane = clamp(playerLane + push * dt * 1.6, -0.72, 0.72);
        speed = Math.max(0.15, speed - dt * 0.55);
        damage = Math.min(1, damage + dt * 1.8);
      }
    }

    const standings = participants().sort((a, b) => b.progress - a.progress);
    racePosition = standings.findIndex(r => r.number === 1) + 1;

    damage = Math.max(0, damage - dt * 0.012);

    const finisher = participants().filter(r => r.progress >= 3).sort((a, b) => a.progress - b.progress)[0];
    if (finisher) { winner = finisher.number; phase = 'finished'; keys.clear(); held.clear(); }

    mountainSway += (-trackCurvature(raceProgress) * 1.4 - mountainSway) * (1 - Math.exp(-dt * 2.5));
  }

  function poly(c, p, color) {
    c.beginPath(); c.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
    c.closePath(); c.fillStyle = color; c.fill();
  }

  function car(c, x, y, w, h, color, player = false, bank = 0, label = '', boosting = false) {
    c.save(); c.translate(x, y); c.rotate(bank * 0.13);

    // Ground contact shadow
    c.fillStyle = 'rgba(0,0,0,.44)';
    c.beginPath(); c.ellipse(0, h * 0.44, w * 0.56, h * 0.14, 0, 0, Math.PI * 2); c.fill();

    // Boost exhaust flames
    if (boosting) {
      const flicker = 0.85 + Math.random() * 0.35;
      c.fillStyle = '#38e8ff';
      c.beginPath();
      c.ellipse(-w * 0.22, h * 0.5, w * 0.075, h * 0.14 * flicker, 0, 0, Math.PI * 2);
      c.ellipse(w * 0.22, h * 0.5, w * 0.075, h * 0.14 * flicker, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(-w * 0.22, h * 0.47, w * 0.035, h * 0.07 * flicker, 0, 0, Math.PI * 2);
      c.ellipse(w * 0.22, h * 0.47, w * 0.035, h * 0.07 * flicker, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Wide rear tires tucked under fenders
    c.fillStyle = '#151821';
    c.beginPath(); c.roundRect(-w * 0.49, h * 0.21, w * 0.16, h * 0.27, Math.max(2, w * 0.03)); c.fill();
    c.beginPath(); c.roundRect(w * 0.33, h * 0.21, w * 0.16, h * 0.27, Math.max(2, w * 0.03)); c.fill();

    // Side mirrors
    c.fillStyle = color;
    c.beginPath(); c.roundRect(-w * 0.51, -h * 0.04, w * 0.11, h * 0.07, 2); c.fill();
    c.beginPath(); c.roundRect(w * 0.40, -h * 0.04, w * 0.11, h * 0.07, 2); c.fill();

    // Sleek sculpted sports-car body shell
    poly(c, [
      [-w * 0.48, h * 0.25],
      [-w * 0.44, -h * 0.04],
      [-w * 0.31, -h * 0.29],
      [w * 0.31, -h * 0.29],
      [w * 0.44, -h * 0.04],
      [w * 0.48, h * 0.25],
      [w * 0.43, h * 0.39],
      [-w * 0.43, h * 0.39]
    ], color);

    // Subtle body outline for crisp contrast
    c.strokeStyle = 'rgba(15,20,30,0.45)';
    c.lineWidth = Math.max(1, w * 0.015);
    c.stroke();

    // Roofline & recessed rear windshield
    poly(c, [
      [-w * 0.28, -h * 0.26],
      [w * 0.28, -h * 0.26],
      [w * 0.33, -h * 0.06],
      [-w * 0.33, -h * 0.06]
    ], '#1c2432');
    poly(c, [
      [-w * 0.25, -h * 0.22],
      [w * 0.25, -h * 0.22],
      [w * 0.30, -h * 0.07],
      [-w * 0.30, -h * 0.07]
    ], '#7ec4cf');

    // Rear racing wing / spoiler
    c.fillStyle = '#1d2432';
    c.fillRect(-w * 0.36, h * 0.02, w * 0.06, h * 0.08);
    c.fillRect(w * 0.30, h * 0.02, w * 0.06, h * 0.08);
    c.fillStyle = player ? '#232b3a' : '#181e29';
    c.beginPath(); c.roundRect(-w * 0.45, -h * 0.02, w * 0.90, h * 0.065, Math.max(2, h * 0.02)); c.fill();

    // Lower rear diffuser & twin exhaust tips
    c.fillStyle = '#202634';
    c.beginPath(); c.roundRect(-w * 0.35, h * 0.31, w * 0.70, h * 0.09, Math.max(2, h * 0.02)); c.fill();
    c.fillStyle = '#9aa5b8';
    c.beginPath(); c.arc(-w * 0.22, h * 0.36, Math.max(1.5, w * 0.032), 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(w * 0.22, h * 0.36, Math.max(1.5, w * 0.032), 0, Math.PI * 2); c.fill();

    // Crisp red LED taillights with amber indicator centers
    c.fillStyle = '#ff2e38';
    c.beginPath(); c.roundRect(-w * 0.42, h * 0.21, w * 0.22, h * 0.08, 2); c.fill();
    c.beginPath(); c.roundRect(w * 0.20, h * 0.21, w * 0.22, h * 0.08, 2); c.fill();
    c.fillStyle = '#ffd15c';
    c.fillRect(-w * 0.36, h * 0.23, w * 0.08, h * 0.04);
    c.fillRect(w * 0.28, h * 0.23, w * 0.08, h * 0.04);

    // Racing number badge on the rear deck
    if (label && w > 12) {
      const badgeR = Math.max(5.5, Math.min(w * 0.145, h * 0.17));
      const by = h * 0.15;
      c.fillStyle = player ? '#18202c' : 'rgba(13,20,31,0.88)';
      c.beginPath(); c.arc(0, by, badgeR, 0, Math.PI * 2); c.fill();
      c.strokeStyle = player ? '#ffe34d' : 'rgba(255,255,255,0.85)';
      c.lineWidth = Math.max(1.2, badgeR * 0.18);
      c.stroke();
      c.fillStyle = player ? '#ffe34d' : '#fff';
      c.font = `bold ${Math.max(8, badgeR * 1.35)}px sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, 0, by + 0.5);
    }
    c.restore();
  }

  function sideCar(c, x, y, w, h, color, dir = 1, label = '', boosting = false) {
    c.save();
    c.translate(x, y);
    c.scale(dir, 1);

    // Shadow under car
    c.fillStyle = 'rgba(0,0,0,.38)';
    c.beginPath(); c.ellipse(0, h * 0.48, w * 0.52, h * 0.12, 0, 0, Math.PI * 2); c.fill();

    // Boost flame behind rear bumper
    if (boosting) {
      const flicker = 0.85 + Math.random() * 0.35;
      c.fillStyle = '#38e8ff';
      c.beginPath();
      c.moveTo(-w * 0.48, h * 0.12);
      c.lineTo(-w * (0.48 + 0.26 * flicker), h * 0.2);
      c.lineTo(-w * 0.48, h * 0.28);
      c.closePath(); c.fill();
    }

    // Lower body chassis
    poly(c, [
      [-w * 0.48, h * 0.34],
      [-w * 0.48, h * 0.04],
      [-w * 0.34, -h * 0.02],
      [-w * 0.18, -h * 0.32],
      [w * 0.16, -h * 0.32],
      [w * 0.34, -h * 0.02],
      [w * 0.49, h * 0.06],
      [w * 0.49, h * 0.34]
    ], color);

    // Cabin windows
    poly(c, [
      [-w * 0.26, -h * 0.02],
      [-w * 0.14, -h * 0.25],
      [w * 0.13, -h * 0.25],
      [w * 0.27, -h * 0.02]
    ], '#94c8d1');
    c.fillStyle = color;
    c.fillRect(-w * 0.02, -h * 0.26, w * 0.04, h * 0.25);

    // Headlight (front) & taillight (rear)
    c.fillStyle = '#fff5a8';
    c.fillRect(w * 0.42, h * 0.08, w * 0.07, h * 0.11);
    c.fillStyle = '#ff4d4d';
    c.fillRect(-w * 0.49, h * 0.08, w * 0.06, h * 0.11);

    // Wheels
    const wheelR = Math.max(2.5, h * 0.21);
    for (const wx of [-w * 0.28, w * 0.28]) {
      c.fillStyle = '#171a23';
      c.beginPath(); c.arc(wx, h * 0.34, wheelR, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#cfd6e3';
      c.beginPath(); c.arc(wx, h * 0.34, wheelR * 0.46, 0, Math.PI * 2); c.fill();
    }

    // Number badge on the door (un-mirrored so digits stay readable)
    if (label && w > 18) {
      c.save();
      c.scale(dir, 1);
      const badgeR = Math.max(5.5, h * 0.22);
      c.fillStyle = 'rgba(13,20,31,0.85)';
      c.beginPath(); c.arc(0, h * 0.14, badgeR, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff';
      c.font = `bold ${Math.max(8, badgeR * 1.35)}px sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, 0, h * 0.145);
      c.restore();
    }
    c.restore();
  }

  function boulder(c, x, y, w, h, variant = 0) {
    c.save();
    c.translate(x, y);

    // Ground shadow
    c.fillStyle = 'rgba(20, 32, 16, 0.36)';
    c.beginPath();
    c.ellipse(w * 0.04, 0, w * 0.54, Math.max(1.5, h * 0.16), 0, 0, Math.PI * 2);
    c.fill();

    // Faceted 3D-shaded rock shapes
    if (variant === 0) {
      poly(c, [[-w * 0.48, 0], [-w * 0.42, -h * 0.56], [-w * 0.12, -h * 0.96], [w * 0.24, -h * 0.86], [w * 0.48, -h * 0.36], [w * 0.44, 0]], '#737b87');
      poly(c, [[-w * 0.42, -h * 0.56], [-w * 0.12, -h * 0.96], [w * 0.06, -h * 0.52], [-w * 0.16, -h * 0.24]], '#99a2b0');
      poly(c, [[w * 0.06, -h * 0.52], [w * 0.24, -h * 0.86], [w * 0.48, -h * 0.36], [w * 0.44, 0], [w * 0.12, 0]], '#565d68');
    } else if (variant === 1) {
      poly(c, [[-w * 0.52, 0], [-w * 0.36, -h * 0.68], [0, -h * 0.88], [w * 0.38, -h * 0.62], [w * 0.50, 0]], '#7b7873');
      poly(c, [[-w * 0.36, -h * 0.68], [0, -h * 0.88], [w * 0.08, -h * 0.42], [-w * 0.22, -h * 0.34]], '#a19d96');
      poly(c, [[w * 0.08, -h * 0.42], [w * 0.38, -h * 0.62], [w * 0.50, 0], [w * 0.05, 0]], '#595652');
    } else {
      poly(c, [[-w * 0.44, 0], [-w * 0.46, -h * 0.48], [-w * 0.18, -h * 0.98], [w * 0.18, -h * 0.92], [w * 0.44, -h * 0.44], [w * 0.40, 0]], '#6c7782');
      poly(c, [[-w * 0.46, -h * 0.48], [-w * 0.18, -h * 0.98], [w * 0.02, -h * 0.58], [-w * 0.18, -h * 0.26]], '#929eab');
      poly(c, [[w * 0.02, -h * 0.58], [w * 0.18, -h * 0.92], [w * 0.44, -h * 0.44], [w * 0.40, 0], [w * 0.08, 0]], '#4e5761');
    }

    c.restore();
  }

  function draw(c, sg, W, OP, sep = 34) {
    layout = { OP, W, sep };
    const { x, y, w, h } = OP, H = y + h, horizon = y + h * 0.37, mid = x + w * 0.5;

    // Camera shake during the initial impact of an intersection crash
    c.save();
    if (crashAnim && crashAnim.t < 0.65) {
      const shakeMag = (1 - crashAnim.t / 0.65) * Math.min(w, h) * 0.028;
      c.translate((Math.random() - 0.5) * shakeMag * 2, (Math.random() - 0.5) * shakeMag * 2);
    }

    const sky = c.createLinearGradient(0, y, 0, horizon);
    sky.addColorStop(0, '#168de1'); sky.addColorStop(1, '#f3ba83');
    c.fillStyle = sky; c.fillRect(x, y, w, horizon - y);

    // Distant mountain range that shifts horizontally with road curvature
    c.fillStyle = '#536f8a';
    c.beginPath();
    c.moveTo(x - w * 0.5, horizon);
    const mShift = mountainSway * w * 0.22;
    const peaks = [0.0, 0.16, 0.32, 0.48, 0.65, 0.82, 1.0, 1.18, 1.35, 1.5];
    const heights = [0.09, 0.19, 0.11, 0.17, 0.08, 0.15, 0.10, 0.18, 0.11, 0.09];
    for (let i = 0; i < peaks.length; i++) {
      c.lineTo(x - w * 0.25 + peaks[i] * w + mShift, horizon - h * heights[i]);
    }
    c.lineTo(x + w * 1.5, horizon);
    c.closePath();
    c.fill();

    // Ground with subtle speed-scrolling grass bands
    c.fillStyle = '#88b948'; c.fillRect(x, horizon, w, H - horizon);

    const roadTop = horizon + h * 0.12, roadBottom = H;
    const topHalf = w * 0.045, bottomHalf = w * 0.46;
    const playerY = H - h * 0.15;
    const zPlayer = depthInv((playerY - roadTop) / (roadBottom - roadTop));

    const yAt = p => roadTop + (roadBottom - roadTop) * p;
    const halfAt = p => topHalf + (bottomHalf - topHalf) * p;

    // Horizontal curve offset at depth z, anchored so the player's position stays centered
    const bend = trackCurvature(raceProgress);
    const curveShiftRaw = z => {
      const d = Math.max(0, 1 - z);
      return bend * w * 0.34 * d * d;
    };
    const anchorShift = curveShiftRaw(zPlayer);
    const midAtZ = z => mid + curveShiftRaw(z) - anchorShift;

    // Alternating grass stripes for extra speed perception
    const grassScroll = ((raceProgress * SCROLL) % 0.25 + 0.25) % 0.25;
    c.fillStyle = 'rgba(114, 166, 54, 0.45)';
    for (let i = 0; i < 8; i++) {
      const z0 = clamp(i * 0.125 + grassScroll * 0.5, 0, 1);
      const z1 = clamp(z0 + 0.0625, 0, 1);
      if (z1 > z0) {
        const gy0 = yAt(depthRaw(z0)), gy1 = yAt(depthRaw(z1));
        c.fillRect(x, gy0, w, gy1 - gy0);
      }
    }

    // ---- Curved Road & Rumble Curbs (sliced back-to-front) -------------------------
    const SLICES = 40;
    const curbPhase = Math.floor(raceProgress * SCROLL * 14);
    for (let i = 0; i < SLICES; i++) {
      const z0 = i / SLICES, z1 = (i + 1) / SLICES;
      const p0 = depthRaw(z0), p1 = depthRaw(z1);
      const yy0 = yAt(p0), yy1 = yAt(p1);
      const h0 = halfAt(p0), h1 = halfAt(p1);
      const m0 = midAtZ(z0), m1 = midAtZ(z1);

      // Asphalt slice
      poly(c, [[m0 - h0, yy0], [m0 + h0, yy0], [m1 + h1, yy1], [m1 - h1, yy1]], '#4b4e59');

      // Subtle center crown highlight
      poly(c, [[m0 - h0 * 0.36, yy0], [m0 + h0 * 0.36, yy0], [m1 + h1 * 0.36, yy1], [m1 - h1 * 0.36, yy1]], 'rgba(255,255,255,.03)');

      // Alternating red/white racing curbs along outer road edges
      const cw0 = w * (0.005 + 0.015 * p0), cw1 = w * (0.005 + 0.015 * p1);
      const isRed = ((SLICES - i + curbPhase) % 2 === 0);
      const curbColor = isRed ? '#e04848' : '#f2efe6';
      poly(c, [[m0 - h0 - cw0, yy0], [m0 - h0, yy0], [m1 - h1, yy1], [m1 - h1 - cw1, yy1]], curbColor);
      poly(c, [[m0 + h0, yy0], [m0 + h0 + cw0, yy0], [m1 + h1 + cw1, yy1], [m1 + h1, yy1]], curbColor);
    }

    // ---- Crossroads --------------------------------------------------------------------
    const sinceCross = ((raceProgress % 0.5) + 0.5) % 0.5;
    const jLen = 2 * CROSS_ZONE * SCROLL;
    let hasJunction = false, jA = 0, jB = 0, jTargetProg = raceProgress;
    for (const d of [-sinceCross, 0.5 - sinceCross]) {
      const zc = zPlayer - SCROLL * d;
      if (zc + jLen / 2 > 0 && zc - jLen / 2 < 1) {
        hasJunction = true;
        jA = zc - jLen / 2;
        jB = zc + jLen / 2;
        jTargetProg = raceProgress + d;
      }
    }

    if (hasJunction) {
      const pTop = jA > 0 ? depthRaw(jA) : 0, pBot = depthRaw(jB);
      const yTop = yAt(pTop), yBot = Math.max(yAt(pBot), yTop + 1.5);

      c.save();
      c.beginPath(); c.rect(x, y, w, h); c.clip();

      // Cross street: full width asphalt band
      c.fillStyle = '#4b4e59';
      c.fillRect(x, yTop, w, yBot - yTop);

      // Solid edge lines along far and near sides
      c.fillStyle = 'rgba(235,232,217,.75)';
      for (const [edgeY, edgeP, edgeZ, show] of [[yTop, pTop, jA, jA > 0], [yBot, pBot, jB, jB < 1]]) {
        if (!show) continue;
        const t = Math.max(1, h * 0.007 * edgeP), inner = halfAt(edgeP), mEdge = midAtZ(clamp(edgeZ, 0, 1));
        c.fillRect(x, edgeY - t / 2, Math.max(0, mEdge - inner - x), t);
        c.fillRect(mEdge + inner, edgeY - t / 2, Math.max(0, x + w - mEdge - inner), t);
      }

      // 2 dashed lane dividers across the 3-lane cross-street
      c.fillStyle = '#e8e5d9';
      for (const f of [1 / 3, 2 / 3]) {
        const z = jA + (jB - jA) * f;
        if (z <= 0 || z >= 1) continue;
        const p = depthRaw(z), ly = yAt(p), inner = halfAt(p), mLane = midAtZ(z);
        const dash = Math.max(w * 0.06 * p, 2), gap = Math.max(w * 0.045 * p, 1.5);
        const t = Math.max(1, h * 0.006 * p);
        for (let d = inner; d < w; d += dash + gap) {
          const len = Math.min(dash, w - d);
          c.fillRect(mLane + d, ly - t / 2, len, t);
          c.fillRect(mLane - d - len, ly - t / 2, len, t);
        }
      }
      c.restore();
    }

    // Curved lane dashes flowing toward the player
    const scroll = ((raceProgress * SCROLL) % 1 + 1) % 1;
    for (const divider of [-1 / 3, 1 / 3]) {
      for (let i = 0; i < 14; i++) {
        const z = (i / 14 + scroll) % 1;
        const z2 = Math.min(1, z + 0.035);
        if (hasJunction && z < jB && z2 > jA) continue;
        const perspective = depth(z), perspective2 = depth(z2);
        const yy1 = yAt(perspective), yy2 = yAt(perspective2);
        const half1 = halfAt(perspective), half2 = halfAt(perspective2);
        const xx1 = midAtZ(z) + half1 * divider, xx2 = midAtZ(z2) + half2 * divider;
        const thickness1 = w * (0.0012 + perspective * 0.0035);
        const thickness2 = w * (0.0012 + perspective2 * 0.0035);
        poly(c, [[xx1 - thickness1, yy1], [xx1 + thickness1, yy1], [xx2 + thickness2, yy2], [xx2 - thickness2, yy2]], '#e8e5d9');
      }
    }

    // Curved road-edge lines (broken where the cross street passes through)
    const edgeLine = (side, zStart, zEnd) => {
      if (zEnd <= zStart) return;
      const steps = 16;
      for (let s = 0; s < steps; s++) {
        const za = zStart + (zEnd - zStart) * (s / steps);
        const zb = zStart + (zEnd - zStart) * ((s + 1) / steps);
        const p0 = depthRaw(za), p1 = depthRaw(zb);
        const w0 = w * (0.004 + 0.004 * p0), w1 = w * (0.004 + 0.004 * p1);
        const x0 = midAtZ(za) + side * halfAt(p0), x1 = midAtZ(zb) + side * halfAt(p1);
        poly(c, [[x0, yAt(p0)], [x0 + side * w0, yAt(p0)], [x1 + side * w1, yAt(p1)], [x1, yAt(p1)]], 'rgba(235,232,217,.55)');
      }
    };
    for (const side of [-1, 1]) {
      if (!hasJunction) { edgeLine(side, 0, 1); continue; }
      edgeLine(side, 0, clamp(jA, 0, 1));
      edgeLine(side, clamp(jB, 0, 1), 1);
    }

    // Collect all visible cars (player #1 + AI rivals #2-#8 + crossing traffic) and sort back-to-front by depth z
    const renderList = [];
    const carSpan = Math.min(w * 0.62, h * 0.92);
    const playerScale = 0.012 + 0.102 * depth(1);
    const isCrashing = (phase === 'crashing' || phase === 'crash') && crashAnim;

    // Roadside boulders placed in world progress space so they grow exponentially as they approach
    const worldScroll = raceProgress * SCROLL;
    const boulderStep = 0.22;
    const firstSlot = Math.floor(worldScroll / boulderStep) - 1;
    const lastSlot = Math.ceil((worldScroll + 1.25) / boulderStep);
    for (let slot = firstSlot; slot <= lastSlot; slot++) {
      const hash = Math.abs(Math.sin(slot * 12.9898 + 4.1414) * 43758.5453) % 1;
      if (hash > 0.62) continue; // ~62% of slots have a boulder for natural spacing
      const z = 1 - (slot * boulderStep - worldScroll);
      if (z <= 0.01 || z >= 1.18) continue;

      // Skip boulders overlapping the figure-8 cross-street intersection
      const slotProg = slot * boulderStep / SCROLL;
      if (crossing(slotProg).distance < CROSS_ZONE * 2.4) continue;

      const side = (Math.floor(hash * 100) % 2 === 0) ? 1 : -1;
      const lateralOffset = 1.24 + ((hash * 37) % 1) * 0.72;
      const sizeScale = 0.75 + ((hash * 91) % 1) * 0.65;
      const variant = Math.floor(hash * 30) % 3;

      const p = depthRaw(z);
      const by = yAt(p);
      const rHalf = halfAt(p);
      const bx = midAtZ(z) + side * rHalf * lateralOffset;
      const bScale = 0.004 + 0.135 * p;
      const bw = carSpan * bScale * 0.78 * sizeScale;
      const bh = h * bScale * 0.62 * sizeScale;

      renderList.push({
        type: 'boulder',
        z,
        x: bx,
        y: by,
        w: bw,
        h: bh,
        variant
      });
    }

    if (!isCrashing) {
      renderList.push({
        type: 'front',
        z: zPlayer,
        x: midAtZ(zPlayer) + bottomHalf * playerLane,
        y: playerY,
        w: carSpan * playerScale * 1.12,
        h: h * playerScale * 0.86,
        color: '#ffe34d',
        player: true,
        bank: steer * 0.45,
        label: '1',
        boosting: keys.has('turbo') && turbo > 0 && speed > 0.1
      });
    }

    for (const ai of rivals) {
      if (isCrashing && ai.number === crashAnim.rivalNumber) continue;
      // Wrap progress delta modulo 1.0 lap so rivals remain visible on the 3D road when lapping/overtaking
      let dz = ((ai.progress - raceProgress) % 1 + 1) % 1;
      if (dz > 0.5) dz -= 1;
      const z = zPlayer - SCROLL * dz;
      if (z > 0.015 && z < 1.15) {
        const p = depthRaw(z);
        const ry = yAt(p);
        const rHalf = halfAt(p);
        const rScale = 0.012 + 0.105 * p;
        const rw = carSpan * rScale * 1.12;
        const rh = h * rScale * 0.86;
        const rx = midAtZ(z) + rHalf * (ai.lane * 0.55);
        const bank = clamp((ai.targetLane - ai.lane) * 1.8 + trackCurvature(ai.progress) * 0.35, -1, 1);
        renderList.push({
          type: 'front',
          z,
          x: rx,
          y: ry,
          w: rw,
          h: rh,
          color: colors[ai.number - 1],
          player: false,
          bank,
          label: String(ai.number),
          boosting: ai.boosting
        });
      }
    }

    // Crossing traffic at the figure-8 intersection
    let crossAlert = false;
    if (hasJunction) {
      const playerCrossInfo = crossing(jTargetProg);
      for (const ai of rivals) {
        if (isCrashing && ai.number === crashAnim.rivalNumber) continue;
        const aiCrossInfo = crossing(ai.progress);
        if (aiCrossInfo.id === playerCrossInfo.id) continue;

        // Signed progress delta from the rival's crossing center (0.0 or 0.5),
        // handling the 1.0 -> 0.0 lap wrap-around cleanly without splitting at 0.
        const aiCrossCenter = playerCrossInfo.id === 0 ? 0.5 : 0;
        const aiPhase = ((ai.progress % 1) + 1) % 1;
        let dCross = aiPhase - aiCrossCenter;
        if (dCross > 0.5) dCross -= 1;
        if (dCross < -0.5) dCross += 1;

        if (Math.abs(dCross) < 0.095) {
          if (Math.abs(dCross) < 0.045 && jB > 0.05) crossAlert = true;

          const laneFrac = (ai.lane + 1.5) / 3;
          const zCross = jA + (jB - jA) * laneFrac;
          if (zCross > 0.01 && zCross < 1.15) {
            const p = depthRaw(zCross);
            const cy = yAt(p);
            const rHalf = halfAt(p);
            const dir = playerCrossInfo.id === 0 ? 1 : -1;
            const travelNorm = dCross / 0.018;
            const cx = midAtZ(zCross) + dir * travelNorm * rHalf * 1.35;
            const cScale = 0.012 + 0.12 * p;
            const cw = carSpan * cScale * 1.65;
            const ch = h * cScale * 0.72;

            renderList.push({
              type: 'side',
              z: zCross,
              x: cx,
              y: cy,
              w: cw,
              h: ch,
              color: colors[ai.number - 1],
              dir,
              label: String(ai.number),
              boosting: ai.boosting
            });
          }
        }
      }
    }

    renderList.sort((a, b) => a.z - b.z);
    for (const item of renderList) {
      if (item.type === 'boulder') {
        boulder(c, item.x, item.y, item.w, item.h, item.variant);
      } else if (item.type === 'side') {
        sideCar(c, item.x, item.y, item.w, item.h, item.color, item.dir, item.label, item.boosting);
      } else {
        car(c, item.x, item.y, item.w, item.h, item.color, item.player, item.bank, item.label, item.boosting);
      }
    }

    // Draw spinning wrecked cars & explosion particles during/after an intersection collision
    if (isCrashing) {
      const pw = carSpan * playerScale * 1.12;
      const ph = h * playerScale * 0.86;
      const sideScale = 0.012 + 0.12 * depth(1);
      const sw = carSpan * sideScale * 1.65;
      const sh = h * sideScale * 0.72;

      c.save();
      c.translate(crashAnim.rx, crashAnim.ry);
      c.rotate(crashAnim.rrot);
      sideCar(c, 0, 0, sw, sh, crashAnim.rivalColor, crashAnim.rivalDir, String(crashAnim.rivalNumber), false);
      c.restore();

      c.save();
      c.translate(crashAnim.px, crashAnim.py);
      c.rotate(crashAnim.prot);
      car(c, 0, 0, pw, ph, '#ffe34d', true, 0, '1', false);
      c.restore();
    }

    // Render sparks, painted debris shards, and smoke clouds
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      c.save();
      c.globalAlpha = alpha;
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      if (p.kind === 'smoke') {
        c.beginPath(); c.arc(0, 0, p.r, 0, Math.PI * 2); c.fill();
      } else if (p.kind === 'debris') {
        c.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
      } else {
        c.beginPath(); c.arc(0, 0, p.r, 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }

    // Brief white/orange impact flash right at the moment of collision
    if (crashAnim && crashAnim.t < 0.22) {
      c.fillStyle = `rgba(255, 225, 140, ${(1 - crashAnim.t / 0.22) * 0.55})`;
      c.fillRect(x, y, w, h);
    }

    // Flashing cross-traffic alert banner when a car is about to shoot across the intersection ahead
    if (crossAlert && phase === 'race' && Math.floor(clock * 10) % 2 === 0) {
      c.save();
      const warnY = horizon + h * 0.055;
      const warnW = Math.min(w * 0.44, 240);
      const warnH = Math.max(24, h * 0.045);
      c.fillStyle = 'rgba(210, 42, 42, 0.9)';
      c.strokeStyle = '#ffe34d';
      c.lineWidth = 2;
      c.beginPath(); c.roundRect(mid - warnW / 2, warnY - warnH / 2, warnW, warnH, 6); c.fill(); c.stroke();
      c.fillStyle = '#fff';
      c.font = `bold ${Math.max(11, warnH * 0.48)}px monospace`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('⚠ CROSS TRAFFIC ⚠', mid, warnY);
      c.restore();
    }

    hud(c, x, y, w, h);
    drawRaceWidgets(c, OP);
    if (phase === 'lights') drawLights(c, x, y, w, h, clock);
    c.restore(); // end camera shake transform
  }

  function hud(c, x, y, w, h) {
    c.save(); c.font = `bold ${Math.max(14, Math.min(w, h) * 0.032)}px monospace`;
    c.textBaseline = 'top'; c.textAlign = 'left'; c.lineWidth = 4;
    c.strokeStyle = '#28212a'; c.fillStyle = '#fff';
    const lap = clamp(Math.floor(raceProgress) + 1, 1, 3);
    const label = `LAP ${lap}/3`;
    c.strokeText(label, x + 16, y + 14); c.fillText(label, x + 16, y + 14);
    drawRaceOrder(c, x, y, w, h);
    if (damage) { c.fillStyle = `rgba(255,35,24,${damage * 0.18})`; c.fillRect(x, y, w, h); }
    c.restore();
  }

  function drawRaceOrder(c, x, y, w, h) {
    const order = participants().sort((a, b) => b.progress - a.progress);
    const rowH = Math.max(16, Math.min(22, h * 0.038));
    const boxW = Math.min(w * 0.22, 165);
    const bx = x + w - boxW - 14, by = y + 14;
    c.save(); c.fillStyle = 'rgba(13,20,31,.76)';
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
    const boxW = Math.min(w * 0.28, 280), boxH = Math.min(h * 0.22, 120);
    c.fillStyle = 'rgba(14,18,28,.78)';
    c.beginPath(); c.roundRect(cx - boxW * 0.5, cy - boxH * 0.42, boxW, boxH, 12); c.fill();
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.arc(cx + (i - 1) * boxW * 0.27, cy, boxW * 0.08, 0, Math.PI * 2);
      c.fillStyle = t > i * 1.15 ? '#4a251f' : '#f3372d'; c.fill();
      c.strokeStyle = '#fff0ce'; c.lineWidth = 2; c.stroke();
    }
    c.textAlign = 'center'; c.font = `bold ${Math.min(w * 0.045, h * 0.07)}px monospace`;
    c.lineWidth = 5; c.strokeStyle = '#24151a'; c.fillStyle = '#fff';
    const s = t < 3.6 ? 'GET READY' : t < 4.2 ? 'GO!' : 'RACE!';
    c.strokeText(s, cx, cy + boxH * 0.65); c.fillText(s, cx, cy + boxH * 0.65);
  }

  function drawForeground(c, sg, W, OP) {
    if (phase === 'title') {
      const cardW = Math.min(OP.w * 0.58, 520), cardH = Math.min(OP.h * 0.44, 240);
      const cx = OP.x + (OP.w - cardW) / 2, cy = OP.y + (OP.h - cardH) / 2;
      c.fillStyle = 'rgba(7,14,24,.82)';
      c.beginPath(); c.roundRect(cx, cy, cardW, cardH, 16); c.fill();
      c.textAlign = 'center'; c.fillStyle = '#ffe56d';
      c.font = `bold ${Math.max(26, Math.min(OP.w, OP.h) * 0.075)}px monospace`;
      c.fillText('3D RACER', OP.x + OP.w / 2, cy + cardH * 0.28);
      c.fillStyle = '#fff'; c.font = `${Math.max(13, Math.min(OP.w, OP.h) * 0.03)}px sans-serif`;
      c.fillText('Tap START · steer · accelerate · brake · turbo', OP.x + OP.w / 2, cy + cardH * 0.5);
      button(c, 'START', OP.x + OP.w / 2 - cardW * 0.24, cy + cardH * 0.64, cardW * 0.48, cardH * 0.24);
    } else if (phase === 'pause') {
      c.fillStyle = 'rgba(0,0,0,.68)';
      c.fillRect(OP.x, OP.y + OP.h * 0.4, OP.w, OP.h * 0.2);
      c.fillStyle = '#fff'; c.textAlign = 'center';
      c.font = `bold ${Math.min(OP.w, OP.h) * 0.06}px monospace`;
      c.fillText('PAUSED · TAP TO RESUME', OP.x + OP.w / 2, OP.y + OP.h * 0.51);
    } else if (phase === 'finished' || phase === 'crash') {
      const cardW = Math.min(OP.w * 0.56, 480), cardH = Math.min(OP.h * 0.44, 230);
      const cx = OP.x + (OP.w - cardW) / 2, cy = OP.y + (OP.h - cardH) / 2;
      c.fillStyle = 'rgba(5,10,18,.84)';
      c.beginPath(); c.roundRect(cx, cy, cardW, cardH, 16); c.fill();
      c.textAlign = 'center';
      c.fillStyle = phase === 'crash' ? '#ff6868' : winner === 1 ? '#ffe34d' : '#fff';
      c.font = `bold ${Math.max(20, Math.min(OP.w, OP.h) * 0.055)}px monospace`;
      const result = phase === 'crash' ? '💥 CRASH! GAME OVER' : winner === 1 ? '🏁 YOU WIN!' : `🏁 CAR ${winner} WINS`;
      c.fillText(result, OP.x + OP.w * 0.5, cy + cardH * 0.26);
      c.fillStyle = '#fff'; c.font = `bold ${Math.max(14, Math.min(OP.w, OP.h) * 0.032)}px monospace`;
      c.fillText(phase === 'crash' ? 'CROSSING COLLISION' : `FINAL POSITION ${racePosition}/8`, OP.x + OP.w * 0.5, cy + cardH * 0.48);
      button(c, 'RESTART RACE', OP.x + OP.w * 0.5 - cardW * 0.28, cy + cardH * 0.64, cardW * 0.56, cardH * 0.23);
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
    c.font = `bold ${Math.max(11, h * 0.34)}px sans-serif`;
    c.fillText(label, x + w / 2, y + h * 0.5); c.restore();
  }

  function drawRestart(c, OP) {
    const { x, y, w, h } = OP;
    const bw = Math.min(w * 0.16, 134), bh = Math.max(26, Math.min(h * 0.052, 34));
    button(c, 'RESTART RACE', x + 16, y + 44, bw, bh);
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
    c.fillStyle = '#fff'; c.font = `bold ${Math.max(16, h * 0.34)}px sans-serif`;
    c.fillText(icon, x + w * 0.5, y + h * 0.39);
    c.font = `bold ${Math.max(10, h * 0.17)}px sans-serif`;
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
    const mapW = Math.min(w * 0.14, h * 0.25, 132);
    const mapH = mapW * 1.48;
    const mapCx = x + 16 + mapW * 0.5;
    const mapCy = y + 104 + mapH * 0.5;

    const orderBoxW = Math.min(w * 0.22, 165);
    const speedR = Math.min(w * 0.055, h * 0.095, 46);
    const speedCx = x + w - orderBoxW - 28 - speedR;
    const speedCy = y + 14 + speedR;

    c.save();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.lineWidth = 3; c.strokeStyle = '#141a24';
    c.font = `bold ${Math.max(11, mapW * 0.12)}px monospace`;
    c.strokeText(`POSITION ${racePosition}/8`, mapCx, mapCy - mapH * 0.5 - 3);
    c.fillText(`POSITION ${racePosition}/8`, mapCx, mapCy - mapH * 0.5 - 3);
    c.restore();

    drawMiniMap(c, mapCx, mapCy, mapW, mapH);
    drawSpeedometer(c, speedCx, speedCy, speedR);
  }

  function getTouchLayout(OP) {
    const { x, y, w, h } = OP;
    const ctrlW = Math.max(54, Math.min(w * 0.105, h * 0.18, 92));
    const ctrlH = Math.max(48, Math.min(h * 0.155, 76));
    const gap = Math.max(10, Math.min(w * 0.016, 18));
    const baseY = y + h - ctrlH - 14;

    const leftRect = { x: x + 16, y: baseY, w: ctrlW, h: ctrlH };
    const rightRect = { x: leftRect.x + ctrlW + gap, y: baseY, w: ctrlW, h: ctrlH };
    const turboRect = { x: rightRect.x + ctrlW + gap * 1.2, y: baseY, w: ctrlW, h: ctrlH };

    const accelRect = { x: x + w - 16 - ctrlW, y: baseY, w: ctrlW, h: ctrlH };
    const brakeRect = { x: accelRect.x - ctrlW - gap, y: baseY, w: ctrlW, h: ctrlH };

    return { leftRect, rightRect, turboRect, brakeRect, accelRect };
  }

  function drawTouchControls(c, OP) {
    const { leftRect, rightRect, turboRect, brakeRect, accelRect } = getTouchLayout(OP);
    const r = Math.min(leftRect.w, leftRect.h) * 0.36;

    button(c, '', leftRect.x, leftRect.y, leftRect.w, leftRect.h, keys.has('left'));
    drawSteeringWheel(c, leftRect.x + leftRect.w * 0.5, leftRect.y + leftRect.h * 0.44, r, -1);

    button(c, '', rightRect.x, rightRect.y, rightRect.w, rightRect.h, keys.has('right'));
    drawSteeringWheel(c, rightRect.x + rightRect.w * 0.5, rightRect.y + rightRect.h * 0.44, r, 1);

    drawPedal(c, turboRect.x, turboRect.y, turboRect.w, turboRect.h, 'TURBO', '🚀', '#54e3ff', keys.has('turbo'));

    const meterW = turboRect.w;
    const meterH = 10;
    const meterX = turboRect.x;
    const meterY = turboRect.y - meterH - 18;
    c.fillStyle = 'rgba(20,24,36,.84)';
    c.beginPath(); c.roundRect(meterX, meterY, meterW, meterH, 5); c.fill();
    c.fillStyle = '#54e3ff';
    c.beginPath(); c.roundRect(meterX + 2, meterY + 2, (meterW - 4) * turbo, meterH - 4, 3); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.font = 'bold 10px sans-serif';
    c.fillText('BOOST', meterX + meterW * 0.5, meterY - 2);

    drawPedal(c, brakeRect.x, brakeRect.y, brakeRect.w, brakeRect.h, 'BRAKE', '↓', '#f08a72', keys.has('brake'));
    drawPedal(c, accelRect.x, accelRect.y, accelRect.w, accelRect.h, 'GAS', '↑', '#7be0a4', keys.has('accel'));
  }

  function inRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function controlsAt(x, y) {
    if (!layout) return null;
    const { leftRect, rightRect, turboRect, brakeRect, accelRect } = getTouchLayout(layout.OP);
    if (inRect(x, y, leftRect)) return 'left';
    if (inRect(x, y, rightRect)) return 'right';
    if (inRect(x, y, turboRect)) return 'turbo';
    if (inRect(x, y, brakeRect)) return 'brake';
    if (inRect(x, y, accelRect)) return 'accel';
    return null;
  }

  function pointerDown(x, y, W, OP, sep, id) {
    if (phase === 'title') { reset(); return; }
    if (phase === 'lights' || phase === 'crashing') return;
    if (phase === 'pause') { phase = 'race'; return; }
    if (phase === 'race') {
      const bw = Math.min(OP.w * 0.16, 134), bh = Math.max(26, Math.min(OP.h * 0.052, 34));
      const bx = OP.x + 16, by = OP.y + 44;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) { reset(); return; }
    }
    if (phase === 'finished' || phase === 'crash') {
      const cardW = Math.min(OP.w * 0.56, 480), cardH = Math.min(OP.h * 0.44, 230);
      const cy = OP.y + (OP.h - cardH) / 2;
      const bx = OP.x + OP.w * 0.5 - cardW * 0.28, by = cy + cardH * 0.64;
      const bw = cardW * 0.56, bh = cardH * 0.23;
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
    if (k === 'z') { location.reload(); return true; }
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
</script >

  <script>
    const R = window.ThreeDRacer;
    if (!R) {
      showProblem('ThreeDRacer failed to initialize.');
} else {
  const cv = document.getElementById('game');
    const ctx = cv.getContext('2d');
    let cssW = 0, cssH = 0, OP = {x: 0, y: 0, w: 0, h: 0 };

    function resize() {
    const dpr = window.devicePixelRatio || 1;
    cssW = window.innerWidth; cssH = window.innerHeight;
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Full-screen widescreen landscape viewport
    OP = {x: 0, y: 0, w: cssW, h: cssH };
  }
    addEventListener('resize', resize);
    resize();

    R.enter();

  // Pointer / touch -> game
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => {cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); R.pointerDown(x, y, cssW, OP, 34, e.pointerId); });
  cv.addEventListener('pointermove', e => { const [x, y] = pos(e); R.pointerMove(x, y, e.pointerId); });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => R.pointerUp(e.pointerId));

  // Keyboard -> game
  addEventListener('keydown', e => { if (!R.isActive()) R.enter(); if (R.keyDown(e.key)) e.preventDefault(); });
  addEventListener('keyup', e => R.keyUp(e.key));

    let last = performance.now();
    function frame(now) {
    const dt = (now - last) / 1000; last = now;
    if (!R.isActive()) R.enter();
    R.update(dt);
    ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, cssW, cssH);
    ctx.save();
    ctx.beginPath(); ctx.rect(OP.x, OP.y, OP.w, OP.h); ctx.clip();
    R.draw(ctx, null, cssW, OP, 34);
    R.drawForeground(ctx, null, cssW, OP);
    ctx.restore();
    requestAnimationFrame(frame);
  }
    requestAnimationFrame(frame);
}