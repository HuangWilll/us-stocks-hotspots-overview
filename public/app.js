const state = {
  activeTab: "hotspots",
  intervalMs: 30000,
  timerId: null,
  countdownId: null,
  inFlight: false,
  nextRefreshAt: null,
  hotspotsRows: [],
  symbolFilter: "",
  sortKey: null,
  sortDirection: "desc"
};

const elements = {
  tabs: document.querySelectorAll(".tab"),
  hotspotsTab: document.querySelector("#hotspotsTab"),
  earningsTab: document.querySelector("#earningsTab"),
  marketIndices: document.querySelector("#marketIndices"),
  refreshInterval: document.querySelector("#refreshInterval"),
  manualRefresh: document.querySelector("#manualRefresh"),
  refreshEarnings: document.querySelector("#refreshEarnings"),
  symbolFilter: document.querySelector("#symbolFilter"),
  sortButtons: document.querySelectorAll("[data-sort]"),
  hotspotsBody: document.querySelector("#hotspotsBody"),
  earningsList: document.querySelector("#earningsList"),
  earningsMeta: document.querySelector("#earningsMeta"),
  quoteSource: document.querySelector("#quoteSource"),
  lastRefresh: document.querySelector("#lastRefresh"),
  nextRefresh: document.querySelector("#nextRefresh"),
  refreshStatus: document.querySelector("#refreshStatus")
};

elements.tabs.forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

elements.refreshInterval.addEventListener("change", () => {
  state.intervalMs = Number(elements.refreshInterval.value);
  scheduleNextRefresh();
});

elements.manualRefresh.addEventListener("click", () => refreshAll({ forceEarnings: false }));
elements.refreshEarnings.addEventListener("click", () => refreshEarnings({ force: true }));
elements.symbolFilter.addEventListener("input", () => {
  state.symbolFilter = elements.symbolFilter.value.trim().toLowerCase();
  renderHotspots();
});
elements.sortButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const sortKey = button.dataset.sort;
    if (state.sortKey === sortKey) {
      if (state.sortDirection === "desc") {
        state.sortDirection = "asc";
      } else {
        state.sortKey = null;
        state.sortDirection = "desc";
      }
    } else {
      state.sortKey = sortKey;
      state.sortDirection = "desc";
    }

    renderHotspots();
  });
});

refreshAll({ forceEarnings: false });

function switchTab(tabName) {
  state.activeTab = tabName;
  elements.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabName));
  elements.hotspotsTab.classList.toggle("active", tabName === "hotspots");
  elements.earningsTab.classList.toggle("active", tabName === "earnings");
}

async function refreshAll({ forceEarnings }) {
  if (state.inFlight) return;
  state.inFlight = true;
  clearTimeout(state.timerId);
  state.nextRefreshAt = null;
  updateCountdown();
  setStatus("刷新中...");
  elements.manualRefresh.disabled = true;

  try {
    await Promise.all([refreshMarketIndices(), refreshHotspots(), refreshEarnings({ force: forceEarnings })]);
    setStatus("刷新完成");
  } catch (error) {
    setStatus(error.message || "刷新失败", true);
  } finally {
    elements.manualRefresh.disabled = false;
    state.inFlight = false;
    scheduleNextRefresh();
  }
}

async function refreshHotspots() {
  const data = await fetchJson("/api/hotspots");
  state.hotspotsRows = data.rows || [];
  renderHotspots();

  elements.quoteSource.textContent = data.source === "longbridge" ? "Longbridge" : "Yahoo Finance";
  if (data.fallbackReason) {
    elements.quoteSource.title = data.fallbackReason;
  } else {
    elements.quoteSource.removeAttribute("title");
  }
  elements.lastRefresh.textContent = formatDateTime(data.refreshedAt);
}

async function refreshMarketIndices() {
  try {
    const data = await fetchJson("/api/market-indices");
    renderMarketIndices(data.rows || []);
  } catch (error) {
    renderMarketIndices([], error.message || "三大指数刷新失败");
  }
}

async function refreshEarnings({ force }) {
  elements.refreshEarnings.disabled = true;

  try {
    const data = await fetchJson(`/api/earnings${force ? "?force=1" : ""}`);
    renderEarnings(data.events || []);
    const cachedText = data.cached ? "缓存" : "新解析";
    const staleText = data.stale ? "，使用上次结果" : "";
    elements.earningsMeta.textContent = `${cachedText}${staleText} · ${formatDateTime(data.refreshedAt)} · 共 ${data.events?.length || 0} 条`;
    elements.earningsMeta.classList.toggle("warning", Boolean(data.stale));
  } finally {
    elements.refreshEarnings.disabled = false;
  }
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.ok === false) {
    throw new Error(data.message || data.detail || `HTTP ${response.status}`);
  }

  return data;
}

function renderMarketIndices(rows, warning = "") {
  if (!rows.length) {
    elements.marketIndices.innerHTML = `<div class="index-card warning">${escapeHtml(warning || "三大指数暂无数据")}</div>`;
    return;
  }

  elements.marketIndices.innerHTML = rows.map((row) => {
    const quote = row.quote || {};
    const tone = getTone(quote.changePercent ?? quote.change);

    return `
      <div class="index-card ${tone}">
        <span>${escapeHtml(row.name)}</span>
        <strong>${formatMoney(quote.price)}</strong>
        <em>${formatPercent(quote.changePercent)}</em>
      </div>
    `;
  }).join("");
}

function renderHotspots() {
  updateSortButtons();
  const rows = getVisibleHotspotRows();

  if (!rows.length) {
    elements.hotspotsBody.innerHTML = `<tr><td colspan="9" class="empty">${state.symbolFilter ? "没有匹配的标的" : "暂无热点行情数据"}</td></tr>`;
    return;
  }

  elements.hotspotsBody.innerHTML = rows.map((row) => {
    const quote = row.quote || {};
    const tone = getTone(quote.changePercent ?? quote.change);

    return `
      <tr>
        <td>${row.rank ?? "-"}</td>
        <td>
          <div class="symbol-cell">
            <img class="logo" src="${escapeAttr(row.logoUrl)}" alt="${escapeAttr(row.ticker)} logo" loading="lazy" onerror="this.style.visibility='hidden'" />
            <div>
              <div class="ticker">${escapeHtml(row.ticker)}</div>
              <div class="company" title="${escapeAttr(row.name)}">${escapeHtml(row.name || "-")}</div>
            </div>
          </div>
        </td>
        <td>${formatMoney(quote.price)}</td>
        <td class="${tone}">${formatPercent(quote.changePercent)}</td>
        <td class="${tone}">${formatSigned(quote.change)}</td>
        <td><span class="session-pill">${escapeHtml(sessionLabel(quote.session || quote.status))}</span></td>
        <td>${formatInteger(row.mentions)}</td>
        <td>${formatInteger(row.upvotes)}</td>
        <td>${row.rank24hAgo ?? "-"}</td>
      </tr>
    `;
  }).join("");
}

function getVisibleHotspotRows() {
  let rows = [...state.hotspotsRows];

  if (state.symbolFilter) {
    rows = rows.filter((row) => {
      const ticker = String(row.ticker || "").toLowerCase();
      const name = String(row.name || "").toLowerCase();
      return ticker.includes(state.symbolFilter) || name.includes(state.symbolFilter);
    });
  }

  if (state.sortKey) {
    const direction = state.sortDirection === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const left = Number(a.quote?.[state.sortKey]);
      const right = Number(b.quote?.[state.sortKey]);
      const leftValid = Number.isFinite(left);
      const rightValid = Number.isFinite(right);

      if (!leftValid && !rightValid) return 0;
      if (!leftValid) return 1;
      if (!rightValid) return -1;
      return (left - right) * direction;
    });
  }

  return rows;
}

function updateSortButtons() {
  elements.sortButtons.forEach((button) => {
    const active = button.dataset.sort === state.sortKey;
    const mark = button.querySelector(".sort-mark");
    const th = button.closest("th");

    button.classList.toggle("active", active);
    mark.textContent = active ? (state.sortDirection === "asc" ? "↑" : "↓") : "";
    th?.setAttribute("aria-sort", active ? (state.sortDirection === "asc" ? "ascending" : "descending") : "none");
  });
}

function renderEarnings(events) {
  if (!events.length) {
    elements.earningsList.innerHTML = `<div class="empty">Techmeme 当前没有 Earnings 事件</div>`;
    return;
  }

  elements.earningsList.innerHTML = groupEarningsByDate(events).map((group) => `
    <div class="earning-row">
      <div class="earning-date">${escapeHtml(group.date)}</div>
      <div class="earning-logos" aria-label="${escapeAttr(group.tickers.map((item) => item.ticker).join(", "))}">
        ${group.tickers.map((item) => `
          <a class="earning-logo-link" href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer" title="${escapeAttr(item.ticker)} · ${escapeAttr(item.title)}">
            <span class="earning-code">${escapeHtml(item.logoTicker || item.ticker)}</span>
            <img class="earning-logo" src="${escapeAttr(item.logoUrl)}" alt="${escapeAttr(item.ticker)}" loading="lazy" onerror="this.closest('a').classList.add('logo-fallback'); this.remove();" />
          </a>
        `).join("")}
      </div>
    </div>
  `).join("");
}

function groupEarningsByDate(events) {
  const groups = [];
  const groupByDate = new Map();

  for (const event of events) {
    if (!groupByDate.has(event.date)) {
      const group = { date: event.date, tickers: [] };
      groupByDate.set(event.date, group);
      groups.push(group);
    }

    const group = groupByDate.get(event.date);
    if (group.tickers.some((item) => item.ticker === event.ticker)) continue;
    group.tickers.push(event);
  }

  return groups;
}

function scheduleNextRefresh() {
  clearTimeout(state.timerId);
  state.nextRefreshAt = Date.now() + state.intervalMs;
  state.timerId = setTimeout(() => refreshAll({ forceEarnings: false }), state.intervalMs);
  updateCountdown();
}

function updateCountdown() {
  clearInterval(state.countdownId);

  const paint = () => {
    if (!state.nextRefreshAt) {
      elements.nextRefresh.textContent = "-";
      return;
    }

    const seconds = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
    elements.nextRefresh.textContent = `${seconds}s`;
  };

  paint();
  state.countdownId = setInterval(paint, 1000);
}

function setStatus(message, isError = false) {
  elements.refreshStatus.textContent = message;
  elements.refreshStatus.classList.toggle("warning", isError);
}

function getTone(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return "flat";
  return number > 0 ? "gain" : "loss";
}

function formatMoney(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return number.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatSigned(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
}

function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return `${number > 0 ? "+" : ""}${number.toFixed(2)}%`;
}

function formatInteger(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return number.toLocaleString("en-US");
}

function formatDateTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("zh-CN", {
    hour12: false,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function sessionLabel(value) {
  const normalized = String(value || "").toLowerCase();
  if (normalized.includes("overnight")) return "夜盘";
  if (normalized.includes("pre")) return "盘前";
  if (normalized.includes("post")) return "盘后";
  if (normalized.includes("regular") || normalized.includes("intraday")) return "盘中";
  if (normalized.includes("closed")) return "休市";
  return value || "-";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}
