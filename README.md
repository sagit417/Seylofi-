# Seylofi

Seylofi is a testnet payments app for Arc Testnet, Ethereum Sepolia, Base Sepolia, Arbitrum Sepolia and Polygon Amoy. It supports USDC, EURC and cirBTC where available. Tokens on these networks have no cash value.

## Start locally

Use Bun 1.3.14 and Node.js 24.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local URL Vite prints. You can use all seven tabs and prepare a payment before connecting a wallet.

## Privy setup

The public App ID `cmy6h4u9901ix0gjnu1mh8wcv` is already configured in `src/config.ts`. To use a separate Privy development app, set `VITE_PRIVY_APP_ID` in `.env.local` and restart Vite. All Vite client settings are public. Keep app secrets and wallet keys out of this project.

1. Open the corresponding app in the [Privy dashboard](https://dashboard.privy.io/). Set its display name to **Seylofi** and upload the mark in `brand/seylofi-1024.png`. This updates branding controlled by the service, such as email and wallet prompts. The in-app dialog uses the bundled SVG.
2. Check **Allowed domains**. The supplied project already lists `https://seylofi.vercel.app`. Add the exact origin for any additional installation where you want to sign in, including the port during development. For example, a local Vite server may use `http://localhost:5173`. Prefer a separate development app for temporary previews. An unlisted origin can display the login dialog while Privy blocks wallet creation or authentication.
3. Keep Ethereum wallet, email and Google login enabled. Existing wallets are offered first. For email or Google users without a linked wallet, Privy provisions an embedded Ethereum wallet. Arc Testnet is the default network. All five supported chains are EVM testnets.
4. Build with `bun run build` and serve `dist/` over HTTPS. Vercel reads `vercel.json`. Compatible static hosts can use `public/_headers`. Web Locks support is required for signing. If you set `VITE_POLYGON_AMOY_RPC`, include its origin in both security policies. `VITE_WALLETCONNECT_PROJECT_ID` optionally overrides Privy's WalletConnect project setting.
5. Test sign-in on an allowed origin, confirm the address in Receive matches the connected account, and verify session restoration and sign-out. On a test wallet, review the asset, recipient, amount and network before approving a transfer. Check Activity for confirmation.

Privy authenticates the browser session. The app exposes wallet data and actions only when the connected wagmi account matches a linked Ethereum wallet. It has no application backend. Any future backend must independently verify Privy access tokens before authorizing protected operations.

## Dashboards

- **Send** accepts a wallet address or Sepolia ENS name. Payment links prefill the network, token, recipient and optional amount.
- **Receive** shows your QR code and balances and creates payment requests.
- **Swap** exchanges supported tokens on Arc Testnet.
- **Bridge** moves tokens across networks and helps resume interrupted transfers.
- **Gateway** combines USDC deposits for sends and withdrawals. For emergency recovery, follow [Circle's Gateway guide](https://developers.circle.com/gateway/quickstarts/unified-balance-evm). Never repeat an unresolved signed intent.
- **Royalties** allocates a USDC payment among 2–10 recipients with a separate wallet approval per recipient.
- **Activity** shows local payment records, live status and links to network explorers.

Use the [Circle faucet](https://faucet.circle.com) to get test tokens. Leave enough gas on the source chain. Arc uses USDC for gas.

Activity, bridge recovery records, saved royalty splits and the cross-tab lock retain their existing storage identifiers. Data remains local to the browser and origin. A domain change does not transfer browser storage. Check unresolved payments on the original origin before starting another payment.

## Checks

```sh
bun run check
bun run test
bun run build
```

For the offline browser checks, install Python Playwright and Chromium, then run `bun run test:browser`. Set `CHROMIUM_PATH` if using a system browser. This command builds a separate fixture in `node_modules/.smoke-dist` with a simulated Privy session and tests the wagmi integration, payment links, royalty payouts and sign-out. It leaves the production bundle untouched. When a production build exists, it also verifies that the real SDK bundle starts. The test signs and broadcasts nothing.

Built with React, TypeScript, Vite, Privy, wagmi, viem, Circle App Kit and Framer Motion. The original project was created in [Arc Studio](https://studio.arc.io).
