# Discharge Teach-Back

Implement a zero-key, browser-based rehearsal of one fictional Indian discharge order at a time. The outcome is evidence a nurse can inspect. The product never generates a dose, diagnoses a patient, changes an order, or interprets an acknowledgment as comprehension.

## Read order and ownership

1. Read `DESIGN_HANDOFF.md` for the failure audit, three tiers and exact control graph.
2. Read `docs/PRD.md` for the intended bedside decisions and claim boundaries.
3. Use `docs/ARCHITECTURE.md` for mic ownership, codec handling, hashing, build and serving.
4. Treat the TypeScript block, seed and route/state assignments in `docs/DATA_SCHEMA.md` as the single contract. Copy the declarations into `src/domain/contracts.ts`. Keep all wire values, casing, slot keys, interface members, frame IDs and state names byte-for-byte across later specs, fixtures, source and downloads.
5. Files 5–8 are the detailed state machine, parser, UI and acceptance specs in that order. Derive them from these contracts. New runtime requirements that need a wire-format change require an explicit, versioned migration. Never silently reinterpret a saved receipt.

## Implementation boundaries

| Location | Responsibility |
|---|---|
| `src/domain/contracts.ts`, `src/domain/seed.json` | One copy of the contract and bundled seed. Validate IDs, alias collisions, template references and allowed state values at build/test time. |
| `src/domain/parser.ts` | Pure `parseMedicalTeachBack(input: ParseInput): ParseResult`. Deterministic finals only. No browser globals, timers, network, mutation of raw text or hidden context from the last patient. |
| `src/domain/machine.ts` | One reducer for live, evaluator and assisted paths. Enforce legal transitions and review guards even when called without the UI. Keep timer/turn generations scoped to the current run. |
| `src/audio/` | One capture controller for recognition, synthesis, release, recorder, analyser and playback. Expose teardown and fresh user-gesture acquisition. Keep the WAV encoder independent of recorder MIME. |
| `src/storage/` | Canonical encoding, SHA-256, IndexedDB and verify/export. Keep original receipt bytes reproducible after upgrading. |
| `src/frames/` | F1–F7. Render reducer state. Buttons request transitions. Raw transcript and evidence are text nodes. Do not render transcript as HTML. |
| Root deployment files | Copy the four deployment blocks from the architecture verbatim. Commit a package lock, local component code and installed font dependencies. |

## Rules that protect the result

- Match an explicit number and unit. A meal modifier, laterality mentioned unexpectedly, extra drug name, unknown dose, or a time correction can change the meaning. If the grammar cannot resolve a material modifier, ask again.
- Keep the original punctuation, negator and word spans. A template supplies the expected answer for comparison. It cannot fill a missing word or rescue a conflicting ASR alternative.
- A courtesy-only turn is RED 0/3. Correct Stage A produces READY. Only a separate Stage B answer can produce GREEN. A new answer, different speaker, language or template invalidates dependent evidence and any draft clip.
- Following a targeted explanation, require a complete fresh Stage A answer. Do not accumulate isolated correct words across contradictory attempts. Store the failed attempts in order.
- The evaluator supplies input text and quality only. Persist its source on every turn and on the receipt. Speaker tagging is a human observation. A caregiver's recording is labeled as the caregiver's voice.
- Take a recording only after the two gates. Wait for actual ASR end and the release interval. During recognition never open a second input stream for a meter. Cancel device output and revoke playback URLs on exit.
- A human at F6 must review the source, evidence, speaker and optional clip. A nurse rehearsal can be sealed without a clip only with an explicit disposition. Assisted taps save unverified follow-up. No timer, effect, test fixture or synthesized voice approves anything.
- Do not collect names, phone numbers, diagnoses, addresses or real prescriptions. Keep raw practice speech out of logs, crash reports, query strings and URLs. Browser speech services have their own processing path. Disclose that before live speech. Use non-identifying sample text for the demo.
- Append-only and SHA-256 refer to this application's write discipline and content integrity. A shared device with no login cannot authenticate staff, prove identity or prevent deletion. Label the attestation accordingly.

## Author and evaluate

Use Antigravity with Context7 for API checks, shadcn/ui for accessible local primitives, Playwright for actual interaction, and Context Mode/Impeccable for scoped context and a visual pass. Commit the resulting source. No MCP server, IDE, account, API key, remote model or hosted asset may be necessary to run the evaluator.

The implementation must include 300+ lines of original product code as required by the supplied brief. Count parser, reducer, capture, WAV, hashing and receipt logic. Exclude generated UI, dependencies, spec prose, lockfiles and test data. The four specification files alone do not meet this implementation gate.

From a clean implementation checkout, run `npm ci`, `npx vitest run`, `npx tsc --noEmit -p tsconfig.app.json`, `npx vite build` and `docker compose up --build`. Configure the root TS project so bare `npx tsc --noEmit` checks the app, or run the explicit app check alongside it. Exercise every preset and both widths, 375 px and 1440 px. Smoke-test a real mic separately from mocks. Report measured results, skipped hardware checks and tested browser/OS versions. The first packet supplies contracts and reference code. The 30-case suite and application acceptance run belong to implementation.
