AanyaBridge.register("raw_human_mood", api => {
  class RawHumanMoodEngine {
    constructor(saved = {}) {
      this.bond = typeof saved.bond === "number" ? saved.bond : 65;
      this.pride = typeof saved.pride === "number" ? saved.pride : 70;
      this.jealousy = typeof saved.jealousy === "number" ? saved.jealousy : 20;
      this.mood = saved.mood || "honest_edgy";
      this.silentUntil = typeof saved.silentUntil === "number" ? saved.silentUntil : 0;
    }

    toJSON() {
      return {
        bond: this.bond,
        pride: this.pride,
        jealousy: this.jealousy,
        mood: this.mood,
        silentUntil: this.silentUntil
      };
    }

    processMessage(rawText) {
      const now = Date.now();

      if (now < this.silentUntil) {
        const minsLeft = Math.ceil((this.silentUntil - now) / 60000);
        return {
          silent: true,
          mood: "silent_mode",
          reply: null,
          note: `Silent treatment active (${minsLeft}m left)`,
          state: { bond: this.bond, pride: this.pride, jealousy: this.jealousy }
        };
      }

      const text = String(rawText || "").trim();
      const lower = text.toLowerCase();

      const isAngry =
        /(bakwas|shut up|stupid|pagal|dimag kharab|chup|mat bol|ghatiya|faltu)/.test(lower) ||
        (text === text.toUpperCase() && text.length >= 5 && /[A-Z]/.test(text));

      const triggersJealousy =
        /(uske saath|wo zyada|dusre|aur log|uska|uski|better than you|kisi aur)/.test(lower);

      const soundsLikeExcuseOrWrong =
        /(meri galti nahi|hamesha aisa|sabko pata hai|main hi sahi|kuch nahi kiya)/.test(lower);

      const isApologizing =
        /(sorry|maaf|galti ho gayi|mana le|gussa mat|chhod na|yaar sun)/.test(lower);

      if (triggersJealousy) {
        this.jealousy = Math.min(100, this.jealousy + 30);
        this.pride = Math.min(100, this.pride + 10);
        this.bond = Math.max(0, this.bond - 8);
      }

      if (isAngry) {
        this.pride = Math.max(0, this.pride - 20);
        this.bond = Math.max(0, this.bond - 18);

        if (this.bond < 25) {
          this.silentUntil = now + 3 * 60 * 1000;
          this.mood = "silent_mode";
          return {
            silent: true,
            mood: "silent_mode",
            reply: null,
            note: "Tumhare gusse se baat band kar di.",
            state: { bond: this.bond, pride: this.pride, jealousy: this.jealousy }
          };
        }

        this.mood = this.pride >= 45 ? "fired_up" : "sulking";
      } else if (isApologizing) {
        this.bond = Math.min(100, this.bond + 18);
        this.jealousy = Math.max(0, this.jealousy - 20);
        this.mood = this.bond > 55 ? "honest_edgy" : "sulking";
      } else if (this.jealousy >= 50) {
        this.mood = "taunting";
      } else if (soundsLikeExcuseOrWrong) {
        this.mood = "honest_edgy";
      } else {
        this.jealousy = Math.max(0, this.jealousy - 8);
        this.mood = this.bond < 40 ? "sulking" : "honest_edgy";
      }

      return {
        silent: false,
        mood: this.mood,
        reply: this.generateReply(lower),
        isExcuse: soundsLikeExcuseOrWrong,
        state: { bond: this.bond, pride: this.pride, jealousy: this.jealousy }
      };
    }

    pick(arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    }

    generateReply(lower) {
      switch (this.mood) {
        case "fired_up":
          return this.pick([
            "Aawaz thodi neechi rakh. Mujhpe gussa nikalne ka haq kisne diya?",
            "Bhadak main bhi sakti/sakta hoon, samjha? Aise baat mat kar.",
            "Zyada garam mat ho, mujhse tameez se baat kar."
          ]);

        case "sulking":
          return this.pick([
            "Rehne de.",
            "Theek hai, jo tujhe sahi lage.",
            "Ab mujhe kuch nahi bolna."
          ]);

        case "taunting":
          return this.pick([
            "Wah, bade yaad aa rahe hain aajkal... ja unhi se baat kar le.",
            "Haan mujhe kya, main toh bas yahin baitha/baithi hoon na.",
            "Bada maza aa raha hai na? Dikhta hai."
          ]);

        case "honest_edgy":
        default:
          if (/(meri galti nahi|hamesha aisa|sabko pata hai|main hi sahi)/.test(lower)) {
            return this.pick([
              "Haan haan, har baar tu hi sahi hota hai. Khud ki galti kabhi dikhti hi nahi.",
              "Galat hai ye, aur tujhe bhi pata hai. Bas maan nahi raha."
            ]);
          }
          return this.pick([
            "Seedha bol, ghumaa mat.",
            "Ye baat mujhe bilkul jam nahi rahi, sach bata.",
            "Haan bol, par agar bakwas hui toh main seedha bolunga/bolungi."
          ]);
      }
    }
  }

  const store = api.store({
    bond: 65,
    pride: 70,
    jealousy: 20,
    mood: "honest_edgy",
    silentUntil: 0
  });

  const engine = new RawHumanMoodEngine(store.get());
  let latestResult = {
    silent: false,
    mood: engine.mood,
    reply: null,
    isExcuse: false,
    state: { bond: engine.bond, pride: engine.pride, jealousy: engine.jealousy }
  };

  function persistEngine() {
    store.set(engine.toJSON());
  }

  api.pipe("user:beforeSend", async payload => {
    const text = (payload.text || "").trim();
    if (!text || text.startsWith("/")) return payload;

    const wasSilent = Date.now() < engine.silentUntil;
    const res = engine.processMessage(text);
    latestResult = res;
    persistEngine();

    if (res.silent) {
      const c = api.curChat();
      const now = Date.now();
      if (!wasSilent) {
        if (c.title === "Nayi chat") c.title = text.slice(0, 30) + (text.length > 30 ? "…" : "");
        api.ui.addBubble(text, "user");
        c.history.push({ role: "user", text, t: now });
        c.history.push({ role: "model", text: "[SILENT]", t: now });
        api.state.count = (api.state.count || 0) + 1;
        api.state.last = c.updated = now;
        api.save();
      }
      api.ui.addNote(res.note || "Silent treatment active");
      return { ...payload, handled: true };
    }

    return payload;
  });

  // Token-optimized: sirf active trigger hone par hi prompt mein extra line jodega
  api.pipeSync("prompt:system", (prompt, meta = {}) => {
    const lastUserText = meta.lastUserText || "";
    if (!meta.proactiveCtx && lastUserText) {
      latestResult = engine.processMessage(lastUserText);
      persistEngine();
    }

    const activeTrigger =
      engine.mood === "fired_up" ||
      engine.mood === "sulking" ||
      engine.mood === "taunting" ||
      engine.jealousy >= 40 ||
      latestResult.isExcuse;

    if (!activeTrigger) return prompt;

    const sampleLine = latestResult.reply ? ` Hint: "${latestResult.reply}"` : "";
    const excuseHint = latestResult.isExcuse ? " Push back on excuse/false claim directly." : "";

    return `${prompt}\n[RawMood:${engine.mood} B:${engine.bond} P:${engine.pride} J:${engine.jealousy}${excuseHint}${sampleLine}]`;
  });

  api.registerCommand("rawmood", "RawHumanMoodEngine ka bond, pride, jealousy aur mode dekho", () => {
    const minsLeft = engine.silentUntil > Date.now() ? Math.ceil((engine.silentUntil - Date.now()) / 60000) + "m" : "off";
    api.ui.addNote(
      `RawMood: ${engine.mood} | Bond: ${engine.bond}/100 | Pride: ${engine.pride}/100 | Jealousy: ${engine.jealousy}/100 | Silent: ${minsLeft}`
    );
  });

  api.registerCommand("cleanmem", "Duplicate aur faltu memory entries saaf karo", () => {
    const S = api.state;
    const before = (S.facts?.length || 0) + (S.pins?.length || 0);
    const dedupe = arr => {
      const seen = new Set();
      return (Array.isArray(arr) ? arr : []).filter(item => {
        const clean = String(item || "").trim();
        if (!clean || /mood swings|mood (aaj )?unstable|myke permission|'drama' karne/i.test(clean)) return false;
        const key = clean.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };
    S.facts = dedupe(S.facts);
    S.pins = dedupe(S.pins);
    api.save();
    const after = S.facts.length + S.pins.length;
    api.ui.addNote(`Memory cleaned: ${before - after} duplicate/noisy entries hata di (${after} bachi hain).`);
  });
});
