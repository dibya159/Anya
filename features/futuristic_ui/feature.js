AanyaBridge.register("futuristic_ui", api => {
  const store = api.store({
    aiName: "Aanya",
    aiAvatar: "",
    userAvatar: ""
  });

  // Built-in Futuristic Holographic AI Avatar (SVG Data URI)
  const DEFAULT_AI_AVATAR = "data:image/svg+xml;utf8," + encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <defs>
        <radialGradient id="bg" cx="35%" cy="25%" r="75%">
          <stop offset="0%" stop-color="#3b0764"/>
          <stop offset="55%" stop-color="#1e1b4b"/>
          <stop offset="100%" stop-color="#090d16"/>
        </radialGradient>
        <linearGradient id="neon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f472b6"/>
          <stop offset="50%" stop-color="#c084fc"/>
          <stop offset="100%" stop-color="#38bdf8"/>
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="60" fill="url(#bg)"/>
      <circle cx="60" cy="60" r="52" fill="none" stroke="url(#neon)" stroke-width="2" stroke-dasharray="10 6" opacity="0.7"/>
      <circle cx="60" cy="46" r="19" fill="url(#neon)" opacity="0.92"/>
      <path d="M27 102c4-21 18-31 33-31s29 10 33 31" fill="url(#neon)" opacity="0.88"/>
      <circle cx="53" cy="44" r="2.6" fill="#090d16"/>
      <circle cx="67" cy="44" r="2.6" fill="#090d16"/>
      <path d="M55 52q5 4 10 0" stroke="#090d16" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    </svg>
  `);

  const DEFAULT_USER_AVATAR = "data:image/svg+xml;utf8," + encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <defs>
        <linearGradient id="ubg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
        <linearGradient id="uneon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#818cf8"/>
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="60" fill="url(#ubg)"/>
      <circle cx="60" cy="45" r="18" fill="url(#uneon)"/>
      <path d="M28 102c4-20 17-30 32-30s28 10 32 30" fill="url(#uneon)"/>
    </svg>
  `);

  // ---------- Image Compressor (Gallery pic -> lightweight localStorage JPEG) ----------
  function compressImage(file, size = 180) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Image read nahi ho paayi"));
      reader.onload = e => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image"));
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Inject Futuristic Cyber-Glass Theme & Advanced Animations ----------
  api.ui.addStyle("futuristic-core", `
    :root {
      --f-pink: #f472b6;
      --f-pink-glow: rgba(244, 114, 182, 0.45);
      --f-cyan: #38bdf8;
      --f-cyan-glow: rgba(56, 189, 248, 0.35);
      --f-violet: #a855f7;
      --f-bg: #050814;
      --f-glass: rgba(13, 19, 38, 0.78);
      --f-border: rgba(148, 163, 184, 0.16);
    }

    body {
      background: radial-gradient(circle at 20% 15%, #131b3a 0%, #050814 55%, #02040a 100%) !important;
      overflow: hidden;
    }

    /* Main App Container + Ambient Animated Nebula & Cyber Grid */
    #appRoot {
      position: relative;
      background: linear-gradient(180deg, rgba(9, 13, 28, 0.92) 0%, rgba(6, 10, 22, 0.96) 100%) !important;
      border-left: 1px solid rgba(56, 189, 248, 0.14) !important;
      border-right: 1px solid rgba(244, 114, 182, 0.14) !important;
      box-shadow: 0 0 60px rgba(0, 0, 0, 0.85), inset 0 0 40px rgba(56, 189, 248, 0.03);
    }

    #appRoot::before {
      content: "";
      position: absolute;
      inset: -40%;
      background:
        radial-gradient(circle at 30% 30%, var(--aura-1, rgba(244, 114, 182, 0.09)), transparent 42%),
        radial-gradient(circle at 75% 70%, var(--aura-2, rgba(56, 189, 248, 0.08)), transparent 45%);
      animation: fAuroraDrift 16s ease-in-out infinite alternate;
      pointer-events: none;
      z-index: 0;
    }

    #appRoot::after {
      content: "";
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(56, 189, 248, 0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(244, 114, 182, 0.03) 1px, transparent 1px);
      background-size: 28px 28px;
      mask-image: radial-gradient(circle at center, black 35%, transparent 90%);
      -webkit-mask-image: radial-gradient(circle at center, black 35%, transparent 90%);
      animation: fGridPan 24s linear infinite;
      pointer-events: none;
      z-index: 0;
    }

    @keyframes fAuroraDrift {
      0% { transform: translate(-4%, -3%) rotate(0deg) scale(1); }
      50% { transform: translate(3%, 4%) rotate(6deg) scale(1.06); }
      100% { transform: translate(-2%, 2%) rotate(-4deg) scale(1.02); }
    }
    @keyframes fGridPan {
      0% { background-position: 0 0, 0 0; }
      100% { background-position: 28px 28px, 28px 28px; }
    }

    /* Mood-reactive ambient states */
    #appRoot[data-mood-tone="angry"] {
      --aura-1: rgba(239, 68, 68, 0.16);
      --aura-2: rgba(249, 115, 22, 0.10);
    }
    #appRoot[data-mood-tone="happy"] {
      --aura-1: rgba(244, 114, 182, 0.16);
      --aura-2: rgba(168, 85, 247, 0.13);
    }

    /* ---------- Ultra-Clean Futuristic Header ---------- */
    .header {
      position: relative;
      z-index: 5;
      background: rgba(8, 12, 26, 0.82) !important;
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-bottom: 1px solid rgba(244, 114, 182, 0.2) !important;
      padding: 10px 14px !important;
      box-shadow: 0 4px 24px rgba(0, 0, 0, 0.35);
    }

    .header::after {
      content: "";
      position: absolute;
      left: 0; right: 0; bottom: -1px;
      height: 1.5px;
      background: linear-gradient(90deg, transparent, var(--f-cyan), var(--f-pink), var(--f-violet), transparent);
      background-size: 200% 100%;
      animation: fLaserScan 4.5s linear infinite;
    }
    @keyframes fLaserScan {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }

    /* Hide old cluttered header controls cleanly */
    #headerControls {
      display: none !important;
    }

    .brand {
      gap: 11px !important;
      width: 100%;
    }

    #menuBtn {
      width: 36px !important;
      height: 36px !important;
      border-radius: 11px !important;
      background: rgba(30, 41, 59, 0.55) !important;
      border: 1px solid rgba(56, 189, 248, 0.25) !important;
      color: #e2e8f0 !important;
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s, box-shadow 0.2s;
    }
    #menuBtn:hover, #menuBtn:active {
      transform: scale(0.94);
      border-color: var(--f-pink) !important;
      box-shadow: 0 0 14px var(--f-pink-glow);
    }

    /* Hide legacy small pink dot */
    .brand .dot {
      display: none !important;
    }

    /* Futuristic Pink-Ringed AI Avatar in Header */
    .f-ai-avatar-wrap {
      position: relative;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      padding: 2px;
      background: conic-gradient(from 0deg, #f472b6, #ec4899, #38bdf8, #a855f7, #f472b6);
      animation: fOrbitSpin 5s linear infinite;
      box-shadow: 0 0 16px rgba(244, 114, 182, 0.45);
      flex-shrink: 0;
      cursor: pointer;
    }
    .f-ai-avatar-wrap::after {
      content: "";
      position: absolute;
      bottom: 0;
      right: 0;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #10b981;
      border: 2px solid #090d16;
      box-shadow: 0 0 8px #10b981;
      animation: fPulseDot 2s ease-in-out infinite;
    }
    .f-ai-avatar-img {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: cover;
      display: block;
      background: #090d16;
      animation: fOrbitCounterSpin 5s linear infinite;
    }
    @keyframes fOrbitSpin { to { transform: rotate(360deg); } }
    @keyframes fOrbitCounterSpin { to { transform: rotate(-360deg); } }
    @keyframes fPulseDot {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.25); opacity: 0.75; }
    }

    .f-brand-info {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }
    .f-ai-title {
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.3px;
      background: linear-gradient(90deg, #ffffff 0%, #fbcfe8 55%, #bae6fd 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .f-ai-sub {
      font-size: 10.5px;
      color: #94a3b8;
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 2px;
      letter-spacing: 0.4px;
    }
    .f-eq {
      display: inline-flex;
      align-items: flex-end;
      gap: 1.5px;
      height: 9px;
    }
    .f-eq i {
      width: 2px;
      background: var(--f-pink);
      border-radius: 2px;
      animation: fEqBar 1.1s ease-in-out infinite;
    }
    .f-eq i:nth-child(2) { animation-delay: 0.2s; background: var(--f-cyan); }
    .f-eq i:nth-child(3) { animation-delay: 0.4s; }
    @keyframes fEqBar {
      0%, 100% { height: 3px; }
      50% { height: 9px; }
    }

    /* ---------- Sub-bar Glass ---------- */
    #subBar {
      position: relative;
      z-index: 4;
      background: rgba(11, 17, 34, 0.7) !important;
      backdrop-filter: blur(10px);
      border-bottom: 1px solid rgba(56, 189, 248, 0.1) !important;
      font-size: 11.5px !important;
      padding: 5px 14px !important;
    }
    .token-pill {
      background: rgba(6, 78, 59, 0.35) !important;
      border: 1px solid rgba(52, 211, 153, 0.35) !important;
      box-shadow: 0 0 10px rgba(52, 211, 153, 0.12);
    }

    /* ---------- Messages Area & 3D Spring Bubbles ---------- */
    #chatBox {
      position: relative;
      z-index: 2;
      scroll-behavior: smooth;
      padding: 16px 14px !important;
      gap: 10px !important;
    }

    .msg {
      position: relative;
      overflow: hidden;
      border-radius: 18px !important;
      padding: 11px 15px !important;
      font-size: 14.5px !important;
      animation: fMsgSpring 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
      transition: transform 0.18s ease, box-shadow 0.2s ease;
      cursor: pointer;
    }
    .msg:active {
      transform: scale(0.985);
    }

    @keyframes fMsgSpring {
      0% {
        opacity: 0;
        transform: translateY(14px) scale(0.93);
        filter: blur(4px);
      }
      70% {
        opacity: 1;
        transform: translateY(-2px) scale(1.01);
        filter: blur(0);
      }
      100% {
        opacity: 1;
        transform: translateY(0) scale(1);
        filter: blur(0);
      }
    }

    .msg.user {
      background: linear-gradient(135deg, #2563eb 0%, #4f46e5 55%, #7c3aed 100%) !important;
      border: 1px solid rgba(147, 197, 253, 0.28);
      border-bottom-right-radius: 5px !important;
      box-shadow: 0 6px 20px rgba(59, 130, 246, 0.25);
    }

    .msg.bot {
      background: linear-gradient(145deg, rgba(24, 33, 56, 0.88), rgba(15, 23, 42, 0.92)) !important;
      backdrop-filter: blur(12px);
      border: 1px solid rgba(244, 114, 182, 0.22);
      border-bottom-left-radius: 5px !important;
      box-shadow: 0 6px 22px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.06);
    }

    /* Subtle holographic sweep across bot bubbles */
    .msg.bot::before {
      content: "";
      position: absolute;
      top: 0; left: -120%;
      width: 60%;
      height: 100%;
      background: linear-gradient(90deg, transparent, rgba(244, 114, 182, 0.08), transparent);
      transform: skewX(-20deg);
      animation: fBubbleSheen 7s ease-in-out infinite;
      pointer-events: none;
    }
    @keyframes fBubbleSheen {
      0%, 75% { left: -120%; }
      100% { left: 160%; }
    }

    /* Tap ripple effect */
    .f-ripple {
      position: absolute;
      border-radius: 50%;
      transform: scale(0);
      background: rgba(255, 255, 255, 0.22);
      animation: fRippleAnim 0.55s ease-out forwards;
      pointer-events: none;
    }
    @keyframes fRippleAnim {
      to { transform: scale(3.5); opacity: 0; }
    }

    /* Quantum Typing Indicator */
    .msg.typing {
      padding: 14px 18px !important;
      border-color: rgba(56, 189, 248, 0.35) !important;
      box-shadow: 0 0 18px rgba(56, 189, 248, 0.16) !important;
    }
    .msg.typing i {
      width: 7px !important;
      height: 7px !important;
      background: var(--f-pink) !important;
      box-shadow: 0 0 8px var(--f-pink);
      animation: fQuantumPulse 1s ease-in-out infinite !important;
    }
    .msg.typing i:nth-child(2) {
      background: var(--f-cyan) !important;
      box-shadow: 0 0 8px var(--f-cyan);
      animation-delay: 0.18s !important;
    }
    .msg.typing i:nth-child(3) {
      background: var(--f-violet) !important;
      box-shadow: 0 0 8px var(--f-violet);
      animation-delay: 0.36s !important;
    }
    @keyframes fQuantumPulse {
      0%, 100% { transform: translateY(0) scale(0.8); opacity: 0.4; }
      50% { transform: translateY(-5px) scale(1.25); opacity: 1; }
    }

    .note {
      background: rgba(15, 23, 42, 0.65);
      border: 1px solid rgba(148, 163, 184, 0.14);
      border-radius: 999px;
      padding: 4px 12px !important;
      color: #94a3b8 !important;
      animation: fMsgSpring 0.3s ease both;
    }

    /* ---------- Bottom Input Area (Voice Call replaces Mic) ---------- */
    #chatForm.input-area {
      position: relative;
      z-index: 5;
      background: rgba(8, 12, 26, 0.88) !important;
      backdrop-filter: blur(16px);
      border-top: 1px solid rgba(56, 189, 248, 0.18) !important;
      padding: 10px 12px !important;
      gap: 8px !important;
      align-items: center;
    }

    #micBtn {
      display: none !important;
    }

    .f-call-trigger {
      width: 44px;
      height: 44px;
      border-radius: 14px;
      border: 1px solid rgba(56, 189, 248, 0.35);
      background: linear-gradient(145deg, rgba(14, 116, 144, 0.32), rgba(15, 23, 42, 0.85));
      color: #38bdf8;
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 0 14px rgba(56, 189, 248, 0.18);
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s, border-color 0.2s;
    }
    .f-call-trigger:hover, .f-call-trigger:active {
      transform: scale(0.93);
      border-color: var(--f-pink);
      color: var(--f-pink);
      box-shadow: 0 0 18px var(--f-pink-glow);
    }

    #userInput {
      height: 44px;
      border-radius: 14px !important;
      background: rgba(15, 23, 42, 0.82) !important;
      border: 1px solid rgba(148, 163, 184, 0.2) !important;
      padding: 0 15px !important;
      transition: border-color 0.25s, box-shadow 0.25s;
    }
    #userInput:focus {
      border-color: var(--f-pink) !important;
      box-shadow: 0 0 0 3px rgba(244, 114, 182, 0.14), 0 0 18px rgba(244, 114, 182, 0.2) !important;
    }

    #chatForm .send-btn {
      height: 44px;
      padding: 0 18px !important;
      border-radius: 14px !important;
      background: linear-gradient(135deg, #f472b6 0%, #ec4899 50%, #db2777 100%) !important;
      color: #fff !important;
      letter-spacing: 0.3px;
      box-shadow: 0 4px 18px rgba(236, 72, 153, 0.4);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s;
    }
    #chatForm .send-btn:active {
      transform: scale(0.92);
      box-shadow: 0 0 24px rgba(244, 114, 182, 0.75);
    }

    /* ---------- Side Drawer + Custom Bottom Profile/Settings Footer ---------- */
    #drawer.drawer {
      background: rgba(7, 11, 24, 0.94) !important;
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      border-right: 1px solid rgba(56, 189, 248, 0.22) !important;
      box-shadow: 12px 0 40px rgba(0, 0, 0, 0.75);
      transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1) !important;
    }

    #newChatBtn.new-chat {
      background: linear-gradient(135deg, rgba(244, 114, 182, 0.14), rgba(56, 189, 248, 0.12)) !important;
      border: 1px solid rgba(244, 114, 182, 0.35) !important;
      border-radius: 12px !important;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.25);
      transition: transform 0.18s, box-shadow 0.2s;
    }
    #newChatBtn.new-chat:active {
      transform: scale(0.97);
    }

    .chat-item {
      border: 1px solid transparent;
      transition: background 0.2s, border-color 0.2s, transform 0.18s;
    }
    .chat-item.active {
      background: linear-gradient(90deg, rgba(244, 114, 182, 0.16), rgba(30, 41, 59, 0.65)) !important;
      border-color: rgba(244, 114, 182, 0.3);
    }

    /* Drawer Bottom Bar (User Circle + Name Oval + Star Settings) */
    .f-drawer-footer {
      margin-top: auto;
      padding: 12px;
      background: linear-gradient(180deg, rgba(9, 13, 28, 0.6), rgba(5, 8, 20, 0.98));
      border-top: 1px solid rgba(56, 189, 248, 0.2);
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .f-user-pic-btn {
      position: relative;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      padding: 2px;
      border: none;
      background: linear-gradient(135deg, var(--f-cyan), var(--f-pink));
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 0 14px var(--f-cyan-glow);
      transition: transform 0.2s;
    }
    .f-user-pic-btn:active { transform: scale(0.92); }
    .f-user-pic-btn img {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: cover;
      display: block;
      background: #0b1120;
    }
    .f-pic-badge {
      position: absolute;
      bottom: -2px;
      right: -2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #0f172a;
      border: 1px solid var(--f-cyan);
      color: #fff;
      font-size: 10px;
      display: grid;
      place-items: center;
    }

    .f-user-name-pill {
      flex: 1;
      min-width: 0;
      height: 40px;
      border-radius: 999px;
      padding: 0 14px;
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.24);
      color: #f8fafc;
      font-size: 13.5px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      cursor: pointer;
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .f-user-name-pill:hover, .f-user-name-pill:active {
      border-color: var(--f-cyan);
      box-shadow: 0 0 12px var(--f-cyan-glow);
    }
    .f-user-name-pill span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .f-user-name-pill small {
      color: #64748b;
      font-size: 11px;
      flex-shrink: 0;
    }

    .f-star-settings-btn {
      width: 42px;
      height: 42px;
      border-radius: 14px;
      border: 1px solid rgba(244, 114, 182, 0.35);
      background: radial-gradient(circle at 30% 30%, rgba(244, 114, 182, 0.22), rgba(15, 23, 42, 0.9));
      color: #f472b6;
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      box-shadow: 0 0 14px rgba(244, 114, 182, 0.22);
      transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s;
    }
    .f-star-settings-btn svg {
      animation: fStarTwinkle 6s ease-in-out infinite;
    }
    .f-star-settings-btn:hover, .f-star-settings-btn:active {
      transform: rotate(45deg) scale(0.95);
      box-shadow: 0 0 20px var(--f-pink-glow);
    }
    @keyframes fStarTwinkle {
      0%, 100% { transform: scale(1) rotate(0deg); }
      50% { transform: scale(1.12) rotate(18deg); }
    }

    /* ---------- Futuristic Settings Modal & Controls ---------- */
    .modal .box {
      background: rgba(11, 17, 34, 0.94) !important;
      backdrop-filter: blur(20px);
      border: 1px solid rgba(56, 189, 248, 0.28) !important;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8), 0 0 30px rgba(244, 114, 182, 0.15) !important;
      animation: fMsgSpring 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .f-set-section {
      background: rgba(15, 23, 42, 0.65);
      border: 1px solid rgba(148, 163, 184, 0.14);
      border-radius: 12px;
      padding: 11px;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .f-set-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #38bdf8;
      font-weight: 700;
    }
    .f-set-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .f-set-input {
      flex: 1;
      height: 36px;
      padding: 0 11px !important;
      border-radius: 9px !important;
      font-size: 13px !important;
      background: #070b18 !important;
      border: 1px solid #334155 !important;
    }
    .f-set-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .f-tile-btn {
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 11px;
      padding: 10px 11px;
      color: #f1f5f9;
      font-size: 12.5px;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      transition: border-color 0.2s, transform 0.15s, background 0.2s;
    }
    .f-tile-btn:hover, .f-tile-btn:active {
      border-color: var(--f-pink);
      background: rgba(244, 114, 182, 0.1);
      transform: translateY(-1px);
    }
    .f-tile-btn.danger:hover {
      border-color: #ef4444;
      background: rgba(239, 68, 68, 0.14);
      color: #fca5a5;
    }

    /* ---------- Futuristic Voice Call Orb Upgrade ---------- */
    #call.call {
      background: radial-gradient(circle at center, #141836 0%, #050814 75%) !important;
    }
    #orb.orb {
      position: relative;
      background-size: cover !important;
      background-position: center !important;
      box-shadow: 0 0 35px rgba(244, 114, 182, 0.55), inset 0 0 20px rgba(255, 255, 255, 0.25);
      border: 2px solid rgba(244, 114, 182, 0.8) !important;
    }
    #orb.orb::before, #orb.orb::after {
      content: "";
      position: absolute;
      inset: -14px;
      border-radius: 50%;
      border: 1.5px dashed rgba(56, 189, 248, 0.55);
      animation: fOrbitSpin 9s linear infinite;
      pointer-events: none;
    }
    #orb.orb::after {
      inset: -24px;
      border-color: rgba(244, 114, 182, 0.35);
      animation-direction: reverse;
      animation-duration: 14s;
    }
  `);

  // ---------- Helper: Apply Custom AI Name & Avatars Everywhere ----------
  function syncIdentityUI() {
    const cfg = store.get();
    const S = api.state;
    const aiName = (cfg.aiName || "Aanya").trim() || "Aanya";
    const aiSrc = cfg.aiAvatar || DEFAULT_AI_AVATAR;
    const userSrc = cfg.userAvatar || DEFAULT_USER_AVATAR;

    document.title = `${aiName} — Dost AI`;

    const titleEl = document.getElementById("fAiTitle");
    if (titleEl) titleEl.textContent = aiName;

    const aiImg = document.getElementById("fAiAvatarImg");
    if (aiImg) aiImg.src = aiSrc;

    const orb = document.getElementById("orb");
    if (orb) {
      orb.style.backgroundImage = cfg.aiAvatar
        ? `url("${cfg.aiAvatar}")`
        : `radial-gradient(circle at 35% 30%, #f9a8d4, #f472b6 55%, #be185d)`;
    }

    const userImg = document.getElementById("fUserAvatarImg");
    if (userImg) userImg.src = userSrc;

    const userNameLabel = document.getElementById("fUserNameLabel");
    if (userNameLabel) userNameLabel.textContent = S.name || "Dibya";
  }

  // ---------- Build Header Avatar + Title ----------
  function mountHeader() {
    const brand = document.querySelector(".header .brand");
    if (!brand || document.getElementById("fAiAvatarWrap")) return;

    // Hide default plain text span after .dot
    const spans = brand.querySelectorAll(":scope > span:not(.dot)");
    spans.forEach(s => { s.style.display = "none"; });

    const avatarWrap = document.createElement("div");
    avatarWrap.id = "fAiAvatarWrap";
    avatarWrap.className = "f-ai-avatar-wrap";
    avatarWrap.title = "AI Profile & Settings";
    avatarWrap.innerHTML = `<img id="fAiAvatarImg" class="f-ai-avatar-img" alt="AI Avatar" />`;
    avatarWrap.onclick = openSettingsModal;

    const info = document.createElement("div");
    info.className = "f-brand-info";
    info.innerHTML = `
      <div class="f-ai-title" id="fAiTitle">Aanya</div>
      <div class="f-ai-sub">
        <span class="f-eq"><i></i><i></i><i></i></span>
        <span>NEURAL LINK ACTIVE</span>
      </div>
    `;

    brand.append(avatarWrap, info);
  }

  // ---------- Build Bottom Input Voice Call Button (Replacing Mic) ----------
  function mountInputCallButton() {
    const form = api.ui.slots.chatForm;
    const input = api.ui.slots.userInput;
    if (!form || !input || document.getElementById("fCallTrigger")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "fCallTrigger";
    btn.className = "f-call-trigger";
    btn.title = "Voice Call";
    btn.setAttribute("aria-label", "Voice Call");
    btn.innerHTML = `
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
      </svg>
    `;
    btn.onclick = () => document.getElementById("callBtn")?.click();
    form.insertBefore(btn, input);
  }

  // ---------- Build Side Drawer Bottom Footer (User Pic + User Name + Star Settings) ----------
  function mountDrawerFooter() {
    const drawer = document.getElementById("drawer");
    if (!drawer || document.getElementById("fDrawerFooter")) return;

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.hidden = true;
    fileInput.onchange = async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await compressImage(file, 180);
        store.set({ userAvatar: dataUrl });
        syncIdentityUI();
        api.ui.addNote("Tumhari profile photo update ho gayi!");
      } catch (err) {
        api.ui.addNote("Photo set nahi ho paayi: " + err.message);
      }
      fileInput.value = "";
    };

    const footer = document.createElement("div");
    footer.id = "fDrawerFooter";
    footer.className = "f-drawer-footer";
    footer.innerHTML = `
      <button type="button" class="f-user-pic-btn" id="fUserPicBtn" title="Apni photo lagao">
        <img id="fUserAvatarImg" alt="User" />
        <span class="f-pic-badge">+</span>
      </button>
      <button type="button" class="f-user-name-pill" id="fUserNamePill" title="Apna naam badlo">
        <span id="fUserNameLabel">Dibya</span>
        <small>✎</small>
      </button>
      <button type="button" class="f-star-settings-btn" id="fStarSettingsBtn" title="Settings" aria-label="Settings">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2l2.4 5.8L20.5 8.5l-4.5 4.2 1.2 6.1L12 15.8l-5.2 3 1.2-6.1-4.5-4.2 6.1-.7L12 2z"/>
          <circle cx="12" cy="12" r="2.2" fill="currentColor"/>
        </svg>
      </button>
    `;

    drawer.append(fileInput, footer);

    footer.querySelector("#fUserPicBtn").onclick = () => fileInput.click();

    footer.querySelector("#fUserNamePill").onclick = () => {
      const S = api.state;
      const next = prompt("Apna naam likho (AI isi naam se yaad rakhegi):", S.name || "Dibya");
      if (next && next.trim()) {
        S.name = next.trim().slice(0, 30);
        api.save();
        syncIdentityUI();
        api.ui.addNote(`Naam update ho gaya: ${S.name}`);
      }
    };

    footer.querySelector("#fStarSettingsBtn").onclick = () => {
      api.ui.toggleDrawer(false);
      openSettingsModal();
    };
  }

  // ---------- Futuristic Settings Modal (All Moved Options + AI Name & Avatar) ----------
  function openSettingsModal() {
    const S = api.state;
    const cfg = store.get();
    const aiName = cfg.aiName || "Aanya";

    api.ui.openModal({
      title: "✦ System & Identity Settings",
      html: `
        <div class="f-set-section">
          <div class="f-set-label">AI Identity & Avatar</div>
          <div class="f-set-row">
            <input type="text" id="fSetAiName" class="f-set-input" value="${aiName.replace(/"/g, "&quot;")}" placeholder="AI ka naam..." maxlength="24" />
            <button type="button" class="send-btn" id="fSaveAiNameBtn" style="height:36px;padding:0 13px;font-size:12px">Save</button>
          </div>
          <div class="f-set-row">
            <input type="file" id="fAiAvatarFile" accept="image/*" hidden />
            <button type="button" class="btn-sm" id="fUploadAiAvatarBtn" style="flex:1">AI Avatar Photo Lagao</button>
            <button type="button" class="btn-sm" id="fResetAiAvatarBtn">Default Avatar</button>
          </div>
        </div>

        <div class="f-set-section">
          <div class="f-set-label">Neural Engine (Model)</div>
          <select id="fSetModel" style="width:100%;height:38px;border-radius:10px;background:#070b18;border:1px solid #334155">
            <option value="gemini-3-flash-preview" ${S.model === "gemini-3-flash-preview" ? "selected" : ""}>Gemini 3 Flash</option>
            <option value="gemini-3.1-pro-preview" ${S.model === "gemini-3.1-pro-preview" ? "selected" : ""}>Gemini 3.1 Pro</option>
            <option value="gemini-3.1-flash-lite-preview" ${S.model === "gemini-3.1-flash-lite-preview" ? "selected" : ""}>Gemini 3.1 Flash-Lite</option>
          </select>
        </div>

        <div class="f-set-grid">
          <button type="button" class="f-tile-btn" id="fSetVoiceBtn">
            <span>Voice Reply</span>
            <span style="color:#f472b6">${S.voice ? "ON" : "OFF"}</span>
          </button>
          <button type="button" class="f-tile-btn" id="fSetKeyBtn">
            <span>API Keys</span>
            <span style="color:#38bdf8">${S.keys.length}</span>
          </button>
          <button type="button" class="f-tile-btn" id="fSetMemBtn">
            <span>Memory Vault</span>
            <span style="color:#a855f7">${S.facts.length + S.pins.length}</span>
          </button>
          <button type="button" class="f-tile-btn" id="fSetPluginsBtn">
            <span>Plugins</span>
            <span style="color:#34d399">Bridge</span>
          </button>
        </div>

        <button type="button" class="f-tile-btn danger" id="fSetResetBtn" style="justify-content:center">
          <span>Reset All Chats & Memory</span>
        </button>
      `,
      onMount(body) {
        // 1. Change AI Name
        body.querySelector("#fSaveAiNameBtn").onclick = () => {
          const val = body.querySelector("#fSetAiName").value.trim();
          if (!val) return;
          store.set({ aiName: val.slice(0, 24) });
          syncIdentityUI();
          api.ui.addNote(`AI ka naam ab "${val}" set ho gaya hai!`);
        };

        // 2. Upload / Reset AI Avatar
        const aiFile = body.querySelector("#fAiAvatarFile");
        body.querySelector("#fUploadAiAvatarBtn").onclick = () => aiFile.click();
        aiFile.onchange = async e => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const dataUrl = await compressImage(file, 200);
            store.set({ aiAvatar: dataUrl });
            syncIdentityUI();
            api.ui.addNote(`${store.get().aiName} ka naya avatar lag gaya!`);
          } catch (err) {
            api.ui.addNote("Avatar error: " + err.message);
          }
          aiFile.value = "";
        };
        body.querySelector("#fResetAiAvatarBtn").onclick = () => {
          store.set({ aiAvatar: "" });
          syncIdentityUI();
          api.ui.addNote("Default holographic avatar wapas set kar diya.");
        };

        // 3. Model Sync
        body.querySelector("#fSetModel").onchange = e => {
          const origSelect = document.getElementById("modelSelect");
          if (origSelect) {
            origSelect.value = e.target.value;
            origSelect.dispatchEvent(new Event("change"));
          } else {
            S.model = e.target.value;
            api.save();
          }
        };

        // 4. Voice Toggle Sync
        body.querySelector("#fSetVoiceBtn").onclick = () => {
          document.getElementById("voiceBtn")?.click();
          openSettingsModal();
        };

        // 5. API Keys Modal
        body.querySelector("#fSetKeyBtn").onclick = () => {
          api.ui.closeModal();
          document.getElementById("keyBtn")?.click();
        };

        // 6. Memory Alert
        body.querySelector("#fSetMemBtn").onclick = () => {
          api.ui.closeModal();
          document.getElementById("memBtn")?.click();
        };

        // 7. Bridge Plugins Manager
        body.querySelector("#fSetPluginsBtn").onclick = () => {
          api.ui.closeModal();
          const pBtn = document.getElementById("b-btn-plugins");
          if (pBtn) pBtn.click();
          else api.ui.addNote("Plugins active hain (quick_tools enable karke manager khol sakte ho).");
        };

        // 8. Reset
        body.querySelector("#fSetResetBtn").onclick = () => {
          api.ui.closeModal();
          document.getElementById("clearBtn")?.click();
        };
      }
    });
  }

  // ---------- Interactive Bubble Tap Ripple ----------
  api.on("message:bubble", ({ el, text }) => {
    if (!el) return;
    const customName = (store.get().aiName || "Aanya").trim();
    if (customName !== "Aanya" && el.textContent.includes("Aanya")) {
      el.textContent = el.textContent.replace(/\bAanya\b/g, customName);
    }

    el.addEventListener("click", e => {
      const rect = el.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement("span");
      ripple.className = "f-ripple";
      ripple.style.width = ripple.style.height = size + "px";
      ripple.style.left = (e.clientX - rect.left - size / 2) + "px";
      ripple.style.top = (e.clientY - rect.top - size / 2) + "px";
      el.appendChild(ripple);
      setTimeout(() => ripple.remove(), 600);
    });

    // Long-press to copy message text cleanly
    let pressTimer = null;
    el.addEventListener("pointerdown", () => {
      pressTimer = setTimeout(() => {
        navigator.clipboard?.writeText(text).then(() => {
          api.ui.addNote("Message copy ho gaya!");
        }).catch(() => {});
      }, 550);
    });
    el.addEventListener("pointerup", () => clearTimeout(pressTimer));
    el.addEventListener("pointerleave", () => clearTimeout(pressTimer));
  });

  // ---------- Mood-Reactive Ambient Aura ----------
  api.on("mood:updated", ({ anger = 0, affection = 0.6 }) => {
    const root = document.getElementById("appRoot");
    if (!root) return;
    if (anger > 0.35) root.setAttribute("data-mood-tone", "angry");
    else if (affection > 0.75) root.setAttribute("data-mood-tone", "happy");
    else root.removeAttribute("data-mood-tone");
  });

  // ---------- Sync Custom AI Name into System Prompt ----------
  api.pipeSync("prompt:system", prompt => {
    const customName = (store.get().aiName || "Aanya").trim();
    if (!customName || customName === "Aanya") return prompt;
    return prompt
      .replace(/Tu "Aanya" hai/g, `Tu "${customName}" hai`)
      + `\n\n[Identity Update: Boss ne tera naam ab "${customName}" rakha hai (pehle Aanya tha). Ab se khud ko "${customName}" hi samajh aur usi naam se respond kar.]`;
  });

  // ---------- Mount Everything ----------
  function initUI() {
    mountHeader();
    mountInputCallButton();
    mountDrawerFooter();
    syncIdentityUI();
  }

  initUI();
  api.on("app:init", initUI);
  api.on("chat:rendered", syncIdentityUI);
});
