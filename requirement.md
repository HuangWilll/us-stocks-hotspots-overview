# WSB美股热点总览需求说明

## 1. 背景与目标

本项目旨在建设一个面向美股热点追踪场景的前端数据看板。系统应聚合 WallStreetBets 热点标的、实时行情、美股三大指数及科技公司财报日历，帮助用户在单一页面中快速了解当日市场热点与关键事件。

## 1. Background and Objective

This project aims to build a frontend dashboard for tracking U.S. stock market hotspots. The system should aggregate WallStreetBets trending symbols, real-time quotes, the three major U.S. market indices, and technology earnings events, enabling users to review daily market hotspots and key events on a single page.

## 2. 数据接入要求

1. 系统应通过 ApeWisdom 接口获取 WallStreetBets 热点标的排名，并默认展示前 50 个标的。
   - 接口地址：`https://apewisdom.io/api/v1.0/filter/wallstreetbets`
2. 系统应通过 Stocktwits Logo 服务获取标的图标，并在热点行情列表中展示。
   - 地址格式：`https://logos.stocktwits-cdn.com/{ticker}.png`
3. 系统应优先通过 Longbridge OpenAPI 获取热点标的实时行情，行情范围应覆盖常规交易时段、盘前、盘后及夜盘。
4. 当 Longbridge 行情不可用时，系统应使用 Yahoo Finance Chart API 作为备用行情源。
5. 系统应通过 Longbridge OpenAPI 获取美股三大指数行情，包括道琼斯工业平均指数、纳斯达克综合指数及标普 500 指数；当单个指数返回盘中陈旧快照时，系统应自动使用 Yahoo Finance Chart API 作为该指数的备用数据源。
6. 系统应通过 Techmeme Events 页面解析包含 `Earnings` 关键字的事件，并提取相关标的及财报日期。
   - 页面地址：`https://techmeme.com/events`

## 2. Data Integration Requirements

1. The system shall retrieve WallStreetBets trending rankings from the ApeWisdom API and display the top 50 symbols by default.
   - API URL: `https://apewisdom.io/api/v1.0/filter/wallstreetbets`
2. The system shall retrieve symbol logos from the Stocktwits Logo service and display them in the hotspot quote table.
   - URL format: `https://logos.stocktwits-cdn.com/{ticker}.png`
3. The system shall prioritize Longbridge OpenAPI for real-time quotes, covering regular trading, pre-market, post-market, and overnight sessions.
4. When Longbridge quotes are unavailable, the system shall use Yahoo Finance Chart API as the fallback quote source.
5. The system shall retrieve the three major U.S. market indices from Longbridge OpenAPI, including the Dow Jones Industrial Average, Nasdaq Composite, and S&P 500. When an individual index returns a stale intraday snapshot, the system shall automatically use Yahoo Finance Chart API as the fallback source for that index.
6. The system shall parse events containing the `Earnings` keyword from Techmeme Events and extract related symbols and earnings dates.
   - Page URL: `https://techmeme.com/events`

## 3. 前端展示要求

1. 页面标题应展示为「WSB美股热点总览」，英文标识应展示为 `WSB US Market Hotspots`。
2. 页面应提供两个标签页：
   - 「热点行情」：展示热点标的及行情数据。
   - 「财报日历」：展示解析后的财报事件。
3. 美股三大指数应置于标签页上方展示，三个指数在同一行内等宽排列；移动端可自适应为单列展示。
4. 三大指数模块应仅展示指数名称、指数点位及涨跌幅，不展示涨跌值。
5. 行情颜色规范应为上涨红色、下跌绿色、持平灰色。
6. 「热点行情」表格应展示标的排名、标的名称、最新价格、涨跌幅、涨跌值、交易时段、提及数、赞同数及 24 小时前排名。
7. 「标的」列应提供搜索输入框，支持按股票代码或公司名称筛选。
8. 「涨跌幅」与「涨跌」列应支持三态排序：默认顺序、降序、升序。
9. 默认顺序应保持 ApeWisdom 返回的热点排名顺序。

## 3. Frontend Display Requirements

1. The page title shall be `WSB美股热点总览`, and the English label shall be `WSB US Market Hotspots`.
2. The page shall provide two tabs:
   - `Hotspot Quotes`: displays trending symbols and quote data.
   - `Earnings Calendar`: displays parsed earnings events.
3. The three major U.S. market indices shall be displayed above the tab navigation. The three index blocks shall share equal width on the same row, with responsive single-column layout on mobile devices.
4. The index module shall display only index name, index level, and percentage change. Absolute change value shall not be displayed.
5. Quote color rules shall use red for gains, green for losses, and gray for unchanged values.
6. The hotspot quote table shall display rank, symbol, latest price, percentage change, absolute change, trading session, mentions, upvotes, and 24-hour previous rank.
7. The `Symbol` column shall provide a search input that supports filtering by ticker or company name.
8. The `Change %` and `Change` columns shall support three-state sorting: default order, descending order, and ascending order.
9. The default order shall preserve the hotspot ranking order returned by ApeWisdom.

## 4. 刷新机制要求

1. 页面默认自动刷新频率应为 30 秒。
2. 页面应支持切换刷新频率为 1 分钟或 2 分钟。
3. 页面应支持用户手动触发刷新。
4. 系统应在当前刷新任务完成后再启动下一轮自动刷新，避免并发刷新导致数据状态不一致。
5. 美股三大指数、热点行情及财报日历应遵循同一页面刷新频率。

## 4. Refresh Requirements

1. The default automatic refresh interval shall be 30 seconds.
2. The page shall support changing the refresh interval to 1 minute or 2 minutes.
3. The page shall support manual refresh initiated by the user.
4. The system shall start the next automatic refresh only after the current refresh task is complete, preventing inconsistent data states caused by concurrent refreshes.
5. The major U.S. indices, hotspot quotes, and earnings calendar shall follow the same page refresh interval.

## 5. 异常处理要求

1. 当 Longbridge 热点行情不可用时，系统应自动回退至 Yahoo Finance Chart API。
2. 当美股三大指数接口不可用或单个指数行情陈旧时，系统应优先使用备用行情源；若备用行情源仍不可用，页面应展示明确的不可用提示，但不应阻断热点行情与财报日历刷新。
3. 当 Techmeme 解析失败且存在缓存结果时，系统应优先展示缓存数据并标识缓存状态。
4. 当外部数据源返回异常时，系统应在页面状态区域展示刷新失败信息。

## 5. Error Handling Requirements

1. When Longbridge hotspot quotes are unavailable, the system shall automatically fall back to Yahoo Finance Chart API.
2. When the major U.S. indices API is unavailable or an individual index quote is stale, the system shall prioritize the fallback quote source. If the fallback source is also unavailable, the page shall display a clear unavailable message and shall not block hotspot quote or earnings calendar refresh.
3. When Techmeme parsing fails and cached data is available, the system shall display cached data and indicate the cache status.
4. When an external data source returns an error, the system shall display the refresh failure information in the page status area.
