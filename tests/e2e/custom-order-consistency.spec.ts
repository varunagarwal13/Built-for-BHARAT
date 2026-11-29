import fs from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-375", width: 375, height: 812 },
] as const

const CANONICAL_MATERNITY_ORDER =
  "Ek goli raat ko khane ke baad. Label saaf nahi ho toh nurse se poochhna."
const MISMATCHED_ORDER = "Ek goli subah khane ke baad aur ek shaam ko."

function createMockAsrInitScript() {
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
    }
    w.SpeechRecognition = MockSpeechRecognition
    w.webkitSpeechRecognition = MockSpeechRecognition
  }
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  )
  expect(overflow).toBe(false)
}

for (const vp of VIEWPORTS) {
  test.describe(`Custom Card Instruction Consistency (${vp.name})`, () => {
    test("rejects mismatched custom instruction, recovers only order via Use protocol wording, and aligns F3", async ({
      page,
    }) => {
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(String(err)))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto("http://localhost:3000/console")
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await assertNoHorizontalOverflow(page)

      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
      const dialog = page.getByRole("dialog")
      await expect(dialog).toBeVisible()

      await dialog.getByRole("radio", { name: /Night after-food tablet/i }).click()
      await page.locator("#custom-card-title").fill("Evening Strip Demo")
      await page.locator("#custom-card-order").fill(MISMATCHED_ORDER)

      await dialog.getByRole("button", { name: "Start with this card", exact: true }).click()

      // Must reject mismatch, keep dialog open, focus order input, and persist nothing
      await expect(dialog).toBeVisible()
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await expect(page.locator("#custom-card-order")).toBeFocused()
      await expect(
        dialog.getByText("This instruction differs from the selected rehearsal protocol.", {
          exact: true,
        })
      ).toBeVisible()
      const fixBtn = dialog.getByRole("button", { name: "Use protocol wording", exact: true })
      await expect(fixBtn).toBeVisible()
      await assertNoHorizontalOverflow(page)

      const storedAfterReject = await page.evaluate(() => ({
        customCardsRaw: window.localStorage.getItem("samajh_custom_cards_v1"),
      }))
      expect(storedAfterReject.customCardsRaw).toBeNull()
      await expect(page.locator('[data-custom-card-row="true"]')).toHaveCount(0)

      // Recovery button replaces ONLY order and leaves user to click Start explicitly
      await fixBtn.click()
      await expect(dialog).toBeVisible()
      await expect(page.locator("#custom-card-title")).toHaveValue("Evening Strip Demo")
      await expect(page.locator("#custom-card-order")).toHaveValue(CANONICAL_MATERNITY_ORDER)
      await expect(page.locator("#custom-card-order")).toBeFocused()
      await expect(
        dialog.getByText("This instruction differs from the selected rehearsal protocol.", {
          exact: true,
        })
      ).toHaveCount(0)

      // Explicit start now succeeds and reaches F3 with matching instruction and checklist
      await dialog.getByRole("button", { name: "Start with this card", exact: true }).click()
      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(
        page.getByRole("heading", { name: "Evening Strip Demo", exact: true })
      ).toBeVisible()
      await expect(page.getByText(CANONICAL_MATERNITY_ORDER, { exact: true })).toBeVisible()
      await page.locator("summary", { hasText: "Ward card details" }).click()
      await expect(page.getByText("One sample tablet", { exact: true })).toBeVisible()
      await expect(page.getByText("Night after food", { exact: true })).toBeVisible()
      await assertNoHorizontalOverflow(page)

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })

    test("blocks imported legacy mismatched Ward Pack cards across reload while keeping inspection and export", async ({
      page,
    }) => {
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(String(err)))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto("http://localhost:3000/console")
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      await page.locator("summary", { hasText: "Tools" }).click()

      const legacyPack = {
        schema: "samajh-ward-pack-v1",
        exportedAt: "2026-11-29T09:00:00.000Z",
        cards: [
          {
            id: "legacy-mismatch-1",
            templateId: "maternity_label",
            title: "Legacy Mismatched Card",
            order: MISMATCHED_ORDER,
          },
          {
            id: "legacy-valid-1",
            templateId: "morning_tablet",
            title: "Legacy Valid Card",
            order: "Aadhi goli subah khali pet. Double dose nahi leni.",
          },
        ],
      }

      const fileInput = page.locator('input[aria-label="Import Ward Protocol Pack (.json)"]')
      await fileInput.setInputFiles({
        name: "legacy-ward-pack.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(legacyPack), "utf8"),
      })

      const rows = page.locator('[data-custom-card-row="true"]')
      await expect(rows).toHaveCount(2)

      const mismatchedRow = rows.filter({ hasText: "Legacy Mismatched Card" })
      await expect(mismatchedRow.getByText(MISMATCHED_ORDER, { exact: true })).toBeVisible()
      await expect(
        mismatchedRow.getByText("Scored rehearsal unavailable", { exact: true })
      ).toBeVisible()
      const blockedStartBtn = mismatchedRow.getByRole("button", {
        name: "Legacy Mismatched Card",
        exact: true,
      })
      await expect(blockedStartBtn).toBeDisabled()
      await assertNoHorizontalOverflow(page)

      // Reload persists the exact block without silently rewriting or deleting the card
      await page.reload()
      await expect(page.locator('main[data-frame="F2"]')).toBeVisible()
      const rowsAfterReload = page.locator('[data-custom-card-row="true"]')
      await expect(rowsAfterReload).toHaveCount(2)
      const reloadedMismatchRow = rowsAfterReload.filter({ hasText: "Legacy Mismatched Card" })
      await expect(
        reloadedMismatchRow.getByText("Scored rehearsal unavailable", { exact: true })
      ).toBeVisible()
      await expect(
        reloadedMismatchRow.getByRole("button", { name: "Legacy Mismatched Card", exact: true })
      ).toBeDisabled()

      // Export Pack (.json) remains available and keeps original non-rewritten wording
      await page.locator("summary", { hasText: "Tools" }).click()
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: /Export Pack \(\.json\)/i }).click(),
      ])
      const downloadPath = await download.path()
      expect(downloadPath).toBeTruthy()
      const exportedRaw = await fs.readFile(downloadPath!, "utf8")
      const exportedJson = JSON.parse(exportedRaw) as {
        schema: string
        cards: Array<{ title: string; order: string }>
      }
      expect(exportedJson.schema).toBe("samajh-ward-pack-v1")
      expect(
        exportedJson.cards.find(c => c.title === "Legacy Mismatched Card")?.order
      ).toBe(MISMATCHED_ORDER)

      // Unaffected valid card remains runnable
      await rowsAfterReload
        .filter({ hasText: "Legacy Valid Card" })
        .getByRole("button", { name: "Legacy Valid Card", exact: true })
        .click()
      await expect(page.locator('main[data-frame="F3"]')).toBeVisible()
      await expect(page.getByRole("heading", { name: "Legacy Valid Card", exact: true })).toBeVisible()

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })

    test("runs canonical structured AFTER_FOOD 1 tablet 2x/day card cleanly with aligned F3 checklist and F5 prompt", async ({
      page,
    }) => {
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(String(err)))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(createMockAsrInitScript(), [
        "1 goli khane ke baad din mein 2 baar",
      ])
      await page.goto("http://localhost:3000/console")

      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
      await page.getByLabel("Route", { exact: true }).selectOption("TABLET")
      await page.getByLabel("Timing", { exact: true }).selectOption("AFTER_FOOD")
      await page.getByLabel("Frequency", { exact: true }).selectOption("2")
      await page.getByLabel("Dose", { exact: true }).selectOption("1")
      await page.locator("#custom-card-title").fill("Structured PC Tablet")
      await expect(page.locator("#custom-card-order")).toHaveValue(
        "Ek goli khane ke baad din mein 2 baar. Double dose nahi leni."
      )
      await page.getByRole("button", { name: "Start with this card", exact: true }).click()

      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await expect(
        page.getByText("Ek goli khane ke baad din mein 2 baar. Double dose nahi leni.", {
          exact: true,
        })
      ).toBeVisible()
      await page.locator("summary", { hasText: "Ward card details" }).click()
      await expect(
        page.getByText("1 tablet · After meal (PC) · 2× daily", { exact: true })
      ).toBeVisible()
      await expect(
        page.getByText("After meal (PC) · No extra or double dose", { exact: true })
      ).toBeVisible()
      await assertNoHorizontalOverflow(page)

      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(page.getByText("1 goli khane ke baad din mein 2 baar")).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await expect(
        page.getByText("अगर सुबह नाश्ता नहीं किया / पेट खाली है, क्या अभी गोली खा लेंगे?")
      ).toBeVisible()
      await assertNoHorizontalOverflow(page)

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })

    test("runs canonical BEDTIME structured card cleanly and keeps existing missed-dose Stage B prompt", async ({
      page,
    }) => {
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      page.on("console", msg => {
        if (msg.type() === "error") consoleErrors.push(msg.text())
      })
      page.on("pageerror", err => pageErrors.push(String(err)))

      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.addInitScript(createMockAsrInitScript(), [
        "ek goli raat ko sone se pehle roz ek baar, double dose nahi leni",
      ])
      await page.goto("http://localhost:3000/console")

      await page.getByRole("tab", { name: "Doctor", exact: true }).click()
      await page.getByRole("button", { name: "Create custom ward card", exact: true }).click()
      await page.getByLabel("Route", { exact: true }).selectOption("TABLET")
      await page.getByLabel("Timing", { exact: true }).selectOption("BEDTIME")
      await page.getByLabel("Frequency", { exact: true }).selectOption("1")
      await page.getByLabel("Dose", { exact: true }).selectOption("1")
      await page.locator("#custom-card-title").fill("Structured Bedtime Tablet")
      await expect(page.locator("#custom-card-order")).toHaveValue(
        "Ek goli raat ko sone se pehle roz ek baar. Double dose nahi leni."
      )
      await page.getByRole("button", { name: "Start with this card", exact: true }).click()

      await expect(page.locator('main[data-frame="F3"]')).toHaveAttribute("data-voice-state", "setup")
      await page.locator("summary", { hasText: "Ward card details" }).click()
      await expect(page.getByText("1 tablet · At bedtime (HS) · 1× daily")).toBeVisible()
      await assertNoHorizontalOverflow(page)

      await page.getByRole("radio", { name: "Elder Self", exact: true }).click()
      await page.getByRole("checkbox", { name: "Allow browser speech for this sample", exact: true }).check()
      await page.getByRole("button", { name: "Start practice", exact: true }).click()

      await page.getByRole("button", { name: "Bolna shuru karein", exact: true }).click()
      await expect(
        page.getByText("ek goli raat ko sone se pehle roz ek baar, double dose nahi leni")
      ).toBeVisible()
      await page.getByRole("button", { name: "Jawab poora", exact: true }).click()
      await expect(page.getByText("3 of 3 matched — scenario question next")).toBeVisible()
      await page.getByRole("button", { name: "Agla sawaal", exact: true }).click()

      await expect(page.locator('main[data-frame="F5"]')).toHaveAttribute("data-voice-state", "b_ready")
      await expect(
        page.getByText("अगर रात की गोली भूल गए, क्या सुबह दो गोली एक साथ खा लेंगे?")
      ).toBeVisible()
      await assertNoHorizontalOverflow(page)

      expect(consoleErrors).toEqual([])
      expect(pageErrors).toEqual([])
    })
  })
}
