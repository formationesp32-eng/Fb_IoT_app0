(function (global) {
  "use strict";

  const { Store } = global.FirePulse;

  const collapsedNodes = new Set();
  let searchFilter = "";

  function suggestWidgetType(value) {
    if (typeof value === "boolean") return "toggle";
    if (typeof value === "number") return "metric";
    if (typeof value === "string") {
      if (/^#[0-9a-fA-F]{6}$/.test(value)) return "rgb";
      return "log";
    }
    if (typeof value === "object" && value !== null) return "log";
    return "metric";
  }

  function formatPreview(val) {
    if (val === null) return { text: "null", cls: "val-object" };
    if (typeof val === "number") return { text: String(val), cls: "val-number" };
    if (typeof val === "boolean") return { text: String(val), cls: "val-boolean" };
    if (typeof val === "string") return { text: `"${val}"`, cls: "val-string" };
    if (Array.isArray(val)) return { text: `[${val.length}]`, cls: "val-object" };
    if (typeof val === "object") return { text: `{${Object.keys(val).length}}`, cls: "val-object" };
    return { text: String(val), cls: "" };
  }

  function matchesFilter(path, obj) {
    if (!searchFilter) return true;
    const q = searchFilter.toLowerCase();
    if (path.toLowerCase().includes(q)) return true;
    if (obj && typeof obj === "object") {
      return Object.keys(obj).some((k) => matchesFilter(`${path}/${k}`, obj[k]));
    }
    return false;
  }

  function renderTree() {
    const container = document.getElementById("db-tree");
    if (!container) return;

    const data = Store.state.dbData;
    if (!data || typeof data !== "object" || Object.keys(data).length === 0) {
      container.innerHTML = `<div class="empty-state-sm">Connectez-vous à Firebase ou cliquez sur <strong>Try Demo</strong> pour explorer les clés.</div>`;
      return;
    }

    const root = document.createElement("div");
    root.className = "tree-root";

    function buildBranch(obj, prefix, parentEl) {
      Object.keys(obj).forEach((key) => {
        const fullPath = `${prefix}/${key}`;
        const val = obj[key];
        if (!matchesFilter(fullPath, val)) return;

        const isObj = val !== null && typeof val === "object" && !Array.isArray(val);
        const isCollapsed = collapsedNodes.has(fullPath) && !searchFilter;

        const nodeEl = document.createElement("div");
        nodeEl.className = "tree-node";

        const row = document.createElement("div");
        row.className = "tree-row";

        const caret = document.createElement("span");
        caret.className = "tree-caret";
        caret.textContent = isObj ? (isCollapsed ? "▸" : "▾") : "•";
        if (isObj) {
          caret.addEventListener("click", () => {
            if (collapsedNodes.has(fullPath)) collapsedNodes.delete(fullPath);
            else collapsedNodes.add(fullPath);
            renderTree();
          });
        }

        const keyEl = document.createElement("span");
        keyEl.className = "tree-key";
        keyEl.textContent = key;
        keyEl.title = fullPath;

        const preview = formatPreview(val);
        const valEl = document.createElement("span");
        valEl.className = `tree-val ${preview.cls}`;
        valEl.textContent = preview.text;
        valEl.title = typeof val === "object" ? JSON.stringify(val) : String(val);

        const linkBtn = document.createElement("button");
        linkBtn.className = "tree-link-btn";
        linkBtn.type = "button";
        linkBtn.title = `Créer un widget lié à ${fullPath}`;
        linkBtn.textContent = "+";
        linkBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (global.FirePulse.Dashboard) {
            global.FirePulse.Dashboard.openWidgetModal(null, {
              key: fullPath,
              title: key,
              type: suggestWidgetType(val)
            });
          }
        });

        row.appendChild(caret);
        row.appendChild(keyEl);
        row.appendChild(valEl);
        row.appendChild(linkBtn);
        nodeEl.appendChild(row);

        if (isObj && !isCollapsed) {
          buildBranch(val, fullPath, nodeEl);
        }

        parentEl.appendChild(nodeEl);
      });
    }

    buildBranch(data, "", root);
    container.innerHTML = "";
    container.appendChild(root);
  }

  function syncKeyDatalist() {
    const datalist = document.getElementById("db-keys-datalist");
    if (datalist) {
      datalist.innerHTML = "";
      Store.state.discoveredKeys.forEach((item) => {
        const opt = document.createElement("option");
        opt.value = item.path;
        opt.label = `${item.path} (${item.type})`;
        datalist.appendChild(opt);
      });
    }

    const quickSelect = document.getElementById("w-key-dropdown");
    if (quickSelect) {
      const current = quickSelect.value;
      quickSelect.innerHTML = `<option value="">Clés...</option>`;
      Store.state.discoveredKeys.forEach((item) => {
        const opt = document.createElement("option");
        opt.value = item.path;
        opt.textContent = `${item.path} (${item.type})`;
        quickSelect.appendChild(opt);
      });
      if (current) quickSelect.value = current;
    }

    const chartSelect = document.getElementById("w-chart-key-select");
    if (chartSelect) {
      chartSelect.innerHTML = `<option value="">-- Sélectionner une clé --</option>`;
      Store.state.discoveredKeys
        .filter((k) => k.type === "number" || k.type === "boolean")
        .forEach((item) => {
          const opt = document.createElement("option");
          opt.value = item.path;
          opt.textContent = item.path;
          chartSelect.appendChild(opt);
        });
    }
  }

  function init() {
    const searchInput = document.getElementById("explorer-search");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchFilter = e.target.value.trim();
        renderTree();
      });
    }

    Store.subscribe("db:updated", () => {
      renderTree();
      syncKeyDatalist();
    });
  }

  global.FirePulse.DBExplorer = {
    init,
    renderTree,
    syncKeyDatalist
  };
})(window);
