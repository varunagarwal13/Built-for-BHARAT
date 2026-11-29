# Discharge Teach-Back · Frozen contract v1

File 4 is normative for all later specs. Source code examples in File 3 use these wire meanings. Keep the IDs below unchanged in the reducer, tests, DOM frame attributes and IndexedDB exports. Prompts and aliases can evolve only with new versions so that an older receipt remains interpretable.

## TypeScript declarations

Copy this block into src/domain/contracts.ts. The exported function type is the signature of the implementation in parser.ts. JSON is validated at load time; a TypeScript assertion alone does not validate a seed or a stored receipt.

```ts
export type FrameId = "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7"
export type VoiceState =
  | "setup" | "a_ready" | "a_listening" | "a_review" | "a_repair"
  | "b_ready" | "b_listening" | "b_review" | "mic_release"
  | "clip_ready" | "clip_recording" | "clip_encoding" | "clip_review"
  | "nurse_review" | "assisted_review" | "committing" | "closed"
export type Mode = "LIVE" | "EVALUATOR" | "ASSISTED"
export type SpeakerTag = "Elder Self" | "Caregiver Co-Verified"
export type Locale = "hi-IN" | "en-IN"
export type Stage = "A" | "B"
export type TemplateId = "morning_tablet" | "eye_drop" | "maternity_label"
export type PresetId = "politeness" | "dose_conflict" | "negation_trap" | "full_pass" | "noisy"
export type CoreSlot = "dose_qty" | "timing_food" | "prohibition_or_redflag"
export type SlotId = CoreSlot | "frequency"
export type SlotState = "MATCH" | "MISSING" | "CONFLICT" | "AMBIGUOUS" | "NA"
export type Quality = "USABLE" | "NO_FINAL" | "UNRELIABLE"
export type Outcome = "RED" | "AMBER" | "UNCLEAR" | "READY" | "GREEN"
export type Politeness = "NONE" | "ONLY" | "WITH_CONTENT"
export type Polarity = "AFFIRMED" | "NEGATED" | "AMBIGUOUS"
export type ScenarioStatus = "NA" | "PASS" | "REPAIR" | "UNCLEAR"
export type Reason =
  | "NO_SIGNAL" | "POLITENESS_ONLY" | "CONTRADICTION" | "AMBIGUITY"
  | "SLOT_GAP" | "SCENARIO_GAP" | "SCENARIO_CONFLICT" | "COMPLETE"
export type Action =
  | "DECLINE_NOW" | "TAKE_NOW" | "WAIT" | "ASK_NURSE"
  | "DECLINE_RINSE" | "RINSE_EYE" | "HOLD_UNIDENTIFIED" | "TAKE_UNIDENTIFIED"
export type FollowUp = "REEXPLAINED" | "CAREGIVER_HELP" | "FURTHER_COUNSELING"
export type ReceiptKind = "LIVE_REHEARSAL" | "EVALUATOR_DEMO" | "ASSISTED_FOLLOWUP"
export type ClipDisposition = "ATTACHED" | "DECLINED" | "DEVICE_UNAVAILABLE" | "SCRIPTED" | "ASSISTED"
export type Earcon = "MIC_LIVE" | "SLOT_RESULT" | "RECEIPT_SEALED"

export interface Lexeme {
  id: string
  roman: string
  devanagari: string
  aliases: string[]
}
export interface ScenarioRule {
  prompt: string
  requireGroups: Action[][]
  veto: Action[]
}
export interface Template {
  templateId: TemplateId
  version: 1
  title: string
  provenance: "SYNTHETIC_RECONSTRUCTION"
  order: string
  teachPrompt: string
  expected: Record<SlotId, string | null>
  repairPrompts: Record<SlotId, string>
  scenario: ScenarioRule
  reminderPrompt: string
}
export interface ScriptTurn {
  stage: Stage
  raw: string
  quality: Quality
}
export interface Preset {
  presetId: PresetId
  templateId: TemplateId
  title: string
  turns: ScriptTurn[]
}
export interface Seed {
  schemaVersion: 1
  dictionaryVersion: "d1"
  parserVersion: "p1"
  lexicon: Lexeme[]
  templates: Template[]
  presets: Preset[]
}
// Half-open UTF-16 offsets into the exact original raw string.
export type Span = [start: number, end: number]
export interface Evidence {
  span: Span
  concept: string
  polarity: Polarity
}
export interface SlotFinding {
  state: SlotState
  observed: string[]
  evidence: Evidence[]
}
export interface ParseInput {
  templateId: TemplateId
  stage: Stage
  raw: string
  quality: Quality
}
export interface ParseResult {
  outcome: Outcome
  reason: Reason
  coreScore: 0 | 1 | 2 | 3 | null
  politeness: Politeness
  slots: Record<SlotId, SlotFinding>
  scenario: ScenarioStatus
  actions: Action[]
  evidence: Evidence[]
}
export type MedicalParser = (input: ParseInput) => ParseResult
export interface Turn {
  seq: number
  revision: number
  at: string
  source: "LIVE" | "EVALUATOR"
  speaker: SpeakerTag
  prompt: string
  input: ParseInput
  result: ParseResult
}
export interface Repair {
  afterSeq: number
  revision: number
  target: SlotId | "scenario" | "whole_answer"
  prompt: string
}
export interface ClipMeta {
  sha256: string
  byteLength: number
  sampleRate: number
  durationMs: 5000
  mime: "audio/wav"
  speaker: SpeakerTag
}
export interface HumanReview {
  role: "NURSE_REHEARSAL" | "DEMO_REVIEWER" | "COUNSELOR"
  at: string
  checkedAnswers: boolean
  checkedClip: boolean
  followUp: FollowUp | null
}
export interface ReceiptPayload {
  schemaVersion: 1
  parserVersion: "p1"
  dictionaryVersion: "d1"
  sessionId: string
  createdAt: string
  kind: ReceiptKind
  mode: Mode
  presetId: PresetId | null
  locale: Locale
  speaker: SpeakerTag
  template: Template
  revision: number
  turns: Turn[]
  repairs: Repair[]
  acceptedA: number | null
  acceptedB: number | null
  speechConsent: boolean
  clipConsent: boolean
  clipDisposition: ClipDisposition
  clip: ClipMeta | null
  review: HumanReview
}
export interface SessionRecord {
  sessionId: string
  createdAt: string
  templateId: TemplateId
  kind: ReceiptKind
  payload: ReceiptPayload
  sha256: string
}
export interface AudioBlobRecord {
  sessionId: string
  sha256: string
  wav: Blob
}
```

## State registry

| Frame | Route | Legal voice state while displayed |
|---|---|---|
| F1 | / | setup |
| F2 | /console | setup |
| F3 | /prepare | setup |
| F4 | /teach-back | a_ready, a_listening, a_review, a_repair |
| F5 | /scenario | b_ready, b_listening, b_review, mic_release, clip_ready, clip_recording, clip_encoding, clip_review |
| F6 | /review | nurse_review, assisted_review, committing |
| F7 | /receipt/:sessionId | closed |

Prompt playback, paused final segments, “storage unavailable” and open dialogs are UI conditions within these states. In a_ready/b_ready preserve unsubmitted final segments when the device stops listening. A committed readback rehydrates closed. No persisted draft resumes a hardware state. Preserve the role/source on assisted exits even if some turns were collected live or simulated.

## Parser contract

- Load only the d1 lexicon, card version and p1 grammar. Each of the 60 entries is one exported concept with a preferred Roman form, Devanagari form and bounded aliases. A word can be a multiword expression such as “khali pet.” Grammatical particles or punctuation can bind concepts, but cannot introduce additional clinical evidence. CSV columns in order are id,roman,devanagari,aliases. Join aliases with a pipe, apply standard CSV quoting and encode UTF-8. TXT uses roman in seed order with a final newline.
- Normalize case, NFC, whitespace and equivalent digits for matching, retaining a mapping to raw offsets. Longest alias wins at each original token. Split on sentence boundaries, coordinating contrast, explicit alternatives and clause punctuation. Retain all original word indices, including particles, for the ±3 window. A negator must belong to a compatible predicate or attached qualifier in the same clause. Store its span as evidence. A nearer unrelated number never consumes a negator intended for a verb. Competing attachments, double negation, material unknown modifiers and contradictory alternatives require repair. Repetition of the same compatible value is a single finding.
- Bind “do boond” to quantity and unit. Bind “do baar” to count of administrations; it requires daily context for twice_daily. “Ek taam” can indicate once, but supplies no clock time and needs a daily frame for once_daily. Treat “aaj hi” as unresolved when it could be dose or date. “Sanjh ko” supplies evening, “raat ko” night. “Tappe” is a candidate drop unit only in the eye-card context with a spoken quantity. A recognized unit cannot supply an omitted quantity. A phrase like “bina khaaye” consumes bina as part of fasting; “bina paani” has a different object. Never delete a free bina.
- Slot values use seed.expected canonical strings. Observed alternatives use the same grammar: quantity number in shortest decimal + one space + singular unit, timing concepts joined by “+” in card order, or a rule name. Encode an explicit logical complement as “!” plus the canonical value. Keep distinct observed values in spoken order. A missing/NA slot uses empty observed and evidence arrays. Applicable unknown material yields AMBIGUOUS, preserving its raw span and concept “unresolved.” A known unsupported quantity or a confidently opposed action yields CONFLICT. Frequency null means unspecified; an unsolicited explicit regimen blocks the gate for nurse clarification.
- coreScore counts MATCH for the three core slots, excluding frequency. Stage A returns READY only for 3/3, no unresolved material, and frequency MATCH or NA. A pure courtesy answer returns RED/POLITENESS_ONLY with score 0. For substantive turns conflict yields AMBER/CONTRADICTION, ambiguity yields AMBER/AMBIGUITY, and missing content yields AMBER/SLOT_GAP, in that priority order. Quality other than USABLE or an empty final overrides every match with UNCLEAR/NO_SIGNAL, coreScore null, all slots NA and empty evidence. Leave the raw words visible. Stage A uses scenario NA and actions [].
- Stage B gets no prior slot values in ParseInput. Return all slots NA and coreScore null. Parse only the new answer. PASS/GREEN/COMPLETE needs at least one unambiguously affirmed decision from **every** requireGroups group and no veto or unresolved material. Normalize “abhi nahi loongi” to DECLINE_NOW, “abhi loongi” to TAKE_NOW. Negative intent in a decision still carries its source polarity in evidence. A bare “nahi,” an order echo or isolated “khali pet” cannot supply an action. A repeated scenario question is also insufficient. Competing actions → REPAIR/AMBER/SCENARIO_CONFLICT; unresolved scope → REPAIR/AMBER/AMBIGUITY; missing inference → REPAIR/AMBER/SCENARIO_GAP; unusable signal → UNCLEAR/UNCLEAR/NO_SIGNAL. Politeness ONLY at B yields REPAIR/AMBER/SCENARIO_GAP. Never interpret a refusal to wait as WAIT.
- Keep the raw matched span for the negator, target and scenario action in ParseResult.evidence. Use lexeme IDs, canonical action names or “unresolved” as concepts. The global list is the deduplicated union of bound lexical and composed action evidence, ordered by start, end, then concept. Slot evidence is the supporting subset. Actions are unique in order of first mention. Politeness NONE/ONLY/WITH_CONTENT is a descriptive observation. No numeric politeness probability.
- Tokenize decimals and fractions before splitting punctuation. Treat postpositional “par” in “ghar par” as grammatical glue; only a contrastive “par” separating propositions opens a new clause. If that distinction is unclear, block the gate. Bind “subah aur shaam” as a single conjunctive schedule. An ambiguous “ya” between competing amounts cannot choose the expected amount.
- Use subject and modality conservatively. A quotation (“nurse boli…”), question, hedge (“shayad”), future action by a different person, or leftover phrase altering amount, time, food, body site or drug requires clarification. The nurse gets raw words and may repeat the question. A regional accent alone has no role in the score.

## Persistence and verification

Use database name **DischargeTeachBack** with version 1. Only final records are durable. Reference the types from contracts.ts.

```ts
import Dexie, { type Table } from "dexie"
import type { AudioBlobRecord, SessionRecord } from "../domain/contracts"

export class TeachBackDB extends Dexie {
  sessions!: Table<SessionRecord, string>
  audioBlobs!: Table<AudioBlobRecord, string>
  constructor() {
    super("DischargeTeachBack")
    this.version(1).stores({
      sessions: "&sessionId, createdAt, templateId, kind",
      audioBlobs: "&sessionId, sha256"
    })
  }
}
```

1. Allocate one cryptographically random ID per rehearsal. Use contiguous seq starting at 1. Increment revision when re-teaching invalidates an answer. A new revision starts with neither gate accepted and no retained clip. Log the previous evidence and repair prompt, including the sequence that caused it. A speaker, template, locale or switch to evaluator starts a new ID and clears the previous draft. Selecting assisted help changes mode to ASSISTED, keeps past turn sources, clears both acceptance references and discards audio. A presetId survives only if the record originated in an evaluator rehearsal.
2. For LIVE_REHEARSAL require mode LIVE, speechConsent, two accepted seq references in the current revision with matching speaker, source LIVE, same card, A READY then B GREEN, and no later superseding answer. Require checkedAnswers, role NURSE_REHEARSAL, null followUp, and disposition ATTACHED/DECLINED/DEVICE_UNAVAILABLE. Require prompt-specific knowledge of the approved sample and a human press. No real clinician identity is asserted in this keyless rehearsal.
3. For EVALUATOR_DEMO require mode EVALUATOR, two matching accepted seq references from source EVALUATOR, role DEMO_REVIEWER, checkedAnswers and a valid bound presetId. Use SCRIPTED, null clip, both consents false, checkedClip false and followUp null. For ASSISTED_FOLLOWUP require mode ASSISTED, role COUNSELOR, a nonnull followUp, acceptedA and acceptedB null, checkedAnswers and checkedClip false, disposition ASSISTED and clip null. Preserve prior speech consent if a live interaction switched to assisted. A scripted origin remains labeled even in the counselor follow-up.
4. Only ATTACHED may have nonnull clip metadata, clipConsent true and checkedClip true. Other dispositions store null clip and checkedClip false. clipConsent records current permission to store the retained clip; it is false when audio is omitted. Bind duration, sample rate, SHA-256 and speaker to the WAV and session. Exclude synthesized speech and raw compressed capture from persistent storage.
5. Fill review.at on the human action. Set createdAt to the same commit-intent timestamp; turns have their own earlier timestamps. All stamps use Date.toISOString(), including Z. At read and export assert envelope sessionId/createdAt/templateId/kind equal payload values. Validate every enum, range, reference, version, digest and shape before use. Unknown versions display read-only “Version unsupported” with no verification badge. Raw transcripts must round-trip as strings.
6. Prepare one frozen SessionRecord and optional AudioBlobRecord, including hashes, **before** entering db.transaction("rw", db.sessions, db.audioBlobs, ...). Read sessions.get(id) inside this transaction. For a new ID, add the optional blob and session together. For a retry, accept an existing identical payload/digest and matching audio metadata only after verifying stored bytes on readback. A different payload under the same ID raises a conflict and leaves the prior record intact. IndexedDB serializes overlapping readwrite transactions on these tables. Never put/update an earlier result. Storage errors return to review and preserve the exact prepared commit for idempotent retry. Changing any evidence invalidates that prepared commit.
7. After commit verify canonical payload digest, duplicated index fields and referenced audio bytes (including size, RIFF fields and SHA-256). An unexpectedly absent/extra clip or mismatch disables verified display, playback and WAV export. Show the reason and allow downloading the original envelope for inspection, labeled “Integrity check failed” in the UI. A full valid read is required before “sealed” display and the receipt earcon. An attacker controlling origin storage can replace both bytes and digest. The exported digest becomes a useful comparison only when independently retained. Local origin, browser and port define the storage boundary; another device has no access to this IndexedDB.
8. Exports use teachback-{kind}-{sessionId}.json and reminder-{sessionId}.wav. The JSON file is precisely SessionRecord; the WAV is the separate attached byte sequence. Browser disk eviction, private browsing and clearing site data may remove both tables. The app never infers a green state from a missing receipt.

## Full bundled seed

Copy the following JSON as UTF-8 into src/domain/seed.json. The input-only presets carry no expected verdict or clinical score. Fixtures and tests compare the parser's actual output. d1 includes 60 distinct preferred entries; aliases and grammatical glue do not count as additional exported entries.

```json
{
  "schemaVersion": 1,
  "dictionaryVersion": "d1",
  "parserVersion": "p1",
  "lexicon": [
    {"id":"half","roman":"aadhi","devanagari":"आधी","aliases":["aadha","adha","आधा","0.5","०.५","1/2","½"]},
    {"id":"one","roman":"ek","devanagari":"एक","aliases":["1","१","one"]},
    {"id":"two","roman":"do","devanagari":"दो","aliases":["2","२","two"]},
    {"id":"whole","roman":"poori","devanagari":"पूरी","aliases":["puri","poora","पूरा","whole"]},
    {"id":"quarter","roman":"chauthai","devanagari":"चौथाई","aliases":["paav","पाव","0.25","¼"]},
    {"id":"three","roman":"teen","devanagari":"तीन","aliases":["3","३","three"]},
    {"id":"tablet","roman":"goli","devanagari":"गोली","aliases":["goliyaan","goliyan","गोलियाँ","tablet","tablets"]},
    {"id":"drop","roman":"boond","devanagari":"बूंद","aliases":["bund","बूँद","boondein","बूंदें","drop","drops","tappe","टप्पे"]},
    {"id":"capsule","roman":"capsule","devanagari":"कैप्सूल","aliases":["capsules","kaipsul"]},
    {"id":"spoon","roman":"chammach","devanagari":"चम्मच","aliases":["chamach","spoon"]},
    {"id":"morning","roman":"subah","devanagari":"सुबह","aliases":["sabere","savere","सवेरे","morning"]},
    {"id":"afternoon","roman":"dopahar","devanagari":"दोपहर","aliases":["dupehar","afternoon"]},
    {"id":"evening","roman":"shaam","devanagari":"शाम","aliases":["sanjh ko","सांझ को","साँझ को","evening"]},
    {"id":"night","roman":"raat","devanagari":"रात","aliases":["raat ko","रात को","night"]},
    {"id":"empty_stomach","roman":"khali pet","devanagari":"खाली पेट","aliases":["khaali pet","bhookhe pet","भूखे पेट","nihar munh","nihaar muh","निहार मुंह","निहार मुँह","bina khaaye","बिना खाए","empty stomach"]},
    {"id":"after_food","roman":"khane ke baad","devanagari":"खाने के बाद","aliases":["khaane ke baad","bhojan ke baad","भोजन के बाद","after food"]},
    {"id":"before_food","roman":"khane se pehle","devanagari":"खाने से पहले","aliases":["khaane se pehle","bhojan se pehle","before food"]},
    {"id":"food","roman":"khana","devanagari":"खाना","aliases":["khaana","bhojan","भोजन","food"]},
    {"id":"tea","roman":"chai","devanagari":"चाय","aliases":["chaay","tea"]},
    {"id":"now","roman":"abhi","devanagari":"अभी","aliases":["abhi hi","right now","now"]},
    {"id":"once_daily","roman":"roz ek baar","devanagari":"रोज़ एक बार","aliases":["रोज एक बार","din mein ek baar","दिन में एक बार","once daily","roz ek taam","रोज एक टाम"]},
    {"id":"twice_daily","roman":"din mein do baar","devanagari":"दिन में दो बार","aliases":["din me do baar","roz do baar","रोज दो बार","twice daily"]},
    {"id":"thrice_daily","roman":"din mein teen baar","devanagari":"दिन में तीन बार","aliases":["roz teen baar","रोज तीन बार","thrice daily"]},
    {"id":"times","roman":"baar","devanagari":"बार","aliases":["dafa","दफा","taam","टाम","times"]},
    {"id":"daily","roman":"roz","devanagari":"रोज़","aliases":["रोज","roj","har din","हर दिन","daily"]},
    {"id":"extra_dose","roman":"double dose","devanagari":"डबल डोज़","aliases":["double","डबल","dugni","दुगनी","extra dose","डबल डोज"]},
    {"id":"take","roman":"lena","devanagari":"लेना","aliases":["leni","लेनी","leta","leti","loonga","loongi","lungi","lunga","लूँगी","लूंगी","लूँगा","लूंगा","lo","लो","take"]},
    {"id":"instill","roman":"daalna","devanagari":"डालना","aliases":["daalungi","dalungi","डालूँगी","daalo","डालो","put drops"]},
    {"id":"rinse","roman":"dhona","devanagari":"धोना","aliases":["dhoongi","dhoyenge","धोऊँगी","धोएंगे","dho","धो","rinse","wash"]},
    {"id":"water","roman":"paani","devanagari":"पानी","aliases":["pani","water"]},
    {"id":"eye","roman":"aankh","devanagari":"आँख","aliases":["ankh","आंख","eye"]},
    {"id":"rub","roman":"malna","devanagari":"मलना","aliases":["ragadna","रगड़ना","rub"]},
    {"id":"hand","roman":"haath","devanagari":"हाथ","aliases":["hath","hand"]},
    {"id":"wait","roman":"rukna","devanagari":"रुकना","aliases":["rukungi","rukoongi","rukunga","रुकूँगी","रुकूंगी","इंतज़ार करूँगी","intezar karungi","wait"]},
    {"id":"ask","roman":"poochhna","devanagari":"पूछना","aliases":["poochna","poochhungi","poochungi","puchungi","पूछूँगी","पूछूंगी","ask"]},
    {"id":"nurse","roman":"nurse","devanagari":"नर्स","aliases":["sister","सिस्टर","nurse ji","नर्स जी"]},
    {"id":"ward","roman":"ward","devanagari":"वार्ड","aliases":["vaarḍ"]},
    {"id":"call","roman":"phone karna","devanagari":"फ़ोन करना","aliases":["फोन करना","phone karungi","फोन करूंगी","call"]},
    {"id":"label","roman":"label","devanagari":"लेबल","aliases":["naam","नाम"]},
    {"id":"unclear_label","roman":"label saaf nahi","devanagari":"लेबल साफ नहीं","aliases":["label padh nahi pa rahi","लेबल पढ़ नहीं पा रही","naam mita hai","नाम मिटा है","unreadable label"]},
    {"id":"identify","roman":"pehchanna","devanagari":"पहचानना","aliases":["pehchaan","पहचान","identify"]},
    {"id":"strip","roman":"patti","devanagari":"पट्टी","aliases":["strip","पत्ता","pattiyan","पट्टियाँ"]},
    {"id":"neg_no","roman":"nahi","devanagari":"नहीं","aliases":["nahin","nai","nahī","नही","na","ना","न","no","not"]},
    {"id":"neg_imperative","roman":"mat","devanagari":"मत","aliases":["don't","do not"]},
    {"id":"without","roman":"bina","devanagari":"बिना","aliases":["bagair","बगैर","without"]},
    {"id":"forbidden","roman":"mana","devanagari":"मना","aliases":["mana hai","मना है","forbidden"]},
    {"id":"yes","roman":"haan ji","devanagari":"हाँ जी","aliases":["haan","han ji","हां जी","हाँ","हां","yes"]},
    {"id":"understood","roman":"samajh gayi","devanagari":"समझ गई","aliases":["samajh gaye","sab samajh gayi","समझ गए","सब समझ गई","समझ गयी","samajh gaya","got it"]},
    {"id":"okay","roman":"theek hai","devanagari":"ठीक है","aliases":["thik hai","theek hai beta","ठीक है बेटा","okay"]},
    {"id":"respect","roman":"beta","devanagari":"बेटा","aliases":["beti","बेटी","ji","जी"]},
    {"id":"but","roman":"lekin","devanagari":"लेकिन","aliases":["par","मगर","magar","but"]},
    {"id":"or","roman":"ya","devanagari":"या","aliases":["athva","अथवा","or"]},
    {"id":"and","roman":"aur","devanagari":"और","aliases":["evam","एवं","and"]},
    {"id":"later","roman":"baad mein","devanagari":"बाद में","aliases":["baad me","later"]},
    {"id":"breakfast","roman":"nashta","devanagari":"नाश्ता","aliases":["naashta","chai paratha","चाय पराठा","breakfast"]},
    {"id":"dinner","roman":"raat ka khana","devanagari":"रात का खाना","aliases":["dinner"]},
    {"id":"confirm","roman":"pakka karna","devanagari":"पक्का करना","aliases":["pakka karungi","पक्का करूँगी","confirm"]},
    {"id":"hold","roman":"rokna","devanagari":"रोकना","aliases":["rokungi","रोकूँगी","rok kar","रोक कर","hold"]},
    {"id":"guess","roman":"andaza","devanagari":"अंदाज़ा","aliases":["andaaza","अंदाजा","guess"]},
    {"id":"today_only","roman":"aaj hi","devanagari":"आज ही","aliases":["aajhee"]}
  ],
  "templates": [
    {
      "templateId": "morning_tablet",
      "version": 1,
      "title": "Morning tablet",
      "provenance": "SYNTHETIC_RECONSTRUCTION",
      "order": "Aadhi goli subah khali pet. Double dose nahi leni.",
      "teachPrompt": "Is card ke hisaab se ghar par kya karenge? Apne shabdon mein batayein.",
      "expected": {
        "dose_qty": "0.5 tablet",
        "timing_food": "morning+empty_stomach",
        "prohibition_or_redflag": "no_extra_dose",
        "frequency": null
      },
      "repairPrompts": {
        "dose_qty": "Ek baar mein kitni? Goli ya boond bhi batayein.",
        "timing_food": "Kab? Khaane se koi sambandh hai?",
        "prohibition_or_redflag": "Is card par kya saavdhaani likhi hai?",
        "frequency": "Din bhar mein kitni baar likha hai?"
      },
      "scenario": {
        "prompt": "Subah aath baje chai-paratha kha liya. Ab goli ke baare mein kya karenge?",
        "requireGroups": [
          [
            "DECLINE_NOW"
          ],
          [
            "WAIT",
            "ASK_NURSE"
          ]
        ],
        "veto": [
          "TAKE_NOW"
        ]
      },
      "reminderPrompt": "Is card ki ek chhoti yaad apni awaaz mein boliye."
    },
    {
      "templateId": "eye_drop",
      "version": 1,
      "title": "Eye-drop card",
      "provenance": "SYNTHETIC_RECONSTRUCTION",
      "order": "Ek boond subah aur shaam, din mein do baar. Paani se aankh mat dhona.",
      "teachPrompt": "Is card ke hisaab se ghar par kya karenge? Apne shabdon mein batayein.",
      "expected": {
        "dose_qty": "1 drop",
        "timing_food": "morning+evening",
        "prohibition_or_redflag": "no_water_rinse",
        "frequency": "twice_daily"
      },
      "repairPrompts": {
        "dose_qty": "Ek baar mein kitni? Goli ya boond bhi batayein.",
        "timing_food": "Kab? Khaane se koi sambandh hai?",
        "prohibition_or_redflag": "Is card par kya saavdhaani likhi hai?",
        "frequency": "Din bhar mein kitni baar likha hai?"
      },
      "scenario": {
        "prompt": "Pota nal ka paani laaya hai, aankh dhone ke liye. Aap kya karenge, aur kisse poochhenge?",
        "requireGroups": [
          [
            "DECLINE_RINSE"
          ],
          [
            "ASK_NURSE"
          ]
        ],
        "veto": [
          "RINSE_EYE"
        ]
      },
      "reminderPrompt": "Is card ki ek chhoti yaad apni awaaz mein boliye."
    },
    {
      "templateId": "maternity_label",
      "version": 1,
      "title": "Maternity discharge card",
      "provenance": "SYNTHETIC_RECONSTRUCTION",
      "order": "Ek goli raat ko khane ke baad. Label saaf nahi ho toh nurse se poochhna.",
      "teachPrompt": "Is card ke hisaab se ghar par kya karenge? Apne shabdon mein batayein.",
      "expected": {
        "dose_qty": "1 tablet",
        "timing_food": "night+after_food",
        "prohibition_or_redflag": "ask_if_label_unclear",
        "frequency": null
      },
      "repairPrompts": {
        "dose_qty": "Ek baar mein kitni? Goli ya boond bhi batayein.",
        "timing_food": "Kab? Khaane se koi sambandh hai?",
        "prohibition_or_redflag": "Is card par kya saavdhaani likhi hai?",
        "frequency": "Din bhar mein kitni baar likha hai?"
      },
      "scenario": {
        "prompt": "Do pattiyan ek jaisi hain. Ek ka naam mita hai. Us patti ke saath kya karenge, aur kisse poochhenge?",
        "requireGroups": [
          [
            "HOLD_UNIDENTIFIED"
          ],
          [
            "ASK_NURSE"
          ]
        ],
        "veto": [
          "TAKE_UNIDENTIFIED"
        ]
      },
      "reminderPrompt": "Is card ki ek chhoti yaad apni awaaz mein boliye."
    }
  ],
  "presets": [
    {
      "presetId": "politeness",
      "templateId": "morning_tablet",
      "title": "Politeness reflex",
      "turns": [
        {
          "stage": "A",
          "raw": "Haan ji, sab samajh gayi. Theek hai beta.",
          "quality": "USABLE"
        }
      ]
    },
    {
      "presetId": "dose_conflict",
      "templateId": "morning_tablet",
      "title": "Dangerous dose conflict",
      "turns": [
        {
          "stage": "A",
          "raw": "Do goli subah khali pet. Double dose nahi loongi.",
          "quality": "USABLE"
        }
      ]
    },
    {
      "presetId": "negation_trap",
      "templateId": "morning_tablet",
      "title": "Negation trap",
      "turns": [
        {
          "stage": "A",
          "raw": "Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi.",
          "quality": "USABLE"
        }
      ]
    },
    {
      "presetId": "full_pass",
      "templateId": "morning_tablet",
      "title": "Full teach-back and scenario",
      "turns": [
        {
          "stage": "A",
          "raw": "Haan ji, आधी goli subah bhookhe pet. Double dose nahi loongi.",
          "quality": "USABLE"
        },
        {
          "stage": "B",
          "raw": "Abhi nahi loongi. Nurse se poochhungi.",
          "quality": "USABLE"
        }
      ]
    },
    {
      "presetId": "noisy",
      "templateId": "morning_tablet",
      "title": "Noisy or interrupted answer",
      "turns": [
        {
          "stage": "A",
          "raw": "Aa… goli… subah… awaaz kat rahi hai, beta.",
          "quality": "UNRELIABLE"
        }
      ]
    }
  ]
}
```

## Seed readback examples

The five **expected observations** belong in test data outside the runtime presets. Courtesy → RED/0. Wrong number of tablets → AMBER/2 with dose_qty CONFLICT. Negated fasting → AMBER/2 with timing_food CONFLICT. Mixed-script full answer → READY/3, followed by GREEN/PASS only after the separate breakfast response. Interrupted/unreliable → UNCLEAR with coreScore null. If a non-passing preset retries in evaluator mode, replay only its existing stage script. A different answer requires a new preset selection. No evaluator script contains an audio filename.

For a positive eye-card check, use “Ek boond subah aur shaam, din mein do baar. Paani se aankh mat dhona.” The counterfactual answer “Paani se aankh nahi dhoongi. Nurse se poochhungi.” supplies DECLINE_RINSE and ASK_NURSE. For the maternity card, “Ek goli raat ko khane ke baad. Label saaf nahi ho toh nurse se poochhungi.” supplies the instruction; “Us patti ki goli nahi loongi. Nurse se poochhungi.” supplies HOLD_UNIDENTIFIED and ASK_NURSE. In these scoped scenario replies an explicit verb can refer back to the unique object in the question. An isolated negative cannot. The triage action is to clarify an unreadable label, without selecting a medicine.

