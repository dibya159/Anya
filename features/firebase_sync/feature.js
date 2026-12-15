AanyaBridge.register("firebase_sync", api => {
  const CORE_LS = "aanya_v2";
  const META_LS = "aanya_fb_sync_meta_v1";
  const SDK_VER = "11.4.0";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyB8kRVhA9ELK_0p01GGkEwKNFoMiSIfP70",
    authDomain: "nova-e4714.firebaseapp.com",
    projectId: "nova-e4714",
    storageBucket: "nova-e4714.firebasestorage.app",
    messagingSenderId: "460539155416",
    appId: "1:460539155416:web:ab7b2e215110f845d298ad",
    measurementId: "G-3EL2H3M37R"
  };

  // ---------- Persistent Sync Metadata (Survives Core Reset) ----------
  const defaultMeta = () => ({
    enabled: true,
    roomId: "dibya_main",
    customDbUrl: "",
    backendType: "auto", // 'rtdb' | 'firestore'
    dirty: {},           // { meta: true, memory: true, vault: true, media: true, chat_c123: true }
    hashes: {},          // Last synced FNV-1a hashes per slice
    deletedChats: {},    // { chatId: deletedTimestamp }
    lastPush: 0,
    lastPull: 0
  });

  let meta;
  try {
    meta = Object.assign(defaultMeta(), JSON.parse(localStorage.getItem(META_LS) || "{}"));
  } catch {
    meta = defaultMeta();
  }
  const origSetItem = Storage.prototype.setItem;
  const saveMeta = () => {
    try { origSetItem.call(localStorage, META_LS, JSON.stringify(meta)); } catch {}
  };

  // ---------- Fast Deterministic Hash (FNV-1a 32-bit) ----------
  function hashStr(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  // ---------- UI Sync Pill in SubBar ----------
  api.ui.addStyle("fb-sync-styles", `
    .fb-pill {
      font-size: 10.5px;
      padding: 1px 7px;
      border-radius: 999px;
      cursor: pointer;
      border: 1px solid rgba(56, 189, 248, 0.35);
      background: rgba(14, 116, 144, 0.25);
      color: #7dd3fc;
      white-space: nowrap;
      transition: all 0.2s;
    }
    .fb-pill.ok { border-color: rgba(52, 211, 153, 0.4); background: rgba(6, 78, 59, 0.35); color: #34d399; }
    .fb-pill.offline { border-color: rgba(251, 191, 36, 0.45); background: rgba(120, 53, 15, 0.35); color: #fbbf24; }
    .fb-pill.err { border-color: rgba(248, 113, 113, 0.45); background: rgba(127, 29, 29, 0.35); color: #fca5a5; }
  `);

  let syncStateLabel = navigator.onLine ? "☁️ Connecting" : "📴 Offline";
  let syncStateTone = navigator.onLine ? "" : "offline";
  let lastErrorMsg = "";

  function updateSyncPill(label, tone = "", err = "") {
    syncStateLabel = label;
    syncStateTone = tone;
    if (err !== undefined) lastErrorMsg = err;

    const subBar = document.getElementById("subBar");
    if (!subBar) return;
    let pill = document.getElementById("fbSyncPill");
    if (!pill) {
      pill = document.createElement("span");
      pill.id = "fbSyncPill";
      pill.className = "fb-pill";
      pill.title = "Firebase Cloud Sync Status (Tap to manage)";
      pill.onclick = openSyncModal;
      const statusHint = document.getElementById("statusHint");
      if (statusHint) subBar.insertBefore(pill, statusHint);
      else subBar.appendChild(pill);
    }
    pill.textContent = label;
    pill.className = "fb-pill" + (tone ? " " + tone : "");
  }

  // ---------- Slice Extractor (Bandwidth-Optimized Delta Architecture) ----------
  function extractSlices(S) {
    const fut = S.ext?.futuristic_ui || {};
    const km = S.ext?.key_manager || null;

    const metaSlice = {
      name: S.name || "Dibya",
      model: S.model || "gemini-3-flash-preview",
      voice: !!S.voice,
      mood: S.mood || "normal",
      energy: S.energy ?? 0.6,
      userMood: S.userMood || "neutral",
      anger: S.anger || 0,
      affection: S.affection ?? 0.6,
      sulkUntil: S.sulkUntil || 0,
      sorries: S.sorries || [],
      jealT: S.jealT || 0,
      count: S.count || 0,
      first: S.first || Date.now(),
      last: S.last || Date.now(),
      savedTokens: S.savedTokens || 0,
      vibe: S.vibe || "",
      vibeUntil: S.vibeUntil || 0,
      grudge: S.grudge || "",
      grudgeUntil: S.grudgeUntil || 0,
      aiName: fut.aiName || "Aanya",
      disabledFeatures: S.ext?._disabledFeatures || {},
      deletedChats: meta.deletedChats || {}
    };

    const memorySlice = {
      facts: Array.isArray(S.facts) ? S.facts : [],
      pins: Array.isArray(S.pins) ? S.pins : [],
      events: Array.isArray(S.events) ? S.events : []
    };

    const vaultSlice = {
      keys: Array.isArray(S.keys) ? S.keys : [],
      km: km ? {
        vault: Array.isArray(km.vault) ? km.vault : [],
        mode: km.mode || "sequential",
        activeKey: km.activeKey || ""
      } : null
    };

    const mediaSlice = {
      aiAvatar: fut.aiAvatar || "",
      userAvatar: fut.userAvatar || ""
    };

    const chatSlices = {};
    for (const c of (S.chats || [])) {
      if (!c || !c.id) continue;
      chatSlices[c.id] = {
        id: c.id,
        title: c.title || "Nayi chat",
        history: Array.isArray(c.history) ? c.history : [],
        created: c.created || Date.now(),
        updated: c.updated || Date.now(),
        summary: c.summary || ""
      };
    }

    return { meta: metaSlice, memory: memorySlice, vault: vaultSlice, media: mediaSlice, chats: chatSlices };
  }

  // ---------- Intercept Core Saves (Offline Immediate + Cloud Queue) ----------
  let applyingRemote = false;
  let pushTimer = null;

  function detectLocalChanges(S) {
    const slices = extractSlices(S);
    const check = (sliceKey, obj) => {
      const h = hashStr(JSON.stringify(obj));
      if (meta.hashes[sliceKey] !== h) {
        meta.hashes[sliceKey] = h;
        meta.dirty[sliceKey] = true;
      }
    };

    check("meta", slices.meta);
    check("memory", slices.memory);
    check("vault", slices.vault);
    check("media", slices.media);

    const activeChatIds = new Set(Object.keys(slices.chats));
    for (const [cid, chatObj] of Object.entries(slices.chats)) {
      check("chat_" + cid, chatObj);
      delete meta.deletedChats[cid];
    }

    // Track deleted chats so cloud doesn't resurrect them
    for (const key of Object.keys(meta.hashes)) {
      if (key.startsWith("chat_")) {
        const cid = key.slice(5);
        if (!activeChatIds.has(cid)) {
          delete meta.hashes[key];
          meta.deletedChats[cid] = Date.now();
          meta.dirty["del_" + cid] = true;
          meta.dirty.meta = true;
        }
      }
    }

    saveMeta();
  }

  Storage.prototype.setItem = function (key, value) {
    // 1. Always save offline to localStorage first
    origSetItem.call(this, key, value);

    // 2. If Core state changed locally, queue delta sync to Firebase
    if (this === localStorage && key === CORE_LS && !applyingRemote && meta.enabled) {
      try {
        const parsed = JSON.parse(value);
        detectLocalChanges(parsed);
        schedulePush();
      } catch {}
    }
  };

  function schedulePush(delay = 900) {
    if (!meta.enabled) return;
    clearTimeout(pushTimer);
    if (!navigator.onLine) {
      const pendingCount = Object.keys(meta.dirty).length;
      updateSyncPill(`📴 Offline (${pendingCount} queued)`, "offline");
      return;
    }
    pushTimer = setTimeout(() => pushDirtySlices(), delay);
  }

  // ---------- Intelligent Two-Way Merge (No Data Loss Offline/Online) ----------
  function mergeRemoteData(remote) {
    if (!remote || typeof remote !== "object") return false;
    const S = api.state;
    if (!S.ext) S.ext = {};
    let changed = false;

    // 1. Merge Meta (if local meta isn't dirty and remote has newer activity)
    if (remote.meta && !meta.dirty.meta) {
      const rm = remote.meta;
      if (rm.deletedChats) {
        Object.assign(meta.deletedChats, rm.deletedChats);
      }
      if ((rm.count || 0) >= (S.count || 0) || (rm.last || 0) > (S.last || 0)) {
        if (rm.name) S.name = rm.name;
        if (rm.model) S.model = rm.model;
        if (typeof rm.voice === "boolean") S.voice = rm.voice;
        if (rm.mood) S.mood = rm.mood;
        if (typeof rm.energy === "number") S.energy = rm.energy;
        if (rm.userMood) S.userMood = rm.userMood;
        if (typeof rm.anger === "number") S.anger = rm.anger;
        if (typeof rm.affection === "number") S.affection = rm.affection;
        if (typeof rm.sulkUntil === "number") S.sulkUntil = rm.sulkUntil;
        if (typeof rm.count === "number") S.count = Math.max(S.count || 0, rm.count);
        if (typeof rm.first === "number") S.first = Math.min(S.first || rm.first, rm.first);
        if (typeof rm.last === "number") S.last = Math.max(S.last || 0, rm.last);
        if (typeof rm.savedTokens === "number") S.savedTokens = Math.max(S.savedTokens || 0, rm.savedTokens);
        if (rm.vibe) S.vibe = rm.vibe;
        if (rm.vibeUntil) S.vibeUntil = rm.vibeUntil;
        if (rm.aiName) {
          S.ext.futuristic_ui = S.ext.futuristic_ui || {};
          S.ext.futuristic_ui.aiName = rm.aiName;
        }
        changed = true;
      }
      meta.hashes.meta = hashStr(JSON.stringify(extractSlices(S).meta));
    }

    // 2. Union-merge Memory (Facts, Pins, Events)
    if (remote.memory && !meta.dirty.memory) {
      const unionStrings = (localArr = [], remoteArr = [], max) => {
        const seen = new Set(localArr.map(x => String(x).toLowerCase()));
        const out = [...localArr];
        for (const item of remoteArr) {
          const s = String(item || "").trim();
          if (s && !seen.has(s.toLowerCase())) {
            out.push(s);
            seen.add(s.toLowerCase());
            changed = true;
          }
        }
        return out.slice(-max);
      };
      S.facts = unionStrings(S.facts, remote.memory.facts || [], 30);
      S.pins = unionStrings(S.pins, remote.memory.pins || [], 40);
      if (Array.isArray(remote.memory.events)) {
        const evSeen = new Set((S.events || []).map(e => e.note));
        for (const ev of remote.memory.events) {
          if (ev && ev.note && !evSeen.has(ev.note) && ev.due > Date.now()) {
            S.events.push(ev);
            evSeen.add(ev.note);
            changed = true;
          }
        }
        S.events = (S.events || []).slice(-10);
      }
      meta.hashes.memory = hashStr(JSON.stringify(extractSlices(S).memory));
    }

    // 3. Union-merge 200+ API Key Vault
    if (remote.vault && !meta.dirty.vault) {
      const localKeys = new Set(S.keys || []);
      for (const k of (remote.vault.keys || [])) {
        if (k && !localKeys.has(k)) {
          S.keys.push(k);
          localKeys.add(k);
          changed = true;
        }
      }
      if (remote.vault.km && Array.isArray(remote.vault.km.vault)) {
        S.ext.key_manager = S.ext.key_manager || { vault: [], mode: "sequential", activeKey: "" };
        const localVaultMap = new Map((S.ext.key_manager.vault || []).map(v => [v.key, v]));
        for (const rv of remote.vault.km.vault) {
          if (!rv || !rv.key) continue;
          if (!localVaultMap.has(rv.key)) {
            S.ext.key_manager.vault.push(rv);
            localVaultMap.set(rv.key, rv);
            changed = true;
          } else {
            const lv = localVaultMap.get(rv.key);
            if ((rv.used || 0) > (lv.used || 0)) {
              lv.used = rv.used;
              changed = true;
            }
          }
        }
      }
      meta.hashes.vault = hashStr(JSON.stringify(extractSlices(S).vault));
    }

    // 4. Merge Media (Avatars)
    if (remote.media && !meta.dirty.media) {
      S.ext.futuristic_ui = S.ext.futuristic_ui || {};
      if (!S.ext.futuristic_ui.aiAvatar && remote.media.aiAvatar) {
        S.ext.futuristic_ui.aiAvatar = remote.media.aiAvatar;
        changed = true;
      }
      if (!S.ext.futuristic_ui.userAvatar && remote.media.userAvatar) {
        S.ext.futuristic_ui.userAvatar = remote.media.userAvatar;
        changed = true;
      }
      meta.hashes.media = hashStr(JSON.stringify(extractSlices(S).media));
    }

    // 5. Merge Chats (Message-level deduplication so offline + online messages combine cleanly)
    if (remote.chats && typeof remote.chats === "object") {
      const localChatMap = new Map((S.chats || []).map(c => [c.id, c]));
      for (const [cid, rc] of Object.entries(remote.chats)) {
        if (!rc || !rc.id || meta.deletedChats[cid]) continue;
        const lc = localChatMap.get(cid);
        if (!lc) {
          S.chats.push(rc);
          localChatMap.set(cid, rc);
          meta.hashes["chat_" + cid] = hashStr(JSON.stringify(rc));
          changed = true;
        } else {
          // Combine message histories deduplicated by (role + timestamp + prefix)
          const sig = m => `${m.role}|${m.t}|${String(m.text || "").slice(0, 28)}`;
          const seenMsgs = new Set((lc.history || []).map(sig));
          let addedMsg = false;
          for (const rm of (rc.history || [])) {
            if (!seenMsgs.has(sig(rm))) {
              lc.history.push(rm);
              seenMsgs.add(sig(rm));
              addedMsg = true;
            }
          }
          if (addedMsg) {
            lc.history.sort((a, b) => (a.t || 0) - (b.t || 0));
            changed = true;
          }
          if ((rc.updated || 0) > (lc.updated || 0)) {
            if (rc.title && rc.title !== "Nayi chat") lc.title = rc.title;
            if (rc.summary) lc.summary = rc.summary;
            lc.updated = rc.updated;
            changed = true;
          }
          meta.hashes["chat_" + cid] = hashStr(JSON.stringify(extractSlices(S).chats[cid]));
        }
      }
      // Remove empty default placeholder chat if real synced chats arrived
      if (S.chats.length > 1) {
        const before = S.chats.length;
        S.chats = S.chats.filter(c => c.history.length > 0 || c.id === S.cur);
        if (S.chats.length !== before) changed = true;
      }
      if (!S.chats.find(c => c.id === S.cur) && S.chats.length) {
        S.cur = [...S.chats].sort((a, b) => (b.updated || 0) - (a.updated || 0))[0].id;
        changed = true;
      }
    }

    if (changed) {
      applyingRemote = true;
      try {
        api.save();
        // Refresh UI safely if Aanya isn't mid-response
        const statusText = document.getElementById("statusHint")?.textContent || "";
        if (statusText !== "typing...") {
          api.ui.renderHistory();
        }
        api.ui.updateMoodHint();
        const modelSel = document.getElementById("modelSelect");
        if (modelSel) modelSel.value = S.model;
        const voiceBtn = document.getElementById("voiceBtn");
        if (voiceBtn) {
          voiceBtn.textContent = "Voice: " + (S.voice ? "on" : "off");
          voiceBtn.classList.toggle("on", !!S.voice);
        }
      } finally {
        applyingRemote = false;
      }
    }
    meta.lastPull = Date.now();
    saveMeta();
    return changed;
  }

  // ---------- Firebase Backend Adapter (Auto RTDB Region + Firestore Fallback) ----------
  let driver = null; // { type: 'rtdb'|'firestore', push(slices, dirtyMap), pullAll(), destroy() }

  async function probeRtdbUrl(baseUrl) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`${baseUrl}/__ping.json?shallow=true`, { signal: ctrl.signal });
      clearTimeout(t);
      // 200 or 401/403 means RTDB instance exists at this URL; 404 means wrong region or RTDB not created
      return res.status !== 404;
    } catch {
      return false;
    }
  }

  async function initFirebaseDriver() {
    if (!meta.enabled) {
      updateSyncPill("☁️ Sync Off", "");
      return;
    }
    if (!navigator.onLine) {
      const q = Object.keys(meta.dirty).length;
      updateSyncPill(`📴 Offline${q ? ` (${q})` : ""}`, "offline");
      return;
    }

    updateSyncPill("☁️ Connecting...", "");
    try {
      const { initializeApp, getApps } = await import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-app.js`);

      // Discover working RTDB URL if not cached yet
      let rtdbUrl = (meta.customDbUrl || "").trim().replace(/\/$/, "");
      if (!rtdbUrl && meta.backendType !== "firestore") {
        const candidates = [
          `https://${FIREBASE_CONFIG.projectId}-default-rtdb.firebaseio.com`,
          `https://${FIREBASE_CONFIG.projectId}-default-rtdb.asia-southeast1.firebasedatabase.app`
        ];
        for (const u of candidates) {
          if (await probeRtdbUrl(u)) {
            rtdbUrl = u;
            meta.customDbUrl = u;
            meta.backendType = "rtdb";
            saveMeta();
            break;
          }
        }
      }

      const appName = "aanya_sync_app";
      const existingApp = getApps().find(a => a.name === appName);
      const app = existingApp || initializeApp(
        rtdbUrl ? { ...FIREBASE_CONFIG, databaseURL: rtdbUrl } : FIREBASE_CONFIG,
        appName
      );

      if (rtdbUrl) {
        // ---- Realtime Database Driver ----
        const { getDatabase, ref, update, get, onValue, off } = await import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-database.js`);
        const db = getDatabase(app);
        const roomPath = () => `aanya_users/${meta.roomId || "dibya_main"}`;
        let activeRef = ref(db, roomPath());

        const attachListener = () => {
          off(activeRef);
          activeRef = ref(db, roomPath());
          onValue(activeRef, snap => {
            if (snap.exists()) {
              mergeRemoteData(snap.val());
            }
            if (Object.keys(meta.dirty).length) {
              pushDirtySlices();
            } else {
              updateSyncPill("☁️ Synced", "ok", "");
            }
          }, err => {
            const msg = err?.message || "RTDB permission/network error";
            updateSyncPill("⚠️ Sync Error", "err", msg);
          });
        };

        driver = {
          type: "rtdb",
          async push(slices, dirtyKeys) {
            const patch = {};
            const base = roomPath();
            for (const dk of dirtyKeys) {
              if (dk === "meta") patch[`${base}/meta`] = slices.meta;
              else if (dk === "memory") patch[`${base}/memory`] = slices.memory;
              else if (dk === "vault") patch[`${base}/vault`] = slices.vault;
              else if (dk === "media") patch[`${base}/media`] = slices.media;
              else if (dk.startsWith("chat_")) {
                const cid = dk.slice(5);
                if (slices.chats[cid]) patch[`${base}/chats/${cid}`] = slices.chats[cid];
              } else if (dk.startsWith("del_")) {
                const cid = dk.slice(4);
                patch[`${base}/chats/${cid}`] = null;
              }
            }
            if (Object.keys(patch).length) {
              await update(ref(db), patch);
            }
          },
          async pullAll() {
            const snap = await get(ref(db, roomPath()));
            if (snap.exists()) mergeRemoteData(snap.val());
          },
          rebind() {
            attachListener();
          }
        };

        attachListener();
      } else {
        // ---- Cloud Firestore Driver (Automatic Fallback with Offline Persistence) ----
        meta.backendType = "firestore";
        saveMeta();
        const { initializeFirestore, persistentLocalCache, doc, setDoc, getDoc, onSnapshot } = await import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-firestore.js`);
        const fs = initializeFirestore(app, { localCache: persistentLocalCache() });
        const roomDoc = () => doc(fs, "aanya_users", meta.roomId || "dibya_main");
        let unsub = null;

        const attachFs = () => {
          if (unsub) unsub();
          unsub = onSnapshot(roomDoc(), snap => {
            if (snap.exists()) {
              mergeRemoteData(snap.data());
            }
            if (Object.keys(meta.dirty).length) {
              pushDirtySlices();
            } else {
              updateSyncPill("☁️ Synced", "ok", "");
            }
          }, err => {
            updateSyncPill("⚠️ Sync Error", "err", err?.message || "Firestore error");
          });
        };

        driver = {
          type: "firestore",
          async push(slices, dirtyKeys) {
            const payload = {};
            for (const dk of dirtyKeys) {
              if (dk === "meta") payload.meta = slices.meta;
              else if (dk === "memory") payload.memory = slices.memory;
              else if (dk === "vault") payload.vault = slices.vault;
              else if (dk === "media") payload.media = slices.media;
              else if (dk.startsWith("chat_")) {
                const cid = dk.slice(5);
                if (slices.chats[cid]) {
                  payload.chats = payload.chats || {};
                  payload.chats[cid] = slices.chats[cid];
                }
              }
            }
            if (Object.keys(payload).length) {
              await setDoc(roomDoc(), payload, { merge: true });
            }
          },
          async pullAll() {
            const snap = await getDoc(roomDoc());
            if (snap.exists()) mergeRemoteData(snap.data());
          },
          rebind() {
            attachFs();
          }
        };

        attachFs();
      }
    } catch (err) {
      updateSyncPill("⚠️ Sync Offline", "err", err?.message || "Init failed");
    }
  }

  let pushing = false;
  async function pushDirtySlices(forceAll = false) {
    if (!meta.enabled) return;
    if (forceAll) {
      const slices = extractSlices(api.state);
      meta.dirty = { meta: true, memory: true, vault: true, media: true };
      for (const cid of Object.keys(slices.chats)) meta.dirty["chat_" + cid] = true;
      saveMeta();
    }

    const dirtyKeys = Object.keys(meta.dirty);
    if (!dirtyKeys.length) {
      if (navigator.onLine && driver) updateSyncPill("☁️ Synced", "ok", "");
      return;
    }

    if (!navigator.onLine) {
      updateSyncPill(`📴 Offline (${dirtyKeys.length})`, "offline");
      return;
    }

    if (!driver) {
      await initFirebaseDriver();
      if (!driver) return;
    }

    if (pushing) return;
    pushing = true;
    updateSyncPill("☁️ Syncing...", "");

    try {
      const slices = extractSlices(api.state);
      await driver.push(slices, dirtyKeys);
      for (const dk of dirtyKeys) delete meta.dirty[dk];
      meta.lastPush = Date.now();
      saveMeta();
      updateSyncPill("☁️ Synced", "ok", "");
    } catch (err) {
      updateSyncPill("⚠️ Sync Error", "err", err?.message || "Upload failed");
    } finally {
      pushing = false;
    }
  }

  // ---------- Online / Offline Event Listeners ----------
  window.addEventListener("online", () => {
    api.ui.addNote("🌐 Internet wapas aa gaya — Firebase se sync ho raha hai...");
    pushDirtySlices();
  });

  window.addEventListener("offline", () => {
    updateSyncPill("📴 Offline (Local Safe)", "offline");
    api.ui.addNote("📴 Offline mode: saara data phone mein safe save hota rahega.");
  });

  // ---------- Cloud Sync Manager Modal (/sync & Settings) ----------
  function openSyncModal() {
    const pendingCount = Object.keys(meta.dirty).length;
    const lastPushStr = meta.lastPush ? new Date(meta.lastPush).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "abhi tak nahi";

    api.ui.openModal({
      title: "☁️ Firebase Cloud Sync (Offline + Online)",
      html: `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#070b18;border:1px solid #334155;border-radius:10px">
          <div>
            <div style="font-size:13px;font-weight:700;color:#f8fafc">Status: ${syncStateLabel}</div>
            <div style="font-size:11px;color:#94a3b8">Project: ${FIREBASE_CONFIG.projectId} (${meta.backendType.toUpperCase()}) • Last Sync: ${lastPushStr}</div>
          </div>
          <button type="button" class="btn-sm ${meta.enabled ? "on" : ""}" id="fbToggleEnableBtn">${meta.enabled ? "ON" : "OFF"}</button>
        </div>

        ${lastErrorMsg ? `
          <div style="padding:8px 10px;background:rgba(127,29,29,0.35);border:1px solid rgba(248,113,113,0.4);border-radius:9px;font-size:11.5px;color:#fca5a5;line-height:1.4">
            <b>Error:</b> ${lastErrorMsg}<br/>
            <span style="color:#cbd5e1">Tip: Firebase Console → Realtime Database (ya Firestore) enable karke Rules mein read/write true karo.</span>
          </div>
        ` : ""}

        <div style="display:flex;flex-direction:column;gap:6px">
          <label style="font-size:11px;color:#38bdf8;font-weight:700;text-transform:uppercase">Sync Room ID (Multi-Device Key)</label>
          <div style="display:flex;gap:6px">
            <input type="text" id="fbRoomInput" value="${meta.roomId}" placeholder="dibya_main" style="height:36px;font-size:13px" />
            <button type="button" class="send-btn" id="fbSaveRoomBtn" style="height:36px;padding:0 14px;font-size:12px">Set Room</button>
          </div>
          <div class="hint">Dusre phone pe bhi same Room ID daaloge toh saari chats, memory aur 200+ keys wahan bhi aa jayengi.</div>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px">
          <label style="font-size:11px;color:#94a3b8;font-weight:700;text-transform:uppercase">Database URL (Auto-Detected)</label>
          <input type="text" id="fbUrlInput" value="${meta.customDbUrl || ""}" placeholder="https://nova-e4714-default-rtdb.firebaseio.com" style="height:34px;font-size:12px" />
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:2px">
          <button type="button" class="btn-sm" id="fbForcePushBtn" style="padding:9px;border-color:#34d399;color:#34d399">
            ↑ Push All Now (${pendingCount} queued)
          </button>
          <button type="button" class="btn-sm" id="fbForcePullBtn" style="padding:9px;border-color:#38bdf8;color:#38bdf8">
            ↓ Pull & Merge Cloud
          </button>
        </div>
      `,
      onMount(body) {
        body.querySelector("#fbToggleEnableBtn").onclick = () => {
          meta.enabled = !meta.enabled;
          saveMeta();
          if (meta.enabled) initFirebaseDriver();
          else updateSyncPill("☁️ Sync Off", "");
          openSyncModal();
        };

        body.querySelector("#fbSaveRoomBtn").onclick = async () => {
          const newRoom = body.querySelector("#fbRoomInput").value.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
          const newUrl = body.querySelector("#fbUrlInput").value.trim().replace(/\/$/, "");
          if (!newRoom) return;
          meta.roomId = newRoom;
          meta.customDbUrl = newUrl;
          meta.backendType = newUrl ? "rtdb" : "auto";
          saveMeta();
          driver = null;
          await initFirebaseDriver();
          api.ui.addNote(`Sync Room "${newRoom}" se connect ho gaya!`);
          openSyncModal();
        };

        body.querySelector("#fbForcePushBtn").onclick = async () => {
          await pushDirtySlices(true);
          openSyncModal();
        };

        body.querySelector("#fbForcePullBtn").onclick = async () => {
          if (!driver) await initFirebaseDriver();
          if (driver) {
            updateSyncPill("☁️ Pulling...", "");
            await driver.pullAll();
            updateSyncPill("☁️ Synced", "ok", "");
            api.ui.addNote("Cloud data merge ho gaya!");
            openSyncModal();
          }
        };
      }
    });
  }

  // ---------- Inject "Cloud Sync" Tile into Futuristic Settings Modal ----------
  const modalObserver = new MutationObserver(() => {
    const body = document.getElementById("bModalBody");
    if (!body || document.getElementById("fbSettingsTile")) return;
    const grid = body.querySelector(".f-set-grid");
    if (grid) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.id = "fbSettingsTile";
      tile.className = "f-tile-btn";
      tile.innerHTML = `<span>Cloud Sync</span><span style="color:#34d399">${navigator.onLine ? "Firebase" : "Offline"}</span>`;
      tile.onclick = () => {
        api.ui.closeModal();
        openSyncModal();
      };
      grid.appendChild(tile);
    }
  });
  modalObserver.observe(document.body, { childList: true, subtree: true });

  api.registerCommand("sync", "Firebase Offline + Online Sync Manager kholo", openSyncModal);

  // ---------- Boot ----------
  detectLocalChanges(api.state);
  updateSyncPill(syncStateLabel, syncStateTone);
  initFirebaseDriver();
  api.on("app:init", () => {
    updateSyncPill(syncStateLabel, syncStateTone);
  });
});
