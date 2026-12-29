# Seylofi

> Built with Arc Studio - money-powered apps in minutes

This is the **project memory** - what Arc Studio remembers about building this app. It helps future agents (or humans) understand and extend the project.

---

## What This App Does

Seylofi: testnet payments app. Send/receive USDC, EURC, cirBTC to addresses or Sepolia ENS names; swap (Arc Testnet only) and bridge across Arc, Ethereum, Base, Arbitrum and Polygon testnets via Circle App Kit; Gateway unified USDC balance (deposit, withdraw, send); local activity ledger with status. No custom contracts. No mainnet config.

## Tech Stack

- Frontend: React 18, Vite, TypeScript, Tailwind CSS
- Web3: wagmi v2, viem v2, Privy
- Contracts: Solidity 0.8.28 + Foundry. Sources in `contracts/`, unit tests in `contracts/test/*.t.sol`. Build with `bun run contracts:build` (`forge build`), test with `bun run contracts:test` (`forge test`).
- Wallet: Privy with a linked Ethereum wallet, including eligible embedded wallets
- Chain: Arc Testnet (Chain ID: 5042002, imported from `viem/chains`)
- Token: USDC (6 decimals) (Address: 0x3600000000000000000000000000000000000000, Chain: Arc Testnet)
- Toasts: Sonner

## Key Files

- `src/App.tsx` - Tab routing and payment-link prefill
- `src/pages/` - Send, Receive, Swap, Bridge, Gateway, Royalties, Activity
- `src/lib/activity.ts` - localStorage activity ledger (per wallet)
- `src/lib/appkit.ts` - shared App Kit instance + wallet adapter helper
- `src/lib/chains.ts`, `src/lib/tokens.ts` - chain and token tables (pinned testnet token addresses)
- `src/components/` - UI components
- `src/config.ts` - Privy and wagmi configuration (chains, connectors, transports)
- `src/components/Session.tsx` - authenticated wallet and sign-out state

## Share links

- Starter apps already ship `getShareBase`, `buildShareLink` and `installShareSync` in `src/lib/share.ts`; import them instead of rewriting them.
- Keep shareable state in the URL path or query, not in the `#fragment`.
- Never put a secret (private key, claim secret, seed phrase, session token, API key) in the URL path or query, encoded or not: every in-app path and query is mirrored to the visitor's studio.arc.io address bar and browser history and reaches servers. A bearer claim secret goes only in the `#fragment` appended to the share link (`` `${await buildShareLink('/claim')}#${secret}` ``) and is read from `location.hash` on load. A link to the app's own share URL shown inside the app must be copy-only or open in a new tab with `target="_blank" rel="noopener noreferrer"`.
- Build every link a user copies or sends with `buildShareLink()` from `src/lib/share.ts`.
- Keep the `installShareSync()` call in `src/main.tsx` when editing it; it keeps the Studio address bar in step with in-app navigation.
- Navigate inside the app with relative links.

## To Run

```bash
bun install
bun run dev
```
