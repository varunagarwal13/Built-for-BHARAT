# UI blueprint

**File 7 of 8.** F4 and F5 face the respondent. F3, the optional nurse sheet, and F6 face the staff member checking the answer. An elder can complete both spoken stages without reading a score. The nurse can see precisely why the system asked for another explanation.

## Design tokens

Use these CSS tokens in the local Tailwind/shadcn theme. Bundle the listed Fontsource weights at build time. Retain a system fallback with Devanagari coverage and give Hindi content an appropriate lang attribute. The grid is structural and restricted to F1.

```css
@import "@fontsource/instrument-serif/400-italic.css";
@import "@fontsource/plus-jakarta-sans/400.css";
@import "@fontsource/plus-jakarta-sans/600.css";
@import "@fontsource/plus-jakarta-sans/700.css";
@import "@fontsource/jetbrains-mono/400.css";

:root {
  --cobalt: #0E3AD9;
  --butter: #FFE066;
  --white: #FFFFFF;
  --elder-navy: #07164D;
  --hairline: #D8E2EF;
  --stop-rail: #DC2626;
  --repair-rail: #D97706;
  --sealed-rail: #059669;
  --shell-grid: rgba(255,255,255,0.08);
  --shell-dash: rgba(255,255,255,0.35);
  --font-body: "Plus Jakarta Sans", "Nirmala UI", system-ui, sans-serif;
  --font-hero: "Instrument Serif", Georgia, serif;
  --font-evidence: "JetBrains Mono", "Nirmala UI", monospace;
}
* { box-sizing: border-box; }
body { margin: 0; font-family: var(--font-body); color: var(--elder-navy); }
[data-frame="F1"] {
  color: var(--white);
  background-color: var(--cobalt);
  background-image: linear-gradient(90deg, var(--shell-grid) 1px, transparent 1px),
                    linear-gradient(0deg, var(--shell-grid) 1px, transparent 1px);
  background-size: 48px 48px;
}
.shell-divider { border: 0; border-block-start: 1px dashed var(--shell-dash); }
.shell-pill { background: var(--white); color: var(--cobalt); border-radius: 999px; }
.hero-word { color: var(--butter); font-family: var(--font-hero); font-style: italic; }
.step-current { background: var(--butter); }
.clinical-card { background: var(--white); border: 1px solid var(--hairline); }
.primary-action { background: var(--cobalt); color: var(--white); }
[data-frame="F4"], [data-frame="F5"] {
  min-height: 100dvh; background: var(--elder-navy); color: var(--white);
  font-size: max(22px, 1.375rem); line-height: 1.55;
}
.elder-prompt { font-size: clamp(1.75rem, 5vw, 3rem); line-height: 1.32; }
.elder-action { background: var(--butter); color: var(--elder-navy); }
.elder-surface :is(button, label, small, [role="status"]) { font: inherit; }
button, [role="button"], input[type="radio"] + label {
  min-height: 48px; min-width: 48px; max-width: 100%; white-space: normal;
}
:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
.primary-action:focus-visible, .shell-pill:focus-visible, .elder-action:focus-visible {
  outline: 3px solid var(--elder-navy); box-shadow: 0 0 0 6px var(--white);
}
.evidence { font-family: var(--font-evidence); white-space: pre-wrap; overflow-wrap: anywhere; }
.case-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
.case-grid > * { min-width: 0; }
.action-row { padding-bottom: max(12px, env(safe-area-inset-bottom)); }
@media (min-width: 56rem) {
  .case-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .step-current, .recording-indicator { animation: none; transition: none; }
}
```

White and butter text against elder navy exceed the 7:1 enhanced contrast target; navy text on butter uses the same pair in reverse. Check focus rings on both sides of the border and every active modal surface. In the nurse sheet use clinical-white styling and navy text, including when portaled from F4/F5. Use red, amber and emerald for rails alongside text and a shape/icon. Small text always uses a darker readable foreground. F1 uses butter only for its one italic hero word and its active step. Elder screens may use it for their primary action or emphasized question. Use the elder font floor inside dialogs shown to the respondent.

F1 has a single hero, a dashed separator, two pill actions and the dictionary export. Keep headlines at six words or fewer. On a 375 px screen use 16 px side gutters, stacked primary actions and evidence rows that wrap. At 1440 px limit content to 1120 px, put the order and observed answer side by side, and cap the elder prompt near 28 characters per line. Sticky actions reserve equivalent space in document flow, including safe-area insets, so the keyboard and bottom controls cannot cover the last row. Use no remote photos, shadowed glass panels, marketing badges or decorative counters.

## Navigation contract

Render a single main landmark with `data-frame` and `data-voice-state`. Use the File 5 table to validate each pair. Use ordinary headings, visible button labels and aria-current on a textual step indicator. Step dots are status only. A deep link never manufactures a session. Unknown receipt IDs return to F2 with “Receipt unavailable.” An incomplete route without a draft returns to F2 with “Start a new rehearsal.” A valid saved session opens F7 after integrity checks. F3–F6 Back or exit uses the discard dialog. An open modal closes first on Back or Escape; no approval is triggered by dismissal.

### F1 · / · Samajh *aaya*?

| Control | Result |
|---|---|
| Start teach-back | F2/setup, Live rehearsal selected. |
| Try a Recorded Request | F2/setup, Evaluator presets selected. Explain once: “Scripted answers · no microphone needed.” |
| Export Wispr Flow 60-Word Medical Dictionary | Open the dictionary dialog described below. |

### F2 · /console · Choose a discharge card

| Control | Result |
|---|---|
| Live rehearsal / Evaluator presets | Switch list in place. No permission request or draft yet. |
| Morning tablet / Eye-drop card / Maternity discharge card | F3/setup with the selected Template. Render exact titles from the seed. |
| Politeness reflex / Dangerous dose conflict / Negation trap / Full teach-back and scenario / Noisy or interrupted answer | F3/setup with the matching Preset and its bound template. No result or verdict is provided to the parser. |
| Saved receipts | Open local list, newest createdAt first. Show kind, speaker, local date/time and short ID suffix. A dated row opens F7; Close returns focus to Saved receipts. Empty copy: “No receipts on this device.” |
| Home | F1/setup. |

### F3 · /prepare · Who will answer?

Clinical card shows the fictional order verbatim with its version. Display nurse-readable speaker and input source beside it. Use “Scripted demo” persistently for a preset. Show the exact card and both source and tag at review even if a nurse changes device orientation mid-session.

| Control | Result |
|---|---|
| Elder Self / Caregiver Co-Verified | Select exactly one speaker. No default. An assistive label explains “Choose who will answer both questions.” |
| Hindi (India) / English (India) | Select hi-IN (default) or en-IN. Only the speech locale changes; both scripts remain accepted. |
| Allow browser speech for this sample | LIVE checkbox after “Browser speech may be processed online. Use only this sample.” EVALUATOR never displays a live-consent checkbox. |
| Start practice | F4/a_ready with speaker and applicable consent. Missing selection or unavailable hardware displays a reason next to the disabled action and a usable fallback. |
| Nurse help | F6/assisted_review after a speaker is selected; valid with denied live consent. |
| Choose another card | F2/setup. If setup choices would be lost, use the discard dialog. |

### F4 · /teach-back · Apne shabdon mein batayein

One card displays template.teachPrompt, the active mic status and a response button. The respondent can hear the question again, pause, or ask for help. A final transcript is readable and selectable. During a pause, say “Aap aaram se boliye.” A countdown never decides whether the answer is right.

| Control | Appears when | Result |
|---|---|---|
| Sawaal sunein / Awaaz rokein | Idle, usable local voice / prompt speaking | Play/cancel the exact prompt in place; drain output before capture. |
| Bolna shuru karein | LIVE/a_ready, clean output and no pending acquisition | a_listening. On actual capture show “Sun rahe hain.” |
| Rokein | a_listening | Stop once and retain final segments in a_ready. |
| Aur bolna hai | a_ready after an ended segment | Append another segment, enter a_listening. |
| Jawab poora | A live segment exists or is active | Drain, parse final text and enter a_review. When the service provided no final, show the UNCLEAR repair path. |
| Run sample answer / Skip audio | EVALUATOR/a_ready / local sample narration in progress | Submit the same fixed ScriptTurn once, then a_review. Text-only evaluation remains usable. |
| Nurse details / Back to practice | After a submitted turn / nurse sheet open | Open/close the clinical sheet in place. Restore focus to the trigger. |
| Agla sawaal | A/READY | F5/b_ready. No success seal. |
| Dobara samjhaayein / Phir se batayein | Blocked A with a repair available / a_repair | Display actual source words, target and repair prompt. Then F4/a_ready with a fresh whole answer. |
| Nurse help | Any active F4 subview | F6/assisted_review, applying File 5 cleanup. |

### F5 · /scenario · Ab kya karenge?

In b_ready show only the new template.scenario.prompt, with no model answer and no reuse of the prior response. For b_ready / b_listening / b_review use the F4 controls **Sawaal sunein**, **Awaaz rokein**, **Bolna shuru karein**, **Rokein**, **Aur bolna hai**, **Jawab poora**, **Run sample answer**, **Skip audio**, **Nurse details** and **Back to practice** with Stage B buffers and results. Nurse help always opens F6/assisted_review. Further controls depend on the submitted B result.

| Control | Appears when | Result |
|---|---|---|
| Dobara samjhaayein | B blocked, repair available | F4/a_repair. If the second repair cycle failed, show assisted review directly. |
| Prepare reminder | B passed in LIVE | mic_release → clip_ready after the actual ASR end barrier. Show the mic release error if it fails. |
| Review demo | B passed in EVALUATOR | Show “Sample has no personal recording.” F6/nurse_review with SCRIPTED. |
| Record five seconds | clip_ready with release confirmed and recorder available | Show “Save this five-second recording on this device” adjacent to the action. Tap consents. Display “Preparing microphone” until the start event, then clip_recording with silent five-second countdown. Use the actual respondent's label. |
| Cancel recording | Acquire/start pending, clip_recording or clip_encoding | Retire pending work, discard the take, return to clip_ready. Timer end → clip_encoding, visible “Saving clip,” then clip_review on valid WAV. |
| Play clip / Stop playback | clip_review with playable draft | Stay. Full playback of current bytes enables Use this clip. |
| Record again / Use this clip | clip_review | Retake → clip_ready, clearing the previous bytes/checks. Use → F6/nurse_review with ATTACHED after complete listen. |
| Continue without clip | mic_release, clip_ready or clip_review | Open omission dialog. Its explicit reason goes to F6/nurse_review. |

### F6 · /review · Review before sealing

Show the source, complete speaker tag, card version, raw A and B responses, slot diff, scenario actions, repair history and clip disposition. Put the written order beside the heard evidence on wide screens. Distinguish an old revision with “Earlier attempt.” Only the accepted seq references are eligible for the current decision.

| Control | Result |
|---|---|
| Play clip / Stop playback | Preview the current WAV in place. Label “Elder's own voice” or “Caregiver's voice” by speaker. Never show a player for SCRIPTED or an omitted clip. |
| I checked the answers | Set or clear checkedAnswers for the current revision. |
| The reminder matches the card | For ATTACHED only. Staff listen to the actual clip before confirming checkedClip; a new take invalidates the check. |
| Approve & Seal | Enabled only under the File 5 guard. Human activation → committing. Show “Saving receipt”; only verified durable readback enters F7/closed. Keep “Scripted demo” visible on the evaluator path. |
| Re-teach | F4/a_repair. Clear dependent gates, audio and human checks. |
| Nurse help | F6/assisted_review. Show “Comprehension unverified” with preserved source and previous evidence. |
| Re-explained in person / Caregiver will help / Needs another conversation | One assisted observation tap maps to REEXPLAINED / CAREGIVER_HELP / FURTHER_COUNSELING. Save ASSISTED_FOLLOWUP → F7/closed after readback. No approval checkbox or verified seal on this panel. |
| Retry save / Return to review | A failed durable save or indeterminate readback stays on F6. Retry uses the original immutable intent and ID. Return resumes appropriate review. |
| Retry storage | Probe IndexedDB after storage failure. Keep evidence in memory, show “Receipt could not be saved,” and withhold durable-success feedback. |

### F7 · /receipt/:sessionId · Teach-back receipt

| Control | Result |
|---|---|
| Verify again | Validate shape, version, duplicated envelope keys, payload digest and optional WAV bytes. Show “Integrity checked,” “Integrity check failed” or “Version unsupported.” Status text distinguishes payload integrity from human review. |
| Download receipt | Export SessionRecord as UTF-8 JSON with File 4 filename. On a mismatch, label the original envelope as needing inspection in the UI. |
| Play reminder / Stop playback; Download WAV | Show only for verified attached bytes. Download a genuine audio/wav file using the File 4 name. Revoke object URLs on replacement or exit. |
| New rehearsal / Home | F2/setup or F1/setup. The saved record stays append-only. |

The visible kind is “Live rehearsal,” “Scripted demo” or “Follow-up · comprehension unverified.” A counselor exit from an evaluator also shows “Scripted origin.” The optional clip never substitutes for the recorded speaker tag. Keep the canonical timestamp and full digest available as selectable text.

## Evidence displays

**Live Slot-Diff.** Four rows in the order dose_qty, timing_food, prohibition_or_redflag, frequency. Each shows expected value, observed values, raw highlighted slices and SlotState. Use visible labels “Matched,” “Missing,” “Conflict,” “Unclear,” “Not applicable.” Frequency appears below the 3-slot count. An unknown/unusable signal displays “No reliable final answer,” without a numeric score. A/READY reads “3 of 3 · scenario next.” An AMBER result can still have 3/3 when frequency needs clarification. At B all slot states are NA; show the current action evidence and label any Stage A data with its own turn number.

**Politeness Meter.** NONE → “No acknowledgment,” ONLY → “Acknowledgment only,” WITH_CONTENT → “Acknowledgment + content.” Read from the submitted ParseResult and show the quoted courtesy phrase; when quality is unusable display “Not assessed.” Never render a percentage, a personality label or a score while ASR is listening.

**Parser Evidence Strip.** Display exactly `Raw → 60-Word Phonetic + Negation → Politeness/Conflict Gate → Nurse Seal`. Every stop toggles an inline disclosure with aria-expanded. Raw shows the original final text; phonetic/negation shows raw slices, concepts and polarity; gate shows outcome/reason and required groups at B; nurse seal shows pending or the stored HumanReview time, role and receipt kind. Example: `डॉक्टर` remains selectable as spoken while its highlighted addressee maps to `nurse`. Expand the composed ASK_NURSE evidence to see the verb as well. During follow-up the last disclosure reads “Counselor observation · comprehension unverified.”

A RED courtesy stop has a red rail. An AMBER repair has an amber rail and a conflicting slot has a red row marker. UNCLEAR has an explicit “Signal unclear” label. READY and unsealed GREEN use a neutral or cobalt marker. Emerald denotes only an integrity-checked, human-approved LIVE_REHEARSAL. A recheck failure removes the emerald state.

## Dialog, error and accessibility behavior

| Surface | Interaction |
|---|---|
| Dictionary | Download CSV → UTF-8 header id,roman,devanagari,aliases and 60 rows with correct CSV escaping; TXT → 60 preferred Roman entries plus a final newline. The nurse CSV row includes the three doctor spellings from File 6. Close returns to F1. |
| Omit clip | Decline recording → DECLINED, Device unavailable → DEVICE_UNAVAILABLE; Go back returns to safe F5 preparation. Either omission sets clip null and clipConsent false. |
| Exit/replace draft | Keep practicing restores the safe idle subview. Discard rehearsal → F2, defaulting to the evaluator list if Use evaluator initiated the exit. Cancel pending recording/ASR first. F6 disallows navigation during committing. |
| Live input error | Try again → current ready question if the browser can safely reacquire. Use evaluator → F2 after discard. Nurse help → F6 assisted. Show the reason in plain text, e.g. “Microphone permission was declined.” |
| Missing local TTS / blocked autoplay | Use written question or script. Hide unavailable speech output controls. Skip audio is available while a script is pending. Keep the action to submit the script. |

On entry move focus to the page heading. Trap modal focus, return it to the trigger, and support Escape without selecting a destructive option. Announce finalized results once with a polite live region; never read out every interim transcript or countdown tick. All actions work by keyboard and touch. Respect reduced motion, text zoom and device mute. Show a visible focus ring on white, cobalt and navy. Verify focus order after a failed capture and after either route to F7.
