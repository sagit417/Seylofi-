# Seylofi 1.0 — current security review

The original audit is preserved as SECURITY_AUDIT_PREVIOUS.md. See HARDENING_REPORT.md for implemented controls, recovery procedures, and limitations.

Verification on 2026-12-25 UTC:
- Frozen-lockfile installation with Bun 1.3.14, package lifecycle scripts disabled during review.
- Lint, TypeScript check, and 37 Vitest tests passed (7 test files).
- Production Vite build passed. The initial main JS chunk was reduced from approximately 3.12 MB to 1.59 MB; Circle App Kit is now a separate lazy-loaded chunk. Chunk-size warnings remain.
- No live wallet, mainnet, testnet transfer, deployment, independent contract audit, or penetration test was performed.

Dependency audit: 18 advisories at baseline; 6 remain in the updated dependency tree:
- High: zod (legacy WalletConnect/Reown and Coinbase-related nested dependencies; Circle App Kit and adapter upgraded to patched Zod 4 versions).
- Moderate: stream-json (3 advisories; legacy Jayson/Solana dependency; patched major changes API), uuid (older wallet SDKs).
- Low: elliptic (no patched release reported in advisory GHSA-848j-6mx2-7j84).
These are reported dependency vulnerabilities, not proof of reachable exploits in this application. No forced incompatible dependency replacement or audit suppression was used. Continue upstream upgrades and use a separate independent audit before handling real funds.

Recovery limitation: restoring a USDC bridge from its original source burn is supported when the on-chain event matches the recorded owner, recipient, token, amount, route and forwarding mode. Other interrupted transfers without a usable result or transaction identifier remain safely unresolved. Browser-local records can be lost when storage is cleared; backup/indexer infrastructure is still required for production payment history.


The local production preview served the Seylofi HTML and built JavaScript entrypoint with HTTP 200. A full interactive browser/wallet smoke test was unavailable from the cloud browser; do not interpret HTTP success as transaction-level verification.
