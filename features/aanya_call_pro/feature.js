AanyaBridge.register("aanya_call_pro", api => {
  const APP_INTENTS = {
    youtube: { web: "https://m.youtube.com", intent: "intent://www.youtube.com/#Intent;package=com.google.android.youtube;scheme=https;end" },
    whatsapp: { web: "https://api.whatsapp.com/send", intent: "intent://send/#Intent;package=com.whatsapp;scheme=whatsapp;end" },
    instagram: { web: "https://www.instagram.com", intent: "intent://instagram.com/#Intent;package=com.instagram.android;scheme=https;end" },
    chrome: { web: "https://www.google.com", intent: "intent://www.google.com/#Intent;package=com.android.chrome;scheme=https;end" },
    spotify: { web: "https://open.spotify.com", intent: "intent://open.spotify.com/#Intent;package=com.spotify.music;scheme=https;end" },
    maps: { web: "https://maps.google.com", intent: "intent://maps.google.com/#Intent;package=com.google.android.apps.maps;scheme=https;end" },
    camera: { web: "", intent: "intent://#Intent;action=android.media.action.IMAGE_CAPTURE;end" },
    settings: { web: "", intent: "intent://#Intent;action=android.settings.SETTINGS;end" }
  };

  let callActive = false;
  let callMinimized = false;
  let wakeLock = null;
  let floatBall = null;
  let endDropZone = null;
  let permModal = null;
  let callTypeBar = null;
  let callMinBtn = null;
  let permBtn = null;

  api.ui.addStyle("aanya-call-pro-css", `
    /* Call screen ke andar Type karke baat karne ka bar */
    .acp-type-bar {
      width: 100%;
      max-width: 440px;
      display: flex;
      gap: 8px;
      align-items: center;
      margin-top: 6px;
    }
    .acp-type-input {
      flex: 1;
      min-width: 0;
      padding: 10px 14px;
      border-radius: 999px;
      border: 1px solid #334155;
      background: #111827;
      color: #f8fafc;
      font-size: 14px;
      outline: none;
    }
    .acp-type-input:focus {
      border-color: #f472b6;
    }
    .acp-send-btn {
      padding: 10px 16px;
      border-radius: 999px;
      border: none;
      background: #f472b6;
      color: #090d16;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
    }

    /* Draggable in-app floating background call ball */
    .acp-float-ball {
      position: fixed;
      right: 16px;
      bottom: 88px;
      width: 60px;
      height: 60px;
      border-radius: 50%;
      z-index: 9999;
      display: none;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at 30% 28%, #f9a8d4, #f472b6 50%, #9333ea 100%);
      border: 2px solid rgba(255,255,255,0.45);
      box-shadow: 0 0 22px rgba(244,114,182,0.55);
      color: #090d16;
      font-weight: 800;
      font-size: 10px;
      letter-spacing: 0.5px;
      user-select: none;
      touch-action: none;
      cursor: grab;
    }
    .acp-float-ball.show { display: flex; }
    .acp-float-ball.drag { cursor: grabbing; transform: scale(1.08); }

    .acp-end-zone {
      position: fixed;
      left: 50%;
      bottom: 20px;
      transform: translateX(-50%) translateY(16px);
      padding: 9px 18px;
      border-radius: 999px;
      background: rgba(220,38,38,0.88);
      border: 1.5px solid #fca5a5;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      z-index: 9998;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }
    .acp-end-zone.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    /* Permissions Hub Modal */
    .acp-modal {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.68);
      display: none;
      place-items: center;
      z-index: 10000;
      padding: 16px;
    }
    .acp-modal.open { display: grid; }
    .acp-box {
      width: 100%;
      max-width: 420px;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 16px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-height: 85dvh;
      overflow-y: auto;
      color: #f1f5f9;
    }
    .acp-perm-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 9px 10px;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      font-size: 12.5px;
    }
    .acp-perm-status {
      font-size: 11px;
      color: #94a3b8;
    }
    .acp-perm-status.ok { color: #34d399; }
    .acp-perm-status.bad { color: #f87171; }
  `);

  // ---------- Wake Lock (Screen/Call background active rakhne ke liye) ----------
  async function acquireWakeLock() {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      }
    } catch {}
  }

  function releaseWakeLock() {
    try {
      if (wakeLock) wakeLock.release();
    } catch {}
    wakeLock = null;
  }

  // ---------- App Open Helper ----------
  function tryOpenApp(nameRaw) {
    const key = String(nameRaw || "").toLowerCase().trim();
    const entry = APP_INTENTS[key];
    if (!entry) return false;

    const isAndroid = /android/i.test(navigator.userAgent);
    try {
      if (isAndroid && entry.intent) {
        window.location.href = entry.intent;
      } else if (entry.web) {
        window.open(entry.web, "_blank", "noopener");
      } else {
        api.ui.addNote(`"${key}" direct open sirf Android device par intent se chalta hai.`);
        return false;
      }
      api.ui.addNote(`Opening ${key}...`);
      return true;
    } catch {
      if (entry.web) window.open(entry.web, "_blank", "noopener");
      return true;
    }
  }

  // Chat ya call se "open youtube", "whatsapp kholo" pakadna
  api.hook("user:beforeSend", payload => {
    const txt = String(payload?.text || "").trim();
    const m = txt.match(/^(?:open|launch|kholo|khol)\s+([a-z]+)$|^([a-z]+)\s+(?:open|kholo|khol)$/i);
    if (m) {
      const appName = (m[1] || m[2] || "").toLowerCase();
      if (APP_INTENTS[appName]) {
        tryOpenApp(appName);
      }
    }
    return payload;
  });

  // ---------- Call Screen Enhancements (Type-to-Chat + Minimize) ----------
  function ensureCallExtras() {
    const callEl = document.getElementById("call");
    const callBtns = callEl?.querySelector(".call-btns");
    if (!callEl || !callBtns) return;

    if (!callTypeBar) {
      callTypeBar = document.createElement("form");
      callTypeBar.className = "acp-type-bar";
      callTypeBar.innerHTML = `
        <input type="text" class="acp-type-input" id="acpCallInput" placeholder="Call pe type karke baat kar..." autocomplete="off" />
        <button type="submit" class="acp-send-btn">Send</button>
      `;
      callTypeBar.addEventListener("submit", e => {
        e.preventDefault();
        const inp = callTypeBar.querySelector("#acpCallInput");
        const val = (inp?.value || "").trim();
        if (!val) return;
        inp.value = "";

        const callText = document.getElementById("callText");
        if (callText) callText.textContent = val;

        const mainInput = document.getElementById("userInput");
        const mainForm = document.getElementById("chatForm");
        if (mainInput && mainForm) {
          mainInput.value = val;
          mainForm.requestSubmit();
        }
      });
      callBtns.insertAdjacentElement("beforebegin", callTypeBar);
    }

    if (!callMinBtn) {
      callMinBtn = document.createElement("button");
      callMinBtn.type = "button";
      callMinBtn.className = "btn-sm";
      callMinBtn.textContent = "Minimize (BG)";
      callMinBtn.title = "App mein kahin bhi jao, call background mein chalti rahegi";
      callMinBtn.addEventListener("click", minimizeCallToBall);
      callBtns.insertBefore(callMinBtn, document.getElementById("callEnd"));
    }

    if (!permBtn) {
      permBtn = document.createElement("button");
      permBtn.type = "button";
      permBtn.className = "btn-sm";
      permBtn.textContent = "Permissions";
      permBtn.addEventListener("click", openPermModal);
      callBtns.insertBefore(permBtn, document.getElementById("callEnd"));
    }
  }

  // ---------- Draggable Floating Ball (In-App Background Call) ----------
  function ensureFloatBall() {
    if (floatBall && endDropZone) return;

    endDropZone = document.createElement("div");
    endDropZone.className = "acp-end-zone";
    endDropZone.textContent = "Yahan chhodo → End Call";

    floatBall = document.createElement("div");
    floatBall.className = "acp-float-ball";
    floatBall.textContent = "CALL";

    let dragging = false, moved = false, ox = 0, oy = 0;

    const isOverEnd = () => {
      const r = floatBall.getBoundingClientRect();
      return (r.top + r.height / 2) > window.innerHeight - 105;
    };

    const start = e => {
      dragging = true;
      moved = false;
      floatBall.classList.add("drag");
      endDropZone.classList.add("show");
      const pt = e.touches ? e.touches[0] : e;
      const rect = floatBall.getBoundingClientRect();
      ox = pt.clientX - rect.left;
      oy = pt.clientY - rect.top;
    };

    const move = e => {
      if (!dragging) return;
      const pt = e.touches ? e.touches[0] : e;
      const x = Math.max(8, Math.min(window.innerWidth - 68, pt.clientX - ox));
      const y = Math.max(8, Math.min(window.innerHeight - 68, pt.clientY - oy));
      floatBall.style.left = x + "px";
      floatBall.style.top = y + "px";
      floatBall.style.right = "auto";
      floatBall.style.bottom = "auto";
      moved = true;
    };

    const end = () => {
      if (!dragging) return;
      dragging = false;
      floatBall.classList.remove("drag");
      const shouldEnd = isOverEnd();
      endDropZone.classList.remove("show");

      if (shouldEnd) {
        document.getElementById("callEnd")?.click();
        return;
      }
      if (!moved && callActive) {
        restoreCallFromBall();
      }
    };

    floatBall.addEventListener("pointerdown", start);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    floatBall.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end);

    document.body.append(endDropZone, floatBall);
  }

  function minimizeCallToBall() {
    if (!callActive) return;
    ensureFloatBall();
    callMinimized = true;
    const callEl = document.getElementById("call");
    if (callEl) callEl.hidden = true;
    floatBall.classList.add("show");
    acquireWakeLock();
  }

  function restoreCallFromBall() {
    callMinimized = false;
    const callEl = document.getElementById("call");
    if (callEl) callEl.hidden = false;
    floatBall?.classList.remove("show");
  }

  api.on("call:start", () => {
    callActive = true;
    callMinimized = false;
    ensureCallExtras();
    ensureFloatBall();
    acquireWakeLock();
  });

  api.on("call:end", () => {
    callActive = false;
    callMinimized = false;
    floatBall?.classList.remove("show");
    endDropZone?.classList.remove("show");
    releaseWakeLock();
  });

  document.addEventListener("visibilitychange", () => {
    if (callActive && document.visibilityState === "visible") {
      acquireWakeLock();
      if (callMinimized) floatBall?.classList.add("show");
    }
  });

  // ---------- Permissions Hub (Saari Available Browser Permissions) ----------
  const PERM_DEFS = [
    {
      id: "mic",
      label: "Microphone (Voice Call)",
      request: async () => {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach(t => t.stop());
        return "granted";
      }
    },
    {
      id: "cam",
      label: "Camera (Vision / Snap)",
      request: async () => {
        const s = await navigator.mediaDevices.getUserMedia({ video: true });
        s.getTracks().forEach(t => t.stop());
        return "granted";
      }
    },
    {
      id: "notif",
      label: "Notifications (Alerts)",
      request: async () => {
        if (!("Notification" in window)) return "unsupported";
        return await Notification.requestPermission();
      }
    },
    {
      id: "geo",
      label: "Location (GPS)",
      request: () => new Promise(resolve => {
        if (!navigator.geolocation) return resolve("unsupported");
        navigator.geolocation.getCurrentPosition(
          () => resolve("granted"),
          () => resolve("denied"),
          { timeout: 6000 }
        );
      })
    },
    {
      id: "clip",
      label: "Clipboard (Copy/Paste)",
      request: async () => {
        if (!navigator.clipboard) return "unsupported";
        await navigator.clipboard.readText();
        return "granted";
      }
    },
    {
      id: "wakelock",
      label: "Keep Screen On (WakeLock)",
      request: async () => {
        if (!("wakeLock" in navigator)) return "unsupported";
        await acquireWakeLock();
        return wakeLock ? "granted" : "denied";
      }
    },
    {
      id: "storage",
      label: "Persistent Storage (Offline ML)",
      request: async () => {
        if (!navigator.storage?.persist) return "unsupported";
        return (await navigator.storage.persist()) ? "granted" : "denied";
      }
    }
  ];

  function openPermModal() {
    if (!permModal) {
      permModal = document.createElement("div");
      permModal.className = "acp-modal";
      const box = document.createElement("div");
      box.className = "acp-box";
      box.innerHTML = `
        <h3 style="font-size:16px">App Permissions Hub</h3>
        <div style="font-size:12px;color:#94a3b8;line-height:1.4">
          Browser/PWA mein jitni permissions available hain wo sab yahan se ek click mein allow kar sakte ho.
        </div>
        <div id="acpPermList" style="display:flex;flex-direction:column;gap:8px"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
          <button type="button" class="btn-sm" id="acpGrantAll">Grant All</button>
          <button type="button" class="send-btn" id="acpPermClose" style="padding:8px 14px">Done</button>
        </div>
      `;
      permModal.appendChild(box);
      document.body.appendChild(permModal);

      const list = box.querySelector("#acpPermList");
      PERM_DEFS.forEach(p => {
        const row = document.createElement("div");
        row.className = "acp-perm-row";
        row.innerHTML = `
          <div>
            <div style="font-weight:600">${p.label}</div>
            <div class="acp-perm-status" id="acp-st-${p.id}">tap to check/allow</div>
          </div>
          <button type="button" class="btn-sm" id="acp-btn-${p.id}">Allow</button>
        `;
        row.querySelector(`#acp-btn-${p.id}`).addEventListener("click", async () => {
          const stEl = row.querySelector(`#acp-st-${p.id}`);
          try {
            const res = await p.request();
            stEl.textContent = res;
            stEl.className = "acp-perm-status " + (res === "granted" ? "ok" : "bad");
          } catch {
            stEl.textContent = "denied";
            stEl.className = "acp-perm-status bad";
          }
        });
        list.appendChild(row);
      });

      box.querySelector("#acpGrantAll").addEventListener("click", async () => {
        for (const p of PERM_DEFS) {
          box.querySelector(`#acp-btn-${p.id}`)?.click();
        }
      });

      box.querySelector("#acpPermClose").addEventListener("click", () => {
        permModal.classList.remove("open");
      });
    }
    permModal.classList.add("open");
  }

  // Commands
  api.registerCommand("perms", "Open App Permissions Hub", openPermModal);
  api.registerCommand("open", "Open app (e.g. /open youtube, /open whatsapp, /open instagram)", arg => {
    if (!tryOpenApp(arg)) {
      api.ui.addNote("Supported apps: " + Object.keys(APP_INTENTS).join(", "));
    }
  });
});
