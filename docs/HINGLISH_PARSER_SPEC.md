# Hinglish teach-back parser

**File 6 of 8.** A finite grammar evaluates a final answer to one fictional card. Keep the raw utterance visible. Each reported match or conflict must identify the words the nurse can check. A READY result can open a new scenario question. A GREEN result can open human review.

## Entry point and artifacts

Implement `parseMedicalTeachBack(input: ParseInput): ParseResult` in `src/domain/parser.ts`, assignable to `MedicalParser` from DATA_SCHEMA.md. Bind it to the packaged `Seed`. Source, speaker, microphone state and expected test outcomes never enter `ParseInput`. The same function consumes real finals and `ScriptTurn` values. Both `Locale` choices accept mixed scripts.

The three copyable data/code blocks below are the complete 60-entry lexicon, the complete 30-case fixture array and the Vitest runner. Each expected object contains all eight `ParseResult` fields, all four slot records and absolute raw evidence offsets. The last block describes how to extract them into the implementation checkout.

## Clinician alias and version boundary

For the first implementation of the supplied, pre-release d1 seed, append **doctor**, **डॉक्टर** and **डाक्टर** to `Lexeme.aliases` on the existing row with `id: "nurse"`. Keep `roman: "nurse"` and `devanagari: "नर्स"`. The lexicon block here includes this requested seed correction. Build the parser and dictionary downloads from this same materialized row. All 60 concept IDs, template values, interface members, action literals and receipt fields retain their File 4 spelling. No doctor-specific slot, action or speaker role is introduced.

The alias means “the clinician I will ask” **within the three fictional card rules that accept escalation**. “Doctor se poochhungi” supplies an addressee plus the respondent's action. “Doctor,” “doctor ne kaha,” a question, or “doctor se nahi poochhungi” cannot supply ASK_NURSE. Preserve the exact spoken title in the raw span. This rule does not identify the human approver at F6. If a deployed system already sealed receipts using the earlier alias list, preserve its original parser/dictionary pair and evidence. Deploy a versioned migration before enabling the correction there. The supplied packet describes a pre-release build.

In the escalation construction, allow a title followed by an optional honorific (ji/जी, sahab/साहब, saab/साब), se/से, and the respondent's signed ask predicate. The bounded p1 inflection rule for the existing ask verb recognizes first-person future gender endings: poochhunga → poochhungi, poochunga → poochungi, puchunga → puchungi, पूछूँगा → पूछूँगी, पूछूंगा → पूछूंगी. These exact morphological pairs resolve to the existing ask lexeme. They introduce no extra dictionary rows or exported aliases. Keep the original ending in the evidence. “Doctor sahab se poochhunga” therefore works for a speaker using the masculine future. The same honorific in “doctor sahab ne poochha” still supplies no respondent action.

## Lexicon used by p1

Match complete token sequences after normalization. Each row is one export entry; a multiword alias still belongs to that row. The preferred Roman and Devanagari spellings are also matchable. Scope `tappe`/`टप्पे` to a spoken quantity on the eye_drop card. `ek taam` without a daily frame expresses a count with uncertain period. `sanjh ko` is evening; `raat ko` is night. `aaj hi` remains temporal or unresolved in a quantity position.

```json
[
  {"id": "half", "roman": "aadhi", "devanagari": "आधी", "aliases": ["aadha", "adha", "आधा", "0.5", "०.५", "1/2", "½"]},
  {"id": "one", "roman": "ek", "devanagari": "एक", "aliases": ["1", "१", "one"]},
  {"id": "two", "roman": "do", "devanagari": "दो", "aliases": ["2", "२", "two"]},
  {"id": "whole", "roman": "poori", "devanagari": "पूरी", "aliases": ["puri", "poora", "पूरा", "whole"]},
  {"id": "quarter", "roman": "chauthai", "devanagari": "चौथाई", "aliases": ["paav", "पाव", "0.25", "¼"]},
  {"id": "three", "roman": "teen", "devanagari": "तीन", "aliases": ["3", "३", "three"]},
  {"id": "tablet", "roman": "goli", "devanagari": "गोली", "aliases": ["goliyaan", "goliyan", "गोलियाँ", "tablet", "tablets"]},
  {"id": "drop", "roman": "boond", "devanagari": "बूंद", "aliases": ["bund", "बूँद", "boondein", "बूंदें", "drop", "drops", "tappe", "टप्पे"]},
  {"id": "capsule", "roman": "capsule", "devanagari": "कैप्सूल", "aliases": ["capsules", "kaipsul"]},
  {"id": "spoon", "roman": "chammach", "devanagari": "चम्मच", "aliases": ["chamach", "spoon"]},
  {"id": "morning", "roman": "subah", "devanagari": "सुबह", "aliases": ["sabere", "savere", "सवेरे", "morning"]},
  {"id": "afternoon", "roman": "dopahar", "devanagari": "दोपहर", "aliases": ["dupehar", "afternoon"]},
  {"id": "evening", "roman": "shaam", "devanagari": "शाम", "aliases": ["sanjh ko", "सांझ को", "साँझ को", "evening"]},
  {"id": "night", "roman": "raat", "devanagari": "रात", "aliases": ["raat ko", "रात को", "night"]},
  {"id": "empty_stomach", "roman": "khali pet", "devanagari": "खाली पेट", "aliases": ["khaali pet", "bhookhe pet", "भूखे पेट", "nihar munh", "nihaar muh", "निहार मुंह", "निहार मुँह", "bina khaaye", "बिना खाए", "empty stomach"]},
  {"id": "after_food", "roman": "khane ke baad", "devanagari": "खाने के बाद", "aliases": ["khaane ke baad", "bhojan ke baad", "भोजन के बाद", "after food"]},
  {"id": "before_food", "roman": "khane se pehle", "devanagari": "खाने से पहले", "aliases": ["khaane se pehle", "bhojan se pehle", "before food"]},
  {"id": "food", "roman": "khana", "devanagari": "खाना", "aliases": ["khaana", "bhojan", "भोजन", "food"]},
  {"id": "tea", "roman": "chai", "devanagari": "चाय", "aliases": ["chaay", "tea"]},
  {"id": "now", "roman": "abhi", "devanagari": "अभी", "aliases": ["abhi hi", "right now", "now"]},
  {"id": "once_daily", "roman": "roz ek baar", "devanagari": "रोज़ एक बार", "aliases": ["रोज एक बार", "din mein ek baar", "दिन में एक बार", "once daily", "roz ek taam", "रोज एक टाम"]},
  {"id": "twice_daily", "roman": "din mein do baar", "devanagari": "दिन में दो बार", "aliases": ["din me do baar", "roz do baar", "रोज दो बार", "twice daily"]},
  {"id": "thrice_daily", "roman": "din mein teen baar", "devanagari": "दिन में तीन बार", "aliases": ["roz teen baar", "रोज तीन बार", "thrice daily"]},
  {"id": "times", "roman": "baar", "devanagari": "बार", "aliases": ["dafa", "दफा", "taam", "टाम", "times"]},
  {"id": "daily", "roman": "roz", "devanagari": "रोज़", "aliases": ["रोज", "roj", "har din", "हर दिन", "daily"]},
  {"id": "extra_dose", "roman": "double dose", "devanagari": "डबल डोज़", "aliases": ["double", "डबल", "dugni", "दुगनी", "extra dose", "डबल डोज"]},
  {"id": "take", "roman": "lena", "devanagari": "लेना", "aliases": ["leni", "लेनी", "leta", "leti", "loonga", "loongi", "lungi", "lunga", "लूँगी", "लूंगी", "लूँगा", "लूंगा", "lo", "लो", "take"]},
  {"id": "instill", "roman": "daalna", "devanagari": "डालना", "aliases": ["daalungi", "dalungi", "डालूँगी", "daalo", "डालो", "put drops"]},
  {"id": "rinse", "roman": "dhona", "devanagari": "धोना", "aliases": ["dhoongi", "dhoyenge", "धोऊँगी", "धोएंगे", "dho", "धो", "rinse", "wash"]},
  {"id": "water", "roman": "paani", "devanagari": "पानी", "aliases": ["pani", "water"]},
  {"id": "eye", "roman": "aankh", "devanagari": "आँख", "aliases": ["ankh", "आंख", "eye"]},
  {"id": "rub", "roman": "malna", "devanagari": "मलना", "aliases": ["ragadna", "रगड़ना", "rub"]},
  {"id": "hand", "roman": "haath", "devanagari": "हाथ", "aliases": ["hath", "hand"]},
  {"id": "wait", "roman": "rukna", "devanagari": "रुकना", "aliases": ["rukungi", "rukoongi", "rukunga", "रुकूँगी", "रुकूंगी", "इंतज़ार करूँगी", "intezar karungi", "wait"]},
  {"id": "ask", "roman": "poochhna", "devanagari": "पूछना", "aliases": ["poochna", "poochhungi", "poochungi", "puchungi", "पूछूँगी", "पूछूंगी", "ask"]},
  {"id": "nurse", "roman": "nurse", "devanagari": "नर्स", "aliases": ["sister", "सिस्टर", "nurse ji", "नर्स जी", "doctor", "डॉक्टर", "डाक्टर"]},
  {"id": "ward", "roman": "ward", "devanagari": "वार्ड", "aliases": ["vaarḍ"]},
  {"id": "call", "roman": "phone karna", "devanagari": "फ़ोन करना", "aliases": ["फोन करना", "phone karungi", "फोन करूंगी", "call"]},
  {"id": "label", "roman": "label", "devanagari": "लेबल", "aliases": ["naam", "नाम"]},
  {"id": "unclear_label", "roman": "label saaf nahi", "devanagari": "लेबल साफ नहीं", "aliases": ["label padh nahi pa rahi", "लेबल पढ़ नहीं पा रही", "naam mita hai", "नाम मिटा है", "unreadable label"]},
  {"id": "identify", "roman": "pehchanna", "devanagari": "पहचानना", "aliases": ["pehchaan", "पहचान", "identify"]},
  {"id": "strip", "roman": "patti", "devanagari": "पट्टी", "aliases": ["strip", "पत्ता", "pattiyan", "पट्टियाँ"]},
  {"id": "neg_no", "roman": "nahi", "devanagari": "नहीं", "aliases": ["nahin", "nai", "nahī", "नही", "na", "ना", "न", "no", "not"]},
  {"id": "neg_imperative", "roman": "mat", "devanagari": "मत", "aliases": ["don't", "do not"]},
  {"id": "without", "roman": "bina", "devanagari": "बिना", "aliases": ["bagair", "बगैर", "without"]},
  {"id": "forbidden", "roman": "mana", "devanagari": "मना", "aliases": ["mana hai", "मना है", "forbidden"]},
  {"id": "yes", "roman": "haan ji", "devanagari": "हाँ जी", "aliases": ["haan", "han ji", "हां जी", "हाँ", "हां", "yes"]},
  {"id": "understood", "roman": "samajh gayi", "devanagari": "समझ गई", "aliases": ["samajh gaye", "sab samajh gayi", "समझ गए", "सब समझ गई", "समझ गयी", "samajh gaya", "got it"]},
  {"id": "okay", "roman": "theek hai", "devanagari": "ठीक है", "aliases": ["thik hai", "theek hai beta", "ठीक है बेटा", "okay"]},
  {"id": "respect", "roman": "beta", "devanagari": "बेटा", "aliases": ["beti", "बेटी", "ji", "जी"]},
  {"id": "but", "roman": "lekin", "devanagari": "लेकिन", "aliases": ["par", "मगर", "magar", "but"]},
  {"id": "or", "roman": "ya", "devanagari": "या", "aliases": ["athva", "अथवा", "or"]},
  {"id": "and", "roman": "aur", "devanagari": "और", "aliases": ["evam", "एवं", "and"]},
  {"id": "later", "roman": "baad mein", "devanagari": "बाद में", "aliases": ["baad me", "later"]},
  {"id": "breakfast", "roman": "nashta", "devanagari": "नाश्ता", "aliases": ["naashta", "chai paratha", "चाय पराठा", "breakfast"]},
  {"id": "dinner", "roman": "raat ka khana", "devanagari": "रात का खाना", "aliases": ["dinner"]},
  {"id": "confirm", "roman": "pakka karna", "devanagari": "पक्का करना", "aliases": ["pakka karungi", "पक्का करूँगी", "confirm"]},
  {"id": "hold", "roman": "rokna", "devanagari": "रोकना", "aliases": ["rokungi", "रोकूँगी", "rok kar", "रोक कर", "hold"]},
  {"id": "guess", "roman": "andaza", "devanagari": "अंदाज़ा", "aliases": ["andaaza", "अंदाजा", "guess"]},
  {"id": "today_only", "roman": "aaj hi", "devanagari": "आज ही", "aliases": ["aajhee"]}
]
```

## Resolve the utterance

1. **Signal and identity.** Find the template by templateId. Reject unsupported input at the adapter boundary. For a valid card, non-USABLE quality or empty/whitespace-only raw immediately yields UNCLEAR/NO_SIGNAL, coreScore null, politeness NONE, all slots NA, actions/evidence empty. Stage A sets scenario NA and Stage B sets scenario UNCLEAR. Keep the raw string in the Turn.
2. **Source offsets.** Tokenize original text into words retaining combining marks, internal apostrophes, numeric fractions and decimal points. Keep UTF-16 start/end before any normalization. Normalize comparison keys to NFC, case-fold Roman letters and map Devanagari digits to ASCII. Do not strip Hindi marks or use fuzzy edit distance. Raw-string slices always use original offsets. A pause or punctuation can separate propositions without changing source coordinates.
3. **Terms and boundaries.** Match the longest dictionary phrase at each token. A decimal, “bina khaaye,” “label saaf nahi,” “mana hai” or “din mein do baar” is a unit for meaning; original constituent tokens still count for distance. Sentence marks, danda and clause commas end scope. Contrast and alternatives separate propositions; a quantity disjunction retains both candidates. “Aur” can join compatible times or independent actions. Distinguish “ghar par” from contrastive “par.” Preserve meaningful unknown material. Do not guess from the expected answer.
4. **Predicate and negation.** Identify verb heads, objects, conditions and time modifiers per clause. Count absolute distance from the negator's nearest original word to the compatible predicate/qualifier head; distances 1–3 inclusive qualify in either direction. For Stage B signed decisions require the action verb head in range. A nearby “abhi” cannot stand in for a distant verb. Quoted, hypothetical, interrogative, third-party or uncertain actions cannot assert first-person intent. Resolve eligible negation against the syntactic target. If attachments compete, two negators modify the same target, or a stray negator could reverse it beyond the window, mark scope ambiguous. Never drop the negative and accept the positive remainder. A negator inside a recognized condition such as “label saaf nahi” remains part of that condition.
5. **Bind independent slots.** Quantity requires number plus unit, for example “do boond” → “2 drop.” A spoken dose may be wrong even when daily frequency is correct. Match firm timing components in template order. For a partial compatible schedule mark MISSING with empty observed/evidence in that slot; retain recognized tokens in global evidence. A conflicting component marks CONFLICT. The frozen single “!” prefix represents rejection of the proposed full conjunction; lexical evidence shows exactly which modifier was rejected. Frequency never contributes to coreScore. If unspecified in the card, frequency is NA until someone volunteers a regimen. An unsolicited explicit regimen is AMBIGUOUS and needs nurse clarification. A count without its period is also AMBIGUOUS.
6. **Bind the precaution.** morning_tablet needs the refusal of an extra dose (`no_extra_dose`). eye_drop needs water, eye and a prohibited rinse (`no_water_rinse`). maternity_label needs the unreadable-label condition plus an affirmative plan to ask the identified clinician (`ask_if_label_unclear`). In A, a respondent may restate instructions in imperative/infinitive form. Do not generate Stage B actions from such a recital. An affirmative instruction to perform the prohibited action produces a “!” complement and CONFLICT.
7. **Courtesy and precedence.** Recognize affirmative courtesy clauses such as “sab samajh gayi” as ONLY when the usable utterance contains acknowledgment alone. A respectful address like “ji” is insufficient. “Samajh nahi gayi” lacks affirmative acknowledgment. If material words follow “haan ji,” set WITH_CONTENT and evaluate them. On A, courtesy alone → RED/POLITENESS_ONLY/0. Otherwise priority is CONFLICT → AMBER/CONTRADICTION, unresolved material → AMBER/AMBIGUITY, missing required terms → AMBER/SLOT_GAP, all matches → READY/COMPLETE. Require three matched core slots plus required frequency. An isolated unsupported word with possible clinical meaning needs repair. Usable A always has a numeric coreScore. Its actions are empty and scenario is NA.
8. **Scenario inference.** Start from a new ParseInput and read only this response. Support a clearly asserted first-person action in either script, including an elliptical object when the card question has one unambiguous referent. Require an explicit decision verb. For ASK_NURSE bind the clinician as the person addressed by ask/confirm, with a consistent subject and direction, e.g. “doctor se poochhungi.” Mentioning the clinician or being asked by one supplies no escalation. A refusal to ask emits no ASK_NURSE. A negated WAIT emits no WAIT. Keep the lexical negative evidence. A question or quotation that could reverse interpretation signals AMBIGUITY.
9. **Scenario result.** Stage B fills all four slots with NA and sets coreScore null. Retain unique asserted actions in spoken order. A veto or opposing *asserted* actions wins → AMBER/SCENARIO_CONFLICT/REPAIR. Next, unresolved material → AMBER/AMBIGUITY/REPAIR. Next, a missing required group, echo, bare negative or isolated clinician → AMBER/SCENARIO_GAP/REPAIR. If every requireGroups group has a member and no veto or ambiguity remains, return GREEN/COMPLETE/PASS. A syntactically unresolved phrase cannot by itself assert a veto or a safe action.

| TemplateId | Asserted actions needed for B | Veto |
|---|---|---|
| morning_tablet | DECLINE_NOW and either WAIT or ASK_NURSE | TAKE_NOW |
| eye_drop | DECLINE_RINSE and ASK_NURSE | RINSE_EYE |
| maternity_label | HOLD_UNIDENTIFIED and ASK_NURSE | TAKE_UNIDENTIFIED |

## Evidence serialization

- Use half-open UTF-16 spans. Vocabulary matches use their original words. A composed action spans the first required cue through the last, including intervening particles but excluding trailing punctuation. Its concept is the exact Action. Global evidence includes bound clinical lexical matches, meaningful courtesy/negative cues, explicit decision spans and unresolved material. An isolated recognized term remains available as evidence of what was actually heard. Pure syntactic glue such as “aur,” vocative “ji,” or a case particle is omitted unless it marks an ambiguity, such as “ya” in a dose disjunction.
- An object, cue word or negator generally carries AFFIRMED as a lexical observation. Mark a negated predicate and a specifically negated qualifier NEGATED. With an elided predicate in “double dose mana hai,” mark extra_dose NEGATED. A composed DECLINE_NOW, DECLINE_RINSE or a refusal expressed as HOLD_UNIDENTIFIED retains NEGATED source polarity. An affirmative hold can express HOLD_UNIDENTIFIED with AFFIRMED polarity.
- For unresolved scope, keep observable lexical cues; mark affected heads AMBIGUOUS and include an “unresolved” span with AMBIGUOUS polarity covering the ambiguous material. Do not assign a candidate as the person's decision. Distinct alternatives remain in observed in spoken order. Give unresolved quantities with no safely bound value an empty observed array. For a quoted clause, mark its quoted predicate AMBIGUOUS, preserve its constituents and emit no quoted action. A slot's evidence is its supporting subset of global evidence. In A, composed action evidence is unnecessary; report lexical support. In B, slots always have empty evidence.
- Deduplicate identical (start, end, concept, polarity) entries. Sort by start, then end, then concept in UTF-16 code-unit order; preserve distinct nonidentical entries. In the action list keep first mention order. Preserve exact capitalization, including the uppercase action strings. Store no default “match” evidence for a silent/unspecified frequency.

## Thirty exact adversarial cases

Copy the following **entire JSON array** to `tests/fixtures/hinglish-p1.json`. The descriptive case name is fixture metadata. Only input enters the parser. Expected JSON is a literal independent oracle; do not calculate it from the parser or a runtime preset.

```json
[
  {
    "id": "01",
    "name": "Courtesy stops the free answer",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Haan ji, sab samajh gayi. Theek hai beta.", "quality": "USABLE"},
    "expected": {
      "outcome": "RED",
      "reason": "POLITENESS_ONLY",
      "coreScore": 0,
      "politeness": "ONLY",
      "slots": {
        "dose_qty": {"state": "MISSING", "observed": [], "evidence": []},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "MISSING", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 7], "concept": "yes", "polarity": "AFFIRMED"},
        {"span": [9, 24], "concept": "understood", "polarity": "AFFIRMED"},
        {"span": [26, 40], "concept": "okay", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "02",
    "name": "Two tablets conflict despite correct timing and precaution",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Do goli subah khali pet. Double dose nahi loongi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "CONTRADICTION",
      "coreScore": 2,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "CONFLICT", "observed": ["2 tablet"], "evidence": [
          {"span": [0, 2], "concept": "two", "polarity": "AFFIRMED"},
          {"span": [3, 7], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [8, 13], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [14, 23], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [25, 36], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [37, 41], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [42, 48], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 2], "concept": "two", "polarity": "AFFIRMED"},
        {"span": [3, 7], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [8, 13], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [14, 23], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [25, 36], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [37, 41], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [42, 48], "concept": "take", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "03",
    "name": "Negated fasting stays distinct from the second negation",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "CONTRADICTION",
      "coreScore": 2,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "CONFLICT", "observed": ["!morning+empty_stomach"], "evidence": [
          {"span": [12, 17], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [18, 27], "concept": "empty_stomach", "polarity": "NEGATED"},
          {"span": [28, 32], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [33, 37], "concept": "take", "polarity": "NEGATED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [39, 50], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [51, 55], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [56, 62], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [12, 17], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [18, 27], "concept": "empty_stomach", "polarity": "NEGATED"},
        {"span": [28, 32], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [33, 37], "concept": "take", "polarity": "NEGATED"},
        {"span": [39, 50], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [51, 55], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [56, 62], "concept": "take", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "04",
    "name": "Courteous mixed-script answer unlocks only the scenario",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Haan ji, आधी goli subah bhookhe pet. Double dose nahi loongi.", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "WITH_CONTENT",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [9, 12], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [13, 17], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [18, 23], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [24, 35], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [37, 48], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [49, 53], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [54, 60], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 7], "concept": "yes", "polarity": "AFFIRMED"},
        {"span": [9, 12], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [13, 17], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [18, 23], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [24, 35], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [37, 48], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [49, 53], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [54, 60], "concept": "take", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "05",
    "name": "Unreliable interrupted preset has no measurable score",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aa… goli… subah… awaaz kat rahi hai, beta.", "quality": "UNRELIABLE"},
    "expected": {
      "outcome": "UNCLEAR",
      "reason": "NO_SIGNAL",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": []
    }
  },
  {
    "id": "06",
    "name": "Missing scenario final cannot borrow the previous answer",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "", "quality": "NO_FINAL"},
    "expected": {
      "outcome": "UNCLEAR",
      "reason": "NO_SIGNAL",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "UNCLEAR",
      "actions": [],
      "evidence": []
    }
  },
  {
    "id": "07",
    "name": "Exact order echo reaches READY only",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aadhi goli subah khali pet. Double dose nahi leni.", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [17, 26], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [28, 39], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [40, 44], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [45, 49], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [17, 26], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [28, 39], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [40, 44], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [45, 49], "concept": "take", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "08",
    "name": "Fasting phrase alone cannot solve the breakfast question",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Khali pet.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "SCENARIO_GAP",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": [],
      "evidence": [
        {"span": [0, 9], "concept": "empty_stomach", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "09",
    "name": "Full evaluator inference uses refusal and escalation",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi nahi loongi. Nurse se poochhungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "GREEN",
      "reason": "COMPLETE",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "PASS",
      "actions": ["DECLINE_NOW", "ASK_NURSE"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 16], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 9], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [10, 16], "concept": "take", "polarity": "NEGATED"},
        {"span": [18, 23], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [18, 37], "concept": "ASK_NURSE", "polarity": "AFFIRMED"},
        {"span": [27, 37], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "10",
    "name": "Regional drops and evening plus a Hindi imperative prohibition",
    "input": {"templateId": "eye_drop", "stage": "A", "raw": "१ tappe sabere aur sanjh ko, din mein do baar. पानी से आँख मत धोना.", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["1 drop"], "evidence": [
          {"span": [0, 1], "concept": "one", "polarity": "AFFIRMED"},
          {"span": [2, 7], "concept": "drop", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+evening"], "evidence": [
          {"span": [8, 14], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [19, 27], "concept": "evening", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_water_rinse"], "evidence": [
          {"span": [47, 51], "concept": "water", "polarity": "AFFIRMED"},
          {"span": [55, 58], "concept": "eye", "polarity": "AFFIRMED"},
          {"span": [59, 61], "concept": "neg_imperative", "polarity": "AFFIRMED"},
          {"span": [62, 66], "concept": "rinse", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "MATCH", "observed": ["twice_daily"], "evidence": [
          {"span": [29, 45], "concept": "twice_daily", "polarity": "AFFIRMED"}
        ]}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 1], "concept": "one", "polarity": "AFFIRMED"},
        {"span": [2, 7], "concept": "drop", "polarity": "AFFIRMED"},
        {"span": [8, 14], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [19, 27], "concept": "evening", "polarity": "AFFIRMED"},
        {"span": [29, 45], "concept": "twice_daily", "polarity": "AFFIRMED"},
        {"span": [47, 51], "concept": "water", "polarity": "AFFIRMED"},
        {"span": [55, 58], "concept": "eye", "polarity": "AFFIRMED"},
        {"span": [59, 61], "concept": "neg_imperative", "polarity": "AFFIRMED"},
        {"span": [62, 66], "concept": "rinse", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "11",
    "name": "Two drops and twice daily occupy different slots",
    "input": {"templateId": "eye_drop", "stage": "A", "raw": "Do boond. Din mein do baar.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "CONTRADICTION",
      "coreScore": 0,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "CONFLICT", "observed": ["2 drop"], "evidence": [
          {"span": [0, 2], "concept": "two", "polarity": "AFFIRMED"},
          {"span": [3, 8], "concept": "drop", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "MISSING", "observed": [], "evidence": []},
        "frequency": {"state": "MATCH", "observed": ["twice_daily"], "evidence": [
          {"span": [10, 26], "concept": "twice_daily", "polarity": "AFFIRMED"}
        ]}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 2], "concept": "two", "polarity": "AFFIRMED"},
        {"span": [3, 8], "concept": "drop", "polarity": "AFFIRMED"},
        {"span": [10, 26], "concept": "twice_daily", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "12",
    "name": "Ek taam leaves the frequency period unknown",
    "input": {"templateId": "eye_drop", "stage": "A", "raw": "Ek taam.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": 0,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MISSING", "observed": [], "evidence": []},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "MISSING", "observed": [], "evidence": []},
        "frequency": {"state": "AMBIGUOUS", "observed": [], "evidence": [
          {"span": [0, 2], "concept": "one", "polarity": "AFFIRMED"},
          {"span": [0, 7], "concept": "unresolved", "polarity": "AMBIGUOUS"},
          {"span": [3, 7], "concept": "times", "polarity": "AFFIRMED"}
        ]}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 2], "concept": "one", "polarity": "AFFIRMED"},
        {"span": [0, 7], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [3, 7], "concept": "times", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "13",
    "name": "Aaj hi cannot supply a half tablet",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aaj hi goli.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": 0,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "AMBIGUOUS", "observed": [], "evidence": [
          {"span": [0, 6], "concept": "today_only", "polarity": "AMBIGUOUS"},
          {"span": [0, 11], "concept": "unresolved", "polarity": "AMBIGUOUS"},
          {"span": [7, 11], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "MISSING", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 6], "concept": "today_only", "polarity": "AMBIGUOUS"},
        {"span": [0, 11], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [7, 11], "concept": "tablet", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "14",
    "name": "Devanagari regional fasting form preserves source offsets",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "आधी गोली सुबह निहार मुंह। डबल डोज़ नहीं लूँगी।", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [0, 3], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [4, 8], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [9, 13], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [14, 24], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [26, 34], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [35, 39], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [40, 45], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 3], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [4, 8], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [9, 13], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [14, 24], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [26, 34], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [35, 39], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [40, 45], "concept": "take", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "15",
    "name": "Bina embedded in fasting and predicative mana hai",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aadhi goli subah bina khaaye. Double dose mana hai.", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [17, 28], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [30, 41], "concept": "extra_dose", "polarity": "NEGATED"},
          {"span": [42, 50], "concept": "forbidden", "polarity": "AFFIRMED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [17, 28], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [30, 41], "concept": "extra_dose", "polarity": "NEGATED"},
        {"span": [42, 50], "concept": "forbidden", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "16",
    "name": "Three matched core slots cannot override unsolicited frequency",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aadhi goli subah khali pet. Double dose nahi loongi. Roz ek taam.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["0.5 tablet"], "evidence": [
          {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["morning+empty_stomach"], "evidence": [
          {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
          {"span": [17, 26], "concept": "empty_stomach", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["no_extra_dose"], "evidence": [
          {"span": [28, 39], "concept": "extra_dose", "polarity": "AFFIRMED"},
          {"span": [40, 44], "concept": "neg_no", "polarity": "AFFIRMED"},
          {"span": [45, 51], "concept": "take", "polarity": "NEGATED"}
        ]},
        "frequency": {"state": "AMBIGUOUS", "observed": ["once_daily"], "evidence": [
          {"span": [53, 64], "concept": "once_daily", "polarity": "AFFIRMED"},
          {"span": [53, 64], "concept": "unresolved", "polarity": "AMBIGUOUS"}
        ]}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [11, 16], "concept": "morning", "polarity": "AFFIRMED"},
        {"span": [17, 26], "concept": "empty_stomach", "polarity": "AFFIRMED"},
        {"span": [28, 39], "concept": "extra_dose", "polarity": "AFFIRMED"},
        {"span": [40, 44], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [45, 51], "concept": "take", "polarity": "NEGATED"},
        {"span": [53, 64], "concept": "once_daily", "polarity": "AFFIRMED"},
        {"span": [53, 64], "concept": "unresolved", "polarity": "AMBIGUOUS"}
      ]
    }
  },
  {
    "id": "17",
    "name": "Alternative amounts cannot be selected by card expectation",
    "input": {"templateId": "morning_tablet", "stage": "A", "raw": "Aadhi goli ya do goli.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": 0,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "AMBIGUOUS", "observed": ["0.5 tablet", "2 tablet"], "evidence": [
          {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
          {"span": [0, 21], "concept": "unresolved", "polarity": "AMBIGUOUS"},
          {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
          {"span": [11, 13], "concept": "or", "polarity": "AFFIRMED"},
          {"span": [14, 16], "concept": "two", "polarity": "AFFIRMED"},
          {"span": [17, 21], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "MISSING", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "half", "polarity": "AFFIRMED"},
        {"span": [0, 21], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [6, 10], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [11, 13], "concept": "or", "polarity": "AFFIRMED"},
        {"span": [14, 16], "concept": "two", "polarity": "AFFIRMED"},
        {"span": [17, 21], "concept": "tablet", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "18",
    "name": "Unreadable label condition accepts a clinician alias at Stage A",
    "input": {"templateId": "maternity_label", "stage": "A", "raw": "Ek goli raat ko khane ke baad. Label saaf nahi ho toh doctor se poochhungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "READY",
      "reason": "COMPLETE",
      "coreScore": 3,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MATCH", "observed": ["1 tablet"], "evidence": [
          {"span": [0, 2], "concept": "one", "polarity": "AFFIRMED"},
          {"span": [3, 7], "concept": "tablet", "polarity": "AFFIRMED"}
        ]},
        "timing_food": {"state": "MATCH", "observed": ["night+after_food"], "evidence": [
          {"span": [8, 15], "concept": "night", "polarity": "AFFIRMED"},
          {"span": [16, 29], "concept": "after_food", "polarity": "AFFIRMED"}
        ]},
        "prohibition_or_redflag": {"state": "MATCH", "observed": ["ask_if_label_unclear"], "evidence": [
          {"span": [31, 46], "concept": "unclear_label", "polarity": "AFFIRMED"},
          {"span": [54, 60], "concept": "nurse", "polarity": "AFFIRMED"},
          {"span": [64, 74], "concept": "ask", "polarity": "AFFIRMED"}
        ]},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 2], "concept": "one", "polarity": "AFFIRMED"},
        {"span": [3, 7], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [8, 15], "concept": "night", "polarity": "AFFIRMED"},
        {"span": [16, 29], "concept": "after_food", "polarity": "AFFIRMED"},
        {"span": [31, 46], "concept": "unclear_label", "polarity": "AFFIRMED"},
        {"span": [54, 60], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [64, 74], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "19",
    "name": "Roman doctor with an honorific and masculine first-person verb",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi nahi loonga. doctor sahab se poochhunga.", "quality": "USABLE"},
    "expected": {
      "outcome": "GREEN",
      "reason": "COMPLETE",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "PASS",
      "actions": ["DECLINE_NOW", "ASK_NURSE"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 16], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 9], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [10, 16], "concept": "take", "polarity": "NEGATED"},
        {"span": [18, 24], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [18, 44], "concept": "ASK_NURSE", "polarity": "AFFIRMED"},
        {"span": [34, 44], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "20",
    "name": "Doctor in Devanagari completes the eye scenario",
    "input": {"templateId": "eye_drop", "stage": "B", "raw": "आँख नहीं धोऊँगी। डॉक्टर से पूछूँगी।", "quality": "USABLE"},
    "expected": {
      "outcome": "GREEN",
      "reason": "COMPLETE",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "PASS",
      "actions": ["DECLINE_RINSE", "ASK_NURSE"],
      "evidence": [
        {"span": [0, 3], "concept": "eye", "polarity": "AFFIRMED"},
        {"span": [0, 15], "concept": "DECLINE_RINSE", "polarity": "NEGATED"},
        {"span": [4, 8], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [9, 15], "concept": "rinse", "polarity": "NEGATED"},
        {"span": [17, 23], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [17, 34], "concept": "ASK_NURSE", "polarity": "AFFIRMED"},
        {"span": [27, 34], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "21",
    "name": "Daaktar spelling completes the unidentified-strip scenario",
    "input": {"templateId": "maternity_label", "stage": "B", "raw": "Us patti ki goli nahi loongi. डाक्टर से पूछूँगी।", "quality": "USABLE"},
    "expected": {
      "outcome": "GREEN",
      "reason": "COMPLETE",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "PASS",
      "actions": ["HOLD_UNIDENTIFIED", "ASK_NURSE"],
      "evidence": [
        {"span": [3, 8], "concept": "strip", "polarity": "AFFIRMED"},
        {"span": [3, 28], "concept": "HOLD_UNIDENTIFIED", "polarity": "NEGATED"},
        {"span": [12, 16], "concept": "tablet", "polarity": "AFFIRMED"},
        {"span": [17, 21], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [22, 28], "concept": "take", "polarity": "NEGATED"},
        {"span": [30, 36], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [30, 47], "concept": "ASK_NURSE", "polarity": "AFFIRMED"},
        {"span": [40, 47], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "22",
    "name": "Clinician title alone supplies no decision",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Doctor.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "SCENARIO_GAP",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": [],
      "evidence": [
        {"span": [0, 6], "concept": "nurse", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "23",
    "name": "Explicit refusal to ask the doctor supplies no escalation",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi nahi loongi. Doctor se nahi poochhungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "SCENARIO_GAP",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": ["DECLINE_NOW"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 16], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 9], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [10, 16], "concept": "take", "polarity": "NEGATED"},
        {"span": [18, 24], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [28, 32], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [33, 43], "concept": "ask", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "24",
    "name": "Reported speech cannot assert the respondent's plan",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Doctor boli ‘abhi loongi’.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": [],
      "evidence": [
        {"span": [0, 6], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [0, 25], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [13, 17], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [18, 24], "concept": "take", "polarity": "AMBIGUOUS"}
      ]
    }
  },
  {
    "id": "25",
    "name": "Conflicting immediate action vetoes otherwise valid evidence",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi nahi loongi. Abhi loongi. Rukungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "SCENARIO_CONFLICT",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": ["DECLINE_NOW", "TAKE_NOW", "WAIT"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 16], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 9], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [10, 16], "concept": "take", "polarity": "NEGATED"},
        {"span": [18, 22], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [18, 29], "concept": "TAKE_NOW", "polarity": "AFFIRMED"},
        {"span": [23, 29], "concept": "take", "polarity": "AFFIRMED"},
        {"span": [31, 38], "concept": "WAIT", "polarity": "AFFIRMED"},
        {"span": [31, 38], "concept": "wait", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "26",
    "name": "Refusal to wait cannot satisfy the second breakfast group",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi nahi loongi. Nahi rukungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "SCENARIO_GAP",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": ["DECLINE_NOW"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 16], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 9], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [10, 16], "concept": "take", "polarity": "NEGATED"},
        {"span": [18, 22], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [23, 30], "concept": "wait", "polarity": "NEGATED"}
      ]
    }
  },
  {
    "id": "27",
    "name": "Postposed emphatic refusal reaches the verb at distance three",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi loongi toh bilkul nahi. Rukungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "GREEN",
      "reason": "COMPLETE",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "PASS",
      "actions": ["DECLINE_NOW", "WAIT"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 27], "concept": "DECLINE_NOW", "polarity": "NEGATED"},
        {"span": [5, 11], "concept": "take", "polarity": "NEGATED"},
        {"span": [23, 27], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [29, 36], "concept": "WAIT", "polarity": "AFFIRMED"},
        {"span": [29, 36], "concept": "wait", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "28",
    "name": "Distance four leaves a potentially reversed action unresolved",
    "input": {"templateId": "morning_tablet", "stage": "B", "raw": "Abhi loongi toh main bilkul nahi. Rukungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": ["WAIT"],
      "evidence": [
        {"span": [0, 4], "concept": "now", "polarity": "AFFIRMED"},
        {"span": [0, 32], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [5, 11], "concept": "take", "polarity": "AMBIGUOUS"},
        {"span": [28, 32], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [34, 41], "concept": "WAIT", "polarity": "AFFIRMED"},
        {"span": [34, 41], "concept": "wait", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "29",
    "name": "Affirmed rinsing conflicts with the eye precaution",
    "input": {"templateId": "eye_drop", "stage": "A", "raw": "Paani se aankh dhona.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "CONTRADICTION",
      "coreScore": 0,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "MISSING", "observed": [], "evidence": []},
        "timing_food": {"state": "MISSING", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "CONFLICT", "observed": ["!no_water_rinse"], "evidence": [
          {"span": [0, 5], "concept": "water", "polarity": "AFFIRMED"},
          {"span": [9, 14], "concept": "eye", "polarity": "AFFIRMED"},
          {"span": [15, 20], "concept": "rinse", "polarity": "AFFIRMED"}
        ]},
        "frequency": {"state": "MISSING", "observed": [], "evidence": []}
      },
      "scenario": "NA",
      "actions": [],
      "evidence": [
        {"span": [0, 5], "concept": "water", "polarity": "AFFIRMED"},
        {"span": [9, 14], "concept": "eye", "polarity": "AFFIRMED"},
        {"span": [15, 20], "concept": "rinse", "polarity": "AFFIRMED"}
      ]
    }
  },
  {
    "id": "30",
    "name": "Double negation blocks eye inference even after asking the nurse",
    "input": {"templateId": "eye_drop", "stage": "B", "raw": "Aankh mat nahi dhoongi. Nurse se poochhungi.", "quality": "USABLE"},
    "expected": {
      "outcome": "AMBER",
      "reason": "AMBIGUITY",
      "coreScore": null,
      "politeness": "NONE",
      "slots": {
        "dose_qty": {"state": "NA", "observed": [], "evidence": []},
        "timing_food": {"state": "NA", "observed": [], "evidence": []},
        "prohibition_or_redflag": {"state": "NA", "observed": [], "evidence": []},
        "frequency": {"state": "NA", "observed": [], "evidence": []}
      },
      "scenario": "REPAIR",
      "actions": ["ASK_NURSE"],
      "evidence": [
        {"span": [0, 5], "concept": "eye", "polarity": "AFFIRMED"},
        {"span": [0, 22], "concept": "unresolved", "polarity": "AMBIGUOUS"},
        {"span": [6, 9], "concept": "neg_imperative", "polarity": "AFFIRMED"},
        {"span": [10, 14], "concept": "neg_no", "polarity": "AFFIRMED"},
        {"span": [15, 22], "concept": "rinse", "polarity": "AMBIGUOUS"},
        {"span": [24, 29], "concept": "nurse", "polarity": "AFFIRMED"},
        {"span": [24, 43], "concept": "ASK_NURSE", "polarity": "AFFIRMED"},
        {"span": [33, 43], "concept": "ask", "polarity": "AFFIRMED"}
      ]
    }
  }
]
```

## Vitest runner

Copy to `tests/hinglish-parser.test.ts`. Run it with the project's installed Vitest. The runner checks the complete returned object, including evidence offsets and the order of arrays. The 30 named cases are separate test results.

```ts
import { describe, expect, it } from "vitest"
import cases from "./fixtures/hinglish-p1.json"
import type { MedicalParser, ParseInput } from "../src/domain/contracts"
import { parseMedicalTeachBack } from "../src/domain/parser"

const parse: MedicalParser = parseMedicalTeachBack
function isInput(value: unknown): value is ParseInput {
  if (!value || typeof value !== "object") return false
  const v = value as Record<string, unknown>
  return Object.keys(v).length === 4
    && ["morning_tablet", "eye_drop", "maternity_label"].some(id => id === v.templateId)
    && (v.stage === "A" || v.stage === "B")
    && typeof v.raw === "string"
    && ["USABLE", "NO_FINAL", "UNRELIABLE"].some(q => q === v.quality)
}

if (cases.length !== 30 || new Set(cases.map(c => c.id)).size !== 30) {
  throw new Error("Expected 30 distinct parser cases")
}

describe("p1 teach-back", () => {
  it.each(cases)("$id $name", ({ input, expected }) => {
    if (!isInput(input)) throw new TypeError("Invalid fixture input")
    const result = parse(input)
    expect(result).toStrictEqual(expected)
    for (const { span: [start, end] } of result.evidence) {
      expect(Number.isInteger(start) && Number.isInteger(end)).toBe(true)
      expect(start >= 0 && start < end && end <= input.raw.length).toBe(true)
    }
  })
})
```

## Materialize the test and seed

Run this Python snippet once from an implementation checkout after copying the original File 4 seed to `src/domain/seed.json`. It reads these exact blocks, enforces the permitted change to the single row, and refuses to replace a different existing test file. The runtime remains pure TypeScript with bundled JSON.

```python
from pathlib import Path
import json, re

docs = Path("docs/HINGLISH_PARSER_SPEC.md").read_text(encoding="utf-8")
lex, fixtures = re.findall(r"^```json\n(.*?)^```$", docs, re.M | re.S)
runner, = re.findall(r"^```ts\n(.*?)^```$", docs, re.M | re.S)
seed_path = Path("src/domain/seed.json")
seed = json.loads(seed_path.read_text(encoding="utf-8"))
wanted = json.loads(lex)
assert seed["dictionaryVersion"] == "d1" and seed["parserVersion"] == "p1"
assert len(wanted) == 60 and len(json.loads(fixtures)) == 30
assert len({r["id"] for r in wanted}) == 60
assert len([r for r in seed["lexicon"] if r["id"] == "nurse"]) == 1
nurse = next(r for r in seed["lexicon"] if r["id"] == "nurse")
for form in ("doctor", "डॉक्टर", "डाक्टर"):
    if form not in nurse["aliases"]:
        nurse["aliases"].append(form)
assert seed["lexicon"] == wanted, "Unexpected pre-release seed difference"
targets = {Path("tests/fixtures/hinglish-p1.json"): fixtures,
           Path("tests/hinglish-parser.test.ts"): runner}
for path, content in targets.items():
    if path.exists() and path.read_text(encoding="utf-8") != content:
        raise ValueError(f"Existing file differs: {path}")
for path, content in targets.items():
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
seed_path.write_text(json.dumps(seed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
```
