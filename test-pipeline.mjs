// test-pipeline.mjs — end-to-end check of the Longtail data layer (data.js)
// against the LIVE CoinGecko API and Solana mainnet RPC. No mocks, no
// fabricated data. Run: node test-pipeline.mjs (exit 0 = all checks pass).
import {
  cgGet,
  priceSol,
  priceTokens,
  fetchTrending,
  fetchSmallCaps,
  loadWallet,
  solanaRpc,
  summarizeWallet,
  RateLimitedError,
} from "./data.js";

// The free keyless tier is rate-limited per IP, and this VM shares an egress
// IP, so a 429 is transient: wait out the minute window and retry once.
async function withRetry(fn, label) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RateLimitedError) {
      console.log(`      (rate limited on ${label} — waiting 65s, retrying once)`);
      await new Promise((r) => setTimeout(r, 65000));
      return await fn();
    }
    throw e;
  }
}

const USER_WALLET = "Ef32KoJqTmJNpX81aWyRzEbtrCQy1HikAKTsPBeHy3B6";
const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const BASKET = [
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  BONK_MINT, // BONK
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkfaJJFKDno4pH3LcbUs", // RAY
];

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const ping = await cgGet("/ping");
check("CoinGecko ping", ping?.gecko_says?.includes("Moon"), JSON.stringify(ping));

const sol = await priceSol({});
check("SOL price", typeof sol?.usd === "number" && sol.usd > 0, `SOL $${sol?.usd} (${sol?.usd_24h_change?.toFixed(2)}% / 24h)`);

const mine = await loadWallet(USER_WALLET, {});
check("user wallet loads", mine.address === USER_WALLET, `SOL=${mine.sol}, tokens=${mine.tokens.length}, total=$${mine.totalUsd}`);
check("user wallet is empty (expected: fresh wallet)", mine.sol === 0 && mine.tokens.length === 0, summarizeWallet(mine));

const prices = await withRetry(() => priceTokens(BASKET, {}), "basket pricing");
const pricedCount = BASKET.filter((m) => prices[m]?.usd != null).length;
check("basket pricing (wSOL/USDC/USDT/BONK/JUP/RAY)", pricedCount === BASKET.length, `${pricedCount}/${BASKET.length} priced; BONK $${prices[BONK_MINT]?.usd}`);

const trending = await withRetry(() => fetchTrending({}), "trending");
check("trending list", trending.length > 0, `top: ${trending.slice(0, 3).map((t) => t.symbol).join(", ")}`);

const smallCaps = await withRetry(() => fetchSmallCaps({}), "small caps");
check(
  "small-cap Solana list (FDV > 0, ascending)",
  smallCaps.length > 0 && smallCaps.every((c) => c.fdv > 0),
  `smallest: ${smallCaps.slice(0, 3).map((c) => `${c.symbol} $${c.priceUsd} (FDV $${Math.round(c.fdv).toLocaleString()})`).join(" | ")}`
);
check(
  "small-cap list is ascending by FDV",
  smallCaps.every((c, i, a) => i === 0 || a[i - 1].fdv <= c.fdv),
  `${smallCaps.length} rows`
);

// Find a REAL token-rich wallet on-chain (largest BONK holder) and run the
// full holdings pipeline on it — proves the table renders with live data.
const largest = await solanaRpc("getTokenLargestAccounts", [BONK_MINT]);
const topAccount = largest.value?.[0]?.address;
check("largest BONK holder found on-chain", !!topAccount, topAccount ?? "");
let richOwner = null;
if (topAccount) {
  const info = await solanaRpc("getAccountInfo", [topAccount, { encoding: "jsonParsed" }]);
  richOwner = info.value?.data?.parsed?.info?.owner ?? null;
}
check("holder owner resolved", !!richOwner, richOwner ?? "");
if (richOwner) {
  const rich = await withRetry(() => loadWallet(richOwner, {}), "rich wallet load");
  check("rich wallet loads with tokens", rich.tokens.length > 0, `${rich.tokens.length} tokens, total $${rich.totalUsd.toFixed(2)}`);
  const top3 = [...rich.tokens].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1)).slice(0, 3);
  for (const t of top3) {
    console.log(`      holding: ${t.symbol || t.mint.slice(0, 4)}… bal=${t.balance} price=${t.priceUsd ?? "unpriced"} value=${t.valueUsd?.toFixed(2) ?? "—"}`);
  }
  console.log(`      summary: ${summarizeWallet(rich)}`);
}

console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
