(() => {
  const listeners = new Map();
  const asyncPipes = new Map();
  const syncPipes = new Map();
  const commands = new Map();
  const registry = new Map();
  const loadedScripts = new Set();

  let core = null;
  let manifest = { version: "1.0.0", features: [] };
  let bridgeModal = null;

  function ensureModal() {
    if (bridgeModal) return bridgeModal;
    const m = document.createElement("div");
    m.className = "modal";
    m.hidden = true;
    m.innerHTML = `<div class="box"><h3 id="bModalTitle"></h3><div id="bModalBody"></div><div class="row"><button type="button" class="btn-sm" id="bModalClose">Close</button></div></div>`;
    (core?.ui?.slots?.app || document.body).appendChild(m);
    m.querySelector("#bModalClose").onclick = () => { m.hidden = true; };
    m.addEventListener("click", e => { if (e.target === m) m.hidden = true; });
    bridgeModal = m;
    return m;
  }

  function makeApi(featureId) {
    return {
      featureId,
      get state() { return core.getState(); },
      save: () => core.save(),
      curChat: () => core.curChat(),
      newChat: () => core.newChat(),
      openChat: id => core.openChat(id),

      // Per-feature persistent storage (S.ext[featureId])
      store(defaults = {}) {
        const S = core.getState();
        if (!S.ext[featureId] || typeof S.ext[featureId] !== "object") {
          S.ext[featureId] = structuredClone(defaults);
          core.save();
        }
        return {
          get: () => S.ext[featureId],
          set(patch) {
            Object.assign(S.ext[featureId], patch);
            core.save();
            return S.ext[featureId];
          },
          reset() {
            S.ext[featureId] = structuredClone(defaults);
            core.save();
            return S.ext[featureId];
          }
        };
      },

      ui: {
        ...core.ui,
        addHeaderBtn(id, label, onClick, opts = {}) {
          const bar = core.ui.slots.headerControls;
          if (!bar) return null;
          let btn = document.getElementById("b-btn-" + id);
          if (!btn) {
            btn = document.createElement("button");
            btn.type = "button";
            btn.id = "b-btn-" + id;
            btn.className = "btn-sm" + (opts.active ? " on" : "");
            bar.appendChild(btn);
          }
          btn.textContent = label;
          btn.onclick = onClick;
          return btn;
        },
        addDrawerItem(id, label, onClick) {
          const slot = core.ui.slots.drawerSlot;
          if (!slot) return null;
          let btn = document.getElementById("b-drw-" + id);
          if (!btn) {
            btn = document.createElement("button");
            btn.type = "button";
            btn.id = "b-drw-" + id;
            btn.className = "new-chat";
            btn.style.marginTop = "0";
            slot.appendChild(btn);
          }
          btn.textContent = label;
          btn.onclick = () => { core.ui.toggleDrawer(false); onClick(); };
          return btn;
        },
        addStyle(id, css) {
          let st = document.getElementById("b-style-" + id);
          if (!st) {
            st = document.createElement("style");
            st.id = "b-style-" + id;
            document.head.appendChild(st);
          }
          st.textContent = css;
          return st;
        },
        openModal({ title = "", html = "", onMount } = {}) {
          const m = ensureModal();
          m.querySelector("#bModalTitle").textContent = title;
          const body = m.querySelector("#bModalBody");
          body.innerHTML = html;
          m.hidden = false;
          if (typeof onMount === "function") onMount(body, m);
        },
        closeModal() {
          if (bridgeModal) bridgeModal.hidden = true;
        }
      },

      ai: core.ai,

      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push({ featureId, fn });
      },
      pipe(hook, fn) {
        if (!asyncPipes.has(hook)) asyncPipes.set(hook, []);
        asyncPipes.get(hook).push({ featureId, fn });
      },
      pipeSync(hook, fn) {
        if (!syncPipes.has(hook)) syncPipes.set(hook, []);
        syncPipes.get(hook).push({ featureId, fn });
      },
      registerCommand(cmd, desc, handler) {
        const clean = cmd.replace(/^\//, "").toLowerCase();
        commands.set(clean, { featureId, cmd: "/" + clean, desc, handler });
      },
      getCommands: () => [...commands.values()],
      getManifest: () => manifest,
      reloadFeatures: () => loadManifest()
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src + (src.includes("?") ? "&" : "?") + "v=" + Date.now();
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Failed to load " + src));
      document.body.appendChild(s);
    });
  }

  async function loadManifest() {
    try {
      const res = await fetch("./features.json?v=" + Date.now(), { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      manifest = data;
      const S = core.getState();
      const disabledLocal = S.ext._disabledFeatures || {};

      for (const f of data.features || []) {
        if (!f || !f.id || !f.path) continue;
        if (f.enabled === false || disabledLocal[f.id]) continue;
        if (loadedScripts.has(f.id)) continue;
        try {
          await loadScript(f.path);
          loadedScripts.add(f.id);
        } catch (err) {
          console.warn(`[Bridge] Feature "${f.id}" skipped:`, err);
        }
      }
    } catch (err) {
      console.warn("[Bridge] Offline or features.json missing:", err);
    }
  }

  const Bridge = {
    boot(aanyaCore) {
      if (core) return;
      core = aanyaCore;

      // Built-in slash command router
      this.pipe("user:beforeSend", async payload => {
        const t = (payload.text || "").trim();
        if (!t.startsWith("/")) return payload;
        const [rawCmd, ...rest] = t.slice(1).split(/\s+/);
        const entry = commands.get((rawCmd || "").toLowerCase());
        if (!entry) return payload;
        try {
          await entry.handler(rest.join(" "), payload);
        } catch (err) {
          core.ui.addNote("Command error: " + err.message);
        }
        return { ...payload, handled: true };
      });

      // Flush any feature registered before boot
      for (const [id, setup] of registry.entries()) {
        if (!setup._mounted) {
          setup._mounted = true;
          try { setup(makeApi(id)); } catch (e) { console.error(`[Bridge:${id}]`, e); }
        }
      }

      loadManifest().then(() => this.emit("app:init", { manifest }));
    },

    register(featureId, setupFn) {
      registry.set(featureId, setupFn);
      if (core && !setupFn._mounted) {
        setupFn._mounted = true;
        try {
          setupFn(makeApi(featureId));
        } catch (err) {
          console.error(`[Bridge] Error in feature "${featureId}":`, err);
        }
      }
    },

    emit(event, data) {
      for (const { featureId, fn } of listeners.get(event) || []) {
        try { fn(data); } catch (err) { console.error(`[Bridge:${featureId}] on(${event})`, err); }
      }
    },

    async pipe(hook, initialValue, extra) {
      let val = initialValue;
      for (const { featureId, fn } of asyncPipes.get(hook) || []) {
        try {
          const out = await fn(val, extra);
          if (out !== undefined) val = out;
        } catch (err) {
          console.error(`[Bridge:${featureId}] pipe(${hook})`, err);
        }
      }
      return val;
    },

    pipeSync(hook, initialValue, extra) {
      let val = initialValue;
      for (const { featureId, fn } of syncPipes.get(hook) || []) {
        try {
          const out = fn(val, extra);
          if (out !== undefined) val = out;
        } catch (err) {
          console.error(`[Bridge:${featureId}] pipeSync(${hook})`, err);
        }
      }
      return val;
    },

    closeModal() {
      if (bridgeModal) bridgeModal.hidden = true;
    }
  };

  window.AanyaBridge = Bridge;
  if (window.AanyaCore) Bridge.boot(window.AanyaCore);
})();
