import { expect, test } from "@playwright/test"

function createMockAsrInitScript() {
  return (queuedScripts: string[]) => {
    const queue = [...queuedScripts]

    class MockSpeechRecognition extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      private stopped = false
      private emitTimer: number | null = null

      start() {
        this.stopped = false
        const transcript = queue.shift() ?? ""
        this.emitTimer = window.setTimeout(() => {
          if (this.stopped) return
          const alt = { transcript, confidence: 0.96 }
          const resultObj = Object.assign([alt], { isFinal: true, length: 1 })
          const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
          ev.resultIndex = 0
          ev.results = [resultObj]
          this.dispatchEvent(ev)
        }, 60)
      }

      stop() {
        if (this.stopped) return
        this.stopped = true
        if (this.emitTimer !== null) {
          clearTimeout(this.emitTimer)
          this.emitTimer = null
        }
        window.setTimeout(() => {
          this.dispatchEvent(new Event("end"))
        }, 20)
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
  }
}

test.describe("Custom Ward Regimen E2E (CustomCardDialog -> F3 sync -> F4/F5 NLU -> F7)", () => {
  test("Metformin 500mg After Food 2x/day flow syncs F3 checklist, Stage B prompt, and seals cleanly", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(createMockAsrInitScript(), [
      "1 goli khane ke baad din mein 2 baar",
      "khali pet nahi lunga, khana khake lunga",
    ])

    await page.goto("http://localhost:3000/console")
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()

    // Selecting INHALER auto-enables AHRQ Show-Me check
    const routeSelect = page.getByLabel("Route", { exact: true })
    const showMeCheckbox = page.getByLabel("Show-Me check (AHRQ)", { exact: true })
    await expect(showMeCheckbox).not.toBeChecked()
    await routeSelect.selectOption("INHALER")
    await expect(showMeCheckbox).toBeChecked()
    await showMeCheckbox.uncheck()
    await routeSelect.selectOption("TABLET")

    // Configure Metformin 500mg: AFTER_FOOD, 2x/day, 1 tablet
    await page.getByLabel("Timing", { exact: true }).selectOption("AFTER_FOOD")
    await page.getByLabel("Frequency", { exact: true }).selectOption("2")
    await page.getByLabel("Dose", { exact: true }).selectOption("1")

    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("1 tablet · After meal (PC) · 2× daily")).toBeVisible()
    await expect(
      dialog.getByText("अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?")
    ).toBeVisible()

    await page.getByLabel("Ward card title (English)", { exact: true }).fill("Metformin 500mg")
    await page.getByRole("button", { name: "Start with this card", exact: true }).click()

    // F3 must display custom regimen summary and NEVER morning_tablet empty-stomach text
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
    await expect(page.getByRole("heading", { name: "Metformin 500mg v1", exact: true })).toBeVisible()
    await expect(page.getByText("1 tablet · After meal (PC) · 2× daily")).toBeVisible()
    await expect(page.getByText("Morning on an empty stomach")).toHaveCount(0)

    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    // Stage A (F4)
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("1 goli khane ke baad din mein 2 baar")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    // Stage B (F5): displays aligned AFTER_FOOD scenario prompt and passes cleanly
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await expect(
      page.getByText("अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?")
    ).toBeVisible()
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("khali pet nahi lunga, khana khake lunga")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.waitForTimeout(250)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    // Seal at F6 -> F7
    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()
    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
  })
})
