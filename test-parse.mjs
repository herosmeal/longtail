// test-parse.mjs — parser unit test for parseTokenAccountEntry.
// The fixture shape is taken from the official Solana docs
// (solana.com/docs/rpc/http/gettokenaccountsbyowner) — the documented
// response format, not live chain data. It verifies the parser handles
// real response structures. Run: node test-parse.mjs (no network).
import {
  parseTokenAccountEntry,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "./data.js";

function makeEntry({ mint, amount, decimals, uiAmount, uiAmountString, pubkey, program = "spl-token" }) {
  return {
    pubkey,
    account: {
      data: {
        program,
        parsed: {
          type: "account",
          info: {
            mint,
            owner: "Ef32KoJqTmJNpX81aWyRzEbtrCQy1HikAKTsPBeHy3B6",
            state: "initialized",
            tokenAmount: { amount, decimals, uiAmount, uiAmountString },
          },
        },
        space: 165,
      },
      executable: false,
      lamports: 2039280,
      owner: TOKEN_PROGRAM_ID,
      rentEpoch: 234,
      space: 165,
    },
  };
}

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const usdc = parseTokenAccountEntry(
  makeEntry({
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    amount: "250750000",
    decimals: 6,
    uiAmount: 250.7499,
    uiAmountString: "250.75",
    pubkey: "Acct111111111111111111111111111111111111111",
  }),
  TOKEN_PROGRAM_ID
);
check("parses mint", usdc.mint === "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
check("prefers uiAmountString over uiAmount", usdc.balance === 250.75, `balance=${usdc.balance}`);
check("keeps decimals", usdc.decimals === 6);
check("keeps token account address", usdc.tokenAccount === "Acct111111111111111111111111111111111111111");
check("keeps program id", usdc.programId === TOKEN_PROGRAM_ID);

const fallback = parseTokenAccountEntry(
  makeEntry({
    mint: "So11111111111111111111111111111111111111112",
    amount: "5000000000",
    decimals: 9,
    uiAmount: 5,
    uiAmountString: null,
    pubkey: "Acct222222222222222222222222222222222222222",
  }),
  TOKEN_PROGRAM_ID
);
check("falls back to uiAmount when uiAmountString is null", fallback.balance === 5, `balance=${fallback.balance}`);

const zero = parseTokenAccountEntry(
  makeEntry({
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    amount: "0",
    decimals: 5,
    uiAmount: 0,
    uiAmountString: "0",
    pubkey: "Acct333333333333333333333333333333333333333",
  }),
  TOKEN_2022_PROGRAM_ID
);
check("zero balance parses as 0", zero.balance === 0);
check("Token-2022 program id kept", zero.programId === TOKEN_2022_PROGRAM_ID);

console.log(failures === 0 ? "\nALL PARSER CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
