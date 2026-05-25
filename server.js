import express from "express";
import * as cheerio from "cheerio";

const app = express();
const port = Number(process.env.PORT || 5173);

const APEWISDOM_URL = "https://apewisdom.io/api/v1.0/filter/wallstreetbets";
const TECHMEME_EVENTS_URL = "https://techmeme.com/events";
const YAHOO_CHART_BASE_URL = "https://query2.finance.yahoo.com/v8/finance/chart";
const HOTSPOT_LIMIT = 50;
const FETCH_TIMEOUT_MS = 18000;
const MARKET_INDEX_STALE_MS = 3 * 60 * 1000;
const US_MARKET_INDICES = [
  { symbol: ".DJI.US", yahooSymbol: "^DJI", code: "DJI", name: "Dow Jones" },
  { symbol: ".IXIC.US", yahooSymbol: "^IXIC", code: "IXIC", name: "Nasdaq" },
  { symbol: ".SPX.US", yahooSymbol: "^GSPC", code: "SPX", name: "S&P 500" }
];
const EARNINGS_LOGO_ALIASES = new Map([
  ["TENCENT", "TCEHY"],
  ["0700.HK", "TCEHY"],
  ["SMIC", "SMI"]
]);
const NON_US_EARNINGS_NAMES = new Set(["TENCENT", "FOXCONN", "SMIC", "KUAISHOU"]);

let techmemeCache = null;

process.env.LONGBRIDGE_ENABLE_OVERNIGHT ||= "true";

app.use(express.static("public"));

app.get("/api/hotspots", async (req, res) => {
  try {
    const hotspots = await fetchHotspots();
    const symbols = hotspots.map((item) => item.ticker);
    const quoteResult = await fetchQuotes(symbols);

    const rows = hotspots.map((item) => {
      const quote = quoteResult.quotes.get(item.ticker);
      return {
        ...item,
        logoUrl: `https://logos.stocktwits-cdn.com/${encodeURIComponent(item.ticker)}.png`,
        quote: quote || null
      };
    });

    res.json({
      ok: true,
      source: quoteResult.source,
      fallbackReason: quoteResult.fallbackReason,
      refreshedAt: new Date().toISOString(),
      rows
    });
  } catch (error) {
    res.status(502).json({
      ok: false,
      message: "热点行情刷新失败",
      detail: error instanceof Error ? error.message : String(error)
    });
  }
});

app.get("/api/market-indices", async (req, res) => {
  try {
    const indices = await fetchMarketIndices();

    res.json({
      ok: true,
      source: getQuoteSourceSummary(indices.map((item) => item.quote)),
      refreshedAt: new Date().toISOString(),
      rows: indices
    });
  } catch (error) {
    res.status(502).json({
      ok: false,
      message: "三大指数刷新失败",
      detail: error instanceof Error ? error.message : String(error)
    });
  }
});

app.get("/api/earnings", async (req, res) => {
  try {
    const force = req.query.force === "1";
    const cacheKey = getLocalDateKey();

    if (!force && techmemeCache?.key === cacheKey) {
      res.json({ ok: true, cached: true, ...techmemeCache.payload });
      return;
    }

    const payload = await fetchEarningsCalendar();
    techmemeCache = { key: cacheKey, payload };
    res.json({ ok: true, cached: false, ...payload });
  } catch (error) {
    if (techmemeCache?.payload) {
      res.json({
        ok: true,
        cached: true,
        stale: true,
        warning: error instanceof Error ? error.message : String(error),
        ...techmemeCache.payload
      });
      return;
    }

    res.status(502).json({
      ok: false,
      message: "财报日历刷新失败",
      detail: error instanceof Error ? error.message : String(error)
    });
  }
});

app.listen(port, () => {
  console.log(`US stocks hotspots overview is running at http://localhost:${port}`);
});

async function fetchHotspots() {
  const data = await fetchJson(APEWISDOM_URL);
  const results = Array.isArray(data?.results) ? data.results : [];

  return results
    .slice(0, HOTSPOT_LIMIT)
    .map((item) => ({
      rank: Number(item.rank),
      ticker: normalizeTicker(item.ticker),
      name: decodeHtml(item.name || ""),
      mentions: Number(item.mentions || 0),
      upvotes: Number(item.upvotes || 0),
      rank24hAgo: nullableNumber(item.rank_24h_ago),
      mentions24hAgo: nullableNumber(item.mentions_24h_ago)
    }))
    .filter((item) => item.ticker);
}

async function fetchQuotes(tickers) {
  try {
    const longbridgeQuotes = await fetchLongbridgeQuotes(tickers);
    if (longbridgeQuotes.size > 0) {
      return { source: "longbridge", quotes: longbridgeQuotes };
    }
    throw new Error("Longbridge did not return usable quotes");
  } catch (error) {
    const yahooQuotes = await fetchYahooQuotes(tickers);
    return {
      source: "yahoo",
      fallbackReason: error instanceof Error ? error.message : String(error),
      quotes: yahooQuotes
    };
  }
}

async function fetchLongbridgeQuotes(tickers) {
  const { Config, QuoteContext } = await import("longbridge");
  const ctx = QuoteContext.new(Config.fromApikeyEnv());
  const symbols = tickers.map((ticker) => `${ticker}.US`);
  const quotes = await ctx.quote(symbols);
  const map = new Map();

  for (const rawQuote of quotes || []) {
    const quote = normalizeLongbridgeQuote(rawQuote);
    if (quote?.ticker) {
      map.set(quote.ticker, quote);
    }
  }

  return map;
}

async function fetchLongbridgeMarketIndices() {
  const { Config, QuoteContext } = await import("longbridge");
  const ctx = QuoteContext.new(Config.fromApikeyEnv());
  const quotes = await ctx.quote(US_MARKET_INDICES.map((item) => item.symbol));
  const quoteMap = new Map();

  for (const rawQuote of quotes || []) {
    const quote = normalizeLongbridgeQuote(rawQuote);
    if (quote?.symbol) {
      quoteMap.set(String(quote.symbol).toUpperCase(), quote);
    }
  }

  return US_MARKET_INDICES.map((item) => ({
    ...item,
    quote: quoteMap.get(item.symbol.toUpperCase()) || null
  }));
}

async function fetchMarketIndices() {
  const longbridgeIndices = await fetchLongbridgeMarketIndices();
  const rows = await Promise.all(longbridgeIndices.map(async (item) => {
    if (!isStaleMarketIndexQuote(item.quote)) {
      return item;
    }

    try {
      return {
        ...item,
        quote: await fetchYahooChartQuote(item.yahooSymbol)
      };
    } catch {
      return item;
    }
  }));

  return rows;
}

function isStaleMarketIndexQuote(quote) {
  if (!quote) return true;
  const price = Number(quote.price);
  const prevClose = Number(quote.prevClose);
  const volume = Number(quote.volume);
  const timestamp = timestampToMillis(quote.timestamp);
  const staleTimestamp = timestamp > 0 && Date.now() - timestamp > MARKET_INDEX_STALE_MS;
  const frozenOpenSnapshot = price > 0 && price === prevClose && volume === 0;
  const isRegularSession = String(quote.status || quote.session || "").toLowerCase().includes("normal")
    || String(quote.session || "").toLowerCase().includes("regular");

  return isRegularSession && (staleTimestamp || frozenOpenSnapshot);
}

function getQuoteSourceSummary(quotes) {
  const sources = [...new Set(quotes.map((quote) => quote?.provider).filter(Boolean))];
  if (!sources.length) return "-";
  return sources.join(" + ");
}

function normalizeLongbridgeQuote(rawQuote) {
  const quote = toPlainObject(rawQuote);
  const symbol = String(quote.symbol || "").replace(/\.US$/i, "");
  const regularPrice = numberFromAny(quote.lastDone ?? quote.last_done);
  const prevClose = numberFromAny(quote.prevClose ?? quote.prev_close ?? quote.prevClosePrice);

  const activeQuote = pickLatestLongbridgeQuote(quote);
  const normalizedSession = activeQuote.payload;
  const rawActivePrice = numberFromAny(normalizedSession.lastDone ?? normalizedSession.last_done ?? regularPrice);
  const activePrevClose = numberFromAny(normalizedSession.prevClose ?? normalizedSession.prev_close ?? prevClose);
  const noSessionTrade = !isValidMarketPrice(rawActivePrice);
  const fallbackPrice = firstValidMarketPrice(activePrevClose, regularPrice, prevClose);
  const activePrice = noSessionTrade ? fallbackPrice : rawActivePrice;
  const baseline = noSessionTrade ? activePrice : firstValidMarketPrice(activePrevClose, prevClose);
  const change = baseline === null || activePrice === null ? null : activePrice - baseline;
  const changePercent = baseline ? (change / baseline) * 100 : null;

  return {
    ticker: symbol,
    symbol: quote.symbol || `${symbol}.US`,
    price: activePrice,
    regularPrice,
    prevClose,
    change,
    changePercent,
    open: numberFromAny(quote.open),
    high: numberFromAny(quote.high),
    low: numberFromAny(quote.low),
    volume: numberFromAny(quote.volume),
    turnover: numberFromAny(quote.turnover),
    session: activeQuote.session,
    status: String(quote.tradeStatus || quote.trade_status || ""),
    timestamp: timestampToIso(normalizedSession.timestamp ?? quote.timestamp),
    provider: "Longbridge"
  };
}

function pickLatestLongbridgeQuote(quote) {
  const candidates = [
    { session: "regular", payload: quote },
    { session: "pre-market", payload: quote.preMarketQuote || quote.pre_market_quote },
    { session: "post-market", payload: quote.postMarketQuote || quote.post_market_quote },
    { session: "overnight", payload: quote.overnightQuote || quote.overNightQuote || quote.over_night_quote }
  ]
    .filter((candidate) => candidate.payload)
    .map((candidate) => ({
      ...candidate,
      payload: toPlainObject(candidate.payload),
      time: timestampToMillis(toPlainObject(candidate.payload).timestamp)
    }));

  return candidates.sort((a, b) => b.time - a.time)[0] || { session: "regular", payload: quote };
}

async function fetchYahooQuotes(tickers) {
  const map = new Map();
  const results = await mapWithConcurrency(tickers, 6, fetchYahooChartQuote);

  for (const result of results) {
    if (result.status === "fulfilled" && result.value?.ticker) {
      map.set(result.value.ticker, result.value);
    }
  }

  return map;
}

async function fetchYahooChartQuote(ticker) {
  const url = new URL(`${YAHOO_CHART_BASE_URL}/${encodeURIComponent(ticker)}`);
  url.searchParams.set("interval", "1m");
  url.searchParams.set("range", "1d");
  url.searchParams.set("includePrePost", "true");

  const data = await fetchJson(url);
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(`Yahoo chart returned no result for ${ticker}`);

  const meta = result.meta || {};
  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  const close = quote.close || [];
  const latestIndex = findLatestValidPriceIndex(close);
  const price = latestIndex >= 0 ? Number(close[latestIndex]) : Number(meta.regularMarketPrice);
  const timestamp = latestIndex >= 0 ? timestamps[latestIndex] : meta.regularMarketTime;
  const session = detectYahooChartSession(timestamp, meta.currentTradingPeriod);
  const rawPrevClose = Number(
    session === "post-market" ? meta.regularMarketPrice : meta.chartPreviousClose ?? meta.previousClose
  );
  const noSessionTrade = !isValidMarketPrice(price);
  const prevClose = finiteOrNull(rawPrevClose);
  const activePrice = noSessionTrade ? prevClose : finiteOrNull(price);
  const change = activePrice === null || prevClose === null ? null : activePrice - prevClose;
  const changePercent = Number.isFinite(change) && prevClose ? (change / prevClose) * 100 : null;

  return {
    ticker,
    symbol: ticker,
    price: activePrice,
    regularPrice: finiteOrNull(Number(meta.regularMarketPrice)),
    prevClose: finiteOrNull(prevClose),
    change: finiteOrNull(change),
    changePercent: finiteOrNull(changePercent),
    open: finiteOrNull(Number(meta.regularMarketDayOpen)),
    high: finiteOrNull(Number(meta.regularMarketDayHigh)),
    low: finiteOrNull(Number(meta.regularMarketDayLow)),
    volume: finiteOrNull(Number(meta.regularMarketVolume)),
    turnover: null,
    session,
    status: String(meta.exchangeName || ""),
    timestamp: timestampToIso(timestamp),
    provider: "Yahoo Finance"
  };
}

function findLatestValidPriceIndex(values) {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (isValidMarketPrice(Number(values[index]))) return index;
  }

  return -1;
}

function detectYahooChartSession(timestamp, periods) {
  const time = Number(timestamp);
  if (!Number.isFinite(time) || !periods) return "unknown";

  for (const [session, period] of [
    ["pre-market", periods.pre],
    ["regular", periods.regular],
    ["post-market", periods.post]
  ]) {
    if (period && time >= Number(period.start) && time <= Number(period.end)) {
      return session;
    }
  }

  return "closed";
}

async function mapWithConcurrency(items, limit, task) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;

      try {
        results[currentIndex] = {
          status: "fulfilled",
          value: await task(items[currentIndex], currentIndex)
        };
      } catch (reason) {
        results[currentIndex] = { status: "rejected", reason };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function fetchEarningsCalendar() {
  const html = await fetchText(TECHMEME_EVENTS_URL);
  const $ = cheerio.load(html);
  const events = [];

  $("#events .ne a").each((_, element) => {
    const columns = $(element).children("div");
    const dateText = normalizeWhitespace($(columns[0]).text());
    const titleText = normalizeWhitespace($(columns[1]).text());
    const locationText = normalizeWhitespace($(columns[2]).text());
    const href = new URL($(element).attr("href") || "", TECHMEME_EVENTS_URL).toString();

    if (!/^Earnings:/i.test(titleText)) return;

    const yahooSymbols = extractYahooSymbolsFromTechmemeHref(href);
    const tickers = titleText
      .replace(/^Earnings:\s*/i, "")
      .split(",")
      .map((value) => normalizeWhitespace(value))
      .filter(Boolean);

    for (const [index, ticker] of tickers.entries()) {
      const sourceSymbol = yahooSymbols[index] || ticker;
      if (!isUsEarningsSymbol(ticker, sourceSymbol)) continue;

      const logoTicker = resolveEarningsLogoTicker(ticker, sourceSymbol);
      events.push({
        date: dateText,
        ticker,
        logoTicker,
        logoUrl: `https://logos.stocktwits-cdn.com/${encodeURIComponent(logoTicker)}.png`,
        title: titleText,
        location: locationText,
        url: href
      });
    }
  });

  return {
    source: "techmeme",
    sourceUrl: TECHMEME_EVENTS_URL,
    refreshedAt: new Date().toISOString(),
    events
  };
}

async function fetchJson(url) {
  const response = await fetchWithTimeout(url, {
    headers: {
      accept: "application/json,text/plain,*/*",
      "user-agent": "Mozilla/5.0 (compatible; us-stocks-hotspots-overview/0.1)"
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${response.url}`);
  }

  return response.json();
}

async function fetchText(url) {
  const response = await fetchWithTimeout(url, {
    headers: {
      accept: "text/html,*/*",
      "user-agent": "us-stocks-hotspots-overview/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${response.url}`);
  }

  return response.text();
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeTicker(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\.US$/i, "");
}

function decodeHtml(value) {
  return cheerio.load(`<span>${value}</span>`)("span").text();
}

function toPlainObject(value) {
  if (!value || typeof value !== "object") return {};
  if (typeof value.toJSON === "function") return value.toJSON();
  return { ...value };
}

function numberFromAny(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function isValidMarketPrice(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0;
}

function firstValidMarketPrice(...values) {
  for (const value of values) {
    const number = Number(value);
    if (isValidMarketPrice(number)) return number;
  }

  return null;
}

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

function nullableNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function timestampToIso(value) {
  if (typeof value === "string") {
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? new Date(millis).toISOString() : null;
  }

  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return new Date(timestamp * 1000).toISOString();
}

function timestampToMillis(value) {
  if (typeof value === "string") {
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? millis : 0;
  }

  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp * 1000 : 0;
}

function normalizeWhitespace(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function extractYahooSymbolsFromTechmemeHref(href) {
  const match = String(href).match(/finance\.yahoo\.com_(?:quote|quotes)_([^/]+?)\.htm/i);
  if (!match) return [];

  const symbolPart = decodeURIComponent(match[1]).replace(/-[^-]+$/, "");
  return symbolPart
    .split("_")
    .map((symbol) => normalizeWhitespace(symbol).toUpperCase())
    .filter(Boolean);
}

function resolveEarningsLogoTicker(displayTicker, sourceSymbol) {
  const candidates = [displayTicker, sourceSymbol]
    .map((value) => normalizeWhitespace(value).toUpperCase())
    .filter(Boolean);

  for (const candidate of candidates) {
    if (EARNINGS_LOGO_ALIASES.has(candidate)) {
      return EARNINGS_LOGO_ALIASES.get(candidate);
    }
  }

  return candidates[1] || candidates[0] || displayTicker;
}

function isUsEarningsSymbol(displayTicker, sourceSymbol) {
  const display = normalizeWhitespace(displayTicker).toUpperCase();
  const source = normalizeWhitespace(sourceSymbol).toUpperCase();

  if (NON_US_EARNINGS_NAMES.has(display)) return false;
  if (/^[A-Z0-9-]+\.[A-Z]{2,3}$/.test(source) && !source.endsWith(".US")) return false;
  return /^[A-Z][A-Z0-9.-]{0,9}$/.test(source);
}

function getLocalDateKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}
