# Seylofi security audit

Date: 2026-12-18. Scope: the `src/` app, `scripts/`, build config, `.env` handling, dependencies, and the Circle skills installed in `.claude/skills`. Method: manual source review, `bun audit`, secrets scan, production-bundle inspection, lint and typecheck.

Not covered: Circle App Kit, wallet and RPC internals; `src/onchain-*.ts` (Studio-generated helpers, only skimmed); `contracts/script/*.sol` (deploy helpers, not shipped to users). This is a static review, not a penetration test or a formal third-party audit. Seylofi has no custom contracts and is testnet-only, so there is no user-fund contract risk in this repo today.

## Summary

| ID | Severity | Finding | Status |
|----|----------|---------|--------|
| F-01 | Medium | Explorer links rendered unvalidated hrefs from localStorage and SDK events (`javascript:` URL risk) | Fixed |
| F-02 | Medium | Payment-link recipient shown truncated, enabling address-substitution phishing | Fixed |
| F-03 | Low | Zero address, burn address and token contracts accepted as recipients (Send, then Bridge and Gateway Send) | Fixed |
| F-04 | Medium | Three unused Circle SDKs added 26 dependency advisories (41 to 15) | Fixed |
| F-05 | Low | No CSP baseline or referrer policy | Partly fixed |
| O-01 | Medium | Full CSP and clickjacking headers need hosting config | Open |
| O-02 | Medium | The exported ZIP contains `.env` with an RPC proxy token and trace logs | Open (action: you) |
| O-03 | Medium | Token approval size in Swap and Bridge not verifiable from source | Open |
| O-04 | Low | Failed-bridge retry list is not tied to the connected account | Fixed |
| O-05 | Low | Swap re-quotes at execution; quotes have no expiry check | Open |
| O-06 | Low | Google Fonts loaded from a third party without SRI | Open |
| O-07 | Low | 15 remaining transitive advisories | Accepted, track |
| O-08 | Info | Activity ledger is plaintext in localStorage | Accepted |
| O-09 | Info | Studio telemetry present in source (dev-only) | Removed |

## Fixed

**F-01 Unsafe link targets.** `txUrl` and step `explorerUrl` values are persisted in localStorage and come from SDK events, then went straight into `<a href>`. Anything that can write localStorage (XSS, a shared machine, an extension) could plant a `javascript:` link. Fix: `src/lib/safe.ts` allows https only; `ExplorerLink` renders nothing otherwise; the activity loader now validates every stored entry's shape and strips non-https URLs.

**F-02 Payment-link phishing.** `/?to=0x…` prefills the recipient, and the UI showed only `0x1234…abcd`, so a look-alike address was easy to slip in. Fix: Send now shows a warning with the full address whenever the recipient came from a link.

**F-03 Burn addresses.** Sending to `0x000…000` or to the token contract itself destroys funds. Send is now disabled for both, with an explanation.

**F-04 Dependency surface.** `@circle-fin/user-controlled-wallets`, `modular-wallets-core` and `w3s-pw-web-sdk` were never imported and pulled in Firebase and Web3 trees. Removed.

**F-05 Baseline hardening.** `index.html` now sets `object-src 'none'; base-uri 'self'; form-action 'self'` and `strict-origin-when-cross-origin`.

## Open

**O-01 Headers.** `frame-ancestors`, `X-Frame-Options` and a strict `script-src` cannot be set from a meta tag. When you deploy, send these as HTTP headers: `script-src 'self'`, `style-src 'self' https://fonts.googleapis.com`, `font-src https://fonts.gstatic.com`, `connect-src` limited to your RPC hosts, Circle APIs and WalletConnect, `frame-ancestors 'none'` (or the Studio origins while embedded), plus `X-Content-Type-Options: nosniff`.

**O-02 Secrets in the export.** The ZIP includes `.env` (RPC proxy token) and `traces.jsonl` / `console.jsonl`. I confirmed the token does not appear in source or logs, but the ZIP itself is sensitive. Do not share or commit it; rotate the token if it has left your machine. `.gitignore` already excludes `.env`, but not a ZIP.

**O-03 Approvals.** Swap and Bridge use `allowanceStrategy: 'approve'`. I could not confirm from source whether App Kit approves the exact amount or unlimited. Check the amount in the wallet prompt on a test transaction and revoke leftovers; if it is unlimited, switch to `permit` (the kit default) or an exact-amount approval.

**O-04 Retry list (fixed).** Each remembered bridge now stores its owner address and the Resume list shows only the connected wallet's items. `bridgeSession.ts` keeps failed bridges in memory without an owner address. If the user switches accounts, another account's items appear and Resume uses the new wallet. Store the owner address and filter on it.

**O-05 Quote freshness.** Swap calls `appKit.swap` with a new quote, not the reviewed estimate; slippage (0.5% to 3%) bounds the loss. Neither flow checks quote age. Add an expiry (for example 30 seconds) that forces a re-review.

**O-06 Third-party fonts.** Google Fonts leaks visitor IPs and cannot carry SRI for CSS. Self-host the three font files, then tighten `style-src` and `font-src` to `'self'`.

**O-07 Remaining advisories (15: 9 high, 5 moderate, 1 low).** All transitive: `ws`, `undici`, `websocket-driver` (Node-side denial of service), `zod` (oversized input), `elliptic` (low, via ethers v5 inside Circle SDKs), `uuid`. None sits on a path where an attacker controls input in this browser app. Also move `@circle-fin/developer-controlled-wallets` and `smart-contract-platform` to `devDependencies`: only `scripts/` imports them, and entity secrets must never reach `src/`. Re-run `bun audit` after upgrading `@circle-fin/*` and `wagmi`.

## Accepted or verified

**O-08 Ledger privacy.** Activity (addresses, amounts, hashes) sits in plaintext localStorage per wallet. No keys or secrets are stored. Consider a "clear on disconnect" option.

**O-09 Studio telemetry (removed).** Both files and their imports have since been deleted; the text below describes the earlier state. `tracing.ts` and `console-capture.ts` patch `fetch`, `window.ethereum` and `console`, and post to the parent frame. Every hook is behind `import.meta.env.DEV`, and I confirmed no trace strings exist in the production bundle. In dev the target origin falls back to `*`, and the trace config listener checks `source` but not origin. Delete both files and their imports in `main.tsx` before self-hosting.

## Also checked, no issue

- No `dangerouslySetInnerHTML`, `eval`, `innerHTML` or `window.open` in app code; external links use `rel="noopener noreferrer"`.
- Share-link sync validates Studio origins and `event.source`; payment amounts are regex-validated; recipient input uses strict checksum validation; ENS names are normalized.
- Single-flight wallet lock prevents overlapping wallet requests; mixed-chain wallet state is re-read before every action.
- No private keys or mnemonics in `src/`; deploy scripts redact secrets from output. `scripts/compass-deploy.ts` imports a missing package (`@circlefin/compass-chains`), which is the only lint and typecheck failure.
- Installed Circle skills: scanned for injection phrases and remote-execution patterns. The only hit is the official Foundry installer in a doc. Skills run with full agent permissions, so review updates before installing them.

## Before any mainnet use

Complete O-01 to O-06, get an independent audit, add transaction simulation and an address allowlist for large sends, and replace the `Number(amount) > 100` warning threshold with a configurable limit.

## Follow-up fixes

- **Burn-address guard everywhere.** `src/lib/recipientGuard.ts` blocks the zero address, the `0x…dEaD` address and every known token contract on Send, Bridge (custom recipient) and Gateway Send.
- **Interrupted entries settle.** Pending activity left from an earlier session (anything except a send with a tx hash, which is re-checked onchain) is marked failed with an explanation instead of staying pending forever.
- **Accurate "sent" stat.** Activity now totals only money sent out (Send and Gateway Send), so bridging and depositing no longer inflate it.
- **Honest errors.** ENS network failures no longer read "no address found"; unreadable balances show a warning on Send, Bridge and Deposit.
- **Resilience and hygiene.** Error boundary, lazy-loaded pages, tests (`bun run test`), CI, `.env.example`, a non-mutating `lint` script, removal of the broken `compass-deploy.ts`, and deletion of the Studio log files.
