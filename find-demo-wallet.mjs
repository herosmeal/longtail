// find-demo-wallet.mjs — pick a funded public wallet to demo Longtail with.
//
// The builder's own wallet (Ef32KoJqTmJNpX81aWyRzEbtrCQy1HikAKTsPBeHy3B6) is
// empty (0 SOL, 0 tokens, verified Dec 11), so a demo recorded against it
// shows only the empty state. This script resolves a real token-rich wallet
// live on-chain — the owner of the largest BONK token account — and prints
// its address plus a holdings summary, so the demo video can paste it in.
//
// Read-only, public data only. Run: node find-demo-wallet.mjs
// (Needs normal network access to api.mainnet-beta.solana.com and
// api.coingecko.com; on the shared sandbox egress IP either may 429 —
// wait a minute and retry. No API key needed.)
import { solanaRpc, loadWallet, summarizeWallet } from "./data.js";

const BONK_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const largest = await solanaRpc("getTokenLargestAccounts", [BONK_MINT]);
const topAccount = largest.value?.[0]?.address;
if (!topAccount) {
  console.log("No largest BONK account found — RPC may be rate-limited, retry later.");
  process.exit(1);
}
const info = await solanaRpc("getAccountInfo", [topAccount, { encoding: "jsonParsed" }]);
const owner = info.value?.data?.parsed?.info?.owner ?? null;
if (!owner) {
  console.log(`Largest BONK account: ${topAccount} (owner could not be resolved, retry later)`);
  process.exit(1);
}

const wallet = await loadWallet(owner, {});
console.log(`DEMO_ADDRESS=${owner}`);
console.log(`SOL=${wallet.sol} tokens=${wallet.tokens.length} totalUsd=$${wallet.totalUsd.toFixed(2)}`);
console.log(`summary: ${summarizeWallet(wallet)}`);
for (const t of [...wallet.tokens].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1)).slice(0, 5)) {
  console.log(`  holding: ${t.symbol || t.mint.slice(0, 4)} bal=${t.balance} price=${t.priceUsd ?? "unpriced"} value=${t.valueUsd?.toFixed(2) ?? "—"}`);
}
console.log("\nTo use it as the demo default, set DEFAULT_ADDRESS in app.js to the address above.");
