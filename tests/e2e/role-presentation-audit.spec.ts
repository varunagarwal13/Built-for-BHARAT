import { expect, test, type Page } from "@playwright/test"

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
    const selector = 'button, [role="tab"], [role="radio"], summary, input:not([type="file"]):not(.sr-only), textarea, select, a[href]'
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
    `[SURFACE] ${label}: docOverflow=${result.docOverflow}px containerOverflow=${result.containerOverflow}px overlaps=${result.overlapCount} controls=${result.controlCount}`
  )
  return result
}

async function expectMinHeight(locator: ReturnType<Page["locator"]>, label: string, minPx = 44) {
  const box = await locator.boundingBox()
  const h = Math.round((box?.height ?? 0) * 100) / 100
  expect(h, `${label} height`).toBeGreaterThanOrEqual(minPx)
  console.log(`[TARGET>=44px] ${label}: height=${h}px`)
  return h
}

function attachFlakyMicInitScript(_mode: "happy" | "error") {
  return (runMode: "happy" | "error") => {
    const scripts = [
      "ek boond subah shaam, paani se aankh mat dhona",
      "aankh nahi dhoongi, nurse se poochhungi",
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
          if (runMode === "error") {
            const partial = Object.assign([{ transcript: "aadhi goli", confidence: 0.9 }], {
              isFinal: true,
              length: 1,
            })
            const ev = new Event("result") as Event & { resultIndex: number; results: unknown[] }
            ev.resultIndex = 0
            ev.results = [partial]
            this.dispatchEvent(ev)
            const err = new Event("error") as Event & { error: string }
            err.error = "network"
            this.dispatchEvent(err)
            return
          }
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
        }, 40)
      }
      stop() {
        window.setTimeout(() => this.dispatchEvent(new Event("end")), 30)
      }
      abort() {}
    }

    const w = window as unknown as {
      SpeechRecognition?: typeof MockRec
      webkitSpeechRecognition?: typeof MockRec
      speechSynthesis?: SpeechSynthesis
    }
    w.SpeechRecognition = MockRec
    w.webkitSpeechRecognition = MockRec
    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
    }
  }
}

test.describe("4-Viewport Role Isolation, 44px Targets, Modals & Receipt Integrity Gate", () => {
  for (const vp of VIEWPORTS) {
    test(`Full 4-role layout, modal geometry, 44px targets & safety gates at ${vp.name}`, async ({
      page,
    }) => {
      test.setTimeout(60_000)
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(err.message))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachFlakyMicInitScript("happy"), "happy")

      // 1. F1 Home -> Judge 1-click entry + Judge F2..F7 geometry & technical evidence check
      await page.goto("http://localhost:3000/")
      await expect(page.locator('main[data-frame="F1"]')).toHaveAttribute("data-voice-state", "setup")
      await expectMinHeight(page.getByRole("button", { name: "Start teach-back", exact: true }), `F1 primary (${vp.name})`)
      await expectMinHeight(page.getByRole("button", { name: "Try a Recorded Request", exact: true }), `F1 secondary (${vp.name})`)
      await expect(page.getByRole("button", { name: "Export Wispr Flow 60-Word Medical Dictionary", exact: true })).toHaveCount(0)
      await measureSurface(page, `F1 (${vp.name})`)

      // 1 click opens isolated Judge console
      await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await expect(page.getByRole("heading", { name: "Evaluator presets", exact: true })).toBeVisible()
      await measureSurface(page, `F2-Judge (${vp.name})`)

      // Complete Judge preset F3 -> F4 -> F5 -> F6 -> F7
      await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toBeVisible()
      await expect(page.getByRole("heading", { name: /Morning tablet v1/i })).toBeVisible()
      await measureSurface(page, `F3-Judge (${vp.name})`)
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await measureSurface(page, `F4-Judge-ready (${vp.name})`)
      await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
      await measureSurface(page, `F4-Judge-review (${vp.name})`)
      await page.getByRole("button", { name: "Nurse details", exact: true }).click()
      await expect(page.getByRole("dialog")).toBeVisible()
      await expect(page.locator("summary", { hasText: "Parser Evidence Strip" })).toBeVisible()
      await measureSurface(page, `Modal-NurseDetails-Judge (${vp.name})`, "dialog")
      await page.getByRole("button", { name: "Back to practice", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await measureSurface(page, `F5-Judge-ready (${vp.name})`)
      await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await measureSurface(page, `F5-Judge-review (${vp.name})`)
      await page.getByRole("button", { name: "Review demo", exact: true }).click()

      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expect(page.locator("summary", { hasText: "Parser Evidence Strip" }).first()).toBeVisible()
      await measureSurface(page, `F6-Judge (${vp.name})`)
      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
      await expect(page.locator("summary", { hasText: "Tools / Exports" })).toBeVisible()
      await measureSurface(page, `F7-Judge (${vp.name})`)

      // Family card preview modal check
      await page.getByRole("button", { name: "Preview family card", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Family card" })).toBeVisible()
      await measureSurface(page, `Modal-FamilyCard (${vp.name})`, "dialog")
      await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()

      // Verify valid receipt Tools / Exports -> return to Nurse via New rehearsal
      await page.locator("summary", { hasText: "Tools / Exports" }).click()
      await page.getByRole("button", { name: "Verify again", exact: true }).click()
      await expect(page.getByText("Integrity checked", { exact: true }).first()).toBeVisible()
      const receiptUrl = page.url()
      const sealedSessionId = receiptUrl.split("/").pop()!

      // Tamper IndexedDB payload directly -> Verify again fails closed & blocks Family card export
      await page.evaluate(async sid => {
        await new Promise<void>((resolve, reject) => {
          const req = window.indexedDB.open("DischargeTeachBack")
          req.onerror = () => reject(req.error)
          req.onsuccess = () => {
            try {
              const db = req.result
              const tx = db.transaction("sessions", "readwrite")
              const store = tx.objectStore("sessions")
              const getReq = store.get(sid)
              getReq.onerror = () => reject(getReq.error)
              getReq.onsuccess = () => {
                const rec = getReq.result as { payload: { speaker: string } }
                rec.payload.speaker = "Caregiver Co-Verified"
                store.put(rec)
              }
              tx.oncomplete = () => {
                db.close()
                resolve()
              }
              tx.onerror = () => reject(tx.error)
            } catch (e) {
              reject(e)
            }
          }
        })
      }, sealedSessionId)
      await page.reload()
      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
      await expect(page.getByText("Integrity check failed", { exact: true }).first()).toBeVisible()
      await expect(page.getByRole("button", { name: "Download family card", exact: true })).toHaveCount(0)
      await page.locator("summary", { hasText: "Tools / Exports" }).click()
      await page.getByRole("button", { name: "Verify again", exact: true }).click()
      await expect(page.getByText("Integrity check failed", { exact: true }).first()).toBeVisible()

      // 2. Judge -> Nurse Desk (clinical default, NO evaluator tab, check Tools + modals)
      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute("aria-selected", "true")
      await expect(page.getByRole("button", { name: "Evaluator presets", exact: true })).toHaveCount(0)
      await expectMinHeight(page.locator("#f2-nurse-id-demo"), `Nurse ID input (${vp.name})`)
      await measureSurface(page, `F2-Nurse (${vp.name})`)

      // Tools -> Dictionary modal
      await page.locator("summary", { hasText: "Tools" }).click()
      await expectMinHeight(page.locator("summary", { hasText: "Tools" }), `Nurse Tools summary (${vp.name})`)
      await page.getByRole("button", { name: "Export Wispr Flow 60-Word Medical Dictionary", exact: true }).click()
      await expect(page.getByRole("dialog", { name: /Wispr Flow 60-Word Medical Dictionary/i })).toBeVisible()
      await measureSurface(page, `Modal-Dictionary (${vp.name})`, "dialog")
      await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()

      // Saved receipts modal (+ tampering warning visible) + Tools / Exports
      await page.getByRole("button", { name: "Saved receipts", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Saved receipts" })).toBeVisible()
      await expect(page.getByRole("dialog").getByText("Tampered / Unverifiable", { exact: true })).toBeVisible()
      await measureSurface(page, `Modal-SavedReceipts (${vp.name})`, "dialog")
      await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()

      // Unassigned Patient tab guard (patient-only empty state, top tabs stay functional)
      await page.getByRole("tab", { name: "Patient View", exact: true }).click()
      await expect(page.getByRole("heading", { name: "No discharge card assigned yet", exact: true })).toBeVisible()
      await expect(page.getByRole("button", { name: "Open Ward Cases", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Return to Nurse Desk", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Start teach-back", exact: true })).toHaveCount(0)
      await measureSurface(page, `F2-Patient-unassigned (${vp.name})`)
      await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()
      await expect(page.getByRole("tab", { name: "Nurse Desk", exact: true })).toHaveAttribute("aria-selected", "true")

      // Doctor tab -> Doctor Order modal + Create Custom Ward Card modal + 44px checks
      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await expectMinHeight(page.getByRole("tab", { name: "Doctor", exact: true }), `Doctor tab (${vp.name})`)
      await measureSurface(page, `F2-Doctor (${vp.name})`)

      await page.getByRole("button", { name: "Doctor Order (Wispr)", exact: true }).click()
      const docDlg = page.getByRole("dialog", { name: /Doctor Order \(Wispr\)/i })
      await expect(docDlg).toBeVisible()
      await measureSurface(page, `Modal-DoctorOrder-collapsed (${vp.name})`, "dialog")
      await docDlg.getByRole("button", { name: /Card details/i }).click()
      await measureSurface(page, `Modal-DoctorOrder-expanded (${vp.name})`, "dialog")
      await docDlg.getByRole("button", { name: "Cancel", exact: true }).click()

      await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
      const customDlg = page.getByRole("dialog", { name: "Create custom ward card" })
      await expect(customDlg).toBeVisible()
      await expectMinHeight(customDlg.locator("label", { hasText: "Apply custom regimen rules" }), `Apply custom regimen label (${vp.name})`)
      await expectMinHeight(customDlg.locator("label", { hasText: "Show-Me check (AHRQ)" }), `Show-Me card label (${vp.name})`)
      await expect(customDlg.getByText("Discharge safety details", { exact: true })).toBeVisible()
      await measureSurface(page, `Modal-CreateCustomCard (${vp.name})`, "dialog")
      await customDlg.getByRole("button", { name: "Cancel", exact: true }).click()

      // Nurse clinical F4/F5 NurseDetails (clinical recap without Parser Evidence Strip) & F6 Standard/LAMA/Show-Me 44px + ExitDraftDialog + OmitClipDialog
      await page.getByRole("tab", { name: "Nurse Desk", exact: true }).click()
      await page.getByRole("button", { name: "Eye-drop card", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toBeVisible()
      await expect(page.getByRole("heading", { name: "Eye-drop card", exact: true })).toBeVisible()
      await measureSurface(page, `F3-Nurse (${vp.name})`)

      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("ek boond subah shaam, paani se aankh mat dhona")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
      await measureSurface(page, `F4-Nurse-review (${vp.name})`)
      // Clinical NurseDetailsDialog omits Judge-only Parser Evidence Strip
      await page.getByRole("button", { name: "Nurse details", exact: true }).click()
      await expect(page.getByRole("dialog")).toBeVisible()
      await expect(page.locator("summary", { hasText: "Parser Evidence Strip" })).toHaveCount(0)
      await measureSurface(page, `Modal-NurseDetails-Nurse (${vp.name})`, "dialog")
      await page.getByRole("button", { name: "Back to practice", exact: true }).click()

      // Test ExitDraftDialog modal geometry then Keep practicing -> continue to F5 -> F6 Show-Me + F7 Nurse
      await page.getByRole("button", { name: "Choose another card", exact: true }).click()
      await expect(page.getByRole("alertdialog")).toBeVisible()
      await measureSurface(page, `Modal-ExitDraft (${vp.name})`, "dialog")
      await page.getByRole("button", { name: "Keep practicing", exact: true }).click()

      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("aankh nahi dhoongi, nurse se poochhungi")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await measureSurface(page, `F5-Nurse-review (${vp.name})`)
      await page.waitForTimeout(220)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Continue without audio reminder?" })).toBeVisible()
      await measureSurface(page, `Modal-OmitClip (${vp.name})`, "dialog")
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expectMinHeight(page.getByRole("radio", { name: "Standard", exact: true }), `F6 Standard (${vp.name})`)
      await expectMinHeight(page.getByRole("radio", { name: "LAMA", exact: true }), `F6 LAMA (${vp.name})`)
      await expectMinHeight(page.getByRole("radio", { name: "Observed safely", exact: true }), `F6 Show-Me (${vp.name})`)
      await expectMinHeight(page.locator("summary", { hasText: "Ward case details" }), `F6 Ward case details (${vp.name})`)
      await expect(page.locator("summary", { hasText: "Parser Evidence Strip" })).toHaveCount(0)
      await measureSurface(page, `F6-Nurse (${vp.name})`)

      await page.getByRole("radio", { name: "Observed safely", exact: true }).click()
      await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
      await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()
      await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
      await expect(page.locator("summary", { hasText: "Parser Evidence Strip" })).toHaveCount(0)
      await expect(page.locator("summary", { hasText: "Tools / Exports" })).toBeVisible()
      await measureSurface(page, `F7-Nurse (${vp.name})`)
      await page.getByRole("button", { name: "New rehearsal", exact: true }).click()

      // 3. WardCases modal + Patient flow (F2 -> F3 -> F4 -> F5 -> F6 handback -> Takeover)
      await page.getByRole("button", { name: "Ward Cases (3)", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Ward Cases (Demo)" })).toBeVisible()
      await measureSurface(page, `Modal-WardCases (${vp.name})`, "dialog")
      await page
        .getByRole("dialog")
        .locator("li", { hasText: "Morning tablet" })
        .getByRole("button", { name: "Hand to Patient", exact: true })
        .click()

      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await measureSurface(page, `F2-Patient-assigned (${vp.name})`)
      await page.getByRole("button", { name: "Start teach-back", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toBeVisible()
      await measureSurface(page, `F3-Patient (${vp.name})`)
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
      await expect(page.getByRole("button", { name: "Home", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await measureSurface(page, `F4-Patient (${vp.name})`)
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("aadhi goli subah khali pet, double dose nahi leni")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByRole("button", { name: "Nurse details", exact: true })).toHaveCount(0)
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await measureSurface(page, `F5-Patient (${vp.name})`)
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("abhi nahi loongi, nurse se poochhungi")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByRole("button", { name: "Nurse details", exact: true })).toHaveCount(0)
      await page.waitForTimeout(220)
      await page.getByRole("button", { name: "Prepare reminder", exact: true }).click()
      await page.getByRole("button", { name: "Continue without clip", exact: true }).click()
      await page.getByRole("button", { name: "Decline recording", exact: true }).click()

      // F6 Patient hand-back blocks reviewer controls until explicit Clinician Exit takeover
      await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Approve & Seal", exact: true })).toHaveCount(0)
      await expect(page.getByRole("checkbox")).toHaveCount(0)
      await measureSurface(page, `F6-Patient-handback (${vp.name})`)

      await page.getByRole("button", { name: "Clinician Exit", exact: true }).click()
      await expect(page.getByRole("heading", { name: "Review before sealing", exact: true })).toBeFocused()
      await expect(page.getByRole("button", { name: "Approve & Seal", exact: true })).toBeVisible()
      await measureSurface(page, `F6-Patient-takenover (${vp.name})`)

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })

    test(`Patient speech-unavailable and F4/F5 speech-failure isolation at ${vp.name}`, async ({ page }) => {
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(err.message))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(attachFlakyMicInitScript("error"), "error")

      // Patient F3 unavailable browser speech copy
      await page.goto("http://localhost:3000/console")
      await page.getByRole("button", { name: "Ward Cases (3)", exact: true }).click()
      await page
        .getByRole("dialog")
        .locator("li", { hasText: "Morning tablet" })
        .getByRole("button", { name: "Hand to Patient", exact: true })
        .click()
      await page.getByRole("button", { name: "Start teach-back", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toBeVisible()
      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      // F4 speech failure keeps Patient isolated (no Choose another card, Home, Use evaluator; single Nurse help)
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.locator("#f4-fallback-transcript")).toBeVisible({ timeout: 5000 })
      await expect(page.getByRole("button", { name: "Use evaluator", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Home", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Nurse help", exact: true })).toHaveCount(1)
      await measureSurface(page, `F4-Patient-error (${vp.name})`)

      await page.locator("#f4-fallback-transcript").fill("aadhi goli subah khali pet, double dose nahi leni")
      await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      // F5 speech failure keeps Patient isolated too and recovers via Submit transcript
      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.locator("#f5-fallback-transcript")).toBeVisible({ timeout: 5000 })
      await expect(page.getByRole("button", { name: "Use evaluator", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Choose another card", exact: true })).toHaveCount(0)
      await expect(page.getByRole("button", { name: "Nurse help", exact: true })).toHaveCount(1)
      await measureSurface(page, `F5-Patient-error (${vp.name})`)

      await page.locator("#f5-fallback-transcript").fill("abhi nahi loongi, nurse se poochhungi")
      await page.getByRole("button", { name: "Submit transcript", exact: true }).click()
      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
      await expect(page.getByRole("button", { name: "Prepare reminder", exact: true })).toBeVisible()

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })
  }

  test("F3 displays nurse/patient speech-unavailable copy cleanly when Web Speech is missing", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>
      delete w.SpeechRecognition
      delete w.webkitSpeechRecognition
    })
    await page.goto("http://localhost:3000/console")
    await page.getByRole("button", { name: "Morning tablet", exact: true }).click()
    await expect(
      page.getByText("Speech is unavailable in this browser. Ask the nurse to help.", { exact: true })
    ).toBeVisible()
  })
})
