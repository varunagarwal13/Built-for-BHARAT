import fs from "node:fs"
import { expect, test, type Locator, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

function createMockAsrInitScript(mode: "flow" | "network-error" = "flow") {
  return (payload: { mode: "flow" | "network-error"; scripts: string[] }) => {
    const queue = [...payload.scripts]

    class MockSpeechRecognition extends EventTarget {
      lang = "hi-IN"
      interimResults = true
      continuous = true
      maxAlternatives = 3
      private stopped = false
      private emitTimer: number | null = null

      start() {
        this.stopped = false
        if (payload.mode === "network-error") {
          this.emitTimer = window.setTimeout(() => {
            if (this.stopped) return
            const alt = { transcript: "1 goli", confidence: 0.91 }
            const partialResult = Object.assign([alt], { isFinal: false, length: 1 })
            const resEv = new Event("result") as Event & { resultIndex: number; results: unknown[] }
            resEv.resultIndex = 0
            resEv.results = [partialResult]
            this.dispatchEvent(resEv)

            window.setTimeout(() => {
              const errEv = new Event("error") as Event & { error: string; message?: string }
              errEv.error = "network"
              errEv.message = "Simulated network outage"
              this.dispatchEvent(errEv)
            }, 30)
          }, 50)
          return
        }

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

    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [],
      })
    }
  }
}

function attachStrictNetworkAndConsoleGuards(page: Page) {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const failedRequests: string[] = []
  const externalRequests: string[] = []

  page.on("console", msg => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text())
    }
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
      expect(consoleErrors, "Console errors detected").toEqual([])
      expect(pageErrors, "Uncaught page errors detected").toEqual([])
      expect(failedRequests, "Failed same-origin asset requests detected").toEqual([])
      expect(externalRequests, "Unexpected external origin/CDN requests detected").toEqual([])
    },
  }
}

async function assertFrameHealthy(page: Page, frameSelector: string, primaryCta: Locator) {
  await expect(page.locator(frameSelector)).toBeVisible()
  await primaryCta.scrollIntoViewIfNeeded()
  await expect(primaryCta).toBeVisible()

  const ctaBox = await primaryCta.boundingBox()
  expect(ctaBox).not.toBeNull()

  const audit = await page.evaluate(
    ({ box }) => {
      const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1
      const inViewport =
        box !== null &&
        box.x >= -1 &&
        box.y >= -1 &&
        box.x + box.width <= window.innerWidth + 1 &&
        box.y + box.height <= window.innerHeight + 1

      const brokenImages = Array.from(document.images)
        .filter(img => {
          const style = window.getComputedStyle(img)
          return style.display !== "none" && (!img.complete || img.naturalWidth === 0)
        })
        .map(img => img.alt || img.src)

      const zeroSizeSvgs = Array.from(document.querySelectorAll("svg"))
        .filter(svg => {
          const style = window.getComputedStyle(svg)
          if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
            return false
          }
          // Hidden desktop/mobile clone ancestors shouldn't fail check
          if (!svg.offsetParent && style.position !== "fixed" && !svg.closest('[aria-hidden="false"]')) {
            const rect = svg.getBoundingClientRect()
            if (rect.width === 0 && rect.height === 0) return false
          }
          const rect = svg.getBoundingClientRect()
          return rect.width === 0 || rect.height === 0
        })
        .map(svg => svg.outerHTML.slice(0, 80))

      let unobstructed = false
      if (box) {
        const cx = Math.min(window.innerWidth - 1, Math.max(0, box.x + box.width / 2))
        const cy = Math.min(window.innerHeight - 1, Math.max(0, box.y + box.height / 2))
        const hit = document.elementFromPoint(cx, cy)
        unobstructed = Boolean(
          hit &&
            (hit.matches("button, [role='button'], a") ||
              hit.closest("button, [role='button'], a"))
        )
      }

      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflowX,
        inViewport,
        unobstructed,
        brokenImages,
        zeroSizeSvgs,
      }
    },
    { box: ctaBox }
  )

  expect(audit.overflowX, `Horizontal overflow on ${frameSelector}: ${audit.scrollWidth} > ${audit.innerWidth}`).toBe(false)
  expect(audit.inViewport, `Primary CTA out of viewport on ${frameSelector}`).toBe(true)
  expect(audit.unobstructed, `Primary CTA obstructed on ${frameSelector}`).toBe(true)
  expect(audit.brokenImages, `Broken images on ${frameSelector}`).toEqual([])
  expect(audit.zeroSizeSvgs, `Zero-size visible SVGs on ${frameSelector}`).toEqual([])
}

function parseCsvFields(row: string): string[] {
  const fields: string[] = []
  let cur = ""
  let inQuotes = false
  for (let i = 0; i < row.length; i++) {
    const ch = row[i]
    if (inQuotes) {
      if (ch === '"' && row[i + 1] === '"') {
        cur += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ",") {
      fields.push(cur)
      cur = ""
    } else {
      cur += ch
    }
  }
  fields.push(cur)
  return fields
}

test.describe("Final Release & Hackathon Compliance Audit", () => {
  for (const vp of VIEWPORTS) {
    test(`Full F1->F7 audit, Wispr compliance, Metformin 500mg LAMA PNG & Ward CSV at ${vp.name}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      const guards = attachStrictNetworkAndConsoleGuards(page)

      await page.addInitScript(createMockAsrInitScript("flow"), {
        mode: "flow",
        scripts: [
          "khali pet subah 1 goli",
          "1 goli khane ke baad din mein 2 baar",
          "khali pet nahi lunga, khana khake lunga",
        ],
      })

      // F1 Home audit -> Nurse Tools Wispr Flow 1-column headerless CSV verification
      await page.goto("http://localhost:3000/")
      const startBtn = page.getByRole("button", { name: "Start teach-back", exact: true }).first()
      await assertFrameHealthy(page, 'main[data-frame="F1"]', startBtn)

      await startBtn.click()
      await assertFrameHealthy(
        page,
        'main[data-frame="F2"]',
        page.getByRole("button", { name: "Morning tablet", exact: true })
      )

      await page.locator("summary", { hasText: "Tools" }).click()
      await page.getByRole("button", { name: "Export Wispr Flow 60-Word Medical Dictionary", exact: true }).click()
      const dictDialog = page.getByRole("dialog")
      await expect(dictDialog).toBeVisible()
      const [wisprCsvDownload] = await Promise.all([
        page.waitForEvent("download"),
        dictDialog.getByRole("button", { name: "Download Wispr Flow import CSV", exact: true }).click(),
      ])
      const wisprCsvPath = testInfo.outputPath(`wispr-flow-import-${vp.name}.csv`)
      await wisprCsvDownload.saveAs(wisprCsvPath)
      const wisprRaw = fs.readFileSync(wisprCsvPath, "utf8")
      expect(wisprRaw.startsWith("\uFEFF")).toBe(false)
      const wisprLines = wisprRaw.trimEnd().split(/\r?\n/)
      expect(wisprLines.length).toBeGreaterThanOrEqual(50)
      expect(wisprLines[0]).toBe("aadhi")
      for (const row of wisprLines) {
        const cols = parseCsvFields(row)
        expect(cols).toHaveLength(1)
        expect(cols[0].trim().length).toBeGreaterThan(0)
      }
      await dictDialog.getByRole("button", { name: "Close", exact: true }).click()

      // Re-enter Judge through F1 to verify WisprParserSandbox & ±3 negation lens
      await page.getByRole("button", { name: "Home", exact: true }).click()
      await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
      await assertFrameHealthy(
        page,
        'main[data-frame="F2"]',
        page.getByRole("button", { name: "Full teach-back and scenario", exact: true })
      )

      const sandboxTextarea = page.locator("#wispr-sandbox-input")
      await expect(sandboxTextarea).toHaveJSProperty("tagName", "TEXTAREA")
      await expect(sandboxTextarea).toHaveAttribute("aria-label", /.+/)
      await sandboxTextarea.focus()
      await sandboxTextarea.fill("Aadhi goli. Subah khali pet nahi leni. Double dose nahi loongi.")
      await expect(
        page.locator('[data-sandbox="wispr-flow"] [data-scope-arc-summary="IN_SCOPE_NEGATED"]').first()
      ).toBeVisible()
      await sandboxTextarea.fill("‘१ गोली खाने के बाद दिन में २ बार’")
      await expect(page.locator('[data-sandbox-timing="true"]')).toContainText("Parsed locally in")

      // Return to Nurse via Live rehearsal -> Doctor -> create custom ward card
      await page.getByRole("button", { name: "Live rehearsal", exact: true }).click()
      await page.getByRole("tab", { name: "Doctor", exact: true }).click()

      // CustomCardDialog native focusable inputs with aria-label + Unicode Devanagari & smart quotes
      await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
      const customDialog = page.getByRole("dialog")
      await expect(customDialog).toBeVisible()
      const dialogMissingAria = await customDialog.evaluate(dlg => {
        const els = Array.from(dlg.querySelectorAll("input, textarea, select"))
        return els.filter(el => !el.getAttribute("aria-label")?.trim()).map(el => el.id || el.tagName)
      })
      expect(dialogMissingAria).toEqual([])

      await customDialog.getByLabel("Timing", { exact: true }).selectOption("AFTER_FOOD")
      await customDialog.getByLabel("Frequency", { exact: true }).selectOption("2")
      await customDialog.getByLabel("Dose", { exact: true }).selectOption("1")
      await customDialog.getByLabel("Ward card title (English)", { exact: true }).fill("Metformin 500mg")
      await customDialog
        .getByLabel("Ward card title (Hindi, optional)", { exact: true })
        .fill("मेटफ़ॉर्मिन ‘५००mg’")
      await customDialog.getByLabel("Medication change status", { exact: true }).selectOption("STOP_OLD_MED")
      await customDialog.getByLabel("Stopped medicine note (Hindi)", { exact: true }).fill("पुरानी गोली बंद करें")
      await customDialog.getByLabel("Stopped medicine note (English)", { exact: true }).fill("Stop old strip")
      await customDialog.getByLabel("Red-flag warning (Hindi)", { exact: true }).fill("चक्कर आएं तो आएं")
      await customDialog.getByLabel("Red-flag warning (English)", { exact: true }).fill("Return if dizzy")
      await customDialog.getByLabel("24/7 Ward Helpline", { exact: true }).fill("1800-000-0108")
      await customDialog.getByRole("button", { name: "Start with this card", exact: true }).click()

      // F3 Prepare audit
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.locator("summary", { hasText: "Ward card details" }).click()
      await expect(page.getByText("After meal", { exact: false }).first()).toBeVisible()
      await expect(page.getByText("Morning on an empty stomach")).toHaveCount(0)
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      const f3Primary = page.getByRole("button", { name: "Start practice", exact: true })
      await assertFrameHealthy(page, 'main[data-frame="F3"]', f3Primary)
      await f3Primary.click()

      // F4 Teach-back audit: fail on khali pet, repair, pass on 1 goli khane ke baad din mein 2 baar
      const speakBtn = page.getByRole("button", { name: "Bolna shuru karein", exact: true })
      await assertFrameHealthy(page, 'main[data-frame="F4"]', speakBtn)
      await speakBtn.click()
      await expect(page.getByText("khali pet subah 1 goli")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByText("Needs repair before moving on")).toBeVisible()
      await page.getByRole("button", { name: "Dobara samjhaayein", exact: true }).click()
      await page.getByRole("button", { name: "Phir se batayein", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("1 goli khane ke baad din mein 2 baar")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      // F5 Scenario audit
      const f5SpeakBtn = page.getByRole("button", { name: "Bolna shuru karein", exact: true })
      await assertFrameHealthy(page, 'main[data-frame="F5"]', f5SpeakBtn)
      await expect(
        page.getByText("अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?")
      ).toBeVisible()
      await f5SpeakBtn.click()
      await expect(page.getByText("khali pet nahi lunga, khana khake lunga")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await page.waitForTimeout(250)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      // F6 Review audit + LAMA gate + seal
      await page.getByRole("radio", { name: "LAMA", exact: true }).click()
      await page
        .getByRole("checkbox", {
          name: "Risks of leaving explained to patient/attendant (NABH LAMA)",
          exact: true,
        })
        .check()
      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      const approveBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
      await assertFrameHealthy(page, 'main[data-frame="F6"]', approveBtn)
      await approveBtn.click()

      // F7 Receipt audit + 1080x1350 PNG download
      const downloadCardBtn = page.getByRole("button", { name: "Download family card", exact: true })
      await assertFrameHealthy(page, 'main[data-frame="F7"]', downloadCardBtn)

      const [pngDownload] = await Promise.all([
        page.waitForEvent("download"),
        downloadCardBtn.click(),
      ])
      const pngPath = testInfo.outputPath(`metformin-lama-${vp.name}.png`)
      await pngDownload.saveAs(pngPath)
      const pngBuf = fs.readFileSync(pngPath)
      expect(pngBuf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      expect(pngBuf.readUInt32BE(16)).toBe(1080)
      expect(pngBuf.readUInt32BE(20)).toBe(1350)

      // Return to F2 -> Saved receipts dialog -> Tools / Exports -> Export Ward Audit (.csv)
      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
      await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
      const receiptsDialog = page.getByRole("dialog")
      await expect(receiptsDialog).toBeVisible()

      await receiptsDialog.locator("summary", { hasText: "Tools / Exports" }).click()
      const [csvDownload] = await Promise.all([
        page.waitForEvent("download"),
        receiptsDialog.getByRole("button", { name: "Export Ward Audit (.csv)", exact: true }).click(),
      ])
      const csvPath = testInfo.outputPath(`ward-audit-${vp.name}.csv`)
      await csvDownload.saveAs(csvPath)
      const csvText = fs.readFileSync(csvPath, "utf8")
      expect(csvText.startsWith("\uFEFF")).toBe(true)
      expect(csvText).toContain("Metformin 500mg")
      expect(csvText).toContain("LAMA")
      expect(csvText).toContain("SHIFT_SUMMARY")
      expect(csvText).not.toContain("undefined")
      expect(csvText).not.toContain("NaN")

      await receiptsDialog.getByRole("button", { name: "Close", exact: true }).click()
      guards.assertClean()
    })
  }

  test("F4 transcript fallback input accepts focus, Devanagari + smart quotes, and parses safely under Wispr/manual workflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const guards = attachStrictNetworkAndConsoleGuards(page)

    await page.addInitScript(createMockAsrInitScript("network-error"), {
      mode: "network-error",
      scripts: [],
    })

    await page.goto("http://localhost:3000/console")
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    const fallbackBox = page.locator("#f4-fallback-transcript")
    await expect(fallbackBox).toBeVisible()
    await expect(fallbackBox).toHaveJSProperty("tagName", "TEXTAREA")
    await expect(fallbackBox).toHaveAttribute("aria-label", /.+/)

    // Native focusable dictation/paste with Unicode Devanagari + curly smart quotes
    await fallbackBox.focus()
    await fallbackBox.fill("“आधी गोली सुबह खाली पेट, डबल डोज़ नहीं लेनी”")
    await page.getByRole("button", { name: "Submit transcript", exact: true }).click()

    // Quoted/reported speech fails closed AMBER conservatively with zero uncaught errors
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await expect(page.getByText("Needs repair before moving on")).toBeVisible()

    guards.assertClean()
  })
})
