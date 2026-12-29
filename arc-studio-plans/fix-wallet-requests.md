## Implementation Plan: Fix cancelled and rejected wallet transactions

### Summary
Every action that sends a wallet request (Send, Swap, Bridge, Gateway) is ending as "cancelled" or "rejected". The traces show the real errors are different. The app also hides or mislabels them, so the real failure is never visible.

### What the traces show
- Swap (two attempts): both failed with wallet error -32002 ("request already pending" or "wallet busy"). Circle's SDK log records it as code 4001 (user rejected). The app shows nothing or "Cancelled in wallet".
- Bridge: the approve step failed with no wallet code, so the real reason was never captured.
- Gateway withdraw: failed with a Gateway API error (3007) before any wallet prompt (Arc to Arc spend).
- Balances: the Polygon Amoy registry RPC is throttling ("Request timeout on the free plan").
- Probable contributor: the App Kit adapter can issue several wallet requests in a row (capability check, batched calls, chain switch). Our own chain switch runs separately from the adapter's, and a wallet answers -32002 if one request is unresolved.

### Architecture
- Chain: no change (Arc, Ethereum, Base, Arbitrum, Polygon testnets).
- Contracts: none.
- Frontend: error classification, a wallet-request lock, the Send/Swap/Bridge/Gateway pages, and the wallet adapter helper.
- Wallet: same Privy and injected wallet setup.

### Files to Create/Modify
1. src/lib/errors.ts: classify by walking the whole error chain. Cancelled only for code 4001, ACTION_REJECTED, or explicit "user rejected/denied/declined" text. Treat -32002 as "wallet busy" with a clear message. Return raw message, code and name as details.
2. src/components/ui.tsx: add ErrorNotice with collapsible "Technical details". Cancellations show a neutral "You cancelled in your wallet. Nothing was sent."
3. src/lib/walletLock.ts (new): one in-flight wallet action at a time across all tabs; other submit buttons disabled while it runs; always released in finally.
4. src/lib/appkit.ts: read the live wallet chain (eth_chainId) before switching, switch only when different, wait until the wallet reports the target chain; pass getPublicClient using registry RPCs with fallbacks.
5. src/config.ts and .env: add VITE_POLYGON_AMOY_RPC and use it ahead of the throttled registry RPC.
6. src/pages/Send.tsx: use the lock and ErrorNotice; remove the activity entry on a genuine cancel.
7. src/pages/Swap.tsx: same, and use a plain exact-amount approve allowance strategy.
8. src/pages/Bridge.tsx: same; do not mark a cancelled attempt as resumable.
9. src/pages/gateway/DepositForm.tsx, SpendForm.tsx, EmergencyForm.tsx: same lock and error display. SpendForm runs a spend estimate first, shows fees, caps max at confirmed balance minus fees, and blocks spending a pending balance.
10. src/lib/activity.ts: add a cancelled status.
11. src/pages/Activity.tsx: show the Cancelled state and add it to the status filter.

### Build Sequence
1. Rewrite the error classifier and add ErrorNotice.
2. Add the wallet-request lock and the live chain check in useAdapter.
3. Move Send, Swap, Bridge and the Gateway forms onto the lock and new error display.
4. Add the Gateway spend estimate and max-minus-fees cap.
5. Add the Amoy RPC and SDK public-client override.
6. Add the cancelled activity status and update Activity.
7. Run lint and typecheck, restart the dev server, and check each flow in the preview.

### Done When
- [ ] A small Send on Arc Testnet completes and shows Confirmed in Activity.
- [ ] A USDC to EURC swap on Arc gets past the wallet prompts, or shows a specific reason in Technical details.
- [ ] A bridge starts and shows real step progress, or a specific reason.
- [ ] A Gateway deposit works; a withdraw shows its fee estimate first and never fails silently.
- [ ] Rejecting a wallet popup shows a neutral cancelled message and is not counted as a failure.
- [ ] A busy wallet (-32002) shows the "finish the open wallet request" message, and only one wallet action can run at a time.
- [ ] Balances load for all five networks without RPC timeouts.

## Ready to build?
