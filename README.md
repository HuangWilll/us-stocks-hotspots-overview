# WSB美股热点总览

## 项目概述

本项目为本地部署的美股热点数据看板，用于展示 WallStreetBets 热点标的、实时行情、美股三大指数及科技公司财报日历。系统通过服务端聚合外部数据源，并在前端提供自动刷新、手动刷新、标的筛选及行情排序能力。

## Project Overview

This project is a locally deployed U.S. market hotspot dashboard. It displays WallStreetBets trending symbols, real-time quotes, the three major U.S. market indices, and a technology earnings calendar. The server aggregates external data sources, while the frontend provides automatic refresh, manual refresh, symbol filtering, and quote sorting.

## 功能范围

- 从 ApeWisdom WallStreetBets 接口获取热点标的 Top 50。
- 通过 Longbridge 获取热点标的实时行情，并默认启用美股夜盘行情配置。
- 当 Longbridge 行情不可用时，使用 Yahoo Finance Chart 接口作为备用数据源。
- 通过 Longbridge 获取道琼斯工业平均指数、纳斯达克综合指数及标普 500 指数行情；当单个指数行情出现盘中陈旧快照时，自动使用 Yahoo Finance Chart 接口补充；页面仅展示指数点位及涨跌幅。
- 通过 Stocktwits Logo 服务展示标的图标。
- 从 Techmeme `All Tech Events` 中解析 `Earnings` 事件并生成财报日历。
- 提供「热点行情」与「财报日历」两个标签页。
- 支持 30 秒、1 分钟、2 分钟自动刷新频率，并支持手动刷新。
- 支持热点标的按代码或公司名称筛选。
- 支持「涨跌幅」和「涨跌」列三态排序：默认、降序、升序。

## Feature Scope

- Retrieves the top 50 WallStreetBets trending symbols from ApeWisdom.
- Retrieves real-time quotes from Longbridge with U.S. overnight trading enabled by default.
- Falls back to Yahoo Finance Chart data when Longbridge quotes are unavailable.
- Retrieves the Dow Jones Industrial Average, Nasdaq Composite, and S&P 500 indices from Longbridge. If an individual index returns a stale intraday snapshot, Yahoo Finance Chart is used as a fallback. The UI displays only index level and percentage change.
- Displays symbol logos through the Stocktwits Logo service.
- Parses `Earnings` events from Techmeme `All Tech Events` and generates an earnings calendar.
- Provides two tabs: `Hotspot Quotes` and `Earnings Calendar`.
- Supports automatic refresh intervals of 30 seconds, 1 minute, and 2 minutes, as well as manual refresh.
- Supports symbol filtering by ticker or company name.
- Supports three-state sorting for the `Change %` and `Change` columns: default, descending, and ascending.

## 数据源

| 数据类别 | 数据源 | 用途 |
| --- | --- | --- |
| 热点标的 | `https://apewisdom.io/api/v1.0/filter/wallstreetbets` | 获取 WallStreetBets 热点排名 |
| 实时行情 | Longbridge OpenAPI | 获取热点标的行情及美股三大指数行情 |
| 备用行情 | Yahoo Finance Chart API | Longbridge 不可用或指数行情陈旧时作为备用行情源 |
| 标的图标 | `https://logos.stocktwits-cdn.com/{ticker}.png` | 展示股票或 ETF 图标 |
| 财报日历 | `https://techmeme.com/events` | 解析科技公司 Earnings 事件 |

## Data Sources

| Category | Source | Purpose |
| --- | --- | --- |
| Trending symbols | `https://apewisdom.io/api/v1.0/filter/wallstreetbets` | Retrieves WallStreetBets trending rankings |
| Real-time quotes | Longbridge OpenAPI | Retrieves quotes for hotspot symbols and major U.S. indices |
| Quote fallback | Yahoo Finance Chart API | Provides fallback quotes when Longbridge is unavailable or index quotes are stale |
| Symbol logos | `https://logos.stocktwits-cdn.com/{ticker}.png` | Displays stock or ETF logos |
| Earnings calendar | `https://techmeme.com/events` | Parses technology earnings events |

## 本地启动

```bash
npm install
npm start
```

服务启动后访问：

```text
http://localhost:5173
```

## Local Startup

```bash
npm install
npm start
```

After the service starts, open:

```text
http://localhost:5173
```

## Longbridge 环境变量

本地运行前需配置以下环境变量：

```bash
LONGBRIDGE_APP_KEY
LONGBRIDGE_APP_SECRET
LONGBRIDGE_ACCESS_TOKEN
```

服务启动时会默认设置以下配置，以支持美股夜盘行情：

```bash
LONGBRIDGE_ENABLE_OVERNIGHT=true
```

## Longbridge Environment Variables

The following environment variables must be configured before running the service locally:

```bash
LONGBRIDGE_APP_KEY
LONGBRIDGE_APP_SECRET
LONGBRIDGE_ACCESS_TOKEN
```

The service sets the following configuration by default to enable U.S. overnight trading quotes:

```bash
LONGBRIDGE_ENABLE_OVERNIGHT=true
```
