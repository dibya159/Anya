AanyaBridge.register("key_manager", api => {
  const store = api.store({
    vault: [],          // [{ key, tag, status: 'ready'|'cooldown'|'invalid', cooldownUntil: 0, used: 0, fails: 0, addedAt }]
    mode: "sequential", // 'sequential' (1 khatam toh 2) | 'round_robin'
    rrIndex: 0,
    activeKey: ""
  });

  const esc = s => String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  const maskKey = k => k.length > 10 ? `${k.slice(0, 6)}••••${k.slice(-4)}` : k;

  // ---------- Sync Vault with S.keys (Migrate existing keys automatically) ----------
  function syncVaultWithCore() {
    const S = api.state;
    const data = store.get();
    if (!Array.isArray(data.vault)) data.vault = [];

    const existingSet = new Set(data.vault.map(item => item.key));
    let changed = false;

    // Purane S.keys se koi key agar vault mein nahi hai toh migrate karo
    for (const rawKey of (S.keys || [])) {
      const k = String(rawKey || "").trim();
      if (k && !existingSet.has(k)) {
        data.vault.push({
          key: k,
          tag: "",
          status: "ready",
          cooldownUntil: 0,
          used: 0,
          fails: 0,
          addedAt: Date.now()
        });
        existingSet.add(k);
        changed = true;
      }
    }

    // Expired cooldowns ko automatically wapas 'ready' karo
    const now = Date.now();
    for (const item of data.vault) {
      if (item.status === "cooldown" && (item.cooldownUntil || 0) <= now) {
        item.status = "ready";
        item.cooldownUntil = 0;
        changed = true;
      }
    }

    // S.keys ko vault ke saath sync rakho
    const allKeys = data.vault.map(v => v.key);
    if (allKeys.length !== (S.keys || []).length || allKeys.some((k, i) => S.keys[i] !== k)) {
      S.keys = allKeys;
      changed = true;
    }

    if (changed) api.save();
    return data.vault;
  }

  function getStats() {
    const vault = syncVaultWithCore();
    const now = Date.now();
    let ready = 0, cooldown = 0, invalid = 0;
    for (const v of vault) {
      if (v.status === "invalid") invalid++;
      else if (v.status === "cooldown" && v.cooldownUntil > now) cooldown++;
      else ready++;
    }
    return { total: vault.length, ready, cooldown, invalid };
  }

  // ---------- Smart 200+ Key Selection & Auto-Failover Engine ----------
  function getOrderedCandidateIndices() {
    const data = store.get();
    const vault = syncVaultWithCore();
    const now = Date.now();
    const readyIndices = [];

    for (let i = 0; i < vault.length; i++) {
      const v = vault[i];
      if (v.status === "invalid") continue;
      if (v.status === "cooldown" && v.cooldownUntil > now) continue;
      readyIndices.push(i);
    }

    if (!readyIndices.length) return [];

    if (data.mode === "round_robin") {
      const start = data.rrIndex % readyIndices.length;
      return [...readyIndices.slice(start), ...readyIndices.slice(0, start)];
    }

    // Sequential mode: currently active ready key pehle, baaki order mein
    const activePos = readyIndices.findIndex(idx => vault[idx].key === data.activeKey);
    if (activePos > 0) {
      return [...readyIndices.slice(activePos), ...readyIndices.slice(0, activePos)];
    }
    return readyIndices;
  }

  function parseRetryMs(errMsg) {
    const m = String(errMsg || "").match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i);
    if (m) return Math.min(60 * 60000, Math.max(30000, Math.ceil(parseFloat(m[1]) * 1000) + 5000));
    return 15 * 60000; // Default 15 min cooldown on quota limit
  }

  // Intercept Gemini API calls to manage 200+ keys seamlessly
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (resource, init = {}) {
    const url = typeof resource === "string" ? resource : (resource?.url || "");
    if (!url.includes("generativelanguage.googleapis.com")) {
      return origFetch(resource, init);
    }

    const data = store.get();
    const vault = syncVaultWithCore();
    if (!vault.length) {
      return origFetch(resource, init);
    }

    const candidates = getOrderedCandidateIndices();
    if (!candidates.length) {
      const st = getStats();
      const soonest = vault
        .filter(v => v.status === "cooldown" && v.cooldownUntil > Date.now())
        .sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0];
      const waitMsg = soonest
        ? `${Math.ceil((soonest.cooldownUntil - Date.now()) / 60000)} min baad ready hogi`
        : "nayi keys daal ya Reset Cooldowns dabao";
      const errBody = JSON.stringify({
        error: { message: `Saari ${st.total} keys ka quota khatam/invalid hai (${waitMsg}).` }
      });
      return new Response(errBody, { status: 429, headers: { "Content-Type": "application/json" } });
    }

    let lastResponse = null;
    let switchedFrom = "";

    for (let step = 0; step < candidates.length; step++) {
      const idx = candidates[step];
      const entry = vault[idx];

      // Clone headers and inject chosen key
      const headers = new Headers(init.headers || (resource instanceof Request ? resource.headers : undefined));
      headers.set("x-goog-api-key", entry.key);
      const nextInit = { ...init, headers };

      let res;
      try {
        res = await origFetch(url, nextInit);
      } catch (netErr) {
        throw netErr;
      }

      if (res.ok) {
        if (data.activeKey && data.activeKey !== entry.key && switchedFrom) {
          api.ui.addNote(`🤖 Key Bot: ${switchedFrom} ka quota full → Key #${idx + 1} (${maskKey(entry.key)}) active!`);
        }
        data.activeKey = entry.key;
        entry.status = "ready";
        entry.cooldownUntil = 0;
        entry.used = (entry.used || 0) + 1;
        if (data.mode === "round_robin") {
          data.rrIndex = (step + 1) % Math.max(1, candidates.length);
        }
        api.save();
        return res;
      }

      // Inspect error without consuming original response stream for caller
      let errMsg = "";
      try {
        const cloned = res.clone();
        const errJson = await cloned.json();
        errMsg = errJson?.error?.message || "";
      } catch {}

      const isQuota = res.status === 429 || /quota|exhaust|rate.?limit|resource_exhausted|too many requests/i.test(errMsg);
      const isInvalid = res.status === 403 || (res.status === 400 && /api.?key|not valid|expired|suspended|leaked/i.test(errMsg));

      if (isQuota) {
        if (!switchedFrom) switchedFrom = `Key #${idx + 1}`;
        entry.status = "cooldown";
        entry.cooldownUntil = Date.now() + parseRetryMs(errMsg);
        entry.fails = (entry.fails || 0) + 1;
        api.save();
        lastResponse = res;
        continue; // Turant agli ready key pe switch karo!
      }

      if (isInvalid) {
        if (!switchedFrom) switchedFrom = `Key #${idx + 1}`;
        entry.status = "invalid";
        entry.cooldownUntil = 0;
        entry.fails = (entry.fails || 0) + 1;
        api.save();
        lastResponse = res;
        continue; // Dead key skip karke agli key try karo!
      }

      // Model/network/payload error mein key switch karne ka fayda nahi
      return res;
    }

    return lastResponse;
  };

  // ---------- Styles for Column-Based 200+ Key Manager ----------
  api.ui.addStyle("km-styles", `
    .km-wide-modal .box {
      max-width: 540px !important;
      width: 96% !important;
      padding: 14px !important;
      gap: 10px !important;
    }
    .km-stats-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .km-stat-card {
      background: rgba(15, 23, 42, 0.85);
      border: 1px solid rgba(148, 163, 184, 0.16);
      border-radius: 10px;
      padding: 7px 6px;
      text-align: center;
    }
    .km-stat-num {
      font-size: 15px;
      font-weight: 800;
      line-height: 1.1;
    }
    .km-stat-lbl {
      font-size: 10px;
      color: #94a3b8;
      margin-top: 2px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .km-tabs {
      display: flex;
      gap: 6px;
      background: #070b18;
      padding: 4px;
      border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.15);
    }
    .km-tab {
      flex: 1;
      padding: 8px 10px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: #94a3b8;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.18s;
    }
    .km-tab.active {
      background: linear-gradient(135deg, rgba(244, 114, 182, 0.22), rgba(56, 189, 248, 0.2));
      color: #f8fafc;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
    }
    /* Column Grid Header & Rows */
    .km-col-wrap {
      border: 1px solid rgba(56, 189, 248, 0.2);
      border-radius: 11px;
      background: rgba(7, 11, 24, 0.85);
      overflow: hidden;
    }
    .km-col-head {
      display: grid;
      grid-template-columns: 36px 1fr 92px 32px;
      gap: 6px;
      padding: 7px 8px;
      background: rgba(30, 41, 59, 0.7);
      font-size: 10.5px;
      font-weight: 700;
      color: #38bdf8;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.15);
    }
    .km-col-body {
      max-height: 230px;
      overflow-y: auto;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .km-col-row {
      display: grid;
      grid-template-columns: 36px 1fr 92px 32px;
      gap: 6px;
      align-items: center;
    }
    .km-idx {
      font-size: 11px;
      font-family: ui-monospace, monospace;
      color: #64748b;
      text-align: center;
      background: rgba(15, 23, 42, 0.8);
      padding: 7px 2px;
      border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.1);
    }
    .km-in {
      width: 100%;
      height: 32px !important;
      padding: 0 8px !important;
      font-size: 12px !important;
      font-family: ui-monospace, monospace;
      border-radius: 7px !important;
      background: #0f172a !important;
      border: 1px solid #334155 !important;
      color: #f8fafc !important;
    }
    .km-in:focus {
      border-color: #f472b6 !important;
    }
    .km-del-row {
      width: 30px;
      height: 32px;
      border-radius: 7px;
      border: 1px solid rgba(239, 68, 68, 0.25);
      background: rgba(239, 68, 68, 0.1);
      color: #fca5a5;
      font-size: 15px;
      cursor: pointer;
      display: grid;
      place-items: center;
    }
    .km-del-row:hover {
      background: rgba(239, 68, 68, 0.28);
    }
    /* Saved Keys View Table */
    .km-view-head {
      display: grid;
      grid-template-columns: 38px 1fr 86px 34px;
      gap: 6px;
      padding: 7px 8px;
      background: rgba(30, 41, 59, 0.75);
      font-size: 10.5px;
      font-weight: 700;
      color: #f472b6;
      text-transform: uppercase;
      border-bottom: 1px solid rgba(148, 163, 184, 0.15);
    }
    .km-view-row {
      display: grid;
      grid-template-columns: 38px 1fr 86px 34px;
      gap: 6px;
      align-items: center;
      padding: 6px 6px;
      border-radius: 8px;
      background: rgba(15, 23, 42, 0.65);
      border: 1px solid rgba(148, 163, 184, 0.1);
      font-size: 12px;
    }
    .km-view-row.active-key {
      border-color: rgba(52, 211, 153, 0.5);
      background: rgba(6, 78, 59, 0.22);
    }
    .km-key-cell {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .km-key-code {
      font-family: ui-monospace, monospace;
      font-size: 11.5px;
      color: #e2e8f0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    .km-key-tag {
      font-size: 10px;
      color: #94a3b8;
    }
    .km-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 999px;
      text-align: center;
    }
    .km-badge.ready { background: rgba(16, 185, 129, 0.18); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35); }
    .km-badge.cooldown { background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); }
    .km-badge.invalid { background: rgba(239, 68, 68, 0.18); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); }
    .km-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
  `);

  // ---------- Key Manager Modal UI ----------
  let activeTab = "add"; // 'add' | 'view'
  let viewPage = 0;
  let revealAll = false;
  let filterStatus = "all";
  let searchQuery = "";
  let draftRows = Array.from({ length: 5 }, () => ({ key: "", tag: "" }));

  function extractKeysFromText(raw) {
    // Extract AIza... keys first, fallback to line/comma/space split
    const aizaMatches = String(raw || "").match(/AIza[0-9A-Za-z\-_]{20,}/g);
    if (aizaMatches && aizaMatches.length) {
      return [...new Set(aizaMatches)];
    }
    return [...new Set(
      String(raw || "")
        .split(/[\s,;|\n\r\t]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 15)
    )];
  }

  function openKeyManager(defaultTab) {
    if (defaultTab) activeTab = defaultTab;
    const stats = getStats();
    const data = store.get();

    api.ui.openModal({
      title: "🤖 200+ API Key Manager Bot",
      html: `
        <div class="km-stats-bar">
          <div class="km-stat-card">
            <div class="km-stat-num" style="color:#f8fafc">${stats.total}</div>
            <div class="km-stat-lbl">Total</div>
          </div>
          <div class="km-stat-card">
            <div class="km-stat-num" style="color:#34d399">${stats.ready}</div>
            <div class="km-stat-lbl">Ready</div>
          </div>
          <div class="km-stat-card">
            <div class="km-stat-num" style="color:#fbbf24">${stats.cooldown}</div>
            <div class="km-stat-lbl">Quota Wait</div>
          </div>
          <div class="km-stat-card">
            <div class="km-stat-num" style="color:#f87171">${stats.invalid}</div>
            <div class="km-stat-lbl">Invalid</div>
          </div>
        </div>

        <div class="km-toolbar" style="justify-content:space-between;background:rgba(15,23,42,0.6);padding:6px 9px;border-radius:9px;border:1px solid rgba(148,163,184,0.12)">
          <span style="font-size:11.5px;color:#cbd5e1">Bot Routing Mode:</span>
          <select id="kmModeSelect" style="height:28px;font-size:11.5px;padding:0 8px">
            <option value="sequential" ${data.mode === "sequential" ? "selected" : ""}>Sequential (1 full → Next)</option>
            <option value="round_robin" ${data.mode === "round_robin" ? "selected" : ""}>Round-Robin (Equal Load)</option>
          </select>
        </div>

        <div class="km-tabs">
          <button type="button" class="km-tab ${activeTab === "add" ? "active" : ""}" id="kmTabAdd">+ Add Keys (Columns)</button>
          <button type="button" class="km-tab ${activeTab === "view" ? "active" : ""}" id="kmTabView">Saved Keys (${stats.total})</button>
        </div>

        <div id="kmBodySlot"></div>
      `,
      onMount(body, modalEl) {
        modalEl.classList.add("km-wide-modal");

        const origClose = modalEl.querySelector("#bModalClose").onclick;
        modalEl.querySelector("#bModalClose").onclick = () => {
          modalEl.classList.remove("km-wide-modal");
          origClose();
        };

        body.querySelector("#kmModeSelect").onchange = e => {
          data.mode = e.target.value;
          api.save();
          api.ui.addNote(`Key Bot mode: ${data.mode === "sequential" ? "Sequential Failover" : "Round-Robin"}`);
        };

        body.querySelector("#kmTabAdd").onclick = () => { activeTab = "add"; openKeyManager("add"); };
        body.querySelector("#kmTabView").onclick = () => { activeTab = "view"; viewPage = 0; openKeyManager("view"); };

        const slot = body.querySelector("#kmBodySlot");
        if (activeTab === "add") renderAddTab(slot);
        else renderViewTab(slot);
      }
    });
  }

  function renderAddTab(slot) {
    const startNum = getStats().total + 1;
    slot.innerHTML = `
      <div class="km-toolbar">
        <button type="button" class="btn-sm" id="kmAdd5Btn">+ 5 Rows</button>
        <button type="button" class="btn-sm" id="kmAdd20Btn">+ 20 Rows</button>
        <button type="button" class="btn-sm" id="kmToggleBulkBtn" style="border-color:#38bdf8;color:#38bdf8">Bulk Paste 200+ Keys</button>
      </div>

      <div id="kmBulkBox" hidden style="display:none;flex-direction:column;gap:6px;background:rgba(15,23,42,0.85);padding:8px;border-radius:10px;border:1px dashed #38bdf8">
        <div class="hint">Neeche 200+ keys ek saath paste karo (har line pe ya comma/space se alag). Bot unhe automatically columns mein bhar dega:</div>
        <textarea id="kmBulkText" rows="4" spellcheck="false" placeholder="AIzaSy...&#10;AIzaSy...&#10;AIzaSy..."></textarea>
        <div class="km-toolbar" style="justify-content:flex-end">
          <input type="text" id="kmBulkTag" class="km-in" style="width:130px" placeholder="Batch tag (optional)" />
          <button type="button" class="send-btn" id="kmParseBulkBtn" style="height:32px;padding:0 12px;font-size:12px">Fill Columns</button>
        </div>
      </div>

      <div class="km-col-wrap">
        <div class="km-col-head">
          <div>#</div>
          <div>API Key Column</div>
          <div>Tag / Note</div>
          <div></div>
        </div>
        <div class="km-col-body" id="kmColRows">
          ${draftRows.map((r, i) => `
            <div class="km-col-row" data-ridx="${i}">
              <div class="km-idx">${startNum + i}</div>
              <input type="text" class="km-in km-key-in" data-ridx="${i}" value="${esc(r.key)}" placeholder="AIzaSy..." spellcheck="false" autocomplete="off" />
              <input type="text" class="km-in km-tag-in" data-ridx="${i}" value="${esc(r.tag)}" placeholder="Acc ${startNum + i}" maxlength="20" />
              <button type="button" class="km-del-row" data-delr="${i}" title="Row hatao">×</button>
            </div>
          `).join("")}
        </div>
      </div>

      <div class="km-toolbar" style="justify-content:space-between;margin-top:4px">
        <button type="button" class="btn-sm" id="kmClearDraftBtn">Clear Rows</button>
        <button type="button" class="send-btn" id="kmSaveVaultBtn" style="height:36px;padding:0 16px;font-size:13px">Save All Keys to Vault</button>
      </div>
    `;

    // Sync inputs back to draftRows
    slot.querySelectorAll(".km-key-in").forEach(inp => {
      inp.oninput = e => {
        const idx = +e.target.dataset.ridx;
        draftRows[idx].key = e.target.value;
      };
      // Smart multi-line paste directly into any column cell!
      inp.onpaste = e => {
        const pasted = (e.clipboardData || window.clipboardData)?.getData("text") || "";
        const extracted = extractKeysFromText(pasted);
        if (extracted.length > 1) {
          e.preventDefault();
          const idx = +e.target.dataset.ridx;
          extracted.forEach((k, offset) => {
            if (draftRows[idx + offset]) draftRows[idx + offset].key = k;
            else draftRows.push({ key: k, tag: "" });
          });
          renderAddTab(slot);
          api.ui.addNote(`${extracted.length} keys columns mein auto-fill ho gayi!`);
        }
      };
    });

    slot.querySelectorAll(".km-tag-in").forEach(inp => {
      inp.oninput = e => {
        const idx = +e.target.dataset.ridx;
        draftRows[idx].tag = e.target.value;
      };
    });

    slot.querySelectorAll("[data-delr]").forEach(btn => {
      btn.onclick = () => {
        const idx = +btn.dataset.delr;
        draftRows.splice(idx, 1);
        if (!draftRows.length) draftRows.push({ key: "", tag: "" });
        renderAddTab(slot);
      };
    });

    slot.querySelector("#kmAdd5Btn").onclick = () => {
      for (let i = 0; i < 5; i++) draftRows.push({ key: "", tag: "" });
      renderAddTab(slot);
      const box = slot.querySelector("#kmColRows");
      box.scrollTop = box.scrollHeight;
    };

    slot.querySelector("#kmAdd20Btn").onclick = () => {
      for (let i = 0; i < 20; i++) draftRows.push({ key: "", tag: "" });
      renderAddTab(slot);
      const box = slot.querySelector("#kmColRows");
      box.scrollTop = box.scrollHeight;
    };

    slot.querySelector("#kmToggleBulkBtn").onclick = () => {
      const box = slot.querySelector("#kmBulkBox");
      const show = box.hidden;
      box.hidden = !show;
      box.style.display = show ? "flex" : "none";
    };

    slot.querySelector("#kmParseBulkBtn").onclick = () => {
      const raw = slot.querySelector("#kmBulkText").value;
      const batchTag = slot.querySelector("#kmBulkTag").value.trim();
      const extracted = extractKeysFromText(raw);
      if (!extracted.length) {
        api.ui.addNote("Koi valid API key nahi mili text mein.");
        return;
      }
      // Remove empty trailing rows before appending
      draftRows = draftRows.filter(r => r.key.trim());
      extracted.forEach(k => draftRows.push({ key: k, tag: batchTag }));
      renderAddTab(slot);
      api.ui.addNote(`${extracted.length} keys columns mein load ho gayi — ab 'Save All Keys' dabao!`);
    };

    slot.querySelector("#kmClearDraftBtn").onclick = () => {
      draftRows = Array.from({ length: 5 }, () => ({ key: "", tag: "" }));
      renderAddTab(slot);
    };

    slot.querySelector("#kmSaveVaultBtn").onclick = () => {
      const vault = syncVaultWithCore();
      const existing = new Set(vault.map(v => v.key));
      let added = 0, dupes = 0;

      for (const row of draftRows) {
        const keysInRow = extractKeysFromText(row.key);
        const candidates = keysInRow.length ? keysInRow : (row.key.trim() ? [row.key.trim()] : []);
        for (const k of candidates) {
          if (existing.has(k)) {
            dupes++;
            continue;
          }
          vault.push({
            key: k,
            tag: (row.tag || "").trim().slice(0, 20),
            status: "ready",
            cooldownUntil: 0,
            used: 0,
            fails: 0,
            addedAt: Date.now()
          });
          existing.add(k);
          added++;
        }
      }

      syncVaultWithCore();
      draftRows = Array.from({ length: 5 }, () => ({ key: "", tag: "" }));
      api.ui.addNote(`✅ ${added} nayi API keys save ho gayi${dupes ? ` (${dupes} duplicates skip)` : ""}! Total: ${vault.length}`);
      openKeyManager("view");
    };
  }

  function renderViewTab(slot) {
    const data = store.get();
    const vault = syncVaultWithCore();
    const now = Date.now();
    const PAGE_SIZE = 40;

    const filtered = vault
      .map((item, origIndex) => ({ item, origIndex }))
      .filter(({ item }) => {
        const effStatus = item.status === "invalid"
          ? "invalid"
          : (item.status === "cooldown" && item.cooldownUntil > now ? "cooldown" : "ready");
        if (filterStatus !== "all" && effStatus !== filterStatus) return false;
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          if (!item.key.toLowerCase().includes(q) && !(item.tag || "").toLowerCase().includes(q)) return false;
        }
        return true;
      });

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (viewPage >= totalPages) viewPage = totalPages - 1;
    const pageSlice = filtered.slice(viewPage * PAGE_SIZE, (viewPage + 1) * PAGE_SIZE);

    slot.innerHTML = `
      <div class="km-toolbar">
        <input type="text" id="kmSearchIn" class="km-in" style="flex:1;min-width:110px" value="${esc(searchQuery)}" placeholder="Search key ya tag..." />
        <select id="kmFilterSel" style="height:32px;font-size:11.5px">
          <option value="all" ${filterStatus === "all" ? "selected" : ""}>All (${vault.length})</option>
          <option value="ready" ${filterStatus === "ready" ? "selected" : ""}>Ready</option>
          <option value="cooldown" ${filterStatus === "cooldown" ? "selected" : ""}>Cooldown</option>
          <option value="invalid" ${filterStatus === "invalid" ? "selected" : ""}>Invalid</option>
        </select>
        <button type="button" class="btn-sm" id="kmEyeBtn" title="Keys dikhao/chhupao">${revealAll ? "🙈 Hide" : "👁 Show"}</button>
      </div>

      <div class="km-col-wrap">
        <div class="km-view-head">
          <div>#</div>
          <div>API Key (Tap to Copy)</div>
          <div>Status</div>
          <div>Del</div>
        </div>
        <div class="km-col-body" style="max-height:240px">
          ${pageSlice.length ? pageSlice.map(({ item, origIndex }) => {
            const isCooling = item.status === "cooldown" && item.cooldownUntil > now;
            const effStatus = item.status === "invalid" ? "invalid" : (isCooling ? "cooldown" : "ready");
            const badgeText = effStatus === "invalid"
              ? "Invalid"
              : isCooling
                ? `${Math.ceil((item.cooldownUntil - now) / 60000)}m wait`
                : `Ready (${item.used || 0})`;
            const isActive = data.activeKey === item.key && effStatus === "ready";
            return `
              <div class="km-view-row ${isActive ? "active-key" : ""}">
                <div class="km-idx">${origIndex + 1}</div>
                <div class="km-key-cell">
                  <div class="km-key-code" data-copykey="${esc(item.key)}" title="Tap karke copy karo">
                    ${revealAll ? esc(item.key) : esc(maskKey(item.key))}
                  </div>
                  <div class="km-key-tag">
                    ${isActive ? "⚡ ACTIVE • " : ""}${item.tag ? esc(item.tag) : "No tag"}
                  </div>
                </div>
                <div><span class="km-badge ${effStatus}">${badgeText}</span></div>
                <button type="button" class="km-del-row" data-delvault="${origIndex}" title="Delete key">🗑</button>
              </div>
            `;
          }).join("") : `<div class="hint" style="padding:16px;text-align:center">Koi key nahi mili. '+ Add Keys' tab se keys daalo.</div>`}
        </div>
      </div>

      ${totalPages > 1 ? `
        <div class="km-toolbar" style="justify-content:center;font-size:11.5px;color:#94a3b8">
          <button type="button" class="btn-sm" id="kmPrevPage" ${viewPage === 0 ? "disabled" : ""}>← Prev</button>
          <span>Page ${viewPage + 1} / ${totalPages} (${filtered.length} keys)</span>
          <button type="button" class="btn-sm" id="kmNextPage" ${viewPage >= totalPages - 1 ? "disabled" : ""}>Next →</button>
        </div>
      ` : ""}

      <div class="km-toolbar" style="justify-content:space-between;margin-top:4px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn-sm" id="kmResetCoolBtn">Reset Cooldowns</button>
          <button type="button" class="btn-sm" id="kmDelInvalidBtn" style="color:#fca5a5">Del Invalid</button>
        </div>
        <button type="button" class="btn-sm" id="kmDelAllBtn" style="border-color:#ef4444;color:#fca5a5">Delete All</button>
      </div>
    `;

    slot.querySelector("#kmSearchIn").oninput = e => {
      searchQuery = e.target.value;
      viewPage = 0;
      renderViewTab(slot);
    };

    slot.querySelector("#kmFilterSel").onchange = e => {
      filterStatus = e.target.value;
      viewPage = 0;
      renderViewTab(slot);
    };

    slot.querySelector("#kmEyeBtn").onclick = () => {
      revealAll = !revealAll;
      renderViewTab(slot);
    };

    slot.querySelectorAll("[data-copykey]").forEach(el => {
      el.onclick = () => {
        navigator.clipboard?.writeText(el.dataset.copykey).then(() => {
          api.ui.addNote("API key clipboard pe copy ho gayi!");
        }).catch(() => {});
      };
    });

    slot.querySelectorAll("[data-delvault]").forEach(btn => {
      btn.onclick = () => {
        const idx = +btn.dataset.delvault;
        const removed = vault.splice(idx, 1)[0];
        if (removed && data.activeKey === removed.key) data.activeKey = "";
        syncVaultWithCore();
        openKeyManager("view");
      };
    });

    const prevBtn = slot.querySelector("#kmPrevPage");
    if (prevBtn) prevBtn.onclick = () => { viewPage = Math.max(0, viewPage - 1); renderViewTab(slot); };

    const nextBtn = slot.querySelector("#kmNextPage");
    if (nextBtn) nextBtn.onclick = () => { viewPage = Math.min(totalPages - 1, viewPage + 1); renderViewTab(slot); };

    slot.querySelector("#kmResetCoolBtn").onclick = () => {
      for (const v of vault) {
        if (v.status === "cooldown") {
          v.status = "ready";
          v.cooldownUntil = 0;
        }
      }
      syncVaultWithCore();
      api.ui.addNote("Saari cooldown keys wapas Ready ho gayi!");
      openKeyManager("view");
    };

    slot.querySelector("#kmDelInvalidBtn").onclick = () => {
      const before = vault.length;
      data.vault = vault.filter(v => v.status !== "invalid");
      syncVaultWithCore();
      api.ui.addNote(`${before - data.vault.length} invalid keys delete kar di.`);
      openKeyManager("view");
    };

    slot.querySelector("#kmDelAllBtn").onclick = () => {
      if (!vault.length) return;
      if (!confirm(`Saari ${vault.length} API keys delete kar du?`)) return;
      data.vault = [];
      data.activeKey = "";
      syncVaultWithCore();
      api.ui.addNote("Saari API keys delete ho gayi.");
      openKeyManager("add");
    };
  }

  // ---------- Hook into Core UI & Commands ----------
  function hookKeyButton() {
    const keyBtn = document.getElementById("keyBtn");
    if (keyBtn) {
      keyBtn.onclick = () => openKeyManager(getStats().total ? "view" : "add");
    }
  }

  api.registerCommand("keys", "200+ API Key Manager Bot kholo", () => {
    openKeyManager(getStats().total ? "view" : "add");
  });

  syncVaultWithCore();
  hookKeyButton();
  api.on("app:init", () => {
    syncVaultWithCore();
    hookKeyButton();
  });
});
