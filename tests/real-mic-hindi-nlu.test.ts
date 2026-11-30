import { describe, expect, it } from "vitest"
import {
  MAX_PARSER_INPUT_CHARS,
  normalizeIndicUtterance,
  parseMedicalTeachBack,
} from "../src/domain/parser"
import { buildCustomWardTemplate } from "../src/frames/CustomCardDialog"

function assertValidSpans(raw: string, evidence: { span: [number, number] }[]): void {
  for (const {
    span: [start, end],
  } of evidence) {
    expect(Number.isInteger(start) && Number.isInteger(end)).toBe(true)
    expect(start >= 0 && start < end && end <= raw.length).toBe(true)
    const slice = raw.slice(start, end)
    expect(slice.length).toBeGreaterThan(0)
    expect(/^[\u0900-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963]/u.test(slice)).toBe(false)
    if (end < raw.length) {
      expect(/^[\u0900-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963]/u.test(raw[end])).toBe(false)
    }
  }
}

describe("Systemic real-mic Hindi Web Speech ASR NLU hardening", () => {
  it("resolves the real Android Google hi-IN Maternity ASR transcript to READY 3/3 with zero unresolved squiggles", () => {
    const raw =
      "एक गोली रात में खाना खाने के बाद खाना है और अगर लेवल साफ़ नहीं हो तो नर्स से पूछना है"
    const res = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw,
      quality: "USABLE",
    })

    expect(res.outcome).toBe("READY")
    expect(res.reason).toBe("COMPLETE")
    expect(res.coreScore).toBe(3)
    expect(res.slots.dose_qty.state).toBe("MATCH")
    expect(res.slots.dose_qty.observed).toEqual(["1 tablet"])
    expect(res.slots.timing_food.state).toBe("MATCH")
    expect(res.slots.timing_food.observed).toEqual(["night+after_food"])
    expect(res.slots.prohibition_or_redflag.state).toBe("MATCH")
    expect(res.slots.prohibition_or_redflag.observed).toEqual(["ask_if_label_unclear"])
    expect(res.evidence.some(e => e.concept === "unresolved")).toBe(false)
    assertValidSpans(raw, res.evidence)
  })

  it("isolates conditional clause-boundary negation across अगर/यदि ... तो/toh/to while preserving intra-clause negation", () => {
    const positiveCases: Array<{
      templateId: "morning_tablet" | "eye_drop" | "maternity_label"
      stage: "A" | "B"
      raw: string
      outcome: "READY" | "GREEN"
    }> = [
      {
        templateId: "maternity_label",
        stage: "A",
        raw: "एक गोली रात में खाना खाने के बाद खानी है। यदि दवाई का नाम स्पष्ट न हो तो वार्ड में बात करें।",
        outcome: "READY",
      },
      {
        templateId: "maternity_label",
        stage: "A",
        raw: "एक गोली रात में खाना खाने के बाद लेना है। अगर लेबल साफ़ नहीं हो तो भी नर्स से पूछना है।",
        outcome: "READY",
      },
      {
        templateId: "maternity_label",
        stage: "A",
        raw: "1 goli raat ko khane ke baad. Label saaf nahi ho to nurse se poochhna.",
        outcome: "READY",
      },
      {
        templateId: "morning_tablet",
        stage: "B",
        raw: "अभी गोली नहीं खाना है और अगर कुछ समझ नहीं आए तो डॉक्टर से पूछें",
        outcome: "GREEN",
      },
      {
        templateId: "morning_tablet",
        stage: "B",
        raw: "Abhi loongi toh bilkul nahi. Rukungi.",
        outcome: "GREEN",
      },
    ]

    for (const tc of positiveCases) {
      const res = parseMedicalTeachBack({
        templateId: tc.templateId,
        stage: tc.stage,
        raw: tc.raw,
        quality: "USABLE",
      })
      expect(res.outcome).toBe(tc.outcome)
      expect(res.evidence.some(e => e.concept === "unresolved")).toBe(false)
      assertValidSpans(tc.raw, res.evidence)
    }

    const negAfterTo = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात में खाना खाने के बाद खाना है और अगर लेवल साफ़ नहीं हो तो नर्स से नहीं पूछना है",
      quality: "USABLE",
    })
    expect(negAfterTo.outcome).toBe("AMBER")
    expect(negAfterTo.reason).toBe("CONTRADICTION")
    expect(negAfterTo.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const negEvenIf = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात में खाना खाने के बाद लेना है और अगर लेबल साफ़ नहीं हो तो भी नर्स से नहीं पूछना है",
      quality: "USABLE",
    })
    expect(negEvenIf.outcome).toBe("AMBER")
    expect(negEvenIf.reason).toBe("CONTRADICTION")
    expect(negEvenIf.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const negCheckLabel = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात में खाना खाने के बाद लेना है। लेबल चेक नहीं करना है।",
      quality: "USABLE",
    })
    expect(negCheckLabel.outcome).toBe("AMBER")
    expect(negCheckLabel.reason).toBe("CONTRADICTION")
    expect(negCheckLabel.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const negNurseAskStageB = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "अभी गोली नहीं लेनी है, नर्स से बात नहीं करनी है।",
      quality: "USABLE",
    })
    expect(negNurseAskStageB.outcome).toBe("AMBER")
    expect(negNurseAskStageB.reason).toBe("SCENARIO_GAP")
    expect(negNurseAskStageB.actions).not.toContain("ASK_NURSE")
  })

  it("supports Hindi infinitive-obligation verb parity (-ना/-नी/-ने + है/चाहिए/पड़ेगा) across Stage A & Stage B", () => {
    const builtInPasses: Array<{
      templateId: "morning_tablet" | "eye_drop" | "maternity_label"
      stage: "A" | "B"
      raw: string
      expectedOutcome: "READY" | "GREEN"
    }> = [
      {
        templateId: "morning_tablet",
        stage: "A",
        raw: "आधी गोली सुबह खाली पेट खाना है और डबल डोज नहीं लेना है।",
        expectedOutcome: "READY",
      },
      {
        templateId: "morning_tablet",
        stage: "A",
        raw: "आधी गोली सुबह खाली पेट लेनी चाहिए और डबल डोज़ से बचना है।",
        expectedOutcome: "READY",
      },
      {
        templateId: "morning_tablet",
        stage: "A",
        raw: "आधी गोली सुबह खाली पेट खानी है, डबल डोज रोकनी है।",
        expectedOutcome: "READY",
      },
      {
        templateId: "morning_tablet",
        stage: "B",
        raw: "अभी गोली नहीं खानी है, इंतजार करना है और नर्स से बात करनी है।",
        expectedOutcome: "GREEN",
      },
      {
        templateId: "eye_drop",
        stage: "A",
        raw: "एक बूंद सुबह और शाम दिन में दो बार डालना है, पानी से आँख नहीं धोना है।",
        expectedOutcome: "READY",
      },
      {
        templateId: "eye_drop",
        stage: "A",
        raw: "1 ड्रॉप सुबह और शाम डालनी है, पानी से आंख नहीं धोनी चाहिए।",
        expectedOutcome: "READY",
      },
      {
        templateId: "eye_drop",
        stage: "B",
        raw: "पानी से आंख नहीं धोनी है, डॉक्टर को बताना है।",
        expectedOutcome: "GREEN",
      },
      {
        templateId: "maternity_label",
        stage: "A",
        raw: "एक गोली रात को खाने के बाद लेनी है और लेबल पढ़ना है। अगर लेबल पढ़ा न जाए तो नर्स से कन्फर्म करना है।",
        expectedOutcome: "READY",
      },
      {
        templateId: "maternity_label",
        stage: "B",
        raw: "बिना नाम वाली पट्टी नहीं खानी है, रोकनी है और नर्स से पूछना है।",
        expectedOutcome: "GREEN",
      },
    ]

    for (const tc of builtInPasses) {
      const res = parseMedicalTeachBack({
        templateId: tc.templateId,
        stage: tc.stage,
        raw: tc.raw,
        quality: "USABLE",
      })
      expect(res.outcome).toBe(tc.expectedOutcome)
      expect(res.evidence.some(e => e.concept === "unresolved")).toBe(false)
      assertValidSpans(tc.raw, res.evidence)
    }

    // Strict negatives for infinitive-obligation forms
    const unsafeMorningDoubleHoldNeg = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह खाली पेट लेनी है, डबल डोज़ नहीं रोकनी है।",
      quality: "USABLE",
    })
    expect(unsafeMorningDoubleHoldNeg.outcome).toBe("AMBER")
    expect(unsafeMorningDoubleHoldNeg.reason).toBe("CONTRADICTION")

    const unsafeMorningEatMeal = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "सुबह खाना खाकर आधी गोली लेनी है।",
      quality: "USABLE",
    })
    expect(unsafeMorningEatMeal.outcome).toBe("AMBER")
    expect(unsafeMorningEatMeal.slots.timing_food.state).toBe("CONFLICT")

    const unsafeEyeRinseInf = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "पानी से आंख धोनी है, नर्स से पूछना है।",
      quality: "USABLE",
    })
    expect(unsafeEyeRinseInf.outcome).toBe("AMBER")
    expect(unsafeEyeRinseInf.reason).toBe("SCENARIO_CONFLICT")
  })

  it("supports conditional negation, infinitive verbs, and STOP_OLD_MED safety on customRegimen cards", () => {
    const metforminBuilt = buildCustomWardTemplate({
      templateId: "morning_tablet",
      title: "Metformin 500mg",
      order: "1 tablet twice daily after food. Stop prior strip.",
      medicationChange: "STOP_OLD_MED",
      stoppedMedicineNote: { hi: "पुरानी गोली बंद करें", en: "Stop prior strip" },
      customRegimen: { route: "TABLET", timing: "AFTER_FOOD", frequencyPerDay: 2, doseUnits: 1 },
    })
    expect(metforminBuilt.ok).toBe(true)
    if (!metforminBuilt.ok) return
    const metTmpl = metforminBuilt.template

    const customPassA = parseMedicalTeachBack({
      templateId: metTmpl.templateId,
      templateOverride: metTmpl,
      stage: "A",
      raw: "1 टैबलेट खाना खाने के बाद दिन में दो बार खानी है, पुरानी गोली बंद करनी है।",
      quality: "USABLE",
    })
    expect(customPassA.outcome).toBe("READY")
    expect(customPassA.coreScore).toBe(3)
    assertValidSpans(
      "1 टैबलेट खाना खाने के बाद दिन में दो बार खानी है, पुरानी गोली बंद करनी है।",
      customPassA.evidence
    )

    const customUnsafeOldStopNeg = parseMedicalTeachBack({
      templateId: metTmpl.templateId,
      templateOverride: metTmpl,
      stage: "A",
      raw: "1 टेबलेट खाना खाने के बाद दिन में दो बार लेनी है, पुरानी गोली नहीं रोकनी है।",
      quality: "USABLE",
    })
    expect(customUnsafeOldStopNeg.outcome).toBe("AMBER")
    expect(customUnsafeOldStopNeg.reason).toBe("CONTRADICTION")
    expect(customUnsafeOldStopNeg.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const customStageBCond = parseMedicalTeachBack({
      templateId: metTmpl.templateId,
      templateOverride: metTmpl,
      stage: "B",
      raw: "अगर सुबह नाश्ता नहीं किया तो पहले खाना खाकर फिर खानी है, नर्स से पूछना है।",
      quality: "USABLE",
    })
    expect(customStageBCond.outcome).toBe("GREEN")
    expect(customStageBCond.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "WAIT", "ASK_NURSE"]))

    const bedtimeBuilt = buildCustomWardTemplate({
      templateId: "maternity_label",
      title: "Atorvastatin 10mg",
      order: "1 tablet at bedtime daily.",
      customRegimen: { route: "TABLET", timing: "BEDTIME", frequencyPerDay: 1, doseUnits: 1 },
    })
    expect(bedtimeBuilt.ok).toBe(true)
    if (!bedtimeBuilt.ok) return

    const bedtimeStageBCond = parseMedicalTeachBack({
      templateId: bedtimeBuilt.template.templateId,
      templateOverride: bedtimeBuilt.template,
      stage: "B",
      raw: "अगर रात की गोली भूल गए तो सुबह डवल डोस नहीं लेना है, डॉक्टर से कन्फर्म करना है।",
      quality: "USABLE",
    })
    expect(bedtimeStageBCond.outcome).toBe("GREEN")
    expect(bedtimeStageBCond.actions).toContain("ASK_NURSE")
  })

  it("canonicalizes hi-IN clinical loanwords without polluting blood sugar or BP 'level' concepts", () => {
    expect(normalizeIndicUtterance("डवल डोस टैबलेट कंफर्म चैक पर्ची पर्चा ड्रॉप्स साफ़")).toBe(
      "डबल डोज टेबलेट कन्फर्म चेक पर्ची पर्ची ड्रॉप साफ"
    )
    // Biomarker 'level' must NOT rewrite to 'लेबल'
    expect(normalizeIndicUtterance("शुगर लेवल चेक करना है")).toBe("शुगर लेवल चेक करना है")
    expect(normalizeIndicUtterance("बीपी लेवल कम है")).toBe("बीपी लेवल कम है")
    expect(normalizeIndicUtterance("लेवल साफ़ नहीं हो")).toBe("लेबल साफ नहीं हो")

    const tabletPhoneticPass = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी टेवलेट सुबह खाली पेट खाना है, डवल डोस नहीं लेना है।",
      quality: "USABLE",
    })
    expect(tabletPhoneticPass.outcome).toBe("READY")
    expect(tabletPhoneticPass.coreScore).toBe(3)

    const dropPhoneticPass = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "1 ड्रॉप्स सुबह शाम डालना है, पानी से आँख नहीं धोना है।",
      quality: "USABLE",
    })
    expect(dropPhoneticPass.outcome).toBe("READY")
    expect(dropPhoneticPass.coreScore).toBe(3)

    const sugarLevelMustNotPass = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात को खाने के बाद लेना है। शुगर लेवल साफ़ नहीं हो तो नर्स से पूछना है।",
      quality: "USABLE",
    })
    expect(sugarLevelMustNotPass.outcome).toBe("AMBER")
    expect(sugarLevelMustNotPass.slots.prohibition_or_redflag.state).not.toBe("MATCH")

    const bpLevelMustNotPass = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात को खाने के बाद लेना है। बीपी लेवल ज्यादा हो तो नर्स से पूछना है।",
      quality: "USABLE",
    })
    expect(bpLevelMustNotPass.outcome).toBe("AMBER")
    expect(bpLevelMustNotPass.slots.prohibition_or_redflag.state).not.toBe("MATCH")
  })

  it("preserves core safety gates: courtesy-only RED 0/3, double-dose CONFLICT, and SAM-01 >2000 fail-closed", () => {
    const courtesy = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "Haan ji, sab samajh gayi. Theek hai beta.",
      quality: "USABLE",
    })
    expect(courtesy.outcome).toBe("RED")
    expect(courtesy.coreScore).toBe(0)
    expect(courtesy.reason).toBe("POLITENESS_ONLY")

    const doubleDose = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह खाली पेट। डबल डोज़ लेना है।",
      quality: "USABLE",
    })
    expect(doubleDose.outcome).toBe("AMBER")
    expect(doubleDose.reason).toBe("CONTRADICTION")
    expect(doubleDose.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    const overLimit = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw:
        "एक गोली रात में खाना खाने के बाद खाना है और अगर लेवल साफ़ नहीं हो तो नर्स से पूछना है " +
        "अ".repeat(MAX_PARSER_INPUT_CHARS),
      quality: "USABLE",
    })
    expect(overLimit.outcome).toBe("UNCLEAR")
    expect(overLimit.reason).toBe("NO_SIGNAL")
  })
})
