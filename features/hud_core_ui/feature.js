AanyaBridge.register("hud_core_ui", api => {
  const HUD_VER = "v3.1";
  const store = api.store({
    viewMode: "hud",   // 'hud' | 'chat'
    coreState: "auto"  // 'auto' (violet gyro <-> cyan active core) | 'standby' | 'active'
  });

  let animId = null;
  let canvasEl = null;
  let hudOverlay = null;
  let energyCurrent = 0.0;
  let speechBurst = 0.0;
  let lastReplyText = "";
  let statusLine = "MULTI-MODAL INPUT • STANDBY";

  function getAiName() {
    const custom = api.state?.ext?.futuristic_ui?.aiName;
    return (custom && String(custom).trim()) || "AANYA";
  }

  function formatDottedTitle(name) {
    const clean = String(name || "AANYA").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    return (clean.length <= 10 ? clean.split("").join(".") : clean) + ".";
  }

  api.ui.addStyle("hud-core-v31", `
    #appRoot.hud-mode-active {
      background: radial-gradient(circle at 50% 48%, #091836 0%, #030712 62%, #010308 100%) !important;
    }

    #appRoot.hud-mode-active #subBar,
    #appRoot.hud-mode-active #chatBox,
    #appRoot.hud-mode-active #chatForm {
      display: none !important;
    }

    #appRoot.hud-mode-active .header {
      background: rgba(2, 5, 13, 0.62) !important;
      border-bottom: 1px solid rgba(56, 189, 248, 0.14) !important;
      backdrop-filter: blur(8px);
      z-index: 12;
    }

    .hud-stage {
      position: relative;
      flex: 1;
      width: 100%;
      height: 100%;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      z-index: 4;
      user-select: none;
      background: radial-gradient(circle at 50% 48%, rgba(16, 36, 74, 0.35) 0%, rgba(2, 5, 13, 0.96) 72%);
    }

    .hud-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      z-index: 1;
    }

    .hud-vignette {
      position: absolute;
      inset: 0;
      z-index: 2;
      pointer-events: none;
      background:
        radial-gradient(circle at 50% 48%, transparent 45%, rgba(1, 3, 9, 0.72) 100%),
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.012) 0px, rgba(255, 255, 255, 0.012) 1px, transparent 1px, transparent 3px);
    }

    .hud-telemetry-top {
      position: relative;
      z-index: 5;
      padding: 12px 14px 0;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    .hud-id-row {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }

    .hud-pulse-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #a855f7;
      box-shadow: 0 0 8px #a855f7, 0 0 16px #38bdf8;
      transition: background 0.4s, box-shadow 0.4s;
    }
    .hud-stage.is-cyan .hud-pulse-dot {
      background: #22d3ee;
      box-shadow: 0 0 10px #22d3ee, 0 0 20px #38bdf8;
    }

    .hud-dotted-name {
      font-size: 13.5px;
      font-weight: 800;
      letter-spacing: 3.2px;
      color: #f1f5f9;
      text-shadow: 0 0 12px rgba(168, 85, 247, 0.65);
    }
    .hud-stage.is-cyan .hud-dotted-name {
      text-shadow: 0 0 14px rgba(34, 211, 238, 0.8);
    }

    .hud-core-badge {
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 1.4px;
      padding: 2px 6px;
      border-radius: 3px;
      background: rgba(168, 85, 247, 0.18);
      border: 1px solid rgba(192, 132, 252, 0.45);
      color: #e9d5ff;
      text-transform: uppercase;
    }
    .hud-stage.is-cyan .hud-core-badge {
      background: rgba(34, 211, 238, 0.16);
      border-color: rgba(34, 211, 238, 0.5);
      color: #a5f3fc;
    }

    .hud-ver-tag {
      font-size: 8px;
      color: rgba(148, 163, 184, 0.7);
      letter-spacing: 0.8px;
    }

    .hud-sub-spec {
      font-size: 8.5px;
      letter-spacing: 1.5px;
      color: rgba(203, 213, 225, 0.72);
      text-transform: uppercase;
    }

    .hud-eq-bars {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 12px;
      margin-top: 2px;
      opacity: 0.75;
    }
    .hud-eq-bars span {
      width: 2px;
      background: #c084fc;
      border-radius: 1px;
      transition: background 0.4s;
    }
    .hud-stage.is-cyan .hud-eq-bars span {
      background: #38bdf8;
    }

    .hud-micro-code {
      font-size: 7.5px;
      letter-spacing: 1.2px;
      color: rgba(148, 163, 184, 0.55);
      margin-top: 1px;
    }

    .hud-right-vertical {
      position: absolute;
      right: 7px;
      top: 22%;
      z-index: 5;
      writing-mode: vertical-rl;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 8px;
      letter-spacing: 2.8px;
      color: rgba(186, 230, 253, 0.5);
      text-transform: uppercase;
      pointer-events: none;
    }

    .hud-response-pill {
      position: relative;
      z-index: 5;
      margin: auto auto 10px;
      max-width: 88%;
      padding: 7px 14px;
      border-radius: 999px;
      background: rgba(4, 10, 24, 0.72);
      border: 1px solid rgba(168, 85, 247, 0.32);
      backdrop-filter: blur(10px);
      font-size: 12px;
      color: #e2e8f0;
      text-align: center;
      line-height: 1.38;
      cursor: pointer;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.55);
    }
    .hud-stage.is-cyan .hud-response-pill {
      border-color: rgba(34, 211, 238, 0.38);
    }

    .hud-bottom-bar {
      position: relative;
      z-index: 6;
      padding: 8px 12px 12px;
      background: linear-gradient(180deg, rgba(2, 5, 13, 0) 0%, rgba(2, 5, 13, 0.9) 38%, rgba(1, 3, 9, 0.98) 100%);
      border-top: 1px solid rgba(56, 189, 248, 0.14);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .hud-telemetry-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 8.5px;
      letter-spacing: 1px;
      color: rgba(148, 163, 184, 0.8);
    }

    .hud-seg-box {
      display: inline-flex;
      align-items: center;
      gap: 2.5px;
      padding: 3px 5px;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 3px;
      background: rgba(5, 12, 28, 0.8);
    }
    .hud-seg-box i {
      width: 5px;
      height: 7px;
      background: rgba(148, 163, 184, 0.2);
      display: block;
    }
    .hud-seg-box i.on {
      background: #c084fc;
      box-shadow: 0 0 6px #c084fc;
    }
    .hud-stage.is-cyan .hud-seg-box i.on {
      background: #22d3ee;
      box-shadow: 0 0 6px #22d3ee;
    }

    .hud-mini-chip {
      padding: 2px 7px;
      border-radius: 3px;
      border: 1px solid rgba(148, 163, 184, 0.25);
      background: rgba(9, 17, 36, 0.85);
      color: #cbd5e1;
      font-family: ui-monospace, monospace;
      font-size: 8.5px;
      letter-spacing: 0.8px;
      cursor: pointer;
    }

    .hud-controls-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .hud-btn {
      height: 36px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(9, 17, 36, 0.88);
      color: #e2e8f0;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .hud-btn.glow {
      border-color: rgba(192, 132, 252, 0.55);
      background: linear-gradient(135deg, rgba(168, 85, 247, 0.25), rgba(56, 189, 248, 0.22));
      color: #fff;
      box-shadow: 0 0 14px rgba(168, 85, 247, 0.25);
    }
    .hud-stage.is-cyan .hud-btn.glow {
      border-color: rgba(34, 211, 238, 0.65);
      background: linear-gradient(135deg, rgba(34, 211, 238, 0.28), rgba(59, 130, 246, 0.25));
      box-shadow: 0 0 16px rgba(34, 211, 238, 0.32);
    }

    .hud-input-form {
      flex: 1;
      display: flex;
      gap: 6px;
      min-width: 0;
    }
    .hud-input {
      flex: 1;
      min-width: 0;
      height: 36px !important;
      padding: 0 11px !important;
      border-radius: 9px !important;
      font-size: 13px !important;
      background: rgba(6, 12, 26, 0.92) !important;
      border: 1px solid rgba(148, 163, 184, 0.28) !important;
      color: #f8fafc !important;
    }
  `);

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
    // Rotate X
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    let y1 = y * cosX - z * sinX;
    let z1 = y * sinX + z * cosX;

    // Rotate Y
    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    let x2 = x * cosY + z1 * sinY;
    let z2 = -x * sinY + z1 * cosY;

    // Rotate Z
    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);
    let x3 = x2 * cosZ - y1 * sinZ;
    let y3 = x2 * sinZ + y1 * cosZ;

    const scale = fovDist / Math.max(0.8, fovDist - z2);
    return { px: x3 * scale, py: y3 * scale, z: z2, scale };
  }

  function start3DCanvas(canvas) {
    if (animId) cancelAnimationFrame(animId);
    const ctx = canvas.getContext("2d");

    // 3D starfield
    const stars = Array.from({ length: 180 }, (_, i) => {
      const r = 1.4 + ((i * 29) % 100) / 22;
      const th = i * 2.39996;
      const ph = Math.acos(1 - (2 * (i + 0.5)) / 180);
      return {
        x: r * Math.sin(ph) * Math.cos(th),
        y: r * Math.cos(ph),
        z: r * Math.sin(ph) * Math.sin(th),
        sz: (i % 6 === 0) ? 2.1 : 1.1
      };
    });

    // 3D neural brain ridge loops (latitudinal & longitudinal gyri curves)
    const brainCurves = [];
    for (let b = 0; b < 18; b++) {
      const pts = [];
      const phase = b * 0.55;
      for (let s = 0; s <= 36; s++) {
        const u = (s / 36) * Math.PI * 2;
        const v = ((b / 17) - 0.5) * Math.PI * 0.82;
        // Organic cortical fold modulation
        const fold = 1 + 0.11 * Math.sin(u * 5 + phase) * Math.cos(v * 4 - phase * 0.7);
        pts.push({
          x: fold * Math.cos(v) * Math.cos(u),
          y: fold * Math.sin(v),
          z: fold * Math.cos(v) * Math.sin(u)
        });
      }
      brainCurves.push(pts);
    }

    // 5 Multi-axis 3D HUD rings
    const ringsCfg = [
      { r: 1.25, segs: 28, gap: 0.25, w: 2.2, rx: 0.6, ry: 0.4, rz: 0, sx: 0.55, sy: 0.42, sz: 0.85, orb: false },
      { r: 1.56, segs: 36, gap: 0.22, w: 3.0, rx: -0.7, ry: 0.5, rz: 0, sx: -0.45, sy: 0.62, sz: -0.65, orb: true },
      { r: 1.90, segs: 48, gap: 0.24, w: 2.5, rx: 0.4, ry: -0.6, rz: 0, sx: 0.35, sy: -0.48, sz: 0.45, orb: true },
      { r: 2.24, segs: 40, gap: 0.20, w: 3.2, rx: -0.3, ry: 0.3, rz: 0, sx: -0.28, sy: 0.36, sz: -0.32, orb: true },
      { r: 2.56, segs: 72, gap: 0.30, w: 1.6, rx: 0.15, ry: -0.2, rz: 0, sx: 0.18, sy: -0.22, sz: 0.25, orb: false }
    ];

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return { w, h, dpr };
    }

    const violetDeep = [110, 35, 220];
    const pinkGlow   = [232, 121, 249];
    const cyanBright = [34, 211, 238];
    const iceWhite   = [186, 246, 255];

    let t = 0;
    function frame() {
      const { w, h, dpr } = resize();
      const cx = w / 2;
      const cy = h / 2 - 8 * dpr;
      const unit = Math.min(w, h) * 0.175;

      const mode = store.get().coreState || "auto";
      const callOpen = document.getElementById("call")?.hidden === false;
      const isTyping = document.getElementById("statusHint")?.textContent === "typing...";

      let targetE = 0.0;
      if (mode === "standby") targetE = 0.0;
      else if (mode === "active" || callOpen || isTyping) targetE = 1.0;
      else targetE = Math.sin(t * 0.65) > -0.15 ? 1.0 : 0.0;

      energyCurrent += (targetE - energyCurrent) * 0.045;
      speechBurst = Math.max(0, speechBurst - 0.018);
      t += 0.018;

      const cMain = lerpRgb(violetDeep, cyanBright, energyCurrent);
      const cHi   = lerpRgb(pinkGlow, iceWhite, energyCurrent);

      if (hudOverlay) {
        const isCyanNow = energyCurrent > 0.52;
        hudOverlay.classList.toggle("is-cyan", isCyanNow);
        const badge = hudOverlay.querySelector("#hudCoreBadge");
        if (badge) badge.textContent = isCyanNow ? "ACTIVE CORE" : "STANDBY CORE";
      }

      ctx.clearRect(0, 0, w, h);

      // Ambient nebula glow
      const glowR = unit * (3.1 + energyCurrent * 0.8 + speechBurst * 0.4);
      const radGrad = ctx.createRadialGradient(cx, cy, unit * 0.15, cx, cy, glowR);
      radGrad.addColorStop(0, rgba(cHi, 0.36 + 0.15 * energyCurrent));
      radGrad.addColorStop(0.45, rgba(cMain, 0.18));
      radGrad.addColorStop(1, "rgba(2, 5, 13, 0)");
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
      ctx.fill();

      // 3D Starfield
      for (const st of stars) {
        const pr = project3D(st.x, st.y, st.z, t * 0.12, t * 0.22, 0, 6.2);
        const sx = cx + pr.px * unit;
        const sy = cy + pr.py * unit;
        const alpha = Math.max(0.12, Math.min(0.85, (pr.z + 4) / 7));
        ctx.fillStyle = st.sz > 1.8 ? rgba(cHi, alpha) : `rgba(224, 242, 254, ${alpha * 0.7})`;
        ctx.beginPath();
        ctx.arc(sx, sy, st.sz * dpr * pr.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Helper to draw a 3D ring
      const drawRing = (cfg, idx) => {
        const tiltScale = lerp(1.0, 0.22, energyCurrent);
        const rx = cfg.rx * tiltScale + Math.sin(t * cfg.sx + idx) * 0.45 * tiltScale;
        const ry = cfg.ry * tiltScale + Math.cos(t * cfg.sy + idx) * 0.45 * tiltScale;
        const rz = cfg.rz + t * cfg.sz;

        const step = (Math.PI * 2) / cfg.segs;
        for (let i = 0; i < cfg.segs; i++) {
          if (i % 8 === 7) continue;
          const a0 = i * step + rz;
          const a1 = (i + (1 - cfg.gap)) * step + rz;

          const p0 = project3D(Math.cos(a0) * cfg.r, Math.sin(a0) * cfg.r, 0, rx, ry, 0, 5.2);
          const p1 = project3D(Math.cos(a1) * cfg.r, Math.sin(a1) * cfg.r, 0, rx, ry, 0, 5.2);

          const depthAlpha = Math.max(0.2, Math.min(0.95, 0.62 + 0.33 * (p0.z / cfg.r)));
          ctx.strokeStyle = i % 4 === 0 ? rgba(cHi, depthAlpha) : rgba(cMain, depthAlpha);
          ctx.lineWidth = cfg.w * dpr * ((p0.scale + p1.scale) * 0.5);
          ctx.beginPath();
          ctx.moveTo(cx + p0.px * unit, cy + p0.py * unit);
          ctx.lineTo(cx + p1.px * unit, cy + p1.py * unit);
          ctx.stroke();

          // Caliper tick on every 6th segment
          if (i % 6 === 0) {
            const am = (a0 + a1) * 0.5;
            const tIn = project3D(Math.cos(am) * (cfg.r - 0.08), Math.sin(am) * (cfg.r - 0.08), 0, rx, ry, 0, 5.2);
            const tOut = project3D(Math.cos(am) * (cfg.r + 0.12), Math.sin(am) * (cfg.r + 0.12), 0, rx, ry, 0, 5.2);
            ctx.strokeStyle = rgba(cHi, depthAlpha * 0.85);
            ctx.lineWidth = 1.2 * dpr;
            ctx.beginPath();
            ctx.moveTo(cx + tIn.px * unit, cy + tIn.py * unit);
            ctx.lineTo(cx + tOut.px * unit, cy + tOut.py * unit);
            ctx.stroke();
          }
        }

        // Orbiting flare orb on ring
        if (cfg.orb) {
          const orbAng = t * (1.2 + idx * 0.25) + idx * 1.9;
          const po = project3D(Math.cos(orbAng) * cfg.r, Math.sin(orbAng) * cfg.r, 0, rx, ry, 0, 5.2);
          const ox = cx + po.px * unit;
          const oy = cy + po.py * unit;
          const flareR = (10 + 7 * energyCurrent) * dpr * po.scale;
          const fg = ctx.createRadialGradient(ox, oy, 0, ox, oy, flareR);
          fg.addColorStop(0, "rgba(255,255,255,1)");
          fg.addColorStop(0.35, rgba(cHi, 0.85));
          fg.addColorStop(1, rgba(cMain, 0));
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(ox, oy, flareR, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      // Back rings
      drawRing(ringsCfg[3], 3);
      drawRing(ringsCfg[2], 2);
      drawRing(ringsCfg[1], 1);

      // ---- Central 3D Shaded + Neural Brain Fold Sphere ----
      const brainR = unit * (0.95 + 0.045 * Math.sin(t * 3.4) + 0.06 * speechBurst);
      const bGrad = ctx.createRadialGradient(
        cx - brainR * 0.35,
        cy - brainR * 0.35,
        brainR * 0.06,
        cx,
        cy,
        brainR
      );
      bGrad.addColorStop(0, rgba(cHi, 0.95));
      bGrad.addColorStop(0.45, rgba(cMain, 0.85));
      bGrad.addColorStop(0.85, rgba(violetDeep, 0.65));
      bGrad.addColorStop(1, "rgba(10, 18, 42, 0.15)");

      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, brainR, 0, Math.PI * 2);
      ctx.fill();

      // 3D Neural Cortical Folds (Gyri) on the sphere
      const bRotY = t * 0.45;
      const bRotX = 0.25 + Math.sin(t * 0.3) * 0.22;
      for (let b = 0; b < brainCurves.length; b++) {
        const pts = brainCurves[b];
        ctx.beginPath();
        let started = false;
        let frontSum = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const pr = project3D(p.x * 0.92, p.y * 0.92, p.z * 0.92, bRotX, bRotY, 0, 4.5);
          frontSum += pr.z;
          const sx = cx + pr.px * unit;
          const sy = cy + pr.py * unit;
          if (!started) { ctx.moveTo(sx, sy); started = true; }
          else ctx.lineTo(sx, sy);
        }
        const avgZ = frontSum / pts.length;
        ctx.strokeStyle = avgZ > 0 ? rgba(cHi, 0.62) : rgba(cMain, 0.22);
        ctx.lineWidth = (avgZ > 0 ? 1.7 : 1.0) * dpr;
        ctx.stroke();
      }

      // Front rings
      drawRing(ringsCfg[0], 0);
      drawRing(ringsCfg[4], 4);

      // Equalizer bars animation
      if (hudOverlay) {
        const bars = hudOverlay.querySelectorAll("#hudEqBars span");
        bars.forEach((bar, i) => {
          const hVal = 3 + Math.round(9 * Math.abs(Math.sin(t * (3.2 + i * 0.55) + i)));
          bar.style.height = hVal + "px";
        });
      }

      animId = requestAnimationFrame(frame);
    }

    animId = requestAnimationFrame(frame);
  }

  function updateHudTelemetry() {
    if (!hudOverlay) return;
    const nameEl = hudOverlay.querySelector("#hudDottedName");
    if (nameEl) nameEl.textContent = formatDottedTitle(getAiName());

    const specEl = hudOverlay.querySelector("#hudSubSpec");
    if (specEl) {
      const mood = (document.getElementById("moodHint")?.textContent || "Mood: normal").replace(/^Mood:\s*/i, "");
      const net = navigator.onLine ? "ONLINE" : "OFFLINE";
      specEl.textContent = `${statusLine} • ${mood.toUpperCase()} • ${net}`;
    }

    const respEl = hudOverlay.querySelector("#hudResponsePill");
    if (respEl) {
      respEl.textContent = lastReplyText || "Tap center or 'Chat' for full logs • 'Call' for voice";
    }

    const segs = hudOverlay.querySelectorAll("#hudSegBox i");
    const litCount = Math.max(2, Math.min(8, Math.round((api.state?.energy ?? 0.65) * 8)));
    segs.forEach((el, idx) => el.classList.toggle("on", idx < litCount));
  }

  function mountHudStage() {
    const app = api.ui.slots.app;
    const topSlot = document.getElementById("topSlot");
    if (!app || !topSlot) return;

    if (!hudOverlay) {
      hudOverlay = document.createElement("div");
      hudOverlay.id = "aanyaHudStage";
      hudOverlay.className = "hud-stage";
      hudOverlay.innerHTML = `
        <canvas class="hud-canvas" id="hudCoreCanvasV31"></canvas>
        <div class="hud-vignette"></div>

        <div class="hud-telemetry-top">
          <div class="hud-id-row">
            <span class="hud-pulse-dot"></span>
            <span class="hud-dotted-name" id="hudDottedName">${formatDottedTitle(getAiName())}</span>
            <span class="hud-core-badge" id="hudCoreBadge">STANDBY CORE</span>
            <span class="hud-ver-tag">${HUD_VER}</span>
          </div>
          <div class="hud-sub-spec" id="hudSubSpec">MULTI-MODAL INPUT • STANDBY</div>
          <div class="hud-eq-bars" id="hudEqBars">
            <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
            <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
          </div>
          <div class="hud-micro-code">NEURAL MATRIX // 0x4F9A • SYNC VERIFIED</div>
        </div>

        <div class="hud-right-vertical">BI-DIRECTIONAL LEARNING</div>

        <div class="hud-response-pill" id="hudResponsePill" title="Tap karke full chat kholo">
          Tap center or 'Chat' for full logs • 'Call' for voice
        </div>

        <div class="hud-bottom-bar">
          <div class="hud-telemetry-strip">
            <div style="display:flex;align-items:center;gap:6px">
              <div class="hud-seg-box" id="hudSegBox">
                <i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>
              </div>
              <span>SYS.CORE</span>
            </div>
            <button type="button" class="hud-mini-chip" id="hudStateCycleBtn">Mode: AUTO</button>
          </div>

          <div class="hud-controls-row">
            <button type="button" class="hud-btn" id="hudChatSwitchBtn">Chat</button>
            <button type="button" class="hud-btn glow" id="hudVoiceCallBtn">Call</button>
            <form class="hud-input-form" id="hudCommandForm">
              <input type="text" class="hud-input" id="hudCommandInput" placeholder="Bol ya command de..." autocomplete="off" />
              <button type="submit" class="hud-btn glow">Send</button>
            </form>
          </div>
        </div>
      `;

      topSlot.appendChild(hudOverlay);
      canvasEl = hudOverlay.querySelector("#hudCoreCanvasV31");

      hudOverlay.querySelector("#hudChatSwitchBtn").onclick = () => {
        store.set({ viewMode: "chat" });
        applyViewMode();
      };

      hudOverlay.querySelector("#hudResponsePill").onclick = () => {
        store.set({ viewMode: "chat" });
        applyViewMode();
      };

      hudOverlay.querySelector("#hudVoiceCallBtn").onclick = () => {
        document.getElementById("callBtn")?.click();
      };

      const stateBtn = hudOverlay.querySelector("#hudStateCycleBtn");
      const updateStateLabel = () => {
        const m = (store.get().coreState || "auto").toUpperCase();
        stateBtn.textContent = `Mode: ${m}`;
      };
      updateStateLabel();

      stateBtn.onclick = () => {
        const order = ["auto", "standby", "active"];
        const cur = store.get().coreState || "auto";
        const next = order[(order.indexOf(cur) + 1) % order.length];
        store.set({ coreState: next });
        updateStateLabel();
      };

      hudOverlay.querySelector("#hudCommandForm").onsubmit = e => {
        e.preventDefault();
        const inp = hudOverlay.querySelector("#hudCommandInput");
        const val = inp.value.trim();
        if (!val) return;
        inp.value = "";
        speechBurst = 1.0;
        const coreInput = api.ui.slots.userInput;
        const coreForm = api.ui.slots.chatForm;
        if (coreInput && coreForm) {
          coreInput.value = val;
          coreForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        }
      };

      start3DCanvas(canvasEl);
    }

    const subBar = document.getElementById("subBar");
    if (subBar && !document.getElementById("hudReturnBtn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "hudReturnBtn";
      btn.className = "btn-sm";
      btn.style.padding = "2px 8px";
      btn.style.fontSize = "10.5px";
      btn.textContent = "3D HUD";
      btn.onclick = () => {
        store.set({ viewMode: "hud" });
        applyViewMode();
      };
      subBar.appendChild(btn);
    }

    updateHudTelemetry();
  }

  function applyViewMode() {
    const app = api.ui.slots.app;
    if (!app) return;
    const isHud = (store.get().viewMode || "hud") === "hud";
    app.classList.toggle("hud-mode-active", isHud);
    if (hudOverlay) hudOverlay.style.display = isHud ? "flex" : "none";
    updateHudTelemetry();
  }

  api.on("message:bubble", ({ text, sender }) => {
    if (sender === "bot" && text) {
      lastReplyText = text;
      speechBurst = 1.0;
    }
    updateHudTelemetry();
  });

  api.on("mood:updated", () => updateHudTelemetry());
  api.on("chat:rendered", () => updateHudTelemetry());

  api.registerCommand("hud", "3D Holographic HUD aur Chat view switch karo", arg => {
    const a = (arg || "").trim().toLowerCase();
    if (a === "chat") store.set({ viewMode: "chat" });
    else if (a === "core" || a === "hud" || a === "globe") store.set({ viewMode: "hud" });
    else store.set({ viewMode: store.get().viewMode === "hud" ? "chat" : "hud" });
    applyViewMode();
  });

  const statusObs = new MutationObserver(() => {
    const st = document.getElementById("statusHint")?.textContent || "online";
    statusLine = st === "typing..." ? "NEURAL SYNTHESIS IN PROGRESS" : "MULTI-MODAL INPUT • READY";
    updateHudTelemetry();
  });

  function init() {
    mountHudStage();
    applyViewMode();
    const stEl = document.getElementById("statusHint");
    if (stEl) statusObs.observe(stEl, { childList: true, characterData: true, subtree: true });
  }

  init();
  api.on("app:init", init);
});
