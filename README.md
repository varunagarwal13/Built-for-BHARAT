# Samajh aaya? · Discharge Teach-Back

A browser-based Hindi/Hinglish teach-back rehearsal using fictional, non-PHI discharge cards.

**Run locally** — `docker compose up --build` → http://localhost:3000 (`3000:80`, no `.env` or API key).
**Live URL** — https://samjha-one.vercel.app/ · **Green Linux Compose CI (`847b949`)** — https://github.com/varunagarwal13/Built-for-BHARAT/actions/runs/46248178541 (Ubuntu 24.04 Linux Compose Smoke).
**60-second judge path** — Try a Recorded Request → Politeness reflex → Start practice → Run sample answer → RED 0/3. Choose another card → Discard rehearsal → Full teach-back and scenario → Elder Self → Start practice → Run sample answer → Agla sawaal → Run sample answer → Review demo. At review, select I checked the answers, then Approve & Seal to open the receipt. Use Skip audio when shown.
**Verification** — 154 Vitest unit tests across 14 suites · 40 Chromium Playwright specs across 10 E2E suites (4 viewports: `1440×900`, `1366×640`, `768×1024`, `375×812`).
**Evaluator & Ward Tools** — 3-Actor Relay (**Doctor Order (Wispr) autofill** via `src/domain/orderDictation.ts` → **Nurse Desk** → isolated **Patient View**), isolated local Ward Cases roster (`samajh_ward_cases_v1`, zero PHI), F2 Custom Ward Card Creator (parameterized `customRegimen`, protocol-consistency guard requiring displayed `order` to match the selected scoring protocol, offline Ward Protocol Pack `.json` with `Scored rehearsal unavailable` inspection/export for mismatched legacy cards), F2 Wispr Parser Sandbox, Saved Receipts Ward Audit `.csv`, and F7 1080×1350 Family Card PNG.
**Speech, Offline Boundary & Architecture** — Offline scripted evaluator and local scoring, Stage A text recovery, and browser Web Speech for the live two-stage path (Wispr Flow Desktop operates as an external OS dictation input); browser-local zero-API-key storage, SHA-256 receipts, 5-second mono PCM16 WAV (at the browser's decoded sample rate), and PNG export (`wispr-flow-import.csv` is a separate 1-column desktop import; live browser Web Speech ASR uses the browser's speech service when online and requires explicit consent disclosure on `F3`). Technical & hospital IT spec: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
**Provenance** — Synthetic reconstructions for rehearsal. Human approval is required. The receipt digest checks local content integrity.

---

## 1. Quick Start (`3000:80`, Zero `.env`, Zero API Keys)

No `.env` file, API key, remote model, or backend service is required.

```sh
docker compose up --build
```

Then open [http://localhost:3000](http://localhost:3000).

- Single exposed host port: `3000:80` (Nginx serving the built Vite + React static bundle).
- Expected Nginx routing (enforced by [`nginx.conf`](nginx.conf) and tested on Ubuntu 24.04 in [`.github/workflows/linux-compose-smoke.yml`](.github/workflows/linux-compose-smoke.yml)):
  - `GET /` → application entry (`F1`, HTTP `200`)
  - `GET /teach-back` → SPA `index.html` fallback (byte-identical to `/`, HTTP `200`)
  - `GET /assets/<bundle>.js` → immutable JS asset (`HTTP 200`, JavaScript MIME)
  - `GET /assets/missing.woff2` → missing asset fails closed (`HTTP 404`)
- Offline air-gapped image save/load:
  ```sh
  docker image save -o discharge-teachback.tar discharge-teachback:1
  docker image load -i discharge-teachback.tar
  docker compose up --no-build --pull never
  ```

---

## 2. Keyless Evaluator Flow & Built-In Tools

In an isolated headless Chromium run with scripted input, the full **60-second judge path** above completed in **1.16 s** wall-clock (`< 60 s`).

1. Open [http://localhost:3000](http://localhost:3000) (`F1`) and click **Try a Recorded Request**.
2. In **Choose a discharge card** (`F2`), test either:
   - **Evaluator presets**: `Full teach-back and scenario` (`full_pass`), `Politeness reflex` (`politeness`), `Dangerous dose conflict` (`dose_conflict`), `Negation trap` (`negation_trap`), or `Noisy or interrupted answer` (`noisy`).
   - **Wispr Parser Sandbox**: a browser-local deterministic input panel directly on `F2` that feeds pasted or dictated text straight into deterministic `parseMedicalTeachBack` (`p1/d1`) and visualizes `±3` Hindi negation scope (`Δ3` in-scope vs `Δ4` stray). It uses no Wispr SDK and has no built-in Wispr Flow ASR runtime.
3. On **Who will answer?** (`F3`), select an observed speaker (**Elder Self** or **Caregiver Co-Verified**) and click **Start practice**.
4. Advance through Stage A (`F4`, **Apne shabdon mein batayein**) and Stage B (`F5`, **Ab kya karenge?**) with **Run sample answer** (**Skip audio** skips optional local voice playback if voices are installed), then click **Review demo**.
5. On **Review before sealing** (`F6`), for physical-technique cards with `Show-Me` enabled (`requiresShowMeCheck`, such as `eye_drop` or inhaler/drop custom cards), the **Show-Me check (AHRQ)** rehearsal field starts unselected and requires an explicit reviewer selection (**Observed safely**, **Corrected at bedside**, or **Caregiver demo**) before sealing; check **I checked the answers** and click **Approve & Seal** to write the canonical receipt (`EVALUATOR_DEMO`, `clipDisposition: "SCRIPTED"`) and SHA-256 digest to IndexedDB (`F7`).
6. On `F7` **Verified Receipt**, inspect the digest and raw evidence, re-run **Verify again**, or generate/download the client-side **1080×1350 Family Card PNG** (`Download family card` / `Preview family card`; blocked automatically if receipt integrity fails).

---

## 3. Deterministic Indic NLU, Doctor Dictation & Adversarial Hardening

`parseMedicalTeachBack(input: ParseInput): ParseResult` in [`src/domain/parser.ts`](src/domain/parser.ts) and `parseDictatedWardOrder(rawText: string)` in [`src/domain/orderDictation.ts`](src/domain/orderDictation.ts) are pure, stateless, and synchronous:

- Preserves raw UTF-16 spans, punctuation, Roman/Devanagari tokens, and `±3`-token clause negation scope without hallucinating missing slots or choosing between conflicting ASR alternatives.
- Separates core 3-slot teach-back comprehension (`dose_qty`, `timing_food`, `prohibition_or_redflag`) from explicit `frequency` when specified on a card, supports parameterized `customRegimen` cards (`route`, `timing`, `frequencyPerDay`, `doseUnits`), enforces bare old-medicine continuation detection on `STOP_OLD_MED`, and flags Bidi RTL override controls as `AMBIGUOUS`.
- Enables deterministic Doctor Order (`1-0-1`, `0-0-1`, `0.5-0-0`, Hinglish/Devanagari) extraction in [`src/domain/orderDictation.ts`](src/domain/orderDictation.ts) with fail-closed conflict detection, ZWJ/Bidi stripping, and pre-filled Custom Ward Card creation.
- Enforces Stage B independence (`READY` on Stage A never satisfies Stage B, and conflicting immediate actions veto `ASK_NURSE`).
- Maps authorized clinician aliases (`"doctor"`, `"डॉक्टर"`, `"डाक्टर"`) onto the `nurse` lexeme (`d1`).

Run the deterministic unit, clinical-safety, security, and audio-race Vitest suites:

```sh
npm test
```

---

## 4. Wispr Flow 60-Word Medical Dictionary Export

Click **Export Wispr Flow 60-Word Medical Dictionary** on `F1` to preview or export the bundled 60-entry `d1` vocabulary ([`src/domain/seed.json`](src/domain/seed.json)):

- **Download Wispr Flow import CSV** (`wispr-flow-import.csv`): headerless, no-BOM, 1-column UTF-8 CSV (60 unique preferred Roman terms in seed order) formatted for Wispr Flow Desktop bulk import (`<= 2` headerless columns). CSV structure is verified locally against the seed; import inside the Wispr Flow Desktop client itself has not been tested in this environment.
- **Download CSV** (`wispr-medical-dictionary-d1.csv`): 61-line 4-column **reference CSV** (`id,roman,devanagari,aliases`) retaining IDs, Devanagari spellings, and pipe-joined aliases (including `doctor`, `डॉक्टर`, and `डाक्टर` on `nurse`).
- **Download TXT** (`wispr-medical-dictionary-d1.txt`): newline-delimited list of the 60 preferred Roman terms in seed order.

All parser rules and UI paths run from the bundled local seed cleanly whether or not Wispr Flow is installed.

---

## 5. Non-PHI Sample Provenance & Limitations

- **Fictional synthetic samples only**: all three active cards (`morning_tablet`, `eye_drop`, `maternity_label`, `version: 1`) are non-PHI **synthetic reconstructions** (`SYNTHETIC_RECONSTRUCTION`) created for software demonstration and teach-back rehearsal. No clinical review sign-off, hospital accreditation, institution endorsement, outcome claim, or real participant field evaluation accompanies this repository.
- **Custom card instruction consistency & Show-Me rehearsal field**: custom cards enforce exact wording alignment between the displayed Hindi/Hinglish instruction (`order`) and the selected scoring protocol or structured `customRegimen` before rehearsal begins (legacy imported pack mismatches display `Scored rehearsal unavailable` for inspection/export only). On `F6`, when enabled on a physical-technique card (`requiresShowMeCheck`), `Show-Me check (AHRQ)` starts unselected with no default preselection and requires an explicit reviewer choice (`Observed safely`, `Corrected at bedside`, or `Caregiver demo`) before sealing.
- **No medical advice or ordering**: the software never calculates doses, recommends regimens, diagnoses conditions, or alters discharge orders. Human review at `F6` is required before sealing any rehearsal.
- **Live microphone & phone behavior unverified in physical hardware**: the single-stream ownership lock, `>=250 ms` ASR-end release barrier, and 5-second mono PCM16 WAV (at the browser's decoded sample rate) encoder are covered under Vitest unit tests and Chromium mock doubles; live Android/iOS microphone capture, background-noise speech recognition accuracy, and native phone/WhatsApp WAV playback remain unverified on physical mobile devices.
- **Web Speech notice**: Live mode (`F3`→`F5`), if enabled by a user, relies on the browser's built-in `SpeechRecognition` engine, which may transmit audio over browser vendor services and requires explicit consent disclosure on `F3`.
- **Shared-device storage boundary**: IndexedDB receipts (`TeachBackDB`), canonical JSON encoding, and SHA-256 verification detect local tampering or corruption offline, but on an unauthenticated shared device without hardware-backed keys, digests certify local content integrity only — they cannot prove staff identity or prevent device-level deletion.

---

## 6. Local Verification Commands

Run cleanly in order from repository root (verified against [`package.json`](package.json) scripts; see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for full state machine, NLU, and interop schemas):

```sh
npm ci
npm run typecheck
npm test
npm run build
docker compose config
npx playwright test --reporter=list
```

Local dev / preview servers:

```sh
npm run dev      # Vite dev server
npm run preview  # Serves compiled dist/ locally
```
