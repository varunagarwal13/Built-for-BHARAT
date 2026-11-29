import { expect, test, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366x640", width: 1366, height: 640 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

function attachStrictGuards(page: Page) {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const failedRequests: string[] = []
  const externalRequests: string[] = []

  page.on("console", msg => {
    if (msg.type() === "error") consoleErrors.push(msg.text())
  })
  page.on("pageerror", err => {
    pageErrors.push(err instanceof Error ? err.message : String(err))
  })
  page.on("requestfailed", req => {
    failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`)
  })
  page.on("request", req => {
    const url = req.url()
    if (
      !url.startsWith("http://localhost:3000/") &&
      !url.startsWith("data:") &&
      !url.startsWith("blob:")
    ) {
      externalRequests.push(url)
    }
  })

  return {
    assertClean: () => {
      expect(consoleErrors, "Console errors").toEqual([])
      expect(pageErrors, "Page errors").toEqual([])
      expect(failedRequests, "Failed same-origin requests").toEqual([])
      expect(externalRequests, "External requests").toEqual([])
    },
  }
}

function initAudioRaceMock() {
  const w = window as unknown as {
    __raceLog?: {
      cancelCalls: number
      speakCalls: number
      revokedUrls: string[]
      pausedAudio: number
    }
    SpeechRecognition?: unknown
    webkitSpeechRecognition?: unknown
  }
  w.__raceLog = { cancelCalls: 0, speakCalls: 0, revokedUrls: [], pausedAudio: 0 }

  if ("speechSynthesis" in window) {
    const mockVoices = [
      { name: "Microsoft Swara Natural", lang: "hi-IN", localService: true } as SpeechSynthesisVoice,
    ]
    Object.defineProperty(window.speechSynthesis, "getVoices", {
      configurable: true,
      value: () => mockVoices,
    })
    Object.defineProperty(window.speechSynthesis, "speak", {
      configurable: true,
      value: () => {
        w.__raceLog!.speakCalls += 1
      },
    })
    Object.defineProperty(window.speechSynthesis, "cancel", {
      configurable: true,
      value: () => {
        w.__raceLog!.cancelCalls += 1
      },
    })
  }

  class MockSpeechRecognition extends EventTarget {
    lang = "hi-IN"
    interimResults = true
    continuous = true
    maxAlternatives = 3
    start() {
      window.setTimeout(() => {
        const res = Object.assign([{ transcript: "Aadhi goli subah khali pet", confidence: 0.95 }], {
          isFinal: true,
          length: 1,
        })
        const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
        ev.resultIndex = 0
        ev.results = [res]
        this.dispatchEvent(ev)
      }, 40)
    }
    stop() {
      window.setTimeout(() => this.dispatchEvent(new Event("end")), 15)
    }
    abort() {
      this.stop()
    }
  }
  w.SpeechRecognition = MockSpeechRecognition
  w.webkitSpeechRecognition = MockSpeechRecognition

  const origRevoke = URL.revokeObjectURL.bind(URL)
  URL.revokeObjectURL = (url: string) => {
    if (url.startsWith("blob:")) w.__raceLog!.revokedUrls.push(url)
    origRevoke(url)
  }
}

test.describe("4-Viewport Production Runtime Certification & Race Audit", () => {
  for (const vp of VIEWPORTS) {
    test(`Deep-link redirect, double-seal idempotency, audio race safety, and 0px overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      const guards = attachStrictGuards(page)
      await page.addInitScript(initAudioRaceMock)

      // 1. Direct hard-refresh on /review & /receipt must redirect safely to /console
      for (const route of ["/review", "/receipt", "/receipt/not-valid-hex"]) {
        await page.goto(`http://localhost:3000${route}`, { waitUntil: "networkidle" })
        await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
        expect(new URL(page.url()).pathname).toBe("/console")
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        )
        expect(overflow, `Horizontal overflow on ${route} at ${vp.name}`).toBe(false)
      }

      // 2. Rapid Sawaal sunein -> Bolna shuru karein -> Browser Back -> Keep practicing (zero stuck listening!)
      await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")

      const sawaalBtn = page.getByRole("button", { name: "Sawaal sunein", exact: true })
      await sawaalBtn.click()
      const startMicBtn = page.getByRole("button", { name: "Bolna shuru karein", exact: true })
      if (await startMicBtn.isEnabled()) {
        await startMicBtn.click()
      } else {
        await page.getByRole("button", { name: "Awaaz rokein", exact: true }).click()
        await startMicBtn.click()
      }
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_listening")
      await expect(sawaalBtn).toBeDisabled()

      // Browser Back during live listening must teardown audio, prompt ExitDraftDialog, and reset voiceState cleanly on Keep practicing!
      await page.goBack()
      const exitDialog = page.getByRole("alertdialog")
      await expect(exitDialog).toBeVisible()
      await exitDialog.getByRole("button", { name: "Keep practicing", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")

      // Rapid Sawaal sunein -> Home cancels speechSynthesis cleanly
      await page.getByRole("button", { name: "Sawaal sunein", exact: true }).click()
      await page.getByRole("button", { name: "Home", exact: true }).click()
      await expect(page.locator('main[data-frame="F1"]')).toBeVisible()
      const raceState = await page.evaluate(
        () => (window as unknown as { __raceLog?: { cancelCalls: number } }).__raceLog
      )
      expect(raceState?.cancelCalls ?? 0).toBeGreaterThanOrEqual(1)

      // 3. Rapid double-click Approve & Seal in Evaluator mode -> strictly 1 receipt in Saved receipts
      await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).first().click()
      await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
      const skipBtnA = page.getByRole("button", { name: "Skip audio", exact: true })
      if (await skipBtnA.isVisible()) await skipBtnA.click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
      const skipBtnB = page.getByRole("button", { name: "Skip audio", exact: true })
      if (await skipBtnB.isVisible()) await skipBtnB.click()
      await page.getByRole("button", { name: "Review demo", exact: true }).click()

      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      const sealBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
      await sealBtn.dblclick()
      await expect(page.locator('main[data-frame="F7"]')).toBeVisible()

      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
      await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
      const receiptsDlg = page.getByRole("dialog")
      await expect(receiptsDlg.locator("ul > li")).toHaveCount(1)
      await receiptsDlg.getByRole("button", { name: "Close", exact: true }).click()

      const f2Overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      )
      expect(f2Overflow, `Overflow on F2 at ${vp.name}`).toBe(false)
      guards.assertClean()
    })
  }
})
