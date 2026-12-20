(function (global) {
  "use strict";

  const STORAGE_KEY = "firepulse_iot_config_v1";
  const MAX_HISTORY_POINTS = 150;
  const MAX_LOG_ENTRIES = 80;

  const listeners = {};

  const state = {
    theme: "dark",
    connection: {
      url: "",
      basePath: "",
      auth: "",
      mode: "sse",
      intervalSec: 2,
      status: "disconnected",
      error: ""
    },
    dbData: {},
    discoveredKeys: [],
    widgets: [],
    history: new Map(),
    logs: new Map(),
    stats: new Map()
  };

  function emit(event, payload) {
    (listeners[event] || []).forEach((fn) => {
      try { fn(payload); } catch (err) { console.error("Store listener error:", err); }
    });
  }

  function subscribe(event, fn) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(fn);
    return () => {
      listeners[event] = listeners[event].filter((f) => f !== fn);
    };
  }

  function normalizePath(path) {
    if (!path || typeof path !== "string") return "";
    let p = path.trim().replace(/\/+/g, "/");
    if (!p.startsWith("/")) p = "/" + p;
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p === "/" ? "" : p;
  }

  function getValueAtPath(path) {
    const norm = normalizePath(path);
    if (!norm) return state.dbData;
    const parts = norm.slice(1).split("/");
    let cur = state.dbData;
    for (const part of parts) {
      if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
      cur = cur[part];
    }
    return cur;
  }

  function setValueAtPath(path, value) {
    const norm = normalizePath(path);
    if (!norm) {
      state.dbData = value && typeof value === "object" ? value : {};
    } else {
      const parts = norm.slice(1).split("/");
      if (!state.dbData || typeof state.dbData !== "object") state.dbData = {};
      let cur = state.dbData;
      for (let i = 0; i < parts.length - 1; i++) {
        const k = parts[i];
        if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
        cur = cur[k];
      }
      const lastKey = parts[parts.length - 1];
      if (value === null) {
        delete cur[lastKey];
      } else {
        cur[lastKey] = value;
      }
    }
    indexKeysAndRecordTelemetry();
    emit("db:updated", { path: norm, value });
  }

  function patchAtPath(path, patchObj) {
    if (!patchObj || typeof patchObj !== "object") return;
    const norm = normalizePath(path);
    Object.keys(patchObj).forEach((k) => {
      const full = norm ? `${norm}/${k}` : `/${k}`;
      setValueAtPathSilent(full, patchObj[k]);
    });
    indexKeysAndRecordTelemetry();
    emit("db:updated", { path: norm, value: patchObj });
  }

  function setValueAtPathSilent(path, value) {
    const norm = normalizePath(path);
    if (!norm) {
      state.dbData = value && typeof value === "object" ? value : {};
      return;
    }
    const parts = norm.slice(1).split("/");
    if (!state.dbData || typeof state.dbData !== "object") state.dbData = {};
    let cur = state.dbData;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts[i];
      if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
      cur = cur[k];
    }
    const lastKey = parts[parts.length - 1];
    if (value === null) delete cur[lastKey];
    else cur[lastKey] = value;
  }

  function indexKeysAndRecordTelemetry() {
    const keys = [];
    const now = Date.now();

    function walk(obj, prefix) {
      if (obj === null || obj === undefined) return;
      if (typeof obj !== "object") return;
      Object.keys(obj).forEach((k) => {
        const val = obj[k];
        const path = `${prefix}/${k}`;
        const type = val === null ? "null" : Array.isArray(val) ? "array" : typeof val;
        keys.push({ path, type, value: val });

        if (typeof val === "number" && Number.isFinite(val)) {
          // History for charts
          if (!state.history.has(path)) state.history.set(path, []);
          const arr = state.history.get(path);
          arr.push({ t: now, v: val });
          if (arr.length > MAX_HISTORY_POINTS) arr.shift();

          // Min/Max stats
          const prev = state.stats.get(path);
          if (!prev) {
            state.stats.set(path, { min: val, max: val });
          } else {
            if (val < prev.min) prev.min = val;
            if (val > prev.max) prev.max = val;
          }
        }

        // Log entry if value changed
        if (!state.logs.has(path)) state.logs.set(path, []);
        const logArr = state.logs.get(path);
        const serialized = typeof val === "object" ? JSON.stringify(val) : String(val);
        const last = logArr[logArr.length - 1];
        if (!last || last.raw !== serialized) {
          logArr.push({ t: now, v: val, raw: serialized });
          if (logArr.length > MAX_LOG_ENTRIES) logArr.shift();
        }

        if (val && typeof val === "object" && !Array.isArray(val)) {
          walk(val, path);
        }
      });
    }

    walk(state.dbData, "");
    state.discoveredKeys = keys;
  }

  function setSnapshot(data) {
    state.dbData = data && typeof data === "object" ? data : {};
    indexKeysAndRecordTelemetry();
    emit("db:updated", { path: "", value: state.dbData });
  }

  function setConnectionStatus(status, error = "") {
    state.connection.status = status;
    state.connection.error = error;
    emit("connection:status", { status, error });
  }

  function setTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    saveToStorage();
    emit("theme:changed", state.theme);
  }

  function saveToStorage() {
    try {
      const payload = {
        theme: state.theme,
        connection: {
          url: state.connection.url,
          basePath: state.connection.basePath,
          auth: state.connection.auth,
          mode: state.connection.mode,
          intervalSec: state.connection.intervalSec
        },
        widgets: state.widgets
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      console.warn("Unable to save to localStorage:", e);
    }
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.theme) state.theme = data.theme;
      if (data.connection) Object.assign(state.connection, data.connection);
      if (Array.isArray(data.widgets)) state.widgets = data.widgets;
    } catch (e) {
      console.warn("Unable to load from localStorage:", e);
    }
    document.documentElement.setAttribute("data-theme", state.theme);
  }

  function exportConfig() {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        theme: state.theme,
        connection: {
          url: state.connection.url,
          basePath: state.connection.basePath,
          mode: state.connection.mode,
          intervalSec: state.connection.intervalSec
        },
        widgets: state.widgets
      },
      null,
      2
    );
  }

  function importConfig(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.widgets)) {
      throw new Error("Format JSON invalide : propriété 'widgets' manquante.");
    }
    if (parsed.theme) setTheme(parsed.theme);
    if (parsed.connection) {
      state.connection.url = parsed.connection.url || "";
      state.connection.basePath = parsed.connection.basePath || "";
      state.connection.mode = parsed.connection.mode === "polling" ? "polling" : "sse";
      state.connection.intervalSec = Number(parsed.connection.intervalSec) || 2;
    }
    state.widgets = parsed.widgets.map((w) => ({
      id: w.id || "w_" + Math.random().toString(36).slice(2, 9),
      type: w.type || "metric",
      title: w.title || "Widget",
      key: normalizePath(w.key || ""),
      keys: Array.isArray(w.keys) ? w.keys.map(normalizePath).filter(Boolean) : [],
      cols: Math.min(6, Math.max(1, Number(w.cols) || 2)),
      rows: Math.min(4, Math.max(1, Number(w.rows) || 2)),
      options: w.options && typeof w.options === "object" ? w.options : {}
    }));
    saveToStorage();
    emit("widgets:changed", state.widgets);
    emit("connection:config", state.connection);
  }

  function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  global.FirePulse = global.FirePulse || {};
  global.FirePulse.Store = {
    state,
    emit,
    subscribe,
    normalizePath,
    getValueAtPath,
    setValueAtPath,
    patchAtPath,
    setSnapshot,
    setConnectionStatus,
    setTheme,
    saveToStorage,
    loadFromStorage,
    exportConfig,
    importConfig,
    showToast
  };
})(window);
