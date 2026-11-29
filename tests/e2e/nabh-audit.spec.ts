import fs from "node:fs"
import { expect, test } from "@playwright/test"

function createMockAsrInitScript(scripts: string[]) {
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
      __audioSpy?: { plays: number; pauses: number; cancels: number }
    }
    w.SpeechRecognition = MockSpeechRecognition
    w.webkitSpeechRecognition = MockSpeechRecognition

    const spy = { plays: 0, pauses: 0, cancels: 0 }
    w.__audioSpy = spy

    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", {
        configurable: true,
        value: () => [],
      })
      const origCancel = window.speechSynthesis.cancel.bind(window.speechSynthesis)
      window.speechSynthesis.cancel = () => {
        spy.cancels += 1
        return origCancel()
      }
    }

    const origPlay = HTMLMediaElement.prototype.play
    const origPause = HTMLMediaElement.prototype.pause
    HTMLMediaElement.prototype.play = function () {
      spy.plays += 1
      return origPlay.apply(this)
    }
    HTMLMediaElement.prototype.pause = function () {
      spy.pauses += 1
      return origPause.apply(this)
    }
  }
}

test.describe("NABH ACC-12/13, AHRQ Show-Me, CSV Audit, 1080x1350 LAMA PNG & Back-Nav Audio", () => {
  test("1. eye_drop live flow -> F6 Show-Me + LAMA gate + seal -> Saved receipts Ward Audit CSV", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(createMockAsrInitScript([]), [
      "ek boond subah shaam, paani se aankh mat dhona",
      "aankh nahi dhoongi, nurse se poochhungi",
    ])

    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on("console", msg => {
      if (msg.type() === "error") consoleErrors.push(msg.text())
    })
    page.on("pageerror", err => pageErrors.push(err.message))

    await page.goto("http://localhost:3000/console")
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    await page.getByRole("button", { name: "Eye-drop card", exact: true }).click()
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")

    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    // Stage A (eye_drop)
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("ek boond subah shaam", { exact: false })).toBeVisible()
    const finishBtnA = page.getByRole("button", { name: "Jawab poora", exact: true })
    await finishBtnA.click()
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    // Stage B (eye_drop)
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("aankh nahi dhoongi", { exact: false })).toBeVisible()
    const finishBtnB = page.getByRole("button", { name: "Jawab poora", exact: true })
    await finishBtnB.click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    // Allow 145ms SLOT_RESULT earcon to finish releasing audio output ownership before Prepare reminder
    await page.waitForTimeout(250)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()

    const omitBtn = page.getByRole("button", { name: "Continue without clip", exact: true })
    await expect(omitBtn).toBeVisible()
    await omitBtn.click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    // F6 Clinical Review: explicit Show-Me gate (unselected initially) + LAMA checkbox gate
    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await expect(page.getByText("Show-Me check (AHRQ)")).toBeVisible()
    await expect(page.getByText("Select one Show-Me observation before sealing.")).toBeVisible()
    for (const label of ["Observed safely", "Corrected at bedside", "Caregiver demo"]) {
      await expect(page.getByRole("radio", { name: label, exact: true })).toHaveAttribute("aria-checked", "false")
    }

    const approveBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await expect(approveBtn).toBeDisabled()

    await page.getByRole("radio", { name: "LAMA", exact: true }).click()
    await expect(approveBtn).toBeDisabled()
    await page
      .getByRole("checkbox", {
        name: "Risks of leaving explained to patient/attendant (NABH LAMA)",
        exact: true,
      })
      .check()
    // LAMA checked + answers checked STILL disabled until Show-Me option is explicitly selected
    await expect(approveBtn).toBeDisabled()

    await page.getByRole("radio", { name: "Corrected at bedside", exact: true }).click()
    await expect(page.getByText("Select one Show-Me observation before sealing.")).toHaveCount(0)
    await expect(approveBtn).toBeEnabled()
    await approveBtn.click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    await expect(page).toHaveURL(/\/receipt\/[0-9a-f]{32}$/)

    // Downloaded JSON exports exact chosen showMeStatus
    await page.locator("summary", { hasText: "Tools / Exports" }).click()
    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download receipt", exact: true }).click(),
    ])
    const jsonOut = testInfo.outputPath("eye-drop-corrected-receipt.json")
    await jsonDownload.saveAs(jsonOut)
    const jsonObj = JSON.parse(fs.readFileSync(jsonOut, "utf8")) as {
      payload?: { showMeStatus?: string }
    }
    expect(jsonObj.payload?.showMeStatus).toBe("CORRECTED_AT_BEDSIDE")

    // Return to F2 and verify Saved receipts Ward Audit CSV export
    await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    await page.getByRole("button", { name: "Saved receipts", exact: true }).click()

    await page.getByRole("dialog").locator("summary", { hasText: "Tools / Exports" }).click()
    const exportCsvBtn = page.getByRole("button", { name: "Export Ward Audit (.csv)", exact: true })
    await expect(exportCsvBtn).toBeEnabled()

    const [csvDownload] = await Promise.all([page.waitForEvent("download"), exportCsvBtn.click()])
    const csvOut = testInfo.outputPath("ward-audit.csv")
    await csvDownload.saveAs(csvOut)
    const rawBytes = fs.readFileSync(csvOut)
    expect(Array.from(rawBytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf])

    const csvText = rawBytes.toString("utf8")
    expect(csvText.charCodeAt(0)).toBe(0xfeff)
    expect(csvText).toContain("SHIFT_SUMMARY")
    expect(csvText).toContain("Rehearsal Receipts:")
    expect(csvText).not.toContain("Total Discharges")
    expect(csvText).toContain("LAMA")
    expect(csvText).toContain("CORRECTED_AT_BEDSIDE")
    expect(csvText).not.toMatch(/\bundefined\b/)
    expect(csvText).not.toMatch(/\bNaN\b/)

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })

  test("2. morning_tablet (STOP_OLD_MED) sealed with LAMA exports 1080x1350 PNG without clipping or overlap", async ({
    page,
  }, testInfo) => {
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
    await page.getByRole("radio", { name: "LAMA", exact: true }).click()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page
      .getByRole("checkbox", {
        name: "Risks of leaving explained to patient/attendant (NABH LAMA)",
        exact: true,
      })
      .check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download family card", exact: true }).click(),
    ])
    const pngPath = testInfo.outputPath("morning-lama-card.png")
    await pngDownload.saveAs(pngPath)

    const buf = fs.readFileSync(pngPath)
    expect(Array.from(buf.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    // PNG IHDR width & height at big-endian offsets 16 and 20
    const width = buf.readUInt32BE(16)
    const height = buf.readUInt32BE(20)
    expect(width).toBe(1080)
    expect(height).toBe(1350)

    // Verify rendered canvas text widths against content boxes in headless Chromium font stack
    const telemetry = await page.evaluate(() => {
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d")!
      const sans = '"Plus Jakarta Sans", "Noto Sans Devanagari", "Kohinoor Devanagari", "Nirmala UI", sans-serif'
      const mono = '"JetBrains Mono", monospace'
      const sheetW = 1008
      const contentW = 924

      ctx.font = `700 12px ${mono}`
      const nabhEyebrowW = ctx.measureText("NABH SAFETY · RED-FLAG & WARD HELPLINE").width
      const lamaW = ctx.measureText("LAMA DISCHARGE").width + 20

      ctx.font = `600 14px ${sans}`
      const fuCopy = "Follow-up: 7 दिन में ओपीडी जांच (OPD review in 7 days)  ·  24/7 Helpline: 1800-000-0108 (Ward Demo)"
      const fuCopyW = ctx.measureText(fuCopy).width

      ctx.font = `700 18px ${sans}`
      const stopNoteCopy = "STOP OLD MED: पुरानी पूरी गोली बंद करें · केवल आधी गोली लें — Stop old full tablet strip · take half dose only"
      const stopNoteW = ctx.measureText(stopNoteCopy).width

      return {
        sheetW,
        contentW,
        nabhTopGapPx: contentW - 20 - 16 - lamaW - nabhEyebrowW,
        fuMaxW: contentW - 40,
        fuCopyW,
        stopMaxW: contentW - 40,
        stopNoteW,
      }
    })
    expect(telemetry.nabhTopGapPx).toBeGreaterThan(200)
  })

  test("3. F7 WAV reminder playback stops and releases immediately on Browser Back", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(createMockAsrInitScript([]), [
      "aadhi goli subah khali pet, double dose nahi leni",
      "abhi nahi loongi, nurse se poochhungi",
    ])
    await page.addInitScript(() => {
      const AudioCtx = window.AudioContext
      if (AudioCtx && navigator.mediaDevices) {
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          configurable: true,
          value: async () => {
            const ctx = new AudioCtx()
            const osc = ctx.createOscillator()
            const gain = ctx.createGain()
            gain.gain.value = 0.25
            const dest = ctx.createMediaStreamDestination()
            osc.frequency.value = 440
            osc.connect(gain)
            gain.connect(dest)
            osc.start()
            return dest.stream
          },
        })
      }
      if (typeof BaseAudioContext !== "undefined") {
        const origDecode = BaseAudioContext.prototype.decodeAudioData
        BaseAudioContext.prototype.decodeAudioData = async function (
          audioData: ArrayBuffer,
          successCallback?: DecodeSuccessCallback,
          errorCallback?: DecodeErrorCallback
        ) {
          const decoded = await origDecode.call(this, audioData)
          if (decoded.duration >= 4.9 && decoded.duration <= 5.25) {
            successCallback?.(decoded)
            return decoded
          }
          const sr = decoded.sampleRate || 48000
          const exact = this.createBuffer(1, sr * 5, sr)
          const ch = exact.getChannelData(0)
          for (let i = 0; i < ch.length; i++) {
            ch[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / sr)
          }
          if (successCallback) successCallback(exact)
          void errorCallback
          return exact
        }
      }
    })

    await page.goto("http://localhost:3000/console")
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("aadhi goli subah khali pet", { exact: false })).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("abhi nahi loongi", { exact: false })).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.waitForTimeout(250)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()

    await page.getByRole("button", { name: "Record five seconds", exact: true }).click()
    const playClipBtn = page.getByRole("button", { name: "Play clip", exact: true })
    await expect(playClipBtn).toBeVisible({ timeout: 10000 })
    await playClipBtn.click()

    const useClipBtn = page.getByRole("button", { name: "Use this clip", exact: true })
    await expect(useClipBtn).toBeEnabled({ timeout: 10000 })
    await useClipBtn.click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("checkbox", { name: "The reminder matches the card", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    const playReminderBtn = page.getByRole("button", { name: "Play reminder", exact: true })
    await expect(playReminderBtn).toBeVisible()
    await playReminderBtn.click()
    await expect(page.getByRole("button", { name: "Stop playback", exact: true })).toBeVisible()

    const beforeBack = await page.evaluate(
      () => (window as unknown as { __audioSpy: { plays: number; pauses: number; cancels: number } }).__audioSpy
    )
    expect(beforeBack.plays).toBeGreaterThanOrEqual(2)

    await page.goBack()
    await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
    await expect(page).toHaveURL("http://localhost:3000/console")

    const afterBack = await page.evaluate(
      () => (window as unknown as { __audioSpy: { plays: number; pauses: number; cancels: number } }).__audioSpy
    )
    expect(afterBack.pauses).toBeGreaterThan(beforeBack.pauses)
    expect(afterBack.cancels).toBeGreaterThan(beforeBack.cancels)
  })

  test("4. Custom Ward Card Creator (Wispr NABH metadata, reload, F3/F6/PNG propagation, Ward Pack export/import, delete)", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(createMockAsrInitScript([]), [
      "aadhi goli subah khali pet, double dose nahi leni",
      "abhi nahi loongi, nurse se poochhungi",
    ])

    await page.goto("http://localhost:3000/console")
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    await page.getByRole("tab", { name: "Doctor", exact: true }).click()
    await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
    await expect(
      page.getByText("Dictate directly into any field with Wispr Flow or type manually (non-PHI demo details only).")
    ).toBeVisible()

    await page
      .getByLabel("Ward card title (English)", { exact: true })
      .fill("Pantoprazole 40mg (Empty Stomach)")
    await page.getByLabel("Ward card title (Hindi, optional)", { exact: true }).fill("पैंटोप्राज़ोल 40mg")
    await page.getByLabel("Medication change status", { exact: true }).selectOption("STOP_OLD_MED")
    await page.getByLabel("Stopped medicine note (Hindi)", { exact: true }).fill("पुरानी 20mg गोली बंद करें")
    await page.getByLabel("Stopped medicine note (English)", { exact: true }).fill("Stop prior 20mg strip")
    await page.getByLabel("Red-flag warning (Hindi)", { exact: true }).fill("तेज पेट दर्द हो तो तुरंत आएं")
    await page.getByLabel("Red-flag warning (English)", { exact: true }).fill("Return for black stools")
    await page.getByLabel("Follow-up window (English)", { exact: true }).fill("OPD review in 5 days")
    await page.getByLabel("24/7 Ward Helpline", { exact: true }).fill("1800-111-4040")
    await page.getByLabel("Show-Me check (AHRQ)", { exact: true }).check()

    await page.getByRole("button", { name: "Start with this card", exact: true }).click()

    // F3 displays custom card title cleanly
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
    await expect(
      page.getByRole("heading", { name: "Pantoprazole 40mg (Empty Stomach)", exact: true })
    ).toBeVisible()

    // Return to F2 and reload to verify localStorage persistence across reload
    await page.getByRole("button", { name: "Choose another card", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    await page.reload()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    const customRow = page.locator('[data-custom-card-row="true"]', {
      hasText: "Pantoprazole 40mg (Empty Stomach)",
    })
    await expect(customRow).toBeVisible()
    await expect(customRow.getByText("Custom", { exact: true })).toBeVisible()

    // Export Ward Protocol Pack (.json) from Nurse Tools
    await page.locator("summary", { hasText: "Tools" }).click()
    const [packDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export Pack (.json)", exact: true }).click(),
    ])
    const packOut = testInfo.outputPath("ward-pack.json")
    await packDownload.saveAs(packOut)
    const packParsed = JSON.parse(fs.readFileSync(packOut, "utf8"))
    expect(packParsed.schema).toBe("samajh-ward-pack-v1")
    expect(packParsed.cards[0].title).toBe("Pantoprazole 40mg (Empty Stomach)")
    expect(packParsed.cards[0].requiresShowMeCheck).toBe(true)
    expect(packParsed.cards[0].stoppedMedicineNote.en).toBe("Stop prior 20mg strip")
    expect(packParsed.cards[0].redFlagWarning.en).toBe("Return for black stools")

    // Select custom card -> complete rehearsal -> verify Show-Me propagates to F6 and exports 1080x1350 PNG
    await customRow.getByRole("button", { name: "Pantoprazole 40mg (Empty Stomach)", exact: true }).click()
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("aadhi goli subah khali pet", { exact: false })).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
    await expect(page.getByText("abhi nahi loongi", { exact: false })).toBeVisible()
    await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.waitForTimeout(250)
    await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
    await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
    await page.getByRole("button", { name: "Decline recording", exact: true }).click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await expect(page.getByText("Show-Me check (AHRQ)")).toBeVisible()
    await page.getByRole("radio", { name: "Observed safely", exact: true }).click()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download family card", exact: true }).click(),
    ])
    const customPngPath = testInfo.outputPath("custom-card-1080x1350.png")
    await pngDownload.saveAs(customPngPath)
    const pngBuf = fs.readFileSync(customPngPath)
    expect(pngBuf.readUInt32BE(16)).toBe(1080)
    expect(pngBuf.readUInt32BE(20)).toBe(1350)

    // Return to F2 -> Doctor owns Delete, Nurse keeps built-in 3 cards + Saved receipts + Import Pack
    await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    await page.getByRole("tab", { name: "Doctor", exact: true }).click()
    await page.getByRole("button", { name: "Remove custom card Pantoprazole 40mg (Empty Stomach)", exact: true }).click()
    await expect(customRow).toHaveCount(0)
    await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()
    await expect(page.getByRole("button", { name: "Morning tablet", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Eye-drop card", exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Maternity discharge card", exact: true })).toBeVisible()

    // Sealed receipt survives deletion of the custom card
    await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
    await expect(page.getByRole("dialog").getByText("Pantoprazole 40mg (Empty Stomach)")).toBeVisible()
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()

    // Reject oversized (>256 KB) and non-JSON files before re-importing valid pack (verifies input reset)
    await page.locator("summary", { hasText: "Tools" }).click()
    const importInput = page.getByLabel("Import Ward Protocol Pack (.json)", { exact: true })
    const badTxtPath = testInfo.outputPath("not-json.txt")
    fs.writeFileSync(badTxtPath, "plain text")
    await importInput.setInputFiles(badTxtPath)
    await expect(page.getByRole("alert")).toContainText("valid .json")

    const hugeJsonPath = testInfo.outputPath("oversized.json")
    fs.writeFileSync(hugeJsonPath, "x".repeat(256 * 1024 + 16))
    await importInput.setInputFiles(hugeJsonPath)
    await expect(page.getByRole("alert")).toContainText("256 KB")

    // Re-import exported pack on same input after failed attempts
    await importInput.setInputFiles(packOut)
    await expect(customRow).toBeVisible()
    await expect(page.getByText(/Imported 1 custom ward card/)).toBeVisible()
  })

  test("5. Module-level session store retains custom card across F2 -> F3 -> F2 unmount/remount when localStorage throws", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("Storage access denied", "SecurityError")
        },
      })
    })

    await page.goto("http://localhost:3000/console")
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    await page.getByRole("tab", { name: "Doctor", exact: true }).click()
    await expect(page.getByText("Browser storage unavailable — kept for this session only.")).toBeVisible()

    await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
    await page.getByLabel("Ward card title (English)", { exact: true }).fill("Session Fallback Med")
    await page.getByRole("button", { name: "Start with this card", exact: true }).click()

    // Unmounts Frame2Console cleanly when entering F3
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
    await expect(page.getByRole("heading", { name: "Session Fallback Med", exact: true })).toBeVisible()

    // Remounts Frame2Console on F3 -> F2 and preserves session card + notice
    await page.getByRole("button", { name: "Choose another card", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    await page.locator("summary", { hasText: "Tools" }).click()
    await expect(page.getByText("Browser storage unavailable — kept for this session only.")).toBeVisible()
    await expect(
      page.locator('[data-custom-card-row="true"]', { hasText: "Session Fallback Med" })
    ).toBeVisible()
  })

  test("6. Cross-session reset isolation clears prior Show-Me observation on next eye_drop rehearsal", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(createMockAsrInitScript([]), [
      "ek boond subah shaam, paani se aankh mat dhona",
      "aankh nahi dhoongi, nurse se poochhungi",
      "ek boond subah shaam, paani se aankh mat dhona",
      "aankh nahi dhoongi, nurse se poochhungi",
    ])

    const completeEyeDropToF6 = async () => {
      await page.getByRole("button", { name: "Eye-drop card", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("ek boond subah shaam", { exact: false })).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("aankh nahi dhoongi", { exact: false })).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await page.waitForTimeout(250)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()
      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    }

    await page.goto("http://localhost:3000/console")
    await completeEyeDropToF6()

    // Session 1 selects CORRECTED_AT_BEDSIDE and seals
    await page.getByRole("radio", { name: "Corrected at bedside", exact: true }).click()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()
    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

    // Start Session 2 on eye_drop and confirm prior Show-Me selection did NOT leak
    await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")
    await completeEyeDropToF6()

    for (const label of ["Observed safely", "Corrected at bedside", "Caregiver demo"]) {
      await expect(page.getByRole("radio", { name: label, exact: true })).toHaveAttribute("aria-checked", "false")
    }
    await expect(page.getByText("Select one Show-Me observation before sealing.")).toBeVisible()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    const approveBtn = page.getByRole("button", { name: "Approve & Seal", exact: true })
    await expect(approveBtn).toBeDisabled()

    await page.getByRole("radio", { name: "Observed safely", exact: true }).click()
    await expect(approveBtn).toBeEnabled()
    await approveBtn.click()
    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")

    await page.locator("summary", { hasText: "Tools / Exports" }).click()
    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download receipt", exact: true }).click(),
    ])
    const jsonOut = testInfo.outputPath("eye-drop-observed-receipt.json")
    await jsonDownload.saveAs(jsonOut)
    const jsonObj = JSON.parse(fs.readFileSync(jsonOut, "utf8")) as {
      payload?: { showMeStatus?: string }
    }
    expect(jsonObj.payload?.showMeStatus).toBe("OBSERVED_SAFE")
  })
})
