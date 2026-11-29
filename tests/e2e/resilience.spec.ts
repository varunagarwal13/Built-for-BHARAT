import { expect, test } from "@playwright/test"

test.describe("Clinical resilience & failure-mode E2E fallbacks", () => {
  test("1. Direct hard-refresh on mid-session deep links redirects safely to /console (F2)", async ({
    page,
  }) => {
    const pageErrors: string[] = []
    page.on("pageerror", err => pageErrors.push(err.message))

    for (const badRoute of ["/prepare", "/teach-back", "/scenario", "/reminder", "/review", "/receipt", "/receipt/bad-id"]) {
      await page.goto(`http://localhost:3000${badRoute}`)
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(page).toHaveURL("http://localhost:3000/console")
    }
    expect(pageErrors).toEqual([])
  })

  test("2. Rapid double-click on Approve & Seal (F6) commits idempotently — exactly 1 receipt in Saved receipts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })

    await page.goto("http://localhost:3000/")
    await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
    await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()
    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await page.getByRole("button", { name: "Review demo", exact: true }).click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()

    // Trigger two rapid synchronous clicks before async SHA-256 + commit resolves
    const approveBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
    await approveBtn.evaluate(el => {
      const btn = el as HTMLButtonElement
      btn.click()
      btn.click()
    })

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    await expect(page).toHaveURL(/\/receipt\/[0-9a-f]{32}$/)

    await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    await page.getByRole("button", { name: "Saved receipts", exact: true }).click()

    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await expect(dialog.locator("ul li")).toHaveCount(1)
  })

  test("3. SpeechRecognition 'network' error mid-sentence preserves partial speech and completes via Wispr/manual fallback", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      class FlakySpeechRecognition extends EventTarget {
        lang = "hi-IN"
        interimResults = true
        continuous = true
        maxAlternatives = 3

        start() {
          window.setTimeout(() => {
            const finalPart = Object.assign([{ transcript: "aadhi goli", confidence: 0.9 }], {
              isFinal: true,
              length: 1,
            })
            const interimPart = Object.assign([{ transcript: "subah khali pet", confidence: 0.85 }], {
              isFinal: false,
              length: 1,
            })
            const ev1 = new Event("result") as Event & { resultIndex: number; results: unknown[] }
            ev1.resultIndex = 0
            ev1.results = [finalPart, interimPart]
            this.dispatchEvent(ev1)

            // Fire network drop WITHOUT dispatching 'end' to verify watchdog + partial+interim preservation
            const errEv = new Event("error") as Event & { error: string }
            errEv.error = "network"
            this.dispatchEvent(errEv)
          }, 60)
        }
        stop() {}
        abort() {}
      }

      const w = window as unknown as {
        SpeechRecognition?: typeof FlakySpeechRecognition
        webkitSpeechRecognition?: typeof FlakySpeechRecognition
      }
      w.SpeechRecognition = FlakySpeechRecognition
      w.webkitSpeechRecognition = FlakySpeechRecognition
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })

    await page.goto("http://localhost:3000/console")
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()

    const fallbackBox = page.getByLabel("Fallback spoken transcript (Wispr Flow or manual)", { exact: true })
    await expect(fallbackBox).toBeVisible({ timeout: 5000 })
    await expect(
      page.getByText("Live mic unavailable — dictate here with Wispr Flow or type").first()
    ).toBeVisible()
    // Verify BOTH finalized ("aadhi goli") and pending interim ("subah khali pet") survived the network drop
    await expect(fallbackBox).toHaveValue(/aadhi goli\s+subah khali pet/)

    const preserved = await fallbackBox.inputValue()
    await fallbackBox.fill(`${preserved}, double dose nahi leni`)
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
  })

  test("4. Blocked IndexedDB falls back to in-memory session receipts without blocking F6 -> F7 or JSON/PNG exports", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", {
        configurable: true,
        get() {
          throw new DOMException("IndexedDB blocked in private kiosk", "SecurityError")
        },
      })
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })

    await page.goto("http://localhost:3000/")
    await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
    await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()
    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await page.getByRole("button", { name: "Review demo", exact: true }).click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await expect(
      page.getByText("Local storage unavailable — download JSON/PNG before closing tab.")
    ).toBeVisible()

    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    const approveBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
    await expect(approveBtn).toBeEnabled()
    await approveBtn.click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    await expect(
      page.getByText("Local storage unavailable — download JSON/PNG before closing tab.")
    ).toBeVisible()
    await expect(page.getByRole("button", { name: "Download family card", exact: true })).toBeEnabled()
    await page.locator("summary", { hasText: "Tools / Exports" }).click()
    await expect(page.getByRole("button", { name: "Download receipt", exact: true })).toBeEnabled()

    // Return to F2 and verify in-memory receipt is also listed in Saved receipts + exportable as CSV
    await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
    await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.locator("ul li")).toHaveCount(1)
    await dialog.locator("summary", { hasText: "Tools / Exports" }).click()
    await expect(dialog.getByRole("button", { name: "Export Ward Audit (.csv)", exact: true })).toBeEnabled()
  })
})
