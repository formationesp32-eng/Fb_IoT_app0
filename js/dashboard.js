(function (global) {
  "use strict";

  const { Store, Widgets } = global.FirePulse;

  let draggedWidgetId = null;
  let modalChartKeys = [];
  const resizeObservers = new Map();

  function renderGrid() {
    const grid = document.getElementById("dashboard-grid");
    const emptyEl = document.getElementById("dashboard-empty");
    if (!grid || !emptyEl) return;

    const widgets = Store.state.widgets;
    if (widgets.length === 0) {
      grid.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    grid.classList.remove("hidden");

    // Disconnect old observers
    resizeObservers.forEach((obs) => obs.disconnect());
    resizeObservers.clear();

    grid.innerHTML = "";

    widgets.forEach((w) => {
      const card = document.createElement("article");
      card.className = "widget-card";
      card.dataset.id = w.id;
      card.style.gridColumn = `span ${w.cols || 2}`;
      card.style.gridRow = `span ${w.rows || 2}`;

      const keyBadge = w.type === "chart"
        ? `${(w.keys || []).length} clé(s)`
        : (w.key || "—");

      card.innerHTML = `
        <header class="widget-header" draggable="true" title="Glisser pour réorganiser">
          <div class="widget-title-wrap">
            <span class="widget-title">${escapeHtml(w.title)}</span>
            <span class="widget-key-badge" title="${escapeHtml(keyBadge)}">${escapeHtml(keyBadge)}</span>
          </div>
          <div class="widget-controls">
            <button type="button" class="icon-btn sm" data-edit="${w.id}" title="Configurer">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
              </svg>
            </button>
            <button type="button" class="icon-btn sm" data-delete="${w.id}" title="Supprimer">&times;</button>
          </div>
        </header>
        <div class="widget-body"></div>
        <div class="widget-resize-handle" title="Redimensionner"></div>
      `;

      const bodyEl = card.querySelector(".widget-body");
      Widgets.renderWidgetContent(w, bodyEl, card);

      // Proportional resize observer for Canvas charts
      const obs = new ResizeObserver(() => {
        if (w.type === "chart") {
          const canvas = bodyEl.querySelector("canvas");
          if (canvas) Widgets.drawChartCanvas(w, canvas);
        }
      });
      obs.observe(bodyEl);
      resizeObservers.set(w.id, obs);

      // Edit & Delete
      card.querySelector(`[data-edit="${w.id}"]`).addEventListener("click", () => openWidgetModal(w));
      card.querySelector(`[data-delete="${w.id}"]`).addEventListener("click", () => deleteWidget(w.id));

      // Drag & Drop Reordering
      const header = card.querySelector(".widget-header");
      header.addEventListener("dragstart", (e) => {
        draggedWidgetId = w.id;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", w.id);
      });
      header.addEventListener("dragend", () => {
        draggedWidgetId = null;
        card.classList.remove("dragging");
        grid.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      });

      card.addEventListener("dragover", (e) => {
        if (!draggedWidgetId || draggedWidgetId === w.id) return;
        e.preventDefault();
        card.classList.add("drag-over");
      });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", (e) => {
        e.preventDefault();
        card.classList.remove("drag-over");
        if (!draggedWidgetId || draggedWidgetId === w.id) return;
        reorderWidgets(draggedWidgetId, w.id);
      });

      // Corner Resize Handle
      const handle = card.querySelector(".widget-resize-handle");
      attachResizeHandler(handle, card, w, grid);

      grid.appendChild(card);
    });
  }

  function updateAllWidgets() {
    const grid = document.getElementById("dashboard-grid");
    if (!grid) return;
    Store.state.widgets.forEach((w) => {
      const card = grid.querySelector(`.widget-card[data-id="${w.id}"]`);
      if (!card) return;
      const bodyEl = card.querySelector(".widget-body");
      Widgets.renderWidgetContent(w, bodyEl, card);
    });
  }

  function attachResizeHandler(handle, card, widget, grid) {
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const startCols = widget.cols || 2;
      const startRows = widget.rows || 2;

      const gridStyle = window.getComputedStyle(grid);
      const colCount = gridStyle.gridTemplateColumns.split(" ").length || 6;
      const colWidth = grid.clientWidth / colCount;
      const rowHeight = 149; // 135px + 14px gap

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const newCols = Math.max(1, Math.min(colCount, Math.round(startCols + dx / colWidth)));
        const newRows = Math.max(1, Math.min(4, Math.round(startRows + dy / rowHeight)));

        if (newCols !== widget.cols || newRows !== widget.rows) {
          widget.cols = newCols;
          widget.rows = newRows;
          card.style.gridColumn = `span ${newCols}`;
          card.style.gridRow = `span ${newRows}`;
        }
      }

      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        Store.saveToStorage();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  function reorderWidgets(sourceId, targetId) {
    const list = Store.state.widgets;
    const fromIdx = list.findIndex((w) => w.id === sourceId);
    const toIdx = list.findIndex((w) => w.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    Store.saveToStorage();
    renderGrid();
  }

  function deleteWidget(id) {
    Store.state.widgets = Store.state.widgets.filter((w) => w.id !== id);
    Store.saveToStorage();
    renderGrid();
    Store.showToast("Widget supprimé.", "info");
  }

  // =========================================================================
  // Add / Edit Widget Modal
  // =========================================================================

  function renderDynamicOptions(type, opts = {}) {
    const container = document.getElementById("w-dynamic-options");
    if (!container) return;

    let html = "";
    if (type === "metric") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Unité</label><input id="opt-unit" type="text" value="${escapeHtml(opts.unit || "")}" placeholder="°C, %, V..." /></div>
          <div class="form-group"><label>Décimales</label><input id="opt-decimals" type="number" min="0" max="4" value="${opts.decimals ?? 1}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Seuil Alerte Haut</label><input id="opt-warnHigh" type="number" step="any" value="${opts.warnHigh ?? ""}" /></div>
          <div class="form-group"><label>Seuil Critique Haut</label><input id="opt-critHigh" type="number" step="any" value="${opts.critHigh ?? ""}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Seuil Alerte Bas</label><input id="opt-warnLow" type="number" step="any" value="${opts.warnLow ?? ""}" /></div>
          <div class="form-group"><label>Seuil Critique Bas</label><input id="opt-critLow" type="number" step="any" value="${opts.critLow ?? ""}" /></div>
        </div>
      `;
    } else if (type === "gauge") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Min</label><input id="opt-min" type="number" step="any" value="${opts.min ?? 0}" /></div>
          <div class="form-group"><label>Max</label><input id="opt-max" type="number" step="any" value="${opts.max ?? 100}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Unité</label><input id="opt-unit" type="text" value="${escapeHtml(opts.unit || "")}" placeholder="%, °C..." /></div>
          <div class="form-group"><label>Seuil Alerte</label><input id="opt-warnHigh" type="number" step="any" value="${opts.warnHigh ?? ""}" /></div>
        </div>
        <div class="form-group"><label>Seuil Critique</label><input id="opt-critHigh" type="number" step="any" value="${opts.critHigh ?? ""}" /></div>
      `;
    } else if (type === "led") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Couleur LED</label>
            <select id="opt-color">
              <option value="green" ${opts.color === "green" ? "selected" : ""}>Vert</option>
              <option value="red" ${opts.color === "red" ? "selected" : ""}>Rouge</option>
              <option value="amber" ${opts.color === "amber" ? "selected" : ""}>Ambre</option>
              <option value="blue" ${opts.color === "blue" ? "selected" : ""}>Bleu</option>
            </select>
          </div>
          <div class="form-group"><label>Seuil numérique (optionnel)</label><input id="opt-threshold" type="number" step="any" value="${opts.threshold ?? ""}" placeholder="Si >= seuil => ON" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Texte ON</label><input id="opt-onLabel" type="text" value="${escapeHtml(opts.onLabel || "ACTIF")}" /></div>
          <div class="form-group"><label>Texte OFF</label><input id="opt-offLabel" type="text" value="${escapeHtml(opts.offLabel || "INACTIF")}" /></div>
        </div>
      `;
    } else if (type === "toggle") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Valeur ON (true, 1, ON)</label><input id="opt-onValue" type="text" value="${escapeHtml(opts.onValue ?? "true")}" /></div>
          <div class="form-group"><label>Valeur OFF (false, 0, OFF)</label><input id="opt-offValue" type="text" value="${escapeHtml(opts.offValue ?? "false")}" /></div>
        </div>
      `;
    } else if (type === "button") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Texte du bouton</label><input id="opt-label" type="text" value="${escapeHtml(opts.label || "ACTIVER")}" /></div>
          <div class="form-group"><label>Impulsion auto-reset (ms, 0 = désactivé)</label><input id="opt-pulseMs" type="number" min="0" step="100" value="${opts.pulseMs ?? 1000}" /></div>
        </div>
      `;
    } else if (type === "slider") {
      html = `
        <div class="form-row">
          <div class="form-group"><label>Min</label><input id="opt-min" type="number" step="any" value="${opts.min ?? 0}" /></div>
          <div class="form-group"><label>Max</label><input id="opt-max" type="number" step="any" value="${opts.max ?? 100}" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Pas (Step)</label><input id="opt-step" type="number" step="any" value="${opts.step ?? 1}" /></div>
          <div class="form-group"><label>Unité</label><input id="opt-unit" type="text" value="${escapeHtml(opts.unit || "")}" /></div>
        </div>
      `;
    } else if (type === "mode") {
      const modesStr = Array.isArray(opts.modes) ? opts.modes.join(", ") : (opts.modes || "auto, manual, eco, off");
      html = `
        <div class="form-group"><label>Modes (séparés par des virgules)</label>
          <input id="opt-modes" type="text" value="${escapeHtml(modesStr)}" />
        </div>
      `;
    } else if (type === "rgb") {
      html = `
        <div class="form-group"><label>Format stocké dans Firebase</label>
          <select id="opt-format">
            <option value="hex" ${opts.format === "hex" ? "selected" : ""}>Hexadécimal (#RRGGBB)</option>
            <option value="rgb_obj" ${opts.format === "rgb_obj" ? "selected" : ""}>Objet { r, g, b }</option>
            <option value="rgb_str" ${opts.format === "rgb_str" ? "selected" : ""}>Chaîne "r,g,b"</option>
          </select>
        </div>
      `;
    } else if (type === "sender") {
      html = `
        <div class="form-group"><label>Type de valeur envoyée</label>
          <select id="opt-valueType">
            <option value="auto" ${opts.valueType === "auto" ? "selected" : ""}>Détection automatique</option>
            <option value="string" ${opts.valueType === "string" ? "selected" : ""}>Texte (String)</option>
            <option value="number" ${opts.valueType === "number" ? "selected" : ""}>Nombre (Number)</option>
            <option value="json" ${opts.valueType === "json" ? "selected" : ""}>JSON</option>
          </select>
        </div>
      `;
    }

    container.innerHTML = html;
  }

  function collectDynamicOptions(type) {
    const val = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : undefined;
    };
    const parseTyped = (s) => {
      if (s === "true") return true;
      if (s === "false") return false;
      if (s !== "" && !Number.isNaN(Number(s))) return Number(s);
      return s;
    };

    if (type === "metric") {
      return {
        unit: val("opt-unit") || "",
        decimals: val("opt-decimals") !== "" ? Number(val("opt-decimals")) : 1,
        warnHigh: val("opt-warnHigh"),
        critHigh: val("opt-critHigh"),
        warnLow: val("opt-warnLow"),
        critLow: val("opt-critLow")
      };
    }
    if (type === "gauge") {
      return {
        min: Number(val("opt-min") || 0),
        max: Number(val("opt-max") || 100),
        unit: val("opt-unit") || "",
        warnHigh: val("opt-warnHigh"),
        critHigh: val("opt-critHigh")
      };
    }
    if (type === "led") {
      return {
        color: val("opt-color") || "green",
        threshold: val("opt-threshold"),
        onLabel: val("opt-onLabel") || "ACTIF",
        offLabel: val("opt-offLabel") || "INACTIF"
      };
    }
    if (type === "toggle") {
      return {
        onValue: parseTyped(val("opt-onValue") ?? "true"),
        offValue: parseTyped(val("opt-offValue") ?? "false")
      };
    }
    if (type === "button") {
      return {
        label: val("opt-label") || "ACTIVER",
        pulseMs: Number(val("opt-pulseMs") || 0),
        pressValue: true,
        resetValue: false
      };
    }
    if (type === "slider") {
      return {
        min: Number(val("opt-min") || 0),
        max: Number(val("opt-max") || 100),
        step: Number(val("opt-step") || 1),
        unit: val("opt-unit") || ""
      };
    }
    if (type === "mode") {
      return {
        modes: (val("opt-modes") || "auto,manual").split(",").map((s) => s.trim()).filter(Boolean)
      };
    }
    if (type === "rgb") {
      return { format: val("opt-format") || "hex" };
    }
    if (type === "sender") {
      return { valueType: val("opt-valueType") || "auto" };
    }
    return {};
  }

  function renderModalChartChips() {
    const listEl = document.getElementById("w-chart-keys-list");
    if (!listEl) return;
    listEl.innerHTML = modalChartKeys
      .map(
        (k) => `<span class="chip">${escapeHtml(k)} <button type="button" data-rm-chart="${escapeHtml(k)}">&times;</button></span>`
      )
      .join("");
    listEl.querySelectorAll("[data-rm-chart]").forEach((btn) => {
      btn.addEventListener("click", () => {
        modalChartKeys = modalChartKeys.filter((x) => x !== btn.dataset.rmChart);
        renderModalChartChips();
      });
    });
  }

  function toggleKeyInputMode(type) {
    const singleGroup = document.getElementById("w-single-key-group");
    const multiGroup = document.getElementById("w-multi-key-group");
    if (type === "chart") {
      singleGroup.classList.add("hidden");
      multiGroup.classList.remove("hidden");
    } else {
      singleGroup.classList.remove("hidden");
      multiGroup.classList.add("hidden");
    }
  }

  function openWidgetModal(widget = null, preset = null) {
    const modal = document.getElementById("widget-modal");
    const titleEl = document.getElementById("widget-modal-title");
    const idEl = document.getElementById("w-id");
    const typeEl = document.getElementById("w-type");
    const nameEl = document.getElementById("w-title");
    const keyEl = document.getElementById("w-key");
    const colsEl = document.getElementById("w-cols");
    const rowsEl = document.getElementById("w-rows");

    if (widget) {
      titleEl.textContent = "Modifier le widget";
      idEl.value = widget.id;
      typeEl.value = widget.type;
      nameEl.value = widget.title;
      keyEl.value = widget.key || "";
      colsEl.value = widget.cols || 2;
      rowsEl.value = widget.rows || 2;
      modalChartKeys = Array.isArray(widget.keys) ? [...widget.keys] : [];
      renderDynamicOptions(widget.type, widget.options || {});
    } else {
      titleEl.textContent = "Ajouter un widget";
      idEl.value = "";
      typeEl.value = preset?.type || "metric";
      nameEl.value = preset?.title || "";
      keyEl.value = preset?.key || "";
      colsEl.value = typeEl.value === "chart" ? 3 : 2;
      rowsEl.value = typeEl.value === "chart" || typeEl.value === "gauge" ? 2 : 1;
      modalChartKeys = preset?.key && typeEl.value === "chart" ? [preset.key] : [];
      renderDynamicOptions(typeEl.value, {});
    }

    toggleKeyInputMode(typeEl.value);
    renderModalChartChips();
    modal.classList.remove("hidden");
  }

  function init() {
    const typeEl = document.getElementById("w-type");
    const quickDropdown = document.getElementById("w-key-dropdown");
    const keyInput = document.getElementById("w-key");
    const addChartKeyBtn = document.getElementById("btn-add-chart-key");
    const form = document.getElementById("widget-form");

    typeEl.addEventListener("change", () => {
      toggleKeyInputMode(typeEl.value);
      renderDynamicOptions(typeEl.value, {});
    });

    quickDropdown.addEventListener("change", () => {
      if (quickDropdown.value) {
        keyInput.value = quickDropdown.value;
        quickDropdown.value = "";
      }
    });

    addChartKeyBtn.addEventListener("click", () => {
      const sel = document.getElementById("w-chart-key-select");
      const man = document.getElementById("w-chart-key-manual");
      const candidate = Store.normalizePath(man.value.trim() || sel.value);
      if (candidate && !modalChartKeys.includes(candidate)) {
        modalChartKeys.push(candidate);
        renderModalChartChips();
      }
      man.value = "";
      sel.value = "";
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("w-id").value;
      const type = typeEl.value;
      const title = document.getElementById("w-title").value.trim() || "Widget";
      const key = Store.normalizePath(keyInput.value);
      const cols = Math.min(6, Math.max(1, Number(document.getElementById("w-cols").value) || 2));
      const rows = Math.min(4, Math.max(1, Number(document.getElementById("w-rows").value) || 2));
      const options = collectDynamicOptions(type);

      const payload = {
        id: id || "w_" + Math.random().toString(36).slice(2, 9),
        type,
        title,
        key: type === "chart" ? "" : key,
        keys: type === "chart" ? [...modalChartKeys] : [],
        cols,
        rows,
        options
      };

      if (id) {
        const idx = Store.state.widgets.findIndex((w) => w.id === id);
        if (idx >= 0) Store.state.widgets[idx] = payload;
      } else {
        Store.state.widgets.push(payload);
      }

      Store.saveToStorage();
      document.getElementById("widget-modal").classList.add("hidden");
      renderGrid();
      Store.showToast(id ? "Widget mis à jour." : "Widget ajouté.", "success");
    });

    Store.subscribe("db:updated", updateAllWidgets);
    Store.subscribe("widgets:changed", renderGrid);
    Store.subscribe("theme:changed", updateAllWidgets);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  global.FirePulse.Dashboard = {
    init,
    renderGrid,
    openWidgetModal
  };
})(window);
