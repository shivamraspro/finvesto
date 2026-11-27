# finvesto

See your Zerodha holdings against target weights, plan a rebalance in whole shares, and hand the orders to Kite to confirm.

- **Live, stateless.** Holdings and cash are read from Kite on every load. The Kite session lives in an encrypted cookie that expires at 06:00 IST, when Kite resets all sessions anyway. There is no database.
- **Your targets in a file.** `portfolio.yaml` maps each Kite user ID to a target portfolio. Only those users can log in, and each sees only their own portfolio. Holdings outside the portfolio are shown but ignored.
- **Rebalance planner.** Two modes:
  - *Full* buys and sells to bring every stock as close to target as whole shares allow.
  - *Buy only* invests new money without selling.

  The planner can also skip tiny trades and holds back a cash buffer for charges. The algorithm lives in [shared/utils/rebalance.ts](shared/utils/rebalance.ts).
- **Execution via Kite basket.** Orders go to Kite's own basket screen, where you confirm them. Sells go first. Buys are then recalculated from the actual sale proceeds, capped at the cash available in Kite. Orders are tagged `fv<run><s|b>`, so progress is rebuilt from Kite's order book.

## Setup

1. **Kite app.** Create a free *Personal* app at [developers.kite.trade](https://developers.kite.trade).
   - Redirect URL: `http://127.0.0.1:3000/api/auth/callback` for local use, or `https://<your-domain>/api/auth/callback` when deployed. Use one app per URL.
   - Add each family member's client ID to the app.
   - App icon: upload `branding/finvesto-kite-icon.webp`.
2. **Config.**
   ```sh
   cp .env.example .env                       # fill in the API key and secret; set NUXT_APP_SECRET
   cp portfolio.example.yaml portfolio.yaml   # your user ID and targets (must sum to 100)
   pnpm install
   pnpm dev                                   # http://127.0.0.1:3000
   ```
3. **Checks.** `pnpm test` runs unit tests for the planner, holdings join, tags and IST time helpers. `pnpm typecheck` checks types.

## Deploy

On any host with Docker and a public domain pointing at it:

```sh
# .env must also set FINVESTO_DOMAIN; portfolio.yaml sits next to compose.yaml
docker compose up -d --build
```

Caddy handles HTTPS. The basket flow doesn't need a static IP. Placing orders directly through Kite's API (planned v1.1) will: Kite has required a registered static IP for API order placement since 1 Apr 2026. A small India-region VPS with a static IP keeps that option open.

## How a run works

1. **Review & execute** freezes the plan into a run, saved in `localStorage` so it survives the trip to Kite.
2. **Open sells in Kite** validates the orders on the server and posts them to `kite.zerodha.com/connect/basket` (at most 10 per basket). You confirm in Kite.
3. Kite redirects back to `/api/auth/callback`. finvesto checks that the account that placed the orders is the logged-in user, then polls the order book until the sells settle.
4. **Continue** recalculates buys: money added + sale proceeds, capped by cash in Kite. Then repeat step 2 for buys.

> Kite places basket orders in whichever account is logged in on kite.zerodha.com in that browser. finvesto warns before sending and flags a mismatch on return.

## Not yet verified against live Kite

These rest on documentation or forum posts. Check them with a 1-share order during market hours before relying on the app:

- Basket MARKET orders are accepted without `market_protection`. If not, set `NUXT_BASKET_ORDER_TYPE=LIMIT`, which prices orders at LTP ± `NUXT_LIMIT_BUFFER_PCT`, rounded to tick size.
- Order tags (≤ 8 chars) come back intact in `GET /orders`.
- The basket return lands on the redirect URL with `status` and `request_token`.
- The basket limit is 10 orders.
- `/instruments/NSE` (previous close for stocks you don't hold) is available on the Personal plan. If not, use the manual price override in the table.
- Sellable quantity is computed as `quantity + t1_quantity − used_quantity`. Check this after an intraday sell.
- How much same-day sale credit Kite includes in `margins.equity.net`.

For local testing without Kite, `NUXT_KITE_API_ROOT` points the SDK at a mock API.
