# Seylofi hardened v2

This source archive targets testnets only. Use Bun with the included lockfile. No environment secrets or generated dependencies are bundled.

## Changes from hardened v1

1. Payment reconciliation validates the sender and decoded call against the recorded transfer, Gateway deposit or Arc swap before applying a receipt. Manual hashes are checked against other local entries and the block time with a one-minute tolerance. History cannot distinguish all identical payments without a durable external identifier.
2. Bridge recovery separates token approval from source transfer. Rejected burns without a source broadcast can be cancelled. For interrupted approval-only records, verify the wallet and explorer before confirming non-submission. An allowance may remain after cancellation.
3. Approvals are scoped to the source chain, token and authorized spender. Circle sandbox registry lookups resolve CCTPx managers by token and domain. A pending allowance read is required before permitting an increment. Unknown routes or unavailable allowance reads stop signing.
4. A rotating queue checks up to 20 pending entries in groups of four per pass and skips records without references.
5. The existing Activity controls allow corrections to manually supplied hashes and transfer IDs while the operation remains unresolved. Wallet-recorded references remain protected.
6. Duplicate detection distinguishes swaps by the asset being purchased.
7. Quote age is checked after fee or allowance work and again before handing a request to the wallet. A wallet prompt already open cannot be revoked by the app. A confirmed bridge burn can still be completed on the destination.
8. Bridge and Gateway success messages retain the submitted recipient and network as the form changes.
9. The documentation now accurately lists Gateway actions. Emergency withdrawal remains external to the app.
10. Send loads on demand. Framework, animation, ENS and Circle modules have distinct cacheable chunks. The largest two chunks still exceed the default Vite 500 kB advisory threshold. Initial JavaScript including module preloads measures about 1.56 MB compared with 1.59 MB previously.

## Repeat the checks

```sh
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run test
bun run build
bun run preview
```

All 50 automated tests passed. Type checking, lint and the production build passed. Tests cover local behavior using synthetic transactions, simulated providers and mocked registry or RPC responses. No real signatures, broadcasts, balances, remote route availability or live recovery were verified. Use test assets and exercise each route with a real testnet wallet before a public release.
