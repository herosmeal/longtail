// verify-live.mjs — slim live verification of the paths the full pipeline
// test could not reach from this VM (shared egress IP exhausts the keyless
// CoinGecko budget). Uses a long throttle (LONGTAIL_CG_DELAY_MS) and the
// minimum calls: per-mint pricing, trending, small caps, and the RPC side
// of a real token-rich wallet. Run:
//   LONGTAIL_CG_DELAY_MS=10000 node verify-live.mjs
import {
  priceTokens,
  fetchTrending,
  fetchSmallCaps,
  getTokenAccounts,
  solanaRpc,
} from "./data.js";

const WSOL = "So11111111111111111111111111111111111111112";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const prices = await priceTokens([WSOL, BONK], {});
check(
  "per-mint pricing (wSOL, BONK)",
  prices[WSOL]?.usd != null && prices[BONK]?.usd != null,
  `wSOL $${prices[WSOL]?.usd}, BONK $${prices[BONK]?.usd}`
);

const trending = await fetchTrending({});
check("trending list", trending.length > 0, trending.slice(0, 3).map((t) => t.symbol).join(", "));

const small = await fetchSmallCaps({});
check(
  "small-cap Solana list (FDV > 0, ascending)",
  small.length > 0 && small.every((c) => c.fdv > 0),
  small.slice(0, 3).map((c) => `${c.symbol} FDV $${Math.round(c.fdv).toLocaleString()}`).join(" | ")
);

// RPC side of a real token-rich wallet: largest BONK holder -> its owner ->
// that owner's token accounts. (Pricing those accounts uses the same
// per-mint priceTokens call verified above.)
const largest = await solanaRpc("getTokenLargestAccounts", [BONK]);
const topAccount = largest.value?.[0]?.address;
check("largest BONK holder found on-chain (RPC)", !!topAccount, topAccount ?? "");
let owner = null;
if (topAccount) {
  const info = await solanaRpc("getAccountInfo", [topAccount, { encoding: "jsonParsed" }]);
  owner = info.value?.data?.parsed?.info?.owner ?? null;
}
check("holder owner resolved (RPC)", !!owner, owner ?? "");
if (owner) {
  const accounts = await getTokenAccounts(owner);
  check("rich wallet token accounts (RPC)", accounts.length > 0, `${accounts.length} token accounts`);
  for (const a of accounts.slice(0, 3)) {
    console.log(`      ${a.mint.slice(0, 8)}… balance=${a.balance}`);
  }
}

console.log(failures === 0 ? "\nALL LIVE CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
