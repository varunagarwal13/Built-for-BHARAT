# Discharge Teach-Back · Architecture

## Data path and trust boundary

Nginx serves a static Vite build. React holds one in-memory rehearsal. Live final segments and bundled evaluator turns enter the same `parseMedicalTeachBack(input: ParseInput): ParseResult`. The reducer checks the current question, respondent and revision, appends the evidence and decides which control to expose. The counselor path records a human observation and can exit without any machine score. Only the review screen may request a durable commit. The compiled app never sends a transcript, recording or receipt to an application server.

A browser may send *live* speech to its recognition provider. Show “Browser speech may be processed online. Use only this sample.” before consent. Optional prompt playback uses an available browser voice and may use an online provider; silent/skipped playback keeps the scripted path available. Runtime imports, font CSS, icons and seed data must resolve from the same build. Google Antigravity, Context7, Playwright MCP and the shadcn registry are build-time authoring tools. [Browser speech processing](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API) · [SpeechSynthesisVoice](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice)

## Binding a turn

The reducer issues a fresh numeric token for each input/playback request. Each callback captures that token and the session ID. Ignore callbacks whose token, session, speaker or active stage changed. Only explicit taps can start an input, advance past review or approve. The controller owns resources outside React render. Register cleanup for unmount, route departure, pagehide, visibility loss, permission revocation and track ended. Discard a take interrupted during recording. A hidden tab can delay timers.

At F3, detect secure context and the unprefixed or webkit-prefixed SpeechRecognition constructor. Set lang to hi-IN or en-IN, interimResults to true, continuous to true where supported and request up to three alternatives. Some engines provide only one. Use the best transcript as raw text; if available alternatives disagree on dose, frequency, negation or scenario action, mark the turn uncertain. Never choose the hypothesis closest to the order. Treat browser confidence as a hint. Index final segments by recognition run and result index so repeated result events cannot duplicate “do.” Interim and missing finals cannot be scored. On natural end retain known finals and allow a new user-initiated segment. At “Jawab poora,” stop, drain the current run through end and then parse a frozen snapshot. Ignore stale interim events.

The parser keeps original offsets, limits negation to the current clause, and resolves number–unit and frequency phrases separately. One pure entry point covers both stages. The reducer must receive independent Stage B evidence after READY, and must check both gates again at F6. A TTS utterance's text never enters the live recognizer input adapter. The evaluator submits its seed string exactly once at synthesis end, skip, error or bounded synthesis timeout.

## One microphone owner

| Moment | Owner and allowed effects |
|---|---|
| Prompt or clip playback | Output only. Close the prior input first. Stop and drain output before opening input. On a cancelled prompt without a trustworthy end signal, keep live capture off and offer silent text/retry. |
| Stage A, repair or Stage B | Recognition is the sole input owner. Use result activity to show a textual listening indicator. No getUserMedia call, live level meter, recorder, TTS, oscillator or reminder playback. |
| Question finished | Stop once if active. Await the matched run's actual end. In the standalone `armRelease` reference example below, a `2,000 ms` (`timeoutMs = 2000`) fallback is an illustrative error boundary (never an end substitute), while `AudioController` (`src/audio/controller.ts`) binds `createReleaseLatch(recognition, { timeoutMs: STOP_WATCHDOG_MS })` with `STOP_WATCHDOG_MS = 1_200` and `ERROR_END_WATCHDOG_MS = 450`. After all ASR ends, wait at least 250 ms measured from end. Elapsed gaps already spent reading a screen count. |
| Passed A+B, record tap | Require the same respondent, consent, visible tab and a free owner. Use one new getUserMedia({audio:true}) stream. The recorder and the analyser share it. Never monitor the mic through speakers. Handle unsupported APIs or a denied/busy device with retry or explicit clip omission. |
| Stop, cancel or failure | Stop recorder once, wait for final dataavailable and stop, stop every stream track, disconnect analyser/source, close owned AudioContexts and clear handlers/timers. Dispose any late-arriving stream immediately. A failed stop or timeout discards the entire take. |

**Release barrier reference.** Attach the latch immediately after constructing the recognizer and before start(). Retain the returned function for the current run. Call it when a final turn requires shutdown; retain the completed promise and end timestamp until a new recognizer starts. A recorder request must await the latest successful barrier. Mark an errored turn unscorable regardless of whether end eventually arrives. end means the service disconnected; 250 ms is a conservative app setting and a device may remain busy. [Recognition end event](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/end_event) · [Mic permissions and secure context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

```ts
export function armRelease(recognition: EventTarget & { stop(): void }) {
  let endedAt: number | undefined
  let requested = false
  const ended = new Promise<void>((resolve) => {
    recognition.addEventListener("end", () => {
      endedAt = performance.now()
      resolve()
    }, { once: true })
  })
  return async function release(): Promise<void> {
    if (!requested && endedAt === undefined) {
      requested = true
      recognition.stop()
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([ended, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Recognition end missing")), 2000)
      })])
    } finally {
      clearTimeout(timer)
    }
    const remaining = Math.max(0, 250 - (performance.now() - endedAt!))
    if (remaining > 0) await new Promise<void>(r => setTimeout(r, Math.ceil(remaining)))
  }
}
```

> **Implementation note (`src/audio/release.ts` vs `src/audio/controller.ts`):** The reference snippet above illustrates the standalone `2,000 ms` timeout default implemented in [`src/audio/release.ts`](../src/audio/release.ts); the active capture controller overrides this with `STOP_WATCHDOG_MS = 1_200` (`ERROR_END_WATCHDOG_MS = 450`).

Keep a synchronous owner reservation around every async acquisition. On `NotAllowedError` show the permission fallback. On `NotReadableError` release all owned tracks, keep ASR disabled and offer an explicit retry. If a permission dialog stays open, allow cancellation via a generation change. When a superseded getUserMedia promise eventually resolves, stop its tracks without attaching a recorder. Missing ASR end disables recording for that run. Assisted and evaluator paths remain accessible. HTTP LAN uses these paths even if pure-TS hashing works.

## Record and check the reminder

1. After A+B and release, the record tap grants separate permission for local clip storage. Resume a gesture-created AudioContext where required. If no audio input is available, allow recording to be declined or marked unavailable.
2. Choose the first supported type from audio/webm;codecs=opus, audio/mp4, audio/webm and audio/ogg;codecs=opus. If explicit candidates fail, try the browser default constructor once. Use the actual recorder.mimeType or the first nonempty chunk's type when forming the Blob. A format being recordable does not guarantee this browser can decode it.
3. Arm start, dataavailable, stop and error listeners **before** calling start(). Collect only nonempty chunks. Show “Preparing microphone” while the recorder starts. Begin the silent countdown and the 5,000 ms stop timer at the recorder's actual **start event**. Startup latency can consume part of the take if the timer starts at the method call. On startup timeout discard the take, including late events. Confirm track liveness, actual elapsed time and decoded duration. Cancel on backgrounding. Treat zero-byte output, suspended audio analysis, large timer drift or early track loss as a failed capture.
4. For the level display attach createMediaStreamSource(stream) → AnalyserNode (fftSize 1024), without an audible destination. Read Float32 time-domain samples about every 100 ms. Display quiet/activity/overload using RMS and near-full-scale sample count. Implemented thresholds in [`src/audio/analyser.ts`](../src/audio/analyser.ts): `SILENCE_PEAK_RMS_THRESHOLD = 0.004` for the whole take, or `CLIPPING_TOTAL_FRAME_FRACTION = 0.2` (20% of analysed frames) with over `CLIPPING_FRAME_SAMPLE_FRACTION = 0.05` (5% of samples) at `|x| >= 0.99` (`CLIPPING_SAMPLE_THRESHOLD`). Never set linguistic quality or clinical status from volume. Tremor, accent and a slow voice are not failure conditions.
5. Decode the complete container. The encoder accepts 4.90–5.25 seconds for capture/codec tolerance, trims excess tail and zero-pads at most 100 ms for an exact five-second file. Do not accept an interrupted take merely because its duration fits. Keep the encoded WAV only. Require a complete review listen and the content confirmation at F6. If the sentence does not fit, capture a shorter complete phrase or omit the clip. [Complete-buffer decode](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) · [Recorder chunk delivery](https://www.w3.org/TR/mediastream-recording/)

### PCM encoder

The following module uses a caller-owned context. The caller closes it in finally after decoding. Output is mono, 16-bit signed PCM, little endian, using the decoded sample rate. RIFF size equals file size minus eight. The data chunk begins at offset 44.

```ts
export async function encodeWav(container: Blob, context: BaseAudioContext): Promise<Blob> {
  const audio = await context.decodeAudioData(await container.arrayBuffer())
  if (audio.duration < 4.9 || audio.duration > 5.25) throw new Error("Retake five seconds")
  const frames = 5 * audio.sampleRate
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  if (channels.length === 0) throw new Error("No audio channel")
  const bytes = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(bytes)
  const tag = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }
  tag(0, "RIFF")
  view.setUint32(4, bytes.byteLength - 8, true)
  tag(8, "WAVE")
  tag(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, audio.sampleRate, true)
  view.setUint32(28, audio.sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, "data")
  view.setUint32(40, frames * 2, true)
  const available = Math.min(frames, audio.length)
  for (let i = 0; i < available; i++) {
    let sum = 0
    for (const channel of channels) sum += channel[i]
    const mono = Math.max(-1, Math.min(1, sum / channels.length))
    if (!Number.isFinite(mono)) throw new Error("Invalid audio sample")
    const pcm = Math.round(mono * (mono < 0 ? 32768 : 32767))
    view.setInt16(44 + 2 * i, pcm, true)
  }
  return new Blob([bytes], { type: "audio/wav" })
}
```

Preview the actual WAV through an audio element or a button controlling one. Clear old object URLs after replacement/unmount, and after the download has begun. Export an ordinary WAV file that the family can attach; the app never sends a WhatsApp message. Inline player support on each WhatsApp/iOS/device combination is a device acceptance item.

## Three audible cues

Synthesize short, low-gain sine tones in a resumed AudioContext, with 8 ms attack/release and peak gain 0.05. Supply a visible equivalent for every cue. (1) Mic Live: 600 Hz for 65 ms immediately **before** recognition begins. (2) Slot result: 400→300 Hz for a blocked turn or 500→650 Hz for a matched turn, two 65 ms tones after recognition ends. (3) Receipt sealed: 520→660→780 Hz, 55 ms per tone, after the approved write commits. A follow-up save has a neutral text confirmation. Disallow cue overlap with speech, ASR and the recorder. Await output completion plus a 250 ms quiet gap before input. Autoplay denial leaves the visual cues in place. An OS screen reader can also emit speech; offer the manual start tap once the prompt has finished.

## Canonical receipts

Persist v1 plain JSON only. Keys sort recursively by UTF-16 code units, arrays retain order, numbers are finite numbers, with negative zero normalized to zero, nested up to depth cap 64 (`MAX_CANONICAL_JSON_DEPTH = 64`), timestamps are UTC ISO strings and absence is explicit null. The raw transcript remains exactly as captured, including its script; normalization belongs to parsing. UTF-8 encode the resulting string. Hash the complete PCM file separately and include that hex digest, byte length, sample rate, duration and speaker in the sealed payload. Exclude the receipt digest itself. Store the outer SHA-256 as 64 lowercase ASCII hex characters. Avoid hashing a Blob URL, JSON indentation or unordered database rows.

```ts
const MAX_CANONICAL_JSON_DEPTH = 64

function serializeCanonicalJson(value: unknown, depth: number): string {
  if (depth > MAX_CANONICAL_JSON_DEPTH) {
    throw new TypeError("Receipt JSON exceeds maximum nesting depth")
  }
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value)
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return JSON.stringify(Object.is(value, -0) ? 0 : value)
  }
  if (Array.isArray(value)) {
    return "[" + Array.from(value, item => serializeCanonicalJson(item, depth + 1)).join(",") + "]"
  }
  if (typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const obj = value as Record<string, unknown>
    return "{" + Object.keys(obj).sort().map(key =>
      JSON.stringify(key) + ":" + serializeCanonicalJson(obj[key], depth + 1)
    ).join(",") + "}"
  }
  throw new TypeError("Receipt contains a non-JSON value")
}

export function canonicalJSON(value: unknown): string {
  return serializeCanonicalJson(value, 0)
}
```

> **Runtime implementation (`src/storage/hash.ts`):** [`src/storage/hash.ts`](../src/storage/hash.ts) serializes finite numbers (`Number.isFinite`, with negative zero normalized to zero, while `NaN` and `Infinity` fail closed) and enforces `MAX_CANONICAL_JSON_DEPTH = 64`, supporting fractional custom regimens (such as `doseUnits: 0.5`) while preserving bit-for-bit SHA-256 parity on integer receipts.

### SHA-256, native and portable

Both paths take bytes. The fallback uses 64 SHA-256 rounds per 512-bit block and the big-endian 64-bit bit length. The input size in this app is bounded by a receipt or one short WAV. Never substitute a noncryptographic checksum. [NIST Secure Hash Standard](https://www.nist.gov/publications/secure-hash-standard) · [SubtleCrypto secure context](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto)

```ts
const roundConstants = Uint32Array.of(
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
)
const rotate = (word: number, bits: number) => (word >>> bits) | (word << (32 - bits))

export function sha256Portable(input: Uint8Array): string {
  const padded = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64)
  padded.set(input)
  padded[input.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setBigUint64(padded.length - 8, BigInt(input.length) * 8n, false)
  const hash = Uint32Array.of(0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
    0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19)
  const words = new Uint32Array(64)
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(block + 4 * i, false)
    for (let i = 16; i < 64; i++) {
      const x = words[i - 15], y = words[i - 2]
      const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)
      const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10)
      words[i] = words[i - 16] + s0 + words[i - 7] + s1
    }
    let [a,b,c,d,e,f,g,h] = hash
    for (let i = 0; i < 64; i++) {
      const choice = (e & f) ^ (~e & g)
      const majority = (a & b) ^ (a & c) ^ (b & c)
      const upper1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)
      const upper0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)
      const t1 = (h + upper1 + choice + roundConstants[i] + words[i]) >>> 0
      const t2 = (upper0 + majority) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    const working = [a,b,c,d,e,f,g,h]
    for (let i = 0; i < 8; i++) hash[i] += working[i]
  }
  return Array.from(hash, word => word.toString(16).padStart(8, "0")).join("")
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (subtle?.digest) {
    try {
      const digest = await subtle.digest("SHA-256", new Uint8Array(bytes))
      return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("")
    } catch {
      // The browser may expose the interface while disabling the operation.
    }
  }
  return sha256Portable(bytes)
}
```

For IDs use 16 bytes from crypto.getRandomValues, serialized as 32 lowercase hex digits. A weak random fallback is unnecessary: block the save with a clear storage error if the browser lacks randomness. A local digest makes independent comparison possible. A device owner can rewrite a payload and rehash it. This prototype has no hospital identity provider, trusted timestamp or signing key.

Compute canonical bytes and WAV hash before opening the Dexie write transaction against the IndexedDB database `DischargeTeachBack` (opened by `TeachBackDB`). Commit the payload and optional audio together using `add()`. Validation failures (invalid shape or WAV/`ClipMeta` mismatch) and `ReceiptConflictError` remain errors and keep the session in F6 for retry or inspection. Eligible IndexedDB storage failures (such as private-browsing blocks or quota errors) retain the verified record in session-scoped `WeakMap` memory (`fallbackMemory: true`), transition to F7, and surface an explicit disclosure to download JSON/PNG before closing the tab. File 4 defines idempotency, validation and the two tables. On readback, validate structure before hashing and compare the indexed envelope fields with the payload. Block reminder playback on any mismatch.

## Exact deployment files

### Dockerfile

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80
```

### nginx.conf

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;
    location /assets/ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache";
    }
}
```

### docker-compose.yml

```yaml
services:
  web:
    image: discharge-teachback:1
    build: .
    pull_policy: never
    ports:
      - "3000:80"
```

### .env.example

```dotenv
# Optional example placeholders. The application does not read these.
EXAMPLE_SITE_LABEL=replace-with-demo-label
EXAMPLE_REVIEWER_ROLE=replace-with-demo-role
```

Also commit a .dockerignore excluding node_modules, dist, .git, .env, .env.*, test-results and playwright-report, with !.env.example last. This keeps host-native modules and local configuration out of the Linux build. Commit the lockfile generated for the chosen React 19 / compatible Vite toolchain; use Node 22.12 or newer within major 22 and ES2022+DOM in TypeScript. Set package.json build script to `tsc --noEmit -p tsconfig.app.json && vite build`. Put Fontsource imports, including Instrument Serif 400 italic, in the app entry. [Vite requirements](https://vite.dev/guide/) · [shadcn Vite integration](https://ui.shadcn.com/docs/installation/vite)

**Clean start.** With no .env, run `docker compose up --build` and open http://localhost:3000. GET /review should return the SPA; a missing /assets/ file should return 404. Browser navigation without a live draft redirects to F2. A second service, Vite dev port, proxy API or backend health port would break the single-port evaluation.

**Air-gapped start.** A first build needs cached or downloadable base images and npm dependencies. On a connected machine build for the judge's OS/CPU architecture, run `docker image save -o discharge-teachback.tar discharge-teachback:1` and transfer the saved image and compose file. Run `docker image load -i discharge-teachback.tar` then `docker compose up --no-build --pull never`. Keep the container reachable from the browser and disconnect WAN. Exercise all five bundled presets, deterministic local `Common doubts · सवाल` drawers, and pure-TS `sha256Portable` fallback. Optional prompt playback uses an available browser voice and may use an online provider; silent/skipped playback keeps the scripted path available. This covers an offline evaluator cleanly without implying a cold registry build or live browser vendor `SpeechRecognition` works offline. [Docker image save](https://docs.docker.com/reference/cli/docker/image/save/)

## State Machine, Role Isolation & Clinical Exit Paths

Implemented in [`src/domain/machine.ts`](../src/domain/machine.ts) (`Doctor | Nurse | Patient` console tabs + Patient Home-Link isolation in `App.tsx` and `F2`–`F6`):

| Frame | Legal `VoiceState` values | Key Clinical Invariants & Exit Paths |
|---|---|---|
| `F1`–`F3` | `"setup"` | Card selection & Doctor Wispr order relay (`F2`), Dual-View bedside handoff (`Nurse Desk` <-> `Patient View`) with isolated `samajh_ward_cases_v1` demo roster. Opening the unassigned Patient tab shows a patient-only empty state (`No discharge card assigned yet`) with zero staff buttons until a card is handed over or opened via a patient link, while keeping the top role tabs visible for switching back. Shared-device assigned Patient views expose **Clinician Exit** -> Nurse Desk. Home Re-Practice links (`?mode=patient`, [`src/lib/patientShareLink.ts`](../src/lib/patientShareLink.ts), `MAX_PATIENT_LINK_CUSTOM_BYTES = 2048`, zero IndexedDB creation) isolate patient practice with quiet `Home` (`Exit home practice`) / invalid-link `"Go to Home"` returning to Public Home `/` (`F1`): a built-in link carries its card ID, a custom link encodes allowlisted fictional card fields (which may include free text and a ward helpline), Home practice offers no receipt sign-off, and users must enter fictional text in every shared field. `F3` renders `"Who is speaking? · कौन बोल रहा है?"` + `Common doubts · सवाल` ([`src/domain/patientDoubts.ts`](../src/domain/patientDoubts.ts)) strictly in Patient views while keeping `"Observed speaker"` + `Ward card details` scoped to clinical views. |
| `F4` (Stage A) | `"a_ready" \| "a_listening" \| "a_review" \| "a_repair"` | Courtesy-only responses (`POLITENESS_ONLY`) score `RED 0/3` and cannot advance to `F5`. [`src/lib/repairHints.ts`](../src/lib/repairHints.ts) (`getStageARepairHint`) surfaces plain bilingual conflict (`सुधारें`) and gap (`बाकी है`) lines directly above `"Dobara samjhaayein"` while returning `null` on `READY`, `UNCLEAR / NO_SIGNAL`, and `POLITENESS_ONLY`. Up to `MAX_REPAIR_CYCLES = 2` repairs are allowed; a failed 3rd attempt routes automatically via `transitionToAssisted` to `F6` (`assisted_review`), never `GREEN`. Home-link `Home` exit runs guarded `ExitDraftDialog` + synchronous audio teardown when a draft is active and exits to `/`. |
| `F5` (Stage B + WAV) | `"b_ready" \| "b_listening" \| "b_review" \| "mic_release" \| "clip_ready" \| "clip_recording" \| "clip_encoding" \| "clip_review"` | Stage B requires an independent scenario pass (`GREEN`); veto actions override `ASK_NURSE`. [`src/lib/repairHints.ts`](../src/lib/repairHints.ts) (`getStageBRepairHint`) uses an exhaustive `StageBActionCode` map across built-in and `customRegimen` cards (`BEFORE_FOOD`, `AFTER_FOOD`, `BEDTIME`, `STOP_OLD_MED`); `getReminderCue` places one compact card-aware cue directly above `"Record five seconds"` in `clip_ready`. Exceeding `MAX_REPAIR_CYCLES = 2` transitions automatically to `F6` `assisted_review`. |
| `F6` (Clinical Review) | `"nurse_review" \| "assisted_review" \| "committing"` | Nurse review (gated behind explicit **Clinician Exit** takeover on shared-device Patient hand-offs) requires answer confirmation, end-to-end WAV playback check if `clipDisposition === "ATTACHED"`, `lamaRisksExplained: true` when `dischargeType === "LAMA"` (risks-explained checkbox), and a recorded **Show-Me check (AHRQ)** observation (`OBSERVED_SAFE \| CORRECTED_AT_BEDSIDE \| CAREGIVER_DEMO`) when `template.requiresShowMeCheck === true` (both required rehearsal fields before sealing, without implying formal accreditation), plus optional non-PHI `caseContext` / `nurseIdDemo`. Home-link sessions render a local-only **Practice complete** card (`Approve & Seal` absent, **Practice again**, **Common doubts · सवाल**, **Exit home practice** -> `/`). Assisted exit commits unverified `ASSISTED_FOLLOWUP` (`kind`, `acceptedA: null`, `acceptedB: null`, `role: "COUNSELOR"`). |
| `F7` (Sealed Receipt) | `"closed"` | Displays canonical SHA-256 verification, **Verify again**, JSON envelope download, WAV playback/download, `1080×1350` PNG Family Card export (`canExportFamilyCard` blocks tampered/unverified receipts), **Local storage unavailable** export disclosure when `fallbackMemory: true`, and **Copy Patient Link** (built-in links carry the card ID; custom links encode allowlisted fictional card fields including free text and a ward helpline; use fictional text in every shared field). |

## 3-Layer Indic NLU, Voice Hardening & Parameterized Regimen Engine

Implemented purely and synchronously in [`src/domain/parser.ts`](../src/domain/parser.ts) (`parseMedicalTeachBack(input: ParseInput): ParseResult`) and [`src/domain/orderDictation.ts`](../src/domain/orderDictation.ts) (`parseDictatedWardOrder(rawText: string)`):

- **Input Bounds:** Utterances beyond `MAX_PARSER_INPUT_CHARS = 2000` UTF-16 code units fail closed immediately with `outcome: "UNCLEAR", reason: "NO_SIGNAL"` before normalization (zero incomplete prefix scoring). `parseDictatedWardOrder` bounds raw doctor dictation to `MAX_ORDER_DICTATION_CHARS = 500`.
- **Orthography, Algorithmic Phonetic Lookup & Verb Stemming (`parser.ts`):** Applies Unicode `NFC`, strips ZWJ/ZWNJ/Bidi format marks, maps Devanagari digits (`०–९`->`0–9`) and fractions (`½`/`¼`), splits joined Devanagari compounds (`splitIndicCompoundWord`: `खालीपेट`, `एकसाथ`, `दोबार`, `आइड्रॉप`, etc.) preserving half-open UTF-16 code-unit offsets into the original string, canonicalizes clinical vocabulary phonetically via `indicPhoneticKey` (with strict `PHONETIC_SAFETY_EXCLUSIONS` blocking numbers, negators, opposites, and pronouns), applies algorithmic Hindi verb conjugation lookup (`matchHindiVerbStem`), and enforces unit/context disambiguation (`resolveContextualTokens`: biomarker-safe `लेवल→लेबल`, unit-guarded `आदि/आदी→आधी`, perfective meal guard `नाश्ता खा लिया`).
- **Clause & Clinical Safety Guards (`parser.ts`):** Evaluates `±3`-token negation scope (`resolveNegationAndScope`), `अगर...तो` conditional clause boundaries, flags double-negations/hedges/questions/reported speech/Bidi overrides as `AMBIGUITY`, catches overdose tuples, protects `isClinicianAddressClause`, and isolates Stage B from Stage A (`evaluateCustomRegimenTeachBack` + `STOP_OLD_MED` guards).
- **Android Chrome `SpeechRecognition` Hardening ([`src/audio/speech.ts`](../src/audio/speech.ts)):** `mergeFinalSegments` deduplicates boundary overlaps (`dawa nahi dawa nahi`), while `reconcileAlternatives`, `alternativesDisagree`, and `SegmentAccumulator` handle `maxAlternatives = 3` hypotheses without overwriting clinical conflicts or negations.
- **Adding New Indian Language Packs:** Supply a 60-lexeme `Seed` bundle validated by `validateSeed()` (zero post-normalization alias collisions), extend orthographic/stem tables carefully with whole-token/safety-excluded rules, and verify against fixture and adversarial suites.

## External Interop Schemas

### 1. Canonical SHA-256 `ReceiptPayload` & `SessionRecord`
Defined in [`src/domain/contracts.ts`](../src/domain/contracts.ts), [`src/storage/db.ts`](../src/storage/db.ts), [`src/storage/hash.ts`](../src/storage/hash.ts), and [`src/storage/receipts.ts`](../src/storage/receipts.ts):
- **Envelope:** `{ sessionId (32 hex), createdAt (UTC ISO-Z), templateId ("morning_tablet" | "eye_drop" | "maternity_label"), kind ("LIVE_REHEARSAL" | "EVALUATOR_DEMO" | "ASSISTED_FOLLOWUP"), payload: ReceiptPayload, sha256 (64 hex) }`.
- **`ReceiptPayload` optional/audit fields:** Includes `turns`, `repairs`, `acceptedA`, `acceptedB`, `clipDisposition`, `clip`, `review`, optional `dischargeType`, `lamaRisksExplained`, `showMeStatus`, `cardSnapshot`, `caseContext`, and `template.customRegimen` (optional keys omitted when unset/empty for backward canonical SHA-256 byte compatibility).
- **Isolated Ward Cases Store (`samajh_ward_cases_v1`):** Defined in [`src/storage/wardCases.ts`](../src/storage/wardCases.ts); keeps non-PHI demo ward assignments (`bedCaseLabel`, `treatingDoctorDemo`, `procedureNote`, valid calendar `YYYY-MM-DD` `admissionDate`/`dischargeDate` validated with `dischargeDate >= admissionDate`, `assignedTemplateId`, `followUpStatus`) strictly separate from the append-only IndexedDB database `DischargeTeachBack` (opened by `TeachBackDB`), with session-scoped memory fallback when IndexedDB is unavailable.
- **Canonicalization & Independent Verification:** `canonicalJSON` recursively sorts object keys by UTF-16 code units with depth cap `64` (`MAX_CANONICAL_JSON_DEPTH = 64`), preserves array order, and serializes finite numbers (`Number.isFinite`), with negative zero normalized to zero (allowing `0.5` tablet doses while rejecting `NaN`/`Infinity`). `validateSessionRecord` enforces non-null turn/repair objects, calendar/date-order checks on `caseContext`, and rejects own `__proto__`/`constructor`/`prototype` keys fail-closed. `sha256Hex` uses Web Crypto `crypto.subtle.digest` with automatic pure-TS NIST `sha256Portable` fallback on non-HTTPS LAN origins.

### 2. Offline Ward Protocol Pack (`.json` · `samajh-ward-pack-v1`)
Defined in [`src/frames/CustomCardDialog.tsx`](../src/frames/CustomCardDialog.tsx):
- **Schema:** `{ schema: "samajh-ward-pack-v1", exportedAt: string, cards: SavedCustomCardEntry[] }` (`templateId`, `title` `3–60`, `order` `10–180`, optional `titleHi` `<= 60`, `medicationChange`, `stoppedMedicineNote` `<= 100`, `redFlagWarning` `<= 120`, `followUpWindow` `<= 60`, `wardHelpline` `<= 40`, `requiresShowMeCheck`, `customRegimen`).
- **Validation Limits:** File picker rejects non-`.json` files and files `> 256 KB` (`MAX_WARD_PACK_BYTES = 262144`) pre-parse; packs are capped at `25` cards (`MAX_WARD_PACK_CARDS`), stripped of ASCII control chars, deduplicated cleanly, and stripped of internal `fromPack` flags on export.

### 3. Ward Shift Audit CSV (`src/storage/exports.ts`)
- **Format:** UTF-8 with BOM (`\uFEFF`), RFC-4180 quoting, and `sanitizeCsvFormulaCell` neutralizing both start-of-cell (`[=+\-@\t\r]` / trimmed `[=+\-@]`) and embedded post-newline (`(\r\n|\r|\n)([ \t]*[=+\-@]|\t)`) formula prefixes with `'`.
- **Columns (`WARD_AUDIT_HEADERS`, 13 columns):** `receiptId,sealedAt,cardId,cardTitle,dischargeType,lamaRisksExplained,outcome,politenessTrapCaught,repairCycles,showMeStatus,elapsedSeconds,sha256Prefix,integrityStatus`.
- **Metrics & Tamper Isolation:** `elapsedSeconds = Math.max(0, Math.round((Date.parse(createdAt) - Date.parse(turns[0].at)) / 1000))`. Final row (`SHIFT_SUMMARY`, 13 columns padded) reports `Rehearsal Receipts`, `First-Pass Green %`, `Politeness Catches`, `LAMA Count`, and `Median Elapsed Seconds`; records failing `verifyReceiptSync` emit `TAMPERED` / `TAMPERED_UNVERIFIABLE` and are excluded from verified KPI numerators (`firstPassGreenPct`, `politenessCatches`, `lamaCount`).

### 4. Wispr Flow Bulk Import CSV (`wispr-flow-import.csv`)
- **Format (`buildWisprFlowImportCsv`):** Headerless, **no UTF-8 BOM**, strictly `1` column per row (`60` preferred Roman clinical terms from `SEED.lexicon`, newline-terminated). Companion exports in [`DictionaryDialog`](../src/frames/Dialogs.tsx) provide `wispr-medical-dictionary-d1.csv` (`id,roman,devanagari,aliases` with pipe-joined aliases) and `wispr-medical-dictionary-d1.txt`.

## Resilience & Fallback Matrix

| Failure Mode | Trigger | Deterministic Safe Behavior |
|---|---|---|
| Live ASR outage / hung stop | `SpeechRecognition` `network` / `not-allowed` / `aborted` / >`1,200 ms` stop hang | `STOP_WATCHDOG_MS = 1_200` + `ERROR_END_WATCHDOG_MS = 450`; preserves partial finals/interim text (`getCombinedPreservedText()`) into editable `#f4-fallback-transcript` (`F4`) and `#f5-fallback-transcript` (`F5`, `maxLength={2000}` on error fallback; untruncated in on-demand [`WisprDictationPanel`](../src/frames/WisprDictationPanel.tsx) for `SAM-01` parity). |
| Invalid or tampered `?mode=patient` link | Unrecognized card ID, control/Bidi chars, `> 2048` UTF-8 bytes, invalid payload | `parsePatientShareUrl` fails closed (`kind: "invalid"`) -> `Patient link unavailable` on `F2` with `"Go to Home"` routing to `/` (`F1`), never silently falling back to a default card or opening Nurse Desk. |
| Earcon overlap or silent 5s WAV | Rapid `Prepare reminder` tap during `SLOT_RESULT`, or `peakRms < 0.004` | `confirmHardwareRelease()` & `handlePrepareReminder()` cancel active `OUTPUT` first; `SILENCE_PEAK_RMS_THRESHOLD = 0.004` rejects silent takes with explicit retake or omit-clip option. |
| IndexedDB blocked or quota exceeded | Private browsing `SecurityError` / `QuotaExceededError` | Eligible IndexedDB storage failures retain the verified record in WeakMap-scoped session memory (`receipts.ts`, `fallbackMemory: true`), transition `F6 -> F7`, and surface the F7 export disclosure (`"Local storage unavailable — download JSON/PNG before closing tab."`); pre-write validation failures and `ReceiptConflictError` remain errors and do not fall back. |
| Air-gapped HTTP LAN (`!crypto.subtle`) | Non-localhost HTTP origin | `sha256Hex` seamlessly falls back to pure-TS NIST `sha256Portable` (bit-for-bit parity). |
| Offline PNG font stall / `toBlob` null | Hung `document.fonts.ready` or headless null blob | `FONT_READY_TIMEOUT_MS = 1500` race continues canvas render cleanly; `dataUrlToPngBlob` recovers from `canvas.toBlob(null)`. |
| Mid-session deep-link reload / double click | Direct reload on `/prepare`, `/teach-back`, `/review`, `/receipt/bad`, rapid seal tap | Unknown/draft routes redirect safely to `/console` (`F2`); `sealingInFlightRef` serializes `Approve & Seal` & follow-up commits idempotently. |

## Baseline Checks & Verified Suites

**Initial Design Baseline (Synthetic Audio / Early Architecture Verification):**
The initial four TypeScript reference blocks and domain declarations compiled under strict TypeScript (`ES2022`/`DOM`), `SEED` type-checked against `Seed`, and native vs `sha256Portable` matched across 20 test vectors (including Unicode, padding boundaries, WAV-sized buffers, and an insecure-HTTP-origin test confirming `sha256Portable` computed the `"abc"` digest without `crypto.subtle`). In desktop Chrome `158.0.8127.88`, an early capture test timed from the `start()` call decoded to `4.14 s` (correctly rejected), whereas timing from the recorder `start` event yielded a valid synthetic WebM/Opus take that encoded to `5.000 s` of `48,000 Hz` mono PCM16 WAV (`480,044` bytes including the 44-byte RIFF header; synthetic tone only, zero participant recording).

**Source Test Inventory, Previously Documented Runs & CI Distinction:**
- **TypeScript (`npx tsc --noEmit` & `npx tsc --noEmit -p tsconfig.app.json`):** `tsc --noEmit` checks `src/` only (`tsconfig.json` extends `tsconfig.app.json` with `"include": ["src"]`); test files in `tests/` are not type-checked by `tsc --noEmit` (`0` errors on `src/`).
- **Vitest (`npx vitest run --pool=forks --maxWorkers=2`):** Source inventory holds `19` unit files (`tests/*.test.ts`); `208` deterministic unit/NLU/security/audio tests passed in the previously documented `de6081e` run (and on `cec5ffc`).
- **Playwright Chromium E2E (`npx playwright test --reporter=list`):** Commit `de6081e` held `14` Chromium spec files (`59` E2E tests in its previously documented run); commit `cec5ffc` added `wispr-teachback-input.spec.ts` -> `15` Chromium spec files (`68` tests across `1440×900`, `1366×640`, `768×1024`, and `375×812`).
- **Linux Compose Smoke CI ([`.github/workflows/linux-compose-smoke.yml`](../.github/workflows/linux-compose-smoke.yml)):** Green CI run on commit `de6081e` (Ubuntu `24.04`, clean `docker compose up --build -d` on port `3000:80`, no `.env`, HTTP `200` on `/` and `/teach-back`, `/assets/*.js` MIME check, `/assets/missing.woff2` -> `404`), distinct from the source test inventory and local Vitest/Playwright runs above. Live Android/iOS physical mic hardware & clinic background-noise validation remain manual bedside pilot acceptance items.
