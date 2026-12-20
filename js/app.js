(function (global) {
  "use strict";

  const { Store, FirebaseClient, DemoEngine, DBExplorer, Dashboard } = global.FirePulse;

  function syncThemeIcons() {
    const isDark = Store.state.theme === "dark";
    document.getElementById("icon-sun").classList.toggle("hidden", !isDark);
    document.getElementById("icon-moon").classList.toggle("hidden", isDark);
  }

  function updateConnectionUI({ status, error }) {
    const pill = document.getElementById("connection-pill");
    const text = document.getElementById("connection-status-text");
    const btnConnect = document.getElementById("btn-connect");
    const btnDisconnect = document.getElementById("btn-disconnect");
    const btnDemo = document.getElementById("btn-try-demo");
    const errBox = document.getElementById("conn-error");

    pill.className = "status-pill";
    btnDemo.classList.remove("active");

    const map = {
      disconnected: { cls: "status-disconnected", label: "Déconnecté" },
      connecting: { cls: "status-connecting", label: "Connexion..." },
      live: { cls: "status-live", label: "Live (SSE)" },
      polling: { cls: "status-polling", label: `Polling (${Store.state.connection.intervalSec}s)` },
      demo: { cls: "status-demo", label: "Mode Démo" },
      error: { cls: "status-error", label: "Erreur" }
    };

    const info = map[status] || map.disconnected;
    pill.classList.add(info.cls);
    text.textContent = info.label;

    if (status === "demo") btnDemo.classList.add("active");

    const isConnected = status === "live" || status === "polling" || status === "connecting" || status === "demo";
    btnConnect.classList.toggle("hidden", isConnected && status !== "demo");
    btnDisconnect.classList.toggle("hidden", !isConnected || status === "demo");

    if (error) {
      errBox.textContent = error;
      errBox.classList.remove("hidden");
    } else {
      errBox.classList.add("hidden");
    }
  }

  function populateConnectionForm() {
    const c = Store.state.connection;
    document.getElementById("conn-url").value = c.url || "";
    document.getElementById("conn-base-path").value = c.basePath || "";
    document.getElementById("conn-auth").value = c.auth || "";
    document.getElementById("conn-interval").value = c.intervalSec || 2;
    document.getElementById("conn-interval-label").textContent = `${c.intervalSec || 2}s`;

    const modeRadio = document.querySelector(`input[name="conn-mode"][value="${c.mode || "sse"}"]`);
    if (modeRadio) modeRadio.checked = true;
    document.getElementById("polling-interval-group").classList.toggle("hidden", c.mode !== "polling");
  }

  function openJsonModal(mode) {
    const modal = document.getElementById("json-modal");
    const title = document.getElementById("json-modal-title");
    const desc = document.getElementById("json-modal-desc");
    const fileWrap = document.getElementById("json-import-file-wrap");
    const textarea = document.getElementById("json-textarea");
    const btnDownload = document.getElementById("btn-json-download");
    const btnApply = document.getElementById("btn-json-apply");
    const errEl = document.getElementById("json-error");

    errEl.classList.add("hidden");

    if (mode === "export") {
      title.textContent = "Exporter la configuration (JSON)";
      desc.textContent = "Copiez ce JSON ou téléchargez-le pour sauvegarder votre tableau de bord et vos paramètres.";
      fileWrap.classList.add("hidden");
      btnDownload.classList.remove("hidden");
      btnApply.classList.add("hidden");
      textarea.value = Store.exportConfig();
      textarea.readOnly = true;
    } else {
      title.textContent = "Importer une configuration (JSON)";
      desc.textContent = "Sélectionnez un fichier .json ou collez une configuration exportée ci-dessous.";
      fileWrap.classList.remove("hidden");
      btnDownload.classList.add("hidden");
      btnApply.classList.remove("hidden");
      textarea.value = "";
      textarea.readOnly = false;
    }

    modal.classList.remove("hidden");
  }

  function init() {
    Store.loadFromStorage();
    syncThemeIcons();
    populateConnectionForm();

    DBExplorer.init();
    Dashboard.init();
    Dashboard.renderGrid();

    // Sidebar toggle
    document.getElementById("btn-toggle-sidebar").addEventListener("click", () => {
      document.getElementById("sidebar").classList.toggle("collapsed");
    });

    // Sidebar tabs
    document.querySelectorAll(".sidebar-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".sidebar-tab").forEach((t) => t.classList.remove("active"));
        document.querySelectorAll(".sidebar-panel").forEach((p) => p.classList.remove("active"));
        tab.classList.add("active");
        document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
      });
    });

    // Theme toggle
    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      Store.setTheme(Store.state.theme === "dark" ? "light" : "dark");
      syncThemeIcons();
    });

    // Polling interval UI
    document.querySelectorAll('input[name="conn-mode"]').forEach((r) => {
      r.addEventListener("change", () => {
        document.getElementById("polling-interval-group").classList.toggle("hidden", r.value !== "polling" || !r.checked);
      });
    });
    document.getElementById("conn-interval").addEventListener("input", (e) => {
      document.getElementById("conn-interval-label").textContent = `${e.target.value}s`;
    });

    // Connection form submit
    document.getElementById("connection-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const url = document.getElementById("conn-url").value.trim();
      const basePath = document.getElementById("conn-base-path").value.trim();
      const auth = document.getElementById("conn-auth").value.trim();
      const mode = document.querySelector('input[name="conn-mode"]:checked').value;
      const intervalSec = Number(document.getElementById("conn-interval").value) || 2;

      FirebaseClient.connect({ url, basePath, auth, mode, intervalSec });
      // Switch to DB Explorer tab automatically
      document.querySelector('.sidebar-tab[data-tab="explorer"]').click();
    });

    document.getElementById("btn-disconnect").addEventListener("click", () => {
      FirebaseClient.disconnect();
      Store.showToast("Déconnecté.", "info");
    });

    document.getElementById("btn-refresh-db").addEventListener("click", () => {
      FirebaseClient.refresh();
    });

    // Try Demo
    const toggleDemo = () => {
      if (DemoEngine.isActive()) {
        FirebaseClient.disconnect();
        Store.showToast("Mode Démo arrêté.", "info");
      } else {
        DemoEngine.start();
      }
    };
    document.getElementById("btn-try-demo").addEventListener("click", toggleDemo);
    document.getElementById("btn-empty-demo").addEventListener("click", () => DemoEngine.start());

    // Add widget buttons
    document.getElementById("btn-add-widget").addEventListener("click", () => Dashboard.openWidgetModal());
    document.getElementById("btn-empty-add").addEventListener("click", () => Dashboard.openWidgetModal());

    // Export / Import JSON
    document.getElementById("btn-export-json").addEventListener("click", () => openJsonModal("export"));
    document.getElementById("btn-import-json").addEventListener("click", () => openJsonModal("import"));

    document.getElementById("json-file-input").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById("json-textarea").value = reader.result;
      };
      reader.readAsText(file);
    });

    document.getElementById("btn-json-download").addEventListener("click", () => {
      const blob = new Blob([Store.exportConfig()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `firepulse-dashboard-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    document.getElementById("btn-json-apply").addEventListener("click", () => {
      const errEl = document.getElementById("json-error");
      try {
        Store.importConfig(document.getElementById("json-textarea").value);
        document.getElementById("json-modal").classList.add("hidden");
        Store.showToast("Configuration importée avec succès.", "success");
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });

    // Modal close handlers
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.closeModal).classList.add("hidden");
      });
    });
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.classList.add("hidden");
      });
    });

    Store.subscribe("connection:status", updateConnectionUI);
    Store.subscribe("connection:config", populateConnectionForm);
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
