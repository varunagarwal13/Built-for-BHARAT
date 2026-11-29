import fs from "node:fs"
import { expect, test } from "@playwright/test"

const VIEWPORTS = [
  { label: "laptop-1366", width: 1366, height: 640 },
  { label: "desktop-1440", width: 1440, height: 900 },
  { label: "mobile-375", width: 375, height: 812 },
] as const

for (const vp of VIEWPORTS) {
  test(`Wispr sandbox, ±3 lens, and 1080×1350 PNG card export at ${vp.label}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.addInitScript(() => {
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })

    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    const failedRequests: string[] = []

    page.on("console", msg => {
      if (msg.type() === "error") consoleErrors.push(msg.text())
    })
    page.on("pageerror", err => pageErrors.push(err.message))
    page.on("requestfailed", req => failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`))
    page.on("response", res => {
      if (res.status() >= 400) {
        failedRequests.push(`${res.status()} ${res.url()}`)
      }
    })

    const assertNoHorizontalOverflow = async () => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth)
    }

    await page.goto("http://localhost:3000/")
    await expect(page.locator('main[data-frame="F1"]')).toHaveAttribute("data-voice-state", "setup")
    await assertNoHorizontalOverflow()

    await page.getByRole("button", { name: "Try a Recorded Request", exact: true }).click()
    await expect(page.locator('main[data-frame="F2"]')).toHaveAttribute("data-voice-state", "setup")

    const sandbox = page.locator('[data-sandbox="wispr-flow"]')
    await expect(sandbox).toBeVisible()
    await expect(sandbox.getByRole("heading", { name: "Dictate with Wispr Flow or test edge cases" })).toBeVisible()
    await expect(sandbox.locator('[data-sandbox-timing="true"]')).toContainText("ms · p1/d1")
    await assertNoHorizontalOverflow()

    // Test Δ3 IN SCOPE pass vs Δ4 STRAY (>±3) flip directly inside sandbox
    await sandbox.getByRole("button", { name: "Distance 3 pass (d=3)", exact: true }).click()
    await expect(sandbox.getByText("GREEN · SCENARIO PASS")).toBeVisible()
    await expect(sandbox.locator('[data-scope-arc-summary="IN_SCOPE_NEGATED"]').first()).toBeVisible()

    await sandbox.getByRole("button", { name: "Distance 4 stray (>±3)", exact: true }).click()
    await expect(sandbox.getByText("AMBER · REPAIR NEEDED")).toBeVisible()
    await expect(sandbox.locator('[data-scope-arc-summary="STRAY_OR_AMBIGUOUS"]').first()).toContainText("Δ4 STRAY (>±3)")

    // Live custom Wispr-style Devanagari + numeral dictation inside textarea
    await sandbox.getByRole("button", { name: "Stage A · Teach-back", exact: true }).click()
    await sandbox.locator("#wispr-sandbox-input").fill("½ गोली सुबह निहार मुँह, डबल डोज़ मत लेना")
    await expect(sandbox.getByText("READY · 3 OF 3 STAGE A")).toBeVisible()
    await expect(sandbox.locator('[data-scope-arc-summary="IN_SCOPE_NEGATED"]').first()).toBeVisible()
    await assertNoHorizontalOverflow()

    // Progress curated evaluator flow cleanly through to F7 receipt
    await page.getByRole("button", { name: "Full teach-back and scenario", exact: true }).click()
    await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await page.getByRole("button", { name: "Start practice", exact: true }).click()

    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_ready")
    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await expect(page.locator('main[data-frame="F4"]')).toHaveAttribute("data-voice-state", "a_review")
    await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
    await page.getByRole("button", { name: "Run sample answer", exact: true }).click()
    await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_review")
    await page.getByRole("button", { name: "Review demo", exact: true }).click()

    await expect(page.locator('main[data-frame="F6"]')).toHaveAttribute("data-voice-state", "nurse_review")
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await page.getByRole("button", { name: "Approve & Seal", exact: true }).click()

    await expect(page.locator('main[data-frame="F7"]')).toHaveAttribute("data-voice-state", "closed")
    await expect(page).toHaveURL(/\/receipt\/[0-9a-f]{32}$/)
    await assertNoHorizontalOverflow()

    // Expand Parser Evidence Strip inside Turn #1 to verify ±3 scope lens on sealed receipt
    await page.locator("summary", { hasText: "Parser Evidence Strip" }).first().click()
    await page.getByRole("button", { name: "60-Word Phonetic + Negation", exact: true }).first().click()
    await expect(page.locator('[data-scope-diagram="active"]').first()).toBeVisible()
    await assertNoHorizontalOverflow()

    // Verify 1080×1350 PNG preview modal + exact dimensions
    await page.getByRole("button", { name: "Preview family card", exact: true }).click()
    const previewImg = page.getByAltText("Bilingual 1080 by 1350 family discharge summary card")
    await expect(previewImg).toBeVisible()
    await expect.poll(async () =>
      previewImg.evaluate(el => {
        const img = el as HTMLImageElement
        return img.complete ? { w: img.naturalWidth, h: img.naturalHeight } : null
      })
    ).toEqual({ w: 1080, h: 1350 })
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click()

    // Verify offline 1-click PNG download & PNG binary header
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download family card", exact: true }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^family-card-[0-9a-f]{32}\.png$/)
    const filePath = await download.path()
    expect(filePath).toBeTruthy()
    const header = fs.readFileSync(filePath!).subarray(0, 8)
    expect(Array.from(header.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    await expect(page.getByText("Downloaded 1080×1350 bilingual WhatsApp PNG card.")).toBeVisible()

    await assertNoHorizontalOverflow()
    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
    expect(failedRequests).toEqual([])
  })
}
