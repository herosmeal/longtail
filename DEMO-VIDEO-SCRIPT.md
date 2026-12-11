# Longtail — 3-minute demo video script (draft, Dec 11)

For the Long Tail hackathon submission (Consumer Apps track). Video must be
≤ 3 minutes, viewable by anyone with the link (YouTube / Loom / X).
Narration in simple English; stage directions in Chinese.

## Before recording

1. Demo wallet address: the builder's own wallet is empty, so do NOT record
   against it. Run `node find-demo-wallet.mjs` first — it prints a funded
   public wallet address (`DEMO_ADDRESS=...`) resolved live on-chain
   (largest BONK holder's owner) plus its holdings summary. Paste that
   address in the app for the Holdings part.
2. Use the live demo link (deployed site), not localhost, so the URL bar
   shows the real link. Check `config.js` has no API key in it before
   recording (key must never appear on screen or in the repo).
3. Record at 1080p, browser zoom 100%, light mode (Apple-style UI reads
   best on video). Keep the mouse still while pages load.

## Script (timed, ~2:50 total)

### 0:00–0:20 — Intro (show the landing page)
> "This is Longtail, a Solana wallet companion built for the Long Tail
> hackathon. Paste any Solana wallet address, and it shows what that wallet
> holds — priced live with CoinGecko long-tail token data, in plain
> language. It never connects a wallet, never asks for a signature, and
> never sends a transaction."

### 0:20–1:40 — Holdings (paste the demo address, press Load wallet)
- Show the total portfolio value, SOL balance and value.
- Scroll the token table: balance, live price, 24h change, value per token.
- Point at the plain-language summary line ("This wallet is worth $X…
  Biggest 24h mover: …").
- If a token shows "No price", say it out loud:
> "Tokens CoinGecko has no price for are shown as 'No price' — their value
> is never guessed."
- Mention the source line: "Market data by CoinGecko".

### 1:40–2:30 — Discover tab
- Trending tokens right now (each row links to its CoinGecko page).
- Smallest Solana-ecosystem tokens by fully diluted valuation, smallest
  first — say why FDV, not market cap:
> "Many long-tail tokens have no circulating-supply data, so we rank by
> fully diluted valuation and label it FDV everywhere — never presented
> as market cap."

### 2:30–2:50 — Close (back to Holdings, show the empty-wallet state briefly)
- Paste the builder's own (empty) address once to show the honest empty
  state: "This wallet holds 0 SOL and no SPL tokens."
- Close:
> "Longtail — read-only, no keys, no signatures. Built with CoinGecko
> and Solana mainnet data. Links are in the description."

## Submission checklist (deadline Dec 15, 23:59 UTC = Beijing Dec 16, 07:59)

- [ ] Public GitHub repo from `~/workspace/longtail/` — verify `config.js`
      `apiKey` is empty before pushing; README + `.env.example` included.
- [ ] Live demo link (GitHub Pages / Vercel / Netlify).
- [ ] This video (≤ 3 min, public link) + 2–4 screenshots or GIFs in README.
- [ ] Team X username: **@HEROSMEAL**.
- [ ] Submit on Superteam Earn: https://superteam.fun/earn/t/tan-adequate-14
      (profile) — submission closes Dec 15, 23:59 UTC; results Dec 22.
- [ ] Prizes, Consumer Apps: 1st $3,000 USDC + 1-yr Lite · 2nd $2,000 +
      Lite · 3rd $1,250 + Lite · 4th/5th 1-yr Analyst plan.
- CoinGecko Analyst key: arrived Dec 11, 19:36 to herosmeal@gmail.com,
  valid until Dec 31. Optional — raises rate limits and unlocks onchain
  endpoints. Never paste it into code, the repo, or chat; if used, it goes
  in `config.js` locally only.
