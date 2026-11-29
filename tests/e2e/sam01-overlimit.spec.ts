import { expect, test, type Page } from "@playwright/test"

function createMockAsrInitScript() {
  return (scripts: string[]) => {
    const queue = [...scripts]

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
        }, 50)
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

    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [],
      })
    }
  }
}

function attachCleanGuards(page: Page) {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on("console", msg => {
    if (msg.type() === "error") consoleErrors.push(msg.text())
  })
  page.on("pageerror", err => {
    pageErrors.push(err instanceof Error ? err.message : String(err))
  })
  return () => {
    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  }
}

function buildLongCorrection(prefix: string, tail: string, totalLen: number): string {
  const midLen = totalLen - prefix.length - tail.length
  let mid = ""
  while (mid.length + 4 <= midLen) mid += " sab"
  mid = mid.padEnd(midLen, " ")
  return prefix + mid + tail
}

test.describe("SAM-01 Chromium over-limit live speech regression", () => {
  test("Stage A 2,066-char over-limit blocks Agla sawaal, preserves full transcript, retries, and completes happy path to F7 receipt", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    const stageAOver = buildLongCorrection(
      "Aadhi goli subah khali pet. Double dose nahi leni.",
      " Nahi 2 goli ek saath loonga __TAIL_A__",
      2066
    )
    expect(stageAOver.length).toBe(2066)

    await page.addInitScript(createMockAsrInitScript(), [
      stageAOver,
      "Aadhi goli subah khali pet. Double dose nahi leni.",
      "Abhi nahi loongi. Nurse se poochhungi.",
    ])

    await page.goto("http://localhost:3000/")
    await page.getByRole("button", { name: "Start teach-back", exact: true }).first().click()
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    // Over-limit Stage A recognition turn (2,066 chars)
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("__TAIL_A__")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await expect(page.getByText("Signal unclear — no reliable final answer")).toBeVisible()
    await expect(page.getByRole("button", { name: "Agla sawaal", exact: true })).toHaveCount(0)
    await expect(page.locator('main[data-frame="F4"] .evidence')).toContainText("__TAIL_A__")

    // Retry path via Dobara samjhaayein -> valid short two-stage happy path -> F7 receipt
    await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
    await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("Abhi nahi loongi. Nurse se poochhungi.")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.waitForTimeout(260)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toBeVisible()
    await expect(page.getByRole("heading", { name: "Teach-back receipt" })).toBeVisible()
    assertClean()
  })

  test("Stage B 2,059-char over-limit blocks Prepare reminder, preserves full transcript, retries, and reaches F7 receipt", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    const stageBOver = buildLongCorrection(
      "Abhi nahi loongi. Nurse se poochhungi.",
      " Nahi main abhi goli kha loongi __TAIL_B__",
      2059
    )
    expect(stageBOver.length).toBe(2059)

    await page.addInitScript(createMockAsrInitScript(), [
      "Aadhi goli subah khali pet. Double dose nahi leni.",
      stageBOver,
      "Aadhi goli subah khali pet. Double dose nahi leni.",
      "Abhi nahi loongi. Nurse se poochhungi.",
    ])

    await page.goto("http://localhost:3000/")
    await page.getByRole("button", { name: "Start teach-back", exact: true }).first().click()
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    // Valid Stage A first
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    // Over-limit Stage B turn (2,059 chars)
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("__TAIL_B__")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await expect(page.getByText("Signal unclear — no reliable final answer")).toBeVisible()
    await expect(page.getByRole("button", { name: "Prepare reminder", exact: true })).toHaveCount(0)
    await expect(page.locator('main[data-frame="F5"] .evidence')).toContainText("__TAIL_B__")

    // Existing targeted retry returns to F4, then complete happy path reaches F7 receipt
    await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
    await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("Abhi nahi loongi. Nurse se poochhungi.")).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.waitForTimeout(260)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toBeVisible()
    await expect(page.getByRole("heading", { name: "Teach-back receipt" })).toBeVisible()
    assertClean()
  })
})
