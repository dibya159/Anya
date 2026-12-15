AanyaBridge.register("quick_tools", api => {
  // 1. Slash commands (bina API token kharch kiye local kaam karte hain)
  api.registerCommand("help", "Saare available commands dikhao", () => {
    const list = api.getCommands().map(c => `${c.cmd} — ${c.desc}`).join("\n");
    api.ui.addNote("Available Commands:\n" + (list || "Koi command nahi"));
  });

  api.registerCommand("stats", "Token savings aur chat stats dekho", () => {
    const S = api.state;
    api.ui.addNote(
      `Stats: ${S.count} msgs | ${S.facts.length} facts | ${S.pins.length} pins | Saved: ~${S.savedTokens || 0} tokens`
    );
  });

  api.registerCommand("export", "Chat + Memory ka backup JSON download karo", () => {
    const S = { ...api.state };
    delete S.keys; // Security: API keys export mein nahi jayengi
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aanya-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    api.ui.addNote("Backup file download ho gayi (API keys safe/excluded hain).");
  });

  // 2. Header mein bina HTML chhede 'Plugins' button inject karo
  function openPluginManager() {
    const manifest = api.getManifest();
    const S = api.state;
    S.ext._disabledFeatures = S.ext._disabledFeatures || {};

    const rows = (manifest.features || []).map(f => {
      const isOff = f.enabled === false || !!S.ext._disabledFeatures[f.id];
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#0b1120;border:1px solid #374151;border-radius:10px;margin-bottom:8px;gap:10px">
          <div>
            <div style="font-size:13.5px;font-weight:600;color:#f8fafc">${f.name || f.id}</div>
            <div style="font-size:11.5px;color:#94a3b8">${f.description || f.path}</div>
          </div>
          <button type="button" class="btn-sm ${isOff ? "" : "on"}" data-toggle="${f.id}">
            ${isOff ? "OFF" : "ON"}
          </button>
        </div>`;
    }).join("");

    api.ui.openModal({
      title: `Bridge Plugins (v${manifest.version || "1.0"})`,
      html: `
        <div class="hint" style="margin-bottom:8px">Bina index.html edit kiye naye features yahan manage hote hain. Toggle ke baad page reload karo.</div>
        ${rows || '<div class="hint">Koi feature nahi mila.</div>'}
        <div style="display:flex;gap:8px;margin-top:6px">
          <button type="button" class="btn-sm" id="qtReloadBtn">Reload Manifest</button>
          <button type="button" class="btn-sm" id="qtStatsBtn">Token Stats</button>
        </div>
      `,
      onMount(body) {
        body.querySelectorAll("[data-toggle]").forEach(btn => {
          btn.onclick = () => {
            const id = btn.getAttribute("data-toggle");
            if (S.ext._disabledFeatures[id]) {
              delete S.ext._disabledFeatures[id];
              btn.textContent = "ON";
              btn.classList.add("on");
            } else {
              S.ext._disabledFeatures[id] = true;
              btn.textContent = "OFF";
              btn.classList.remove("on");
            }
            api.save();
          };
        });
        body.querySelector("#qtReloadBtn").onclick = async () => {
          await api.reloadFeatures();
          openPluginManager();
        };
        body.querySelector("#qtStatsBtn").onclick = () => {
          api.ui.closeModal();
          api.ui.addNote(`Total Saved: ~${S.savedTokens || 0} tokens | Commands: /help, /stats, /export`);
        };
      }
    });
  }

  api.ui.addHeaderBtn("plugins", "Plugins", openPluginManager);
});
