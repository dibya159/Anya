AanyaBridge.register("aanya_live_companion", api => {
  const CARTESIA_KEY = "Sk_car_qvzPTiPtzEtECNmmb6DNKq";
  const CARTESIA_VOICE_ID = "a0e99841-438c-4a64-b679-ae501e7d6091";
  const CARTESIA_MODEL_ID = "sonic-multilingual";
  const CARTESIA_VERSION = "2024-06-10";

  const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
  const GEMINI_TTS_VOICE = "Leda";

  const store = api.store({
    freshOnOpen: true,
    proactiveEnabled: false, // Auto-message feature off/removed by default
    tauntAfterMins: 30,
    cartesiaMaxChars: 200,
    geminiMaxChars: 130,
    // Zero-token on-device ML memory
    ml: {
      topicWeights: {},
      wordWeights: {},
      avgUserLen: 35,
      sampleCount: 0,
      preferredStyle: "casual",
      lastTopics: []
    }
  });

  const cartesiaCache = new Map();
  const geminiPcmCache = new Map();
  let curAudio = null;
  let curSource = null;
  let audioCtx = null;
  let activeBtn = null;
  let openedHandled = false;

  const STOP = new Set([
    "hai","hain","ho","hu","hun","tha","thi","the","ka","ki","ke","ko","se","me","mein",
    "par","pe","aur","ya","toh","to","bhi","hi","na","nahi","mat","kya","kaise","kyun",
    "kyu","kaun","kab","kahan","kuch","koi","sab","ye","yeh","wo","woh","is","us","tu",
    "tum","aap","mai","main","mera","meri","mere","tera","teri","tere","kar","karo","karna",
    "the","is","are","am","was","were","be","to","for","of","with","in","on","at","a","an"
  ]);

  function tokenize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097F\s]/g, " ")
      .split(/\s+/)
      .map(w => w.trim())
      .filter(w => w.length >= 2 && !STOP.has(w));
  }

  function detectTopics(tokens) {
    const map = {
      coding: ["code","coding","js","html","css","python","api","bug","error","bridge","plugin","github","firebase"],
      voice_ai: ["voice","tts","cartesia","gemini","elevenlabs","speech","audio","call","mic","orb"],
      study: ["exam","padhai","study","class","school","college","notes","syllabus","marks","test"],
      anime_media: ["anime","manga","movie","series","song","music","game","gaming","minecraft","freefire"],
      fitness_life: ["pushup","gym","health","neend","sleep","morning","routine","mood","dost"]
    };
    const found = [];
    for (const [topic, kws] of Object.entries(map)) {
      if (tokens.some(t => kws.includes(t))) found.push(topic);
    }
    return found.length ? found : ["general"];
  }

  // Zero-token online learning update on each user message
  function learnFromUserMessage(text) {
    const clean = String(text || "").trim();
    if (!clean) return;

    const cfg = store.get();
    const ml = Object.assign(
      {
        topicWeights: {},
        wordWeights: {},
        avgUserLen: 35,
        sampleCount: 0,
        preferredStyle: "casual",
        lastTopics: []
      },
      cfg.ml || {}
    );

    const tokens = tokenize(clean);
    const topics = detectTopics(tokens);

    // Exponential moving average for user message length
    const alpha = 0.2;
    ml.sampleCount = (ml.sampleCount || 0) + 1;
    ml.avgUserLen = Math.round((1 - alpha) * (ml.avgUserLen || 35) + alpha * clean.length);

    // Update topic weights (decay slightly so recent interests adapt)
    for (const k of Object.keys(ml.topicWeights)) {
      ml.topicWeights[k] = Number((ml.topicWeights[k] * 0.96).toFixed(3));
    }
    for (const tp of topics) {
      ml.topicWeights[tp] = Number(((ml.topicWeights[tp] || 0) + 1).toFixed(3));
    }

    // Update top word affinity weights (capped to 120 keys to keep storage tiny)
    for (const tk of tokens.slice(0, 12)) {
      ml.wordWeights[tk] = Number(((ml.wordWeights[tk] || 0) + 0.5).toFixed(2));
    }
    const entries = Object.entries(ml.wordWeights)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 120);
    ml.wordWeights = Object.fromEntries(entries);

    ml.lastTopics = topics;
    if (ml.avgUserLen < 28) ml.preferredStyle = "crisp_hinglish";
    else if (ml.avgUserLen > 95) ml.preferredStyle = "detailed_friendly";
    else ml.preferredStyle = "casual";

    store.set({ ml });
  }

  function getLearnedHint() {
    const ml = store.get().ml;
    if (!ml || !ml.sampleCount) return "";
    const topTopics = Object.entries(ml.topicWeights || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k]) => k);
    const topWords = Object.entries(ml.wordWeights || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k]) => k);

    const parts = [`Style: ${ml.preferredStyle}`];
    if (topTopics.length) parts.push(`Top interests: ${topTopics.join(", ")}`);
    if (topWords.length) parts.push(`Frequent terms: ${topWords.join(", ")}`);
    return `Learned user profile (local ML): ${parts.join(" | ")}.`;
  }

  // Inject compact learned hint into system prompt without wasting tokens
  api.hook("prompt:system", prompt => {
    const hint = getLearnedHint();
    if (!hint || String(prompt).includes("Learned user profile")) return prompt;
    return `${prompt}\n${hint}`;
  });

  function ensureAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC({ sampleRate: 24000 });
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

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
    if (curSource) {
      try {
        curSource.stop();
      } catch {}
      curSource = null;
    }
    try {
      if (window.speechSynthesis) speechSynthesis.cancel();
    } catch {}
    resetPlayIcons();
  }

  function cleanSpeechText(raw, limit = 220) {
    return String(raw || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#~]/g, "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit);
  }

  // Tier 3 Fallback: Phone speechSynthesis (0 tokens)
  function speakWithPhoneTts(text) {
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

  // Tier 1 Voice: Cartesia
  async function tryCartesiaVoice(text) {
    const key = `${CARTESIA_MODEL_ID}::${CARTESIA_VOICE_ID}::${text}`;
    let url = cartesiaCache.get(key);

    if (!url) {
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
      url = URL.createObjectURL(await res.blob());

      if (cartesiaCache.size > 40) {
        const oldest = cartesiaCache.keys().next().value;
        const oldUrl = cartesiaCache.get(oldest);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        cartesiaCache.delete(oldest);
      }
      cartesiaCache.set(key, url);
    }

    await new Promise((resolve, reject) => {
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
  }

  // Tier 2 Voice: Gemini TTS (used only if Cartesia fails)
  async function tryGeminiVoice(text) {
    const keys = api.state?.keys || [];
    if (!keys.length) throw new Error("No Gemini API key");

    const cacheKey = `${GEMINI_TTS_MODEL}::${GEMINI_TTS_VOICE}::${text}`;
    let f32 = geminiPcmCache.get(cacheKey);

    if (!f32) {
      let data = null;
      let lastErr = null;

      for (const k of keys) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/interactions`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": k
              },
              body: JSON.stringify({
                model: GEMINI_TTS_MODEL,
                input: [
                  {
                    type: "user_input",
                    content: [{ type: "text", text }]
                  }
                ],
                response_format: { type: "audio", mime_type: "audio/l16", sample_rate: 24000 },
                generation_config: { speech_config: [{ voice: GEMINI_TTS_VOICE }] }
              })
            }
          );
          const json = await res.json();
          if (!res.ok) {
            lastErr = new Error(json?.error?.message || `Gemini TTS ${res.status}`);
            continue;
          }
          data = json;
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!data) throw lastErr || new Error("Gemini TTS failed");

      let b64 = "";
      for (const st of data.steps || []) {
        if (st.type === "model_output") {
          for (const c of st.content || []) {
            if (c.type === "audio" && c.data) b64 = c.data;
          }
        }
      }
      if (!b64) throw new Error("Empty Gemini audio");

      const bin = atob(b64);
      const samples = bin.length >> 1;
      f32 = new Float32Array(samples);
      for (let i = 0; i < samples; i++) {
        let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
        if (v & 0x8000) v -= 0x10000;
        f32[i] = v / 32768;
      }

      if (geminiPcmCache.size > 25) {
        const oldest = geminiPcmCache.keys().next().value;
        geminiPcmCache.delete(oldest);
      }
      geminiPcmCache.set(cacheKey, f32);
    }

    const ctx = ensureAudioCtx();
    if (!ctx) throw new Error("No AudioContext");

    await new Promise(resolve => {
      const buf = ctx.createBuffer(1, f32.length, 24000);
      buf.copyToChannel(f32, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      curSource = src;
      src.onended = () => {
        if (curSource === src) curSource = null;
        resolve();
      };
      src.start();
    });
  }

  // 3-Tier Chain: 1. Cartesia -> 2. Gemini TTS -> 3. Phone TTS
  async function speakThreeTier(rawText, btnEl = null) {
    const cfg = store.get();
    const sameBtn = activeBtn && activeBtn === btnEl && activeBtn.classList.contains("playing");
    stopPlayback();
    if (sameBtn) return;

    const fullClean = cleanSpeechText(rawText, cfg.cartesiaMaxChars || 200);
    if (!fullClean) return;

    if (btnEl) {
      btnEl.classList.add("playing");
      btnEl.textContent = "⏹️";
      activeBtn = btnEl;
    }

    try {
      // 1) Cartesia
      await tryCartesiaVoice(fullClean);
    } catch {
      try {
        // 2) Gemini TTS fallback (short cap to save quota/tokens)
        const shortForGemini = cleanSpeechText(fullClean, cfg.geminiMaxChars || 130);
        await tryGeminiVoice(shortForGemini);
      } catch {
        // 3) Phone TTS fallback (0 tokens)
        await speakWithPhoneTts(fullClean);
      }
    } finally {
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
    btn.title = "Is message ko suno (Cartesia → Gemini → Phone TTS)";
    btn.setAttribute("aria-label", "Message suno");
    btn.addEventListener("click", () => speakThreeTier(text, btn));

    row.appendChild(btn);
    bubbleEl.insertAdjacentElement("afterend", row);
  }

  api.on("message:bubble", ({ el, text, sender }) => {
    attachPlayButton(el, text, sender);
  });

  // Learn from user inputs in background with 0 API calls
  api.hook("user:beforeSend", payload => {
    if (payload && payload.text) {
      learnFromUserMessage(payload.text);
    }
    return payload;
  });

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

    const tauntThreshold = cfg.tauntAfterMins || 30;
    if (hadPrev && gapMins >= tauntThreshold) {
      setTimeout(() => {
        api.ai.turn(
          `Boss ${gapMins} minute baad app khol ke aaya hai. Halka sa dostana taunt maar ki itni der kahan gayab tha aur pichli aakhiri baat (${carrySummary || "purani baatein"}) ka chhota zikr kar.`
        );
      }, 1200);
    }
  }

  setTimeout(handleAppOpen, 250);

  api.registerCommand(
    "mlvoice",
    "Inspect or tune local ML & voice chain: /mlvoice stats, /mlvoice reset, /mlvoice fresh on|off",
    raw => {
      const parts = (raw || "").trim().toLowerCase().split(/\s+/);
      const sub = parts[0] || "stats";
      const val = parts[1] || "";
      const cfg = store.get();

      if (sub === "reset") {
        store.set({
          ml: {
            topicWeights: {},
            wordWeights: {},
            avgUserLen: 35,
            sampleCount: 0,
            preferredStyle: "casual",
            lastTopics: []
          }
        });
        api.ui.addNote("Local ML learning data reset kar diya (0 tokens used).");
        return;
      }

      if (sub === "fresh") {
        store.set({ freshOnOpen: val !== "off" });
        api.ui.addNote(`Fresh chat on open: ${val !== "off" ? "ON" : "OFF"}`);
        return;
      }

      const ml = cfg.ml || {};
      const topT = Object.entries(ml.topicWeights || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k, v]) => `${k}(${v})`)
        .join(", ") || "none";

      api.ui.addNote(
        `Voice Chain: Cartesia → Gemini TTS → Phone TTS | Samples: ${ml.sampleCount || 0} | Style: ${ml.preferredStyle || "casual"} | Topics: ${topT}`
      );
    }
  );
});
