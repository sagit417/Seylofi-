## Implementation Plan: Seylofi

### Summary
Seylofi is a testnet payments app. You connect a wallet, send and receive USDC, EURC and cirBTC to a wallet address or a Sepolia ENS name, and swap and bridge across Arc, Ethereum, Base, Arbitrum and Polygon testnets. It also has a Gateway tab for a unified USDC balance and an activity dashboard for everything done through Seylofi.

### Architecture
- **Blockchain:** Arc Testnet is the home chain, and USDC is the gas token. The other four chains are Ethereum Sepolia (11155111), Base Sepolia (84532), Arbitrum Sepolia (421614) and Polygon Amoy (80002). Chain IDs, explorers and USDC addresses come from `@/onchain-facts`.
- **Contracts:** None. Everything uses Circle App Kit (`@circle-fin/app-kit`) with `@circle-fin/adapter-viem-v2` built from the wagmi connector's provider.
- **Send and receive:**
  - Sends are plain ERC-20 `transfer` calls (USDC, EURC, cirBTC) on the selected chain.
  - Receive shows your address and a QR code, plus a shareable payment link (`?to=&amount=&token=&chain=`) that prefills the Send tab.
- **ENS:** Names resolve on Ethereum Sepolia only, using wagmi `useEnsAddress` with `chainId: sepolia.id`. The current `src/config.ts` includes mainnet for ENS, so it is replaced. No mainnet is configured anywhere.
- **Swap:**
  - `appKit.estimateSwap` runs before `appKit.swap`, keyless, with slippage set.
  - The UI lists all 5 chains. Only Arc Testnet is enabled, for USDC, EURC and cirBTC, because testnet swap routing supports only Arc. The other four are disabled with a note saying swaps there are mainnet-only.
  - Swaps between USDC and Arc's native balance are blocked because they are the same asset.
- **Bridge:**
  - `appKit.bridge` and `estimateBridge` cover all 5 chains, with FAST or SLOW speed.
  - USDC goes over CCTP. EURC and cirBTC use the CCTPx aliases (`"EURC"`, `"cirBTC"`) and are EVM-to-EVM only.
  - Unsupported token and route pairs are disabled based on the estimate result (`INPUT_UNSUPPORTED_ROUTE`) instead of a hardcoded route list.
  - The wallet is switched to the source chain before bridging, and the provider is wrapped with `withAddChainFallback` (per the Circle bridge docs).
  - Soft failures resume with `retryBridge`.
- **Gateway (USDC only):**
  - Uses `appKit.unifiedBalance`: `getBalances` for the per-chain breakdown, `deposit` for deposits, and `spend` for withdraw and send.
  - Withdraw is a `spend` to your own address on a chosen chain, using the Forwarding Service (`useForwarder: true`) so you only sign on the source chain.
  - Send is a `spend` to another address or Sepolia ENS name on a chosen chain.
  - "Emergency withdraw" uses `initiateRemoveFund` and then `removeFund`, with a clear 7-day wait notice.
  - EURC and cirBTC do not appear in Gateway. A note points them to Send and Bridge.
- **Activity:**
  - A local ledger per connected address, stored in localStorage.
  - It records sends, swaps, bridges, and Gateway deposits, spends and removals.
  - Each entry has a status of pending, success or failed, with token, amount, chain(s), counterparty, timestamp and an explorer link.
  - Statuses update from tx receipts and from bridge step events and results. Failed bridges show a Retry action.
  - Filters by type, status and chain, plus summary cards.
- **Wallet:** Privy with wagmi's `injected()` and an optional WalletConnect connector. The wagmi chain list is the 5 testnets.
- **Testnet guardrails:** A faucet reminder, small default amounts, and a warning banner for amounts over 100. Fund-moving calls run only from button clicks.

### Files to Create/Modify
1. `package.json`: verify `@circle-fin/app-kit` >= 1.18.0 and `@circle-fin/adapter-viem-v2` >= 1.19.2 (both already listed); add a QR code library.
2. `src/config.ts`: replace the mainnet and Arc-only setup with the 5 testnets and Privy-compatible connectors.
3. `src/main.tsx`: wrap the app in `WagmiProvider`, `QueryClientProvider` and `PrivyProvider` with a Seylofi theme.
4. `src/lib/chains.ts`: the Seylofi chain table. It maps chain ID to App Kit identifier (`Arc_Testnet`, `Ethereum_Sepolia`, `Base_Sepolia`, `Arbitrum_Sepolia`, `Polygon_Amoy_Testnet`), icon, swap-enabled flag, and faucet link.
5. `src/lib/tokens.ts`: token metadata for USDC, EURC and cirBTC (decimals, per-chain address, icon). USDC comes from `@/onchain-facts`. EURC and cirBTC testnet addresses come from Circle's published docs and go in `.env` as `VITE_` keys if they are not in the registry.
6. `src/lib/appkit.ts`: the shared `AppKit` instance and a `getAdapter(chainId)` helper that switches chain and builds the adapter from the connector's provider.
7. `src/lib/errors.ts`: an error parser that treats user rejection as a cancel and maps common errors to plain messages.
8. `src/hooks/useRecipient.ts`: resolves an input to an address, either a validated `0x` address or a Sepolia ENS name, and exposes the ENS name state.
9. `src/hooks/useBalances.ts`: per-chain balances for USDC, EURC and cirBTC. On Arc it shows a single USDC balance and does not add the native balance on top.
10. `src/hooks/useGatewayBalance.ts`: unified balance and per-chain breakdown from `getBalances`.
11. `src/lib/activity.ts` and `src/hooks/useActivity.ts`: the activity ledger (add, update, query), localStorage persistence per address, and receipt watching.
12. `src/components/Layout.tsx`: the header with the Privy button, chain badge, network switcher, and tab nav.
13. `src/components/TokenChainSelect.tsx`, `AmountInput.tsx`, `RecipientInput.tsx`: shared form pieces. `RecipientInput` shows the ENS resolution state.
14. `src/pages/Send.tsx`: send form with token, chain, recipient or ENS, amount and balance check, plus status and explorer link.
15. `src/pages/Receive.tsx`: address, QR code and payment-link generator.
16. `src/pages/Swap.tsx`: swap form with the 5 chains (4 disabled with a note), estimate preview, slippage, a provider disclosure, and a swap button.
17. `src/pages/Bridge.tsx`: bridge form with token, source and destination, FAST or SLOW, fee estimate, step progress, and retry.
18. `src/pages/Gateway.tsx`: unified balance card with per-chain breakdown and tabs for Deposit, Withdraw, Send and Emergency withdraw. It includes a note on EURC and cirBTC.
19. `src/pages/Activity.tsx`: the dashboard with summary cards, filters, a status-badged table and explorer links.
20. `src/App.tsx`: tab routing (Send, Receive, Swap, Bridge, Gateway, Activity), reads prefilled URL params, and shows a not-connected state.
21. `src/index.css` and `tailwind.config.js`: the Seylofi visual theme.
22. `.env`: `VITE_WALLETCONNECT_PROJECT_ID` (optional) and the EURC and cirBTC address keys, if needed.

### Build Sequence
1. **Foundation:** Confirm dependencies and versions. Rewrite `src/config.ts` and `src/main.tsx` for the 5 testnets and Sepolia ENS. Add `chains.ts`, `tokens.ts` and `errors.ts`, and check the EURC and cirBTC testnet addresses against Circle docs.
2. **Wallet and layout:** Build `Layout.tsx` with Privy, the chain switcher and the tab navigation. Show a faucet banner.
3. **Activity ledger:** Build `activity.ts` and `useActivity` first, so every flow below records pending, success and failed entries from the start.
4. **Balances and recipient:** Build `useBalances` and `useRecipient` (ENS on Sepolia) and the shared form components.
5. **Send and Receive:** Build ERC-20 transfers with chain checks, balance checks and receipt tracking. Build the address, QR and payment link, and prefill Send from URL params.
6. **Swap:** Arc-only execution with an estimate preview, slippage and disclosure. The other 4 chains are shown but disabled with a note.
7. **Bridge:** Build the USDC, EURC and cirBTC routes with estimates, route gating, step progress and retry.
8. **Gateway:** Build the unified balance view, then deposit, withdraw (spend to self), send (spend to another address or ENS name) and emergency withdraw.
9. **Activity dashboard:** Build summary cards, filters and the status table, wired to all flows above.
10. **Polish and verify:** Apply the theme, add empty and error states, run typecheck and lint, and check each flow in the live preview.

### Done When
- [ ] Connecting a wallet shows the address, the current chain, and balances for USDC, EURC and cirBTC.
- [ ] Arc shows one USDC balance, not USDC plus native added together.
- [ ] Send works for all 3 tokens to a `0x` address and to a Sepolia ENS name, with the resolved address shown before sending.
- [ ] Receive shows the address, a QR code and a copyable payment link that prefills Send.
- [ ] Swap lists all 5 chains. Arc Testnet works with an estimate first, and the other four are disabled with a note.
- [ ] Bridge works for USDC across the 5 chains, and for EURC and cirBTC on the routes the SDK reports as supported. Unsupported routes are disabled, and a failed bridge can be retried.
- [ ] Gateway shows the unified USDC balance with a per-chain breakdown. Deposit, withdraw and send work, and emergency withdraw shows the 7-day wait.
- [ ] EURC and cirBTC are not offered in Gateway, and the UI says why.
- [ ] Every Seylofi action appears in the Activity dashboard with a status and an explorer link, and the status updates without a page reload.
- [ ] No mainnet chain is configured or reachable, and the app typechecks and lints cleanly.

## Ready to build?
