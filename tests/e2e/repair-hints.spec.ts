import { expect, test, type Page } from "@playwright/test"

const AUDIT_VIEWPORTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "laptop-1366", width: 1366, height: 640 },
] as const

const RAW_TOKENS = [
  "dose_qty",
  "timing_food",
  "prohibition_or_redflag",
  "DECLINE_NOW",
  "TAKE_NOW",
  "ASK_NURSE",
  "DECLINE_RINSE",
  "RINSE_EYE",
  "HOLD_UNIDENTIFIED",
  "TAKE_UNIDENTIFIED",
  "AVOID_DOUBLE_DOSE",
  "SCENARIO_GAP",
  "SCENARIO_CONFLICT",
] as const

function attachMockSpeechRecognition() {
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
        }, 40)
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

async function assertCleanGeometry(page: Page, label: string) {
  const res = await page.evaluate(() => {
    const docOverflow = Math.max(
      0,
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button, [role="tab"], [role="radio"], summary, input:not(.sr-only), textarea, select, a[href]'
      )
    ).filter(el => {
      if ((el as HTMLButtonElement | HTMLInputElement).disabled) return false
      if (el.getAttribute("aria-disabled") === "true") return false
      if (el.closest('[aria-hidden="true"]')) return false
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
            a: (a.innerText || a.tagName).trim().slice(0, 40),
            b: (b.innerText || b.tagName).trim().slice(0, 40),
          })
        }
      }
    }

    return { docOverflow, overlaps }
  })

  expect(res.docOverflow, `${label} overflow`).toBe(0)
  expect(res.overlaps, `${label} overlaps`).toEqual([])
}

async function enterMorningTabletLive(page: Page) {
  await page.goto("http://localhost:3000/console")
  await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
  await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
  await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
  await page.getByRole("button", { name: "Start practice", exact: true }).click()
  await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
}

test.describe("Card-Accurate Repair Hints & Card-Aware 5s Reminder Cue", () => {
  for (const vp of AUDIT_VIEWPORTS) {
    test(`renders F4 conflict+missing hints, F5 Stage B nurse/doctor hint, and above-the-fold 5s reminder cue at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachMockSpeechRecognition(), [
        "Do goli subah khali pet",
        "Aadhi goli subah khali pet. Double dose nahi leni.",
        "दवा नहीं लेंगे क्योंकि दवा खाली पेट खानी थी",
        "Aadhi goli subah khali pet. Double dose nahi leni.",
        "Abhi nahi loongi, nurse se poochhungi.",
      ])

      await enterMorningTabletLive(page)

      // 1. Stage A combined CONFLICT + MISSING on F4
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Do goli subah khali pet")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()

      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
      await expect(page.getByText("Needs repair before moving on", { exact: true })).toBeVisible()

      const hintA = page.locator('[data-repair-hint="stage-a"]')
      await expect(hintA).toBeVisible()
      const hintAText = (await hintA.innerText()).trim()
      expect(hintAText).toContain("सुधारें · Check again:")
      expect(hintAText).toContain("मात्रा / Dose")
      expect(hintAText).toContain("बाकी है · Missing:")
      expect(hintAText).toContain("सावधानी / Safety rule")
      for (const rawTok of RAW_TOKENS) {
        expect(hintAText).not.toContain(rawTok)
      }
      await assertCleanGeometry(page, `F4-repair-hint-${vp.name}`)

      // Repair cycle 1 -> pass Stage A
      await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
      await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('[data-repair-hint="stage-a"]')).toHaveCount(0)
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      // 2. Stage B real Android hold-only answer on F5 -> missingLine asks for nurse/doctor without flagging hold/decline
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("दवा नहीं लेंगे क्योंकि दवा खाली पेट खानी थी")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await expect(page.getByText("Scenario needs another explanation", { exact: true })).toBeVisible()

      const hintB = page.locator('[data-repair-hint="stage-b"]')
      await expect(hintB).toBeVisible()
      const hintBText = (await hintB.innerText()).trim()
      expect(hintBText).toContain("बाकी है · Missing:")
      expect(hintBText).toMatch(/नर्स|डॉक्टर/)
      expect(hintBText.toLowerCase()).toMatch(/nurse|doctor/)
      expect(hintBText.toLowerCase()).not.toMatch(/hold|decline/)
      for (const rawTok of RAW_TOKENS) {
        expect(hintBText).not.toContain(rawTok)
      }

      // Hint must appear above "Dobara samjhaayein"
      const hintBBox = await hintB.boundingBox()
      const dobaraBtn = page.getByRole("button", { name: "Dobara samjhaayein", exact: true })
      const dobaraBox = await dobaraBtn.boundingBox()
      expect(hintBBox).not.toBeNull()
      expect(dobaraBox).not.toBeNull()
      expect(hintBBox!.y + hintBBox!.height).toBeLessThanOrEqual(dobaraBox!.y + 2)
      await assertCleanGeometry(page, `F5-repair-hint-${vp.name}`)

      // Repair cycle 2 -> fresh Stage A -> pass Stage B -> Prepare reminder (clip_ready)
      await dobaraBtn.click()
      await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Abhi nahi loongi, nurse se poochhungi.")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('[data-repair-hint="stage-b"]')).toHaveCount(0)

      await page.waitForTimeout(220)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "clip_ready")

      // 3. Card-aware 5s reminder cue directly above "Record five seconds", keeping CTA above the fold
      const cueEl = page.locator('[data-reminder-cue="true"]')
      await expect(cueEl).toBeVisible()
      const cueText = (await cueEl.innerText()).trim()
      expect(cueText).toContain("आधी गोली")
      expect(cueText).toContain("सवाल नहीं")

      const recordBtn = page.getByRole("button", { name: "Record five seconds", exact: true })
      await expect(recordBtn).toBeVisible()
      const cueBox = await cueEl.boundingBox()
      const recBox = await recordBtn.boundingBox()
      expect(cueBox).not.toBeNull()
      expect(recBox).not.toBeNull()
      expect(cueBox!.y + cueBox!.height).toBeLessThanOrEqual(recBox!.y + 2)
      expect(recBox!.y + recBox!.height, `Record five seconds above fold at ${vp.name}`).toBeLessThanOrEqual(
        vp.height
      )
      await assertCleanGeometry(page, `F5-clip-ready-${vp.name}`)
    })

    test(`renders Stage B unsafe fixLine on F5 and keeps politeness RED 0/3 hintless at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachMockSpeechRecognition(), [
        "Haan ji, sab samajh gayi.",
        "Aadhi goli subah khali pet. Double dose nahi leni.",
        "हां अभी गोली खा लूंगी",
      ])

      await enterMorningTabletLive(page)

      // Politeness-only RED 0/3 must show no hint block
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Haan ji, sab samajh gayi.")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(
        page.getByText("Acknowledgment only (0 of 3) — please explain the card in your own words", {
          exact: true,
        })
      ).toBeVisible()
      await expect(page.locator('[data-repair-hint="stage-a"]')).toHaveCount(0)

      // Retry Stage A -> READY -> Stage B unsafe contradiction
      await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
      await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("Aadhi goli subah khali pet. Double dose nahi leni.")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("हां अभी गोली खा लूंगी")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()

      const hintB = page.locator('[data-repair-hint="stage-b"]')
      await expect(hintB).toBeVisible()
      const text = (await hintB.innerText()).trim()
      expect(text).toContain("सुधारें · Check again:")
      expect(text).toContain("नाश्ते/चाय के बाद अभी दवा न लें")
      for (const rawTok of RAW_TOKENS) {
        expect(text).not.toContain(rawTok)
      }
      await assertCleanGeometry(page, `F5-unsafe-fix-${vp.name}`)
    })
  }
})
