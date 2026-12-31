/**
 * 60-120 FPS Delta-Time Particle Engine with Object Pooling & Adaptive Quality
 */
window.ParticleEngine = (() => {
  'use strict';

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let canvas = null;
  let ctx = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let lastTime = 0;
  let paused = false;

  const QUALITY_LIMITS = {
    HIGH:        { stars: 200, dust: 34, petals: 14, maxHearts: 110, maxRockets: 10, maxSparks: 480, shadow: true, dprCap: 2 },
    BALANCED:    { stars: 120, dust: 20, petals: 9,  maxHearts: 65,  maxRockets: 6,  maxSparks: 260, shadow: false, dprCap: 1.5 },
    PERFORMANCE: { stars: 65,  dust: 10, petals: 4,  maxHearts: 36,  maxRockets: 4,  maxSparks: 140, shadow: false, dprCap: 1.25 }
  };

  function detectInitialTier() {
    if (prefersReducedMotion) return 'PERFORMANCE';
    const mem = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    const w = window.innerWidth;
    if (w < 480 || mem <= 2 || cores <= 4) return 'BALANCED';
    return 'HIGH';
  }

  let qualityTier = detectInitialTier();
  const frameWindow = [];
  let tierLocked = false;

  const stars = [];
  const dust = [];
  const petals = [];
  const heartPool = Array.from({ length: 120 }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 10, rot: 0, vRot: 0,
    alpha: 0, life: 0, maxLife: 1, color: '#FF8FB8', layer: 1
  }));
  const rocketPool = Array.from({ length: 12 }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, targetY: 0, color: '#FFD6E7',
    scale: 1, heartShape: false, trail: Array.from({ length: 6 }, () => ({ x: 0, y: 0 })), trailLen: 0
  }));
  const sparkPool = Array.from({ length: 520 }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, size: 2, alpha: 1, life: 0, maxLife: 1, color: '#FFF9FC'
  }));

  const FIREWORK_COLORS = ['#FFD6E7', '#FF8FB8', '#A78BFA', '#FFF9FC', '#F5D799'];
  const HEART_COLORS = ['#FF8FB8', '#FFD6E7', '#FF6B9D', '#CDB4DB', '#F5D799'];

  let fireworkShowActive = false;
  let fireworkElapsed = 0;
  let fireworkDuration = 0;
  let nextRocketCooldown = 0;
  let pendingHeartRocket = -1;
  let heartWaveRemaining = 0;
  let heartWaveCooldown = 0;

  function resize() {
    if (!canvas || !ctx) return;
    const limits = QUALITY_LIMITS[qualityTier];
    dpr = Math.min(window.devicePixelRatio || 1, limits.dprCap);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedAmbient();
  }

  function seedAmbient() {
    const lim = QUALITY_LIMITS[qualityTier];
    stars.length = 0;
    for (let i = 0; i < lim.stars; i++) {
      const big = Math.random() < 0.14;
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: big ? (1.3 + Math.random() * 1.3) : (0.55 + Math.random() * 0.85),
        baseAlpha: 0.28 + Math.random() * 0.62,
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 1.6,
        hue: Math.random() < 0.25 ? '#FFD6E7' : (Math.random() < 0.2 ? '#CDB4DB' : '#FFF9FC')
      });
    }

    dust.length = 0;
    const dustPalette = ['rgba(255,143,184,0.42)', 'rgba(167,139,250,0.38)', 'rgba(255,249,252,0.36)', 'rgba(245,215,153,0.34)'];
    for (let i = 0; i < lim.dust; i++) {
      dust.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 2,
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 16,
        color: dustPalette[i % dustPalette.length]
      });
    }

    petals.length = 0;
    for (let i = 0; i < lim.petals; i++) {
      petals.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: 4.5 + Math.random() * 5.5,
        vx: -18 + Math.random() * 36,
        vy: 24 + Math.random() * 32,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 1.2,
        sway: Math.random() * Math.PI * 2,
        alpha: 0.2 + Math.random() * 0.3
      });
    }
  }

  function spawnHeart(x, y, burst = false, layer = 1) {
    const max = QUALITY_LIMITS[qualityTier].maxHearts;
    let activeCount = 0;
    let freeSlot = null;
    for (let i = 0; i < heartPool.length; i++) {
      if (heartPool[i].active) activeCount++;
      else if (!freeSlot) freeSlot = heartPool[i];
    }
    if (!freeSlot || activeCount >= max) return;

    const angle = burst ? (Math.random() * Math.PI * 2) : (-Math.PI / 2 + (Math.random() - 0.5) * 0.9);
    const layerSpeed = layer === 0 ? 0.65 : (layer === 2 ? 1.28 : 1);
    const speed = (burst ? (75 + Math.random() * 185) : (55 + Math.random() * 95)) * layerSpeed;
    const baseSize = layer === 0 ? (5 + Math.random() * 5) : (layer === 2 ? (13 + Math.random() * 8) : (8 + Math.random() * 8));

    freeSlot.active = true;
    freeSlot.x = x;
    freeSlot.y = y;
    freeSlot.vx = Math.cos(angle) * speed;
    freeSlot.vy = Math.sin(angle) * speed - (burst ? 22 : 45);
    freeSlot.size = baseSize;
    freeSlot.rot = (Math.random() - 0.5) * 0.45;
    freeSlot.vRot = (Math.random() - 0.5) * 1.6;
    freeSlot.life = 0;
    freeSlot.maxLife = burst ? (1.4 + Math.random() * 1.1) : (1.1 + Math.random() * 0.8);
    freeSlot.alpha = layer === 0 ? 0.55 : 0.94;
    freeSlot.layer = layer;
    freeSlot.color = HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)];
  }

  function triggerHeartCelebration() {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const counts = qualityTier === 'HIGH' ? [22, 28, 12] : (qualityTier === 'BALANCED' ? [14, 18, 8] : [8, 10, 5]);
    for (let l = 0; l < 3; l++) {
      for (let i = 0; i < counts[l]; i++) {
        spawnHeart(cx + (Math.random() - 0.5) * 32, cy + (Math.random() - 0.5) * 32, true, l);
      }
    }
    heartWaveRemaining = qualityTier === 'PERFORMANCE' ? 10 : 22;
    heartWaveCooldown = 0.06;
  }

  function launchRocket(tx, ty, heartShape = false) {
    const maxRockets = QUALITY_LIMITS[qualityTier].maxRockets;
    let activeCount = 0;
    let slot = null;
    for (let i = 0; i < rocketPool.length; i++) {
      if (rocketPool[i].active) activeCount++;
      else if (!slot) slot = rocketPool[i];
    }
    if (!slot || activeCount >= maxRockets) return;

    const isWide = width >= 1024;
    const sideX = isWide
      ? (Math.random() < 0.5 ? width * (0.1 + Math.random() * 0.28) : width * (0.62 + Math.random() * 0.28))
      : width * (0.14 + Math.random() * 0.72);

    const startX = width * (0.25 + Math.random() * 0.5);
    const targetX = tx ?? sideX;
    const targetY = ty ?? height * (0.14 + Math.random() * 0.34);
    const travelTime = 0.58 + Math.random() * 0.16;

    slot.active = true;
    slot.x = startX;
    slot.y = height + 12;
    slot.vx = (targetX - startX) / travelTime;
    slot.vy = (targetY - slot.y) / travelTime;
    slot.targetY = targetY;
    slot.color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
    slot.scale = 0.75 + Math.random() * 0.45;
    slot.heartShape = heartShape;
    slot.trailLen = 0;
  }

  function allocSpark() {
    const max = QUALITY_LIMITS[qualityTier].maxSparks;
    let activeCount = 0;
    for (let i = 0; i < sparkPool.length; i++) {
      if (sparkPool[i].active) activeCount++;
    }
    if (activeCount >= max) return null;
    for (let i = 0; i < sparkPool.length; i++) {
      if (!sparkPool[i].active) return sparkPool[i];
    }
    return null;
  }

  function explodeFirework(x, y, baseColor, scale = 1, heartShape = false) {
    const secondary = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
    const count = qualityTier === 'HIGH' ? 52 : (qualityTier === 'BALANCED' ? 34 : 22);

    for (let i = 0; i < count; i++) {
      const sp = allocSpark();
      if (!sp) break;

      let vx, vy;
      if (heartShape) {
        const t = (Math.PI * 2 * i) / count;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const speedScale = (9.5 + Math.random() * 2) * scale;
        vx = hx * speedScale;
        vy = hy * speedScale;
      } else {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const ring = i % 3 === 0 ? 0.58 : 1;
        const speed = (110 + Math.random() * 190) * ring * scale;
        vx = Math.cos(angle) * speed;
        vy = Math.sin(angle) * speed;
      }

      sp.active = true;
      sp.x = x;
      sp.y = y;
      sp.vx = vx;
      sp.vy = vy;
      sp.size = 1.5 + Math.random() * 1.8;
      sp.life = 0;
      sp.maxLife = 0.95 + Math.random() * 0.65;
      sp.alpha = 1;
      sp.color = i % 2 === 0 ? baseColor : secondary;
    }
  }

  function startFireworkShow(durationMs = 5400) {
    if (prefersReducedMotion) return;
    fireworkShowActive = true;
    fireworkElapsed = 0;
    fireworkDuration = durationMs / 1000;
    nextRocketCooldown = 0.35;

    launchRocket(width * 0.24, height * 0.24, false);
    launchRocket(width * 0.76, height * 0.22, false);
    pendingHeartRocket = 0.42;
  }

  function drawHeartShape(x, y, size, rot, alpha, color, useShadow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (useShadow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    const s = size * 0.5;
    ctx.moveTo(0, s * 0.4);
    ctx.bezierCurveTo(0, -s * 0.45, -s * 1.2, -s * 0.45, -s * 1.2, s * 0.25);
    ctx.bezierCurveTo(-s * 1.2, s * 0.9, 0, s * 1.35, 0, s * 1.65);
    ctx.bezierCurveTo(0, s * 1.35, s * 1.2, s * 0.9, s * 1.2, s * 0.25);
    ctx.bezierCurveTo(s * 1.2, -s * 0.45, 0, -s * 0.45, 0, s * 0.4);
    ctx.fill();
    ctx.restore();
  }

  function stepAdaptiveQuality(frameMs) {
    if (tierLocked || qualityTier === 'PERFORMANCE') return;
    frameWindow.push(frameMs);
    if (frameWindow.length < 45) return;
    let sum = 0;
    for (let i = 0; i < frameWindow.length; i++) sum += frameWindow[i];
    const avg = sum / frameWindow.length;
    frameWindow.length = 0;

    if (avg > 23) {
      qualityTier = qualityTier === 'HIGH' ? 'BALANCED' : 'PERFORMANCE';
      tierLocked = true;
      const lim = QUALITY_LIMITS[qualityTier];
      stars.length = Math.min(stars.length, lim.stars);
      dust.length = Math.min(dust.length, lim.dust);
      petals.length = Math.min(petals.length, lim.petals);
    }
  }

  function render(now) {
    rafId = requestAnimationFrame(render);
    if (paused) return;

    if (!lastTime) lastTime = now;
    const rawMs = now - lastTime;
    lastTime = now;
    const dt = Math.min(rawMs / 1000, 0.05);
    const useShadow = QUALITY_LIMITS[qualityTier].shadow;

    if (rawMs > 0 && rawMs < 120) stepAdaptiveQuality(rawMs);

    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.phase += s.speed * dt;
      const alpha = prefersReducedMotion ? s.baseAlpha : s.baseAlpha * (0.55 + 0.45 * Math.sin(s.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.hue;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!prefersReducedMotion) {
      for (let i = 0; i < dust.length; i++) {
        const d = dust[i];
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y < -12) { d.y = height + 12; d.x = Math.random() * width; }
        if (d.x < -12) d.x = width + 12;
        if (d.x > width + 12) d.x = -12;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        p.sway += 1.4 * dt;
        p.x += (p.vx + Math.sin(p.sway) * 20) * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
        if (p.y > height + 24) {
          p.y = -20;
          p.x = Math.random() * width;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = '#FF9EC4';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (pendingHeartRocket >= 0) {
      pendingHeartRocket -= dt;
      if (pendingHeartRocket <= 0) {
        pendingHeartRocket = -1;
        launchRocket(width * 0.5, height * 0.17, true);
      }
    }

    if (heartWaveRemaining > 0) {
      heartWaveCooldown -= dt;
      if (heartWaveCooldown <= 0) {
        heartWaveCooldown = 0.065;
        heartWaveRemaining--;
        spawnHeart(Math.random() * width, height + 12, false, heartWaveRemaining % 2);
      }
    }

    if (fireworkShowActive) {
      fireworkElapsed += dt;
      nextRocketCooldown -= dt;
      if (nextRocketCooldown <= 0) {
        launchRocket(undefined, undefined, Math.random() < 0.2);
        nextRocketCooldown = qualityTier === 'HIGH' ? 0.42 : 0.62;
      }
      if (fireworkElapsed >= fireworkDuration) {
        fireworkShowActive = false;
      }
    }

    for (let i = 0; i < rocketPool.length; i++) {
      const r = rocketPool[i];
      if (!r.active) continue;

      if (r.trailLen < r.trail.length) {
        r.trail[r.trailLen].x = r.x;
        r.trail[r.trailLen].y = r.y;
        r.trailLen++;
      } else {
        for (let t = 0; t < r.trail.length - 1; t++) {
          r.trail[t].x = r.trail[t + 1].x;
          r.trail[t].y = r.trail[t + 1].y;
        }
        r.trail[r.trail.length - 1].x = r.x;
        r.trail[r.trail.length - 1].y = r.y;
      }

      r.x += r.vx * dt;
      r.y += r.vy * dt;

      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let t = 0; t < r.trailLen; t++) {
        const pt = r.trail[t];
        if (t === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
      ctx.restore();

      if (r.y <= r.targetY) {
        explodeFirework(r.x, r.y, r.color, r.scale, r.heartShape);
        r.active = false;
      }
    }

    const drag = Math.pow(0.28, dt);
    for (let i = 0; i < sparkPool.length; i++) {
      const sp = sparkPool[i];
      if (!sp.active) continue;

      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sp.active = false;
        continue;
      }
      sp.vx *= drag;
      sp.vy = sp.vy * drag + 115 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.x < -40 || sp.x > width + 40 || sp.y > height + 40) {
        sp.active = false;
        continue;
      }
      const progress = sp.life / sp.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * progress);
      ctx.fillStyle = sp.color;
      if (useShadow) {
        ctx.shadowColor = sp.color;
        ctx.shadowBlur = 7;
      }
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const heartDrag = Math.pow(0.55, dt);
    for (let i = 0; i < heartPool.length; i++) {
      const h = heartPool[i];
      if (!h.active) continue;
      h.life += dt;
      if (h.life >= h.maxLife) {
        h.active = false;
        continue;
      }
      h.vx *= heartDrag;
      h.vy -= 26 * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.rot += h.vRot * dt;

      const fade = 1 - Math.pow(h.life / h.maxLife, 1.4);
      const scaleFade = 0.8 + 0.2 * (1 - h.life / h.maxLife);
      drawHeartShape(h.x, h.y, h.size * scaleFade, h.rot, h.alpha * fade, h.color, useShadow && h.layer > 0);
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      paused = true;
    } else {
      paused = false;
      lastTime = performance.now();
    }
  }

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d', { alpha: true });
    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(render);
    }
  }

  return {
    init,
    spawnHeart,
    triggerHeartCelebration,
    launchRocket,
    startFireworkShow
  };
})();
