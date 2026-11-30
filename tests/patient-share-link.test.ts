import { describe, expect, it } from "vitest"
import type { Template, TemplateId } from "../src/domain/contracts"
import { SEED } from "../src/domain/parser"
import { getPatientDoubtsForCard } from "../src/domain/patientDoubts"
import {
  MAX_PATIENT_LINK_CUSTOM_BYTES,
  PATIENT_LINK_SCHEMA_VERSION,
  buildPatientShareUrl,
  parsePatientShareUrl,
} from "../src/lib/patientShareLink"

function toBase64UrlUtf8(text: string): string {
  return Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "")
}

function decodeBase64UrlUtf8(encoded: string): string {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4)
  return Buffer.from(padded, "base64").toString("utf8")
}

function makeDevanagariCustomCard(): Template {
  const base = SEED.templates[0]!
  return {
    ...base,
    templateId: "morning_tablet",
    title: "मेटफॉर्मिन सुबह की खुराक",
    titleHi: "मधुमेह डिस्चार्ज कार्ड",
    order: "सुबह खाने के बाद 1 गोली लेनी है और चक्कर आए तो तुरंत वार्ड हेल्पलाइन पर बात करें।",
    medicationChange: "STOP_OLD_MED",
    stoppedMedicineNote: {
      hi: "पुरानी 500mg वाली पट्टी अब बंद कर दें",
      en: "Stop taking the older 500mg blister strip",
    },
    redFlagWarning: {
      hi: "तेज चक्कर या पसीना आए तो तुरंत वार्ड में बताएं",
      en: "Report dizziness or cold sweats immediately",
    },
    followUpWindow: {
      hi: "7 दिन बाद ओपीडी में जांच कराएं",
      en: "Return to OPD clinic after 7 days",
    },
    wardHelpline: "Ward 4B Desk · Ext 204",
    requiresShowMeCheck: true,
    customRegimen: {
      route: "TABLET",
      timing: "AFTER_FOOD",
      frequencyPerDay: 2,
      doseUnits: 1,
    },
  }
}

describe("patientShareLink codec & security", () => {
  it("round-trips all three built-in cards cleanly", () => {
    const ids: TemplateId[] = ["morning_tablet", "eye_drop", "maternity_label"]
    for (const id of ids) {
      const tpl = SEED.templates.find(t => t.templateId === id)!
      const urlStr = buildPatientShareUrl("https://samajh.example.org", tpl)
      expect(urlStr).not.toBeNull()
      const url = new URL(urlStr!)
      expect(url.pathname).toBe("/console")
      expect(url.searchParams.get("mode")).toBe("patient")
      expect(url.searchParams.get("card")).toBe(id)
      expect(url.searchParams.has("custom")).toBe(false)

      const parsed = parsePatientShareUrl(url.search)
      expect(parsed).toEqual({ kind: "builtin", cardId: id })
    }
  })

  it("round-trips a Hindi Devanagari custom card with full structured regimen", () => {
    const customCard = makeDevanagariCustomCard()
    const urlStr = buildPatientShareUrl("http://localhost:3000", customCard)
    expect(urlStr).not.toBeNull()
    const url = new URL(urlStr!)
    expect(url.searchParams.get("mode")).toBe("patient")
    expect(url.searchParams.get("custom")).toBeTruthy()
    expect(url.searchParams.has("card")).toBe(false)

    const parsed = parsePatientShareUrl(url.search)
    expect(parsed.kind).toBe("custom")
    if (parsed.kind !== "custom") return

    expect(parsed.card.templateId).toBe("morning_tablet")
    expect(parsed.card.title).toBe(customCard.title)
    expect(parsed.card.titleHi).toBe(customCard.titleHi)
    expect(parsed.card.order).toBe(customCard.order)
    expect(parsed.card.medicationChange).toBe("STOP_OLD_MED")
    expect(parsed.card.stoppedMedicineNote).toEqual(customCard.stoppedMedicineNote)
    expect(parsed.card.redFlagWarning).toEqual(customCard.redFlagWarning)
    expect(parsed.card.followUpWindow).toEqual(customCard.followUpWindow)
    expect(parsed.card.wardHelpline).toBe(customCard.wardHelpline)
    expect(parsed.card.requiresShowMeCheck).toBe(true)
    expect(parsed.card.customRegimen).toEqual(customCard.customRegimen)
  })

  it("never serializes PHI or ward-case fields anywhere in URL or decoded payload", () => {
    const pollutedInput = {
      ...makeDevanagariCustomCard(),
      bed: "Bed-12",
      bedCaseLabel: "Bed 12 · Demo",
      admissionDate: "2026-11-20",
      dischargeDate: "2026-11-29",
      nurseId: "RN-991",
      nurseIdDemo: "RN-991",
      doctorName: "Dr Demo Verma",
      treatingDoctorDemo: "Dr Demo Verma",
      caseLabel: "CASE-44",
      caseId: "case-id-001",
      procedureNote: "Cataract discharge",
    } as Template & Record<string, unknown>

    const urlStr = buildPatientShareUrl("https://ward.example.org", pollutedInput)
    expect(urlStr).not.toBeNull()
    const url = new URL(urlStr!)
    const rawCustom = url.searchParams.get("custom")!
    const decodedJson = decodeBase64UrlUtf8(rawCustom)
    const obj = JSON.parse(decodedJson) as Record<string, unknown>

    const phiKeys = [
      "bed",
      "bedCaseLabel",
      "admissionDate",
      "dischargeDate",
      "nurseId",
      "nurseIdDemo",
      "doctorName",
      "treatingDoctorDemo",
      "caseLabel",
      "caseId",
      "procedureNote",
    ]
    for (const phiKey of phiKeys) {
      expect(phiKey in obj).toBe(false)
      expect(urlStr).not.toContain(phiKey)
    }
    expect(decodedJson).not.toContain("Bed-12")
    expect(decodedJson).not.toContain("2026-11-20")
    expect(decodedJson).not.toContain("RN-991")
    expect(decodedJson).not.toContain("Dr Demo Verma")
  })

  it("fails closed on __proto__, constructor.prototype, disallowed keys, Bidi controls, oversize, bad enums, unknown card, and malformed base64url", () => {
    // 1. __proto__ injection
    const protoPayload = toBase64UrlUtf8(
      JSON.stringify({
        v: PATIENT_LINK_SCHEMA_VERSION,
        templateId: "morning_tablet",
        title: "Safe Title",
        order: "Take 1 tablet daily after breakfast safely.",
      }).replace("{", '{"__proto__":{"polluted":true},')
    )
    const protoResult = parsePatientShareUrl(`?mode=patient&custom=${protoPayload}`)
    expect(protoResult.kind).toBe("invalid")
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined()

    // 2. constructor.prototype pollution attempt
    const ctorPayload = toBase64UrlUtf8(
      JSON.stringify({
        v: PATIENT_LINK_SCHEMA_VERSION,
        templateId: "morning_tablet",
        title: "Safe Title",
        order: "Take 1 tablet daily after breakfast safely.",
        constructor: { prototype: { polluted: true } },
      })
    )
    const ctorResult = parsePatientShareUrl(`?mode=patient&custom=${ctorPayload}`)
    expect(ctorResult.kind).toBe("invalid")
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()

    // 3. RTL Bidi override (\u202e) spoofing inside string field
    const rtlPayload = toBase64UrlUtf8(
      JSON.stringify({
        v: PATIENT_LINK_SCHEMA_VERSION,
        templateId: "morning_tablet",
        title: "Safe\u202eTitle",
        order: "Take 1 tablet daily after breakfast safely.",
      })
    )
    expect(parsePatientShareUrl(`?mode=patient&custom=${rtlPayload}`).kind).toBe("invalid")
    expect(parsePatientShareUrl("?mode=patient&card=morning_tablet\u202e").kind).toBe("invalid")

    // 4. Oversize > 2048 bytes (both parse and build reject cleanly)
    const oversizedJson = JSON.stringify({
      v: PATIENT_LINK_SCHEMA_VERSION,
      templateId: "morning_tablet",
      title: "Valid Title",
      order: "Valid long order instruction sentence.",
      wardHelpline: "X".repeat(MAX_PATIENT_LINK_CUSTOM_BYTES + 100),
    })
    const oversizedEncoded = toBase64UrlUtf8(oversizedJson)
    expect(parsePatientShareUrl(`?mode=patient&custom=${oversizedEncoded}`).kind).toBe("invalid")
    expect(
      buildPatientShareUrl("https://ward.example.org", {
        ...makeDevanagariCustomCard(),
        order: "अ".repeat(400),
      })
    ).toBeNull()

    // 5. Invalid customRegimen enums & Schema version
    const badEnumPayload = toBase64UrlUtf8(
      JSON.stringify({
        v: PATIENT_LINK_SCHEMA_VERSION,
        templateId: "morning_tablet",
        title: "Valid Title",
        order: "Take 1 tablet daily after breakfast safely.",
        customRegimen: {
          route: "SYRUP",
          timing: "AFTER_FOOD",
          frequencyPerDay: 1,
          doseUnits: 1,
        },
      })
    )
    expect(parsePatientShareUrl(`?mode=patient&custom=${badEnumPayload}`).kind).toBe("invalid")

    // 6. Unknown built-in card, malformed base64url, and empty patient mode
    expect(parsePatientShareUrl("?mode=patient&card=evil").kind).toBe("invalid")
    expect(parsePatientShareUrl("?mode=patient&custom=bad!!$$").kind).toBe("invalid")
    expect(parsePatientShareUrl("?mode=patient").kind).toBe("invalid")
    expect(parsePatientShareUrl("").kind).toBe("none")
    expect(parsePatientShareUrl("?foo=bar").kind).toBe("none")
  })
})

describe("getPatientDoubtsForCard deterministic doubts", () => {
  it("returns deterministic doubts for all 3 built-in cards", () => {
    const ids: TemplateId[] = ["morning_tablet", "eye_drop", "maternity_label"]
    for (const id of ids) {
      const card = SEED.templates.find(t => t.templateId === id)!
      const first = getPatientDoubtsForCard(card)
      const second = getPatientDoubtsForCard(card)
      expect(first.length).toBeGreaterThanOrEqual(2)
      expect(first).toEqual(second)
      for (const item of first) {
        expect(item.questionHi.trim().length).toBeGreaterThan(0)
        expect(item.questionEn.trim().length).toBeGreaterThan(0)
        expect(item.answerHi.trim().length).toBeGreaterThan(0)
        expect(item.answerEn.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it("includes old-medicine, food-timing, and show-me guidance for STOP_OLD_MED custom regimen", () => {
    const customCard = makeDevanagariCustomCard()
    const doubts = getPatientDoubtsForCard(customCard)
    const ids = doubts.map(d => d.id)
    expect(ids).toContain("custom_timing_after_food")
    expect(ids).toContain("custom_stop_old_med")
    expect(ids).toContain("custom_show_me_technique")
    const stopItem = doubts.find(d => d.id === "custom_stop_old_med")!
    expect(stopItem.answerHi).toContain("पुरानी 500mg वाली पट्टी")
  })
})
