AanyaBridge.register("aanya_live_companion", api => {
  const CARTESIA_KEY = "Sk_car_qvzPTiPtzEtECNmmb6DNKq";
  const CARTESIA_VOICE_ID = "a0e99841-438c-4a64-b679-ae501e7d6091";
  const CARTESIA_MODEL_ID = "sonic-multilingual";
  const CARTESIA_VERSION = "2024-06-10";

  const store = api.store({
    freshOnOpen: true,
    proactiveEnabled: true,
    speakProactive: true,
    tauntAfterMins: 25,
    proactiveIntervalSec: 55
  });

  const audioCache = new Map();
  let curAudio = null;
  let activeBtn = null;
  let openedHandled = false;
  let pingTimer = null;
  let proactiveTurnActive = false;
  let lastAutoSpokenText = "";
  let lastAutoSpokenAt = 0;

  function resetPlayIcons() {
    document.querySelectorAll(".fco-play-btn.playing").forEach(btn => {
      btn.classList.remove("playing");
      btn.textContent = "▶️";
    });
    activeBtn = null;
  }

  function stopPlayback() {
    if (curAudio) {
      try {
        curAudio.pause();
        curAudio.currentTime = 0;
      } catch {}
      curAudio = null;
    }
    try {
      if (window.speechSynthesis) speechSynthesis.cancel();
    } catch {}
    resetPlayIcons();
  }

  function cleanSpeechText(raw) {
    return String(raw || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#~]/g, "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 260);
  }

  function fallbackSpeak(text) {
    return new Promise(resolve => {
      if (!window.speechSynthesis) return resolve();
      try { speechSynthesis.cancel(); } catch {}
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "hi-IN";
      u.rate = 1.05;
      u.pitch = 1.15;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }

  async function getCartesiaAudioUrl(text) {
    const key = `${CARTESIA_MODEL_ID}::${CARTESIA_VOICE_ID}::${text}`;
    if (audioCache.has(key)) return audioCache.get(key);

    const res = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": CARTESIA_KEY,
        "Cartesia-Version": CARTESIA_VERSION
      },
      body: JSON.stringify({
        model_id: CARTESIA_MODEL_ID,
        transcript: text,
        voice: { mode: "id", id: CARTESIA_VOICE_ID },
        output_format: { container: "mp3", encoding: "mp3", sample_rate: 44100 }
      })
    });

    if (!res.ok) throw new Error(`Cartesia ${res.status}`);
    const url = URL.createObjectURL(await res.blob());
    if (audioCache.size > 40) {
      const oldest = audioCache.keys().next().value;
      const oldUrl = audioCache.get(oldest);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      audioCache.delete(oldest);
    }
    audioCache.set(key, url);
    return url;
  }

  async function playAudioBlobUrl(url, btnEl = null) {
    if (btnEl) {
      btnEl.classList.add("playing");
      btnEl.textContent = "⏹️";
      activeBtn = btnEl;
    }

    try {
      await new Promise((resolve, reject) => {
        if (curAudio) {
          try { curAudio.pause(); curAudio.currentTime = 0; } catch {}
          curAudio = null;
        }
        const audio = new Audio(url);
        curAudio = audio;
        audio.onended = () => {
          if (curAudio === audio) curAudio = null;
          resolve();
        };
        audio.onerror = err => {
          if (curAudio === audio) curAudio = null;
          reject(err);
        };
        audio.play().catch(reject);
      });
    } finally {
      resetPlayIcons();
    }
  }

  async function playMessageText(rawText, btnEl = null, isAutoProactive = false) {
    const text = cleanSpeechText(rawText);
    if (!text) return;

    if (!isAutoProactive) {
      const sameBtn = activeBtn && activeBtn === btnEl && activeBtn.classList.contains("playing");
      stopPlayback();
      if (sameBtn) return;
    } else {
      const now = Date.now();
      if (text === lastAutoSpokenText && now - lastAutoSpokenAt < 4000) return;
      lastAutoSpokenText = text;
      lastAutoSpokenAt = now;
      stopPlayback();
    }

    try {
      const url = await getCartesiaAudioUrl(text);
      await playAudioBlobUrl(url, btnEl);
    } catch {
      await fallbackSpeak(text);
      resetPlayIcons();
    }
  }

  api.ui.addStyle("aanya-live-companion-css", `
    .fco-play-row {
      display: flex;
      justify-content: flex-start;
      padding-left: 4px;
      margin-top: -4px;
      margin-bottom: 4px;
    }
    .fco-play-row.is-user {
      justify-content: flex-end;
      padding-left: 0;
      padding-right: 4px;
    }
    .fco-play-btn {
      background: #172033;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 999px;
      padding: 2px 9px;
      font-size: 11px;
      line-height: 1.3;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .fco-play-btn:hover,
    .fco-play-btn.playing {
      border-color: #f472b6;
      background: #271b36;
      color: #fbcfe8;
    }
  `);

  function attachPlayButton(bubbleEl, text, sender) {
    if (!bubbleEl || !text || text === "[SILENT]") return;
    const next = bubbleEl.nextElementSibling;
    if (next && next.classList && next.classList.contains("fco-play-row")) return;

    const row = document.createElement("div");
    row.className = "fco-play-row" + (sender === "user" ? " is-user" : "");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fco-play-btn";
    btn.textContent = "▶️";
    btn.title = "Is message ko suno";
    btn.setAttribute("aria-label", "Message suno");
    btn.addEventListener("click", () => playMessageText(text, btn, false));

    row.appendChild(btn);
    bubbleEl.insertAdjacentElement("afterend", row);
  }

  api.on("message:bubble", ({ el, text, sender }) => {
    attachPlayButton(el, text, sender);

    // Jab Aanya khud se proactive message bheje toh bolkar bhi sunaye
    if (sender === "bot" && proactiveTurnActive && store.get().speakProactive && text) {
      const btn = el?.nextElementSibling?.querySelector?.(".fco-play-btn") || null;
      playMessageText(text, btn, true);
    }
  });

  async function triggerSpokenTurn(promptText) {
    proactiveTurnActive = true;
    try {
      await api.ai.turn(promptText);
    } finally {
      setTimeout(() => {
        proactiveTurnActive = false;
      }, 1500);
    }
  }

  // Sirf pichli chat ki last 4 lines ka chhota summary save karo
  function snapshotLastTailToSummary() {
    const state = api.state;
    if (!state || !Array.isArray(state.chats) || !state.chats.length) return;
    const active = state.chats.find(c => c.id === state.cur);
    if (!active || !Array.isArray(active.history) || !active.history.length) return;

    const lastLines = active.history
      .filter(m => m && m.text && m.text !== "[SILENT]")
      .slice(-4)
      .map(m => `${m.role === "user" ? "Boss" : "Aanya"}: ${String(m.text).slice(0, 75)}`);

    if (lastLines.length) {
      active.summary = lastLines.join(" | ").slice(0, 260);
    }
  }

  function startFreshChatWithLastContext() {
    const state = api.state;
    const prevChat = state.chats.find(c => c.id === state.cur);
    const prevHadMessages = !!(prevChat && prevChat.history && prevChat.history.length);
    const gapMins = prevChat ? Math.round((Date.now() - (prevChat.updated || Date.now())) / 60000) : 0;

    if (prevHadMessages) {
      snapshotLastTailToSummary();
    }

    const carrySummary = prevChat?.summary || "";
    const fresh = api.newChat();
    if (carrySummary) {
      fresh.summary = carrySummary;
    }
    api.save();
    api.ui.renderHistory();

    return { gapMins, carrySummary, hadPrev: prevHadMessages };
  }

  function handleAppOpen() {
    if (openedHandled) return;
    openedHandled = true;

    const cfg = store.get();
    const { gapMins, carrySummary, hadPrev } = cfg.freshOnOpen
      ? startFreshChatWithLastContext()
      : { gapMins: 0, carrySummary: api.state.chats.find(c => c.id === api.state.cur)?.summary || "", hadPrev: false };

    if (!api.state.keys || !api.state.keys.length) return;

    const tauntThreshold = cfg.tauntAfterMins || 25;
    setTimeout(() => {
      if (hadPrev && gapMins >= tauntThreshold) {
        triggerSpokenTurn(
          `Boss ${gapMins} minute baad app khol ke aaya hai. Halka sa dostana taunt maar ki itni der kahan gayab tha, pichli aakhiri baat (${carrySummary || "purani baatein"}) ka chhota zikr kar, aur ab kya chal raha hai wo pooch.`
        );
      } else if (carrySummary) {
        triggerSpokenTurn(
          `Nayi chat shuru hui hai. Pichli chat ki aakhiri baat yaad rakhte hue (${carrySummary}) naturally greet kar, koi ek nayi baat/fact bata, aur ek sawaal pooch.`
        );
      } else {
        triggerSpokenTurn(
          "App abhi khuli hai. Boss ko naturally greet kar, koi ek interesting baat/fact share kar, aur ek sawaal pooch."
        );
      }
    }, 1200);
  }

  setTimeout(handleAppOpen, 250);

  // Khud se proactive message + bolkar sunana
  function scheduleCompanionPing() {
    clearTimeout(pingTimer);
    const cfg = store.get();
    if (!cfg.proactiveEnabled) return;

    const delayMs = Math.max(20, Number(cfg.proactiveIntervalSec) || 55) * 1000;
    pingTimer = setTimeout(() => {
      const s = api.state;
      const callVisible = !!document.getElementById("call")?.hidden === false;
      if (s.keys && s.keys.length && !callVisible && document.visibilityState === "visible") {
        triggerSpokenTurn(
          "Tu khud se baat aage badha rahi hai: boss ko koi ek chhoti si baat/idea/fact bata aur ek natural sawaal pooch taaki conversation zinda rahe."
        );
      }
      scheduleCompanionPing();
    }, delayMs);
  }

  scheduleCompanionPing();

  api.registerCommand(
    "companion",
    "Settings: /companion fresh on|off, /companion speak on|off, /companion ping <sec>, /companion taunt <mins>",
    raw => {
      const parts = (raw || "").trim().toLowerCase().split(/\s+/);
      const sub = parts[0] || "";
      const val = parts[1] || "";
      const cfg = store.get();

      if (!sub) {
        api.ui.addNote(
          `FreshOnOpen: ${cfg.freshOnOpen ? "ON" : "OFF"} | SpeakProactive: ${cfg.speakProactive ? "ON" : "OFF"} | Ping: ${cfg.proactiveIntervalSec}s | TauntAfter: ${cfg.tauntAfterMins}m`
        );
        return;
      }
      if (sub === "fresh") {
        store.set({ freshOnOpen: val !== "off" });
        api.ui.addNote(`Fresh chat on open: ${val !== "off" ? "ON" : "OFF"}`);
        return;
      }
      if (sub === "speak") {
        store.set({ speakProactive: val !== "off" });
        api.ui.addNote(`Auto-speak on proactive message: ${val !== "off" ? "ON" : "OFF"}`);
        return;
      }
      if (sub === "ping") {
        const sec = Math.max(15, Math.min(3600, parseInt(val, 10) || 55));
        store.set({ proactiveIntervalSec: sec });
        scheduleCompanionPing();
        api.ui.addNote(`Auto-message interval set to ${sec}s.`);
        return;
      }
      if (sub === "taunt") {
        const mins = Math.max(1, Math.min(1440, parseInt(val, 10) || 25));
        store.set({ tauntAfterMins: mins });
        api.ui.addNote(`Taunt threshold set to ${mins} minutes.`);
      }
    }
  );
});
