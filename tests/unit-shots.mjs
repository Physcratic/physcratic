// Screenshots of the unit box for review, only when UNIT_SHOTS names a folder. Christmas dark and Ocean light, at 375 and 1280.
// `area` returns the box to capture on the current page, so a floating list can be included with the field.
export const shotThemes = [["christmas", "dark"], ["ocean", "light"]];
export const shotWidths = [375, 1280];

export async function setTheme(page, colour, scheme) {
  await page.evaluate(([c, s]) => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(s);
    root.style.colorScheme = s;
    root.dataset.colour = c;
  }, [colour, scheme]);
  await page.waitForTimeout(150);
}

export async function unitShots(page, name, area, { widths = shotWidths, before } = {}) {
  const dir = process.env.UNIT_SHOTS;
  if (!dir) return;
  const viewport = page.viewportSize();
  for (const width of widths) {
    await page.setViewportSize({ width, height: viewport.height });
    for (const [colour, scheme] of shotThemes) {
      await setTheme(page, colour, scheme);
      if (before) await before(width);
      const box = await area(width);
      await page.screenshot({ path: `${dir}/${name}-${width}-${colour}-${scheme}.png`, clip: box, animations: "disabled" });
    }
  }
  await page.setViewportSize(viewport);
}

/** Viewport coordinates, as page.screenshot's clip takes them. The union of the visible boxes of some locators, padded, kept inside the page width. */
export async function around(page, locators, pad = 16) {
  const boxes = [];
  for (const l of locators) {
    if ((await l.count()) === 0 || !(await l.first().isVisible())) continue;
    await l.first().scrollIntoViewIfNeeded();
    boxes.push(await l.first().boundingBox());
  }
  const scroll = await page.evaluate(() => ({ w: document.documentElement.clientWidth, h: window.innerHeight }));
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.min(scroll.w, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
  const bottom = Math.min(scroll.h, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
  return { x, y, width: right - x, height: bottom - y };
}
