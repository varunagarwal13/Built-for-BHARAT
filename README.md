# Samajh aaya? · Discharge Teach-Back

**Team VoiceCoders** · Theme: Healthcare access — *Scaler × Wispr Flow: "India Runs on Voice"*

A zero-API-key, browser-based Hindi and Hinglish medication teach-back rehearsal built around fictional, non-PHI discharge cards. Samajh aaya? lets a nurse inspect how a patient or caregiver explains a fictional order and responds to a new situation in Hindi or Hinglish.

| Instant Verification | Resource |
|---|---|
| **Live Prototype** | https://samjha-one.vercel.app/ |
| **1-Click Judge Path (No Mic Needed)** | Open the URL -> click **Try a Recorded Request**. **Politeness reflex** shows a `0/3` stop. For a receipt, restart the evaluator with **Full teach-back and scenario**, select **Elder Self**, run both samples, choose **Review demo**, confirm the answers and approve (tap **Skip audio** if prompt playback is active) to view the `F7` SHA-256 receipt & `1080×1350` PNG card. |
| **Linux Compose Smoke CI** | [linux-compose-smoke.yml](https://github.com/varunagarwal13/Built-for-BHARAT/actions/workflows/linux-compose-smoke.yml) (Ubuntu 24.04 Docker build, Nginx on `3000:80`, SPA routing & `/assets/*` MIME/404 checks) |
| **Technical Spec** | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| **Demo Walkthrough Video** | https://www.youtube.com/watch?v=uRoLqJQV0lA |

---

## 1. The Clinical Problem & 3-Step Workflow

At Indian hospital discharge counters, elderly patients routinely nod *"Haan ji, sab samajh gaya"* out of politeness or deference, masking dose errors, empty-stomach vs after-food mix-ups, or double-dosing risks.

**Step 1 · Catch the Politeness Reflex & Check 3 Core Items (`F4`)**
- Mere agreement (*"Haan ji, theek hai beta"*) scores **`RED 0/3`** (`POLITENESS_ONLY`) and blocks forward progress.
- The speaker explains dose + unit, timing/food relation, card safety rule, and daily frequency (when specified) in Hindi, Hinglish, or English, with card-accurate bilingual fix/missing hints (`मात्रा / Dose`, `समय और खाना / Timing & food`, `सावधानी / Safety rule`, `दिन में कितनी बार / Times per day`) directly above **Dobara samjhaayein**.

**Step 2 · Forced-Inference Scenario & Optional 5-Second Voice Reminder (`F5`)**
- Passing Stage A unlocks an independent real-world scenario (e.g., *"Subah chai-paratha kha liya..."*, tap water near eyes, unlabeled blister strip, or missed bedtime dose).
- Passing Stage B (`GREEN`) enables an optional **5-second own-voice `.wav` reminder** (`encodeWav`, mono PCM16 WAV at the browser's decoded sample rate) after the asynchronous speech-recognition end latch + `250 ms` hardware release barrier, preceded by a one-line card-aware reminder cue clarifying to speak the take-home rule rather than repeating the question.

**Step 3 · Clinician Review, SHA-256 Sealing & Family Outputs (`F6` -> `F7`)**
- Shared-device patient hand-offs require an explicit **Clinician Exit** takeover before exposing nurse sign-off controls (`Approve & Seal`). **LAMA** requires the risks-explained checkbox (`lamaRisksExplained`), and a **Show-Me** card (`requiresShowMeCheck`, e.g., dropper/inhaler cards) requires a recorded observation (`showMeStatus`) before sealing — both as rehearsal fields, without implying formal accreditation.
- Sealing writes a canonical JSON `ReceiptPayload` + `sha256` digest to the local IndexedDB database `DischargeTeachBack` (opened by `TeachBackDB`) and unlocks the client-side **`1080×1350` Bilingual Family Card PNG**, `.json` receipt export, `.wav` reminder playback/export, non-PHI **Ward Shift Audit `.csv`**, and **Copy Patient Link**.

---

## 2. Role Architecture (`Doctor` | `Nurse` | `Patient`)

- **Doctor (`Doctor` tab on `F2`)**: Dictate discharge orders via OS dictation / Wispr Flow (`1-0-1`, `OD/BD/TDS/AC/PC/HS`, `STOP_OLD_MED`, bed label, follow-up window) using deterministic [`src/domain/orderDictation.ts`](src/domain/orderDictation.ts) to pre-fill and publish custom `customRegimen` cards into the Nurse queue (`samajh_ward_cases_v1`), or export/import offline `.json` protocol packs (`samajh-ward-pack-v1`).
- **Nurse (`Nurse` tab default on `/console`)**: Run bedside teach-back on built-in or doctor-issued cards, manage demo cases in **Ward Cases**, review **Saved receipts** and export formula-safe **Ward Audit `.csv`**, and export the Wispr Flow medical dictionary. Clicking **Patient** directly without an assigned case shows a clean, patient-only empty state (`No discharge card assigned yet`) with no staff buttons until a card is handed over from Nurse Desk or opened via a shared Patient link, while the top role tabs allow switching back cleanly.
- **Patient (Shared Ward Device vs Home Phone Isolation)**:
  - *Shared Ward Device (`Hand to Patient`)*: hides staff/doctor controls on `F2`–`F5`, exposes quiet **Clinician Exit** (`Return to Nurse Desk`), and pauses at `F6` hand-back until **Clinician Exit** takeover unlocks **Approve & Seal**.
  - *Patient Home Re-Practice Link (`Copy Patient Link` -> `?mode=patient&card=...` or `?mode=patient&custom=...`)*: A built-in link carries its card ID. A custom link encodes allowlisted fictional card fields, which may include free text and a ward helpline. Home practice offers no receipt sign-off. Use fictional text in every shared field. Validated strictly by [`src/lib/patientShareLink.ts`](src/lib/patientShareLink.ts) (`MAX_PATIENT_LINK_CUSTOM_BYTES = 2048`, zero IndexedDB creation), it renders plain-language **Who is speaking? · कौन बोल रहा है?** on `F3`, opens the deterministic offline **`Common doubts · सवाल`** Q&A + voice drawer ([`src/domain/patientDoubts.ts`](src/domain/patientDoubts.ts)) exclusively in Patient views (`F2` card, `F3` Patient, `F6` Home-complete), ends at a local-only **Practice complete** `F6` screen (`Approve & Seal` absent), and routes **Home** (`Exit home practice`) / invalid links back to Public Home `/` (`F1`) with zero Nurse Desk leakage.

---

## 3. Wispr Flow Integration

- **Doctor Order & Teach-Back Dictation**: Doctors dictate directly into the Wispr-ready order box on `Doctor Order (Wispr)`, and speakers on `F4` / `F5` can open on-demand or mic-error transcript inputs (`#f4-fallback-transcript` / `#f5-fallback-transcript`) with Wispr Flow or typing. No Wispr SDK or cloud key is embedded; Wispr Flow Desktop acts as an OS-level dictation source feeding pure deterministic parsers.
- **60-Word Medical Dictionary (`Tools` / `F1` modal)**:
  - `wispr-flow-import.csv`: headerless, no-BOM, 1-column UTF-8 CSV containing all 60 preferred Roman terms from [`src/domain/seed.json`](src/domain/seed.json) for Wispr Flow Desktop bulk import.
  - `wispr-medical-dictionary-d1.csv`: 4-column reference CSV (`id,roman,devanagari,aliases`) including clinician aliases (`doctor`, `डॉक्टर`, `डाक्टर` mapped to `nurse`).
  - `wispr-medical-dictionary-d1.txt`: newline-delimited Roman vocabulary list.

---

## 4. Deterministic Indic Voice NLU & Safety Architecture

All teach-back scoring runs locally, purely, and synchronously in [`src/domain/parser.ts`](src/domain/parser.ts) (`parseMedicalTeachBack`) with zero LLM calls, timers, or hidden cross-patient state:

- **Algorithmic Indic Phonetic Canonicalizer (`indicPhoneticKey`) & Stemmer (`matchHindiVerbStem`)**: Normalizes Unicode NFC, strips nukta combining marks, folds chandrabindu->anusvara, folds Devanagari matra vowel lengths (`ी→ि`, `ू→ु`, `ै→े`, `ौ→ो`), and folds sibilants (`श/ष→स`) strictly inside dictionary lookup with `PHONETIC_SAFETY_EXCLUSIONS` blocking numbers, negators, clinical opposites (`पहले`/`बाद`, `सुबह`/`रात`, `खाली`/`भरा`), and short pronouns; conjugates Hindi verb roots (`पूछ`, `पढ़`, `देख`, `मिला`, `ले`, `खा`, `डाल`, `धो`, `रोक`, `छोड़`, etc.) cleanly while preserving contextual meal/obligation barriers.
- **Compound Pre-Splitting & Context Guards**: `splitIndicCompoundWord` separates Devanagari compounds (`खालीपेट`, `भूखेपेट`, `एकसाथ`, `दोबार`, `तीनबार`, `खानाखाने`, `सुबहशाम`, `आइड्रॉप`) with half-open UTF-16 code-unit offsets into the original string; `resolveContextualTokens` enforces biomarker-safe `लेवल→लेबल` (without mutating `शुगर/बीपी लेवल`), unit-guarded `आदि/आदी→आधी`, and the perfective meal guard (`नाश्ता खा लिया`).
- **Clause & Negation Safety Barriers**: `±3`-token negation scoping (`resolveNegationAndScope`), `अगर...तो` conditional clause barriers, overdose tuple trapping, Bidi override ambiguity flagging, `STOP_OLD_MED` continuation checks, and `MAX_PARSER_INPUT_CHARS = 2000` UTF-16 code units fail-closed (`UNCLEAR / NO_SIGNAL` — no prefix scoring).
- **Android Chrome `SpeechRecognition` Hardening & Capture Guards**: [`src/audio/speech.ts`](src/audio/speech.ts) deduplicates overlapping boundary final chunks (`mergeFinalSegments`), safely reconciles `maxAlternatives = 3` hypotheses without leaking wrong numbers/actions (`reconcileAlternatives`, `alternativesDisagree`, `SegmentAccumulator`), and pairs with `SILENCE_PEAK_RMS_THRESHOLD = 0.004` (`src/audio/analyser.ts`) and `MAX_CANONICAL_JSON_DEPTH = 64` SHA-256 canonical serialization (`src/storage/hash.ts`).

---

## 5. Quick Start (Zero API Keys · Single-Port `3000:80`)

### Docker Compose (Recommended Clean Verification)

```sh
docker compose up --build
```

Open **http://localhost:3000** (single exposed host port `3000:80`; requires zero `.env` files, API keys, or backend services).

### Local Node / Vite Development & Test Commands

```sh
npm install
npm run dev                                   # Vite dev server
npm run build                                 # tsc --noEmit -p tsconfig.app.json && vite build
npx tsc --noEmit                              # Checks src/ only (extends tsconfig.app.json)
npx vitest run --pool=forks --maxWorkers=2    # Deterministic Vitest unit/safety suite
npx playwright test --reporter=list           # Chromium E2E across 1440, 1366, 768, 375 viewports
```

---

## 6. Verified Quality Gates & Scope Distinction

| Verification Layer | Source Inventory / Documented Result | What It Verifies |
|---|---|---|
| **TypeScript (`npx tsc --noEmit` & `-p tsconfig.app.json`)** | `0` errors (`src/` only) | `tsconfig.json` extends `tsconfig.app.json` (`"include": ["src"]`), so `tsc --noEmit` checks `src/` only (contracts, UI, and exhaustive Stage B action maps; not `tests/`) |
| **Vitest Unit & Safety Suite (`npx vitest run --pool=forks --maxWorkers=2`)** | 19 unit files (212 tests, 0 failed on 0d3f1a9; 208 tests on de6081e/cec5ffc) | Hinglish/Devanagari NLU, phonetic fuzzer (`29` fuzz + safety controls), `customRegimen`, Doctor dictation, repair hints, audio release/WAV/RMS guards, canonical SHA-256 & tamper detection, and fallback resilience |
| **Playwright Chromium E2E (`npx playwright test --reporter=list`)** | 15 spec files (68 tests on cec5ffc; 20/20 targeted Playwright on 0d3f1a9 across 4 viewports: 1440×900, 1366×640, 768×1024, 375×812) | End-to-end `F1`–`F7` workflows, mocked `SpeechRecognition` & `SAM-01` over-limit guards, Wispr Flow on-demand/fallback dictation, role isolation (`Doctor \| Nurse \| Patient` & Home links), `1080×1350` PNG & audit CSV exports, audio teardown races, `>=44px` hit targets, and `0px` overflow / `0` overlaps |
| **Linux Compose Smoke CI ([`linux-compose-smoke.yml`](.github/workflows/linux-compose-smoke.yml))** | Green CI Run 46401196933 on 0d3f1a9 (Ubuntu 24.04) — https://github.com/varunagarwal13/Built-for-BHARAT/actions/runs/46401196933 | Clean `docker compose up --build -d` with no `.env`, HTTP `200` on `/` & `/teach-back`, JavaScript MIME checks on `/assets/*.js`, and HTTP `404` on `/assets/missing.woff2` *(separate from the source test inventory and local runs above)* |

---

## 7. Repository Map (`git ls-files`-Verified)

- `src/domain/`: [`contracts.ts`](src/domain/contracts.ts), [`machine.ts`](src/domain/machine.ts), [`parser.ts`](src/domain/parser.ts), [`orderDictation.ts`](src/domain/orderDictation.ts), [`patientDoubts.ts`](src/domain/patientDoubts.ts), [`seed.json`](src/domain/seed.json)
- `src/audio/`: [`analyser.ts`](src/audio/analyser.ts), [`controller.ts`](src/audio/controller.ts), [`earcons.ts`](src/audio/earcons.ts), [`release.ts`](src/audio/release.ts), [`speech.ts`](src/audio/speech.ts), [`wav.ts`](src/audio/wav.ts), [`index.ts`](src/audio/index.ts)
- `src/storage/`: [`db.ts`](src/storage/db.ts), [`hash.ts`](src/storage/hash.ts), [`receipts.ts`](src/storage/receipts.ts), [`wardCases.ts`](src/storage/wardCases.ts), [`exports.ts`](src/storage/exports.ts), [`index.ts`](src/storage/index.ts)
- `src/lib/`: [`dischargeCardCanvas.ts`](src/lib/dischargeCardCanvas.ts), [`patientShareLink.ts`](src/lib/patientShareLink.ts), [`repairHints.ts`](src/lib/repairHints.ts), [`scopeInspector.ts`](src/lib/scopeInspector.ts), [`useReveal.ts`](src/lib/useReveal.ts), [`utils.ts`](src/lib/utils.ts)
- `src/frames/`: `Frame1Home.tsx`–`Frame7Receipt.tsx`, `ClinicalStepper.tsx`, `CustomCardDialog.tsx`, `Dialogs.tsx`, `EvidencePanels.tsx`, `NegationScopeDiagram.tsx`, `NurseMotionPrimitives.tsx`, `PatientDoubtsDrawer.tsx`, `PhirPrintPlate.tsx`, `ShellContinuity.tsx`, `VoiceInstrument.tsx`, `WisprDictationPanel.tsx`, `WisprParserSandbox.tsx`, `index.ts`
- `tests/`: `19` Vitest unit files (`tests/*.test.ts`), [`hinglish-p1.json`](tests/fixtures/hinglish-p1.json), and `15` Playwright Chromium spec files (`tests/e2e/*.spec.ts`; `14` on `de6081e`, plus `wispr-teachback-input.spec.ts` added in `cec5ffc`)
- `docs/`: [`ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`PRD.md`](docs/PRD.md), [`DATA_SCHEMA.md`](docs/DATA_SCHEMA.md), [`VOICE_STATE_MACHINE.md`](docs/VOICE_STATE_MACHINE.md), [`HINGLISH_PARSER_SPEC.md`](docs/HINGLISH_PARSER_SPEC.md), [`UI_BLUEPRINT.md`](docs/UI_BLUEPRINT.md), [`ACCEPTANCE_CHECKLIST.md`](docs/ACCEPTANCE_CHECKLIST.md)

---

## 8. Honest Scope & Clinical Boundaries

| Area | Ground-Truth Boundary |
|---|---|
| **Non-PHI Sample Data & Shared Links** | All bundled discharge cards (`morning_tablet`, `eye_drop`, `maternity_label`) and Ward Cases are fictional `SYNTHETIC_RECONSTRUCTION` examples. Never enter names, phone numbers, addresses, diagnoses, or real patient prescriptions. A built-in link carries its card ID. A custom link encodes allowlisted fictional card fields, which may include free text and a ward helpline. Home practice offers no receipt sign-off. Use fictional text in every shared field. |
| **No Clinical Authority or Accreditation** | The software never generates doses, diagnoses patients, or modifies orders. `LAMA` requires the risks-explained checkbox (`lamaRisksExplained`) and a `Show-Me` card (`requiresShowMeCheck`) requires a recorded observation (`showMeStatus`) before sealing — as rehearsal fields only, without implying formal accreditation. |
| **Deterministic Local Scoring vs Live Web Speech & TTS** | TypeScript parsing (`parseMedicalTeachBack`, `parseDictatedWardOrder`) and keyless Evaluator presets run 100% locally in the browser with zero API keys. Optional live microphone rehearsal uses the browser's `SpeechRecognition` engine (which may process audio over vendor speech services online) and requires explicit consent on `F3`. Optional prompt playback uses an available browser voice and may use an online provider; silent/skipped playback keeps the scripted path available. |
| **Shared-Device Storage & Integrity** | Receipts use the IndexedDB database `DischargeTeachBack` (opened by `TeachBackDB`) + UTF-16 sorted canonical JSON + SHA-256 (`MAX_CANONICAL_JSON_DEPTH = 64` + `sha256Portable` fallback). On an unauthenticated shared device without login or hardware keys, digests verify local content integrity and human-attested review — not staff cryptographic authentication. |
| **Physical Hardware Scope** | Audio lock, `>=250 ms` release barrier, `SILENCE_PEAK_RMS_THRESHOLD = 0.004`, and WAV encoding are verified under Vitest and Chromium mocks; noisy physical clinic microphones and native iOS/WhatsApp `.wav` playback require on-device clinical pilot verification. |

## 9. Demo Walkthrough Video
https://www.youtube.com/watch?v=uRoLqJQV0lA
