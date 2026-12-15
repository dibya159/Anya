AanyaBridge.register("hud_core_ui", api => {
  const store = api.store({
    viewMode: "hud",   // 'hud' | 'chat'
    coreState: "auto"  // 'auto' (standby violet <-> active cyan) | 'standby' | 'active'
  });

  const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

  let hudOverlay = null;
  let renderer = null;
  let rafId = null;
  let energyTarget = 0.0; // 0 = Violet/Purple Gyroscopic Standby, 1 = Electric Cyan Concentric Active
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

  api.ui.addStyle("hud-webgl-styles", `
    #appRoot.hud-mode-active {
      background: radial-gradient(circle at 50% 48%, #071226 0%, #030712 62%, #010308 100%) !important;
    }

    #appRoot.hud-mode-active #subBar,
    #appRoot.hud-mode-active #chatBox,
    #appRoot.hud-mode-active #chatForm {
      display: none !important;
    }

    #appRoot.hud-mode-active .header {
      background: rgba(2, 5, 13, 0.55) !important;
      border-bottom: 1px solid rgba(56, 189, 248, 0.12) !important;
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

    .hud-gl-mount {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 1;
    }

    .hud-gl-mount canvas {
      width: 100% !important;
      height: 100% !important;
      display: block;
    }

    /* Subtle sci-fi scanline & vignette overlay */
    .hud-vignette {
      position: absolute;
      inset: 0;
      z-index: 2;
      pointer-events: none;
      background:
        radial-gradient(circle at 50% 48%, transparent 45%, rgba(1, 3, 9, 0.72) 100%),
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.012) 0px, rgba(255, 255, 255, 0.012) 1px, transparent 1px, transparent 3px);
    }

    /* Top-Left Telemetry Block (Exact Video Layout) */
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
      transition: text-shadow 0.4s;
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
      transition: all 0.4s;
    }
    .hud-stage.is-cyan .hud-core-badge {
      background: rgba(34, 211, 238, 0.16);
      border-color: rgba(34, 211, 238, 0.5);
      color: #a5f3fc;
    }

    .hud-sub-spec {
      font-size: 8.5px;
      letter-spacing: 1.5px;
      color: rgba(203, 213, 225, 0.72);
      text-transform: uppercase;
    }

    /* Spectrum equalizer bars under title (seen in video top-left) */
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
      transition: background 0.4s, height 0.18s;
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

    /* Right-side vertical label (BI-DIRECTIONAL LEARNING) */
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

    /* Floating Response Pill above bottom deck */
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
      transition: border-color 0.4s, transform 0.15s;
    }
    .hud-stage.is-cyan .hud-response-pill {
      border-color: rgba(34, 211, 238, 0.38);
    }
    .hud-response-pill:active {
      transform: scale(0.97);
    }

    /* Bottom HUD Strip (Exact Segmented Meter + Micro Icons + Quick Input) */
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
      transition: background 0.3s, box-shadow 0.3s;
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
    .hud-mini-chip:hover {
      border-color: #38bdf8;
      color: #fff;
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
      transition: all 0.2s;
    }
    .hud-btn:active { transform: scale(0.95); }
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
    .hud-input:focus {
      border-color: #22d3ee !important;
    }
  `);

  // ---------- Soft Radial Glow Texture Generator for Additive Flares & Stars ----------
  function createGlowTexture(THREE, size = 128, innerStop = 0.08) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    const half = size / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(innerStop, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.28)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // ---------- Build Segmented 3D HUD Ring Mesh ----------
  function buildHudRing(THREE, {
    radius,
    tubeWidth,
    segments = 48,
    gapRatio = 0.22,
    tickEvery = 4,
    tickLen = 0.14,
    opacity = 0.85
  }) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const thinMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: opacity * 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const step = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i++) {
      // Create asymmetric sci-fi cutouts like video HUD rings
      if (segments >= 24 && (i % 9 === 8 || i % 13 === 11)) continue;

      const arcLen = step * (1 - gapRatio);
      const startAng = i * step;
      const geo = new THREE.RingGeometry(radius - tubeWidth * 0.5, radius + tubeWidth * 0.5, 6, 1, startAng, arcLen);
      group.add(new THREE.Mesh(geo, mat));

      // Outer/inner caliper ticks on select segments
      if (tickEvery > 0 && i % tickEvery === 0) {
        const tGeo = new THREE.PlaneGeometry(tubeWidth * 0.45, tickLen);
        const tMesh = new THREE.Mesh(tGeo, thinMat);
        const midAng = startAng + arcLen * 0.5;
        const rTick = radius + tubeWidth * 0.5 + tickLen * 0.55;
        tMesh.position.set(Math.cos(midAng) * rTick, Math.sin(midAng) * rTick, 0);
        tMesh.rotation.z = midAng - Math.PI * 0.5;
        group.add(tMesh);
      }
    }

    // Fine continuous hairline guide ring
    const linePts = [];
    for (let j = 0; j <= 128; j++) {
      const a = (j / 128) * Math.PI * 2;
      linePts.push(new THREE.Vector3(Math.cos(a) * (radius + tubeWidth * 0.85), Math.sin(a) * (radius + tubeWidth * 0.85), 0));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: opacity * 0.35,
      blending: THREE.AdditiveBlending
    });
    group.add(new THREE.Line(lineGeo, lineMat));

    group.userData.mats = [mat, thinMat, lineMat];
    return group;
  }

  // ---------- Initialize True 3D WebGL Holographic Scene ----------
  async function initWebGLCore(mountEl) {
    let THREE;
    try {
      THREE = await import(THREE_CDN);
    } catch (e) {
      mountEl.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:#7dd3fc;font-family:monospace;font-size:12px">3D WebGL Engine Offline — Core Ready</div>`;
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0, 8.6);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    mountEl.innerHTML = "";
    mountEl.appendChild(renderer.domElement);

    const glowTex = createGlowTexture(THREE, 128, 0.06);
    const starTex = createGlowTexture(THREE, 64, 0.12);

    // 1. Deep 3D Volumetric Starfield
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 2.4 + Math.random() * 8.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi) - 1.5;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.085,
      map: starTex,
      color: 0xc4b5fd,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const starField = new THREE.Points(starGeo, starMat);
    scene.add(starField);

    // 2. Central 3D Neural Brain / Plasma Globe (Custom GLSL Gyri/Sulci Shader)
    const brainUniforms = {
      uTime: { value: 0 },
      uEnergy: { value: 0 }, // 0 = violet/magenta brain, 1 = bright cyan/white-hot plasma
      uPulse: { value: 0 }
    };

    const brainMat = new THREE.ShaderMaterial({
      uniforms: brainUniforms,
      transparent: true,
      vertexShader: `
        uniform float uTime;
        uniform float uEnergy;
        uniform float uPulse;
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;

        // 3D trigonometric cortical fold displacement
        float corticalFold(vec3 p, float t) {
          float f1 = sin(p.x * 6.5 + t * 1.4) * cos(p.y * 6.5 - t * 1.1) * sin(p.z * 6.5 + t * 0.9);
          float f2 = sin((p.x + p.y) * 11.0 - t * 1.8) * cos((p.y - p.z) * 11.0 + t * 1.5);
          return f1 * 0.65 + f2 * 0.35;
        }

        void main() {
          vPos = position;
          float fold = corticalFold(normalize(position), uTime);
          float amp = 0.055 + 0.03 * uEnergy + 0.025 * uPulse;
          vec3 displaced = position + normal * (fold * amp);

          vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPosition.xyz);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uEnergy;
        uniform float uPulse;
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;

        float ridgePattern(vec3 p, float t) {
          vec3 q = p * 4.8;
          float n1 = sin(q.x + sin(q.y * 1.3 + t * 1.2)) + cos(q.y + sin(q.z * 1.3 - t * 1.0)) + sin(q.z + cos(q.x * 1.3 + t * 0.9));
          float n2 = sin(q.x * 2.1 - t * 1.6) * cos(q.y * 2.1 + t * 1.3) * sin(q.z * 2.1);
          float wave = abs(n1 * 0.33 + n2 * 0.45);
          // Sharp glowing neural ridges (gyri) vs deep sulci valleys
          return smoothstep(0.14, 0.58, 1.0 - wave);
        }

        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewDir);
          float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.4);

          float ridges = ridgePattern(normalize(vPos), uTime);
          float pulseWave = 0.5 + 0.5 * sin(uTime * 3.5 + vPos.y * 5.0);

          // Standby Palette (Deep Indigo -> Electric Violet -> Neon Magenta/Pink)
          vec3 vDeep = vec3(0.09, 0.04, 0.24);
          vec3 vMid  = vec3(0.48, 0.14, 0.88);
          vec3 vHigh = vec3(0.95, 0.42, 0.98);

          // Active Palette (Deep Cobalt -> Electric Cyan -> White-Hot Plasma)
          vec3 cDeep = vec3(0.02, 0.20, 0.42);
          vec3 cMid  = vec3(0.08, 0.78, 0.96);
          vec3 cHigh = vec3(0.88, 0.98, 1.00);

          vec3 deepCol = mix(vDeep, cDeep, uEnergy);
          vec3 midCol  = mix(vMid,  cMid,  uEnergy);
          vec3 highCol = mix(vHigh, cHigh, uEnergy);

          vec3 col = mix(deepCol, midCol, ridges);
          col = mix(col, highCol, pow(ridges, 2.4) * (0.65 + 0.35 * pulseWave + 0.25 * uPulse));
          col += highCol * fresnel * (0.95 + 0.45 * uEnergy);

          gl_FragColor = vec4(col, 0.96);
        }
      `
    });

    const brainGeo = new THREE.IcosahedronGeometry(0.86, 5);
    const brainMesh = new THREE.Mesh(brainGeo, brainMat);
    scene.add(brainMesh);

    // Soft atmospheric halo sprite around the brain core
    const coreHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const coreHalo = new THREE.Sprite(coreHaloMat);
    coreHalo.scale.set(3.4, 3.4, 1);
    scene.add(coreHalo);

    // 3. 5 Multi-Axis 3D Mechanical Holographic Gimbal Rings
    const ringSystem = new THREE.Group();
    scene.add(ringSystem);

    const ringSpecs = [
      { radius: 1.24, tubeWidth: 0.075, segments: 24, gapRatio: 0.26, tickEvery: 3, tickLen: 0.11, opacity: 0.90 },
      { radius: 1.54, tubeWidth: 0.115, segments: 36, gapRatio: 0.20, tickEvery: 3, tickLen: 0.14, opacity: 0.85 },
      { radius: 1.88, tubeWidth: 0.095, segments: 48, gapRatio: 0.24, tickEvery: 4, tickLen: 0.13, opacity: 0.80 },
      { radius: 2.22, tubeWidth: 0.130, segments: 32, gapRatio: 0.18, tickEvery: 2, tickLen: 0.16, opacity: 0.75 },
      { radius: 2.56, tubeWidth: 0.045, segments: 72, gapRatio: 0.32, tickEvery: 6, tickLen: 0.10, opacity: 0.65 }
    ];

    const rings = ringSpecs.map(spec => {
      const r = buildHudRing(THREE, spec);
      ringSystem.add(r);
      return r;
    });

    // 4. Glowing Orbital Lens-Flare Nodes (seen orbiting on the cyan/purple rings in video)
    const flareOrbs = [
      { ringIdx: 1, speed: 1.15, offset: 0.4, size: 0.95 },
      { ringIdx: 2, speed: -0.85, offset: 2.3, size: 1.15 },
      { ringIdx: 3, speed: 0.65, offset: 4.1, size: 0.85 }
    ].map(cfg => {
      const spMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sp = new THREE.Sprite(spMat);
      sp.scale.set(cfg.size, cfg.size, 1);
      rings[cfg.ringIdx].add(sp);
      return { sprite: sp, mat: spMat, r: ringSpecs[cfg.ringIdx].radius, speed: cfg.speed, offset: cfg.offset };
    });

    function resizeRenderer() {
      if (!renderer || !mountEl) return;
      const rect = mountEl.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Scale distance nicely for narrow mobile portrait vs tablet/wide screens
      camera.position.z = camera.aspect < 0.62 ? 9.4 : 7.8;
      camera.updateProjectionMatrix();
    }

    resizeRenderer();
    window.addEventListener("resize", resizeRenderer);

    const colViolet = new THREE.Color(0x9333ea);
    const colPink = new THREE.Color(0xe879f9);
    const colCyan = new THREE.Color(0x22d3ee);
    const colIce = new THREE.Color(0xa5f3fc);
    const tmpColor = new THREE.Color();
    const tmpThin = new THREE.Color();

    let clock = 0;
    function animate() {
      rafId = requestAnimationFrame(animate);
      clock += 0.016;

      // Determine target state: Auto oscillates like video (Standby Purple <-> Active Cyan), or responds to typing/call
      const mode = store.get().coreState || "auto";
      const callOpen = document.getElementById("call")?.hidden === false;
      const isTyping = document.getElementById("statusHint")?.textContent === "typing...";

      if (mode === "standby") {
        energyTarget = 0.0;
      } else if (mode === "active" || callOpen || isTyping) {
        energyTarget = 1.0;
      } else {
        // Video-like smooth cycle: ~4s violet gyroscopic standby -> ~5s cyan active core
        const wave = Math.sin(clock * 0.62);
        energyTarget = wave > -0.15 ? 1.0 : 0.0;
      }

      energyCurrent += (energyTarget - energyCurrent) * 0.045;
      speechBurst = Math.max(0, speechBurst - 0.018);

      // Update HUD DOM theme class to match 3D core state
      if (hudOverlay) {
        const isCyanNow = energyCurrent > 0.52;
        hudOverlay.classList.toggle("is-cyan", isCyanNow);
        const badge = hudOverlay.querySelector("#hudCoreBadge");
        if (badge) badge.textContent = isCyanNow ? "ACTIVE CORE" : "STANDBY CORE";
      }

      // Update Brain Shader
      brainUniforms.uTime.value = clock;
      brainUniforms.uEnergy.value = energyCurrent;
      brainUniforms.uPulse.value = speechBurst;

      const scaleBreath = 1.0 + 0.045 * Math.sin(clock * 3.2) + 0.06 * speechBurst;
      brainMesh.scale.setScalar(scaleBreath);
      brainMesh.rotation.y = clock * 0.35;
      brainMesh.rotation.x = Math.sin(clock * 0.25) * 0.22;

      // Core Halo Color & Size
      tmpColor.copy(colViolet).lerp(colCyan, energyCurrent);
      coreHaloMat.color.copy(tmpColor);
      coreHaloMat.opacity = 0.58 + 0.28 * energyCurrent + 0.15 * Math.sin(clock * 4);
      const haloSize = (3.2 + 0.9 * energyCurrent + 0.4 * speechBurst);
      coreHalo.scale.set(haloSize, haloSize, 1);

      // Ring Colors & 3D Gyroscopic Morphing (Standby = dramatic 3D tilted gimbal; Active = aligned concentric HUD rings)
      const tiltFactor = 1.0 - energyCurrent * 0.76; // 1.0 in purple gyro mode, 0.24 in cyan concentric mode

      rings[0].rotation.set(
        (0.95 * Math.sin(clock * 0.45) + 0.55) * tiltFactor,
        (0.85 * Math.cos(clock * 0.38)) * tiltFactor,
        clock * 0.55
      );
      rings[1].rotation.set(
        (-0.85 * Math.cos(clock * 0.35) - 0.4) * tiltFactor,
        (1.05 * Math.sin(clock * 0.42)) * tiltFactor,
        -clock * 0.42
      );
      rings[2].rotation.set(
        (0.65 * Math.sin(clock * 0.30 + 1.1)) * tiltFactor,
        (-0.75 * Math.cos(clock * 0.33)) * tiltFactor,
        clock * 0.28
      );
      rings[3].rotation.set(
        (-0.55 * Math.cos(clock * 0.26)) * tiltFactor,
        (0.60 * Math.sin(clock * 0.28)) * tiltFactor,
        -clock * 0.18
      );
      rings[4].rotation.set(
        0.22 * tiltFactor,
        -0.25 * tiltFactor,
        clock * 0.12
      );

      tmpColor.copy(colViolet).lerp(colCyan, energyCurrent);
      tmpThin.copy(colPink).lerp(colIce, energyCurrent);

      for (const r of rings) {
        const [m1, m2, m3] = r.userData.mats;
        m1.color.copy(tmpColor);
        m2.color.copy(tmpThin);
        m3.color.copy(tmpThin);
      }

      // Orbiting Flare Nodes
      for (const fl of flareOrbs) {
        const ang = clock * fl.speed + fl.offset;
        fl.sprite.position.set(Math.cos(ang) * fl.r, Math.sin(ang) * fl.r, 0.02);
        fl.mat.color.copy(tmpThin);
        const fScale = fl.size * (0.75 + 0.45 * energyCurrent);
        fl.sprite.scale.set(fScale, fScale, 1);
      }

      // Starfield slow rotation & color shift
      starField.rotation.y = clock * 0.045;
      starField.rotation.x = clock * 0.02;
      starMat.color.copy(tmpThin);

      // Animate top-left micro equalizer bars
      if (hudOverlay) {
        const bars = hudOverlay.querySelectorAll("#hudEqBars span");
        bars.forEach((b, idx) => {
          const hVal = 3 + Math.round(9 * Math.abs(Math.sin(clock * (3.5 + idx * 0.7) + idx)));
          b.style.height = hVal + "px";
        });
      }

      renderer.render(scene, camera);
    }

    animate();
  }

  // ---------- Mount & Sync HUD Overlay ----------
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
        <div class="hud-gl-mount" id="hudGlMount"></div>
        <div class="hud-vignette"></div>

        <div class="hud-telemetry-top">
          <div class="hud-id-row">
            <span class="hud-pulse-dot"></span>
            <span class="hud-dotted-name" id="hudDottedName">${formatDottedTitle(getAiName())}</span>
            <span class="hud-core-badge" id="hudCoreBadge">STANDBY CORE</span>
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

      initWebGLCore(hudOverlay.querySelector("#hudGlMount"));
    }

    // Sub-bar toggle button to switch back from Chat view to 3D HUD view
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
