AanyaBridge.register("aanya_call_hyper", api => {
  const APP_LINKS = {
    youtube: { web: "https://m.youtube.com", intent: "intent://www.youtube.com/#Intent;package=com.google.android.youtube;scheme=https;end" },
    whatsapp: { web: "https://api.whatsapp.com/send", intent: "intent://send/#Intent;package=com.whatsapp;scheme=whatsapp;end" },
    instagram: { web: "https://www.instagram.com", intent: "intent://instagram.com/#Intent;package=com.instagram.android;scheme=https;end" },
    spotify: { web: "https://open.spotify.com", intent: "intent://open.spotify.com/#Intent;package=com.spotify.music;scheme=https;end" }
  };

  let callActive = false;
  let callMinimized = false;
  let timerId = null;
  let seconds = 0;
  let wakeLock = null;
  let overlayEl = null;
  let floatBall = null;
  let dropZone = null;

  api.ui.addStyle("aanya-call-hyper-css", `
    #achOverlay {
      position: fixed !important;
      inset: 0 !important;
      z-index: 9990 !important;
      display: none;
      flex-direction: column;
      justify-content: space-between;
      padding: 16px 16px 20px;
      background:
        radial-gradient(circle at 50% 28%, rgba(236, 72, 153, 0.22), transparent 45%),
        radial-gradient(circle at 80% 78%, rgba(139, 92, 246, 0.22), transparent 48%),
        radial-gradient(circle at 18% 75%, rgba(34, 211, 238, 0.14), transparent 45%),
        #050814;
      color: #f8fafc;
      overflow-y: auto;
    }
    #achOverlay.active {
      display: flex !important;
    }

    .ach-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 14px;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.2);
      backdrop-filter: blur(12px);
    }
    .ach-badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.4px;
    }
    .ach-led {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #22d3ee;
      box-shadow: 0 0 10px #22d3ee;
      animation: achBlink 1.4s infinite;
    }
    @keyframes achBlink {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(0.85); }
    }
    .ach-timer {
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: #cbd5e1;
      background: rgba(30, 41, 59, 0.8);
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.18);
    }

    .ach-center {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      margin: 10px 0;
      text-align: center;
    }

    .ach-core-stage {
      position: relative;
      width: 184px;
      height: 184px;
      display: grid;
      place-items: center;
    }
    .ach-ring-outer {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      border: 1.5px dashed rgba(244, 114, 182, 0.45);
      animation: achSpin 14s linear infinite;
    }
    .ach-ring-inner {
      position: absolute;
      inset: 16px;
      border-radius: 50%;
      border: 1.5px solid rgba(34, 211, 238, 0.35);
      animation: achSpinRev 8s linear infinite;
    }
    @keyframes achSpin { to { transform: rotate(360deg); } }
    @keyframes achSpinRev { to { transform: rotate(-360deg); } }

    .ach-core {
      position: relative;
      width: 126px;
      height: 126px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      cursor: pointer;
      background:
        radial-gradient(circle at 32% 28%, #fbcfe8, #f472b6 48%, #7e22ce 100%);
      box-shadow:
        0 0 32px rgba(244, 114, 182, 0.55),
        inset 0 0 24px rgba(255, 255, 255, 0.25);
      transition: transform 0.2s ease, box-shadow 0.25s ease;
    }
    .ach-core.speak {
      transform: scale(1.08);
      box-shadow: 0 0 44px rgba(34, 211, 238, 0.72), 0 0 64px rgba(244, 114, 182, 0.45);
    }
    .ach-core.think {
      box-shadow: 0 0 36px rgba(168, 85, 247, 0.75);
    }

    .ach-wave {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 22px;
    }
    .ach-wave i {
      display: block;
      width: 4px;
      height: 8px;
      border-radius: 999px;
      background: #f472b6;
      transition: height 0.15s ease;
      animation: achEq 0.9s ease-in-out infinite;
    }
    .ach-wave i:nth-child(2) { animation-delay: 0.12s; background: #22d3ee; }
    .ach-wave i:nth-child(3) { animation-delay: 0.24s; background: #c084fc; }
    .ach-wave i:nth-child(4) { animation-delay: 0.36s; background: #f472b6; }
    .ach-wave i:nth-child(5) { animation-delay: 0.48s; background: #22d3ee; }
    @keyframes achEq {
      0%, 100% { height: 6px; opacity: 0.55; }
      50% { height: 22px; opacity: 1; }
    }

    .ach-status {
      font-size: 15px;
      font-weight: 700;
      color: #f8fafc;
    }
    .ach-transcript {
      max-width: 96%;
      min-height: 52px;
      max-height: 22dvh;
      overflow-y: auto;
      padding: 10px 14px;
      border-radius: 12px;
      background: rgba(15, 23, 42, 0.68);
      border: 1px solid rgba(148, 163, 184, 0.16);
      color: #e2e8f0;
      font-size: 14px;
      line-height: 1.45;
    }

    .ach-chips {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 2px;
      scrollbar-width: none;
    }
    .ach-chip {
      flex: 0 0 auto;
      padding: 6px 11px;
      border-radius: 999px;
      background: rgba(30, 41, 59, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.24);
      color: #e2e8f0;
      font-size: 11.5px;
      cursor: pointer;
    }
    .ach-chip:hover { border-color: #f472b6; }

    .ach-type-row {
      display: flex;
      gap: 8px;
    }
    .ach-input {
      flex: 1;
      min-width: 0;
      padding: 11px 14px;
      border-radius: 12px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(15, 23, 42, 0.9);
      color: #fff;
      font-size: 14px;
      outline: none;
    }
    .ach-input:focus { border-color: #f472b6; }
    .ach-send {
      padding: 0 16px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(135deg, #f472b6, #a855f7);
      color: #060913;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }

    .ach-actions {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .ach-btn {
      padding: 8px 8px;
      border-radius: 10px;
      border: 1px solid rgba(148, 163, 184, 0.24);
      background: rgba(30, 41, 59, 0.82);
      color: #f1f5f9;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ach-btn.on { border-color: #22d3ee; color: #a5f3fc; }
    .ach-end {
      grid-column: span 3;
      padding: 10px;
      border-radius: 12px;
      border: none;
      background: linear-gradient(90deg, #dc2626, #be123c);
      color: #fff;
      font-weight: 800;
      font-size: 13px;
      letter-spacing: 0.4px;
      cursor: pointer;
    }

    /* Floating Ball when minimized in BG */
    #achBall {
      position: fixed !important;
      right: 16px;
      bottom: 88px;
      width: 62px;
      height: 62px;
      border-radius: 50%;
      z-index: 9999 !important;
      display: none;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at 30% 28%, #fbcfe8, #f472b6 52%, #7e22ce 100%);
      border: 2px solid rgba(255, 255, 255, 0.45);
      box-shadow: 0 0 24px rgba(244, 114, 182, 0.65);
      color: #080d1a;
      font-weight: 900;
      font-size: 10px;
      user-select: none;
      touch-action: none;
      cursor: grab;
    }
    #achBall.show { display: flex !important; }

    #achDrop {
      position: fixed !important;
      left: 50%;
      bottom: 22px;
      transform: translateX(-50%);
      padding: 9px 18px;
      border-radius: 999px;
      background: rgba(220, 38, 38, 0.92);
      border: 1.5px solid #fecaca;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      z-index: 9998 !important;
      display: none;
    }
    #achDrop.show { display: block !important; }
  `);

  function fmtTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function startTimer() {
    clearInterval(timerId);
    seconds = 0;
    const el = overlayEl?.querySelector("#achTimer");
    if (el) el.textContent = "00:00";
    timerId = setInterval(() => {
      seconds++;
      const tEl = overlayEl?.querySelector("#achTimer");
      if (tEl) tEl.textContent = fmtTime(seconds);
    }, 1000);
  }

  function stopTimer() {
    clearInterval(timerId);
    timerId = null;
  }

  async function keepAwake() {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      }
    } catch {}
  }

  function releaseAwake() {
    try { wakeLock?.release?.(); } catch {}
    wakeLock = null;
  }

  function openAppByKey(key) {
    const item = APP_LINKS[key];
    if (!item) return;
    const isAndroid = /android/i.test(navigator.userAgent);
    try {
      if (isAndroid && item.intent) window.location.href = item.intent;
      else window.open(item.web, "_blank", "noopener");
    } catch {
      window.open(item.web, "_blank", "noopener");
    }
  }

  function sendCallMessage(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    const tBox = overlayEl?.querySelector("#achTranscript");
    const stBox = overlayEl?.querySelector("#achStatus");
    const core = overlayEl?.querySelector("#achCore");
    if (tBox) tBox.textContent = clean;
    if (stBox) stBox.textContent = "Soch rahi hu...";
    if (core) core.className = "ach-core think";

    const mainInp = document.getElementById("userInput");
    const mainForm = document.getElementById("chatForm");
    if (mainInp && mainForm) {
      mainInp.value = clean;
      mainForm.requestSubmit();
    }
  }

  function ensureBall() {
    if (floatBall && dropZone) return;

    dropZone = document.createElement("div");
    dropZone.id = "achDrop";
    dropZone.textContent = "Yahan chhodo → End Call";

    floatBall = document.createElement("div");
    floatBall.id = "achBall";
    floatBall.textContent = "AANYA";

    let drag = false, moved = false, ox = 0, oy = 0;

    const onDown = e => {
      drag = true;
      moved = false;
      dropZone.classList.add("show");
      const pt = e.touches ? e.touches[0] : e;
      const r = floatBall.getBoundingClientRect();
      ox = pt.clientX - r.left;
      oy = pt.clientY - r.top;
    };

    const onMove = e => {
      if (!drag) return;
      const pt = e.touches ? e.touches[0] : e;
      const x = Math.max(8, Math.min(window.innerWidth - 70, pt.clientX - ox));
      const y = Math.max(8, Math.min(window.innerHeight - 70, pt.clientY - oy));
      floatBall.style.left = x + "px";
      floatBall.style.top = y + "px";
      floatBall.style.right = "auto";
      floatBall.style.bottom = "auto";
      moved = true;
    };

    const onUp = () => {
      if (!drag) return;
      drag = false;
      const rect = floatBall.getBoundingClientRect();
      const overEnd = (rect.top + rect.height / 2) > window.innerHeight - 105;
      dropZone.classList.remove("show");

      if (overEnd) {
        document.getElementById("callEnd")?.click();
        return;
      }
      if (!moved && callActive) {
        callMinimized = false;
        floatBall.classList.remove("show");
        overlayEl?.classList.add("active");
      }
    };

    floatBall.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    floatBall.addEventListener("touchstart", onDown, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onUp);

    document.body.append(dropZone, floatBall);
  }

  function ensureOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement("div");
    overlayEl.id = "achOverlay";
    overlayEl.innerHTML = `
      <div class="ach-top">
        <div class="ach-badge"><span class="ach-led"></span><span>AANYA NEURAL CALL</span></div>
        <div class="ach-timer" id="achTimer">00:00</div>
      </div>

      <div class="ach-center">
        <div class="ach-core-stage">
          <div class="ach-ring-outer"></div>
          <div class="ach-ring-inner"></div>
          <button type="button" class="ach-core" id="achCore" aria-label="Tap to interrupt or speak"></button>
        </div>
        <div class="ach-wave" aria-hidden="true">
          <i></i><i></i><i></i><i></i><i></i>
        </div>
        <div class="ach-status" id="achStatus">Sun rahi hu...</div>
        <div class="ach-transcript" id="achTranscript">Bol ya neeche type karke baat kar boss...</div>
      </div>

      <div style="display:flex;flex-direction:column;gap:9px">
        <div class="ach-chips">
          <button type="button" class="ach-chip" data-say="Kya chal raha hai boss?">Kya chal raha hai?</button>
          <button type="button" class="ach-chip" data-say="Ek mast baat ya fact bata">Ek baat bata</button>
          <button type="button" class="ach-chip" data-say="Mera mood aur energy kaisi lag rahi hai?">Mood check</button>
          <button type="button" class="ach-chip" data-app="youtube">YouTube</button>
          <button type="button" class="ach-chip" data-app="whatsapp">WhatsApp</button>
          <button type="button" class="ach-chip" data-app="instagram">Instagram</button>
        </div>

        <form class="ach-type-row" id="achTypeForm">
          <input type="text" class="ach-input" id="achInput" placeholder="Call mein type karke likh..." autocomplete="off" />
          <button type="submit" class="ach-send">Send</button>
        </form>

        <div class="ach-actions">
          <button type="button" class="ach-btn on" id="achMute">Mic: ON</button>
          <button type="button" class="ach-btn on" id="achVoice">Voice: Cartesia</button>
          <button type="button" class="ach-btn" id="achBg">BG Ball</button>
          <button type="button" class="ach-end" id="achEnd">END CALL</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlayEl);

    overlayEl.querySelector("#achCore").addEventListener("click", () => {
      document.getElementById("orb")?.click();
    });

    overlayEl.querySelectorAll(".ach-chip").forEach(ch => {
      ch.addEventListener("click", () => {
        if (ch.dataset.app) openAppByKey(ch.dataset.app);
        else if (ch.dataset.say) sendCallMessage(ch.dataset.say);
      });
    });

    overlayEl.querySelector("#achTypeForm").addEventListener("submit", e => {
      e.preventDefault();
      const inp = overlayEl.querySelector("#achInput");
      const v = (inp?.value || "").trim();
      if (!v) return;
      inp.value = "";
      sendCallMessage(v);
    });

    overlayEl.querySelector("#achMute").addEventListener("click", () => {
      document.getElementById("callMute")?.click();
      const mBtn = document.getElementById("callMute");
      const aBtn = overlayEl.querySelector("#achMute");
      if (mBtn && aBtn) {
        const isOn = /on/i.test(mBtn.textContent || "");
        aBtn.textContent = isOn ? "Mic: ON" : "Mic: OFF";
        aBtn.classList.toggle("on", isOn);
      }
    });

    overlayEl.querySelector("#achVoice").addEventListener("click", () => {
      document.getElementById("callVoice")?.click();
      const vBtn = document.getElementById("callVoice");
      const aBtn = overlayEl.querySelector("#achVoice");
      if (vBtn && aBtn) {
        aBtn.textContent = vBtn.textContent.replace("Awaaz:", "Voice:");
      }
    });

    overlayEl.querySelector("#achBg").addEventListener("click", () => {
      if (!callActive) return;
      ensureBall();
      callMinimized = true;
      overlayEl.classList.remove("active");
      floatBall.classList.add("show");
      keepAwake();
    });

    overlayEl.querySelector("#achEnd").addEventListener("click", () => {
      document.getElementById("callEnd")?.click();
    });
  }

  // Sync status & transcript from core call UI
  const obs = new MutationObserver(() => {
    if (!callActive || !overlayEl) return;
    const stText = document.getElementById("callState")?.textContent || "";
    const trText = document.getElementById("callText")?.textContent || "";
    const orbCls = document.getElementById("orb")?.className || "";

    const stEl = overlayEl.querySelector("#achStatus");
    const trEl = overlayEl.querySelector("#achTranscript");
    const coreEl = overlayEl.querySelector("#achCore");

    if (stEl && stText) stEl.textContent = stText;
    if (trEl && trText) trEl.textContent = trText;
    if (coreEl) {
      coreEl.classList.toggle("speak", orbCls.includes("speak"));
      coreEl.classList.toggle("think", orbCls.includes("think"));
    }
  });

  api.on("call:start", () => {
    callActive = true;
    callMinimized = false;
    ensureOverlay();
    ensureBall();
    keepAwake();
    startTimer();
    floatBall.classList.remove("show");
    overlayEl.classList.add("active");

    const callStateEl = document.getElementById("callState");
    const callTextEl = document.getElementById("callText");
    if (callStateEl) obs.observe(callStateEl, { childList: true, characterData: true, subtree: true });
    if (callTextEl) obs.observe(callTextEl, { childList: true, characterData: true, subtree: true });
  });

  api.on("call:end", () => {
    callActive = false;
    callMinimized = false;
    obs.disconnect();
    stopTimer();
    releaseAwake();
    overlayEl?.classList.remove("active");
    floatBall?.classList.remove("show");
    dropZone?.classList.remove("show");
  });

  document.addEventListener("visibilitychange", () => {
    if (callActive && document.visibilityState === "visible") {
      keepAwake();
      if (callMinimized) floatBall?.classList.add("show");
    }
  });
});
