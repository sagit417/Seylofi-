# Payment hardening notes from before Privy integration

Historical report for an earlier testnet build. The existing UI and Circle-backed payment architecture are retained. No deployment, live wallet, contract deployment, or funds movement was performed.

## Transaction integrity

- Web Locks coordinates wallet operations atomically across same-origin tabs. Unsupported/insecure browsers fail closed. It does not lock other websites or wallet apps.
- SDK signatures are bound to the intended account and allowed chains. Direct Send specifies the account and chain and simulates the exact ERC-20 call before signing.
- Amount fields preserve invalid pasted text and reject ambiguity and overprecision. Payment links reject unsupported tokens/chains, duplicate parameters and malformed amounts; consumed links are cleared.
- Reviews expire after 30 seconds. Swap enforces the reviewed SDK stop-limit; Bridge and Gateway recheck fee amounts; Gateway also verifies live confirmed source balance and validates the typed burn-intent domains, accounts, principal and max debit before approval. Unexpected SDK shapes are blocked rather than guessed.
- ERC-20 approval guard checks the source chain, token, spender and amount including EIP-5792 batches. USDC allowance increments require a successful pending allowance read and a combined amount within the cap. It is not a global wallet policy for other apps.
- Payment history uses a separate localStorage key per wallet and transaction, migrates older history, listens for cross-tab updates and preserves unverified operations. A matching pending payment cannot be repeated. Pending records are not erased by Clear completed. Manual no-submission confirmation is explicitly distinguished from on-chain verification.
- Bridge stores account-bound resumable SDK checkpoints and source hashes as soon as available. USDC recovery can reconstruct a checkpoint from a successful CCTP v2 source event matching wallet, amount, recipient, token, destination domain and forwarding mode. Recovery refuses source-chain signing. CCTPX/EURC/cirBTC recovery uses a verified saved result, not fabricated state. If a record or receipt is incomplete, recovery remains pending.
- Gateway saves a transfer ID as soon as the SDK accepts the intent and checks the official sandbox status endpoint plus destination receipt. It never re-signs a burn to repair a stalled forwarder. Failed/expired transfers may need Circle support; direct-mint attestations are not automatically substituted for forwarding. Activity accepts original hashes or transfer IDs for read-only status checks.
- Send/deposit receipt checks verify ERC-20 transfer logs. Swap uses Circle status and source receipt. RPC/API unavailability leaves unresolved history pending rather than falsely marking failure.
- Explorer links allow only known testnet origins. Raw wallet/SDK errors are no longer dumped in production.

## Deployment/configuration

- Circle-published testnet EURC and cirBTC addresses are pinned; unconfigured routes are disabled. Sources: https://www.circle.com/eurc and https://developers.circle.com/gateway/quickstarts/unified-balance-evm . Route availability still depends on Circle.
- Vercel and compatible static-host configurations add content security policy, clickjacking protection, referrer policy and HSTS. Google Fonts are replaced with locally bundled OFL font packages. React styles require inline CSS; scripts do not. Wallet verification frames and RPC/WalletConnect origins are restricted. Review CSP with real wallets before release. Add custom RPC origins explicitly to both hosting configs.
- Vite listens locally with restrictive CORS/hosts. Deployment paths are relative to the project.
- WalletConnect requires your public Reown project ID in .env.local; use domain restrictions. Never expose Circle server API keys or proxy bearer tokens in a VITE_ variable. No secrets included.
- Send and Circle App Kit are lazy-loaded for Bridge/Swap/Gateway instead of the initial screen. Core wallet dependencies remain large; profile real devices.

## Recovery and release requirements

- Use only test tokens. For CCTP, independently inspect the source hash and destination mint. If no matching receipt or checkpoint exists, consult https://developers.circle.com/crosschain-transfers .
- For Gateway forwarding failure and emergency fund withdrawal, follow official Circle Gateway documentation at https://developers.circle.com/gateway/quickstarts/unified-balance-evm . Do not repeat a spend while its signed intent or transfer ID remains unresolved.
- Browser storage is local, not tamper-proof or backed up. A durable independent transaction indexer/backend, secure account-authenticated history, external wallet transaction validation and independent security review are required before real funds. No new custody contracts have been invented: this app integrates Circle's existing contracts.
- Real-wallet integration tests for all routes, interruption, account switching, reload during broadcast, fee changes, rejected signatures and low balances remain required. ERC-1271/account-abstraction recoveries may fail closed if a sender cannot be independently matched to the wallet.

## Dependency note

Compatible fixes were applied for axios, ws, es-toolkit, hono, decode-uri-component and toml, and the Circle SDKs were upgraded. Remaining transitive advisories need compatible upstream updates. Do not force incompatible major versions of nested dependencies just to obtain a clean audit. An advisory alone does not establish exploitability in this app.

