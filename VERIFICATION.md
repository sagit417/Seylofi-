# Seylofi verification

See README.md for setup, the current test commands and Privy domain requirements. The test suite includes wallet binding checks and offline browser coverage of sign-in state changes. The older reports below describe earlier builds and do not establish live authentication or transaction success for this version.

# Royalty dashboard update

See ROYALTIES.md for the new workflow. The updated suite passes 61 tests across nine files. The browser checks now include a simulated Arc RPC and injected wallet. The notes below apply to the previous release.

# Seylofi verification, December 28, 2026

Source was the saved v2 ZIP. This patch leaves the visual design intact and adds two contextual messages to Receive. Older audit notes describe earlier versions.

## Reproduce

With Bun 1.5.0 and Node 24.24.0, run these commands at the project root.

    bun install --frozen-lockfile
    bun run check
    bun run test
    bun run build

For the optional browser checks, install Python Playwright and its Chromium browser, then run the script. CHROMIUM_PATH can point to an existing Chromium executable.

    python -m pip install playwright
    python -m playwright install chromium
    python scripts/payment-smoke.py

## Results

- The original suite passed 50 tests. Six added tests failed against v2 and passed after the patch. The completed suite passed 56 tests across eight files.
- A late update cannot change a confirmed record back to pending. Missing hash and URL fields in a later SDK update no longer discard the previously saved broadcast reference.
- The shared amount validator now rejects values larger than uint256 in token base units. Payment links require the exact decimal network ID. Three tests cover decimal-point, exponent and whitespace variants.
- Lint, TypeScript and production build passed. Vite reported large chunks and third-party annotation warnings.
- Chromium at 390 and 1366 pixels used a simulated injected account and blocked external requests. Selecting cirBTC on Arc and switching to Base Sepolia previously left an empty loading placeholder. Receive now explains the unsupported selection without silently changing assets. The test also checks invalid precision, corrects the amount, opens a 2.75 USDC link on Base Sepolia, checks the prefilled amount and recipient warning, and opens every tab.

These checks do not establish live RPC availability, wallet signing, balances, on-chain settlement, Circle API behavior, bridge recovery, or production hosting behavior. No transactions or deployments were performed.
