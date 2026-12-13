// app.js — Longtail UI. Read-only wallet companion.
// The user pastes any public Solana address. No private key or seed phrase
// is ever asked for, handled, or stored.
import {
  loadWallet,
  fetchTrending,
  fetchSmallCaps,
  summarizeWallet,
  shortMint,
  fmtPct,
  fmtUsd,
} from "./data.js";

const DEFAULT_ADDRESS = "Ef32KoJqTmJNpX81aWyRzEbtrCQy1HikAKTsPBeHy3B6";
// Public demo wallet (BONK's largest holder) so a first-time visitor with
// no address handy can still see the app work. Labelled as a demo wherever
// it is offered; never the default.
const DEMO_ADDRESS = "51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j";
const CONFIG = { apiKey: (window.LONGTAIL_CONFIG && window.LONGTAIL_CONFIG.apiKey) || "" };

const $ = (id) => document.getElementById(id);
const els = {
  address: $("address-input"),
  loadBtn: $("load-btn"),
  myWalletBtn: $("my-wallet-btn"),
  demoWalletBtn: $("demo-wallet-btn"),
  status: $("status"),
  summary: $("summary"),
  summaryCards: $("summary-cards"),
  holdingsTable: $("holdings-body"),
  holdingsEmpty: $("holdings-empty"),
  holdingsSection: $("holdings-section"),
  discoverSection: $("discover-section"),
  trendingList: $("trending-list"),
  smallcapList: $("smallcap-list"),
  tabHoldings: $("tab-holdings"),
  tabDiscover: $("tab-discover"),
};

let discoverLoaded = false;
let discoverLoading = false;

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showStatus(msg, kind = "") {
  els.status.textContent = msg;
  els.status.className = "status" + (kind ? ` ${kind}` : "");
}

function isValidAddress(a) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
}

function changeClass(v) {
  if (v == null) return "muted";
  return v >= 0 ? "up" : "down";
}

function tokenLabel(t) {
  return t.symbol || t.name || shortMint(t.mint);
}

function renderSummary(w) {
  els.summary.textContent = summarizeWallet(w);
  const movers = w.tokens.filter((t) => t.priced && t.change24h != null);
  const best = movers.length
    ? movers.reduce((a, b) => (b.change24h > a.change24h ? b : a))
    : null;
  els.summaryCards.innerHTML = `
    <div class="card stat"><div class="stat-label">Total value</div><div class="stat-value">${escapeHtml(fmtUsd(w.totalUsd))}</div></div>
    <div class="card stat"><div class="stat-label">SOL</div><div class="stat-value">${escapeHtml(w.sol.toLocaleString("en-US", { maximumFractionDigits: 4 }))}</div><div class="stat-sub">${escapeHtml(fmtUsd(w.solValueUsd))} · ${escapeHtml(fmtPct(w.solChange24h))} / 24h</div></div>
    <div class="card stat"><div class="stat-label">SPL tokens</div><div class="stat-value">${w.tokens.length}</div><div class="stat-sub">${escapeHtml(fmtUsd(w.tokenValueUsd))} priced${w.unpricedCount ? ` · ${w.unpricedCount} unpriced` : ""}</div></div>
    <div class="card stat"><div class="stat-label">Best 24h mover</div><div class="stat-value">${best ? escapeHtml(tokenLabel(best)) : "—"}</div><div class="stat-sub ${best ? changeClass(best.change24h) : ""}">${best ? escapeHtml(fmtPct(best.change24h)) : "No priced tokens"}</div></div>`;
}

function renderHoldings(w) {
  if (!w.tokens.length) {
    els.holdingsTable.innerHTML = "";
    els.holdingsEmpty.hidden = false;
    els.holdingsEmpty.textContent =
      w.sol > 0
        ? "This wallet holds SOL but no SPL tokens."
        : "This wallet holds no SPL tokens on Solana mainnet.";
    return;
  }
  els.holdingsEmpty.hidden = true;
  const rows = [...w.tokens]
    .sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1))
    .map((t) => {
      const img = t.image
        ? `<img class="token-icon" src="${escapeHtml(t.image)}" alt="" loading="lazy">`
        : `<span class="token-icon fallback">${escapeHtml((t.symbol || "?").slice(0, 1))}</span>`;
      return `<tr>
        <td><div class="token-cell">${img}<div><div class="token-name">${escapeHtml(tokenLabel(t))}</div><div class="token-mint">${escapeHtml(shortMint(t.mint))}</div></div></div></td>
        <td class="num">${escapeHtml(t.balance.toLocaleString("en-US", { maximumFractionDigits: 4 }))}</td>
        <td class="num">${t.priced ? escapeHtml(fmtUsd(t.priceUsd, t.priceUsd < 0.01 ? 6 : 2)) : '<span class="muted">No price</span>'}</td>
        <td class="num ${changeClass(t.change24h)}">${escapeHtml(fmtPct(t.change24h))}</td>
        <td class="num strong">${t.valueUsd != null ? escapeHtml(fmtUsd(t.valueUsd)) : '<span class="muted">—</span>'}</td>
      </tr>`;
    })
    .join("");
  els.holdingsTable.innerHTML = rows;
}

async function loadAddress(address) {
  if (!isValidAddress(address)) {
    showStatus("That does not look like a Solana address (base58, 32–44 characters). Check it and try again.", "error");
    return;
  }
  els.loadBtn.disabled = true;
  els.loadBtn.textContent = "Loading…";
  showStatus("Reading on-chain balances, then pricing with CoinGecko…");
  try {
    const w = await loadWallet(address, { apiKey: CONFIG.apiKey });
    renderSummary(w);
    renderHoldings(w);
    const demoPrefix =
      address === DEMO_ADDRESS
        ? "Demo wallet — BONK's largest holder (public on-chain data). "
        : "";
    if (w.pricingError) {
      showStatus(`${demoPrefix}Balances loaded, but CoinGecko pricing failed: ${w.pricingError} Balances are shown without prices.`, "error");
    } else if (w.pricingNote) {
      showStatus(demoPrefix + w.pricingNote, "warn");
    } else if (w.unpricedCount > 0) {
      showStatus(
        demoPrefix +
          `Loaded ${w.tokens.length} token${w.tokens.length === 1 ? "" : "s"}. ${w.unpricedCount} token${w.unpricedCount === 1 ? " has" : "s have"} no CoinGecko price yet — shown as "No price", never guessed.`,
        "warn"
      );
    } else {
      showStatus(demoPrefix + `Loaded live data for ${shortMint(address)} — prices by CoinGecko, balances from Solana mainnet.`);
    }
  } catch (e) {
    showStatus(`Could not load this wallet: ${e.message}`, "error");
  } finally {
    els.loadBtn.disabled = false;
    els.loadBtn.textContent = "Load wallet";
  }
}

function coinRow(c, extra) {
  const img = c.image || c.thumb
    ? `<img class="token-icon" src="${escapeHtml(c.image || c.thumb)}" alt="" loading="lazy">`
    : `<span class="token-icon fallback">${escapeHtml((c.symbol || "?").slice(0, 1))}</span>`;
  return `<li class="discover-row">
    <a class="discover-link" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">
      <span class="token-cell">${img}<span><span class="token-name">${escapeHtml(c.name)}</span> <span class="token-mint">${escapeHtml(c.symbol || "")}</span>${c.rank ? ` <span class="token-mint">#${c.rank}</span>` : ""}</span></span>
      <span class="discover-figures">
        <span class="num strong">${c.priceUsd != null ? escapeHtml(fmtUsd(c.priceUsd, c.priceUsd < 0.01 ? 6 : 2)) : "—"}</span>
        <span class="num ${changeClass(c.change24h)}">${escapeHtml(fmtPct(c.change24h))}</span>
        ${extra || ""}
      </span>
    </a>
  </li>`;
}

async function loadDiscover() {
  if (discoverLoaded || discoverLoading) return;
  discoverLoading = true;
  els.trendingList.innerHTML = `<li class="loading">Loading trending tokens…</li>`;
  els.smallcapList.innerHTML = `<li class="loading">Loading small-cap Solana tokens…</li>`;
  try {
    const [trending, smallCaps] = await Promise.all([
      fetchTrending({ apiKey: CONFIG.apiKey }),
      fetchSmallCaps({ apiKey: CONFIG.apiKey }),
    ]);
    els.trendingList.innerHTML = trending.slice(0, 7).map((c) => coinRow(c)).join("") ||
      `<li class="loading">No trending data right now.</li>`;
    els.smallcapList.innerHTML = smallCaps.map((c) =>
      coinRow(c, `<span class="num muted">FDV ${escapeHtml(fmtUsd(c.fdv, 0))}</span>`)
    ).join("") || `<li class="loading">No small-cap data right now.</li>`;
    discoverLoaded = true;
  } catch (e) {
    els.trendingList.innerHTML = `<li class="loading">Could not load discovery data: ${escapeHtml(e.message)}</li>`;
    els.smallcapList.innerHTML = "";
  } finally {
    discoverLoading = false;
  }
}

function showTab(which) {
  const holdings = which === "holdings";
  els.holdingsSection.hidden = !holdings;
  els.discoverSection.hidden = holdings;
  els.tabHoldings.classList.toggle("active", holdings);
  els.tabDiscover.classList.toggle("active", !holdings);
  els.tabHoldings.setAttribute("aria-selected", String(holdings));
  els.tabDiscover.setAttribute("aria-selected", String(!holdings));
  if (!holdings) loadDiscover();
}

els.loadBtn.addEventListener("click", () => loadAddress(els.address.value.trim()));
els.address.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadAddress(els.address.value.trim());
});
els.myWalletBtn.addEventListener("click", () => {
  els.address.value = DEFAULT_ADDRESS;
  loadAddress(DEFAULT_ADDRESS);
});
els.demoWalletBtn.addEventListener("click", () => {
  els.address.value = DEMO_ADDRESS;
  loadAddress(DEMO_ADDRESS);
});
els.tabHoldings.addEventListener("click", () => showTab("holdings"));
els.tabDiscover.addEventListener("click", () => showTab("discover"));

// Load a ?wallet= deep link when present and valid, otherwise the default
// wallet, so the page demonstrates itself immediately either way.
const deepLink = new URLSearchParams(window.location.search).get("wallet");
const initialAddress =
  deepLink && isValidAddress(deepLink.trim()) ? deepLink.trim() : DEFAULT_ADDRESS;
els.address.value = initialAddress;
loadAddress(initialAddress);
