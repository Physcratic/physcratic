// Builds the 150 page test handout used by the Guides browser and server tests. Test data only.
//   node tests/fixtures/guides/make-fixture.mjs
// Writes tests/fixtures/guides/fixture-edition/fixture-handout-v0.1.pdf. Deterministic: no dates, no producer, no
// author. Every page has selectable text ("Page N of 150") and the document has an outline with one entry per chapter.
// Render the cover with: pdftoppm -f 1 -l 1 -png -scale-to-x 1280 -scale-to-y -1 <pdf> cover, then convert to WebP.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PAGES = 150;
export const CHAPTERS = [
  { title: "Introduction", page: 3 },
  { title: "Vectors", page: 12 },
  { title: "Calculus", page: 30 },
  { title: "Series and approximations", page: 55 },
  { title: "Differential equations", page: 78 },
  { title: "Complex numbers", page: 101 },
  { title: "Probability", page: 120 },
  { title: "Answers", page: 141 },
];

const esc = (text) => text.replace(/[\\()]/g, (c) => `\\${c}`);
const line = (x, y, size, text) => `BT /F1 ${size} Tf ${x} ${y} Td (${esc(text)}) Tj ET`;

function pageContent(n) {
  if (n === 1) {
    return [
      "0.86 0.92 0.96 rg 0 0 612 792 re f",
      "0.04 0.42 0.53 rg 48 520 516 8 re f",
      "0 0 0 rg",
      line(48, 620, 40, "Fixture Handout"),
      line(48, 570, 20, "Test document for the Physcratic Guides reader"),
      line(48, 120, 14, `Page 1 of ${PAGES}`),
    ].join("\n");
  }
  const chapter = CHAPTERS.findIndex((c) => c.page === n);
  const parts = ["0 0 0 rg"];
  if (chapter >= 0) parts.push(line(56, 700, 28, `Chapter ${chapter + 1} ${CHAPTERS[chapter].title}`));
  else parts.push(line(56, 700, 16, `Section text on page ${n}`));
  for (let i = 0; i < 12; i++) parts.push(line(56, 640 - i * 22, 12, `Line ${i + 1} of the fixture text on page ${n}. The reader must show this page.`));
  parts.push(line(56, 60, 12, `Page ${n} of ${PAGES}`));
  return parts.join("\n");
}

export function buildPdf() {
  // Object numbers: 1 catalog, 2 pages, 3 font, 4 outlines, 5..(5+C-1) outline items, then page/content pairs.
  const objects = [];
  const firstItem = 5;
  const firstPage = firstItem + CHAPTERS.length;
  const pageObj = (n) => firstPage + (n - 1) * 2;
  objects[1] = `<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R /PageMode /UseOutlines /Lang (en-GB) >>`;
  objects[2] = `<< /Type /Pages /Count ${PAGES} /Kids [${Array.from({ length: PAGES }, (_, i) => `${pageObj(i + 1)} 0 R`).join(" ")}] >>`;
  objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objects[4] = `<< /Type /Outlines /First ${firstItem} 0 R /Last ${firstItem + CHAPTERS.length - 1} 0 R /Count ${CHAPTERS.length} >>`;
  CHAPTERS.forEach((chapter, i) => {
    const id = firstItem + i;
    const links = [i > 0 ? `/Prev ${id - 1} 0 R` : "", i < CHAPTERS.length - 1 ? `/Next ${id + 1} 0 R` : ""].join(" ");
    objects[id] = `<< /Title (${esc(`Chapter ${i + 1} ${chapter.title}`)}) /Parent 4 0 R ${links} /Dest [${pageObj(chapter.page)} 0 R /Fit] >>`;
  });
  for (let n = 1; n <= PAGES; n++) {
    const content = pageContent(n);
    objects[pageObj(n)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageObj(n) + 1} 0 R >>`;
    objects[pageObj(n) + 1] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  }
  let out = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(out, "latin1");
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = join(dirname(fileURLToPath(import.meta.url)), "fixture-edition", "fixture-handout-v0.1.pdf");
  mkdirSync(dirname(target), { recursive: true });
  const bytes = buildPdf();
  writeFileSync(target, bytes);
  console.log(`${target} ${bytes.length} bytes, ${PAGES} pages`);
}
