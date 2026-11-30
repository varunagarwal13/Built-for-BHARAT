import { expect, test, type Locator, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 640 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

interface AudioInitOptions {
  emitError?: string
}

function attachAudioControlInitScript() {
  return (opts: AudioInitOptions = {}) => {
    const w = window as unknown as {
      SpeechRecognition?: unknown
      webkitSpeechRecognition?: unknown
      SpeechSynthesisUtterance?: new (text?: string) => {
        text: string
        voice: unknown
        lang: string
        rate: number
        pitch: number
        volume: number
        onend: ((ev: Event) => void) | null
        onerror: ((ev: Event) => void) | null
      }
      __audioAudit?: {
        recStarts: number
        recStops: number
        recAborts: number
        ttsSpeaks: number
        ttsCancels: number
      }
    }

    w.__audioAudit = {
      recStarts: 0,
      recStops: 0,
      recAborts: 0,
      ttsSpeaks: 0,
      ttsCancels: 0,
    }

    class MockSpeechRecognition extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      private active = false
      private timer: number | null = null

      start() {
        this.active = true
        w.__audioAudit!.recStarts += 1
        if (opts.emitError) {
          this.timer = window.setTimeout(() => {
            if (!this.active) return
            this.active = false
            const errEv = Object.assign(new Event("error"), { error: opts.emitError })
            this.dispatchEvent(errEv)
            this.dispatchEvent(new Event("end"))
          }, 30)
        }
      }

      stop() {
        if (!this.active) return
        this.active = false
        w.__audioAudit!.recStops += 1
        if (this.timer !== null) {
          window.clearTimeout(this.timer)
          this.timer = null
        }
        window.setTimeout(() => this.dispatchEvent(new Event("end")), 10)
      }

      abort() {
        w.__audioAudit!.recAborts += 1
        this.active = false
        if (this.timer !== null) {
          window.clearTimeout(this.timer)
          this.timer = null
        }
        window.setTimeout(() => this.dispatchEvent(new Event("end")), 10)
      }
    }

    class MockUtterance {
      text: string
      voice: unknown = null
      lang = "hi-IN"
      rate = 1
      pitch = 1
      volume = 1
      onend: ((ev: Event) => void) | null = null
      onerror: ((ev: Event) => void) | null = null
      constructor(text = "") {
        this.text = text
      }
    }

    w.SpeechRecognition = MockSpeechRecognition
    w.webkitSpeechRecognition = MockSpeechRecognition
    w.SpeechSynthesisUtterance = MockUtterance

    const mockVoice = {
      name: "Google हिन्दी Local",
      lang: "hi-IN",
      localService: true,
      default: true,
      voiceURI: "mock-hi-IN",
    }

    let ttsTimer: number | null = null
    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [mockVoice],
      })
      Object.defineProperty(window.speechSynthesis, "speak", {
        configurable: true,
        value: (utter: MockUtterance) => {
          w.__audioAudit!.ttsSpeaks += 1
          if (ttsTimer !== null) window.clearTimeout(ttsTimer)
          ttsTimer = window.setTimeout(() => {
            ttsTimer = null
            utter.onend?.(new Event("end"))
          }, 1500)
        },
      })
      Object.defineProperty(window.speechSynthesis, "cancel", {
        configurable: true,
        value: () => {
          w.__audioAudit!.ttsCancels += 1
          if (ttsTimer !== null) {
            window.clearTimeout(ttsTimer)
            ttsTimer = null
          }
        },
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

async function assertCleanSurface(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const docOverflow = Math.max(
      0,
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, [role="tab"], [role="radio"], summary, input:not([type="file"]):not(.sr-only), textarea, select, a[href]'
      )
    ).filter(el => {
      if ((el as HTMLButtonElement | HTMLInputElement).disabled) return false
      if (el.getAttribute("aria-disabled") === "true") return false
      if (el.closest('[aria-hidden="true"]')) return false
      if (!el.closest("summary") && el.closest("details:not([open])")) return false
      const style = window.getComputedStyle(el)
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false
      }
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    })

    const overlaps: Array<{ a: string; b: string }> = []
    for (let i = 0; i < controls.length; i++) {
      const a = controls[i]
      const ra = a.getBoundingClientRect()
      for (let j = i + 1; j < controls.length; j++) {
        const b = controls[j]
        if (a.contains(b) || b.contains(a)) continue
        const rb = b.getBoundingClientRect()
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (ox > 1 && oy > 1) {
          overlaps.push({
            a: (a.getAttribute("aria-label") || a.innerText || a.id || a.tagName).trim().slice(0, 40),
            b: (b.getAttribute("aria-label") || b.innerText || b.id || b.tagName).trim().slice(0, 40),
          })
        }
      }
    }

    return { docOverflow, overlaps }
  })

  expect(result.docOverflow, `${label} document overflow`).toBe(0)
  expect(result.overlaps, `${label} overlaps: ${JSON.stringify(result.overlaps)}`).toEqual([])
}

async function expectMinHeight(locator: Locator, label: string, minPx = 44) {
  const box = await locator.boundingBox()
  expect(box, `${label} boundingBox`).not.toBeNull()
  expect(box!.height, `${label} height >= ${minPx}`).toBeGreaterThanOrEqual(minPx)
  return box!
}

async function startMorningTabletLive(page: Page) {
  await page.goto("http://localhost:3000/console")
  await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
  await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
  await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
  await page.getByRole("button", { name: "Start practice", exact: true }).click()
  await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
}

function buildOverlimitAnswer(prefix: string, totalLen: number): string {
  const chunk = " subah"
  let out = prefix
  while (out.length + chunk.length <= totalLen) {
    out += chunk
  }
  return out.padEnd(totalLen, "x")
}

test.describe("On-Demand Wispr Flow Dictation Input on F4 & F5", () => {
  for (const vp of VIEWPORTS) {
    test(`Scenario 1: 4-viewport Wispr e2e F4->F5->clip->F6->F7 + focus & layout at ${vp.name}`, async ({
      page,
    }) => {
      test.setTimeout(60_000)
      const assertClean = attachCleanGuards(page)
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachAudioControlInitScript(), {})

      await startMorningTabletLive(page)

      const speakA = page.getByRole("button", { name: "Bolna shuru karein", exact: true })
      const triggerA = page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true })
      const speakABox = await expectMinHeight(speakA, `F4 speak (${vp.name})`)
      const triggerABox = await expectMinHeight(triggerA, `F4 wispr trigger (${vp.name})`)
      expect(speakABox.y + speakABox.height, `F4 primary CTA above fold (${vp.name})`).toBeLessThanOrEqual(vp.height)
      expect(triggerABox.y, `F4 wispr trigger below speak (${vp.name})`).toBeGreaterThanOrEqual(
        speakABox.y + speakABox.height - 2
      )
      await assertCleanSurface(page, `F4-closed-${vp.name}`)

      await triggerA.click()
      const textareaA = page.locator("#f4-fallback-transcript")
      await expect(textareaA).toBeVisible()
      await expect(textareaA).toBeFocused()
      await expect(textareaA).toHaveAttribute("spellcheck", "false")
      await expect(textareaA).toHaveAttribute("dir", "auto")
      await expect(
        page.getByLabel("Dictate with Wispr Flow or type in Hindi/Hinglish", { exact: true })
      ).toHaveAttribute("id", "f4-fallback-transcript")
      await expect(page.getByText("0 / 2000", { exact: true })).toBeVisible()

      const submitBtnA = page.getByRole("button", { name: "Submit transcript", exact: true })
      const cancelBtnA = page.getByRole("button", { name: "Cancel", exact: true })
      await expect(submitBtnA).toBeDisabled()
      await expectMinHeight(cancelBtnA, `F4 cancel (${vp.name})`)
      await assertCleanSurface(page, `F4-open-${vp.name}`)

      await textareaA.fill("aadhi")
      await expect(page.getByText("5 / 2000", { exact: true })).toBeVisible()
      await expect(submitBtnA).toBeEnabled()
      await expectMinHeight(submitBtnA, `F4 submit (${vp.name})`)

      await cancelBtnA.click()
      await expect(textareaA).toHaveCount(0)
      await expect(triggerA).toBeVisible()
      await expect(triggerA).toBeFocused()

      await triggerA.click()
      await expect(textareaA).toHaveValue("")
      await expect(page.getByText("0 / 2000", { exact: true })).toBeVisible()
      await textareaA.fill("aadhi goli subah khali pet aur double dose nahi leni")
      await submitBtnA.click()

      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
      await expect(textareaA).toHaveCount(0)
      await expect(triggerA).toHaveCount(0)
      const nextBtn = page.getByRole("button", { name: "Agla sawaal", exact: true })
      await expect(nextBtn).toBeVisible()
      await nextBtn.click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      const speakB = page.getByRole("button", { name: "Bolna shuru karein", exact: true })
      const triggerB = page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true })
      const speakBBox = await expectMinHeight(speakB, `F5 speak (${vp.name})`)
      const triggerBBox = await expectMinHeight(triggerB, `F5 wispr trigger (${vp.name})`)
      expect(speakBBox.y + speakBBox.height, `F5 primary CTA above fold (${vp.name})`).toBeLessThanOrEqual(vp.height)
      expect(triggerBBox.y, `F5 wispr trigger below speak (${vp.name})`).toBeGreaterThanOrEqual(
        speakBBox.y + speakBBox.height - 2
      )
      await assertCleanSurface(page, `F5-closed-${vp.name}`)

      await triggerB.click()
      const textareaB = page.locator("#f5-fallback-transcript")
      await expect(textareaB).toBeVisible()
      await expect(textareaB).toBeFocused()
      await expect(textareaB).toHaveAttribute("spellcheck", "false")
      await expect(textareaB).toHaveAttribute("dir", "auto")
      await assertCleanSurface(page, `F5-open-${vp.name}`)

      await textareaB.fill("abhi nahi loongi nurse se poochhungi")
      await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await expect(textareaB).toHaveCount(0)
      await expect(triggerB).toHaveCount(0)

      await page.waitForTimeout(220)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute(
        "data-voice-state",
        /^(mic_release|clip_ready)$/
      )
      await expect(triggerB).toHaveCount(0)
      await expect(textareaB).toHaveCount(0)

      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expect(page.getByText("Live rehearsal", { exact: true }).first()).toBeVisible()
      await expect(page.getByText("Live speech", { exact: true }).first()).toBeVisible()
      await expect(page.getByText("aadhi goli subah khali pet aur double dose nahi leni")).toBeVisible()
      await expect(page.getByText("abhi nahi loongi nurse se poochhungi")).toBeVisible()
      await assertCleanSurface(page, `F6-${vp.name}`)

      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
      await page.locator("summary", { hasText: "Tools / Exports" }).click()
      await page.getByRole("button", { name: "Verify again", exact: true }).click()
      await expect(page.getByText("Integrity checked", { exact: true }).first()).toBeVisible()
      assertClean()
    })
  }

  test("Scenario 2: Opening Wispr synchronously cancels active TTS and SpeechRecognition, and live mic clears Wispr draft", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(attachAudioControlInitScript(), {})

    await startMorningTabletLive(page)

    // 2a. Active TTS cancelled before opening F4 Wispr panel
    await page.getByRole("button", { name: "Sawaal sunein", exact: true }).click()
    const beforeTts = await page.evaluate(
      () => (window as unknown as { __audioAudit: { ttsSpeaks: number; ttsCancels: number } }).__audioAudit
    )
    expect(beforeTts.ttsSpeaks).toBeGreaterThanOrEqual(1)

    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    const afterTts = await page.evaluate(
      () => (window as unknown as { __audioAudit: { ttsCancels: number } }).__audioAudit
    )
    expect(afterTts.ttsCancels).toBeGreaterThan(beforeTts.ttsCancels)
    const textareaA = page.locator("#f4-fallback-transcript")
    await expect(textareaA).toBeFocused()

    // 2b. Starting live capture clears draft & closes Wispr panel
    await textareaA.fill("partial unsent note")
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_listening")
    await expect(textareaA).toHaveCount(0)

    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __audioAudit: { recStarts: number } }).__audioAudit.recStarts
        )
      )
      .toBe(1)

    const beforeRec = await page.evaluate(
      () =>
        (window as unknown as { __audioAudit: { recStarts: number; recAborts: number; recStops: number } })
          .__audioAudit
    )

    // 2c. Clicking Wispr while a_listening synchronously aborts SpeechRecognition & opens clean #f4-fallback-transcript
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    const afterRec = await page.evaluate(
      () => (window as unknown as { __audioAudit: { recAborts: number; recStops: number } }).__audioAudit
    )
    expect(afterRec.recAborts + afterRec.recStops).toBeGreaterThan(beforeRec.recAborts + beforeRec.recStops)
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await expect(page.getByText("Live mic unavailable", { exact: false })).toHaveCount(0)
    await expect(textareaA).toBeVisible()
    await expect(textareaA).toHaveValue("")
    await expect(textareaA).toBeFocused()

    // Complete F4 -> verify F5 listening-to-Wispr mutual exclusion too
    await textareaA.fill("aadhi goli subah khali pet aur double dose nahi leni")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_listening")
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __audioAudit: { recStarts: number } }).__audioAudit.recStarts
        )
      )
      .toBe(2)
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await expect(page.locator("#f5-fallback-transcript")).toBeFocused()
    assertClean()
  })

  test("Scenario 3: SAM-01 >2,000-char payload fails closed on both F4 & F5 without silent truncation", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(attachAudioControlInitScript(), {})

    await startMorningTabletLive(page)

    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    const textareaA = page.locator("#f4-fallback-transcript")
    const submitBtn = page.getByRole("button", { name: "Submit transcript", exact: true })

    // Whitespace-only must keep Submit disabled
    await textareaA.fill("   \n\t  ")
    await expect(submitBtn).toBeDisabled()

    const overA = buildOverlimitAnswer("Aadhi goli subah khali pet. Double dose nahi leni.", 2001)
    expect(overA.length).toBe(2001)
    await textareaA.fill(overA)
    await expect(page.getByText("2001 / 2000", { exact: true })).toBeVisible()
    await expect(submitBtn).toBeEnabled()
    await submitBtn.click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await expect(page.getByText("Signal unclear — no reliable final answer", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Agla sawaal", exact: true })).toHaveCount(0)

    // Retry F4 -> draft reset -> valid Stage A -> test SAM-01 on F5 too
    await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
    await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await expect(textareaA).toHaveValue("")
    await expect(page.getByText("0 / 2000", { exact: true })).toBeVisible()
    await textareaA.fill("aadhi goli subah khali pet aur double dose nahi leni")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    const textareaB = page.locator("#f5-fallback-transcript")
    const overB = buildOverlimitAnswer("Abhi nahi loongi nurse se poochhungi.", 2001)
    expect(overB.length).toBe(2001)
    await textareaB.fill(overB)
    await expect(page.getByText("2001 / 2000", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await expect(page.getByText("Signal unclear — no reliable final answer", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Prepare reminder", exact: true })).toHaveCount(0)
    assertClean()
  })

  test("Scenario 4: Repair hints & fresh retry reset across F4 and F5 via Wispr input", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    await page.setViewportSize({ width: 1366, height: 640 })
    await page.addInitScript(attachAudioControlInitScript(), {})

    await startMorningTabletLive(page)

    // Wrong Stage A dose via Wispr -> repair hint -> retry
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f4-fallback-transcript").fill("Do goli subah khali pet")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await expect(page.locator('[data-repair-hint="stage-a"]')).toBeVisible()
    await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
    await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await expect(page.locator("#f4-fallback-transcript")).toHaveValue("")
    await page.locator("#f4-fallback-transcript").fill("aadhi goli subah khali pet aur double dose nahi leni")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    // Incomplete Stage B via Wispr -> repair hint -> returns to fresh Stage A -> complete both via Wispr
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f5-fallback-transcript").fill("abhi nahi loongi")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await expect(page.locator('[data-repair-hint="stage-b"]')).toBeVisible()
    await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
    await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f4-fallback-transcript").fill("aadhi goli subah khali pet aur double dose nahi leni")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f5-fallback-transcript").fill("abhi nahi loongi nurse se poochhungi")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await page.waitForTimeout(220)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await expect(page.getByRole("heading", { name: "Repair history", exact: true })).toBeVisible()
    await expect(page.getByText("After Turn #1 → rev 2", { exact: false })).toBeVisible()
    await expect(page.getByText("After Turn #3 → rev 3", { exact: false })).toBeVisible()
    assertClean()
  })

  test("Scenario 5: Patient Home Re-Practice Link works via Wispr and keeps F6 exact 3-button contract", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.addInitScript(attachAudioControlInitScript(), {})

    await page.goto("http://localhost:3000/console?card=morning_tablet&mode=patient")
    await page.getByRole("button", { name: "Start teach-back", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f4-fallback-transcript").fill("aadhi goli subah khali pet aur double dose nahi leni")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true }).click()
    await page.locator("#f5-fallback-transcript").fill("abhi nahi loongi nurse se poochhungi")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    await page.waitForTimeout(220)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    const f6Main = page.locator('main[data-frame="F6"]')
    await expect(f6Main).toBeVisible()
    await expect(
      page.getByRole("heading", { name: "Practice complete · Checked locally on your phone", exact: true })
    ).toBeVisible()
    await expect(f6Main.locator("button")).toHaveCount(3)
    await expect(page.locator("#f4-fallback-transcript, #f5-fallback-transcript")).toHaveCount(0)
    await assertCleanSurface(page, "Home-F6-after-wispr")
    assertClean()
  })

  test("Scenario 6: Absent in Evaluator mode and strictly mutually exclusive with captureError fallback", async ({
    page,
  }) => {
    const assertClean = attachCleanGuards(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(attachAudioControlInitScript(), { emitError: "network" })

    // 6a. Evaluator mode never shows Wispr inline trigger/panel on F4 or F5
    await page.goto("http://localhost:3000/")
    await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
    await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await expect(page.getByRole("button", { name: "Run sample answer", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true })).toHaveCount(0)
    await expect(page.locator("#f4-fallback-transcript")).toHaveCount(0)
    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await expect(page.getByRole("button", { name: "Run sample answer", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true })).toHaveCount(0)
    await expect(page.locator("#f5-fallback-transcript")).toHaveCount(0)

    // 6b. Live captureError shows exactly one #f4-fallback-transcript alert panel and hides trigger
    await startMorningTabletLive(page)
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(
      page.getByText("Live mic unavailable — dictate here with Wispr Flow or type").first()
    ).toBeVisible()
    await expect(page.locator("#f4-fallback-transcript")).toHaveCount(1)
    await expect(page.getByRole("button", { name: "Use Wispr Flow / Type answer", exact: true })).toHaveCount(0)
    assertClean()
  })
})
