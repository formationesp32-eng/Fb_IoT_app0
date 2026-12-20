(function (global) {
  "use strict";

  const { Store, FirebaseClient } = global.FirePulse;

  const CHART_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899"];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isTruthyIoT(val, threshold) {
    if (threshold !== undefined && threshold !== "" && threshold !== null) {
      const num = Number(val);
      const thr = Number(threshold);
      if (!Number.isNaN(num) && !Number.isNaN(thr)) return num >= thr;
    }
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val > 0;
    if (typeof val === "string") {
      const s = val.trim().toLowerCase();
      return s === "true" || s === "1" || s === "on" || s === "online" || s === "active";
    }
    return Boolean(val);
  }

  function rgbToHex(val) {
    if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
      return val.trim().toLowerCase();
    }
    if (val && typeof val === "object" && "r" in val && "g" in val && "b" in val) {
      const toHex = (n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, "0");
      return `#${toHex(val.r)}${toHex(val.g)}${toHex(val.b)}`;
    }
    if (typeof val === "string" && /^\d+\s*,\s*\d+\s*,\s*\d+$/.test(val.trim())) {
      const parts = val.split(",").map((n) => Math.max(0, Math.min(255, Number(n.trim()) || 0)).toString(16).padStart(2, "0"));
      return `#${parts.join("")}`;
    }
    return "#3b82f6";
  }

  function hexToFormat(hex, format) {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    if (format === "rgb_obj") return { r, g, b };
    if (format === "rgb_str") return `${r},${g},${b}`;
    return hex.toLowerCase();
  }

  // =========================================================================
  // Widget Renderers
  // =========================================================================

  function renderMetric(widget, bodyEl, cardEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const unit = opts.unit || "";
    const decimals = opts.decimals !== undefined && opts.decimals !== "" ? Number(opts.decimals) : 1;

    let displayVal = "—";
    let alertState = "";
    let alertBadge = "";

    const num = Number(raw);
    if (raw !== undefined && raw !== null && !Number.isNaN(num) && typeof raw !== "boolean") {
      displayVal = Number.isInteger(num) && opts.decimals === undefined ? String(num) : num.toFixed(decimals);

      const critHigh = opts.critHigh !== undefined && opts.critHigh !== "" ? Number(opts.critHigh) : null;
      const critLow = opts.critLow !== undefined && opts.critLow !== "" ? Number(opts.critLow) : null;
      const warnHigh = opts.warnHigh !== undefined && opts.warnHigh !== "" ? Number(opts.warnHigh) : null;
      const warnLow = opts.warnLow !== undefined && opts.warnLow !== "" ? Number(opts.warnLow) : null;

      if ((critHigh !== null && num >= critHigh) || (critLow !== null && num <= critLow)) {
        alertState = "alert-danger";
        alertBadge = `<span class="alert-badge crit">Critique</span>`;
      } else if ((warnHigh !== null && num >= warnHigh) || (warnLow !== null && num <= warnLow)) {
        alertState = "alert-warning";
        alertBadge = `<span class="alert-badge warn">Alerte</span>`;
      }
    } else if (raw !== undefined && raw !== null) {
      displayVal = String(raw);
    }

    cardEl.classList.remove("alert-warning", "alert-danger");
    if (alertState) cardEl.classList.add(alertState);

    const stats = Store.state.stats.get(Store.normalizePath(widget.key));
    const minStr = stats ? stats.min.toFixed(decimals) : "—";
    const maxStr = stats ? stats.max.toFixed(decimals) : "—";

    bodyEl.innerHTML = `
      <div class="w-metric">
        <div class="w-metric-main">
          <span class="w-metric-val">${escapeHtml(displayVal)}</span>
          ${unit ? `<span class="w-metric-unit">${escapeHtml(unit)}</span>` : ""}
        </div>
        ${alertBadge}
        <div class="w-metric-meta">
          <span>Min: <strong>${escapeHtml(minStr)}</strong></span>
          <span>Max: <strong>${escapeHtml(maxStr)}</strong></span>
        </div>
      </div>
    `;
  }

  function renderGauge(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const min = Number(opts.min ?? 0);
    const max = Number(opts.max ?? 100);
    const unit = opts.unit || "";
    const num = Number(raw);
    const hasVal = raw !== undefined && raw !== null && !Number.isNaN(num);
    const clamped = hasVal ? Math.max(min, Math.min(max, num)) : min;
    const ratio = max > min ? (clamped - min) / (max - min) : 0;

    let strokeColor = "var(--accent)";
    if (hasVal) {
      const critHigh = opts.critHigh !== undefined && opts.critHigh !== "" ? Number(opts.critHigh) : null;
      const warnHigh = opts.warnHigh !== undefined && opts.warnHigh !== "" ? Number(opts.warnHigh) : null;
      if (critHigh !== null && num >= critHigh) strokeColor = "var(--danger)";
      else if (warnHigh !== null && num >= warnHigh) strokeColor = "var(--warning)";
      else strokeColor = "var(--success)";
    }

    // SVG Arc (240 deg sweep from 150deg to 390deg)
    const r = 42;
    const cx = 60;
    const cy = 60;
    const circ = 2 * Math.PI * r;
    const arcLen = circ * (240 / 360);
    const dashOffset = arcLen * (1 - ratio);

    const valText = hasVal ? (Number.isInteger(num) ? String(num) : num.toFixed(1)) : "—";

    bodyEl.innerHTML = `
      <div class="w-gauge">
        <svg viewBox="0 0 120 110" preserveAspectRatio="xMidYMid meet">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border)" stroke-width="10"
            stroke-dasharray="${arcLen} ${circ}" stroke-linecap="round"
            transform="rotate(150 ${cx} ${cy})" />
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="10"
            stroke-dasharray="${arcLen} ${circ}" stroke-dashoffset="${dashOffset}" stroke-linecap="round"
            transform="rotate(150 ${cx} ${cy})" style="transition: stroke-dashoffset 0.35s ease, stroke 0.25s ease;" />
          <text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="var(--text-primary)" font-size="20" font-weight="700">${escapeHtml(valText)}</text>
          <text x="${cx}" y="${cy + 18}" text-anchor="middle" fill="var(--text-secondary)" font-size="9" font-weight="600">${escapeHtml(unit)}</text>
          <text x="20" y="102" text-anchor="middle" fill="var(--text-muted)" font-size="8">${min}</text>
          <text x="100" y="102" text-anchor="middle" fill="var(--text-muted)" font-size="8">${max}</text>
        </svg>
      </div>
    `;
  }

  function drawChartCanvas(widget, canvas) {
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;

    ctx.clearRect(0, 0, w, h);

    const keys = Array.isArray(widget.keys) && widget.keys.length > 0
      ? widget.keys
      : (widget.key ? [widget.key] : []);

    const pad = { top: 10, right: 12, bottom: 20, left: 36 };
    const plotW = Math.max(10, w - pad.left - pad.right);
    const plotH = Math.max(10, h - pad.top - pad.bottom);

    let allPoints = [];
    keys.forEach((k) => {
      const arr = Store.state.history.get(Store.normalizePath(k)) || [];
      arr.forEach((pt) => allPoints.push(pt));
    });

    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const gridColor = isLight ? "rgba(15,23,42,0.08)" : "rgba(148,163,184,0.12)";
    const textColor = isLight ? "#64748b" : "#94a3b8";

    if (allPoints.length === 0) {
      ctx.fillStyle = textColor;
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("En attente de données numériques...", w / 2, h / 2);
      return;
    }

    let minV = Math.min(...allPoints.map((p) => p.v));
    let maxV = Math.max(...allPoints.map((p) => p.v));
    if (minV === maxV) { minV -= 1; maxV += 1; }
    const rangeV = maxV - minV;
    minV -= rangeV * 0.08;
    maxV += rangeV * 0.08;

    const minT = Math.min(...allPoints.map((p) => p.t));
    const maxT = Math.max(...allPoints.map((p) => p.t));
    const rangeT = Math.max(1000, maxT - minT);

    // Grid lines
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = textColor;
    ctx.font = "10px monospace";
    ctx.textAlign = "right";

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = pad.top + (plotH * i) / steps;
      const valLabel = (maxV - ((maxV - minV) * i) / steps).toFixed(1);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillText(valLabel, pad.left - 4, y + 3);
    }

    // Series
    keys.forEach((k, idx) => {
      const arr = Store.state.history.get(Store.normalizePath(k)) || [];
      if (arr.length === 0) return;
      const color = CHART_COLORS[idx % CHART_COLORS.length];

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();

      arr.forEach((pt, i) => {
        const x = pad.left + ((pt.t - minT) / rangeT) * plotW;
        const y = pad.top + (1 - (pt.v - minV) / (maxV - minV)) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Last point dot
      const last = arr[arr.length - 1];
      const lx = pad.left + ((last.t - minT) / rangeT) * plotW;
      const ly = pad.top + (1 - (last.v - minV) / (maxV - minV)) * plotH;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function renderChart(widget, bodyEl) {
    const keys = Array.isArray(widget.keys) ? widget.keys : (widget.key ? [widget.key] : []);
    if (!Array.isArray(widget.keys)) widget.keys = keys;

    const existingCanvas = bodyEl.querySelector("canvas");
    if (existingCanvas && bodyEl.dataset.chartInit === "1") {
      // Update legend values & redraw canvas without destroying dropdown state
      const legendEl = bodyEl.querySelector(".w-chart-legend");
      if (legendEl) {
        legendEl.innerHTML = buildChartLegendHtml(keys);
        bindChartLegendEvents(widget, bodyEl);
      }
      drawChartCanvas(widget, existingCanvas);
      return;
    }

    const numericKeys = Store.state.discoveredKeys.filter((k) => k.type === "number" || k.type === "boolean");
    const optionsHtml = numericKeys
      .filter((k) => !keys.includes(k.path))
      .map((k) => `<option value="${escapeHtml(k.path)}">${escapeHtml(k.path)}</option>`)
      .join("");

    bodyEl.dataset.chartInit = "1";
    bodyEl.innerHTML = `
      <div class="w-chart">
        <div class="w-chart-toolbar">
          <div class="w-chart-legend">${buildChartLegendHtml(keys)}</div>
          <select class="w-chart-quick-add" title="Ajouter une clé au graphique">
            <option value="">+ Clé...</option>
            ${optionsHtml}
          </select>
        </div>
        <div class="w-chart-canvas-wrap">
          <canvas></canvas>
        </div>
      </div>
    `;

    const selectEl = bodyEl.querySelector(".w-chart-quick-add");
    selectEl.addEventListener("change", () => {
      const val = selectEl.value;
      if (val && !widget.keys.includes(val)) {
        widget.keys.push(val);
        Store.saveToStorage();
        bodyEl.dataset.chartInit = "";
        renderChart(widget, bodyEl);
      }
    });

    bindChartLegendEvents(widget, bodyEl);
    const canvas = bodyEl.querySelector("canvas");
    drawChartCanvas(widget, canvas);
  }

  function buildChartLegendHtml(keys) {
    return keys
      .map((k, idx) => {
        const color = CHART_COLORS[idx % CHART_COLORS.length];
        const shortName = k.split("/").pop() || k;
        const val = Store.getValueAtPath(k);
        const valStr = typeof val === "number" ? val.toFixed(1) : (val ?? "—");
        return `<span class="legend-chip" title="${escapeHtml(k)}">
          <span class="legend-dot" style="background:${color}"></span>
          <span>${escapeHtml(shortName)}: <strong>${escapeHtml(String(valStr))}</strong></span>
          <button type="button" data-remove-key="${escapeHtml(k)}" style="border:none;background:none;color:var(--text-muted);cursor:pointer;padding:0 2px;">&times;</button>
        </span>`;
      })
      .join("");
  }

  function bindChartLegendEvents(widget, bodyEl) {
    bodyEl.querySelectorAll("[data-remove-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.removeKey;
        widget.keys = widget.keys.filter((x) => x !== k);
        Store.saveToStorage();
        bodyEl.dataset.chartInit = "";
        renderChart(widget, bodyEl);
      });
    });
  }

  function renderLed(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const isOn = isTruthyIoT(raw, opts.threshold);
    const color = opts.color || "green";
    const label = isOn ? (opts.onLabel || "ACTIF") : (opts.offLabel || "INACTIF");

    bodyEl.innerHTML = `
      <div class="w-led">
        <div class="led-orb ${isOn ? "on-" + escapeHtml(color) : ""}"></div>
        <div class="led-label">${escapeHtml(label)}</div>
      </div>
    `;
  }

  function renderLog(widget, bodyEl) {
    const norm = Store.normalizePath(widget.key);
    const entries = Store.state.logs.get(norm) || [];

    const existingList = bodyEl.querySelector(".w-log-entries");
    const renderLines = () => {
      if (entries.length === 0) {
        return `<div style="color:var(--text-muted)">Aucune entrée enregistrée pour ${escapeHtml(norm || "/")}</div>`;
      }
      return entries
        .slice(-30)
        .map((e) => {
          const ts = new Date(e.t).toLocaleTimeString();
          const formatted = typeof e.v === "object" && e.v !== null ? JSON.stringify(e.v, null, 2) : String(e.v);
          return `<div class="log-line"><span class="log-ts">[${ts}]</span>${escapeHtml(formatted)}</div>`;
        })
        .join("");
    };

    if (existingList) {
      existingList.innerHTML = renderLines();
      existingList.scrollTop = existingList.scrollHeight;
      return;
    }

    bodyEl.innerHTML = `
      <div class="w-log">
        <div class="w-log-actions">
          <button type="button" class="btn btn-secondary sm" data-action="copy">Copier</button>
          <button type="button" class="btn btn-secondary sm" data-action="clear">Vider</button>
        </div>
        <div class="w-log-entries">${renderLines()}</div>
      </div>
    `;

    const listEl = bodyEl.querySelector(".w-log-entries");
    listEl.scrollTop = listEl.scrollHeight;

    bodyEl.querySelector('[data-action="clear"]').addEventListener("click", () => {
      Store.state.logs.set(norm, []);
      renderLog(widget, bodyEl);
    });

    bodyEl.querySelector('[data-action="copy"]').addEventListener("click", () => {
      const val = Store.getValueAtPath(norm);
      navigator.clipboard?.writeText(typeof val === "object" ? JSON.stringify(val, null, 2) : String(val ?? ""));
      Store.showToast("Copié dans le presse-papiers.", "success");
    });
  }

  function renderToggle(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const onVal = opts.onValue !== undefined ? opts.onValue : true;
    const offVal = opts.offValue !== undefined ? opts.offValue : false;
    const isOn = isTruthyIoT(raw);

    bodyEl.innerHTML = `
      <div class="w-toggle">
        <button type="button" class="switch-btn ${isOn ? "active" : ""}" aria-pressed="${isOn}">
          <span class="switch-knob"></span>
        </button>
        <div class="toggle-state-text">${isOn ? "ON" : "OFF"}</div>
      </div>
    `;

    bodyEl.querySelector(".switch-btn").addEventListener("click", async () => {
      try {
        await FirebaseClient.writeValue(widget.key, isOn ? offVal : onVal);
      } catch (err) {
        Store.showToast("Échec écriture : " + err.message, "error");
      }
    });
  }

  function renderButton(widget, bodyEl) {
    const opts = widget.options || {};
    const label = opts.label || "ACTIVER";
    const pulseMs = Number(opts.pulseMs ?? 1000);
    const pressVal = opts.pressValue !== undefined ? opts.pressValue : true;
    const resetVal = opts.resetValue !== undefined ? opts.resetValue : false;

    bodyEl.innerHTML = `
      <div class="w-push">
        <button type="button" class="push-btn">${escapeHtml(label)}</button>
        <div class="push-sub">${pulseMs > 0 ? `Impulsion ${pulseMs} ms` : "Envoi direct"}</div>
      </div>
    `;

    const btn = bodyEl.querySelector(".push-btn");
    btn.addEventListener("click", async () => {
      try {
        btn.classList.add("pulsing");
        await FirebaseClient.writeValue(widget.key, pressVal);
        if (pulseMs > 0) {
          setTimeout(async () => {
            try {
              await FirebaseClient.writeValue(widget.key, resetVal);
            } catch (_) {}
            btn.classList.remove("pulsing");
          }, pulseMs);
        } else {
          setTimeout(() => btn.classList.remove("pulsing"), 180);
        }
      } catch (err) {
        btn.classList.remove("pulsing");
        Store.showToast("Échec écriture : " + err.message, "error");
      }
    });
  }

  function renderSlider(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const min = Number(opts.min ?? 0);
    const max = Number(opts.max ?? 100);
    const step = Number(opts.step ?? 1);
    const unit = opts.unit || "";
    const cur = raw !== undefined && !Number.isNaN(Number(raw)) ? Number(raw) : min;

    const existingInput = bodyEl.querySelector('input[type="range"]');
    if (existingInput && document.activeElement === existingInput) return;

    bodyEl.innerHTML = `
      <div class="w-slider">
        <div class="w-slider-val">${cur}${escapeHtml(unit)}</div>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${cur}" />
        <div class="w-slider-bounds"><span>${min}${escapeHtml(unit)}</span><span>${max}${escapeHtml(unit)}</span></div>
      </div>
    `;

    const range = bodyEl.querySelector('input[type="range"]');
    const valEl = bodyEl.querySelector(".w-slider-val");
    range.addEventListener("input", () => {
      valEl.textContent = `${range.value}${unit}`;
    });
    range.addEventListener("change", async () => {
      try {
        await FirebaseClient.writeValue(widget.key, Number(range.value));
      } catch (err) {
        Store.showToast("Échec écriture : " + err.message, "error");
      }
    });
  }

  function renderMode(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const modes = Array.isArray(opts.modes)
      ? opts.modes
      : String(opts.modes || "auto,manual,eco,off").split(",").map((s) => s.trim()).filter(Boolean);

    bodyEl.innerHTML = `
      <div class="w-mode">
        ${modes
          .map(
            (m) =>
              `<button type="button" class="mode-pill ${String(raw) === m ? "active" : ""}" data-mode="${escapeHtml(m)}">${escapeHtml(m)}</button>`
          )
          .join("")}
      </div>
    `;

    bodyEl.querySelectorAll(".mode-pill").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await FirebaseClient.writeValue(widget.key, btn.dataset.mode);
        } catch (err) {
          Store.showToast("Échec écriture : " + err.message, "error");
        }
      });
    });
  }

  function renderRgb(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const format = opts.format || "hex";
    const hex = rgbToHex(raw);

    bodyEl.innerHTML = `
      <div class="w-rgb">
        <div class="rgb-row">
          <input type="color" class="rgb-input" value="${hex}" />
          <span class="rgb-code">${hex.toUpperCase()}</span>
        </div>
        <div class="rgb-presets">
          ${["#ef4444", "#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ffffff"]
            .map((c) => `<button type="button" class="rgb-swatch" data-color="${c}" style="background:${c}" title="${c}"></button>`)
            .join("")}
        </div>
      </div>
    `;

    const input = bodyEl.querySelector(".rgb-input");
    const sendColor = async (c) => {
      try {
        await FirebaseClient.writeValue(widget.key, hexToFormat(c, format));
      } catch (err) {
        Store.showToast("Échec écriture : " + err.message, "error");
      }
    };

    input.addEventListener("change", () => sendColor(input.value));
    bodyEl.querySelectorAll(".rgb-swatch").forEach((sw) => {
      sw.addEventListener("click", () => sendColor(sw.dataset.color));
    });
  }

  function renderSender(widget, bodyEl) {
    const raw = Store.getValueAtPath(widget.key);
    const opts = widget.options || {};
    const valueType = opts.valueType || "auto";
    const currentStr = raw === undefined ? "—" : typeof raw === "object" ? JSON.stringify(raw) : String(raw);

    const existingInput = bodyEl.querySelector(".sender-input");
    if (existingInput && document.activeElement === existingInput) {
      const curEl = bodyEl.querySelector(".w-sender-current");
      if (curEl) curEl.textContent = `Actuel : ${currentStr}`;
      return;
    }

    bodyEl.innerHTML = `
      <div class="w-sender">
        <div class="w-sender-row">
          <input type="text" class="sender-input" placeholder="Texte, nombre ou JSON..." />
          <button type="button" class="btn btn-primary sm sender-btn">Envoyer</button>
        </div>
        <div class="w-sender-current" title="${escapeHtml(currentStr)}">Actuel : ${escapeHtml(currentStr)}</div>
      </div>
    `;

    const input = bodyEl.querySelector(".sender-input");
    const sendBtn = bodyEl.querySelector(".sender-btn");

    const doSend = async () => {
      const txt = input.value.trim();
      if (!txt) return;
      let payload = txt;

      try {
        if (valueType === "number") {
          payload = Number(txt);
          if (Number.isNaN(payload)) throw new Error("Nombre invalide.");
        } else if (valueType === "json") {
          payload = JSON.parse(txt);
        } else if (valueType === "auto") {
          if (txt === "true") payload = true;
          else if (txt === "false") payload = false;
          else if (!Number.isNaN(Number(txt)) && txt !== "") payload = Number(txt);
          else if ((txt.startsWith("{") && txt.endsWith("}")) || (txt.startsWith("[") && txt.endsWith("]"))) {
            payload = JSON.parse(txt);
          }
        }
        await FirebaseClient.writeValue(widget.key, payload);
        input.value = "";
        Store.showToast("Valeur envoyée.", "success");
      } catch (err) {
        Store.showToast("Erreur : " + err.message, "error");
      }
    };

    sendBtn.addEventListener("click", doSend);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doSend();
      }
    });
  }

  function renderWidgetContent(widget, bodyEl, cardEl) {
    switch (widget.type) {
      case "metric": return renderMetric(widget, bodyEl, cardEl);
      case "gauge": return renderGauge(widget, bodyEl);
      case "chart": return renderChart(widget, bodyEl);
      case "led": return renderLed(widget, bodyEl);
      case "log": return renderLog(widget, bodyEl);
      case "toggle": return renderToggle(widget, bodyEl);
      case "button": return renderButton(widget, bodyEl);
      case "slider": return renderSlider(widget, bodyEl);
      case "mode": return renderMode(widget, bodyEl);
      case "rgb": return renderRgb(widget, bodyEl);
      case "sender": return renderSender(widget, bodyEl);
      default:
        bodyEl.textContent = `Type inconnu : ${widget.type}`;
    }
  }

  global.FirePulse.Widgets = {
    renderWidgetContent,
    drawChartCanvas
  };
})(window);
