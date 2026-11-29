import { expect, test } from "@playwright/test"

for (const width of [375, 1440]) {
  test("keyless evaluator through all frames at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      if ("speechSynthesis" in window) {
        Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [] })
      }
    })
    const button = (name: string) => page.getByRole("button", { name, exact: true })
    const frame = async (id: string, state: string) => {
      const main = page.locator('main[data-frame="' + id + '"]')
      await expect(main).toHaveAttribute("data-voice-state", state)
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )).toBe(true)
    }
    await page.goto("http://localhost:3000/")
    await frame("F1", "setup")
    await button("Try a Recorded Request").click()
    await frame("F2", "setup")
    await button("Full teach-back and scenario").click()
    await frame("F3", "setup")
    await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
    await button("Start practice").click()
    await frame("F4", "a_ready")
    await button("Run sample answer").click()
    await frame("F4", "a_review")
    await button("Agla sawaal").click()
    await frame("F5", "b_ready")
    await expect(button("Review demo")).toHaveCount(0)
    await button("Run sample answer").click()
    await frame("F5", "b_review")
    await button("Review demo").click()
    await frame("F6", "nurse_review")
    await expect(button("Approve & Seal")).toBeDisabled()
    await page.getByRole("checkbox", { name: "I checked the answers", exact: true }).check()
    await expect(page).toHaveURL(/\/review$/)
    await button("Approve & Seal").click()
    await frame("F7", "closed")
    await expect(page).toHaveURL(/\/receipt\/[0-9a-f]{32}$/)
    await expect(page.getByText("Scripted demo", { exact: true }).first()).toBeVisible()
    await page.locator("summary", { hasText: "Tools / Exports" }).click()
    await expect(button("Download WAV")).toHaveCount(0)
    await button("Verify again").click()
    await expect(page.getByText("Integrity checked", { exact: true }).first()).toBeVisible()
    await page.reload()
    await frame("F7", "closed")
    await button("New rehearsal").click()
    await frame("F2", "setup")
  })
}
