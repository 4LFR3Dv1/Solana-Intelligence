# Source provenance and redistribution

The synthetic-data notes below describe the initial SI-01 baseline. The current application uses live market APIs. The workspace implementation is native to this repository. Design references include SNE-Presence (87ae8df) for scoped visibility, return cursors and revocable delegation, SNE-Pay (521516b) for exact-message wallet proof, SNE-Trading (3f02ec3) for simulated receipts, and Solana-Agent for authorization and recovery. No Factory services, databases or local packages are required.

## Economy design references

These are conceptual adaptations. All runnable components are local to this repository or declared npm dependencies.

| Source revision | Material inspected | Application |
|---|---|---|
| SNE-SEC-Celo 246feaf3922f | x402_runtime.py, payments.py, payment_store.py, test_x402_integration.py, web/src/payment.ts | Persist the authorization before settlement, reconcile independent evidence and recover without resubmission. New Solana code replaces EIP-3009 and Celo observation. |
| SNE-Presence 87ae8df318d0 | apps/autonomy/delegation.mjs | Check current issuer and permission scope at execution. Separate publication from payment. |
| SNE-Pay 521516b6f99a | packages/application/src/delegation.ts | Bind approval to a specific plan and exact transfer, check period usage at submission. |
| Solana-Agent 64d19874bfb8 | docs/policy-engine.md | A proposal cannot authorize itself. Verify the approved operation and consume the authorization once. |
| SNE-Trading 3f02ec31fb67 | README.md, authority boundary | Separate point-in-time research from actual execution and distinguish simulation from settlement. |

## SI-01 origins
- src/components/RadarCanvas.vue: 4LFR3Dv1/SNE-V1.0-CLOSED-BETA-, production-functional, frontend/src/components/radar/RadarCanvas.vue, blob b31f77d293898ce676445f72877649a7858b426d.
- src/components/DynamicIsland.vue: 4LFR3Dv1/SNE-V1.0-CLOSED-BETA-, v1.0.0-stable, frontend/src/components/common/DynamicIsland.vue, blob e1999ff94a5acb02655649b0148f1d6b39b70e99.
- src/components/VolumeSurgeWidget.vue: 4LFR3Dv1/SNE-V1.0-CLOSED-BETA-, v1.0.0-stable, frontend/src/components/radar/widgets/VolumeSurgeWidget.vue, blob e9d5da23629d3033f4c763753bc297f04c18ab49.

WidgetBase, state, protocol and app composition are new adaptations. On December 14, 2026 the rights holder confirmed permission to redistribute the three historical UI adaptations listed above in this repository. This does not grant a separate license to the upstream project or its assets.

The initial SI-01 prototype used fixtures. The current application supports live market data, and Market Flow replaces the early radar view. The payment and swap sequences in the submission video use a controlled test environment.
