import { expect, test } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 640 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

function installMockSpeech(scripts: string[]) {
  return (payload: string[]) => {
    const queue = [...payload]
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
        }, 50)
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

test.describe("Dual-View Bedside Handoff & Local Ward Cases IndexedDB", () => {
  for (const vp of VIEWPORTS) {
    test(`Ward Cases create -> reload persist -> Hand to Patient -> F4/F6 isolation -> Seal -> Cleared + SavedReceipts filters at ${vp.name}`, async ({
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

      await page.addInitScript(
        installMockSpeech([
          "aadhi goli subah khali pet, double dose nahi leni",
          "abhi nahi loongi, nurse se poochhungi",
        ]),
        [
          "aadhi goli subah khali pet, double dose nahi leni",
          "abhi nahi loongi, nurse se poochhungi",
        ]
      )

      const assertNoHorizontalOverflow = async (label: string) => {
        const res = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }))
        expect(res.scrollWidth, `Horizontal overflow on ${label} (${vp.name})`).toBeLessThanOrEqual(
          res.innerWidth + 1
        )
      }

      await page.goto("http://localhost:3000/console")
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute(
        "aria-selected",
        "true"
      )
      await assertNoHorizontalOverflow("F2-NurseDesk-initial")

      // Rehomed Nurse F4 Home button witness (before Patient handoff)
      await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await expect(page.getByRole("button", { name: "Home", exact: true })).toBeVisible()
      await page.getByRole("button", { name: "Choose another card", exact: true }).click()
      await page.getByRole("alertdialog").getByRole("button", { name: "Discard rehearsal", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

      // Enter Nurse ID (Demo)
      await page.getByLabel("Nurse ID (Demo)", { exact: true }).fill("RN-402")

      // Open Ward Cases -> create Bed 18 · Demo Case
      await page.getByRole("button", { name: "Ward Cases (3)", exact: true }).click()
      const casesDialog = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(casesDialog).toBeVisible()
      await assertNoHorizontalOverflow("WardCasesDialog-open")

      await casesDialog.getByRole("button", { name: "+ New Fictional Case", exact: true }).click()
      await casesDialog.getByLabel("Bed / Case Label", { exact: true }).fill("Bed 18 · Demo Case")
      await casesDialog.getByLabel("Treating Doctor (Demo)", { exact: true }).fill("Dr. Rao · Unit 1")
      await casesDialog.getByLabel("Procedure / Care Note", { exact: true }).fill("Oral morning tablet")
      await casesDialog.getByLabel("Assigned Discharge Card", { exact: true }).selectOption("morning_tablet")
      await casesDialog.getByRole("button", { name: "Save Demo Case", exact: true }).click()

      await expect(casesDialog.getByText("Bed 18 · Demo Case", { exact: true })).toBeVisible()
      await casesDialog.getByRole("button", { name: "Close", exact: true }).click()
      await expect(casesDialog).toBeHidden()
      await expect(page.getByRole("button", { name: "Ward Cases (4)", exact: true })).toBeVisible()

      // Reload page and verify IndexedDB persistence of Bed 18 + sessionStorage Nurse ID
      await page.reload()
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(page.getByLabel("Nurse ID (Demo)", { exact: true })).toHaveValue("RN-402")
      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      const reloadedDialog = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(reloadedDialog).toBeVisible()
      const bed18Item = reloadedDialog.locator("li", { hasText: "Bed 18 · Demo Case" })
      await expect(bed18Item).toBeVisible()
      await expect(bed18Item.getByText("Dr. Rao · Unit 1", { exact: false })).toBeVisible()

      // Hand to Patient -> switches cleanly to isolated Patient View showing only Bed 18
      await bed18Item.getByRole("button", { name: "Hand to Patient", exact: true }).click()
      await expect(reloadedDialog).toBeHidden()

      await expect(page.getByRole("tablist", { name: "Workspace view" })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk" })).toBeVisible()
      await expect(page.getByRole("heading", { name: "Assigned discharge card", exact: true })).toBeVisible()
      await expect(page.getByText("Bed 18 · Demo Case", { exact: true })).toBeVisible()
      await expect(page.getByText("Dr. Rao · Unit 1", { exact: true })).toBeVisible()
      await expect(page.getByRole("button", { name: /Ward Cases/i })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Saved receipts", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Create custom ward card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Evaluator presets", exact: true })).toHaveCount(0)
      await assertNoHorizontalOverflow("F2-PatientView")

      // Start teach-back from Patient View -> F3 -> F4
      await page.getByRole("button", { name: "Start teach-back", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      // F4 Patient isolation: "Choose another card" & "Home" hidden, "Clinician Exit" present
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Home", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toBeVisible()
      await expect(page.getByRole("button", { name: "Nurse help", exact: true })).toBeVisible()
      await assertNoHorizontalOverflow("F4-PatientView")

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(
        page.getByText("Answer checked — Passed. Continue to the next step.", { exact: true })
      ).toBeVisible()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      // F5 Scenario
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("abhi nahi loongi, nurse se poochhungi")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await page.waitForTimeout(250)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      // F6 Clinical Review: handoff banner + explicit takeover before Approve & Seal
      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expect(
        page.getByText("Clinician review — Please hand the device back to the nurse to verify and seal.", {
          exact: true,
        })
      ).toBeVisible()
      await expect(page.getByRole("button", { name: "Approve & Seal", exact: true })).toHaveCount(0)
      await assertNoHorizontalOverflow("F6-PatientHandoff")

      await page.getByRole("button", { name: "Clinician Exit", exact: true }).click()
      await expect(page.getByRole("heading", { name: "Review before sealing", exact: true })).toBeFocused()
      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

      // Return to F2 Nurse Desk -> confirm Bed 18 status updated to Cleared in Ward Cases
      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute(
        "aria-selected",
        "true"
      )

      await page.getByRole("button", { name: "Ward Cases (4)", exact: true }).click()
      const updatedCasesDialog = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(updatedCasesDialog).toBeVisible()
      const clearedRow = updatedCasesDialog.locator("li", { hasText: "Bed 18 · Demo Case" })
      await expect(clearedRow.getByText("Cleared", { exact: true })).toBeVisible()
      await updatedCasesDialog.getByRole("button", { name: "Close", exact: true }).click()

      // Open SavedReceiptsDialog -> verify filters & Bed 18 + RN-402 metadata strip
      await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
      const receiptsDialog = page.getByRole("dialog", { name: "Saved receipts" })
      await expect(receiptsDialog).toBeVisible()
      await assertNoHorizontalOverflow("SavedReceiptsDialog-open")

      await expect(receiptsDialog.getByRole("tab", { name: "All (1)", exact: true })).toBeVisible()
      await expect(
        receiptsDialog.getByRole("tab", { name: "Needs Follow-Up (0)", exact: true })
      ).toBeVisible()
      await expect(
        receiptsDialog.getByRole("tab", { name: "Sealed Verified (1)", exact: true })
      ).toBeVisible()
      await expect(receiptsDialog.getByText("Bed 18 · Demo Case", { exact: false })).toBeVisible()
      await expect(receiptsDialog.getByText("Nurse ID: RN-402", { exact: false })).toBeVisible()

      await receiptsDialog.getByRole("tab", { name: "Sealed Verified (1)", exact: true }).click()
      await expect(receiptsDialog.locator("ul li")).toHaveCount(1)

      await receiptsDialog.getByRole("tab", { name: "Needs Follow-Up (0)", exact: true }).click()
      await expect(receiptsDialog.getByText("No receipts match this filter.", { exact: true })).toBeVisible()

      await receiptsDialog.getByRole("tab", { name: "All (1)", exact: true }).click()
      await expect(receiptsDialog.locator("ul li")).toHaveCount(1)
      await receiptsDialog.getByRole("button", { name: "Close", exact: true }).click()

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })
  }
})
