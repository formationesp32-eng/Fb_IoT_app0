(function (global) {
  "use strict";

  const { Store } = global.FirePulse;

  let eventSource = null;
  let pollTimer = null;

  function buildUrl(relativePath = "") {
    const { url, basePath, auth } = Store.state.connection;
    if (!url) throw new Error("URL Firebase manquante.");

    const cleanBaseUrl = url.trim().replace(/\/?\.json$/i, "").replace(/\/+$/, "");
    const cleanBasePath = Store.normalizePath(basePath);
    const cleanRel = Store.normalizePath(relativePath);
    const fullPath = `${cleanBasePath}${cleanRel}` || "/";

    let endpoint = `${cleanBaseUrl}${fullPath}.json`;
    if (auth && auth.trim()) {
      endpoint += `?auth=${encodeURIComponent(auth.trim())}`;
    }
    return endpoint;
  }

  function disconnect(silent = false) {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (global.FirePulse.DemoEngine && global.FirePulse.DemoEngine.isActive()) {
      global.FirePulse.DemoEngine.stop();
    }
    if (!silent) {
      Store.setConnectionStatus("disconnected", "");
    }
  }

  async function fetchSnapshot() {
    const endpoint = buildUrl("");
    const res = await fetch(endpoint, { cache: "no-store" });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.error) msg = errJson.error;
      } catch (_) {}
      throw new Error(msg);
    }
    const data = await res.json();
    Store.setSnapshot(data || {});
  }

  function startSSE() {
    const endpoint = buildUrl("");
    Store.setConnectionStatus("connecting", "");

    try {
      eventSource = new EventSource(endpoint);
    } catch (err) {
      Store.setConnectionStatus("error", err.message);
      Store.showToast("Erreur SSE : " + err.message, "error");
      return;
    }

    eventSource.onopen = () => {
      Store.setConnectionStatus("live", "");
    };

    eventSource.addEventListener("put", (e) => {
      try {
        const payload = JSON.parse(e.data);
        Store.setConnectionStatus("live", "");
        if (payload.path === "/" || !payload.path) {
          Store.setSnapshot(payload.data || {});
        } else {
          Store.setValueAtPath(payload.path, payload.data);
        }
      } catch (err) {
        console.error("SSE put parse error:", err);
      }
    });

    eventSource.addEventListener("patch", (e) => {
      try {
        const payload = JSON.parse(e.data);
        Store.setConnectionStatus("live", "");
        Store.patchAtPath(payload.path || "", payload.data);
      } catch (err) {
        console.error("SSE patch parse error:", err);
      }
    });

    eventSource.addEventListener("keep-alive", () => {
      if (Store.state.connection.status !== "live") {
        Store.setConnectionStatus("live", "");
      }
    });

    eventSource.addEventListener("cancel", () => {
      Store.setConnectionStatus("error", "Flux annulé par Firebase.");
      disconnect(true);
    });

    eventSource.addEventListener("auth_revoked", () => {
      Store.setConnectionStatus("error", "Jeton Auth révoqué ou expiré.");
      Store.showToast("Jeton Auth Firebase révoqué.", "error");
      disconnect(true);
    });

    eventSource.onerror = async () => {
      if (Store.state.connection.status === "disconnected") return;
      let detail = "Connexion SSE interrompue (reconnexion auto ou vérifiez l'URL/règles).";
      try {
        const res = await fetch(endpoint, { cache: "no-store" });
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          const msg = errJson && errJson.error ? errJson.error : `HTTP ${res.status}`;
          detail = `Erreur Firebase (${res.status}) : ${msg}`;
        }
      } catch (_) {}
      Store.setConnectionStatus("error", detail);
    };
  }

  async function startPolling() {
    const intervalMs = Math.max(1, Math.min(10, Number(Store.state.connection.intervalSec) || 2)) * 1000;
    Store.setConnectionStatus("connecting", "");

    try {
      await fetchSnapshot();
      Store.setConnectionStatus("polling", "");
    } catch (err) {
      Store.setConnectionStatus("error", err.message);
      Store.showToast("Erreur Firebase : " + err.message, "error");
      return;
    }

    pollTimer = setInterval(async () => {
      try {
        await fetchSnapshot();
        if (Store.state.connection.status !== "polling") {
          Store.setConnectionStatus("polling", "");
        }
      } catch (err) {
        Store.setConnectionStatus("error", err.message);
      }
    }, intervalMs);
  }

  function connect(config) {
    disconnect(true);
    Object.assign(Store.state.connection, config);
    Store.saveToStorage();

    if (Store.state.connection.mode === "polling") {
      startPolling();
    } else {
      startSSE();
    }
  }

  async function refresh() {
    if (global.FirePulse.DemoEngine && global.FirePulse.DemoEngine.isActive()) {
      global.FirePulse.DemoEngine.tick();
      Store.showToast("Données démo actualisées.", "info");
      return;
    }
    if (!Store.state.connection.url) {
      Store.showToast("Aucune base Firebase configurée.", "error");
      return;
    }
    try {
      await fetchSnapshot();
      Store.showToast("Base actualisée.", "success");
    } catch (err) {
      Store.showToast("Erreur : " + err.message, "error");
    }
  }

  async function writeValue(relativePath, value) {
    const norm = Store.normalizePath(relativePath);
    if (!norm) throw new Error("Chemin de clé invalide.");

    if (global.FirePulse.DemoEngine && global.FirePulse.DemoEngine.isActive()) {
      global.FirePulse.DemoEngine.writeValue(norm, value);
      return value;
    }

    const endpoint = buildUrl(norm);
    const res = await fetch(endpoint, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value)
    });

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.error) msg = errJson.error;
      } catch (_) {}
      throw new Error(msg);
    }

    const result = await res.json();
    Store.setValueAtPath(norm, result);
    return result;
  }

  global.FirePulse.FirebaseClient = {
    connect,
    disconnect,
    refresh,
    writeValue
  };
})(window);
