# Acceptance checklist

**File 8 of 8.** Run the application gates below against a named implementation commit. The handoff contains the frozen contracts and literal test oracles. Product tests become passing evidence only when the implemented parser, reducer, UI and container run. Mark each row **Pass**, **Fail** or **Untested** and retain the commit, browser/OS, mode, relevant observation and output. Use fictional seed text for every exercise.

## 1. Contract, parser and build

| Gate | Procedure | Required observation |
|---|---|---|
| Frozen declarations | Compare the first TypeScript block in DATA_SCHEMA.md with the declaration snapshot in VOICE_STATE_MACHINE.md byte-for-byte and with the single imported application module. Check the frame/state mapping in File 5 against the router. | Identical names, fields, literal unions and state spellings. F1–F7 only; all 17 VoiceState values reachable in their allowed frames. |
| Dictionary and fixture installation | Materialize the seed/fixtures/runner with File 6. Inspect the shipped seed and both dictionary exports. | 60 unique IDs; all original rows, order and preferred forms match File 4; only the three authorized aliases are appended to nurse. CSV includes doctor, डॉक्टर and डाक्टर. A second run produces the same content. |
| Exact parser oracle | Run the focused Vitest command below. It must import the implementation's parseMedicalTeachBack and compare its full ParseResult to each literal JSON object. | **30 tests passed, 0 skipped, 0 failed.** Record the actual report. No updating snapshots to resolve a failure. |
| Clinician escalation | Read cases 18–24. Inspect the slices returned for all three spellings and for the explicitly negated ask. | Conditional A rule can match. All three positive B contexts include ASK_NURSE. The isolated title, a refusal and quoted speech never receive that action. |
| Speech ambiguity | Run all five actual input-only presets through the normal UI; compare the parsed turn with the identical File 6 input. | Courtesy RED/0; wrong dose AMBER/2; negated fasting AMBER/2; full A READY/3 then independent B GREEN/PASS; noisy UNCLEAR/null. No expected result embedded in runtime presets. |
| Types and build | Run both type checks and the production build from the lockfile. Inspect the root TypeScript project includes actual application code. | Both type checks and Vite exit 0. dist includes local fonts and the bundled seed; no unresolved imports, remote API keys or runtime CDN dependencies. |

From the implementation repository root with the supported Node 22 toolchain:

```sh
npm ci
npx vitest run tests/hinglish-parser.test.ts --reporter=verbose
npx vitest run
npx tsc --noEmit
npx tsc --noEmit -p tsconfig.app.json
npx vite build
```

Also exercise the unscored paths: no final at A, whitespace at B, a reparsed alternative with a different negator, and a different person answering in reported speech. Check signed scope before and after its target, across a clause boundary, in a complete “bina khaaye” phrase, and in unsupported “bina paani.” Exercise “sanjh ko” against a night card and the ambiguous “aaj hi.” A changed dose, frequency, body site or material unknown must never be ignored to manufacture READY/GREEN.

For the two other scenario vetoes, use “Aankh dhoongi. Doctor se poochhungi.” on eye_drop and “Us patti ki goli loongi. डाक्टर से पूछूँगी।” on maternity_label. Expect RINSE_EYE or TAKE_UNIDENTIFIED, respectively, together with ASK_NURSE. Both outcomes must be AMBER/SCENARIO_CONFLICT. Saying who will be asked cannot erase a conflicting action.

## 2. Keyless container and offline evaluation

Use a fresh checkout containing the implementation and lockfile, with no .env file. Keep .env.example present. Run from the directory containing docker-compose.yml.

```sh
docker compose config
docker compose up --build -d
docker compose ps
docker compose port web 80
curl --fail --silent --show-error http://localhost:3000/
curl --fail --silent --show-error http://localhost:3000/teach-back
curl --silent --output /dev/null --write-out "%{http_code}" http://localhost:3000/assets/missing-font.woff2
```

The curl examples use a POSIX shell. In PowerShell use curl.exe and NUL in place of /dev/null. Record ready responses after Nginx starts; a build log alone does not establish readiness.

- [ ] Exactly one service publishes a host port. Its mapping is **3000:80**. IPv4 and IPv6 bindings of 3000 are the same port. The two page requests return the SPA, and the genuinely missing asset returns **404**. Opening /teach-back without an active draft takes the browser to F2.
- [ ] Open an uncached browser context. Permit only requests to the running container. Disable remote TTS and simulate unavailable ASR. Reload and exercise all five presets with no login, .env, keys, missing audio requests, missing glyphs or console errors. A missing local TTS voice leaves playable flow controls and visible text.
- [ ] On an air-gapped evaluation host, load the prebuilt same-architecture image and start with `docker compose up -d --no-build --pull never`. Keep local HTTP accessible. Disconnect upstream internet, reload F1, and repeat the full evaluator path. Record the image digest and build commit. The initial dependency/image build can require network.
- [ ] On a plain HTTP LAN origin open F1 on a second device. Live input capability is gated. EVALUATOR and ASSISTED are usable; receipt hashing and export work with crypto.subtle absent. Do not use secure-context overrides for this check.
- [ ] After tests, `docker compose down` stops the evaluation service. IndexedDB is browser-origin data and is independent of container lifetime.

## 3. F1–F7 at both widths

Copy this smoke test to `tests/e2e/frames.spec.ts`. It visits the actual served UI, uses input-only presets, and requires an explicit human-review gesture. Run with the locally installed Playwright and its Chromium browser. Configure the Playwright testDir to include tests/e2e and the Vitest include/exclude patterns to keep browser specs out of the unit runner.

```ts
import { expect, test } from "@playwright/test"

for (const width of [375, 1440]) {
  test("keyless evaluator through all frames at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })
    const button = (name: string) => page.getByRole("button", { name, exact: true })
    const frame = async (id: string, state: string) => {
      const main = page.locator('main[data-frame="' + id + '"]')
      await expect(main).toHaveAttribute("data-voice-state", state)
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )).toBe(true)
    }
    await page.goto("http://localhost:3000/")
    await frame("F1", "setup")
    await button("Try a Recorded Request").click()
    await frame("F2", "setup")
    await button("Full teach-back and scenario").click()
    await frame("F3", "setup")
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await button("Start practice").click()
    await frame("F4", "a_ready")
    await button("Run sample answer").click()
    await frame("F4", "a_review")
    await button("Agla sawaal").click()
    await frame("F5", "b_ready")
    await expect(button("Review demo")).toHaveCount(0)
    await button("Run sample answer").click()
    await frame("F5", "b_review")
    await button("Review demo").click()
    await frame("F6", "nurse_review")
    await expect(button("Approve & Seal")).toBeDisabled()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await expect(page).toHaveURL(/\/review$/)
    await button("Approve & Seal").click()
    await frame("F7", "closed")
    await expect(page).toHaveURL(/\/receipt\/[0-9a-f]{32}$/)
    await expect(page.getByText("Scripted demo", { exact: true }).first()).toBeVisible()
    await expect(button("Download WAV")).toHaveCount(0)
    await button("Verify again").click()
    await expect(page.getByText("Integrity checked", { exact: true }).first()).toBeVisible()
    await page.reload()
    await frame("F7", "closed")
    await button("New rehearsal").click()
    await frame("F2", "setup")
  })
}
```

Run `npx playwright test tests/e2e/frames.spec.ts`. At 375 px and 1440 px also verify all paths below, including actual button destinations. Capture failing state, route and screenshot for reproduction. Human focus, physical mic release and real audio intelligibility require their own observations.

| Interaction | Required observation |
|---|---|
| Dictionary, saved list, evidence sheet and exit | Both downloads have 60 entries. CSV retains Devanagari and complete alias cell. The list handles emptiness and saved rows. Each strip disclosure expands. Back to practice, Close and Escape return focus. Discard stops devices; Keep practicing returns to a safe idle view. |
| Four blocked evaluator outcomes/runs | Check courtesy, dose conflict, negated timing and noisy presets. Each explains the reason, offers repair/help and has no legal direct B/approval jump. Reselecting a different preset starts a new ID. |
| Repair and scope | Target the conflicting/missing slot. A fragment from the targeted explanation cannot pass the fresh full A. A failed B returns through a fresh A. After two unsuccessful repair cycles, F6 assisted still needs an explicit observation tap. |
| Attribution | Repeat in Caregiver Co-Verified. Replacing an Elder Self respondent mid-draft clears gates, clip and checks and starts a new ID. Saved transcript and clip attribution match. |
| Secondary buttons | Exercise prompt playback/cancel, pause/add/finish, input retry, omit/go back, retake, clip replay and stop, re-teach, new rehearsal, Home and receipt verification. Every control rendered in File 7 has the documented effect. |
| Direct links and restore | Refresh at F4/F5/F6 → F2 with an explanation. Unknown receipt ID → F2. Browser Back during capture stops devices and opens exit confirmation. A valid F7 link verifies before showing its kind. |
| Accessibility | Keyboard reaches all controls, including dialogs. Focus remains visible; screen reader hears one completed result. Check 200% zoom, 375 px wrapping and muted audio. Elder text ≥22 px, tap targets ≥48 px, no horizontal overflow or color-only status. Record measured foreground/background contrast for actual text. |

## 4. Mic release, silence and recording

Use a deterministic fake recognizer/recorder and monotonic clock for event order. Log session ID, revision, operation token and event names only. Run one physical Android Chrome rehearsal over HTTPS (or loopback on the same device), grant permission deliberately, and note the actual device/browser and codec. A desktop mock cannot establish Android behavior.

| Stimulus | Required observation |
|---|---|
| ASR owns mic for A/B | No getUserMedia for meters, no recorder construction, no TTS, no earcon during capture. One final result repeated at the same run/index is counted once. An interim-only segment never supplies a slot. |
| Pause and finish | At 12 s quiet offer more time. At 30 s stop only this segment. Natural end preserves final text. “Aur bolna hai” appends; “Jawab poora” consumes final data arriving just before end exactly once. |
| Delayed end | Arm latch before ASR starts. Simulate stop at t=0, actual end at t=400 ms. At t=649 ms no recorder acquisition may occur. At ≥650 ms it is eligible **only after** both gates and the record-consent tap. A natural end observed earlier also works. |
| Missing end | Withhold end beyond 2 s. No capture or pass from that operation. A later stale end cannot reacquire the mic. Offer a safe retry/help; omit an optional clip only if eligible gates already exist. |
| TTS/earcon echo | Simulate cancelled, late and duplicate synthesis completion. Output drains before live capture. A script's end/error/skip/watchdog yields exactly one Turn. A prompt played aloud never appears as the live final. Mic cue precedes capture; slot-result cue follows end; seal cue follows approved readback. |
| Late permission / route changes | Cancel a pending getUserMedia and start another rehearsal. Grant the old promise. All old tracks stop immediately; no new recorder, turn or clip in the current rehearsal. Double-taps never create competing owners. |
| Five-second timer | Delay recorder start event by 800 ms after start(). The full 5,000 ms countdown begins at the event. Stop once, include the last dataavailable chunk, then decode. Zero bytes, interrupted capture, 4.89 s or 5.26 s decoded duration must reject. |
| Shared stream / quality | Exactly one acquired stream feeds both recorder and analyser. No output feedback loop. Silence, a suspended analyser or repeated clipping triggers retake/omit. A quiet accent or tremor cannot set a linguistic outcome. |
| Device failure | Denied mic, busy device, unknown MIME, decoder failure, tab hide or track loss offers a usable retry/omission/help path. No partial attachment survives. No recording or replay can overlap ASR. |
| Real devices | Test a live sample on Android Chrome, play saved WAV on a target iPhone/iOS browser, and open the shared file as a recipient would in the intended WhatsApp version. Record actual results and whether standalone/inline playback worked. Until observed, mark that combination Untested. |

## 5. WAV and SHA-256 checks

Use File 3's actual encodeWav and sha256Hex in unit/integration tests. For the end-to-end check download the receipt and its attached WAV from the same LIVE_REHEARSAL; record the paths below. Verify the actual download, including the last sample frame.

```python
# Run: python check_download.py receipt.json reminder.wav
import hashlib, json, struct, sys
from pathlib import Path

record = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
wav = Path(sys.argv[2]).read_bytes()
p = record["payload"]
meta = p["clip"]
assert p["clipDisposition"] == "ATTACHED" and p["clipConsent"]
assert p["speaker"] == meta["speaker"] and p["review"]["checkedClip"]
assert wav[:4] == b"RIFF" and wav[8:16] == b"WAVEfmt " and wav[36:40] == b"data"
size, = struct.unpack_from("<I", wav, 4)
fmt_size, encoding, channels, rate, byte_rate, align, bits = struct.unpack_from("<IHHIIHH", wav, 16)
nbytes, = struct.unpack_from("<I", wav, 40)
assert (fmt_size, encoding, channels, align, bits) == (16, 1, 1, 2, 16)
assert rate == meta["sampleRate"] and byte_rate == rate * 2
assert size == len(wav)-8 and nbytes == len(wav)-44 == rate*2*5
assert meta["durationMs"] == 5000 and meta["byteLength"] == len(wav)
assert meta["mime"] == "audio/wav"
assert hashlib.sha256(wav).hexdigest() == meta["sha256"]
print("Five-second PCM16 WAV and sealed audio digest match")
```

- [ ] Decode and replay the output. A stereo input mixes to mono, samples clip at PCM16 limits, and header rate equals the decoded rate. Unsupported partial chunks and malformed audio reject. Replacing the take resets the end-to-end listen and content confirmation.
- [ ] Test the native and portable SHA-256 paths on empty bytes, UTF-8 “abc,” Devanagari, a 55/56/64/65-byte boundary set and a real WAV. For “abc” expect `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`. Compare portable against an independent digest implementation.
- [ ] Run the served evaluator from a real or locally intercepted untrusted HTTP origin with isSecureContext false and crypto.subtle absent. Export a receipt and verify its canonical payload digest independently. Repeat with a stub native digest that rejects. No TypeError, insecure randomUUID dependency or fake audio.
- [ ] Reorder object keys and pretty-print the export: canonical payload digest remains identical. Change a raw transcript character or speaker against the original digest: verification fails. Flip one WAV byte: audio verification fails. Corrupt duplicated envelope fields, remove an attached Blob, add an unexpected Blob or load an unknown schema version: no verified display or playable WAV. Do these tests on disposable records only.

## 6. Zero automatic seal and durable evidence

| Case | Required result |
|---|---|
| A/READY alone, B failure, or stale B from an earlier revision | F6 approval cannot commit even if called through the reducer. No persisted session or recorded reminder. |
| Both gates pass and all timers finish | Initially no receipt; neither the parser, timer, UI effect, synthesis nor a programmatic result callback authorizes a write. Set the review checkbox, wait again: still no write. Only the human Approve & Seal action enters committing. |
| Valid live with attached or explicitly omitted clip | Missing review/clip confirmation prevents approval. Attached stores session and one WAV atomically; omitted stores its stated reason and no Blob. Current A/B seq, respondent, template, revision, source, consent and review role match File 4. |
| Successful evaluator | EVALUATOR_DEMO, valid presetId, DEMO_REVIEWER and checkedAnswers true. Null clip, SCRIPTED, checkedClip false and both consents false. It cannot appear as a real respondent's recording. |
| Counselor at F3, after failed A, or after B | One explicit observed follow-up produces ASSISTED_FOLLOWUP with COUNSELOR, null acceptedA/acceptedB and clip, both review checks false. Historical turn sources and optional presetId survive. No verified seal. |
| Two tabs, repeated tap, quota failure or failed readback | Same frozen intent produces at most one logical record. Failure leaves no orphan Blob. Matching retry verifies existing bytes, conflicting payload cannot overwrite it. Stay on F6 until readback succeeds. |
| Same-device reopen | F7 refresh retrieves the saved record. Downloaded JSON equals stored SessionRecord; speaker and historical attempts remain readable. No patient identifier or raw utterance appears in the URL, analytics or log. |

**Release record.** Attach the verbose 30-case result, type-check/build exit statuses, sanitized Compose config/port readout, Playwright run for both widths, hardware timeline and downloaded-file check. Record each untested platform explicitly. If preparing a hackathon submission, additionally verify the public source commit, 300+ lines of original implementation, ≤3-minute demo, selectable pitch text, and commit parity for any optional live link against the submission brief.
