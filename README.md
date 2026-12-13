# Longtail — Solana Wallet Companion

**Track:** Consumer Apps · **Hackathon:** Long Tail (CoinGecko API × Superteam), Dec 1–15, 2026

Paste any Solana wallet address and see what it holds, priced live with
CoinGecko long-tail token data — in plain language, no jargon. A second tab
discovers trending tokens and the smallest Solana tokens by fully diluted
valuation (the long tail). Read-only: the app only reads public on-chain
balances for an address you paste. It never asks for a private key or seed
phrase, and it never sends a transaction.

Built Dec 11, 2026, inside the hackathon build window. No build step, no
dependencies, no server code — a static page plus two ES modules.

**Live demo:** https://herosmeal.github.io/longtail/ ·
**Demo video (2:06):** https://youtu.be/uddraFjBtrI

## Run it

```bash
# from this folder
python3 -m http.server 8123
# open http://localhost:8123/
```

Any static host works (GitHub Pages, Vercel, Netlify). Opening `index.html`
directly from disk also works in most browsers, but a local server is the
reliable way to run it. On load it looks up the default wallet (the
builder's public address) so the page demonstrates itself immediately.

## What it does

- **Holdings** — paste a Solana address (or press “Use my wallet”): total
  portfolio value, SOL balance and value, SPL token list with balance, live
  price, 24h change and value, plus a plain-language summary (“This wallet
  is worth $X in total. Biggest 24h mover: …”). Tokens CoinGecko has no
  price for are shown as “No price” — their value is never guessed. A
  “Try a demo wallet” button loads a public whale wallet (BONK's largest
  holder) for first-time visitors, and `?wallet=<address>` deep links are
  supported.
- **Discover** — trending tokens right now, and the smallest Solana-ecosystem
  tokens by fully diluted valuation (FDV), smallest first, limited to tokens
  traded in the last 24h so the list is small but alive. Each row links to
  its CoinGecko page.
- **Honest states** — loading, empty wallet (“This wallet holds 0 SOL and
  no SPL tokens”), rate-limit and network errors are all shown in plain
  language with what to do next.

## Screenshots

![Paste any Solana wallet address](screenshot-app.png)

![Demo wallet holdings, verified live on-chain](screenshot-holdings.png)

![Discover — trending now](screenshot-trending.png)

![The long tail — smallest Solana tokens by FDV](screenshot-smallcap.png)

## How CoinGecko API is used

CoinGecko data is the core of the product: every price on the page comes
from CoinGecko, and nothing is priced any other way.

| Endpoint | Used for |
| --- | --- |
| `GET /simple/token_price/solana` | Live USD price + 24h change (+ market cap where available) for each SPL token mint in the wallet |
| `GET /simple/price?ids=solana` | SOL price + 24h change |
| `GET /coins/solana/contract/{mint}` | Best-effort symbol/name for the largest holdings (falls back to the mint address) |
| `GET /search/trending` | Trending tokens in Discover |
| `GET /coins/markets?category=solana-ecosystem&order=market_cap_asc` | Smallest Solana tokens in Discover (filtered and ranked by FDV, see below) |

Free-tier facts verified live while building (Dec 11, 2026):

- No API key is needed for the endpoints above; the app runs keyless by
  default. With a key set in `config.js` it switches to the Pro API host
  (`pro-api.coingecko.com`, `x-cg-pro-api-key`) with higher limits.
- **Keyless `/simple/token_price/solana` accepts only 1 contract address
  per request** (error 10012). The app therefore prices one mint per call
  without a key and batches (50/call) with a key.
- The keyless tier is rate-limited per IP (HTTP 429). The app spaces
  keyless calls ~400ms apart, prices the largest balances first, and is
  fault-tolerant: if the budget runs out mid-load, prices already
  collected are kept and the rest are flagged with a “wait a minute and
  reload” note instead of losing every price. (On a heavily shared egress
  IP the budget can be exhausted by other traffic; a key removes this.)
- The **onchain** endpoints (`/onchain/...`, the 51M+ token universe)
  return 401 without a key, so the app does not call them. Once the
  complimentary Analyst key arrives (claim form due Dec 12, 23:59 UTC),
  those endpoints can price tokens the public price endpoint does not list
  — that is the planned follow-up, not something pretended to exist now.
- `market_cap` is 0 for the many long-tail tokens whose circulating supply
  CoinGecko does not track, so the small-cap list is ranked by **fully
  diluted valuation (FDV)** and labelled FDV everywhere — never presented
  as market cap.

Market data is attributed wherever it is shown (“Market data by
CoinGecko”, with a link) and each Discover row links to its CoinGecko page.

## How Solana is used

All balances come from Solana mainnet through public JSON-RPC endpoints
(no key), read-only:

| Method | Used for |
| --- | --- |
| `getTokenAccountsByOwner` (jsonParsed, Token program + Token-2022) | Every SPL token account the wallet owns, with mint and balance |
| `getBalance` | Native SOL balance |

The app never connects a wallet, never asks for a signature, and never
sends a transaction — it only reads public data for a public address. The
public RPC is rate-limited per IP, can return 429 in bursts, and blocks
some cloud egress IPs (403); reads are retried briefly, then fail over to
a second public no-key endpoint (`https://solana-rpc.publicnode.com`).
Endpoints are listed in `SOLANA_RPC_URLS` in `data.js` — for heavier use,
put a dedicated free-tier RPC endpoint (e.g. Helius) first.

## Configuration

`config.js` holds the only setting:

```js
window.LONGTAIL_CONFIG = { apiKey: "" };
```

Leave it empty for the free keyless path. To use a CoinGecko API key
(e.g. the Long Tail complimentary Analyst key), put it there — never
commit a real key; `.env.example` documents the variable name. The app
never sends the key anywhere except to CoinGecko.

## Tests

```bash
node test-pipeline.mjs   # live end-to-end: CoinGecko + Solana mainnet
node verify-live.mjs     # slim live check (fewer calls, long throttle)
node test-parse.mjs      # parser unit test, no network
```

`test-pipeline.mjs` checks ping, SOL price, the builder wallet loading
empty (0 SOL, 0 tokens — that wallet is genuinely empty), basket pricing
(wSOL/USDC/USDT/BONK/JUP/RAY), trending, small caps, and a full holdings
load on a real token-rich wallet found on-chain. `test-parse.mjs` checks
the token-account parser against the response structure documented at
solana.com/docs/rpc/http/gettokenaccountsbyowner.

Known verification limits (from this sandbox, Dec 11): the keyless
CoinGecko budget on this VM's shared egress IP is nearly exhausted, so the
full pipeline test can hit 429 mid-run — the slim check
(`LONGTAIL_CG_DELAY_MS=10000 node verify-live.mjs`) passes cleanly and
each endpoint was verified live individually. `getTokenLargestAccounts`
is per-method rate-limited on this IP (“Too many requests for a specific
RPC call”), so the token-rich-wallet load is verified in parts (live
`getTokenAccountsByOwner` with correct params, live per-mint pricing,
parser unit test against the documented response shape) rather than in one
run. On a normal network none of these limits apply; an API key removes
the CoinGecko ones entirely.

## Submission checklist (for the parent)

- [x] Public GitHub repo — https://github.com/herosmeal/longtail (README + `.env.example` included, no keys in the repo)
- [x] Live demo link — https://herosmeal.github.io/longtail/
- [x] Demo video, 2:06 (YouTube, unlisted, viewable by anyone with the link) — https://youtu.be/uddraFjBtrI
- [x] 4 screenshots in the README (see Screenshots above)
- [ ] Team X username: **@HEROSMEAL**
- [x] CoinGecko Analyst access form — submitted Dec 11; key arrived Dec 11, 19:36 to herosmeal@gmail.com, valid until Dec 31 (never committed to the repo)
- [ ] Submit on Superteam Earn before **Dec 15, 23:59 UTC** (Beijing Dec 16, ~08:00); results Dec 22
- [ ] Prizes (Consumer Apps): 1st $3,000 USDC + 1-yr Lite plan · 2nd $2,000 + Lite · 3rd $1,250 + Lite · 4th/5th 1-yr Analyst plan

## Files

- `index.html` — page shell
- `styles.css` — Apple-style UI (system font, light/dark aware)
- `app.js` — UI logic (imports `data.js`)
- `data.js` — data layer: Solana RPC + CoinGecko, works in browser and Node
- `config.js` — optional API key (empty by default)
- `.env.example` — documented key variable, no real key
- `test-pipeline.mjs`, `verify-live.mjs`, `test-parse.mjs` — tests (see above)
