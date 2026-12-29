## Implementation Plan: Remove emergency withdraw and unsupported swap chains

### Summary
Remove the 7-day emergency withdrawal from the Gateway tab. Make Swap Arc Testnet only, with no disabled chain chips for the other four networks.

### Architecture
- Gateway: keeps Deposit, Withdraw and Send. Emergency withdraw (start and complete) is removed from the UI and code.
- Swap: runs on Arc Testnet only. The network selector is replaced by a plain "Arc Testnet" label, and the note about other networks is dropped.
- Contracts and wallet: no change.

### Files to Create/Modify
1. src/pages/gateway/EmergencyForm.tsx: delete the file.
2. src/pages/Gateway.tsx: remove the Emergency tab and its import; tab type becomes deposit | withdraw | send.
3. src/pages/Swap.tsx: remove the chain-chip row, the mainnet-only note and unused chain state. Show a static Arc Testnet badge; subtitle "Swap USDC, EURC and cirBTC on Arc Testnet."
4. src/components/Selectors.tsx: remove the unused ChainChips component.
5. src/lib/chains.ts: remove the unused swapEnabled field.
6. src/lib/activity.ts: keep the two emergency labels so old history entries still display. No new emergency entries can be created.
7. README.md: remove the emergency withdrawal line and the "swap on other networks is disabled" wording.

### Build Sequence
1. Remove the emergency form and tab from Gateway.
2. Simplify Swap to Arc only and clean up the unused selector and chain flag.
3. Update the README.
4. Run lint and typecheck, restart the dev server, check the Gateway and Swap tabs in the preview.
5. Redeploy to Netlify if wanted.

### Done When
- [ ] The Gateway tab shows only Deposit, Withdraw and Send.
- [ ] Swap shows no chain chips and no disabled networks, only Arc Testnet.
- [ ] USDC, EURC and cirBTC swaps on Arc still work.
- [ ] Old Activity entries from earlier emergency withdrawals still display without errors.
- [ ] Lint and typecheck pass.

## Ready to build?
