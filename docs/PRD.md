# Discharge Teach-Back · Product requirements

## The bedside decision

An elder is about to leave a fixed-package surgical unit. A nurse reads a fictional discharge card. “Haan ji, samajh gaye” can mean “I heard you,” particularly when the patient wants to be courteous or a family member is eager to help. Give the nurse one decision at a time: explain a specific part again, ask how it applies to a changed situation, or document who demonstrated it. “Bologe Toh Tum Dikhoge” becomes visible in the preserved words and speaker tag.

The reviewer can follow the evidence from what was said to why an answer needs repair. The elder gets an optional five-second human-checked reminder in the observed speaker's voice. The nurse can end any attempt with an unverified follow-up. The software provides no diagnosis, treatment plan, dosing recommendation or real-patient clearance.

## Users, payer and frequency

| Person | Actual job in this rehearsal | Evidence to collect in a later study |
|---|---|---|
| Discharge nurse | Select the authorized sample, check who speaks, repair one discrepancy, review the scenario answer and seal. | The brief's 40 uses/day is a **workflow hypothesis**. Observe actual eligible discharges, starts, completion time, abandoned rounds and how often review changes the apparent result. |
| Elder or family caregiver | Explain the sample in plain language, answer one changed situation and optionally record a short reminder. | Two replays/day is a **habit hypothesis**. It describes voluntary replay opportunities. It must never determine the prescribed frequency. Replays inside WhatsApp are unobservable here. |
| Nursing lead or quality manager | Review the attributed evidence and follow-up from a discharge interaction; identify which instructions needed another explanation. | Reviewers should distinguish elder, caregiver, scripted demo and assisted follow-up from the exported receipt alone. |
| Buyer hypothesis | Fixed-package cataract/eye and maternity chains, including units handling PM-JAY packages. A chain bears staff time and some follow-up costs within its operating model. NABH-accredited hospitals are prospective buyers for exportable discharge-education evidence. | Test the budget holder, which costs the package actually includes, and whether the local quality team accepts this evidence design. No measured savings or accreditation claim. |

NABH publishes patient/family education terminology and discharge materials. This prototype can supply an input to an institution's documentation review. Its receipt has no certification, statutory force or electronic-signature assurance. [NABH terminology guide](https://dev.nabh.co/wp-content/uploads/2025/07/B.-E-Mitra_GUIDE-03_List-of-Terminologies.pdf)

## Field grounding and provenance

The submitting team's brief reports that a fifth-year MBBS student at KGMU, Lucknow reviewed three discharge templates and red-flag traps, and that two adults aged 55+ tried non-PHI sample instructions. The handoff includes no signed review, dated observations or original reviewed wording. The three version-1 cards below are newly specified **synthetic reconstructions**. Their exact text, aliases and expected scenario answers still need comparison with the reviewed materials. No institutional endorsement is implied.

Use the attributed wording “The team reports…” in a pitch until that comparison is available. For a later release, tie each review to template ID, version, exact wording, scenario, review date and reviewer role. Report the two-person exercise as formative feedback. Do not infer accuracy, outcomes or regional coverage from it.

## Three fictional discharge cards

| Card | Three pieces to hear at Stage A | Separate frequency | What changes at Stage B |
|---|---|---|---|
| **Morning tablet** | Half a sample tablet; morning on an empty stomach; no extra/double dose. | Unspecified on the card. An unsolicited regimen requires clarification. | Breakfast has already happened. The answer must decline taking it **now** and say the speaker will wait or ask the nurse. Repeating “khali pet” supplies neither decision. No interval or substitute time is proposed. |
| **Eye-drop card** | One sample drop; morning and evening; avoid rinsing the eye with water. | Twice daily, explicit and independently checked. | A family member offers tap water for the eye. The respondent must decline rinsing and ask the nurse. The same negator that would contradict the fasting card can correctly express the eye precaution. |
| **Maternity discharge card** | One sample tablet; at night after food; ask the nurse if the strip label is unreadable. | Unspecified on the card. | Two strips look alike and one has an unreadable label. The respondent must hold the unidentified tablet and seek confirmation from the nurse. Guessing or taking it blocks progression. |

Use only these bounded cards and their fixed, written prompts. The nurse can repeat the source material and ask a targeted question. Every active regimen, observation and warning in the judge build is a fictional sample. No live editing, inference of a missed-dose schedule, pill-splitting instruction for an actual medicine, drug lookup or suggestion of a replacement dose.

## Product behavior

1. F3 binds a card version and one observed speaker. Announce live browser processing before enabling recognition. Evaluator transcripts and assisted encounters remain distinguishable throughout.
2. F4 turns final speech into three required slot findings. A frequency supplied on the card must also match. Politeness, an alternative quantity, negated timing, ambiguous scope or signal failure prevents progression. Always show the exact words responsible.
3. F5 asks one question about a new situation. Require signed action evidence independent of Stage A and block an incompatible action even when a correct phrase also appears. The nurse sees the transcript beside the sample. A second question or a clinician's direct assessment would be needed to draw broader clinical conclusions.
4. A successful live pair unlocks a short recording. The same person gives a brief reminder relevant to the sampled card. Poor audibility, a truncated sentence, a different order or a different voice calls for a retake or omission. The nurse checks content by listening. No ASR is run on the clip.
5. F6 is the sole verification decision. Approve & Seal requires a fresh human action for the current evidence. Successful storage opens F7, which exports replayable WAV when present and a versioned receipt. A counselor may instead document follow-up with a single observation tap.
6. F1 supplies a 60-entry dictionary download for Wispr Flow users. TXT favors copying preferred terms. CSV preserves aliases including Hindi for inspection. The browser demo consumes the same dictionary locally regardless of whether the user has Flow installed.

## What the panel can inspect

| Lens from the brief | Visible mechanic |
|---|---|
| Nimisha Mehta · culturally specific voice behavior | Run the courtesy preset; the nurse sees the exact “haan ji” evidence while the elder gets a respectful second prompt. Change the speaker tag to show how family participation is credited. |
| Tanay Kothari and Sahaj Garg · speech context and error handling | Run the negated fasting example, read its source span, export the 60-term list, then run the breakfast scenario. A bounded deterministic decision is inspectable even when upstream ASR mishears speech. |
| Together Fund, Nexus and Rahul Mathur/DeVC · workflow and judgment | F6 displays the changed situation, actual answer and disposition. No human tap means no verified receipt. F7 identifies what a package-hospital quality lead could review. Payer and usage hypotheses need field validation. |

Wispr reports 11.8% Hindi error in one internal comparison, 3.75% false flips in a contextual test and hard recall of 54.4% and 46.1% at 1,000 and 2,000 entries. A transcript parser has a different task and denominator. To evaluate superiority, compare methods on the same consented held-out utterances and report false accepts, unsafe negation flips, abstentions and speaker attribution mistakes separately. [Wispr Canto-2 research](https://wisprflow.ai/canto-2)

## Judge rehearsal and submission

The supplied submission brief calls for a public GitHub repository, one exposed port at 3000, zero keys or .env, a placeholder .env.example, 300+ original implementation lines, a YouTube demo no longer than three minutes, and a PDF whose slide content can be selected and extracted. Live hosting is optional and should point to the same commit and build. Keep these as packaging requirements. This installment is a specification handoff.

For the demo, budget 0:00–0:30 for the politeness stop, 0:30–1:00 for a scoped negation and dose/frequency mismatch, 1:00–1:40 for the independent scenario, 1:40–2:20 for mic release, recording and human review, and 2:20–2:55 for a receipt and the keyless evaluator on port 3000. Any audio shown as a real clip must come from the live sample rehearsal with consent. The pitch PDF should spell out the problem utterance, two gates, payer hypothesis, provenance and limitations as text. Check with text extraction before submission.

Scaler's public timeline gives 29 November 2026 for submission, 2 December for shortlist and 13 December for the finale. The brief gives 30 November at 11:59 p.m. IST. Public eligibility is 18+. Preserve any later dashboard amendment alongside the submission checklist. [Official event and FAQ](https://hackos.scaler.com/wispr/)
