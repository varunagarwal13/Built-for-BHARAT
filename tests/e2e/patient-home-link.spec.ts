import { expect, test, type Locator, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 640 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

async function measureSurface(page: Page, label: string, scope: "document" | "dialog" = "document") {
  const result = await page.evaluate(scopeMode => {
    const docOverflow = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
    const dialogEl = scopeMode === "dialog" ? document.querySelector('[role="dialog"], [role="alertdialog"]') : null
    const containerOverflow = dialogEl
      ? Math.max(0, dialogEl.scrollWidth - dialogEl.clientWidth)
      : docOverflow

    const root = dialogEl ?? document
    const selector =
      'button, [role="tab"], [role="radio"], summary, input:not([type="file"]):not(.sr-only), textarea, select, a[href]'
    const controls = Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(el => {
      if ((el as HTMLButtonElement | HTMLInputElement).disabled) return false
      if (el.getAttribute("aria-disabled") === "true") return false
      if (el.closest('[aria-hidden="true"]')) return false
      if (!el.closest("summary") && el.closest("details:not([open])")) return false
      const style = window.getComputedStyle(el)
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false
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

    return {
      docOverflow,
      containerOverflow,
      overlapCount: overlaps.length,
      overlaps,
      controlCount: controls.length,
    }
  }, scope)

  expect(result.docOverflow, `${label} document overflow`).toBe(0)
  expect(result.containerOverflow, `${label} container overflow`).toBe(0)
  expect(result.overlaps, `${label} enabled control overlaps: ${JSON.stringify(result.overlaps)}`).toEqual([])
  console.log(
    `[HOME-SURFACE] ${label}: docOverflow=${result.docOverflow}px containerOverflow=${result.containerOverflow}px overlaps=${result.overlapCount} controls=${result.controlCount}`
  )
  return result
}

async function expectMinHeight(locator: Locator, label: string, minPx = 44) {
  const box = await locator.boundingBox()
  const h = Math.round((box?.height ?? 0) * 100) / 100
  expect(h, `${label} height`).toBeGreaterThanOrEqual(minPx)
  return { box: box!, height: h }
}

async function expectAboveFold(locator: Locator, vpHeight: number, label: string) {
  const box = await locator.boundingBox()
  expect(box, `${label} bounding box`).not.toBeNull()
  const bottom = Math.round(((box?.y ?? 0) + (box?.height ?? 0)) * 100) / 100
  expect(bottom, `${label} aboveFold (${bottom} <= ${vpHeight})`).toBeLessThanOrEqual(vpHeight)
  return box!
}

function attachHomeMockScript() {
  return () => {
    const scripts = [
      "aadhi goli subah khali pet, double dose nahi leni",
      "abhi nahi loongi, nurse se poochhungi",
      "aadhi goli subah khali pet, double dose nahi leni",
      "abhi nahi loongi, nurse se poochhungi",
    ]
    let turnIdx = 0

    class MockRec extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      start() {
        window.setTimeout(() => {
          const line = scripts[turnIdx % scripts.length]
          turnIdx += 1
          const finalPart = Object.assign([{ transcript: line, confidence: 0.95 }], {
            isFinal: true,
            length: 1,
          })
          const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
          ev.resultIndex = 0
          ev.results = [finalPart]
          this.dispatchEvent(ev)
        }, 35)
      }
      stop() {
        window.setTimeout(() => this.dispatchEvent(new Event("end")), 25)
      }
      abort() {}
    }

    const w = window as unknown as {
      SpeechRecognition?: typeof MockRec
      webkitSpeechRecognition?: typeof MockRec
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
      __ttsAudit?: { speaks: Array<{ text: string; lang: string }>; cancels: number }
      __copiedLinks?: string[]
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
    w.SpeechRecognition = MockRec
    w.webkitSpeechRecognition = MockRec
    w.SpeechSynthesisUtterance = MockUtterance
    w.__ttsAudit = { speaks: [], cancels: 0 }
    w.__copiedLinks = []

    const mockVoice = {
      name: "Google हिन्दी Local",
      lang: "hi-IN",
      localService: true,
      default: true,
      voiceURI: "mock-hi-IN",
    }

    let pendingTimer: number | null = null
    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [mockVoice],
      })
      Object.defineProperty(window.speechSynthesis, "speak", {
        configurable: true,
        value: (utter: MockUtterance) => {
          w.__ttsAudit!.speaks.push({ text: utter.text, lang: utter.lang })
          if (pendingTimer !== null) window.clearTimeout(pendingTimer)
          pendingTimer = window.setTimeout(() => {
            pendingTimer = null
            utter.onend?.(new Event("end"))
          }, 1200)
        },
      })
      Object.defineProperty(window.speechSynthesis, "cancel", {
        configurable: true,
        value: () => {
          w.__ttsAudit!.cancels += 1
          if (pendingTimer !== null) {
            window.clearTimeout(pendingTimer)
            pendingTimer = null
          }
        },
      })
    }

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          w.__copiedLinks!.push(text)
        },
      },
    })
  }
}

test.describe("Patient Home Re-Practice Link & Common Doubts E2E (4 Viewports)", () => {
  for (const vp of VIEWPORTS) {
    test(`Ward Copy Link, Isolated Home Practice, Common Doubts TTS Cancel, F6 Home Complete & Invalid Links at ${vp.name}`, async ({
      browser,
      page,
    }) => {
      test.setTimeout(90_000)
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      const attachErrorListeners = (p: Page) => {
        p.on("console", msg => {
          if (msg.type() === "error") consoleErrors.push(msg.text())
        })
        p.on("pageerror", err => pageErrors.push(err.message))
      }

      attachErrorListeners(page)
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachHomeMockScript())

      // 1. Unassigned F2 Patient tab shows patient-only empty state (no staff buttons); Nurse tab opens Ward Cases -> Copy Patient Link
      await page.goto("http://localhost:3000/console")
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute("aria-selected", "true")

      await page.getByRole("tab", { name: "Patient View", exact: true }).click()
      await expect(page.getByRole("heading", { name: "No discharge card assigned yet", exact: true })).toBeVisible()
      await expect(
        page.getByText(
          "Your assigned discharge card will appear here once your nurse shares your patient link or assigns a card.",
          { exact: true }
        )
      ).toBeVisible()
      await expect(
        page.getByText("जब नर्स आपका डिस्चार्ज कार्ड या लिंक साझा करेंगी, तो वह यहाँ दिखाई देगा।", { exact: true })
      ).toBeVisible()
      await expect(page.getByRole("button", { name: "Open Ward Cases", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toHaveCount(0)
      await expect(page.getByRole("tab", { name: "Patient View", exact: true })).toHaveAttribute("aria-selected", "true")
      await measureSurface(page, `Home-Unassigned-Patient (${vp.name})`)

      await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute("aria-selected", "true")

      const openWardBtn = page.getByRole("button", { name: /^Ward Cases/ })
      await expectMinHeight(openWardBtn, `Nurse Ward Cases (${vp.name})`)
      await openWardBtn.click()
      const wardDlg = page.getByRole("dialog", { name: "Ward Cases (Demo)" })
      await expect(wardDlg).toBeVisible()
      await measureSurface(page, `WardCasesDialog (${vp.name})`, "dialog")

      const morningRow = wardDlg.locator("li", { hasText: "Morning tablet" })
      const copyBtn = morningRow.getByRole("button", { name: "Copy Patient Link", exact: true })
      await expectMinHeight(copyBtn, `WardCases Copy Patient Link (${vp.name})`)
      await copyBtn.click()
      await expect(wardDlg.getByText("Patient link copied (no personal info)", { exact: true })).toBeVisible()

      const copiedFromWard = await page.evaluate(() => {
        const w = window as unknown as { __copiedLinks?: string[] }
        return w.__copiedLinks?.[w.__copiedLinks.length - 1] ?? ""
      })
      const wardShareUrl = new URL(copiedFromWard)
      expect(wardShareUrl.pathname).toBe("/console")
      expect(wardShareUrl.searchParams.get("mode")).toBe("patient")
      expect(wardShareUrl.searchParams.get("card")).toBe("morning_tablet")
      expect(copiedFromWard).not.toContain("Bed")
      expect(copiedFromWard).not.toContain("admission")
      expect(copiedFromWard).not.toContain("discharge")

      await wardDlg.getByRole("button", { name: "Close", exact: true }).click()
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute("aria-selected", "true")

      // 2. Open copied link in a clean isolated browser context (no IndexedDB / localStorage)
      const patientContext = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      })
      const patientPage = await patientContext.newPage()
      attachErrorListeners(patientPage)
      await patientPage.addInitScript(attachHomeMockScript())

      await patientPage.goto(copiedFromWard)
      await expect(patientPage.locator('main[data-frame="F2"]')).toBeVisible()
      await expect(patientPage.getByRole("heading", { name: "Assigned discharge card", exact: true })).toBeVisible()
      await expect(patientPage.getByText("Home re-practice · Non-PHI card", { exact: true })).toBeVisible()

      // Verify zero staff controls, Home header button (not Clinician Exit), & zero ward-case IDB creation
      await expect(patientPage.getByRole("button", { name: /Ward Cases/i })).toHaveCount(0)
      await expect(patientPage.getByRole("button", { name: "Evaluator presets", exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("tab", { name: "Doctor", exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      const f2HomeExitBtn = patientPage.getByRole("button", { name: "Exit home practice", exact: true })
      await expectMinHeight(f2HomeExitBtn, `Home-F2 Exit (${vp.name})`)
      await expect(f2HomeExitBtn).toContainText("Home")
      const wardDbPresent = await patientPage.evaluate(async () => {
        if (!("databases" in indexedDB)) return false
        const dbs = await indexedDB.databases()
        return dbs.some(d => d.name === "samajh_ward_cases_v1")
      })
      expect(wardDbPresent).toBe(false)

      // Primary action appears first & above fold, Common doubts alongside/below (>= 44px)
      const f2StartBtn = patientPage.getByRole("button", { name: "Start teach-back", exact: true })
      const f2DoubtsBtn = patientPage.getByRole("button", { name: "Common doubts · सवाल", exact: true })
      const startMetric = await expectMinHeight(f2StartBtn, `Home-F2 Start (${vp.name})`)
      const doubtsMetric = await expectMinHeight(f2DoubtsBtn, `Home-F2 Doubts (${vp.name})`)
      expect(startMetric.box.y).toBeLessThanOrEqual(doubtsMetric.box.y)
      await expectAboveFold(f2StartBtn, vp.height, `Home-F2 Start (${vp.name})`)
      await measureSurface(patientPage, `Home-F2 (${vp.name})`)

      // 3. Open Common doubts · सवाल, verify synchronous TTS cancel when switching & closing
      await f2DoubtsBtn.click()
      const doubtsDlg = patientPage.getByRole("dialog", { name: /Common doubts/i })
      await expect(doubtsDlg).toBeVisible()
      await measureSurface(patientPage, `Modal-CommonDoubts (${vp.name})`, "dialog")

      const listenBtns = doubtsDlg.getByRole("button", { name: "Listen · सुनें", exact: true })
      expect(await listenBtns.count()).toBeGreaterThanOrEqual(2)
      await listenBtns.nth(0).click()
      await expect(doubtsDlg.getByRole("button", { name: "Stop", exact: true })).toHaveCount(1)

      const cancelsBeforeSwitch = await patientPage.evaluate(() => {
        const w = window as unknown as { __ttsAudit?: { cancels: number; speaks: unknown[] } }
        return w.__ttsAudit?.cancels ?? 0
      })

      // Item 0 changed to "Stop", so next "Listen · सुनें" is item 1
      await doubtsDlg.getByRole("button", { name: "Listen · सुनें", exact: true }).first().click()
      await expect(doubtsDlg.getByRole("button", { name: "Stop", exact: true })).toHaveCount(1)

      const ttsAfterSwitch = await patientPage.evaluate(() => {
        const w = window as unknown as { __ttsAudit?: { cancels: number; speaks: unknown[] } }
        return w.__ttsAudit!
      })
      expect(ttsAfterSwitch.cancels).toBeGreaterThan(cancelsBeforeSwitch)
      expect(ttsAfterSwitch.speaks.length).toBeGreaterThanOrEqual(2)

      await doubtsDlg.getByRole("button", { name: "Close", exact: true }).click()
      await expect(doubtsDlg).toBeHidden()
      const cancelsAfterClose = await patientPage.evaluate(() => {
        const w = window as unknown as { __ttsAudit?: { cancels: number } }
        return w.__ttsAudit?.cancels ?? 0
      })
      expect(cancelsAfterClose).toBeGreaterThan(ttsAfterSwitch.cancels)

      // 4. Complete F2 -> F3 -> F4 -> F5 -> F6 Home-Complete
      await f2StartBtn.click()
      await expect(patientPage.locator('main[data-frame="F3"]')).toBeVisible()
      await expect(patientPage.getByText("Home re-practice · Non-PHI card", { exact: true })).toBeVisible()
      await expect(patientPage.getByText("Who is speaking? · कौन बोल रहा है?", { exact: true })).toBeVisible()
      await expect(patientPage.getByText("Observed speaker", { exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("button", { name: "Common doubts · सवाल", exact: true })).toBeVisible()
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      await expectMinHeight(
        patientPage.getByRole("button", { name: "Exit home practice", exact: true }),
        `Home-F3 Exit (${vp.name})`
      )
      const f3StartBtn = patientPage.getByRole("button", { name: "Start practice", exact: true })
      await measureSurface(patientPage, `Home-F3 (${vp.name})`)

      await patientPage.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await patientPage.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await f3StartBtn.click()

      await expect(patientPage.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      const f4HomeExitBtn = patientPage.getByRole("button", { name: "Exit home practice", exact: true })
      await expectMinHeight(f4HomeExitBtn, `Home-F4 Exit (${vp.name})`)
      await patientPage.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(patientPage.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await patientPage.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await patientPage.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await expect(patientPage.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      const f5HomeExitBtn = patientPage.getByRole("button", { name: "Exit home practice", exact: true })
      await expectMinHeight(f5HomeExitBtn, `Home-F5 Exit (${vp.name})`)
      await patientPage.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(patientPage.getByText("abhi nahi loongi, nurse se poochhungi")).toBeVisible()
      await patientPage.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await patientPage.waitForTimeout(220)
      await patientPage.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await patientPage.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await patientPage.getByRole("button", { name: "Decline recording", exact: true }).click()

      // F6 Home-Complete screen: anti-forgery verification & exact 3 buttons
      const f6Main = patientPage.locator('main[data-frame="F6"]')
      await expect(f6Main).toBeVisible()
      await expect(patientPage.getByRole("heading", { name: "Practice complete · Checked locally on your phone", exact: true })).toBeVisible()
      await expect(patientPage.getByText("Only your ward nurse can seal an official hospital discharge receipt.", { exact: true })).toBeVisible()
      await expect(patientPage.getByRole("button", { name: "Approve & Seal", exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      await expect(f6Main.locator("header button")).toHaveCount(0)
      await expect(f6Main.locator("button")).toHaveCount(3)

      const practiceAgainBtn = patientPage.getByRole("button", { name: "Practice again", exact: true })
      const f6DoubtsBtn = patientPage.getByRole("button", { name: "Common doubts · सवाल", exact: true })
      const exitHomeBtn = patientPage.getByRole("button", { name: "Exit home practice", exact: true })
      await expectMinHeight(practiceAgainBtn, `Home-F6 Practice again (${vp.name})`)
      await expectMinHeight(f6DoubtsBtn, `Home-F6 Doubts (${vp.name})`)
      await expectMinHeight(exitHomeBtn, `Home-F6 Exit (${vp.name})`)
      await expectAboveFold(practiceAgainBtn, vp.height, `Home-F6 Practice again (${vp.name})`)
      await measureSurface(patientPage, `Home-F6 (${vp.name})`)

      // Practice again resets cleanly to F3 without stale receipt/audio
      await practiceAgainBtn.click()
      await expect(patientPage.locator('main[data-frame="F3"]')).toBeVisible()
      await expect(patientPage.getByText("Home re-practice · Non-PHI card", { exact: true })).toBeVisible()

      // Guarded ExitDraftDialog from F4 with active spoken draft -> exits cleanly to Public Home (/)
      await patientPage.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await patientPage.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await patientPage.getByRole("button", { name: "Start practice", exact: true }).click()
      await patientPage.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(patientPage.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await patientPage.getByRole("button", { name: "Exit home practice", exact: true }).click()
      await expect(patientPage.getByRole("alertdialog")).toBeVisible()
      await patientPage.getByRole("button", { name: "Keep practicing", exact: true }).click()
      await expect(patientPage.locator('main[data-frame="F4"]')).toBeVisible()

      // Re-open Home -> Discard rehearsal -> cleans URL to "/" (Public Home F1), zero Nurse Desk leak
      await patientPage.getByRole("button", { name: "Exit home practice", exact: true }).click()
      await patientPage.getByRole("button", { name: "Discard rehearsal", exact: true }).click()
      await expect(patientPage.locator('main[data-frame="F1"]')).toBeVisible()
      await expect(patientPage.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveCount(0)
      expect(new URL(patientPage.url()).pathname).toBe("/")
      expect(new URL(patientPage.url()).search).toBe("")
      await patientPage.reload()
      await expect(patientPage.locator('main[data-frame="F1"]')).toBeVisible()
      await expect(patientPage.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveCount(0)

      // Also confirm Exit home practice directly from F6 cleans URL to "/" (Public Home F1) & reload stays F1
      await patientPage.goto(copiedFromWard)
      await patientPage.getByRole("button", { name: "Start teach-back", exact: true }).click()
      await patientPage.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await patientPage.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await patientPage.getByRole("button", { name: "Start practice", exact: true }).click()
      await patientPage.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(patientPage.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await patientPage.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await patientPage.getByRole("button", { name: "Agla sawaal", exact: true }).click()
      await patientPage.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(patientPage.getByText("abhi nahi loongi, nurse se poochhungi")).toBeVisible()
      await patientPage.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await patientPage.waitForTimeout(220)
      await patientPage.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await patientPage.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await patientPage.getByRole("button", { name: "Decline recording", exact: true }).click()
      await expect(patientPage.locator('main[data-frame="F6"]')).toBeVisible()
      await patientPage.getByRole("button", { name: "Exit home practice", exact: true }).click()
      await expect(patientPage.locator('main[data-frame="F1"]')).toBeVisible()
      await expect(patientPage.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveCount(0)
      expect(new URL(patientPage.url()).pathname).toBe("/")
      expect(new URL(patientPage.url()).search).toBe("")
      await patientPage.reload()
      await expect(patientPage.locator('main[data-frame="F1"]')).toBeVisible()

      // 5. Invalid links fail closed + Go to Home cleans URL to "/" (Public Home F1)
      await patientPage.goto("http://localhost:3000/console?mode=patient&card=evil")
      await expect(patientPage.getByRole("alert")).toContainText("This patient link is invalid or incomplete")
      await expect(patientPage.getByRole("button", { name: "Start teach-back", exact: true })).toHaveCount(0)
      await expect(patientPage.getByRole("button", { name: "Clinician Exit", exact: true })).toHaveCount(0)
      await measureSurface(patientPage, `Home-InvalidCard (${vp.name})`)

      await patientPage.goto("http://localhost:3000/console?mode=patient&custom=bad")
      await expect(patientPage.getByRole("alert")).toContainText("This patient link is invalid or incomplete")
      const invalidGoHomeBtn = patientPage
        .getByRole("region", { name: "Invalid patient link" })
        .getByRole("button", { name: "Go to Home", exact: true })
      await expectMinHeight(invalidGoHomeBtn, `Home-InvalidCard Go to Home (${vp.name})`)
      await invalidGoHomeBtn.click()
      await expect(patientPage.locator('main[data-frame="F1"]')).toBeVisible()
      expect(new URL(patientPage.url()).pathname).toBe("/")
      expect(new URL(patientPage.url()).search).toBe("")

      // 6. Custom Hindi Devanagari share link opens cleanly with ZERO localStorage/IndexedDB
      const customPayload = {
        v: 1,
        templateId: "morning_tablet",
        title: "मेटफॉर्मिन सुबह की खुराक",
        order: "सुबह खाने के बाद 1 गोली लेनी है और चक्कर आए तो नर्स से बात करें।",
        medicationChange: "STOP_OLD_MED",
        stoppedMedicineNote: {
          hi: "पुरानी 500mg वाली पट्टी अब बंद कर दें",
          en: "Stop older 500mg strip",
        },
        customRegimen: {
          route: "TABLET",
          timing: "AFTER_FOOD",
          frequencyPerDay: 2,
          doseUnits: 1,
        },
      }
      const encodedCustom = Buffer.from(JSON.stringify(customPayload), "utf8").toString("base64url")
      const customShareUrl = `http://localhost:3000/console?mode=patient&custom=${encodedCustom}`
      await patientPage.goto(customShareUrl)
      await expect(patientPage.getByRole("heading", { name: "मेटफॉर्मिन सुबह की खुराक", exact: true })).toBeVisible()
      await expect(patientPage.getByText("Home re-practice · Non-PHI card", { exact: true })).toBeVisible()
      await measureSurface(patientPage, `Home-Custom-F2 (${vp.name})`)

      await patientContext.close()

      // 7. Complete Nurse F3..F7 on main context -> verify F3 Nurse purity + F7 Copy Patient Link
      await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
      await expect(page.getByText("Observed speaker", { exact: true })).toBeVisible()
      await expect(page.getByText("Who is speaking? · कौन बोल रहा है?", { exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Common doubts · सवाल", exact: true })).toHaveCount(0)
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("abhi nahi loongi, nurse se poochhungi")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await page.waitForTimeout(220)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()
      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

      const f7CopyBtn = page.getByRole("button", { name: "Copy Patient Link", exact: true })
      await expect(f7CopyBtn).toBeEnabled()
      await expectMinHeight(f7CopyBtn, `F7 Copy Patient Link (${vp.name})`)
      await f7CopyBtn.click()
      await expect(page.getByText("Patient link copied (no personal info)", { exact: true })).toBeVisible()
      await measureSurface(page, `F7-Nurse-Share (${vp.name})`)

      expect(consoleErrors, `Console errors at ${vp.name}`).toEqual([])
      expect(pageErrors, `Page errors at ${vp.name}`).toEqual([])
    })
  }
})
