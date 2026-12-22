# @astra-lab-group/astra-dsh-rsi

English | [中文](README.zh.md)

## Use the service

Add `@astra-lab-group/astra-dsh-rsi` to the profile’s bundles once. The package targets DeepSeek Harness `0.2.2-rc.3` and includes the host plugin, WebUI and RPC bindings.

The service accepts observations by default. Call `ctx.rsi.record()` with a failure signature. The service stores observations under `rsi/observations/` in the profile directory and groups recurring failures into reports.

## Alpha limits

The host integration must supply observations and call `ctx.rsi.sendPending()` to send reports to a configured peer. Reading `ctx.rsi.pendingRequests()` leaves reports pending. This alpha does not automatically subscribe to session events or deliver reports.

Improvement and ledger writes are off by default. Only an authorised development copy may apply a candidate. Production instances and the final verification criteria stay outside the candidate’s control.

## Build and verify

Run `bash impl-dsh/scripts/check.sh` from the repository root in the declared Guix environment. Set `DSH_GIT_DIR` to reuse an existing repository containing the pinned commit. The script builds in a temporary source export, tests the resulting archive in an isolated consumer, and saves that archive to `dist/npm/`.
