import { expect, test, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 640 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

function installMockSpeech() {
  return (scripts: string[]) => {
    const queue = [...scripts]
    class MockSpeechRecognition extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      private stopped = false
      private timer: number | null = null

      start() {
        this.stopped = false
        const text = queue.shift() ?? ""
        this.timer = window.setTimeout(() => {
          if (this.stopped) return
          const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
          ev.resultIndex = 0
          ev.results = [Object.assign([{ transcript: text, confidence: 0.96 }], { isFinal: true, length: 1 })]
          this.dispatchEvent(ev)
        }, 40)
      }

      stop() {
        if (this.stopped) return
        this.stopped = true
        if (this.timer !== null) {
          clearTimeout(this.timer)
          this.timer = null
        }
        window.setTimeout(() => this.dispatchEvent(new Event("end")), 20)
      }

      abort() {
        this.stop()
      }
    }

    const w = window as unknown as {
      SpeechRecognition?: typeof MockSpeechRecognition
      webkitSpeechRecognition?: typeof MockSpeechRecognition
    }
    w.SpeechRecognition = MockSpeechRecognition
    w.webkitSpeechRecognition = MockSpeechRecognition

    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [],
      })
    }
  }
}

async function assertNoOverflow(page: Page, label: string, vpName: string) {
  const res = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(res.scrollWidth, `Horizontal overflow at ${label} (${vpName})`).toBeLessThanOrEqual(
    res.clientWidth + 1
  )
}

test.describe("3-Actor Relay: Doctor Order (Wispr) -> Nurse Desk -> Isolated Patient View", () => {
  for (const vp of VIEWPORTS) {
    test(`Doctor order autofill, Patient View isolation, F4/F5 hiding, Clinician Exit, and deleted-card fallback at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => {
        pageErrors.push(err instanceof Error ? err.message : String(err))
      })

      await page.addInitScript(installMockSpeech(), [
        "1 goli khane ke baad din mein 2 baar. Purani goli band karunga.",
        "khali pet nahi loongi, nurse se baat karungi",
      ])

      await page.goto("http://localhost:3000/console")
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await assertNoOverflow(page, "F2-NurseDesk", vp.name)

      // 1. Doctor Order (Wispr) autofill + fallbacks
      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await page.getByRole("button", { name: "Doctor Order (Wispr)", exact: true }).click()
      const dialog = page.getByRole("dialog", { name: /Doctor Order \(Wispr\)/i })
      await expect(dialog).toBeVisible()

      const dictationBox = dialog.locator("#doctor-wispr-dictation")
      await expect(dictationBox).toBeFocused()
      await assertNoOverflow(page, "DoctorOrderDialog-open", vp.name)

      // Verify Conflict fallback before valid order
      await dictationBox.fill("Metformin 500mg, 1-0-1 once daily after food")
      await expect(dialog.getByText(/Conflicting timing\/frequency detected/i)).toBeVisible()

      // Verify Partial fallback
      await dictationBox.fill("Metformin 500mg, after food")
      await expect(dialog.getByText("Select missing fields below", { exact: true })).toBeVisible()

      // Now enter complete shorthand order and apply
      await dictationBox.fill(
        "Metformin 500mg, 1-0-1 after food, stop old 250mg strip, follow up in 7 days, Bed 14"
      )
      await expect(dialog.getByText("Drug: Metformin 500mg", { exact: true })).toBeVisible()
      await expect(dialog.getByText("Bed: Bed 14", { exact: true })).toBeVisible()
      await dialog.getByRole("button", { name: "Apply to card", exact: true }).click()

      await expect(dialog.locator("#custom-card-title")).toHaveValue("Metformin 500mg")
      await expect(dialog.locator("#custom-regimen-timing")).toHaveValue("AFTER_FOOD")
      await expect(dialog.locator("#custom-regimen-frequency")).toHaveValue("2")
      await expect(dialog.locator("#custom-regimen-dose")).toHaveValue("1")
      await expect(dialog.locator("#custom-stopped-hi")).toHaveValue("")
      await expect(dialog.locator("#custom-stopped-en")).toHaveValue("Stop old 250mg strip")
      await expect(dialog.locator("#custom-followup-en")).toHaveValue("Follow up in 7 days")
      await expect(dialog.locator("#doctor-bed-label")).toHaveValue("Bed 14")

      // Issue to Nurse Desk
      await dialog.getByRole("button", { name: "Issue to Nurse Desk", exact: true }).click()
      await expect(dialog).toBeHidden()
      await expect(
        page.getByText("Order issued to Nurse Desk — ready in Ward Cases.", { exact: true })
      ).toBeVisible()
      await expect(page.getByRole("button", { name: "Ward Cases (4)", exact: true })).toBeVisible()

      // 2. Open Ward Cases -> verify Bed 14 shows Metformin 500mg & Pending -> Hand to Patient
      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      const casesDialog = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(casesDialog).toBeVisible()
      const bed14Row = casesDialog.locator("li", { hasText: "Metformin 500mg" })
      await expect(bed14Row).toBeVisible()
      await expect(bed14Row.getByText("Bed 14", { exact: true })).toBeVisible()
      await expect(bed14Row.getByText("Pending", { exact: true })).toBeVisible()
      await bed14Row.getByRole("button", { name: "Hand to Patient", exact: true }).click()
      await expect(casesDialog).toBeHidden()

      // 3. Verify 100% Clean Visual Isolation on F2 Patient View + Clinician Exit check
      await expect(page.getByRole("tablist", { name: "Workspace view" })).toHaveCount(0)
      await expect(page.getByLabel("Nurse ID (Demo)")).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Doctor Order (Wispr)", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: /Ward Cases/i })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Saved receipts", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Create custom ward card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: /Import Pack/i })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Evaluator presets", exact: true })).toHaveCount(0)

      const clinicianExitBtn = page.getByRole("button", { name: "Return to Nurse Desk", exact: true })
      await expect(clinicianExitBtn).toBeVisible()
      const exitBox = await clinicianExitBtn.boundingBox()
      expect(exitBox?.height ?? 0).toBeGreaterThanOrEqual(44)

      await expect(page.getByRole("heading", { name: "Metformin 500mg", exact: true })).toBeVisible()
      await expect(page.getByText("Bed 14", { exact: true })).toBeVisible()
      await assertNoOverflow(page, "F2-PatientView", vp.name)

      // Test Clinician Exit returns cleanly to Nurse Desk (and Doctor Order stays in Doctor tab only)
      await clinicianExitBtn.click()
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute(
        "aria-selected",
        "true"
      )
      await expect(page.getByRole("button", { name: "Doctor Order (Wispr)", exact: true })).toHaveCount(0)
      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await expect(page.getByRole("button", { name: "Doctor Order (Wispr)", exact: true })).toBeVisible()
      await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()

      // Nurse Start checks canonical phrase inside Ward card details, then returns and hands to Patient
      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Ward Cases (Demo)" })).toBeVisible()
      await page
        .getByRole("dialog", { name: "Ward Cases (Demo)" })
        .locator("li", { hasText: "Metformin 500mg" })
        .getByRole("button", { name: "Start (Nurse)", exact: true })
        .click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.locator("summary", { hasText: "Ward card details" }).click()
      await expect(page.getByText("1 tablet · After meal (PC) · 2× daily", { exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Choose another card", exact: true }).click()

      // Hand back to Patient View -> enter F3 -> F4 -> F5 verifying plain-language timing & isolation
      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Ward Cases (Demo)" })).toBeVisible()
      await page
        .getByRole("dialog", { name: "Ward Cases (Demo)" })
        .locator("li", { hasText: "Metformin 500mg" })
        .getByRole("button", { name: "Hand to Patient", exact: true })
        .click()
      await expect(page.getByText("After meal", { exact: true })).toBeVisible()

      await page.getByRole("button", { name: "Start teach-back", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(page.getByText("After meal", { exact: true })).toBeVisible()
      await expect(page.getByText("After meal (PC)", { exact: false })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toBeVisible()
      await assertNoOverflow(page, "F3-CustomRegimen", vp.name)

      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Home", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(
        page.getByText("1 goli khane ke baad din mein 2 baar. Purani goli band karunga.")
      ).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      // Verify "Choose another card" is ALSO hidden on F5 in Patient View, then complete Stage B -> F6 -> F7 -> New rehearsal
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toBeVisible()
      await assertNoOverflow(page, "F5-PatientView", vp.name)

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("khali pet nahi loongi, nurse se baat karungi")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await page.waitForTimeout(250)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expect(page.getByRole("button", { name: "Approve & Seal", exact: true })).toHaveCount(0)
      await page.getByRole("button", { name: "Clinician Exit", exact: true }).click()
      await expect(page.getByRole("heading", { name: "Review before sealing", exact: true })).toBeFocused()
      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()
      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

      // 4. Return to Nurse Desk -> enter Doctor Custom cards for Remove -> return to Nurse for deleted-card fallback
      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await page.getByRole("button", { name: "Remove custom card Metformin 500mg", exact: true }).click()
      await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()
      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      const casesAfterDelete = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(casesAfterDelete).toBeVisible()
      await casesAfterDelete
        .locator("li", { hasText: "Metformin 500mg" })
        .getByRole("button", { name: "Start (Nurse)", exact: true })
        .click()

      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(
        page.getByText("Custom card unavailable — opened base protocol instead.", { exact: true })
      ).toBeVisible()
      await expect(page.getByRole("heading", { name: /Morning tablet/i })).toBeVisible()
      await assertNoOverflow(page, "F3-DeletedCardFallback", vp.name)

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })
  }
})
