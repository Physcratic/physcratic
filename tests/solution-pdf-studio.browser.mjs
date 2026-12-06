// The solution PDF control on the Worked solution step, in the real workspace, API and disposable PostgreSQL of
// tests/problem-authoring.browser.mjs. At 375 and 1440, light and dark: upload, replace and remove one PDF for the whole
// problem, the part's worked solution stops saying required while a PDF is attached, typed working is never touched,
// the PDF stays attached after a reload, axe passes, every control is at least 44px and nothing scrolls sideways.
import assert from "node:assert/strict";
import { autoConfirm } from "./confirm-sheet.mjs";
import { goStep } from "./studio-steps.helpers.mjs";
import { statementPdfFixture } from "./author-media-fixtures.ts";

export async function runSolutionPdfStudioBrowser({ browser, origin, pool, AxeBuilder }) {
  const pdf = { mimeType: "application/pdf", buffer: Buffer.from(statementPdfFixture()) };
  let n = 9500;
  for (const width of [375, 1440]) for (const theme of ["light", "dark"]) {
    const tag = `${width} ${theme} solution PDF`;
    const owner = `solution-pdf-${n++}-${theme}`;
    await pool.query('INSERT INTO "user"(id) VALUES($1) ON CONFLICT DO NOTHING', [owner]);
    const context = await browser.newContext({ viewport: { width, height: width === 375 ? 800 : 1000 } });
    await context.addCookies([{ name: "studio_author", value: owner, url: origin }]);
    await context.addInitScript((t) => {
      localStorage.setItem("physcratic.tour.studio.v1", "seen");
      addEventListener("DOMContentLoaded", () => document.documentElement.classList.toggle("dark", t === "dark"), { once: true });
    }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await autoConfirm(page);
    const check = async (label) => {
      if (process.env.SOLUTION_PDF_STUDIO_SHOTS) await page.screenshot({ path: `${process.env.SOLUTION_PDF_STUDIO_SHOTS}/studio-${width}-${theme}-${label}.png`, fullPage: true });
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      assert.deepEqual(result.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target).join(" ")}`), [], `${tag} ${label}: axe`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `${tag} ${label}: no sideways scroll`);
    };
    const tall = async (locator, what) => {
      const box = await locator.boundingBox();
      assert.ok(box && box.height >= 44, `${tag}: ${what} is at least 44px (${box?.height})`);
    };
    const saved = () => page.getByText("All changes saved").first().waitFor();
    /** Focus is on the file input with this label, never dropped to the page body. */
    const focusedOn = async (label, when) => {
      await page.waitForFunction((l) => document.activeElement?.labels?.[0]?.textContent === l, label, { timeout: 10000 }).catch(() => {});
      const now = await page.evaluate(() => document.activeElement?.labels?.[0]?.textContent ?? document.activeElement?.tagName);
      assert.equal(now, label, `${tag}: focus ${when}`);
    };
    /** The always mounted status line of the section says this. */
    const announced = async (text) => {
      await section.locator("p[role=status].sr-only").filter({ hasText: text }).waitFor();
      assert.equal(await section.locator("p[role=status].sr-only").textContent(), text, `${tag}: announced ${text}`);
    };

    await page.goto(origin);
    await page.getByRole("button", { name: "New problem", exact: true }).click();
    const part = page.getByRole("region", { name: /^(Part a|Question and answer)$/, exact: true });
    await part.getByRole("textbox", { name: "What's the question?" }).click();
    await page.keyboard.type("A cart rolls down a ramp. How fast is it at the bottom?");
    await page.waitForURL((url) => url.searchParams.has("draft"));
    await saved();

    await goStep(page, "Worked solution");
    const section = page.getByRole("region", { name: "Solution PDF", exact: true });
    await section.getByText("Have the official solution as a PDF? Upload it here for the whole problem.", { exact: false }).waitFor();
    const upload = section.getByLabel("Upload a solution PDF", { exact: true });
    assert.equal(await upload.getAttribute("accept"), "application/pdf", `${tag}: only PDFs are offered`);
    await tall(upload, "the upload control");
    const typedBox = () => part.getByRole("textbox", { name: /^Worked solution/ });
    assert.equal(await part.getByRole("textbox", { name: "Worked solution (required)", exact: true }).count(), 1, `${tag}: typed working is asked for before a PDF`);
    await check("empty");

    // Typed working first, then the PDF. The typed working stays as it is.
    await typedBox().click();
    await page.keyboard.type("Energy is conserved.");
    await saved();
    await upload.setInputFiles({ name: "official.pdf", ...pdf });
    await section.getByText("Solution PDF attached: official.pdf", { exact: true }).waitFor();
    await focusedOn("Replace the solution PDF", "after upload");
    await announced("Attached official.pdf.");
    await saved();
    assert.equal(await part.getByRole("textbox", { name: "Worked solution", exact: true }).count(), 1, `${tag}: with a PDF the typed working is optional`);
    assert.match(await typedBox().innerText(), /Energy is conserved\./, `${tag}: typed working kept when the PDF is added`);
    const open = section.getByRole("link", { name: "Open the solution PDF", exact: true });
    assert.match(await open.getAttribute("href"), /^\/api\/authored-problems\/[0-9a-f-]+\/media\/[0-9a-f-]+$/, `${tag}: the author preview uses the private media route`);
    await tall(open, "the open link");
    await tall(section.getByLabel("Replace the solution PDF", { exact: true }), "the replace control");
    await tall(section.getByRole("button", { name: "Remove the solution PDF", exact: true }), "the remove button");
    await check("attached");

    // It is saved with the draft.
    await page.reload();
    await page.getByRole("heading", { level: 2, name: "Question", exact: true }).waitFor();
    await goStep(page, "Worked solution");
    await section.getByText("Solution PDF attached: official.pdf", { exact: true }).waitFor();

    // Replace: one PDF for the problem, the new one in place of the old one.
    await section.getByLabel("Replace the solution PDF", { exact: true }).setInputFiles({ name: "second.pdf", ...pdf });
    await section.getByText("Solution PDF attached: second.pdf", { exact: true }).waitFor();
    await focusedOn("Replace the solution PDF", "after replace");
    await announced("Attached second.pdf.");
    await saved();
    const id = new URL(page.url()).searchParams.get("draft");
    const stored = (await pool.query("SELECT content->'attachments' AS a FROM authored_draft WHERE problem_id=$1", [id])).rows[0].a;
    assert.equal(stored.filter((a) => a.purpose === "solution-pdf").length, 1, `${tag}: one solution PDF is stored`);

    // Remove: typed working stays and is asked for again only if empty.
    await section.getByRole("button", { name: "Remove the solution PDF", exact: true }).click();
    await section.getByLabel("Upload a solution PDF", { exact: true }).waitFor();
    await focusedOn("Upload a solution PDF", "after remove");
    await announced("Removed the solution PDF.");
    await saved();
    assert.match(await typedBox().innerText(), /Energy is conserved\./, `${tag}: typed working kept when the PDF is removed`);
    assert.equal(await part.getByRole("textbox", { name: "Worked solution (required)", exact: true }).count(), 1, `${tag}: typed working is required again`);
    const after = (await pool.query("SELECT content->'attachments' AS a FROM authored_draft WHERE problem_id=$1", [id])).rows[0].a;
    assert.equal(after.some((a) => a.purpose === "solution-pdf"), false, `${tag}: the reference is removed from the draft`);
    await check("removed");

    assert.deepEqual(errors, [], `${tag}: no page errors`);
    await context.close();
  }
  console.log("PASS solution PDF on the Worked solution step: upload, reload, replace and remove at 375 and 1440, light and dark, axe, 44px, focus and announcements, typed working kept.");
}
