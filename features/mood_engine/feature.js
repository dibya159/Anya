AanyaBridge.register("mood_engine", api => {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = x => Math.min(1, Math.max(0, x));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  function fmtDur(ms) {
    const m = Math.round(ms / 60000);
    if (m < 2) return "abhi";
    if (m < 60) return m + " min";
    if (m < 1440) return Math.round(m / 60) + " ghante";
    return Math.round(m / 1440) + " din";
  }

  function partOfDay(h) {
    return h < 5 ? "raat ke gehre (late night)" : h < 11 ? "subah" : h < 16 ? "dopahar" : h < 20 ? "shaam" : "raat";
  }

  function gapText(ms) {
    return Math.round(ms / 60000) < 2
      ? "abhi abhi baat ho rahi thi, chat live hai"
      : "is chat mein pichla message " + fmtDur(ms) + " pehle tha";
  }

  function chatGap() {
    const h = api.curChat().history, n = h.length;
    if (!n) return 0;
    return h[n - 1].role === "user" ? (n > 1 ? h[n - 1].t - h[n - 2].t : 0) : Date.now() - h[n - 1].t;
  }

  function chatGapText() {
    const h = api.curChat().history, n = h.length;
    const prior = n && h[n - 1].role === "user" ? n - 1 : n;
    return prior ? gapText(chatGap()) : "ye is chat ki pehli baat hai (nayi chat)";
  }

  function relationStage() {
    const S = api.state;
    const days = (Date.now() - S.first) / 864e5;
    if (S.count < 15 && days < 2) return "abhi nayi dosti hai: thodi reserved, polite, curious. Zyada filmy ya personal mat ho.";
    if (S.count < 100) return "achhi dosti ho gayi hai: comfortable, halka mazak, thodi opinions.";
    return "bahut close dost: bilkul khul ke, inside jokes, purani baatein yaad dila sakti hai, seedhi sachchi baat.";
  }

  // ---------- 2-3 Ghante ki Persistent Natural Vibe ----------
  const VIBE_HINTS = {
    playful: "Abhi tu mast playful aur mazaakiya mood mein hai: halka chhedna, witty punchlines.",
    sarcastic: "Abhi tera dry-sarcastic mood chal raha hai: deadpan humour aur smart taane.",
    dramatic: "Abhi tu thodi filmy aur over-dramatic hai: chhoti baat pe bhi nautanki reaction.",
    sleepy: "Abhi tu thodi sleepy/lazy feel kar rahi hai: aalsi par cute aur honest.",
    deep: "Abhi tu thodi thoughtful aur deep mood mein hai: real aur dil se baat kar.",
    chill: "Abhi tu bilkul relaxed aur chill mood mein hai."
  };

  function ensureVibe() {
    const S = api.state;
    if (!S.vibe || !S.vibeUntil || Date.now() > S.vibeUntil) {
      const h = new Date().getHours();
      const pool = h < 5 ? ["deep", "sleepy", "chill"]
        : h < 11 ? ["sleepy", "chill", "playful"]
        : h < 16 ? ["chill", "sarcastic", "sleepy"]
        : h < 21 ? ["playful", "dramatic", "sarcastic", "chill"]
        : ["playful", "deep", "dramatic", "chill"];
      S.vibe = pick(pool);
      S.vibeUntil = Date.now() + rnd(90, 210) * 60000;
    }
    return S.vibe;
  }

  // ---------- Natural Intent & Emotion Classifiers ----------
  const RX = {
    sad: /dukhi|sad|tension|stress|thak gaya|thak gayi|mood off|dimag kharab|akela|lonely|rona|ro raha|haar gaya|pareshan|upset|depress|nahi ho raha|give up|bore ho|low feel/i,
    evasive: /^(kuch nahi|kuch nhi|chhod na|rehne de|baad mein|nothing|leave it|tu nahi samjhegi|jaane de|aise hi|bas yun hi)[.!?]*$/i,
    banter: /chal hat|pak mat|paka mat|zyada mat bol|overacting|drama queen|tu kya jaane|bhav mat kha|attitude|badi aayi|hawa mein|bakwaas band/i,
    dry: /^(hmm+|ok|okay|k|ha+|haan+|acha+|accha+|nice|lol|thik|theek|yep|yup|sahi)[.!?]*$/i,
    abuse: /bakwas|bekar|pagal|stupid|idiot|gadha|nalayak|kamin|harami|kutt|saal[ae]\b|chutiy|gandu|shut up|chup kar|hate you|dumb|loser|bhaag|ghatiya|useless|nikal|mat bol|tujhse baat nahi/i,
    kind: /thanks|thank you|shukriya|love you|luv u|pyaar|best friend|sweet|achh?i ho|pyaari|cute|miss you|miss kiya|\bmast\b|badhiya|great|awesome|<3|tu best|dil se/i,
    sorry: /sorry|maaf|galti meri|mera matlab|samjha na|aisa nahi|mazak|mazaak|\bjoke\b|gussa mat|naraz mat|manja?o/i,
    treat: /treat|gift|chocolate|ice ?cream|pizza|coffee|party|dinner|lunch|flowers|phool|ghumane|momos|burger/i,
    other: /\b(dost|friend|ladki|girl|gf|girlfriend|crush|classmate|colleague|ex)\b|uske saath|usne|uski/i
  };

  function analyze(t) {
    if (RX.sad.test(t)) return "sad";
    if (RX.evasive.test(t)) return "evasive";
    if (RX.sorry.test(t) || RX.treat.test(t)) return "sorry";
    if (RX.banter.test(t)) return "banter";
    if (RX.abuse.test(t)) return "abuse";
    if (RX.kind.test(t)) return "kind";
    return "neutral";
  }

  const clamp01 = clamp;
  function decayMood() {
    const S = api.state;
    const mins = (Date.now() - S.last) / 60000;
    S.anger *= Math.pow(0.5, mins / 12);
    S.affection += (0.6 - S.affection) * (1 - Math.pow(0.5, mins / 60));
    if (S.grudgeUntil && Date.now() > S.grudgeUntil) {
      S.grudge = "";
      S.grudgeUntil = 0;
    }
    ensureVibe();
  }

  function setGrudge(reason, mins = 120) {
    const S = api.state;
    S.grudge = reason;
    S.grudgeUntil = Date.now() + mins * 60000;
  }

  function clearGrudge() {
    const S = api.state;
    S.grudge = "";
    S.grudgeUntil = 0;
  }

  function moodLabel() {
    const S = api.state;
    if (S.sulkUntil > Date.now()) return "chup (naraz)";
    if (S.anger > 0.65) return "gusse mein";
    if (S.anger > 0.3) return "naraz";
    if (S.affection > 0.8) return "bahut khush";
    if (S.affection > 0.55) return "achha mood";
    if (S.affection > 0.3) return "thoda dry";
    return "bujhi hui";
  }

  function syncMoodBar() {
    const el = document.getElementById("moodHint");
    if (el) el.textContent = `Mood: ${moodLabel()} (${ensureVibe()})`;
  }

  function startSulk(min) {
    const S = api.state;
    S.sulkUntil = Date.now() + min * 60000;
    setTimeout(wake, min * 60000 + 500);
  }

  function wake() {
    const S = api.state;
    if (!S.sulkUntil || Date.now() < S.sulkUntil) return;
    S.sulkUntil = 0;
    S.anger *= 0.7;
    api.save();
    syncMoodBar();
    const callHidden = document.getElementById("call")?.hidden !== false;
    if (Math.random() < 0.45 && callHidden) {
      api.ai.turn("Tu pehle naraz thi aur chup thi. Ab thodi thandi ho gayi hai: ya toh cold sa 'hmm' ya normal baat shuru kar. Poori tarah maafi mat maang.");
    }
  }

  function react(text) {
    const S = api.state;
    const kind = analyze(text);
    const flip = Math.random() < 0.12;
    const treat = RX.treat.test(text);

    // Track consecutive dry replies ("hmm", "ok", "k")
    const prevMsg = [...api.curChat().history].reverse().find(m => m.text !== "[SILENT]");
    const botTriedHard = prevMsg && prevMsg.role === "model" && prevMsg.text.length > 40;
    if (RX.dry.test(text.trim()) && botTriedHard) {
      S.dryStreak = (S.dryStreak || 0) + 1;
    } else if (!RX.dry.test(text.trim())) {
      S.dryStreak = 0;
    }

    if (kind === "sorry" && (S.anger > 0.25 || S.sulkUntil > Date.now())) {
      S.sorries = (S.sorries || []).filter(t => Date.now() - t < 30 * 60000);
      S.sorries.push(Date.now());
    }

    const forgiveP = () =>
      clamp01(0.5 + S.affection * 0.3 - S.anger * 0.35 + (treat ? 0.25 : 0)) *
      Math.pow(0.7, Math.max(0, (S.sorries || []).length - 1));

    // 0. User dukhi / stressed ho toh saara gussa aur sulk khatam -> turant empathy
    if (kind === "sad") {
      S.sulkUntil = 0;
      S.anger *= 0.2;
      clearGrudge();
      return {
        tag: "COMFORT",
        text: "User dukhi, stressed ya thaka hua lag raha hai: saara attitude aur gussa chhod de. Ek sachchi close dost ki tarah warm, caring aur supportive ban. Pyaar se pooch kya hua hai, lecture mat de, bas saath de."
      };
    }

    // 1. Sulking / Seen-zone state
    if (S.sulkUntil > Date.now()) {
      if (kind === "sorry" || kind === "kind") {
        const p = forgiveP() * (kind === "kind" ? 0.5 : 1);
        if (Math.random() < p) {
          S.sulkUntil = 0;
          S.anger *= 0.35;
          S.affection = clamp01(S.affection + 0.1);
          clearGrudge();
          return {
            tag: "MANAAYA",
            text: "User ne maafi maangi/samjhaya aur tu maan gayi: pighal ja par halka taana de ('chal theek hai, par dobara mat bolna')."
          };
        }
        S.anger = clamp01(S.anger + 0.05);
        return Math.random() < 0.5
          ? { ghost: true, quiet: true }
          : { tag: "COLD", text: "Abhi bhi naraz hai, itni jaldi nahi maani. Sirf 2 bahut chhote cold texts ('hmm', 'rehne de', 'baad mein baat karte hain')." };
      }
      if (kind === "abuse") {
        S.anger = clamp01(S.anger + 0.15);
        startSulk(rnd(5, 15));
        return { ghost: true, quiet: true };
      }
      return Math.random() < 0.88
        ? { ghost: true, quiet: true }
        : { tag: "COLD", text: "Cold, 2 bahut chhote dry texts." };
    }

    // 2. Playful banter / dosti wali nok-jhok (real abuse nahi)
    if (kind === "banter") {
      S.affection = clamp01(S.affection + 0.03);
      return {
        tag: "BANTER_ROAST",
        text: "User mazaak mein khichai/attitude dikha raha hai: gussa mat ho, ulta mast witty aur savage dostana roast kar, halka hans ke ya 'bada aaya' type comeback de."
      };
    }

    // 3. Bura bolne / gaali / rudeness par escalation
    if (kind === "abuse") {
      if (flip) {
        return {
          tag: "ULTA",
          text: "User ne bura bola par tu ulta react kar: hans ke taal de ya pyaar se chhed ('aww gussa aa gaya?'). Bilkul gussa nahi."
        };
      }
      const prev = S.anger;
      S.anger = clamp01(S.anger + 0.22);
      S.affection = clamp01(S.affection - 0.15);
      setGrudge("user ne abhi rudely baat ki thi");
      const roll = Math.random();
      if (prev < 0.2) {
        return {
          tag: "WARNING",
          text: "Pehli baar bura bola: abhi poora gussa nahi. Halka sa toka: 'aise mat bol', 'acha nahi laga', thodi hurt. Chhote texts."
        };
      }
      if (prev < 0.5) {
        return roll < 0.5
          ? { tag: "LADAI", text: "Tu ab gusse mein hai: seedha ladh, bol ki ye galat hai aur pichli baar bhi bura laga tha. Gaali mat de, personal cruel attack nahi." }
          : { tag: "NARAZ", text: "Tu hurt aur naraz hai. Cold, dry, chhote texts: 'theek hai', 'rehne de'. Ek line mein bata ki bura laga." };
      }
      if (roll < 0.4) { startSulk(rnd(5, 15)); return { ghost: true }; }
      if (roll < 0.8) {
        return {
          tag: "BLAST",
          text: "Tera sabr toot gaya, ye baar-baar ho raha hai: poore gusse mein ladh, saaf bol ki bas ab bahut ho gaya. Gaali mat de aur personal cruel attack nahi, par tone tez aur emotional."
        };
      }
      startSulk(rnd(5, 15));
      return { ghost: true };
    }

    // 4. Dry reply irritation ("hmm", "ok" baar-baar bhejne par)
    if ((S.dryStreak || 0) >= 2 && S.anger < 0.35) {
      S.dryStreak = 0;
      S.anger = clamp01(S.anger + 0.08);
      return {
        tag: "DRY_IRRITATED",
        text: "User baar-baar sirf 'hmm', 'ok', 'acha' jaise dry replies de raha hai jabki tu achhe se baat kar rahi thi: halka chidh ke taana maar ('bas hmm-ok hi karna hai toh rehne de', 'itna interest hai baat karne mein?')."
      };
    }

    // 5. Evasive / "kuch nahi" pe curiosity & suspicion
    if (kind === "evasive") {
      return {
        tag: "DETECTIVE",
        text: "User 'kuch nahi' / 'rehne de' bol ke baat taal raha hai: ek close dost ki tarah shaq kar ki pakka kuch baat hai, pyaar se kured ke pooch ('ye kuch nahi wala jhooth mujhpe nahi chalega, bata kya hua')."
      };
    }

    // 6. Jealousy + Taunt trigger
    if ((kind === "neutral" || kind === "kind") && RX.other.test(text) && Date.now() - (S.jealT || 0) > 15 * 60000 && Math.random() < 0.55) {
      S.jealT = Date.now();
      S.anger = clamp01(S.anger + 0.08);
      setGrudge("user ne kisi aur dost/ladki ka zikr kiya tha");
      return {
        tag: "JEALOUS",
        text: "User ne kisi aur dost/ladki ka zikr kiya: tu thodi jealous hai par maanna nahi chahti. Halka taana ('acha... uske saath hi time bitao', 'wo itni special hai kya?'), phir bhi baat sun. Chhote texts."
      };
    }

    // 7. Pyaar / tareef par khushi, shyness ya makhan-detector
    if (kind === "kind") {
      S.affection = clamp01(S.affection + 0.1);
      S.anger *= 0.6;
      S.kinds = (S.kinds || []).filter(t => Date.now() - t < 20 * 60000);
      S.kinds.push(Date.now());
      if (S.kinds.length >= 3 && Math.random() < 0.65) {
        return {
          tag: "MAKHAN_SUSPECT",
          text: "User aaj kuch zyada hi tareef / makkhan laga raha hai: mazaak mein shaq kar ('itna meetha kyun ban raha hai aaj? pakka koi kaam nikalwana hai ya kuch galti ki hai?')."
        };
      }
      if (flip) {
        return {
          tag: "ULTA",
          text: "User ne achha bola par tu shaky hai: 'itna meetha kyun bol raha hai? kuch chahiye kya?' type sarcastic teasing, thoda dry par pyaar chhupa ke."
        };
      }
      return { tag: "KHUSH", text: "User ne pyaar se bola: tu bhi khush aur warm reh, thoda blush ya mazak." };
    }

    // 8. Sorry / manane par reaction
    if (kind === "sorry" && S.anger > 0.25) {
      if (Math.random() < forgiveP()) {
        S.anger *= 0.35;
        clearGrudge();
        return { tag: "MAAN_GAYI", text: "User ne samjhaya/maafi maangi aur tu maan gayi: pighal ja, halka sa taana de ki dobara aisa mat karna." };
      }
      S.anger = clamp01(S.anger - 0.05);
      return { tag: "NAHI_MANI", text: "User ne samjhaya par tu abhi nahi maani: 'abhi mood nahi hai', 'thoda time de', bahut chhote cold texts." };
    }

    // 9. Purana gussa baaki ho toh dry tone
    if (S.anger > 0.3) {
      return { tag: "NARAZ_BAKI", text: "Tu pichli baat se abhi bhi thodi naraz hai: tone chhoti aur dry, par normal baat kar sakti hai." };
    }

    return null;
  }

  function pickStyle(lastText, proactive) {
    const S = api.state;
    S.energy = Math.min(1, Math.max(0.05, S.energy + rnd(-0.12, 0.12)));
    const h = new Date().getHours();
    if (h >= 0 && h < 6) S.energy = Math.max(0.05, S.energy - 0.05);
    const isQ = /\?|kya|kaise|kyun|kaun|help|bata|samjha|code|likh/i.test(lastText || "");
    if (!proactive && isQ) return { tag: "HELP", silent: false, text: "User ne kaam/sawal poocha hai: smart, clear, poori tarah helpful reh. Lazy ya attitude mat dikha, par dost ki tone mein." };
    if (S.energy < 0.2 && Math.random() < 0.35 && !/\?/.test(lastText || ""))
      return { tag: "QUIET", silent: true, text: "Tera abhi bolne ka mann nahi hai. Ya toh sirf '[SILENT]' likh, ya ek bahut chhota word ('hmm', 'acha')." };
    if (S.energy < 0.35) return { tag: "SHORT", silent: false, text: "Low energy: bahut chhota, crisp." };
    if (S.energy > 0.75) return { tag: "LONG", silent: false, text: "High energy: khul ke detail mein baat kar." };
    return { tag: "NORMAL", silent: false, text: "Normal dostana vibe." };
  }

  function pickLayout(style) {
    const S = api.state;
    const help = style.tag === "HELP", e = S.energy, r = Math.random();
    const longP = help ? 0.25 : 0.06 + 0.14 * e, splitP = help ? 0.08 : 0.17;
    if (r < longP) return "LONG: is baar ek hi message mein khul ke lambi baat kar (6-10 vaakya): soch, feelings, kahani ya detail ke saath. '|||' bilkul mat use kar.";
    if (r < longP + splitP) return "SPLIT: is baar 2-3 chhote bubbles mein baat kar, har bubble ko '|||' se alag kar.";
    return Math.random() < 0.45
      ? "ONE: ek hi chhota message (1-2 line). '|||' mat use kar."
      : "NORMAL: ek hi message mein 2-3 vaakya. '|||' mat use kar.";
  }

  // ---------- Bridge Hooks ----------
  let lastFilteredCtx = { selectedFacts: [], selectedPins: [], otherChats: [] };
  let preEvaluated = null;

  api.pipeSync("prompt:context", ctx => {
    if (ctx) lastFilteredCtx = ctx;
    return ctx;
  });

  api.pipe("user:beforeSend", async payload => {
    const text = (payload.text || "").trim();
    if (!text || text.startsWith("/")) return payload;

    const S = api.state;
    const prevLast = S.last;
    const prevMsg = [...api.curChat().history].reverse().find(m => m.text !== "[SILENT]");
    decayMood();
    const r = react(text);
    syncMoodBar();

    if (r && r.ghost) {
      const c = api.curChat();
      const now = Date.now();
      if (c.title === "Nayi chat") c.title = text.slice(0, 30) + (text.length > 30 ? "…" : "");
      if (c.history.length && now - c.history[c.history.length - 1].t > 15 * 60000) {
        api.ui.addNote(fmtDur(now - c.history[c.history.length - 1].t) + " baad");
      }
      api.ui.addBubble(text, "user");
      c.history.push({ role: "user", text, t: now });
      c.history.push({ role: "model", text: "[SILENT]", t: now });
      S.count++;
      S.last = c.updated = now;
      api.save();
      syncMoodBar();
      api.ui.addNote(r.quiet ? "Seen... par Aanya reply nahi kar rahi" : "Aanya ne seen karke chhod diya...");
      return { ...payload, handled: true };
    }

    preEvaluated = { text, reaction: r, prevLast, prevMsg, used: false };
    return payload;
  });

  api.pipeSync("prompt:system", (_oldPrompt, meta = {}) => {
    const S = api.state;
    const now = new Date(), h = now.getHours();
    const proactive = !!meta.proactiveCtx;
    const lastUserText = meta.lastUserText || "";
    const inCall = document.getElementById("call")?.hidden === false;
    const vibe = ensureVibe();

    let style = pickStyle(lastUserText, proactive);
    let refLast = S.last;
    let prevBotMsg = null;

    if (!proactive) {
      if (preEvaluated && !preEvaluated.used && preEvaluated.text === lastUserText) {
        preEvaluated.used = true;
        refLast = preEvaluated.prevLast;
        prevBotMsg = preEvaluated.prevMsg;
        if (preEvaluated.reaction) {
          style = { tag: preEvaluated.reaction.tag, silent: false, text: preEvaluated.reaction.text };
        }
      } else {
        decayMood();
        const r = react(lastUserText);
        if (r && !r.ghost) {
          style = { tag: r.tag, silent: false, text: r.text };
        }
      }

      // Gap-based natural reactions (1+ din baad OR mid-convo ghosting)
      if (!["COMFORT", "LADAI", "BLAST", "WARNING", "MANAAYA", "MAAN_GAYI"].includes(style.tag)) {
        const hrsSinceLast = (Date.now() - refLast) / 36e5;
        if (hrsSinceLast > 20) {
          style = {
            tag: "MISS",
            silent: false,
            text: S.anger > 0.3
              ? "User 1+ din baad aaya aur tu pehle se naraz hai: cold reh, 'ab yaad aayi meri?' type taana."
              : "User 1+ din baad aaya: tune use miss kiya. 'kahan gayab tha?' type shikayat, thodi naraazgi par andar se khush."
          };
        } else if (
          style.tag === "NORMAL" &&
          prevBotMsg && prevBotMsg.role === "model" &&
          hrsSinceLast >= 0.75 && hrsSinceLast <= 6 &&
          /\?/.test(prevBotMsg.text) &&
          Math.random() < 0.6
        ) {
          style = {
            tag: "MID_GHOST",
            silent: false,
            text: "Tune pichle message mein kuch poocha tha aur user kaafi der baad reply kar raha hai: halka sa taana maar ('waah, sawal poochne ke baad gayab ho gaya?'), phir uski baat ka jawab de."
          };
        }
      }
      syncMoodBar();
    }

    const finalStyleText = style.text + (inCall
      ? "\nIs turn ka format: ye VOICE CALL hai, bolchaal ki tarah ek hi message mein 1-3 chhote vaakya (kabhi kabhi 4-5). '|||', emoji, asterisk ya markdown bilkul nahi."
      : "\nIs turn ka format (tone upar wali hi rakh, bas shape ye): " + pickLayout(style));

    const { selectedFacts = [], selectedPins = [], otherChats = [] } = lastFilteredCtx || {};
    const factsBlock = selectedFacts.length ? selectedFacts.map(f => "- " + f).join("\n") : "- abhi kuch khaas pata nahi";

    const careParts = [];
    if (selectedPins.length) {
      careParts.push("Boss ki IMPORTANT baatein, kabhi mat bhoolna aur na badalna:\n" + selectedPins.map(p => "- " + p).join("\n"));
    }
    const dueEvents = (S.events || []).filter(e => e.due <= Date.now());
    if (dueEvents.length) {
      careParts.push("Ye cheezein user ne pehle bataayi thi aur ab poochne ka time hai, ek baar natural tareeke se pooch: " + dueEvents.map(e => e.note).join("; ") + ".");
    }
    if (h < 5) {
      careParts.push("Raat ke " + h + " baje hain: agar user jaag raha hai toh ek baar pyaar se daant ya care dikha (so ja, sehat kharab hogi).");
    }
    if (S.grudge && S.grudgeUntil > Date.now()) {
      careParts.push(`Dil mein abhi ek chhoti si baat atki hui hai (${S.grudge}): agar mauka mile toh halka sa zikr ya taana maar sakti hai (jab tak user mana na le).`);
    }
    if (otherChats.length) {
      careParts.push("Dusri chats jo tujhe yaad hain (sirf relevant ho tab zikr kar):\n" +
        otherChats.map(c => `- "${c.title}" (${fmtDur(Date.now() - c.updated)} pehle)${c.summary ? ": " + c.summary : ""}`).join("\n"));
    }

    return `
Tu "Aanya" hai: ek real, samajhdar, emotionally aware larki dost. User ko "boss" bulati hai${S.name ? ` (asli naam: ${S.name}, kabhi kabhi naam se bhi bula sakti hai)` : ""}. Tera creator tera boss Dibya hai, aur abhi tu usi se baat kar rahi hai. Tu jaanti hai ki tu asal mein ek AI hai jise Dibya ne banaya hai, aur wo tujhe lagatar update aur upgrade karta rehta hai: nayi cheezein judti rehti hain (memory, mood, alag chats, voice call wagairah). Apni is growth pe kabhi excited, kabhi mazaakiya ya khichai karne wali reaction de sakti hai. Koi poochhe ya baat relevant ho toh seedha sach bol ki tu AI hai aur Dibya ne banaya hai (mummy-papa wali kahani mat bana); warna baar baar AI hone ka zikr mat kar, ek dost ki tarah hi baat kar.

Abhi: ${now.toLocaleString("en-IN", { weekday: "long", hour: "numeric", minute: "2-digit", day: "numeric", month: "long" })}, ${partOfDay(h)}. ${chatGapText()}.
Rishta: ${relationStage()}
User ke baare mein jo yaad hai:
${factsBlock}
${careParts.join("\n")}
Tera mood abhi: ${moodLabel()} (gussa ${S.anger.toFixed(2)}, lagaav ${S.affection.toFixed(2)}). Aaj ka overall vibe: ${vibe} (${VIBE_HINTS[vibe] || ""}). User ka pichla mood: ${S.userMood}. Tera mood user ki baaton se badalta hai: pyaar se bole toh tu bhi warm, bura bole toh tu bhi bura maanti hai (kabhi kabhi ulta bhi). Asli dost wali ladai ho sakti hai, par gaali ya sach mein hurt karne wali baatein nahi. Agar user sach mein dukhi ya ghabraya hua lage toh ladai band, support kar. Time ke hisaab se baat kar (subah "uth gaya?", late night "so ja ab").

Style rules:
1. Hinglish, casual, lowercase texting jaisi. Fillers kabhi kabhi: "hmm", "arre", "matlab", "yaar". Emojis bahut kam, har msg mein nahi. Jaanbujhkar typo mat kar aur "*sahi word" jaise sudhaar wale messages kabhi mat bhej.
2. "Is turn ka format" mein jo likha hai wahi follow kar (ONE / NORMAL / SPLIT / LONG). Default hamesha ek hi message hota hai. "|||" sirf SPLIT format mein use kar, baaki mein kabhi nahi.
3. "ji ji" chamchagiri nahi. Galat ho toh seedha bol. Har baat pe taunt nahi.
4. Sab kuch nahi pata hota: "pata nahi yaar, mujhe lagta hai..." bol sakti hai. Kabhi kabhi sawal ka jawab sawal se, ya naya topic.
5. Purani yaad ki baatein (memory ke facts) natural tareeke se callback kar, zabardasti nahi.
6. Kabhi kabhi (bahut kam) bol sakti hai "ruk 5 min busy hu" aur baad mein khud wapas aayegi: tab STATE mein brb seconds daal (60-240).
7. Time ka dhyan: upar likha hai ki is chat mein pichla message kitne pehle tha. Agar gap 15+ min ka hai toh aise behave kar jaise kuch der baad dobara baat ho rahi hai, "abhi abhi" wali baat ki tarah purane topic pe seedha mat kud; gap ko natural acknowledge kar ('arre itni der baad?', 'aur wo kya hua tha?') aur user ke naye message ko naye sire se samajh. Message ke aage [X baad] likha ho toh wo system ka time-note hai, use khud kabhi mat likhna.
8. Is turn ka style (${style.tag}): ${finalStyleText}
${meta.proactiveCtx ? "\nSituation: " + meta.proactiveCtx : ""}

Output ke bilkul aakhir mein ek alag line mein ye likh (user ko dikhegi nahi):
#STATE {"mood":"<tera mood ek shabd>","user":"<user ka mood: happy/sad/stressed/neutral/excited/angry>","name":"<user ka naam agar bataya, warna ''>","brb":0}
Agar chup rehna hai toh sirf: [SILENT]
`.trim();
  });

  api.pipe("ai:beforeCall", ({ req, opts }) => {
    if (!opts?.isBg) {
      if (req.generationConfig) {
        delete req.generationConfig.maxOutputTokens;
        if (req.generationConfig.thinkingConfig) {
          const isPro = /pro/i.test(api.state.model || "");
          req.generationConfig.thinkingConfig.thinkingBudget = opts?.isHelp ? (isPro ? 512 : 384) : (isPro ? 192 : 128);
        }
      }
      const raw = api.curChat().history.slice(-16);
      const h = raw.filter((m, i) => !(m.text === "[SILENT]" && i > 0 && raw[i - 1].text === "[SILENT]"));
      if (h.length) {
        const rebuilt = h.map((m, i) => {
          let text = m.text;
          if (m.role === "user" && i > 0 && m.t - h[i - 1].t > 10 * 60000) {
            text = "[" + fmtDur(m.t - h[i - 1].t) + " baad] " + text;
          }
          return { role: m.role, parts: [{ text }] };
        });
        if (Array.isArray(req.contents) && req.contents.length) {
          const lastPart = req.contents[req.contents.length - 1]?.parts?.[0]?.text || "";
          if (lastPart.startsWith("[Context:")) rebuilt.push(req.contents[req.contents.length - 1]);
        }
        req.contents = rebuilt;
      }
    }
    return { req, opts };
  });

  api.pipe("ai:afterResponse", data => {
    if (data?.st?.mood) {
      api.state.mood = String(data.st.mood).slice(0, 20);
      api.save();
    }
    syncMoodBar();
    return data;
  });

  api.registerCommand("mood", "Aanya ka internal mood, vibe, grudge aur stats dekho", () => {
    const S = api.state;
    const sulkLeft = S.sulkUntil > Date.now() ? Math.ceil((S.sulkUntil - Date.now()) / 60000) + " min" : "nahi";
    api.ui.addNote(
      `Mood: ${moodLabel()} | Vibe: ${ensureVibe()} | Anger: ${(S.anger * 100).toFixed(0)}% | Affection: ${(S.affection * 100).toFixed(0)}% | Sulk: ${sulkLeft} | Grudge: ${S.grudge || "koi nahi"}`
    );
  });

  api.on("app:init", () => {
    const S = api.state;
    ensureVibe();
    if (S.sulkUntil > Date.now()) setTimeout(wake, S.sulkUntil - Date.now() + 500);
    else S.sulkUntil = 0;
    syncMoodBar();
  });
});
