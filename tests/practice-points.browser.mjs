// Practice points in the real app, on a disposable database with every migration and the proposed 0035 grants.
// Build first with the same flags as the run, because the problem and privacy pages are built ahead of time:
//   PRACTICE_POINTS_ENABLED=true PRACTICE_CHECKS_ENABLED=true AUTHORED_PUBLIC_SOLUTIONS_ENABLED=true pnpm build
//   bash scripts/test-problem-authoring.sh node --require ./tests/server-only-register.cjs --import tsx tests/practice-points.browser.mjs
// Without PRACTICE_POINTS_ENABLED it checks that nothing shows and nothing is requested.
// HOLD=1 keeps the server up after the checks and prints the cookie for tests/solve-contrast.browser.mjs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import axeSettle from "./axe-settle.cjs";
import { achievementFixtures, achievementParsed, achievementRequest } from "./community-achievement-fixtures.ts";
import { practicePointsDatabase } from "./practice-points-database.ts";
import { colourOptions, colourStorageKey } from "../lib/colour-theme.ts";
import { getArchiveDefinition } from "../lib/archive-grading/catalog.ts";
import { addDays, localDay } from "../lib/practice-points.ts";
import arena from "../lib/arena/index.json" with { type: "json" };

const enabled = process.env.PRACTICE_POINTS_ENABLED === "true";
const require = createRequire(join(process.env.AUTHORING_BROWSER_TOOLS, "package.json"));
const { chromium } = require("playwright"), { default: AxeBuilder } = require("@axe-core/playwright");
axeSettle.settleAxeBuilder(AxeBuilder);
const origin = `http://127.0.0.1:${process.env.PRACTICE_BROWSER_PORT ?? 3117}`;
const secret = randomBytes(32).toString("hex"), cookieName = "better-auth.session_token";
const path = "/api/practice-points", zone = "Asia/Jakarta";
const screenshots = process.env.PRACTICE_SCREENSHOTS;
const hinted = "arena-a-lamp-under-a-raft", answered = "arena-titans-double-take";
const db = await practicePointsDatabase(process.env.AUTHORING_TEST_DATABASE_URL);
const { setup } = db;
let browser, server, serverLog = "";

const rows = async (sql, values) => (await setup.query(sql, values)).rows;
async function until(read, label) {
  for (let attempt = 0; attempt < 60; attempt++) { const value = await read(); if (value) return value; await delay(200); }
  throw new Error(`Timed out waiting for ${label}`);
}
async function person(id, verified = true) {
  await setup.query(`INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$2,$1||'@example.test',$3,now(),now())`, [id, "Alex Student", verified]);
  const token = randomBytes(24).toString("hex");
  await setup.query(`INSERT INTO session(id,token,"userId","expiresAt","createdAt","updatedAt") VALUES($1,$2,$3,now()+interval '1 day',now(),now())`, [randomUUID(), token, id]);
  return encodeURIComponent(`${token}.${createHmac("sha256", secret).update(token).digest("base64")}`);
}
async function open(cookie, { width = 1440, theme = "dark", colour = "ocean" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 960 }, timezoneId: zone, reducedMotion: "reduce", isMobile: width < 500, hasTouch: width < 500, deviceScaleFactor: screenshots ? 2 : 1 });
  await context.addInitScript(([theme, key, colour]) => { localStorage.setItem("theme", theme); localStorage.setItem(key, colour); }, [theme, colourStorageKey, colour]);
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  if (cookie) await context.addCookies([{ name: cookieName, value: cookie, url: origin }]);
  const page = await context.newPage(), calls = [];
  page.setDefaultTimeout(15000);
  page.on("request", request => { if (new URL(request.url()).pathname === path) calls.push(request.method()); });
  return { context, page, calls };
}
const card = page => page.locator(".bg-card").filter({ has: page.getByRole("heading", { name: "Practice", exact: true }) });
async function capture(page, name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, `${name}.png`) });
}
const warningSheet = page => page.getByRole("alertdialog", { name: "Open the solution?" });
/** The warning says only its title, one line and two buttons, and focus starts on Keep trying. A sheet on a phone. */
async function checkWarning(page, width = 1440) {
  const sheet = warningSheet(page);
  await sheet.waitFor();
  assert.equal((await sheet.innerText()).replace(/\n+/g, "\n"), "Open the solution?\nYou won't earn practice points for this problem if you open the solution before solving it.\nKeep trying\nOpen solution");
  assert.deepEqual(await sheet.getByRole("button").allInnerTexts(), ["Keep trying", "Open solution"]);
  await until(() => sheet.getByRole("button", { name: "Keep trying" }).evaluate(button => button === document.activeElement), "focus on Keep trying");
  const box = await sheet.boundingBox(), viewport = page.viewportSize();
  if (width < 640) assert.ok(Math.abs(box.y + box.height - viewport.height) < 2 && box.width === viewport.width, "a bottom sheet on a phone");
  else assert.ok(box.width <= 448 && box.y > 0 && box.y + box.height < viewport.height, "a small dialog on a desktop");
}
/** axe, 44 px targets, the spacing scale and no sideways scroll for one region. */
async function audit(page, root, label) {
  const violations = (await new AxeBuilder({ page }).include(root).analyze()).violations;
  assert.deepEqual(violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => [node.target, node.failureSummary]) })), [], label);
  const issues = await page.evaluate(root => {
    const element = document.querySelector(root), found = [], allowed = [0, 4, 8, 16, 24, 32];
    if (document.documentElement.scrollWidth > innerWidth) found.push("sideways scroll");
    const shown = item => { const box = item.getBoundingClientRect(); return box.width > 1 && box.height > 1; };
    for (const item of element.querySelectorAll("button, a[href], label")) {
      if (!shown(item) || item.getAttribute("role") === "radio") continue;
      const box = item.getBoundingClientRect();
      if (box.width < 44 || box.height < 44) found.push(`target ${item.textContent.trim()} ${box.width}x${box.height}`);
    }
    for (const item of element.querySelectorAll("div, dl, section, ol, li, header")) {
      const style = getComputedStyle(item);
      if (!shown(item)) continue;
      for (const gap of [style.rowGap, style.columnGap]) if (gap !== "normal" && !allowed.includes(parseFloat(gap))) found.push(`gap ${gap} on ${item.className}`);
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        if (!allowed.includes(parseFloat(style[`padding${side}`]))) found.push(`padding ${style[`padding${side}`]} on ${item.className}`);
      }
    }
    return found;
  }, root);
  assert.deepEqual(issues, [], label);
}

try {
  const [student, busy, unverified, badger] = [await person("student"), await person("busy"), await person("unverified", false), await person("badger")];
  await person("author");
  const fixture = achievementFixtures(setup);
  await setup.query("INSERT INTO community_profile(user_id,handle,publication_basis,publication_policy_version,publication_recorded_at) VALUES('author','synthetic_author','legacy_acknowledgement','b1-v1',now())");
  // Published with the policy of this run, so the public solution tab shows when its flag is on.
  const community = await fixture.problem("author", ["numeric", "numeric"], false);
  await achievementParsed(await fixture.author("publish", achievementRequest("author", { version: community.version,
    ...(process.env.AUTHORED_PUBLIC_SOLUTIONS_ENABLED === "true" && { solutionPolicy: "public-solutions-v1" }) }), community.id));

  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", new URL(origin).port, "-H", "127.0.0.1"], {
    env: { ...process.env, DATABASE_URL: db.url, BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: origin, PRACTICE_CHECKS_ENABLED: "true" }, stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", chunk => { serverLog += chunk; });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await fetch(origin).then(response => response.ok, () => false)) break;
    assert.ok(server.exitCode === null && attempt < 119, "Local Next server did not start.");
    await delay(250);
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });

  if (!enabled) {
    const { page, context, calls } = await open(student);
    for (const url of ["/dashboard", `/dashboard/problems/${hinted}`, `/dashboard/authored/${community.id}`]) {
      await page.goto(origin + url, { waitUntil: "networkidle" });
      assert.equal(await page.getByRole("heading", { name: "Practice", exact: true }).count(), 0);
      assert.equal(await page.getByText(/points for a first solve|to the points for this part|removes the points/).count(), 0);
    }
    await page.goto(origin + "/privacy");
    assert.equal(await page.getByRole("heading", { name: "Practice points" }).count(), 0);
    await page.goto(origin + "/settings", { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Account Settings" }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Practice badges" }).count(), 0);
    assert.deepEqual(calls, []);
    assert.equal((await context.request.get(origin + path, { headers: { "X-Practice-Account": "student" } })).status(), 503);
    console.log("practice points off: nothing shown, no badges in Settings, nothing requested, endpoint answers 503");
  } else {
    // Signed out and unverified: a plain line, no private request.
    for (const [cookie, text] of [[undefined, "Sign in to earn practice points and keep a daily streak."], [unverified, "Verify your email to earn practice points."]]) {
      const { page, context, calls } = await open(cookie, { width: 375 });
      await page.goto(origin + "/dashboard");
      await card(page).getByText(text).waitFor();
      await page.goto(`${origin}/dashboard/problems/${hinted}`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Show hint 1 of/ }).first().click();
      assert.equal(await page.getByText(/points for a first solve/).count(), 0);
      // No warning before the solution, it just opens.
      const tab = page.getByRole("tab", { name: "Worked solution", exact: true });
      await tab.click();
      await until(async () => await tab.getAttribute("aria-selected") === "true", "the solution with no warning");
      assert.equal(await page.getByRole("alertdialog").count(), 0, "no warning when signed out or unverified");
      assert.deepEqual(calls, []);
      await context.close();
    }

    const { page, context } = await open(student);
    // The first visit keeps the browser's time zone, and the empty card shows zero points.
    await page.goto(origin + "/dashboard");
    await card(page).getByText("0 points", { exact: true }).waitFor();
    await until(async () => (await rows("SELECT time_zone FROM practice_point_settings WHERE user_id='student'"))[0]?.time_zone === zone, "the time zone");
    await capture(page, "card-empty");

    // How points work is explained in the student guide, one link away.
    assert.equal(await card(page).getByRole("link", { name: "How points work" }).getAttribute("href"), "/learn/how-to-use-physcratic#how-practice-points-work");
    // Hints and the solution send private notes, lower the line and never wait for the answer.
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route(`**${path}`, async route => { if (route.request().method() === "POST") await held; await route.continue(); });
    await page.goto(`${origin}/dashboard/problems/${hinted}`);
    const before = await page.getByText(/^\d+ points for a first solve$/).textContent();
    await page.getByText("A hint lowers the points for this part.").first().waitFor();
    await capture(page, "problem-before");
    await page.getByRole("button", { name: /^Show hint 1 of/ }).first().click();
    await page.getByText("Hint 1.").first().waitFor();
    assert.equal(await page.getByText(/^\d+ points for a first solve$/).textContent(), before);
    release();
    await page.waitForFunction(text => ![...document.querySelectorAll("p")].some(item => item.textContent === text), before);
    const after = await page.getByText(/^\d+ points for a first solve$/).textContent();
    assert.ok(parseInt(after) < parseInt(before), `${before} then ${after}`);
    assert.equal((await rows("SELECT count(*)::int AS n FROM practice_point_assist WHERE user_id='student' AND hints_opened=1"))[0].n > 0, true);
    await page.locator("#arena-document").getByText(/removes the points/).waitFor();
    // The warning before the first opening. Keep trying and Escape both keep the solution hidden and the points intact.
    const solutionTab = page.getByRole("tab", { name: "Worked solution", exact: true });
    const openedNotes = async () => (await rows("SELECT count(*)::int AS n FROM practice_point_assist WHERE user_id='student' AND scope='*' AND solution_opened_at IS NOT NULL"))[0].n;
    for (const close of [() => warningSheet(page).getByRole("button", { name: "Keep trying" }).click(), () => page.keyboard.press("Escape")]) {
      await solutionTab.click();
      await checkWarning(page);
      await close();
      await warningSheet(page).waitFor({ state: "hidden" });
      assert.equal(await solutionTab.evaluate(tab => tab === document.activeElement), true, "focus goes back to the tab");
      assert.equal(await solutionTab.getAttribute("aria-selected"), "false", "the solution stays hidden");
      await delay(300);
      assert.equal(await page.getByText(/^\d+ points for a first solve$/).textContent(), after, "the points stay");
      assert.equal(await openedNotes(), 0, "no note that the solution was opened");
    }
    await solutionTab.click();
    await warningSheet(page).getByRole("button", { name: "Open solution" }).click();
    await warningSheet(page).waitFor({ state: "hidden" });
    assert.equal(await solutionTab.getAttribute("aria-selected"), "true");
    await page.getByText("No points left for this problem, because the solution was opened first.").waitFor();
    assert.equal(await openedNotes(), 1);
    // Only the first time.
    await page.getByRole("tab", { name: "Problem statement", exact: true }).click();
    await solutionTab.click();
    await until(async () => await solutionTab.getAttribute("aria-selected") === "true", "the solution again with no warning");
    assert.equal(await page.getByRole("alertdialog").count(), 0, "no warning the second time");
    await page.unroute(`**${path}`);

    // A wrong answer lowers the line, the right one pays, and the dashboard follows.
    await page.goto(`${origin}/dashboard/problems/${answered}`);
    const fresh = parseInt(await page.getByText(/^\d+ points for a first solve$/).textContent());
    // Both checked parts of this problem are numbers. The answers come from the server's own key.
    const answers = getArchiveDefinition(answered).parts.filter(part => part.kind === "numeric");
    const fields = page.locator('input[inputmode="decimal"]'), check = page.getByRole("button", { name: "Check answer" });
    assert.equal(await fields.count(), answers.length);
    await fields.first().fill("123456");
    await check.click();
    await page.getByText(/Not correct/).first().waitFor();
    await until(async () => parseInt(await page.getByText(/^\d+ points for a first solve$/).textContent()) < fresh, "a lower line after a wrong answer");
    for (const [index, part] of answers.entries()) await fields.nth(index).fill(String(part.target));
    await check.click();
    const solved = page.getByRole("status").filter({ hasText: /^Solved\. \d+ points\.$/ });
    await solved.waitFor();
    await solved.scrollIntoViewIfNeeded();
    await capture(page, "problem-solved");
    const [award] = await rows("SELECT points FROM practice_point_award WHERE user_id='student'");
    assert.equal(await solved.textContent(), `Solved. ${award.points} points.`);
    assert.ok(award.points < fresh);
    await page.goto(origin + "/dashboard");
    await card(page).getByText(`${award.points} points`, { exact: true }).first().waitFor();
    await card(page).getByText("1 day", { exact: true }).waitFor();

    // Community problem: one part at a time.
    await page.goto(`${origin}/dashboard/authored/${community.id}`);
    await page.getByText("120 points for a first solve", { exact: true }).waitFor();
    await page.getByRole("tab", { name: /Worked solution/ }).click();
    await checkWarning(page);
    await warningSheet(page).getByRole("button", { name: "Open solution" }).click();
    await page.getByText("No points left for this problem, because the solution was opened first.").waitFor();
    await capture(page, "community-solution-opened");
    // A solve after opening the solution pays 0.
    for (const index of [0, 1]) {
      await page.getByLabel("Choose part", { exact: true }).selectOption({ index });
      await page.getByLabel(/Numerical answer$/).fill("2");
      await page.getByLabel("Units", { exact: true }).fill("1");
      await page.getByRole("button", { name: "Check answer", exact: true }).click();
      await page.locator("#answer-workspace").getByText("Correct.", { exact: true }).first().waitFor();
    }
    await page.getByText("Solved. No points, because the solution was opened first.").first().waitFor();
    assert.deepEqual(await rows(`SELECT points,solution_opened FROM practice_point_award WHERE user_id='student' AND problem_key=$1`, [`authored:${community.id}`]), [{ points: 0, solution_opened: true }]);

    // Goal: outline trigger, keyboard, starts tomorrow, failure keeps the dialog open.
    await page.goto(origin + "/dashboard");
    await card(page).getByRole("button", { name: "Edit goal" }).click();
    const dialog = page.getByRole("dialog", { name: "Daily goal" });
    await dialog.getByRole("radio", { name: "30 points a day" }).focus();
    await page.keyboard.press("ArrowDown", { delay: 100 });
    await until(() => dialog.getByRole("radio", { name: "60 points a day" }).isChecked(), "the arrow key to choose 60");
    await audit(page, "[role=dialog]", "goal dialog");
    await capture(page, "goal-dialog");
    await page.route(`**${path}`, route => route.request().method() === "PUT" ? route.fulfill({ status: 503, json: { error: "Synthetic" } }) : route.continue());
    await dialog.getByRole("button", { name: "Save goal" }).click();
    await dialog.getByRole("alert").waitFor();
    await page.unroute(`**${path}`);
    await dialog.getByRole("button", { name: "Save goal" }).click();
    await dialog.waitFor({ state: "hidden" });
    await card(page).getByText("Your goal changes to 60 points tomorrow.").waitFor();
    await card(page).getByText(/ of 30 points/).waitFor();

    // A failed read says so and Retry recovers.
    await page.route(`**${path}`, route => route.fulfill({ status: 503, json: { error: "Synthetic" } }));
    await page.reload();
    await card(page).getByRole("alert").waitFor();
    await capture(page, "card-error");
    await page.unroute(`**${path}`);
    await card(page).getByRole("button", { name: "Retry" }).click();
    await card(page).getByText(/ of 30 points/).waitFor();
    await page.goto(origin + "/privacy");
    await page.getByRole("heading", { name: "Practice points" }).waitFor();
    await context.close();

    // Practice badges: nine earlier solves and six days in a row, then one solve earns two badges and says so once.
    const today = localDay(new Date(), zone);
    const seeded = arena.problems.filter(problem => ![hinted, answered].includes(problem.id));
    const seedAwards = async (id, list, rating = 1200) => { for (const problem of list) await setup.query(
      `INSERT INTO practice_point_award(user_id,problem_key,version,problem_rating,points,wrong_answers,hints_opened,solution_opened,local_day)
       VALUES($1,$2,$3,$4,40,0,0,false,$5)`, [id, `arena:${problem.id}`, "b".repeat(64), rating, addDays(today, -10)]); };
    await setup.query("INSERT INTO practice_point_settings(user_id,time_zone,zone_changed_at) VALUES('badger',$1,now())", [zone]);
    await seedAwards("badger", seeded.slice(0, 9));
    for (let back = 1; back <= 6; back++) await setup.query("INSERT INTO practice_point_day(user_id,local_day,parts_solved,points,daily_goal) VALUES('badger',$1,1,40,30)", [addDays(today, -back)]);
    {
      const { page, context } = await open(badger, { width: 375 });
      await page.goto(`${origin}/dashboard/problems/${answered}`);
      await page.getByText(/^\d+ points for a first solve$/).waitFor();
      assert.equal(await page.getByText(/^New badge/).count(), 0, "earlier badges are not announced");
      const parts = getArchiveDefinition(answered).parts.filter(part => part.kind === "numeric");
      for (const [index, part] of parts.entries()) await page.locator('input[inputmode="decimal"]').nth(index).fill(String(part.target));
      await page.getByRole("button", { name: "Check answer" }).click();
      const message = page.getByRole("status").filter({ hasText: /^New badges?:/ });
      await message.waitFor();
      assert.equal(await message.textContent(), "New badges: 7-day streak and 10 solved. See your badges in Settings.");
      assert.equal(await page.getByRole("status").filter({ hasText: /^New badges?:/ }).count(), 1, "one message only");
      assert.equal(await message.evaluate(element => element.getAnimations({ subtree: true }).length), 0, "no animation");
      await message.scrollIntoViewIfNeeded();
      await capture(page, "badge-message");
      await page.goto(origin + "/settings");
      const badges = page.locator("#practice-badges");
      await badges.getByText("Progress: 10 of 50").waitFor();
      for (const name of ["7-day streak", "10 solved"]) assert.equal(await badges.locator("li").filter({ hasText: name }).getByText("Earned", { exact: true }).count(), 1, name);
      await badges.getByText("Progress: 7 of 30").waitFor();
      await badges.getByText(/They can’t be shown on your public profile/).waitFor();
      await capture(page, "settings-badges");
      await context.close();
    }
    // Community problem: the badge line sits under the answer once the last checked part is solved.
    {
      const climber = await person("climber");
      await setup.query("INSERT INTO practice_point_settings(user_id,time_zone,zone_changed_at) VALUES('climber',$1,now())", [zone]);
      await seedAwards("climber", seeded.slice(0, 9));
      const { page, context } = await open(climber, { width: 375 });
      await page.goto(`${origin}/dashboard/authored/${community.id}`);
      await page.getByText("120 points for a first solve", { exact: true }).waitFor();
      for (const index of [0, 1]) {
        await page.getByLabel("Choose part", { exact: true }).selectOption({ index });
        await page.getByLabel(/Numerical answer$/).fill("2");
        await page.getByLabel("Units", { exact: true }).fill("1");
        await page.getByRole("button", { name: "Check answer", exact: true }).click();
        await page.locator("#answer-workspace").getByText("Correct.", { exact: true }).first().waitFor();
      }
      const message = page.getByRole("status").filter({ hasText: /^New badges?:/ });
      await message.waitFor();
      assert.equal(await message.textContent(), "New badge: 10 solved. See your badges in Settings.");
      assert.equal(await message.count(), 1, "one message only");
      // Under the answer, not in the heading.
      const below = await page.evaluate(() => {
        const line = [...document.querySelectorAll("[role=status]")].find(item => item.textContent.startsWith("New badge"));
        return Boolean(line && document.getElementById("answer-workspace").compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      assert.equal(below, true, "the badge line follows the answer");
      await message.scrollIntoViewIfNeeded();
      await capture(page, "community-badge-message");
      await context.close();
    }

    // Public profile reads never carry practice badges, even for a student who earned some.
    await setup.query("INSERT INTO community_profile(user_id,handle,publication_basis,publication_policy_version,publication_recorded_at) VALUES('badger','synthetic_badger','legacy_acknowledgement','b1-v1',now())");
    for (const url of ["/u/synthetic_badger", "/api/community/achievements?handle=synthetic_badger"]) {
      const response = await fetch(origin + url);
      assert.doesNotMatch(await response.text(), /practice-(streak|solved|tough|all-rounder)|7-day streak|Tough Ten|All Rounder/, url);
    }

    // The full card in every theme, light and dark, on a phone and a desktop.
    await setup.query("INSERT INTO practice_point_settings(user_id,time_zone,zone_changed_at,daily_goal) VALUES('busy',$1,now(),60)", [zone]);
    await seedAwards("busy", seeded.slice(0, 12), 2100);
    for (const [back, points] of [[0, 1250], [1, 0], [2, 40], [3, 25], [5, 90], [6, 30], [7, 60]]) {
      await setup.query("INSERT INTO practice_point_day(user_id,local_day,parts_solved,points,daily_goal) VALUES('busy',$1,1,$2,60)", [addDays(today, -back), points]);
    }
    for (const { value: colour } of colourOptions) await Promise.all(["light", "dark"].flatMap(theme => [375, 1440].map(async width => {
      const view = await open(busy, { width, theme, colour }), label = `${colour} ${theme} ${width}`;
      await view.page.goto(origin + "/dashboard");
      await card(view.page).getByText(/goal reached/).waitFor();
      assert.equal(await view.page.evaluate(() => `${document.documentElement.dataset.colour} ${document.documentElement.classList.contains("dark") ? "dark" : "light"}`), `${colour} ${theme}`);
      await card(view.page).evaluate(element => { element.id = "practice-card"; });
      assert.equal(await card(view.page).locator("button.bg-primary, a.bg-primary").count(), 0, "no second main action");
      await audit(view.page, "#practice-card", label);
      await card(view.page).scrollIntoViewIfNeeded();
      await capture(view.page, `card-${label.replaceAll(" ", "-")}`);
      await view.page.goto(`${origin}/dashboard/problems/${hinted}`);
      await view.page.getByText(/^\d+ points for a first solve$/).waitFor();
      await view.page.getByText(/removes the points/).waitFor();
      const lines = (await new AxeBuilder({ page: view.page }).withRules(["color-contrast"]).analyze()).violations;
      assert.deepEqual(lines.map(item => item.nodes.map(node => node.target)), [], label);
      if (width === 375) await capture(view.page, `problem-${colour}-${theme}-375`);
      // The warning before the solution: contrast, 44 px targets and the spacing scale in this theme, then Escape.
      await view.page.getByRole("tab", { name: "Worked solution", exact: true }).click();
      await checkWarning(view.page, width);
      await view.page.locator("[data-solution-warning]").evaluate(element => { element.id = "solution-warning"; });
      await audit(view.page, "#solution-warning", `warning ${label}`);
      await capture(view.page, `warning-${colour}-${theme}-${width}`);
      await view.page.keyboard.press("Escape");
      await warningSheet(view.page).waitFor({ state: "hidden" });
      // Practice badges in Settings: earned and locked states in words, the spacing scale and contrast in this theme.
      await view.page.goto(origin + "/settings");
      await view.page.locator("#practice-badges").getByText("Progress: 12 of 50").waitFor();
      await audit(view.page, "#practice-badges", `badges ${label}`);
      if (width === 375) { await view.page.locator("#practice-badges").scrollIntoViewIfNeeded(); await capture(view.page, `badges-${colour}-${theme}-375`); }
      await view.context.close();
    })));
    console.log("practice points on: card, goal, problem lines, notes and practice badges passed in seven themes, light and dark, at 375 and 1440");
  }
  assert.doesNotMatch(serverLog, /Practice points were not recorded|permission denied/);
  if (process.env.HOLD) {
    console.log(`HOLDING ${origin} SESSION_COOKIE=${cookieName}=${student} AUTHORED_PROBLEM_ID=${community.id}`);
    await new Promise(resolve => process.once("SIGTERM", resolve));
  }
} catch (error) {
  console.error(serverLog.slice(-3000));
  const last = browser?.contexts().at(-1)?.pages().at(-1);
  if (last) { console.error(last.url(), (await last.locator("main").first().innerText({ timeout: 2000 }).catch(() => "")).slice(0, 1500)); await capture(last, "failure").catch(() => {}); }
  throw error;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) { server.kill("SIGTERM"); await new Promise(resolve => server.once("exit", resolve)); }
  await db.close();
}
