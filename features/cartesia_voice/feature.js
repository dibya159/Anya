AanyaBridge.register("cartesia_voice", api => {
  const DEFAULT_API_KEY = "Sk_car_qvzPTiPtzEtECNmmb6DNKq";
  // Cartesia dashboard se apni pasandida voice ID set kar sakte ho (/cartesia voice <ID>)
  const DEFAULT_VOICE_ID = "a0e99841-438c-4a64-b679-ae501e7d6091";
  const DEFAULT_MODEL_ID = "sonic-multilingual";
  const CARTESIA_VERSION = "2024-06-10";

  const store = api.store({
    enabled: true,
    apiKey: DEFAULT_API_KEY,
    voiceId: DEFAULT_VOICE_ID,
    modelId: DEFAULT_MODEL_ID
  });

  const audioCache = new Map();
  let curAudio = null;
  let lastSpokenKey = "";
  let lastSpokenAt = 0;

  function stopAudio() {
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
  }

  function cleanSpeechText(raw) {
    return String(raw || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[*_`#~]/g, "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function speakFallback(text) {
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

  async function synthesizeCartesiaUrl(text, cfg) {
    const key = `${cfg.modelId}::${cfg.voiceId}::${text}`;
    if (audioCache.has(key)) {
      return audioCache.get(key);
    }

    const res = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": (cfg.apiKey || DEFAULT_API_KEY).trim(),
        "Cartesia-Version": CARTESIA_VERSION
      },
      body: JSON.stringify({
        model_id: cfg.modelId || DEFAULT_MODEL_ID,
        transcript: text,
        voice: {
          mode: "id",
          id: (cfg.voiceId || DEFAULT_VOICE_ID).trim()
        },
        output_format: {
          container: "mp3",
          encoding: "mp3",
          sample_rate: 44100
        }
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Cartesia ${res.status}: ${errText.slice(0, 120)}`);
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);

    if (audioCache.size > 40) {
      const oldest = audioCache.keys().next().value;
      const oldUrl = audioCache.get(oldest);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      audioCache.delete(oldest);
    }

    audioCache.set(key, url);
    return url;
  }

  function playAudioUrl(url) {
    return new Promise((resolve, reject) => {
      stopAudio();
      const audio = new Audio(url);
      curAudio = audio;
      audio.onended = () => {
        if (curAudio === audio) curAudio = null;
        resolve();
      };
      audio.onerror = e => {
        if (curAudio === audio) curAudio = null;
        reject(e);
      };
      audio.play().catch(reject);
    });
  }

  async function sayDefault(text) {
    const clean = cleanSpeechText(text);
    if (!clean) return;

    const dedupKey = clean.slice(0, 180);
    const now = Date.now();
    if (dedupKey === lastSpokenKey && now - lastSpokenAt < 1800) return;
    lastSpokenKey = dedupKey;
    lastSpokenAt = now;

    const cfg = store.get();
    if (!cfg.enabled) {
      await speakFallback(clean);
      return;
    }

    // Long text ko chunks mein tod kar smooth playback
    const chunks = clean.match(/[^.!?।…]+[.!?।…]*\s*/g) || [clean];
    for (const part of chunks.slice(0, 4)) {
      const piece = part.trim();
      if (!piece) continue;
      try {
        const url = await synthesizeCartesiaUrl(piece, cfg);
        await playAudioUrl(url);
      } catch (err) {
        api.ui.addNote("Cartesia fallback: " + err.message);
        await speakFallback(piece);
      }
    }
  }

  // Expose helper on window so core voice/call can also trigger it directly
  window.AanyaCartesiaVoice = {
    say: sayDefault,
    stop: stopAudio,
    setConfig: patch => store.set(patch)
  };

  // Normal chat & call replies par Cartesia voice chalao
  api.on("message:bubble", ({ text, sender }) => {
    if (sender !== "bot" || !text) return;
    const callScreen = document.getElementById("call");
    const voiceBtn = document.getElementById("voiceBtn");
    const isCallOpen = !!(callScreen && !callScreen.hidden);
    const isVoiceOn = !!(voiceBtn && voiceBtn.classList.contains("on"));
    if (isCallOpen || isVoiceOn || store.get().enabled) {
      sayDefault(text);
    }
  });

  api.on("call:end", stopAudio);

  const orb = document.getElementById("orb");
  if (orb) {
    orb.addEventListener("click", stopAudio);
  }

  api.registerCommand("cartesia", "Cartesia voice settings: /cartesia on|off, /cartesia key <KEY>, /cartesia voice <VOICE_ID>", raw => {
    const arg = (raw || "").trim();
    const lower = arg.toLowerCase();
    const cfg = store.get();

    if (!arg) {
      api.ui.addNote(
        `Cartesia: ${cfg.enabled ? "DEFAULT ON" : "OFF"} | Model: ${cfg.modelId} | Voice: ${cfg.voiceId}`
      );
      return;
    }
    if (lower === "on") {
      store.set({ enabled: true });
      api.ui.addNote("Cartesia ab default voice ban gayi.");
      return;
    }
    if (lower === "off") {
      store.set({ enabled: false });
      stopAudio();
      api.ui.addNote("Cartesia OFF kar di (phone voice fallback).");
      return;
    }
    if (lower.startsWith("key ")) {
      store.set({ apiKey: arg.slice(4).trim() });
      api.ui.addNote("Cartesia API key update ho gayi.");
      return;
    }
    if (lower.startsWith("voice ")) {
      const vid = arg.slice(6).trim();
      if (vid) {
        store.set({ voiceId: vid });
        api.ui.addNote("Cartesia voice ID set ho gayi: " + vid);
      }
    }
  });
});
