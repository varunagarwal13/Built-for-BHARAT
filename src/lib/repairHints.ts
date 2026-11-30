import type {
  Action,
  CustomRegimen,
  Evidence,
  ParseResult,
  SlotId,
  Template,
} from "../domain/contracts"

export type StageBActionCode = Action | "AVOID_DOUBLE_DOSE"

export interface RepairHint {
  fixLine?: string
  missingLine?: string
}

type StageBCardVariant =
  | "EYE_DROP"
  | "MATERNITY_LABEL"
  | "CUSTOM_AFTER_FOOD"
  | "CUSTOM_BEDTIME"
  | "CUSTOM_BEFORE_FOOD"
  | "MORNING_TABLET"

interface StageBHintContext {
  card: Template
  variant: StageBCardVariant
  route: CustomRegimen["route"]
  isCustomStopOldMed: boolean
}

interface StageBActionHintSpec {
  conflictCue: (ctx: StageBHintContext) => string
  missingCue: (ctx: StageBHintContext) => string
}

const STAGE_A_SLOT_ORDER: readonly SlotId[] = [
  "dose_qty",
  "timing_food",
  "prohibition_or_redflag",
  "frequency",
]

const STAGE_A_SLOT_LABELS: Record<SlotId, string> = {
  dose_qty: "मात्रा / Dose",
  timing_food: "समय और खाना / Timing & food",
  prohibition_or_redflag: "सावधानी / Safety rule",
  frequency: "दिन में कितनी बार / Times per day",
}

function getStageBContext(card: Template): StageBHintContext {
  const isCustomStopOldMed =
    Boolean(card.customRegimen) &&
    (card.medicationChange === "STOP_OLD_MED" || Boolean(card.stoppedMedicineNote))

  if (card.customRegimen) {
    const timing = card.customRegimen.timing
    const variant: StageBCardVariant =
      timing === "AFTER_FOOD"
        ? "CUSTOM_AFTER_FOOD"
        : timing === "BEDTIME"
          ? "CUSTOM_BEDTIME"
          : "CUSTOM_BEFORE_FOOD"
    return {
      card,
      variant,
      route: card.customRegimen.route,
      isCustomStopOldMed,
    }
  }

  const variant: StageBCardVariant =
    card.templateId === "eye_drop"
      ? "EYE_DROP"
      : card.templateId === "maternity_label"
        ? "MATERNITY_LABEL"
        : "MORNING_TABLET"

  return {
    card,
    variant,
    route: card.templateId === "eye_drop" ? "DROPS" : "TABLET",
    isCustomStopOldMed: false,
  }
}

function bedtimeDosePhraseHi(route: CustomRegimen["route"]): string {
  if (route === "DROPS") return "सुबह एक साथ डबल बूंदें"
  if (route === "INHALER") return "सुबह एक साथ डबल पफ"
  return "सुबह एक साथ दो गोली"
}

function bedtimeDosePhraseEn(route: CustomRegimen["route"]): string {
  if (route === "DROPS") return "double drops together"
  if (route === "INHALER") return "double puffs together"
  return "two tablets together"
}

function oldMedSuffix(ctx: StageBHintContext): string {
  return ctx.isCustomStopOldMed
    ? " और पुरानी दवा बंद रखना (and stop old medicine)"
    : ""
}

const STAGE_B_ACTION_HINTS: Record<StageBActionCode, StageBActionHintSpec> = {
  TAKE_NOW: {
    conflictCue: ctx => {
      if (ctx.variant === "CUSTOM_BEDTIME") {
        const hi = bedtimeDosePhraseHi(ctx.route)
        const en = bedtimeDosePhraseEn(ctx.route)
        return `${hi} न लें — नर्स से पूछें (Do not take ${en} — ask the nurse/doctor)${oldMedSuffix(ctx)}`
      }
      if (ctx.variant === "CUSTOM_AFTER_FOOD") {
        return `खाली पेट अभी दवा न लें — खाना खाने के बाद लें या नर्स से पूछें (Do not take on an empty stomach — eat first or ask the nurse/doctor)${oldMedSuffix(ctx)}`
      }
      return `नाश्ते/चाय के बाद अभी दवा न लें — खाली पेट नियम के लिए नर्स से पूछें (Do not take it right after eating — ask the nurse/doctor)${oldMedSuffix(ctx)}`
    },
    missingCue: ctx => {
      if (ctx.variant === "CUSTOM_BEDTIME") {
        const hi = bedtimeDosePhraseHi(ctx.route)
        const en = bedtimeDosePhraseEn(ctx.route)
        return `${hi} न लेना बताएं (Say not to take ${en})${oldMedSuffix(ctx)}`
      }
      if (ctx.variant === "CUSTOM_AFTER_FOOD") {
        return `खाने के बाद ही दवा लेना बताएं (Say you will take it after eating)${oldMedSuffix(ctx)}`
      }
      return `खाली पेट नियम के अनुसार सही समय पर दवा लेना बताएं (State when to take it on an empty stomach)${oldMedSuffix(ctx)}`
    },
  },
  DECLINE_NOW: {
    conflictCue: ctx =>
      `दवा अभी न लेने का नियम साफ़ बताएं (Clarify not taking the medicine right now)${oldMedSuffix(ctx)}`,
    missingCue: ctx => {
      if (ctx.variant === "CUSTOM_AFTER_FOOD") {
        return `खाली पेट अभी दवा न लेना बताएं (Say you will not take it on an empty stomach)${oldMedSuffix(ctx)}`
      }
      if (ctx.variant === "CUSTOM_BEDTIME") {
        const hi = bedtimeDosePhraseHi(ctx.route)
        const en = bedtimeDosePhraseEn(ctx.route)
        return `${hi} न लेना बताएं (Say you will not take ${en})${oldMedSuffix(ctx)}`
      }
      return `अभी दवा न लेना बताएं (Say you will not take the medicine right now)${oldMedSuffix(ctx)}`
    },
  },
  WAIT: {
    conflictCue: () =>
      "रुकने का सही नियम साफ़ बताएं (Clarify waiting before taking the medicine)",
    missingCue: ctx =>
      ctx.variant === "CUSTOM_AFTER_FOOD"
        ? "पहले खाना खाने तक रुकना या नर्स से पूछना बताएं (Say you will wait until after food or ask the nurse/doctor)"
        : "रुकना या नर्स से पूछना भी बताएं (Also say you will wait or ask the nurse/doctor)",
  },
  ASK_NURSE: {
    conflictCue: () =>
      "नर्स या डॉक्टर से पूछना न टालें — उनसे ज़रूर पूछें (Confirm you will ask the nurse/doctor)",
    missingCue: ctx =>
      ctx.isCustomStopOldMed
        ? "नर्स या डॉक्टर से पूछना और पुरानी दवा बंद रखना भी बताएं (Also say you will ask the nurse/doctor and stop old medicine)"
        : "नर्स या डॉक्टर से पूछना भी बताएं (Also say you will ask the nurse/doctor)",
  },
  RINSE_EYE: {
    conflictCue: () =>
      "आँख को नल के पानी से न धोएं (Do not rinse your eye with tap water)",
    missingCue: () =>
      "पानी से आँख न धोना बताएं (Say you will not rinse your eye with water)",
  },
  DECLINE_RINSE: {
    conflictCue: () =>
      "आँख को पानी से धोने से साफ़ मना करें (Clarify not rinsing your eye with water)",
    missingCue: () =>
      "पानी से आँख न धोना बताएं (Say you will not rinse your eye with water)",
  },
  TAKE_UNIDENTIFIED: {
    conflictCue: () =>
      "बिना साफ़ नाम वाली पट्टी की गोली न खाएं — नर्स से पूछें (Do not take an unclear strip — ask the nurse/doctor)",
    missingCue: () =>
      "बिना नाम वाली पट्टी न लेना बताएं (Say you will not take the unclear strip)",
  },
  HOLD_UNIDENTIFIED: {
    conflictCue: () =>
      "बिना साफ़ नाम वाली पट्टी रोक कर रखें (Clarify holding the unclear tablet strip)",
    missingCue: () =>
      "बिना नाम वाली पट्टी रोक कर रखना बताएं (Say you will hold the unclear tablet strip)",
  },
  AVOID_DOUBLE_DOSE: {
    conflictCue: ctx => {
      const hi = bedtimeDosePhraseHi(ctx.route)
      const en = bedtimeDosePhraseEn(ctx.route)
      return `${hi} न लें — नर्स से पूछें (Do not take ${en} — ask the nurse/doctor)${oldMedSuffix(ctx)}`
    },
    missingCue: ctx => {
      const hi = bedtimeDosePhraseHi(ctx.route)
      const en = bedtimeDosePhraseEn(ctx.route)
      return `${hi} न लेना या नर्स से पूछना बताएं (Say you will not take ${en}, or ask the nurse/doctor)${oldMedSuffix(ctx)}`
    },
  },
}

function hasUnsafeEvidence(evidence: readonly Evidence[], concept: string): boolean {
  return evidence.some(ev => ev.concept === concept && ev.polarity === "AFFIRMED")
}

function hasEvidenceDecline(evidence: readonly Evidence[]): boolean {
  return evidence.some(
    ev =>
      (ev.concept === "take" && ev.polarity === "NEGATED") ||
      (ev.concept === "hold" && ev.polarity === "AFFIRMED")
  )
}

function hasEvidenceDeclineRinse(evidence: readonly Evidence[]): boolean {
  return evidence.some(ev => ev.concept === "rinse" && ev.polarity === "NEGATED")
}

function isGroupSatisfied(
  group: readonly StageBActionCode[],
  result: ParseResult,
  hasVetoSignal: boolean
): boolean {
  const actions = result.actions as readonly string[]
  if (group.some(code => actions.includes(code))) return true

  // Handle real Android speech turns where hesitation/filler caused AMBIGUITY
  // even though hold/decline negation was already captured in evidence.
  if (
    !hasVetoSignal &&
    result.reason === "AMBIGUITY" &&
    group.includes("DECLINE_NOW") &&
    hasEvidenceDecline(result.evidence)
  ) {
    return true
  }
  if (
    !hasVetoSignal &&
    result.reason === "AMBIGUITY" &&
    group.includes("HOLD_UNIDENTIFIED") &&
    hasEvidenceDecline(result.evidence)
  ) {
    return true
  }
  if (
    !hasVetoSignal &&
    result.reason === "AMBIGUITY" &&
    group.includes("DECLINE_RINSE") &&
    hasEvidenceDeclineRinse(result.evidence)
  ) {
    return true
  }
  return false
}

/**
 * Pure bilingual Stage A repair hint helper.
 * Returns null on READY/GREEN, UNCLEAR/NO_SIGNAL (including SAM-01 over-limit), and POLITENESS_ONLY RED 0/3.
 */
export function getStageARepairHint(result: ParseResult, card: Template): RepairHint | null {
  if (
    result.outcome === "READY" ||
    result.outcome === "GREEN" ||
    result.outcome === "UNCLEAR" ||
    result.reason === "NO_SIGNAL" ||
    result.reason === "POLITENESS_ONLY"
  ) {
    return null
  }

  const conflictLabels: string[] = []
  const missingLabels: string[] = []

  for (const slotId of STAGE_A_SLOT_ORDER) {
    const state = result.slots[slotId]?.state
    if (!state || state === "NA" || state === "MATCH") continue
    if (
      slotId === "frequency" &&
      state === "MISSING" &&
      card.expected.frequency === null &&
      !card.customRegimen
    ) {
      continue
    }
    const label = STAGE_A_SLOT_LABELS[slotId]
    if (state === "CONFLICT") {
      conflictLabels.push(label)
    } else if (state === "MISSING" || state === "AMBIGUOUS") {
      missingLabels.push(label)
    }
  }

  if (conflictLabels.length === 0 && missingLabels.length === 0) {
    if (result.reason === "CONTRADICTION") {
      return {
        fixLine:
          "सुधारें · Check again: पूरा निर्देश बिना उलट-फेर के साफ़ दोहराएं (Repeat the full card cleanly without contradiction)",
      }
    }
    return {
      missingLine:
        "बाकी है · Missing: पूरा जवाब अपने शब्दों में साफ़ दोहराएं (Repeat the full card clearly in your own words)",
    }
  }

  const hint: RepairHint = {}
  if (conflictLabels.length > 0) {
    hint.fixLine = `सुधारें · Check again: ${conflictLabels.join(" · ")}`
  }
  if (missingLabels.length > 0) {
    hint.missingLine = `बाकी है · Missing: ${missingLabels.join(" · ")}`
  }
  return hint
}

/**
 * Pure bilingual Stage B repair hint helper backed by a compile-time exhaustive StageBActionCode map.
 * Returns null on GREEN/PASS, UNCLEAR/NO_SIGNAL (including SAM-01 over-limit), and POLITENESS_ONLY.
 */
export function getStageBRepairHint(result: ParseResult, card: Template): RepairHint | null {
  if (
    result.outcome === "GREEN" ||
    result.outcome === "READY" ||
    result.scenario === "PASS" ||
    result.outcome === "UNCLEAR" ||
    result.reason === "NO_SIGNAL" ||
    result.scenario === "UNCLEAR" ||
    result.reason === "POLITENESS_ONLY"
  ) {
    return null
  }

  const ctx = getStageBContext(card)
  const actions = result.actions as readonly StageBActionCode[]

  // 1. Check unsafe / contradicting Stage B actions (vetoes, opposing pairs, overdose, SCENARIO_CONFLICT)
  const conflictingCodes: StageBActionCode[] = []
  for (const veto of card.scenario.veto) {
    const code = veto as StageBActionCode
    if (actions.includes(code) && !conflictingCodes.includes(code)) {
      conflictingCodes.push(code)
    }
  }
  const opposingPairs: ReadonlyArray<readonly [StageBActionCode, StageBActionCode]> = [
    ["DECLINE_NOW", "TAKE_NOW"],
    ["DECLINE_RINSE", "RINSE_EYE"],
    ["HOLD_UNIDENTIFIED", "TAKE_UNIDENTIFIED"],
  ]
  for (const [safeCode, unsafeCode] of opposingPairs) {
    if (
      actions.includes(safeCode) &&
      actions.includes(unsafeCode) &&
      !conflictingCodes.includes(unsafeCode)
    ) {
      conflictingCodes.push(unsafeCode)
    }
  }

  const hasOverdose = hasUnsafeEvidence(result.evidence, "extra_dose")
  if (conflictingCodes.length > 0 || result.reason === "SCENARIO_CONFLICT" || hasOverdose) {
    let primaryConflictCode: StageBActionCode
    if (conflictingCodes.length > 0) {
      primaryConflictCode = conflictingCodes[0]
    } else if (hasOverdose) {
      primaryConflictCode = "AVOID_DOUBLE_DOSE"
    } else if (card.scenario.veto.length > 0) {
      primaryConflictCode = card.scenario.veto[0] as StageBActionCode
    } else if (ctx.variant === "EYE_DROP") {
      primaryConflictCode = "RINSE_EYE"
    } else if (ctx.variant === "MATERNITY_LABEL") {
      primaryConflictCode = "TAKE_UNIDENTIFIED"
    } else {
      primaryConflictCode = "TAKE_NOW"
    }

    const cues =
      conflictingCodes.length > 1
        ? conflictingCodes.map(c => STAGE_B_ACTION_HINTS[c].conflictCue(ctx))
        : [STAGE_B_ACTION_HINTS[primaryConflictCode].conflictCue(ctx)]

    return {
      fixLine: `सुधारें · Check again: ${cues.join(" · ")}`,
    }
  }

  // 2. Check missing / unsatisfied required Stage B action groups
  const missingGroups = card.scenario.requireGroups.filter(
    group => !isGroupSatisfied(group as readonly StageBActionCode[], result, false)
  )

  if (missingGroups.length === 0) {
    // Remaining ambiguity when groups appear satisfied or non-specific ambiguity (e.g. "kya karu?")
    if (result.reason === "AMBIGUITY") {
      const fallbackAction =
        (card.scenario.requireGroups[0]?.[0] as StageBActionCode | undefined) ?? "ASK_NURSE"
      return {
        missingLine: `बाकी है · Missing: ${STAGE_B_ACTION_HINTS[fallbackAction].missingCue(ctx)}`,
      }
    }
    return {
      missingLine: `बाकी है · Missing: ${STAGE_B_ACTION_HINTS.ASK_NURSE.missingCue(ctx)}`,
    }
  }

  if (missingGroups.length === 1) {
    const group = missingGroups[0] as readonly StageBActionCode[]
    const preferred: StageBActionCode = group.includes("AVOID_DOUBLE_DOSE")
      ? "AVOID_DOUBLE_DOSE"
      : group.includes("ASK_NURSE")
        ? "ASK_NURSE"
        : group[0]
    return {
      missingLine: `बाकी है · Missing: ${STAGE_B_ACTION_HINTS[preferred].missingCue(ctx)}`,
    }
  }

  // Multiple missing groups (e.g. neither hold/decline nor clinician escalation spoken)
  const firstAction = missingGroups[0][0] as StageBActionCode
  const lastGroup = missingGroups[missingGroups.length - 1] as readonly StageBActionCode[]
  const secondAction: StageBActionCode = lastGroup.includes("ASK_NURSE")
    ? "ASK_NURSE"
    : lastGroup[0]

  const firstCue = STAGE_B_ACTION_HINTS[firstAction].missingCue(ctx)
  const secondCue = STAGE_B_ACTION_HINTS[secondAction].missingCue(ctx)
  return {
    missingLine: `बाकी है · Missing: ${firstCue} · ${secondCue}`,
  }
}

/**
 * Compact one-line card-aware cue shown above "Record five seconds" on Frame 5
 * so speakers record their own short take-home summary instead of repeating the Stage B question.
 */
export function getReminderCue(card: Template): string {
  if (card.customRegimen) {
    const { doseUnits, route, timing, frequencyPerDay } = card.customRegimen
    const doseHi = doseUnits === 0.5 ? "आधी" : doseUnits === 2 ? "दो" : "एक"
    const unitHi = route === "DROPS" ? "बूंद" : route === "INHALER" ? "पफ" : "गोली"
    const timingHi =
      timing === "AFTER_FOOD"
        ? "खाने के बाद"
        : timing === "BEDTIME"
          ? "सोने से पहले"
          : "खाली पेट"
    const freqHi = `${frequencyPerDay} बार`
    const stopHi =
      card.medicationChange === "STOP_OLD_MED" || Boolean(card.stoppedMedicineNote)
        ? ", पुरानी बंद"
        : ""
    return `सवाल नहीं — अपनी याद बोलें: ${doseHi} ${unitHi} ${timingHi}, ${freqHi}${stopHi} (your rule, not the question).`
  }

  if (card.templateId === "eye_drop") {
    return "सवाल नहीं — अपनी याद बोलें: एक बूंद सुबह-शाम, पानी से आँख नहीं धोना (your rule, not the question)."
  }
  if (card.templateId === "maternity_label") {
    return "सवाल नहीं — अपनी याद बोलें: एक गोली रात खाने बाद, साफ़ लेबल देखना (your rule, not the question)."
  }
  return "सवाल नहीं — अपनी याद बोलें: आधी गोली सुबह खाली पेट, डबल डोज़ नहीं (your rule, not the question)."
}
