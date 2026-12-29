# Royalty splits

Connect a wallet and open Royalties. Enter the total Arc Testnet USDC pool, edit the split name and add two to ten distinct recipient wallets. The initial 50%, 30% and 20% shares are editable examples. The sender cannot be a recipient. Keep extra USDC for gas.

Save split stores one template or payout in this browser per connected account. Saving replaces the prior template. Review payouts freezes and saves the amounts. Review the full recipient addresses and total before approving. Each Pay button requests one ERC-20 transfer using the connected wallet. A partial payout can occur. There is no automatic collection, scheduled payout, custody or deployed split contract.

Reopen Royalties with the same browser and wallet to continue. Activity tracks each transfer as a Send. Keep those records until the payout is complete. If history is missing, verify the transaction externally before starting a new payout. New payout reuses members and clears the pool after a payment attempt. Browser data is local and can be deleted or modified. It does not synchronize across devices.

## Calculation and tests

Shares use 10,000 basis points and amounts use six-decimal USDC integers. Leftover micro-units go to the largest fractional remainders, with ties in list order. Review is disabled if any share rounds to zero.

Run bun install --frozen-lockfile, bun run check, bun run test and bun run build. Then run python scripts/payment-smoke.py with Python Playwright and Chromium installed. CHROMIUM_PATH optionally specifies an executable. The test intercepts RPC and wallet requests locally, verifies the transfer calldata for 0.3334 USDC and checks the pending state after reloading. No test signs or broadcasts a real payment.
