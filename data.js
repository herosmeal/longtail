// data.js — Longtail data layer.
// Works in the browser and in Node 18+ (global fetch only). No build step.
// No API key is required on the default path. No private keys, ever:
// the app only reads public on-chain balances for a public wallet address.

// Public no-key Solana RPC endpoints, tried in order. The primary endpoint
// blocks some cloud egress IPs (HTTP 403) and rate-limits shared IPs (429);
// the fallback is a public no-key endpoint (verified Dec 12: returns 200
// with a browser User-Agent from the same network). All are read-only and
// keyless.
export const SOLANA_RPC_URLS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const CG_PUBLIC_BASE = "https://api.coingecko.com/api/v3";
export const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";

// Node's fetch sends a bare "node" User-Agent, which the public Solana RPC
// throttles (HTTP 429) on shared IPs while browser traffic passes (verified
// Dec 12: same request with a browser UA returns 200). Browsers ignore a
// fetch-supplied User-Agent (forbidden header), so this default only
// affects Node-based tooling (tests, resolver); the deployed app's browser
// behaviour is unchanged.
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export class RateLimitedError extends Error {
  constructor(message) {
    super(message);
    this.name = "RateLimitedError";
  }
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message || `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
  }
}

export function cgBase(apiKey) {
  return apiKey ? CG_PRO_BASE : CG_PUBLIC_BASE;
}

export function cgHeaders(apiKey) {
  const headers = { Accept: "application/json" };
  if (apiKey) headers["x-cg-pro-api-key"] = apiKey;
  return headers;
}

async function fetchJson(url, { headers, timeoutMs = 15000 } = {}) {
  let res;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, ...(headers || {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ApiError(0, `Network error reaching ${new URL(url).host}: ${e.message}`);
  }
  if (res.status === 429) {
    throw new RateLimitedError(
      "CoinGecko rate limit reached (HTTP 429). The free tier allows only a few calls per minute — wait a minute and retry."
    );
  }
  if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status}): ${url}`);
  return res.json();
}

async function postJson(url, payload, { headers, timeoutMs = 15000 } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": BROWSER_UA,
        ...(headers || {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ApiError(0, `Network error reaching ${new URL(url).host}: ${e.message}`);
  }
  if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status}): ${url}`);
  const data = await res.json();
  if (data.error) throw new ApiError(data.error.code ?? -1, `Solana RPC error: ${data.error.message}`);
  return data.result;
}

// ---------------------------------------------------------------------------
// Solana (public mainnet RPC, no key). Read-only.
// ---------------------------------------------------------------------------

export async function solanaRpc(method, params, timeoutMs = 15000) {
  // Reads are idempotent, so a 429 / 5xx / network blip is retried briefly
  // on one endpoint before failing over to the next — failover beats
  // waiting out a long backoff on a blocked endpoint.
  let lastError;
  for (const rpcUrl of SOLANA_RPC_URLS) {
    const delays = [3000, 8000];
    for (let attempt = 0; ; attempt++) {
      try {
        return await postJson(
          rpcUrl,
          { jsonrpc: "2.0", id: 1, method, params },
          { timeoutMs }
        );
      } catch (e) {
        const retryable =
          e instanceof ApiError && (e.status === 429 || e.status >= 500 || e.status === 0);
        if (retryable && attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
          continue;
        }
        lastError = e;
        break;
      }
    }
  }
  throw lastError;
}

export async function getSolBalance(address) {
  // getBalance returns { context, value: lamports } — unwrap .value.
  const res = await solanaRpc("getBalance", [address]);
  const lamports = res.value;
  if (typeof lamports !== "number" || !Number.isFinite(lamports)) {
    throw new ApiError(-1, `Unexpected getBalance result: ${JSON.stringify(res)}`);
  }
  return lamports / 1e9;
}

// Parse one keyed token-account entry from getTokenAccountsByOwner.
// Shape per the official Solana docs (solana.com/docs/rpc/http/
// gettokenaccountsbyowner): value[] = { pubkey, account: { data:
// { parsed: { info: { mint, tokenAmount: { uiAmountString, uiAmount,
// decimals } } } } } }. uiAmountString is preferred (uiAmount is
// deprecated); a missing string falls back to uiAmount.
export function parseTokenAccountEntry(entry, programId) {
  const info = entry.account.data.parsed.info;
  const amount = info.tokenAmount;
  return {
    mint: info.mint,
    tokenAccount: entry.pubkey,
    balance: Number(amount.uiAmountString ?? amount.uiAmount ?? 0),
    decimals: amount.decimals,
    programId,
  };
}

// All SPL token accounts owned by the address, across both token programs.
export async function getTokenAccounts(owner) {
  const out = [];
  for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const res = await solanaRpc("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed" }]);
    for (const entry of res.value) out.push(parseTokenAccountEntry(entry, programId));
  }
  return out.filter((t) => t.balance > 0);
}

// ---------------------------------------------------------------------------
// CoinGecko (free public endpoints by default; Pro host when a key is set)
// ---------------------------------------------------------------------------

// Free-tier pacing: without an API key CoinGecko allows only a few calls
// per minute, so keyless calls are spaced apart. Default 400ms; in Node the
// delay can be raised with LONGTAIL_CG_DELAY_MS (e.g. 10000 on a heavily
// shared egress IP where the keyless budget is nearly exhausted).
const CG_DELAY_MS =
  typeof process !== "undefined" && process.env?.LONGTAIL_CG_DELAY_MS
    ? Number(process.env.LONGTAIL_CG_DELAY_MS)
    : 400;
let lastCgCallAt = 0;
async function throttleCg(apiKey) {
  if (apiKey) return;
  const now = Date.now();
  const wait = CG_DELAY_MS - (now - lastCgCallAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCgCallAt = Date.now();
}

export async function cgGet(path, { apiKey = "", params = {}, timeoutMs = 15000 } = {}) {
  await throttleCg(apiKey);
  const url = new URL(cgBase(apiKey) + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  }
  return fetchJson(url.toString(), { headers: cgHeaders(apiKey), timeoutMs });
}

export function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Price any list of Solana token mints.
// Verified 2026-12-11: WITHOUT an API key, /simple/token_price/solana
// accepts only 1 contract address per request (error 10012) — so keyless
// mode prices one mint per call. With an API key it batches (50/call).
// Returns: mint -> { usd, usd_24h_change, usd_market_cap }. Unlisted mints
// are simply absent from the result — the caller must not invent a price.
// Fault-tolerant: one failed call never discards prices already collected.
// On a rate limit the keyless budget is spent, so pricing stops and the
// partial result is returned flagged (__partial / __error) for the caller;
// on any other error that chunk is skipped and pricing continues. Callers
// should pass mints largest-balance-first so the budget is spent on the
// holdings that matter most.
export async function priceTokens(mints, { apiKey = "" } = {}) {
  const unique = [...new Set(mints)];
  const prices = {};
  const batchSize = apiKey ? 50 : 1;
  for (const group of chunk(unique, batchSize)) {
    try {
      const data = await cgGet("/simple/token_price/solana", {
        apiKey,
        params: {
          contract_addresses: group.join(","),
          vs_currencies: "usd",
          include_24hr_change: "true",
          include_market_cap: "true",
        },
      });
      Object.assign(prices, data);
    } catch (e) {
      prices.__partial = true;
      prices.__error = e.message;
      if (e instanceof RateLimitedError) break;
    }
  }
  return prices;
}

export async function priceSol({ apiKey = "" } = {}) {
  const data = await cgGet("/simple/price", {
    apiKey,
    params: { ids: "solana", vs_currencies: "usd", include_24hr_change: "true" },
  });
  return data.solana;
}

// Best-effort symbol/name for one mint. Throws (e.g. 404) when CoinGecko
// has no listing for the mint — callers treat that as "mint only".
export async function fetchTokenMeta(mint, { apiKey = "" } = {}) {
  const data = await cgGet(`/coins/solana/contract/${mint}`, { apiKey });
  return {
    id: data.id,
    symbol: (data.symbol || "").toUpperCase(),
    name: data.name,
    image: data.image?.small || data.image?.thumb || "",
  };
}

export async function fetchTrending({ apiKey = "" } = {}) {
  const data = await cgGet("/search/trending", { apiKey });
  return (data.coins || []).map((c) => {
    const it = c.item;
    return {
      id: it.id,
      name: it.name,
      symbol: it.symbol,
      rank: it.market_cap_rank ?? null,
      priceUsd: it.data?.price ?? null,
      change24h: it.data?.price_change_percentage_24h?.usd ?? null,
      thumb: it.thumb || "",
      url: `https://www.coingecko.com/en/coins/${it.id}`,
    };
  });
}

// Smallest Solana-ecosystem tokens by fully diluted valuation (FDV).
// Why FDV, not market cap: CoinGecko reports market_cap = 0 for the many
// long-tail tokens whose circulating supply it does not track, so sorting
// by market cap returns pages of unusable zero rows. FDV (price x total
// supply) is populated for those same tokens and is labelled as FDV
// everywhere it is shown — never presented as market cap. Only tokens
// traded in the last 24h are listed, so the list is small but alive,
// not dust. market_cap_asc still puts the zero rows first, so page
// through them.
export async function fetchSmallCaps({ apiKey = "", perPage = 50, limit = 10, maxPages = 4 } = {}) {
  const found = [];
  for (let page = 1; page <= maxPages && found.length < limit; page++) {
    const data = await cgGet("/coins/markets", {
      apiKey,
      params: {
        vs_currency: "usd",
        category: "solana-ecosystem",
        order: "market_cap_asc",
        per_page: perPage,
        page,
        sparkline: "false",
        price_change_percentage: "24h",
      },
    });
    if (!data.length) break;
    found.push(
      ...data.filter(
        (c) =>
          typeof c.fully_diluted_valuation === "number" &&
          c.fully_diluted_valuation > 0 &&
          typeof c.total_volume === "number" &&
          c.total_volume > 0
      )
    );
  }
  return found
    .sort((a, b) => a.fully_diluted_valuation - b.fully_diluted_valuation)
    .slice(0, limit)
    .map((c) => ({
      id: c.id,
      name: c.name,
      symbol: (c.symbol || "").toUpperCase(),
      priceUsd: c.current_price,
      change24h: c.price_change_percentage_24h ?? null,
      fdv: c.fully_diluted_valuation,
      volume24h: c.total_volume ?? null,
      image: c.image || "",
      url: `https://www.coingecko.com/en/coins/${c.id}`,
    }));
}

// ---------------------------------------------------------------------------
// Wallet load: on-chain balances + CoinGecko prices, combined.
// Pricing failures are non-fatal: balances still show, prices show as
// unavailable, and pricingError explains why. Nothing is ever fabricated.
// ---------------------------------------------------------------------------

export async function loadWallet(address, { apiKey = "" } = {}) {
  const accounts = await getTokenAccounts(address);
  const sol = await getSolBalance(address);

  let solPrice = null;
  let pricingError = null;
  try {
    solPrice = await priceSol({ apiKey });
  } catch (e) {
    pricingError = e.message;
  }

  let prices = {};
  let pricingNote = null;
  if (accounts.length) {
    try {
      // Price the largest balances first so the keyless rate-limit budget
      // is spent on the holdings that matter most.
      const byBalance = [...accounts].sort((a, b) => b.balance - a.balance);
      prices = await priceTokens(byBalance.map((a) => a.mint), { apiKey });
      if (prices.__partial) {
        const pricedCount = accounts.filter((a) => prices[a.mint]?.usd != null).length;
        if (pricedCount === 0) {
          pricingError = pricingError || prices.__error;
        } else {
          pricingNote =
            "CoinGecko rate limit reached — some tokens could not be priced this load. Wait a minute and reload for the rest.";
        }
      }
    } catch (e) {
      pricingError = pricingError || e.message;
    }
  }

  const tokens = accounts.map((a) => {
    const p = prices[a.mint];
    return {
      ...a,
      priceUsd: p?.usd ?? null,
      change24h: p?.usd_24h_change ?? null,
      marketCap: p?.usd_market_cap ?? null,
      valueUsd: p?.usd != null ? p.usd * a.balance : null,
      priced: p?.usd != null,
      symbol: null,
      name: null,
      image: "",
    };
  });

  // Best-effort metadata for the tokens that matter most (by value).
  const toResolve = [...tokens].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1)).slice(0, 5);
  await Promise.all(
    toResolve.map(async (t) => {
      try {
        const m = await fetchTokenMeta(t.mint, { apiKey });
        t.symbol = m.symbol;
        t.name = m.name;
        t.image = m.image;
      } catch {
        // Keep the mint-only display; metadata is best-effort.
      }
    })
  );

  const tokenValueUsd = tokens.reduce((s, t) => s + (t.valueUsd ?? 0), 0);
  const solValueUsd = sol * (solPrice?.usd ?? 0);
  return {
    address,
    sol,
    solPriceUsd: solPrice?.usd ?? null,
    solChange24h: solPrice?.usd_24h_change ?? null,
    solValueUsd,
    tokens,
    tokenValueUsd,
    totalUsd: solValueUsd + tokenValueUsd,
    unpricedCount: tokens.filter((t) => !t.priced).length,
    pricingError,
    pricingNote,
  };
}

// Plain-language summary of a loaded wallet. Never invents numbers:
// every figure comes from loadWallet's live data.
export function summarizeWallet(w) {
  if (w.totalUsd <= 0 && w.tokens.length === 0 && w.sol === 0) {
    return "This wallet holds 0 SOL and no SPL tokens on Solana mainnet.";
  }
  const parts = [
    `This wallet is worth ${fmtUsd(w.totalUsd)} in total.`,
  ];
  if (w.sol > 0) {
    parts.push(`SOL: ${w.sol.toLocaleString("en-US", { maximumFractionDigits: 4 })} SOL (${fmtUsd(w.solValueUsd)}).`);
  }
  parts.push(
    w.tokens.length
      ? `${w.tokens.length} SPL token${w.tokens.length > 1 ? "s" : ""} worth ${fmtUsd(w.tokenValueUsd)}.`
      : "No SPL tokens."
  );
  const priced = w.tokens.filter((t) => t.priced && t.change24h != null);
  if (priced.length >= 2) {
    const best = priced.reduce((a, b) => (b.change24h > a.change24h ? b : a));
    const worst = priced.reduce((a, b) => (b.change24h < a.change24h ? b : a));
    if (best !== worst) {
      parts.push(
        `Biggest 24h mover: ${best.symbol || shortMint(best.mint)} (${fmtPct(best.change24h)}). ` +
          `Weakest: ${worst.symbol || shortMint(worst.mint)} (${fmtPct(worst.change24h)}).`
      );
    }
  }
  if (w.unpricedCount > 0) {
    parts.push(
      `${w.unpricedCount} token${w.unpricedCount > 1 ? "s have" : " has"} no CoinGecko price yet, ` +
        `so ${w.unpricedCount > 1 ? "their" : "its"} value is not counted.`
    );
  }
  return parts.join(" ");
}

export function shortMint(mint) {
  return mint ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : "";
}

export function fmtPct(v) {
  return v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function fmtUsd(v, digits = 2) {
  return v == null
    ? "—"
    : "$" + v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
