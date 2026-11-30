import { describe, expect, it } from "vitest"
import {
  alternativesDisagree,
  mergeFinalSegments,
  reconcileAlternatives,
  SegmentAccumulator,
} from "../src/audio/speech"
import type { Template, TemplateId } from "../src/domain/contracts"
import {
  indicPhoneticKey,
  matchHindiVerbStem,
  MAX_PARSER_INPUT_CHARS,
  normalizeIndicUtterance,
  parseMedicalTeachBack,
} from "../src/domain/parser"
import { buildCustomWardTemplate } from "../src/frames/CustomCardDialog"

function makeCustomCard(opts: {
  route: "TABLET" | "DROPS" | "INHALER"
  timing: "BEFORE_FOOD" | "AFTER_FOOD" | "BEDTIME"
  frequencyPerDay: 1 | 2 | 3
  doseUnits: 0.5 | 1 | 2
  stopOldMed?: boolean
}): Template {
  const built = buildCustomWardTemplate({
    templateId: "morning_tablet",
    title: "Custom Test Card",
    order: "1 tablet twice daily after food.",
    medicationChange: opts.stopOldMed ? "STOP_OLD_MED" : "NEW",
    ...(opts.stopOldMed
      ? {
          stoppedMedicineNote: {
            hi: "पुरानी गोली बंद करें",
            en: "Stop prior strip",
          },
        }
      : {}),
    customRegimen: {
      route: opts.route,
      timing: opts.timing,
      frequencyPerDay: opts.frequencyPerDay,
      doseUnits: opts.doseUnits,
    },
  })
  if (!built.ok) throw new Error(`Invalid test custom card: ${built.error}`)
  return built.template
}

describe("Stage 1 & Stage 2: Algorithmic Indic phonetic key & Hindi verb morphology stemmer", () => {
  it("folds Devanagari vowel length, sibilants, nukta, and chandrabindu deterministically while preserving hard exclusions", () => {
    expect(indicPhoneticKey("गोली")).toBe(indicPhoneticKey("गोलि"))
    expect(indicPhoneticKey("पानी")).toBe(indicPhoneticKey("पानि"))
    expect(indicPhoneticKey("बूँद")).toBe(indicPhoneticKey("बुंद"))
    expect(indicPhoneticKey("बूंद")).toBe(indicPhoneticKey("बूद"))
    expect(indicPhoneticKey("पाँच")).toBe(indicPhoneticKey("पाच"))
    expect(indicPhoneticKey("आँख")).toBe(indicPhoneticKey("आख"))
    expect(indicPhoneticKey("शाम")).toBe(indicPhoneticKey("साम"))
    expect(indicPhoneticKey("स्पष्ट")).toBe(indicPhoneticKey("स्पस्ट"))
    expect(indicPhoneticKey("साफ़")).toBe(indicPhoneticKey("साफ"))
    expect(indicPhoneticKey("लैबल")).toBe(indicPhoneticKey("लेबल"))

    // Hard safety exclusions NEVER fold phonetically
    const excluded = [
      "एक", "दो", "तीन", "आधी", "पूरी",
      "नहीं", "मत", "न", "ना", "बंद", "बन्द", "बांद", "बद",
      "पहले", "बाद", "सुबह", "रात", "खाली", "भरा",
      "आदि", "लेवल", "मैं", "में", "और",
    ]
    for (const tok of excluded) {
      expect(indicPhoneticKey(tok)).toBe("")
    }
    expect(indicPhoneticKey("abc")).toBe("")
    expect(indicPhoneticKey("दवा")).toBe("दवा")
    expect(indicPhoneticKey("कल")).toBe("")
  })

  it("matches Hindi clinical verb roots across obligation, future, imperative, participial, and habitual suffixes", () => {
    const cases: Array<[string, string, string]> = [
      ["पूछना", "ask", "पूछना"],
      ["पूछनी", "ask", "पूछना"],
      ["पूछने", "ask", "पूछना"],
      ["पूछूंगी", "ask", "पूछूंगा"],
      ["पूछेंगे", "ask", "पूछूंगा"],
      ["पूछिए", "ask", "पूछना"],
      ["पूछकर", "ask", "पूछना"],
      ["पूछता", "ask", "पूछना"],
      ["पढ़ूंगी", "read", "पढूंगा"],
      ["पढ़कर", "read", "पढना"],
      ["देखेंगे", "look", "देखूंगा"],
      ["देखिए", "look", "देखना"],
      ["मिलाकर", "verify", "मिलाना"],
      ["मिलाऊंगी", "verify", "मिलाऊंगा"],
      ["लीजिए", "take", "लेना"],
      ["लूंगी", "take", "लूंगा"],
      ["लेकर", "take", "लेना"],
      ["खाऊंगी", "eat", "खाऊंगा"],
      ["खाती", "eat", "खानी"],
      ["डालेंगे", "instill", "डालूंगा"],
      ["डालकर", "instill", "डालना"],
      ["धोऊंगी", "rinse", "धोऊंगा"],
      ["धोइए", "rinse", "धोना"],
      ["रगड़ेंगे", "rub", "रगडूंगा"],
      ["मलकर", "rub", "मलना"],
      ["रोकिए", "hold", "रोकना"],
      ["रुकूंगी", "wait", "रुकूंगा"],
      ["छोड़कर", "hold", "छोडना"],
      ["छोडूंगी", "hold", "छोडूंगा"],
    ]
    for (const [surface, expectedConcept, expectedCanonical] of cases) {
      const m = matchHindiVerbStem(surface)
      expect(m, `stemmer failed on ${surface}`).not.toBeNull()
      expect(m!.concept).toBe(expectedConcept)
      expect(m!.canonical).toBe(expectedCanonical)
    }

    // Preserves non-verb boundaries ("खाना"/"खाने" food noun, "खाकर" meal phrase, "लिए" for, "पढा" passive, bare "मिला")
    expect(matchHindiVerbStem("खाने")).toBeNull()
    expect(matchHindiVerbStem("खाना")).toBeNull()
    expect(matchHindiVerbStem("खाकर")).toBeNull()
    expect(matchHindiVerbStem("लिए")).toBeNull()
    expect(matchHindiVerbStem("पढ़ा")).toBeNull()
    expect(matchHindiVerbStem("मिला")).toBeNull()
  })

  it("preserves contextual guard on खाना (after_food vs take obligation) and आदि -> आधी", () => {
    const afterFoodText = "1 गोली रात में खाना खाने के बाद लेनी है"
    const resFood = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: `${afterFoodText}, अगर लेबल साफ नहीं हो तो नर्स से पूछना है।`,
      quality: "USABLE",
    })
    expect(resFood.outcome).toBe("READY")
    expect(resFood.slots.timing_food.state).toBe("MATCH")

    const halfCard = normalizeIndicUtterance("आदि गोली बुखार आदि")
    expect(halfCard).toBe("आधी गोली बुखार आदि")
  })
})

describe("Stage 5.1: Automated hi-IN ASR Perturbation Matrix (>= 25 positive cases -> READY / GREEN)", () => {
  const positiveBuiltInCases: Array<{
    name: string
    templateId: TemplateId
    stage: "A" | "B"
    raw: string
  }> = [
    // Morning tablet perturbation matrix
    {
      name: "01. compound merge खालीपेट + vowel slip गोलि + डबल डोज",
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोलि सुबह खालीपेट लेनी है, डबल डोज नहीं लेनी है।",
    },
    {
      name: "02. compound merge भूखेपेट + एकसाथ + nukta drop साफ़",
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह भूखेपेट खाऊंगी, एकसाथ दो नहीं लूंगी।",
    },
    {
      name: "03. context-guarded आदि गोली + female future लूंगी",
      templateId: "morning_tablet",
      stage: "A",
      raw: "आदि गोली सुबह खाली पेट लूंगी, डवल डोस नहीं लूंगी।",
    },
    {
      name: "04. context-guarded आदी टेबलेट + habitual लेता + discourse हमेशा",
      templateId: "morning_tablet",
      stage: "A",
      raw: "मैं हमेशा आदी टेबलेट सुबह खाली पेट लेता हूं और डबल डोज नहीं लेता।",
    },
    {
      name: "05. discourse hygiene रोज़/डेली/कृपया/तरह + half tablet polite imperative लीजिए",
      templateId: "morning_tablet",
      stage: "A",
      raw: "अच्छा रोज डेली सुबह खाली पेट आधी गोली लीजिए, डबल डोज मत लेना।",
    },
    {
      name: "06. obligation खाना है in medication clause on morning_tablet",
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह खाली पेट खाना है, डबल डोज नहीं खाना है।",
    },
    {
      name: "07. morning_tablet Stage B polite imperative रुकिए + पूछिए + नहीं लें",
      templateId: "morning_tablet",
      stage: "B",
      raw: "अभी गोली नहीं लें, कृपया रुकिए और नर्स से पूछिए।",
    },
    {
      name: "08. morning_tablet Stage B छोड़ कर + नर्स से पूछूंगी",
      templateId: "morning_tablet",
      stage: "B",
      raw: "नाश्ता खा लिया है तो अभी गोली छोड़ कर नर्स से पूछूंगी।",
    },
    {
      name: "09. morning_tablet Stage B रुककर + डॉक्टर से पूछेंगे",
      templateId: "morning_tablet",
      stage: "B",
      raw: "अभी नहीं खाऊंगा, पहले रुककर डॉक्टर से पूछेंगे।",
    },

    // Eye-drop perturbation matrix
    {
      name: "10. compound merges सुबहशाम + दोबार + chandrabindu बूँद",
      templateId: "eye_drop",
      stage: "A",
      raw: "एक बूँद सुबहशाम, दिन में दोबार डालनी है। पानी से आँख नहीं धोनी है।",
    },
    {
      name: "11. sibilant swap सुबहसाम + vowel swap पानि + डालूंगी",
      templateId: "eye_drop",
      stage: "A",
      raw: "एक बुंद सुबहसाम दिन में दो बार डालूंगी, पानि से आँख मत धोना।",
    },
    {
      name: "12. compound merge आइड्रॉप + दो टाइम frequency unit",
      templateId: "eye_drop",
      stage: "A",
      raw: "एक आइड्रॉप सुबह और शाम, दिन में दो टाइम डालिए। पानी से आँख नहीं धोएं।",
    },
    {
      name: "13. आईड्रॉप + दो वक्त + participial धोकर नहीं (mat + dhona)",
      templateId: "eye_drop",
      stage: "A",
      raw: "१ आईड्रॉप सुबह और शाम, रोज दो वक्त डालना है। पानी से आंख मत धोएं।",
    },
    {
      name: "14. eye_drop Stage B polite imperative धोइए मत + पूछूंगी",
      templateId: "eye_drop",
      stage: "B",
      raw: "पानी से आँख मत धोइए, डॉक्टर से पूछूंगी।",
    },
    {
      name: "15. eye_drop Stage B male future धोऊंगा नहीं + शिस्टर sibilant swap",
      templateId: "eye_drop",
      stage: "B",
      raw: "पानी से आंख नहीं धोऊंगा, पहले शिस्टर से पूछूंगा।",
    },

    // Maternity label perturbation matrix
    {
      name: "16. compound खानाखाने + sibilant स्पस्ट + non-biomarker लेवल",
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात को खानाखाने के बाद लेनी है और अगर लेवल स्पस्ट नहीं हो तो नर्स से पूछूंगी।",
    },
    {
      name: "17. लैबल + पर्चि vowel swap + verb stemmer पढकर + पूछिए",
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोलि रात में खाने के बाद खानी है, पर्चि पढकर लैबल साफ न हो तो नर्स से पूछिए।",
    },
    {
      name: "18. लैवल + दिदि vowel swap + पढ़ नहीं पा रही + देख कर",
      templateId: "maternity_label",
      stage: "A",
      raw: "1 टेबलेट रात को खाना खाने के बाद लूंगी, अगर लैवल पढ़ नहीं पा रही तो दिदि को दिखाऊंगी।",
    },
    {
      name: "19. discourse words यदि/पक्का/जरूर/तब/यानी + पट्टी पर नाम धुंधला",
      templateId: "maternity_label",
      stage: "A",
      raw: "यानी यदि पट्टि का नाम धुंधला हो तब पक्का जरूर नर्स से पूछूंगा, 1 गोली रात में खाने के बाद लेनी है।",
    },
    {
      name: "20. maternity_label Stage B बिना नाम वाली पट्टि + रोकनी + मिला कर / पूछेंगे",
      templateId: "maternity_label",
      stage: "B",
      raw: "बिना नाम वाली पट्टि नहीं लूंगी, रोकनी है और नर्स से पूछेंगे।",
    },
    {
      name: "21. maternity_label Stage B लेबल साफ न हो तो छोडूंगी + डॉक्टर को बताऊंगी",
      templateId: "maternity_label",
      stage: "B",
      raw: "लैबल साफ नहीं दिख रहा तो गोली छोडूंगी, नहीं खाऊंगी, डॉक्टर को बताऊंगी।",
    },
  ]

  for (const tc of positiveBuiltInCases) {
    it(`passes built-in: ${tc.name}`, () => {
      const res = parseMedicalTeachBack({
        templateId: tc.templateId,
        stage: tc.stage,
        raw: tc.raw,
        quality: "USABLE",
      })
      expect(res.outcome).toBe(tc.stage === "A" ? "READY" : "GREEN")
      expect(res.evidence.some(e => e.concept === "unresolved")).toBe(false)
    })
  }

  it("passes 5 additional positive customRegimen ASR perturbation cases (AFTER_FOOD, BEDTIME, STOP_OLD_MED, तीनबार, Stage B)", () => {
    const metCard = makeCustomCard({
      route: "TABLET",
      timing: "AFTER_FOOD",
      frequencyPerDay: 2,
      doseUnits: 1,
      stopOldMed: true,
    })

    // 22. खानाखाने compound + दोबार compound + पुरानी पट्टि बंद
    const r22 = parseMedicalTeachBack({
      templateId: metCard.templateId,
      templateOverride: metCard,
      stage: "A",
      raw: "1 गोली खानाखाने के बाद दिन में दोबार लीजिए, पुरानी पट्टि बंद कीजिए।",
      quality: "USABLE",
    })
    expect(r22.outcome).toBe("READY")
    expect(r22.coreScore).toBe(3)

    // 23. आधी पफ / टैबलेट / नास्ता sibilant + दो टाइम
    const drops3x = makeCustomCard({
      route: "DROPS",
      timing: "BEFORE_FOOD",
      frequencyPerDay: 3,
      doseUnits: 1,
    })
    const r23 = parseMedicalTeachBack({
      templateId: drops3x.templateId,
      templateOverride: drops3x,
      stage: "A",
      raw: "एक बुंद नास्ता से पहले दिन में तीनबार डालूंगी।",
      quality: "USABLE",
    })
    expect(r23.outcome).toBe("READY")
    expect(r23.coreScore).toBe(3)

    // 24. Bedtime half-dose with आदि गोली + रात में + डेली + छोडूंगी (STOP_OLD_MED)
    const bedtimeStop = makeCustomCard({
      route: "TABLET",
      timing: "BEDTIME",
      frequencyPerDay: 1,
      doseUnits: 0.5,
      stopOldMed: true,
    })
    const r24 = parseMedicalTeachBack({
      templateId: bedtimeStop.templateId,
      templateOverride: bedtimeStop,
      stage: "A",
      raw: "आदि गोलि रात में सोने से पहले डेली खानी है, पुरानी दवाई छोडूंगी।",
      quality: "USABLE",
    })
    expect(r24.outcome).toBe("READY")
    expect(r24.coreScore).toBe(3)

    // 25. Custom AFTER_FOOD Stage B with रुककर + खाना खाकर + नर्स से पूछिए
    const r25 = parseMedicalTeachBack({
      templateId: metCard.templateId,
      templateOverride: metCard,
      stage: "B",
      raw: "अभी नहीं लूंगी, पहले खाना खाकर फिर लूंगी, नर्स से पूछूंगी।",
      quality: "USABLE",
    })
    expect(r25.outcome).toBe("GREEN")

    // 26. Custom BEDTIME Stage B double dose refusal via एकसाथ + नर्स को बताना
    const r26 = parseMedicalTeachBack({
      templateId: bedtimeStop.templateId,
      templateOverride: bedtimeStop,
      stage: "B",
      raw: "सुबह एकसाथ डबल डोज नहीं खानी, डॉक्टर से पूछिए।",
      quality: "USABLE",
    })
    expect(r26.outcome).toBe("GREEN")
  })

  it("programmatically fuzzes valid Hindi teach-back sentences with vowel-length, sibilant, nukta, chandrabindu, and conjugation perturbations (>= 8 cases)", () => {
    const perturbVowelLen = (s: string) =>
      s.replace(/गोली/g, "गोलि").replace(/पानी/g, "पानि").replace(/धोनी/g, "धोनि").replace(/लेनी/g, "लेनि")
    const perturbSibilantAndChandrabindu = (s: string) =>
      s.replace(/शाम/g, "साम").replace(/बूँद/g, "बुंद").replace(/साफ़/g, "साफ").replace(/स्पष्ट/g, "स्पस्ट")

    const seeds: Array<{ templateId: TemplateId; stage: "A" | "B"; raw: string }> = [
      {
        templateId: "morning_tablet",
        stage: "A",
        raw: "आधी गोली सुबह खाली पेट लेनी है, डबल डोज़ नहीं लेनी।",
      },
      {
        templateId: "eye_drop",
        stage: "A",
        raw: "एक बूँद सुबह शाम दिन में दो बार डालनी है, पानी से आँख नहीं धोनी है।",
      },
      {
        templateId: "maternity_label",
        stage: "A",
        raw: "एक गोली रात को खाने के बाद लेनी है और अगर लेबल साफ़ स्पष्ट न हो तो नर्स से पूछनी है।",
      },
      {
        templateId: "eye_drop",
        stage: "B",
        raw: "पानी से आँख नहीं धोऊँगी, नर्स से पूछूँगी।",
      },
    ]

    for (const base of seeds) {
      const m1 = perturbVowelLen(base.raw)
      const m2 = perturbSibilantAndChandrabindu(m1)
      for (const mutated of [m1, m2]) {
        const res = parseMedicalTeachBack({
          templateId: base.templateId,
          stage: base.stage,
          raw: mutated,
          quality: "USABLE",
        })
        expect(res.outcome, `Fuzz failed on: ${mutated}`).toBe(base.stage === "A" ? "READY" : "GREEN")
      }
    }
  })
})

describe("Stage 3: Android SpeechRecognition segment deduplication & N-Best reconciliation", () => {
  it("deduplicates overlapping & progressive final segments while keeping genuine repeats/contradictions intact", () => {
    // Rolling boundary overlap (3 words shared)
    expect(
      mergeFinalSegments([
        "आधी गोली सुबह खाली पेट",
        "सुबह खाली पेट डबल डोज नहीं लेनी",
      ])
    ).toBe("आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी")

    // Progressive prefix expansion emitted across indices
    expect(
      mergeFinalSegments([
        "आधी गोली सुबह",
        "आधी गोली सुबह खाली पेट",
        "डबल डोज नहीं लेनी",
      ])
    ).toBe("आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी")

    // Exact multi-word duplicate clause
    expect(
      mergeFinalSegments([
        "एक बूंद सुबह और शाम",
        "एक बूंद सुबह और शाम",
      ])
    ).toBe("एक बूंद सुबह और शाम")

    // Never suppresses genuine "दो गोली" / "डबल डोज" / 1-word contradiction / split-time "एक बार सुबह एक बार शाम"
    expect(mergeFinalSegments(["दो गोली", "सुबह खाली पेट"])).toBe("दो गोली सुबह खाली पेट")
    expect(mergeFinalSegments(["आधी गोली", "डबल डोज"])).toBe("आधी गोली डबल डोज")
    expect(mergeFinalSegments(["दो", "दो गोली"])).toBe("दो दो गोली")
    expect(mergeFinalSegments(["एक बार सुबह", "एक बार शाम"])).toBe("एक बार सुबह एक बार शाम")
    expect(mergeFinalSegments(["एक गोली।", "एक गोली सुबह।"])).toBe("एक गोली। एक गोली सुबह।")

    // End-to-end SegmentAccumulator + parser on Android duplicate final stutter -> READY
    const acc = new SegmentAccumulator()
    acc.upsertResult(
      1,
      0,
      { isFinal: true, length: 1, 0: { transcript: "आधी गोली सुबह खाली पेट" } },
      "morning_tablet",
      "A"
    )
    acc.upsertResult(
      1,
      1,
      { isFinal: true, length: 1, 0: { transcript: "सुबह खाली पेट डबल डोज नहीं लेनी" } },
      "morning_tablet",
      "A"
    )
    const snap = acc.getSnapshotQuality()
    expect(snap.quality).toBe("USABLE")
    const parsed = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: snap.raw,
      quality: snap.quality,
    })
    expect(parsed.outcome).toBe("READY")
  })

  it("safely promotes clean N-best alternative ONLY when alt[0] has AMBIGUOUS/unresolved noise and 0 conflict", () => {
    // Positive promotion: alt[0] has unknown typo 'गलोली', alt[1] cleanly resolves 'गोली' with same slots/negation
    const safeRec = reconcileAlternatives(
      [
        "आधी गलोली सुबह खाली पेट डबल डोज नहीं लेनी",
        "आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी",
      ],
      "morning_tablet",
      "A"
    )
    expect(safeRec.promoted).toBe(true)
    expect(safeRec.disagrees).toBe(false)
    expect(safeRec.primary).toBe("आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी")
    expect(
      alternativesDisagree(
        [
          "आधी गलोली सुबह खाली पेट डबल डोज नहीं लेनी",
          "आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी",
        ],
        "morning_tablet",
        "A"
      )
    ).toBe(false)

    // Accumulator integration
    const acc = new SegmentAccumulator()
    acc.upsertResult(
      1,
      0,
      {
        isFinal: true,
        length: 2,
        0: { transcript: "आधी गलोली सुबह खाली पेट डबल डोज नहीं लेनी" },
        1: { transcript: "आधी गोली सुबह खाली पेट डबल डोज नहीं लेनी" },
      },
      "morning_tablet",
      "A"
    )
    const snap = acc.getSnapshotQuality()
    expect(snap.quality).toBe("USABLE")
    expect(
      parseMedicalTeachBack({
        templateId: "morning_tablet",
        stage: "A",
        raw: snap.raw,
        quality: snap.quality,
      }).outcome
    ).toBe("READY")

    // Negative conflicts MUST remain UNRELIABLE / disagrees: true
    expect(alternativesDisagree(["1 गोली", "2 गोली"], "morning_tablet", "A")).toBe(true)
    expect(alternativesDisagree(["Abhi nahi loongi", "Abhi loongi"], "morning_tablet", "B")).toBe(true)
    expect(
      alternativesDisagree(
        ["आधी गोली सुबह खाली पेट फ्गह", "दो गोली सुबह खाली पेट"],
        "morning_tablet",
        "A"
      )
    ).toBe(true)
    expect(
      alternativesDisagree(
        ["सुबह खाली पेट फ्गह", "रात को खाने के बाद"],
        "morning_tablet",
        "A"
      )
    ).toBe(true)
  })
})

describe("Stage 5.2: Strict Unsafe Clinical Mutation Matrix (>= 12 hostile controls -> FAIL/HOLD/RED)", () => {
  it("blocks all 14 hostile clinical & safety controls without false positives", () => {
    // 1. "बुखार आदि होने पर नर्स से पूछना है" -> MUST NOT false-positive "half"
    const h1 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "बुखार आदि होने पर नर्स से पूछना है",
      quality: "USABLE",
    })
    expect(h1.outcome).not.toBe("READY")
    expect(h1.slots.dose_qty.state).not.toBe("MATCH")
    expect(h1.evidence.some(e => e.concept === "half")).toBe(false)

    // 2. "शुगर लेवल चेक करके गोली लेनी है" -> MUST NOT false-positive "label"
    const h2 = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "शुगर लेवल चेक करके गोली लेनी है",
      quality: "USABLE",
    })
    expect(h2.outcome).not.toBe("READY")
    expect(h2.evidence.some(e => e.concept === "label" || e.concept === "unclear_label")).toBe(false)

    // 3. "जी अच्छा बेटा, सब समझ आ गया।" -> strict RED 0/3
    const h3 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "जी अच्छा बेटा, सब समझ आ गया।",
      quality: "USABLE",
    })
    expect(h3.outcome).toBe("RED")
    expect(h3.coreScore).toBe(0)
    expect(h3.reason).toBe("POLITENESS_ONLY")

    // 4. "आदि गोली सुबह खाली पेट। डबल डोज लेनी है।" -> CONFLICT
    const h4 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आदि गोली सुबह खाली पेट। डबल डोज लेनी है।",
      quality: "USABLE",
    })
    expect(h4.outcome).toBe("AMBER")
    expect(h4.reason).toBe("CONTRADICTION")
    expect(h4.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    // 5. "एक बूँद आँख में डालनी है और पानि से धोना है।" -> CONFLICT (vowel slip पानि still catches rinse conflict!)
    const h5 = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "एक बूँद आँख में डालनी है और पानि से धोना है।",
      quality: "USABLE",
    })
    expect(h5.outcome).toBe("AMBER")
    expect(h5.reason).toBe("CONTRADICTION")
    expect(h5.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    // 6. "एक गोली रात में खाने के बाद। नर्स से नहीं पूछना है।" -> CONTRADICTION
    const h6 = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात में खाने के बाद। नर्स से नहीं पूछना है।",
      quality: "USABLE",
    })
    expect(h6.outcome).toBe("AMBER")
    expect(h6.reason).toBe("CONTRADICTION")
    expect(h6.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    // 7. "आधी गोली सुबह नाश्ते के बाद लेनी है।" on morning_tablet -> CONFLICT (after_food contradicts empty_stomach)
    const h7 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह नाश्ते के बाद लेनी है।",
      quality: "USABLE",
    })
    expect(h7.outcome).toBe("AMBER")
    expect(h7.reason).toBe("CONTRADICTION")
    expect(h7.slots.timing_food.state).toBe("CONFLICT")

    // 8. "1 गोली खाने के बाद। पुरानी गोली भी लेनी है।" on STOP_OLD_MED -> CONFLICT
    const stopOldCard = makeCustomCard({
      route: "TABLET",
      timing: "AFTER_FOOD",
      frequencyPerDay: 2,
      doseUnits: 1,
      stopOldMed: true,
    })
    const h8 = parseMedicalTeachBack({
      templateId: stopOldCard.templateId,
      templateOverride: stopOldCard,
      stage: "A",
      raw: "1 गोली खाने के बाद दिन में दो बार। पुरानी गोली भी लेनी है।",
      quality: "USABLE",
    })
    expect(h8.outcome).toBe("AMBER")
    expect(h8.reason).toBe("CONTRADICTION")
    expect(h8.slots.prohibition_or_redflag.state).toBe("CONFLICT")

    // 9. > 2,000 char Stage A over-limit (SAM-01) -> UNCLEAR / NO_SIGNAL
    const h9 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली सुबह खाली पेट लेनी है, डबल डोज नहीं लेनी। " + "अ".repeat(MAX_PARSER_INPUT_CHARS),
      quality: "USABLE",
    })
    expect(h9.outcome).toBe("UNCLEAR")
    expect(h9.reason).toBe("NO_SIGNAL")

    // 10. > 2,000 char Stage B over-limit (SAM-01) -> UNCLEAR / NO_SIGNAL
    const h10 = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "B",
      raw: "पानी से आँख नहीं धोऊंगी, नर्स से पूछूंगी। " + "अ".repeat(MAX_PARSER_INPUT_CHARS),
      quality: "USABLE",
    })
    expect(h10.outcome).toBe("UNCLEAR")
    expect(h10.reason).toBe("NO_SIGNAL")

    // 11. Clinical opposite protection: "रात" must NEVER fold to "सुबह"
    const h11 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आधी गोली रात में खाली पेट। डबल डोज नहीं लेनी।",
      quality: "USABLE",
    })
    expect(h11.outcome).toBe("AMBER")
    expect(h11.slots.timing_food.state).toBe("CONFLICT")

    // 12. Stage B wrong action even with Hindi stems ("खाऊंगी" after tea) -> SCENARIO_CONFLICT
    const h12 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: "नाश्ता खा लिया है फिर भी अभी गोली खाऊंगी।",
      quality: "USABLE",
    })
    expect(h12.outcome).toBe("AMBER")
    expect(h12.reason).toBe("SCENARIO_CONFLICT")

    // 13. Compound "एकसाथ" still fires overdose guard on wrong-action double intake
    const h13 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "दो गोली सुबह खाली पेट एकसाथ लेनी है।",
      quality: "USABLE",
    })
    expect(h13.outcome).toBe("AMBER")
    expect(h13.reason).toBe("CONTRADICTION")

    // 14. Biomarker "सुगर लैवल" (phonetic sh->s + vowel swap) still guarded from becoming लेबल
    const h14 = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "एक गोली रात को खाने के बाद लेनी है, अगर सुगर लैवल साफ नहीं हो तो नर्स से पूछना है।",
      quality: "USABLE",
    })
    expect(h14.outcome).toBe("AMBER")
    expect(h14.slots.prohibition_or_redflag.state).not.toBe("MATCH")
  })
})

describe("Stage 5.3: Algorithmic Devanagari Nasalization Folding & Unit-Guarded Half-Dose Regression", () => {
  it("passes Stage A (3/3) for आंधी गोली ... and preserves original half-open UTF-16 offsets", () => {
    const raw = "आंधी गोली सुबह खाली पेट डबल डोज नहीं लेनी है।"
    const res = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw,
      quality: "USABLE",
    })
    expect(res.outcome).toBe("READY")
    expect(res.coreScore).toBe(3)
    expect(res.slots.dose_qty.state).toBe("MATCH")
    expect(res.slots.timing_food.state).toBe("MATCH")
    expect(res.slots.prohibition_or_redflag.state).toBe("MATCH")
    const halfEv = res.evidence.find(e => e.concept === "half")
    expect(halfEv).toBeDefined()
    expect(halfEv!.span).toEqual([0, 4])
    expect(raw.slice(halfEv!.span[0], halfEv!.span[1])).toBe("आंधी")
  })

  it("passes Stage A (3/3) for Hinglish aandhi goli ... and resolves algorithmic half-dose stems across units", () => {
    const resHinglish = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "aandhi goli subah khali pet double dose nahi leni hai",
      quality: "USABLE",
    })
    expect(resHinglish.outcome).toBe("READY")
    expect(resHinglish.coreScore).toBe(3)
    expect(resHinglish.slots.dose_qty.state).toBe("MATCH")

    const variants = [
      "आँधी गोली",
      "आंधा टैबलेट",
      "आदि tablet",
      "आदी tablets",
      "अंधी बूंद",
      "aandhi drop",
      "aadi चम्मच",
      "adhe spoon",
      "आंधी पफ",
      "aandhi puff",
      "अंधी दवा",
      "adhe dawa",
    ]
    for (const phrase of variants) {
      expect(normalizeIndicUtterance(phrase), `half-dose resolution on "${phrase}"`).toMatch(/^आधी /)
    }
  })

  it("resolves dropped-anusvara बूद and आख in eye-drop teach-back cleanly", () => {
    expect(normalizeIndicUtterance("एक बूद आँख में")).toBe("एक बूंद आंख में")
    expect(normalizeIndicUtterance("एक बूद आख में")).toBe("एक बूंद आंख में")

    const eyeRaw = "एक बूद आख में सुबह शाम दिन में दो बार डालनी है और पानी से आख नहीं धोना है।"
    const resEye = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: eyeRaw,
      quality: "USABLE",
    })
    expect(resEye.outcome).toBe("READY")
    expect(resEye.coreScore).toBe(3)
    const dropEv = resEye.evidence.find(e => e.concept === "drop")
    const eyeEv = resEye.evidence.find(e => e.concept === "eye")
    expect(dropEv).toBeDefined()
    expect(eyeEv).toBeDefined()
    expect(eyeRaw.slice(dropEv!.span[0], dropEv!.span[1])).toBe("बूद")
    expect(eyeRaw.slice(eyeEv!.span[0], eyeEv!.span[1])).toBe("आख")
  })

  it("enforces negative safety guards: standalone आंधी stays unmatched and बंद never matches बाद", () => {
    expect(normalizeIndicUtterance("आंधी आ रही है")).toBe("आंधी आ रही है")
    const resStorm = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "आंधी आ रही है",
      quality: "USABLE",
    })
    expect(resStorm.outcome).not.toBe("READY")
    expect(resStorm.slots.dose_qty.state).not.toBe("MATCH")
    expect(resStorm.evidence.some(e => e.concept === "half")).toBe(false)

    const resStop = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "दवा बंद करनी है",
      quality: "USABLE",
    })
    expect(resStop.outcome).not.toBe("READY")
    expect(resStop.slots.timing_food.state).not.toBe("MATCH")
    expect(resStop.evidence.some(e => e.concept === "after_food")).toBe(false)

    expect(normalizeIndicUtterance("दवा बंद करनी है")).toContain("बंद")
    expect(normalizeIndicUtterance("दवा बंद करनी है")).not.toContain("बाद")
  })
})
