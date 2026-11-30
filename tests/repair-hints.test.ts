import { describe, expect, it } from "vitest"
import { parseMedicalTeachBack, SEED } from "../src/domain/parser"
import type { ParseResult, Template } from "../src/domain/contracts"
import { buildCustomWardTemplate } from "../src/frames/CustomCardDialog"
import {
  getReminderCue,
  getStageARepairHint,
  getStageBRepairHint,
} from "../src/lib/repairHints"

const MORNING = SEED.templates.find(t => t.templateId === "morning_tablet")!
const EYE_DROP = SEED.templates.find(t => t.templateId === "eye_drop")!
const MATERNITY = SEED.templates.find(t => t.templateId === "maternity_label")!

const RAW_STAGE_A_KEYS = [
  "dose_qty",
  "timing_food",
  "prohibition_or_redflag",
  "frequency",
  "CONFLICT",
  "MISSING",
  "AMBIGUOUS",
] as const

const RAW_STAGE_B_ENUMS = [
  "DECLINE_NOW",
  "TAKE_NOW",
  "WAIT",
  "ASK_NURSE",
  "DECLINE_RINSE",
  "RINSE_EYE",
  "HOLD_UNIDENTIFIED",
  "TAKE_UNIDENTIFIED",
  "AVOID_DOUBLE_DOSE",
  "BEFORE_FOOD",
  "AFTER_FOOD",
  "BEDTIME",
  "STOP_OLD_MED",
  "SCENARIO_GAP",
  "SCENARIO_CONFLICT",
  "AMBIGUITY",
] as const

function expectNoRawTokens(text: string | undefined, forbidden: readonly string[]) {
  if (!text) return
  for (const token of forbidden) {
    expect(text).not.toContain(token)
  }
}

function makeCustomCard(opts: {
  timing: "BEFORE_FOOD" | "AFTER_FOOD" | "BEDTIME"
  route?: "TABLET" | "DROPS" | "INHALER"
  medicationChange?: "NEW" | "DOSE_CHANGED" | "STOP_OLD_MED"
}): Template {
  const res = buildCustomWardTemplate({
    templateId: "morning_tablet",
    title: "Custom Ward Regimen",
    order:
      opts.timing === "AFTER_FOOD"
        ? "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni."
        : opts.timing === "BEDTIME"
          ? "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni."
          : "Aadhi goli subah khali pet roz ek baar. Double dose nahi leni.",
    medicationChange: opts.medicationChange ?? "NEW",
    ...(opts.medicationChange === "STOP_OLD_MED"
      ? {
          stoppedMedicineNote: {
            hi: "पुरानी गोली बंद करें",
            en: "Stop prior tablet strip",
          },
        }
      : {}),
    customRegimen: {
      route: opts.route ?? "TABLET",
      timing: opts.timing,
      frequencyPerDay: opts.timing === "AFTER_FOOD" ? 2 : 1,
      doseUnits: opts.timing === "BEFORE_FOOD" ? 0.5 : 1,
    },
  })
  if (!res.ok) throw new Error(res.errors.join("; "))
  return res.template
}

describe("getStageARepairHint", () => {
  it("returns MISSING-only plain bilingual label for missing safety rule", () => {
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subah khali pet.",
      quality: "USABLE",
    })
    expect(res.outcome).toBe("AMBER")
    expect(res.reason).toBe("SLOT_GAP")
    const hint = getStageARepairHint(res, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toBeUndefined()
    expect(hint?.missingLine).toContain("बाकी है · Missing:")
    expect(hint?.missingLine).toContain("सावधानी / Safety rule")
    expectNoRawTokens(hint?.missingLine, RAW_STAGE_A_KEYS)
  })

  it("returns CONFLICT-only hint when wrong dose is spoken with valid timing and safety rule", () => {
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Do goli subah khali pet. Double dose nahi leni.",
      quality: "USABLE",
    })
    expect(res.outcome).toBe("AMBER")
    expect(res.reason).toBe("CONTRADICTION")
    const hint = getStageARepairHint(res, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toContain("सुधारें · Check again:")
    expect(hint?.fixLine).toContain("मात्रा / Dose")
    expect(hint?.missingLine).toBeUndefined()
    expectNoRawTokens(hint?.fixLine, RAW_STAGE_A_KEYS)
  })

  it("returns BOTH fixLine and missingLine when CONFLICT and MISSING occur on the same turn", () => {
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Do goli subah khali pet.",
      quality: "USABLE",
    })
    expect(res.slots.dose_qty.state).toBe("CONFLICT")
    expect(res.slots.timing_food.state).toBe("MATCH")
    expect(res.slots.prohibition_or_redflag.state).toBe("MISSING")

    const hint = getStageARepairHint(res, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toContain("सुधारें · Check again:")
    expect(hint?.fixLine).toContain("मात्रा / Dose")
    expect(hint?.missingLine).toContain("बाकी है · Missing:")
    expect(hint?.missingLine).toContain("सावधानी / Safety rule")
    expectNoRawTokens(hint?.fixLine, RAW_STAGE_A_KEYS)
    expectNoRawTokens(hint?.missingLine, RAW_STAGE_A_KEYS)
  })

  it("covers timing_food and safety labels without exposing raw slot keys", () => {
    const res = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "Ek goli subah khali pet.",
      quality: "USABLE",
    })
    const hint = getStageARepairHint(res, MATERNITY)
    expect(hint?.fixLine).toContain("समय और खाना / Timing & food")
    expect(hint?.missingLine).toContain("सावधानी / Safety rule")
    expectNoRawTokens(hint?.fixLine, RAW_STAGE_A_KEYS)
    expectNoRawTokens(hint?.missingLine, RAW_STAGE_A_KEYS)
  })

  it("does NOT suppress non-politeness unsafe RED turns", () => {
    const unsafeRed: ParseResult = {
      outcome: "RED",
      reason: "CONTRADICTION",
      coreScore: 0,
      politeness: "NONE",
      slots: {
        dose_qty: { state: "CONFLICT", observed: ["2 tablet"], evidence: [] },
        timing_food: { state: "CONFLICT", observed: ["after_food"], evidence: [] },
        prohibition_or_redflag: { state: "MISSING", observed: [], evidence: [] },
        frequency: { state: "NA", observed: [], evidence: [] },
      },
      scenario: "NA",
      actions: [],
      evidence: [],
    }
    const hint = getStageARepairHint(unsafeRed, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toContain("मात्रा / Dose")
    expect(hint?.fixLine).toContain("समय और खाना / Timing & food")
    expect(hint?.missingLine).toContain("सावधानी / Safety rule")
  })
})

describe("getStageBRepairHint", () => {
  it("maps real Android Stage B hold-only input cleanly without flagging hold/decline or raw enums", () => {
    const raw = "दवा नहीं लेंगे क्योंकि दवा खाली पेट खानी थी"
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw,
      quality: "USABLE",
    })
    const hint = getStageBRepairHint(res, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toBeUndefined()
    expect(hint?.missingLine).toBeTruthy()
    expect(hint?.missingLine).toMatch(/नर्स|डॉक्टर/)
    expect(hint?.missingLine?.toLowerCase()).toMatch(/nurse|doctor/)
    expect(hint?.missingLine?.toLowerCase()).not.toMatch(/hold|decline/)
    expect(hint?.missingLine).not.toContain("न लेना")
    expect(hint?.missingLine).not.toContain("नहीं लेंगे")
    expectNoRawTokens(hint?.missingLine, RAW_STAGE_B_ENUMS)
  })

  it("returns fixLine (not null) for unsafe Stage B contradiction on morning_tablet", () => {
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "हां अभी गोली खा लूंगी",
      quality: "USABLE",
    })
    expect(res.outcome).toBe("AMBER")
    expect(res.reason).toBe("SCENARIO_CONFLICT")
    const hint = getStageBRepairHint(res, MORNING)
    expect(hint).not.toBeNull()
    expect(hint?.fixLine).toContain("सुधारें · Check again:")
    expect(hint?.fixLine).toContain("नाश्ते/चाय के बाद अभी दवा न लें")
    expectNoRawTokens(hint?.fixLine, RAW_STAGE_B_ENUMS)
  })

  it("produces distinct card-accurate Stage B hints for eye_drop, maternity_label, and STOP_OLD_MED customRegimen", () => {
    const eyeUnsafe = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "पानी से आँख धो लूंगी",
      quality: "USABLE",
    })
    const eyeGap = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "नर्स से पूछूंगी",
      quality: "USABLE",
    })

    const matUnsafe = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "B",
      raw: "बिना नाम वाली गोली खा लूंगी",
      quality: "USABLE",
    })
    const matGap = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "B",
      raw: "नर्स से पूछूंगी",
      quality: "USABLE",
    })

    const stopCustom = makeCustomCard({ timing: "AFTER_FOOD", medicationChange: "STOP_OLD_MED" })
    const stopUnsafe = parseMedicalTeachBack({
      templateId: stopCustom.templateId,
      templateOverride: stopCustom,
      stage: "B",
      raw: "हाँ अभी गोली खा लूंगी",
      quality: "USABLE",
    })
    const stopGap = parseMedicalTeachBack({
      templateId: stopCustom.templateId,
      templateOverride: stopCustom,
      stage: "B",
      raw: "अभी नहीं लूंगी",
      quality: "USABLE",
    })

    const eyeFix = getStageBRepairHint(eyeUnsafe, EYE_DROP)
    const matFix = getStageBRepairHint(matUnsafe, MATERNITY)
    const stopFix = getStageBRepairHint(stopUnsafe, stopCustom)

    const eyeMiss = getStageBRepairHint(eyeGap, EYE_DROP)
    const matMiss = getStageBRepairHint(matGap, MATERNITY)
    const stopMiss = getStageBRepairHint(stopGap, stopCustom)

    expect(eyeFix?.fixLine).toContain("आँख")
    expect(eyeFix?.fixLine).toContain("पानी")
    expect(matFix?.fixLine).toContain("बिना साफ़ नाम वाली पट्टी")
    expect(stopFix?.fixLine).toContain("खाली पेट")
    expect(stopFix?.fixLine).toContain("पुरानी दवा")

    expect(eyeMiss?.missingLine).toContain("पानी से आँख न धोना")
    expect(matMiss?.missingLine).toContain("बिना नाम वाली पट्टी")
    expect(stopMiss?.missingLine).toContain("नर्स या डॉक्टर")
    expect(stopMiss?.missingLine).toContain("पुरानी दवा")

    expect(new Set([eyeFix?.fixLine, matFix?.fixLine, stopFix?.fixLine]).size).toBe(3)
    expect(new Set([eyeMiss?.missingLine, matMiss?.missingLine, stopMiss?.missingLine]).size).toBe(3)

    for (const h of [eyeFix, eyeMiss, matFix, matMiss, stopFix, stopMiss]) {
      expectNoRawTokens(h?.fixLine, RAW_STAGE_B_ENUMS)
      expectNoRawTokens(h?.missingLine, RAW_STAGE_B_ENUMS)
    }
  })

  it("handles BEFORE_FOOD and BEDTIME customRegimen variants including bare refusal on BEDTIME", () => {
    const beforeCard = makeCustomCard({ timing: "BEFORE_FOOD" })
    const beforeUnsafe = parseMedicalTeachBack({
      templateId: beforeCard.templateId,
      templateOverride: beforeCard,
      stage: "B",
      raw: "हां अभी खा लूंगी",
      quality: "USABLE",
    })
    const beforeHint = getStageBRepairHint(beforeUnsafe, beforeCard)
    expect(beforeHint?.fixLine).toContain("नाश्ते/चाय के बाद अभी दवा न लें")
    expect(beforeHint?.fixLine).not.toContain("पुरानी दवा")

    const bedtimeCard = makeCustomCard({ timing: "BEDTIME", route: "DROPS" })
    const bedtimeBareRefusal = parseMedicalTeachBack({
      templateId: bedtimeCard.templateId,
      templateOverride: bedtimeCard,
      stage: "B",
      raw: "अभी नहीं लूंगी",
      quality: "USABLE",
    })
    const bedtimeGapHint = getStageBRepairHint(bedtimeBareRefusal, bedtimeCard)
    expect(bedtimeGapHint?.missingLine).toContain("डबल बूंदें")

    const bedtimeDouble = parseMedicalTeachBack({
      templateId: bedtimeCard.templateId,
      templateOverride: bedtimeCard,
      stage: "B",
      raw: "सुबह दो बार की बूंदें एक साथ डाल लूंगी",
      quality: "USABLE",
    })
    const bedtimeFixHint = getStageBRepairHint(bedtimeDouble, bedtimeCard)
    expect(bedtimeFixHint?.fixLine).toContain("सुबह एक साथ डबल बूंदें न लें")
    expectNoRawTokens(bedtimeFixHint?.fixLine, RAW_STAGE_B_ENUMS)
    expectNoRawTokens(bedtimeGapHint?.missingLine, RAW_STAGE_B_ENUMS)
  })
})

describe("strict null guardrails & 5s reminder cue", () => {
  it("returns null on READY, GREEN, politeness-only RED 0/3, UNCLEAR/NO_SIGNAL, and SAM-01 >2,000-char over-limit", () => {
    const readyA = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subah khali pet. Double dose nahi leni.",
      quality: "USABLE",
    })
    expect(readyA.outcome).toBe("READY")
    expect(getStageARepairHint(readyA, MORNING)).toBeNull()

    const greenB = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "Abhi nahi loongi, nurse se poochhungi.",
      quality: "USABLE",
    })
    expect(greenB.outcome).toBe("GREEN")
    expect(getStageBRepairHint(greenB, MORNING)).toBeNull()

    const politeRed = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "जी अच्छा बेटा, सब समझ आ गया।",
      quality: "USABLE",
    })
    expect(politeRed.outcome).toBe("RED")
    expect(politeRed.reason).toBe("POLITENESS_ONLY")
    expect(getStageARepairHint(politeRed, MORNING)).toBeNull()

    const unreliableA = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "aadhi goli",
      quality: "UNRELIABLE",
    })
    expect(unreliableA.outcome).toBe("UNCLEAR")
    expect(unreliableA.reason).toBe("NO_SIGNAL")
    expect(getStageARepairHint(unreliableA, MORNING)).toBeNull()

    const overLimitRaw = `${"अ ".repeat(1100)} दो गोली`
    expect(overLimitRaw.length).toBeGreaterThan(2000)

    const sam01A = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: overLimitRaw,
      quality: "USABLE",
    })
    expect(sam01A.outcome).toBe("UNCLEAR")
    expect(sam01A.reason).toBe("NO_SIGNAL")
    expect(getStageARepairHint(sam01A, MORNING)).toBeNull()

    const sam01B = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: overLimitRaw,
      quality: "USABLE",
    })
    expect(sam01B.outcome).toBe("UNCLEAR")
    expect(sam01B.reason).toBe("NO_SIGNAL")
    expect(getStageBRepairHint(sam01B, MORNING)).toBeNull()
  })

  it("generates distinct single-line card-aware 5s reminder cues without raw enums", () => {
    const stopCustom = makeCustomCard({ timing: "AFTER_FOOD", medicationChange: "STOP_OLD_MED" })
    const cues = [
      getReminderCue(MORNING),
      getReminderCue(EYE_DROP),
      getReminderCue(MATERNITY),
      getReminderCue(stopCustom),
    ]
    expect(new Set(cues).size).toBe(4)
    expect(cues[0]).toContain("आधी गोली")
    expect(cues[1]).toContain("एक बूंद")
    expect(cues[2]).toContain("साफ़ लेबल")
    expect(cues[3]).toContain("पुरानी बंद")
    for (const cue of cues) {
      expect(cue).toContain("सवाल नहीं")
      expectNoRawTokens(cue, [...RAW_STAGE_A_KEYS, ...RAW_STAGE_B_ENUMS])
    }
  })
})
