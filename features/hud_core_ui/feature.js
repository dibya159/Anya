AanyaBridge.register("hud_core_ui", api => {
  let rafId = null;
  let globeCanvas = null;

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }

  const rgba = (rgb, a) => `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;

  function project3D(x, y, z, rx, ry, rz, fovDist = 4.6) {
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const y1 = y * cosX - z * sinX;
    const z1 = y * sinX + z * cosX;

    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const x2 = x * cosY + z1 * sinY;
    const z2 = -x * sinY + z1 * cosY;

    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);
    const x3 = x2 * cosZ - y1 * sinZ;
    const y3 = x2 * sinZ + y1 * cosZ;

    const scale = fovDist / Math.max(0.8, fovDist - z2);
    return { px: x3 * scale, py: y3 * scale, z: z2, scale };
  }

  api.ui.addStyle("orb-3d-globe", `
    #orb.orb-globe-active {
      width: 230px !important;
      height: 230px !important;
      background: transparent !important;
      box-shadow: none !important;
      border: none !important;
      animation: none !important;
      position: relative;
      overflow: visible;
      padding: 0;
    }
    #orb.orb-globe-active canvas {
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
    }
  `);

  function stopOrbGlobe() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (globeCanvas) {
      globeCanvas.remove();
      globeCanvas = null;
    }
    const orb = document.getElementById("orb");
    if (orb) orb.classList.remove("orb-globe-active");
  }

  function startOrbGlobe() {
    stopOrbGlobe();
    const orb = document.getElementById("orb");
    if (!orb) return;

    orb.classList.add("orb-globe-active");
    globeCanvas = document.createElement("canvas");
    orb.appendChild(globeCanvas);

    const ctx = globeCanvas.getContext("2d");

    const stars = Array.from({ length: 70 }, (_, i) => {
      const r = 1.1 + ((i * 23) % 100) / 38;
      const th = i * 2.39996;
      const ph = Math.acos(1 - (2 * (i + 0.5)) / 70);
      return {
        x: r * Math.sin(ph) * Math.cos(th),
        y: r * Math.cos(ph),
        z: r * Math.sin(ph) * Math.sin(th),
        sz: i % 5 === 0 ? 1.8 : 1.0
      };
    });

    const brainCurves = [];
    for (let b = 0; b < 14; b++) {
      const pts = [];
      const phase = b * 0.6;
      for (let s = 0; s <= 28; s++) {
        const u = (s / 28) * Math.PI * 2;
        const v = (b / 13 - 0.5) * Math.PI * 0.8;
        const fold = 1 + 0.11 * Math.sin(u * 5 + phase) * Math.cos(v * 4 - phase * 0.7);
        pts.push({
          x: fold * Math.cos(v) * Math.cos(u),
          y: fold * Math.sin(v),
          z: fold * Math.cos(v) * Math.sin(u)
        });
      }
      brainCurves.push(pts);
    }

    const ringsCfg = [
      { r: 1.18, segs: 24, gap: 0.24, w: 2.0, rx: 0.65, ry: 0.4, rz: 0, sx: 0.55, sy: 0.42, sz: 0.8 },
      { r: 1.44, segs: 32, gap: 0.22, w: 2.6, rx: -0.7, ry: 0.5, rz: 0, sx: -0.45, sy: 0.6, sz: -0.6 },
      { r: 1.72, segs: 40, gap: 0.24, w: 2.2, rx: 0.42, ry: -0.55, rz: 0, sx: 0.35, sy: -0.45, sz: 0.45 }
    ];

    const violetDeep = [110, 35, 220];
    const pinkGlow = [232, 121, 249];
    const cyanBright = [34, 211, 238];
    const iceWhite = [186, 246, 255];

    let t = 0;
    let energy = 0;

    function resize() {
      const rect = globeCanvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (globeCanvas.width !== w || globeCanvas.height !== h) {
        globeCanvas.width = w;
        globeCanvas.height = h;
      }
      return { w, h, dpr };
    }

    function frame() {
      rafId = requestAnimationFrame(frame);
      if (!globeCanvas || !orb.classList.contains("orb-globe-active")) return;

      const { w, h, dpr } = resize();
      const cx = w / 2;
      const cy = h / 2;
      const unit = Math.min(w, h) * 0.23;

      const isSpeak = orb.classList.contains("speak");
      const isThink = orb.classList.contains("think");
      const targetE = isSpeak || isThink ? 1.0 : (Math.sin(t * 0.65) > -0.15 ? 1.0 : 0.0);
      energy += (targetE - energy) * 0.05;

      const speedBoost = isSpeak ? 1.7 : (isThink ? 1.35 : 1.0);
      t += 0.018 * speedBoost;

      const cMain = lerpRgb(violetDeep, cyanBright, energy);
      const cHi = lerpRgb(pinkGlow, iceWhite, energy);

      ctx.clearRect(0, 0, w, h);

      // Ambient glow
      const glowR = unit * (2.5 + energy * 0.55 + (isSpeak ? 0.25 : 0));
      const radGrad = ctx.createRadialGradient(cx, cy, unit * 0.1, cx, cy, glowR);
      radGrad.addColorStop(0, rgba(cHi, 0.35 + energy * 0.15));
      radGrad.addColorStop(0.5, rgba(cMain, 0.18));
      radGrad.addColorStop(1, "rgba(11, 17, 32, 0)");
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle 3D particles
      for (const st of stars) {
        const pr = project3D(st.x, st.y, st.z, t * 0.14, t * 0.24, 0, 5.6);
        const alpha = Math.max(0.12, Math.min(0.8, (pr.z + 3) / 5.5));
        ctx.fillStyle = rgba(cHi, alpha * 0.75);
        ctx.beginPath();
        ctx.arc(cx + pr.px * unit, cy + pr.py * unit, st.sz * dpr * pr.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      const drawRing = (cfg, idx) => {
        const tiltScale = lerp(1.0, 0.22, energy);
        const rx = cfg.rx * tiltScale + Math.sin(t * cfg.sx + idx) * 0.4 * tiltScale;
        const ry = cfg.ry * tiltScale + Math.cos(t * cfg.sy + idx) * 0.4 * tiltScale;
        const rz = cfg.rz + t * cfg.sz;

        const step = (Math.PI * 2) / cfg.segs;
        for (let i = 0; i < cfg.segs; i++) {
          if (i % 8 === 7) continue;
          const a0 = i * step + rz;
          const a1 = (i + (1 - cfg.gap)) * step + rz;

          const p0 = project3D(Math.cos(a0) * cfg.r, Math.sin(a0) * cfg.r, 0, rx, ry, 0, 4.8);
          const p1 = project3D(Math.cos(a1) * cfg.r, Math.sin(a1) * cfg.r, 0, rx, ry, 0, 4.8);

          const depthAlpha = Math.max(0.2, Math.min(0.95, 0.62 + 0.33 * (p0.z / cfg.r)));
          ctx.strokeStyle = i % 4 === 0 ? rgba(cHi, depthAlpha) : rgba(cMain, depthAlpha);
          ctx.lineWidth = cfg.w * dpr * ((p0.scale + p1.scale) * 0.5);
          ctx.beginPath();
          ctx.moveTo(cx + p0.px * unit, cy + p0.py * unit);
          ctx.lineTo(cx + p1.px * unit, cy + p1.py * unit);
          ctx.stroke();
        }
      };

      drawRing(ringsCfg[2], 2);
      drawRing(ringsCfg[1], 1);

      // 3D Neural Globe
      const pulseAmp = isSpeak ? 0.08 * Math.sin(t * 9) : 0.04 * Math.sin(t * 3.2);
      const brainR = unit * (0.92 + pulseAmp);
      const bGrad = ctx.createRadialGradient(
        cx - brainR * 0.35,
        cy - brainR * 0.35,
        brainR * 0.05,
        cx,
        cy,
        brainR
      );
      bGrad.addColorStop(0, rgba(cHi, 0.96));
      bGrad.addColorStop(0.45, rgba(cMain, 0.85));
      bGrad.addColorStop(0.85, rgba(violetDeep, 0.65));
      bGrad.addColorStop(1, "rgba(11, 17, 32, 0.15)");

      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, brainR, 0, Math.PI * 2);
      ctx.fill();

      const bRotY = t * 0.45;
      const bRotX = 0.25 + Math.sin(t * 0.3) * 0.2;
      for (let b = 0; b < brainCurves.length; b++) {
        const pts = brainCurves[b];
        ctx.beginPath();
        let started = false;
        let frontSum = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const pr = project3D(p.x * 0.9, p.y * 0.9, p.z * 0.9, bRotX, bRotY, 0, 4.4);
          frontSum += pr.z;
          const sx = cx + pr.px * unit;
          const sy = cy + pr.py * unit;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        }
        const avgZ = frontSum / pts.length;
        ctx.strokeStyle = avgZ > 0 ? rgba(cHi, 0.65) : rgba(cMain, 0.22);
        ctx.lineWidth = (avgZ > 0 ? 1.6 : 1.0) * dpr;
        ctx.stroke();
      }

      drawRing(ringsCfg[0], 0);
    }

    frame();
  }

  api.on("call:start", startOrbGlobe);
  api.on("call:end", stopOrbGlobe);
});
