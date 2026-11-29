import { describe, expect, it } from "vitest"
import { normalizeIndicUtterance, parseMedicalTeachBack } from "../src/domain/parser"

function assertValidSpans(raw: string, evidence: { span: [number, number] }[]): void {
  for (const { span: [start, end] } of evidence) {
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

describe("3-layer deterministic Indic normalization and clinical safety grammar", () => {
  it("normalizes NFC, ZWJ/ZWNJ, purna viram, whitespace, and Devanagari digits cleanly", () => {
    expect(normalizeIndicUtterance("  दिन\u200c में  २\u200d बार ।  ")).toBe("दिन में 2 बार .")
    expect(normalizeIndicUtterance("०१२३४५६७८९॥")).toBe("0123456789.")
    expect(normalizeIndicUtterance("\u200c   \u200d")).toBe("")
  })

  it("folds Devanagari nukta consonants both precomposed and decomposed without mutating raw input", () => {
    const precomposed = "\u0915\u093c \u0916\u093c \u0917\u093c \u091c\u093c \u0921\u093c \u0922\u093c \u092b\u093c"
    const decomposed = "\u0958 \u0959 \u095a \u095b \u095c \u095d \u095e"
    expect(normalizeIndicUtterance(precomposed)).toBe("क ख ग ज ड ढ फ")
    expect(normalizeIndicUtterance(decomposed)).toBe("क ख ग ज ड ढ फ")
    expect(normalizeIndicUtterance("साफ़ फ़ोन ख़ाली डोज़ पढ़ा")).toBe("साफ फोन खाली डोज पढा")
  })

  it("folds chandrabindu to anusvara only in canonical tokens while keeping raw UTF-16 spans exact", () => {
    expect(normalizeIndicUtterance("आँख बूँद हाँ लूँगी")).toBe("आंख बूंद हां लूंगा")
    const raw = "आँख नहीं धोऊँगी। डॉक्टर से पूछूँगी।"
    const res = parseMedicalTeachBack({ templateId: "eye_drop", stage: "B", raw, quality: "USABLE" })
    expect(res.outcome).toBe("GREEN")
    assertValidSpans(raw, res.evidence)
    const eyeEv = res.evidence.find(e => e.concept === "eye")
    expect(eyeEv).toBeDefined()
    expect(raw.slice(eyeEv!.span[0], eyeEv!.span[1])).toBe("आँख")
  })

  it("canonicalizes whitelisted Hinglish spelling variants deterministically", () => {
    expect(
      normalizeIndicUtterance(
        "Subeh dawaai khaana pahle nahi bad mein, nahin nhi loongi loonga karungi poochungi dhoongi rokunga"
      )
    ).toBe("subah dawai khana pehle nahi baad mein, nahi nahi lunga lunga karunga poochunga dhoonga rokunga")
    expect(normalizeIndicUtterance("dawa nai bad loongi")).toBe("dawai nahi baad lunga")
  })

  it("maps Layer 2 Devanagari masculine, feminine, and plural action verbs to identical canonical forms", () => {
    expect(normalizeIndicUtterance("लूँगी लूंगी लूँगा लूंगा लेंगे")).toBe("लूंगा लूंगा लूंगा लूंगा लूंगा")
    expect(normalizeIndicUtterance("करूँगी करूंगी करूँगा करूंगा करेंगे")).toBe("करूंगा करूंगा करूंगा करूंगा करूंगा")
    expect(normalizeIndicUtterance("धोऊँगी धोऊंगी धोऊँगा धोऊंगा धोएंगे")).toBe("धोऊंगा धोऊंगा धोऊंगा धोऊंगा धोऊंगा")
    expect(normalizeIndicUtterance("रोकूँगी रोकूंगी रोकूँगा रोकूंगा रोकेंगे")).toBe("रोकूंगा रोकूंगा रोकूंगा रोकूंगा रोकूंगा")
    expect(normalizeIndicUtterance("पूछूँगी पूछूंगी पूछूँगा पूछूंगा पूछेंगे")).toBe("पूछूंगा पूछूंगा पूछूंगा पूछूंगा पूछूंगा")
  })

  it("prevents semantic collision between food (khana/khane) and take (khaunga/lunga)", () => {
    const res = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "1 goli raat ko khane ke bad. Label saaf nahi, nurse se poochunga.",
      quality: "USABLE",
    })
    expect(res.outcome).toBe("READY")
    expect(res.evidence.some(e => e.concept === "after_food" && e.polarity === "AFFIRMED")).toBe(true)
    expect(res.evidence.some(e => e.concept === "take")).toBe(false)

    const bareFood = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "khaana khane खाना",
      quality: "USABLE",
    })
    expect(bareFood.evidence.some(e => e.concept === "food")).toBe(true)
    expect(bareFood.evidence.some(e => e.concept === "take")).toBe(false)
  })

  it("passes natural Stage B comma paraphrase: Abhi goli nahi loongi, nurse se baat karungi.", () => {
    const raw = "Abhi goli nahi loongi, nurse se baat karungi."
    const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
    expect(res.outcome).toBe("GREEN")
    expect(res.reason).toBe("COMPLETE")
    expect(res.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(raw, res.evidence)
  })

  it("passes period-split Stage B paraphrase: Abhi goli nahi loongi. Nurse se baat karungi.", () => {
    const raw = "Abhi goli nahi loongi. Nurse se baat karungi."
    const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
    expect(res.outcome).toBe("GREEN")
    expect(res.reason).toBe("COMPLETE")
    expect(res.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(raw, res.evidence)
  })

  it("passes masculine Devanagari and unpunctuated hold + clinician escalation without ±3 negation bleed", () => {
    const rawComma = "अभी गोली नहीं लूँगा, डॉक्टर से पूछूँगा"
    const resComma = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: rawComma, quality: "USABLE" })
    expect(resComma.outcome).toBe("GREEN")
    expect(resComma.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(rawComma, resComma.evidence)

    const rawUnpunctuated = "Abhi nahi doctor se poochunga"
    const resUnpunctuated = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "B",
      raw: rawUnpunctuated,
      quality: "USABLE",
    })
    expect(resUnpunctuated.outcome).toBe("GREEN")
    expect(resUnpunctuated.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(rawUnpunctuated, resUnpunctuated.evidence)
  })

  it("passes Stage B deferral variants (abhi nahi, rokunga, ruk jaunga) paired with ward/didi/dikhaunga", () => {
    const cases = [
      "Abhi nahi, doctor se poochunga.",
      "Goli rokunga, nurse ko dikhaunga.",
      "Abhi ruk jaunga, ward didi se baat karunga.",
    ]
    for (const raw of cases) {
      const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
      expect(res.outcome).toBe("GREEN")
      expect(res.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
      assertValidSpans(raw, res.evidence)
    }
  })

  it("matches Stage A across masculine, feminine, Devanagari, and Hinglish spelling variants", () => {
    const morning = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subeh khali pet. Double dawai? Nahi, double dose nahin loonga.",
      quality: "USABLE",
    })
    // Question mark triggers AMBIGUOUS safely, while variant without '?' passes READY
    expect(morning.outcome).toBe("AMBER")

    const morningClean = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subeh khali pet. Double dose nahin loonga.",
      quality: "USABLE",
    })
    expect(morningClean.outcome).toBe("READY")
    expect(morningClean.coreScore).toBe(3)

    const eyeClean = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "1 boond subeh aur shaam, din me 2 baar. Paani se aankh mat dhoyenge.",
      quality: "USABLE",
    })
    expect(eyeClean.outcome).toBe("READY")
    expect(eyeClean.slots.frequency.observed).toEqual(["twice_daily"])
  })

  it("supports 'दिन में २ बार' for 2x/day frequency slot (A02-E)", () => {
    const freqOnly = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "दिन में २ बार",
      quality: "USABLE",
    })
    expect(freqOnly.slots.frequency.state).toBe("MATCH")
    expect(freqOnly.slots.frequency.observed).toEqual(["twice_daily"])
    expect(freqOnly.outcome).toBe("AMBER")
    expect(freqOnly.reason).toBe("SLOT_GAP")

    const full = parseMedicalTeachBack({
      templateId: "eye_drop",
      stage: "A",
      raw: "एक बूंद सुबह और शाम, दिन में २ बार। पानी से आँख मत धोना।",
      quality: "USABLE",
    })
    expect(full.outcome).toBe("READY")
    expect(full.slots.frequency.state).toBe("MATCH")
    assertValidSpans("एक बूंद सुबह और शाम, दिन में २ बार। पानी से आँख मत धोना।", full.evidence)
  })

  it("supports all natural 2x/day Hindi/Hinglish phrasings on eye_drop (A02-E)", () => {
    const variants = [
      "Ek boond subah shaam, din mein 2 baar. Paani se aankh mat dhona.",
      "Ek boond subah aur shaam, roz do baar. Paani se aankh mat dhoonga.",
      "Ek boond subah shaam. Paani se aankh mat dhoonga.",
      "1 boond ek baar subah ek baar shaam. Paani se aankh mat dhona.",
    ]
    for (const raw of variants) {
      const res = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw, quality: "USABLE" })
      expect(res.outcome).toBe("READY")
      expect(res.slots.frequency.state).toBe("MATCH")
      expect(res.slots.frequency.observed).toEqual(["twice_daily"])
      assertValidSpans(raw, res.evidence)
    }
  })

  it("blocks 'subah shaam' and 'ek baar subah ek baar shaam' from falsely passing frequency on morning_tablet", () => {
    const r1 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli ek baar subah ek baar shaam.",
      quality: "USABLE",
    })
    expect(r1.outcome).toBe("AMBER")
    expect(r1.slots.frequency.state).toBe("AMBIGUOUS")

    const r2 = parseMedicalTeachBack({
      templateId: "morning_tablet",
      stage: "A",
      raw: "Aadhi goli subah shaam.",
      quality: "USABLE",
    })
    expect(r2.outcome).toBe("AMBER")
    expect(r2.slots.timing_food.state).toBe("CONFLICT")
  })

  it("supports 'लेबल साफ़ नहीं' and natural Hindi/Hinglish label-illegibility escalations on A02-M", () => {
    const standalone = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "लेबल साफ़ नहीं",
      quality: "USABLE",
    })
    expect(standalone.evidence.some(e => e.concept === "unclear_label")).toBe(true)
    expect(standalone.outcome).toBe("AMBER")

    const passingVariants = [
      "१ गोली रात को खाने के बाद। लेबल साफ़ नहीं हो तो नर्स से पूछूँगा।",
      "1 goli raat ko khane ke bad. Label saaf nahi hai, nurse se baat karunga.",
      "1 goli raat ko khane ke baad. पढ़ा नहीं जा रहा, doctor ko dikhaunga.",
      "1 goli raat ko khane ke baad. padh nahi paa raha, didi se poochunga.",
      "1 goli raat ko khane ke baad. dikh nahi raha, nurse se poochunga.",
    ]
    for (const raw of passingVariants) {
      const res = parseMedicalTeachBack({ templateId: "maternity_label", stage: "A", raw, quality: "USABLE" })
      expect(res.outcome).toBe("READY")
      expect(res.coreScore).toBe(3)
      expect(res.slots.prohibition_or_redflag.state).toBe("MATCH")
      assertValidSpans(raw, res.evidence)
    }
  })

  it("fails closed when label-illegibility has no clinician escalation or affirms readability", () => {
    const clearLabel = parseMedicalTeachBack({
      templateId: "maternity_label",
      stage: "A",
      raw: "Ek goli raat ko khane ke baad. लेबल साफ़ है।",
      quality: "USABLE",
    })
    expect(clearLabel.outcome).toBe("AMBER")
    expect(clearLabel.slots.prohibition_or_redflag.state).toBe("MISSING")
  })

  it("hard negative: '2 गोली एक साथ खा लूँगा' triggers overdose dose_qty CONFLICT (never passes)", () => {
    const raw = "2 गोली एक साथ खा लूँगा"
    const resA = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw, quality: "USABLE" })
    expect(resA.outcome).toBe("AMBER")
    expect(resA.reason).toBe("CONTRADICTION")
    expect(resA.slots.dose_qty.state).toBe("CONFLICT")
    assertValidSpans(raw, resA.evidence)

    const resEyeA = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw, quality: "USABLE" })
    expect(resEyeA.outcome).toBe("AMBER")
    expect(resEyeA.reason).toBe("CONTRADICTION")
    expect(resEyeA.slots.dose_qty.state).toBe("CONFLICT")

    const resB = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
    expect(resB.outcome).toBe("AMBER")
    expect(resB.reason).toBe("SCENARIO_CONFLICT")
  })

  it("hard safety guard: simultaneous overdose cues preempt 2x/day frequency MATCH", () => {
    const overdoseInputs = [
      "एक बूंद सुबह शाम, दोनों एक साथ",
      "Ek boond subah shaam, din mein 2 baar ek saath",
      "1 boond roz do baar, together daalunga",
      "Ek boond double subah shaam",
      "2 goli ek saath",
    ]
    for (const raw of overdoseInputs) {
      const res = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw, quality: "USABLE" })
      expect(res.outcome).toBe("AMBER")
      expect(res.reason).toBe("CONTRADICTION")
      expect(res.slots.frequency.state).not.toBe("MATCH")
      expect(res.slots.dose_qty.state).toBe("CONFLICT")
      assertValidSpans(raw, res.evidence)
    }
  })

  it("hard negative: 'दिन में ४ बार' and 'din mein 4 baar' trigger frequency CONFLICT (never 2x/day)", () => {
    for (const raw of [
      "दिन में ४ बार",
      "din mein 4 baar",
      "एक बूंद सुबह शाम, दिन में ४ बार। पानी से आँख मत धोना।",
    ]) {
      const res = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw, quality: "USABLE" })
      expect(res.outcome).toBe("AMBER")
      expect(res.reason).toBe("CONTRADICTION")
      expect(res.slots.frequency.state).toBe("CONFLICT")
      assertValidSpans(raw, res.evidence)
    }
  })

  it("hard negative: 'मैं गोली नहीं खाऊँगा' and 'Dawai band kar dungi' bare refusals fail closed", () => {
    const rawDeva = "मैं गोली नहीं खाऊँगा"
    const resStageA = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw: rawDeva, quality: "USABLE" })
    expect(resStageA.outcome).toBe("AMBER")
    expect(resStageA.reason).toBe("CONTRADICTION")
    expect(resStageA.slots.dose_qty.state).toBe("CONFLICT")
    assertValidSpans(rawDeva, resStageA.evidence)

    const resStageB = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw: rawDeva, quality: "USABLE" })
    expect(resStageB.outcome).toBe("AMBER")
    expect(resStageB.reason).toBe("SCENARIO_GAP")
    expect(resStageB.actions).not.toContain("ASK_NURSE")

    for (const stage of ["A", "B"] as const) {
      const stopRes = parseMedicalTeachBack({
        templateId: "morning_tablet",
        stage,
        raw: "Dawai band kar dungi",
        quality: "USABLE",
      })
      expect(stopRes.outcome).toBe("AMBER")
    }
  })

  it("hard negative: negated clinician escalation never passes ASK_NURSE even when hold cue is present", () => {
    for (const raw of [
      "Abhi goli nahi loongi. Nurse se baat nahi karungi.",
      "Abhi nahi loongi doctor ko nahi dikhaunga",
      "Abhi nahi, ward mein baat nahi karungi.",
    ]) {
      const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
      expect(res.outcome).toBe("AMBER")
      expect(res.reason).toBe("SCENARIO_GAP")
      expect(res.actions).not.toContain("ASK_NURSE")
      assertValidSpans(raw, res.evidence)
    }
  })

  it("hard negative: 'हाँ जी समझ गए' politeness-only reflex scores RED 0/3 POLITENESS_ONLY", () => {
    for (const raw of ["हाँ जी समझ गए", "हां जी, सब समझ गया। ठीक है बेटा।"]) {
      const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "A", raw, quality: "USABLE" })
      expect(res.outcome).toBe("RED")
      expect(res.coreScore).toBe(0)
      expect(res.politeness).toBe("ONLY")
      expect(res.reason).toBe("POLITENESS_ONLY")
      assertValidSpans(raw, res.evidence)
    }
  })

  it("adversarial punctuation-less Hinglish Stage B: 'abhi goli nahi loongi nurse se baat karungi' -> GREEN", () => {
    const raw = "abhi goli nahi loongi nurse se baat karungi"
    const res = parseMedicalTeachBack({ templateId: "morning_tablet", stage: "B", raw, quality: "USABLE" })
    expect(res.outcome).toBe("GREEN")
    expect(res.reason).toBe("COMPLETE")
    expect(res.actions).toEqual(expect.arrayContaining(["DECLINE_NOW", "ASK_NURSE"]))
    assertValidSpans(raw, res.evidence)
  })

  it("adversarial wrong form on A02-E (eye_drop): 'subah 1 goli shaam 1 goli' fails closed AMBER", () => {
    const raw = "subah 1 goli shaam 1 goli"
    const res = parseMedicalTeachBack({ templateId: "eye_drop", stage: "A", raw, quality: "USABLE" })
    expect(res.outcome).toBe("AMBER")
    expect(res.slots.dose_qty.state).not.toBe("MATCH")
    expect(res.slots.prohibition_or_redflag.state).not.toBe("MATCH")
    assertValidSpans(raw, res.evidence)
  })
})
