# Adding a Physcratic Guides edition

One edition changes three things: its PDF, its cover and its record in `lib/guides/editions.ts`. No other file. The hub, the edition page, the reader and the Learn panel pick it up from the record. The series credit and its Meet the coaches link appear on the edition page automatically from `lib/guides/credits.ts`, so write no credit or names in the record.

1. **PDF.** Put it at `public/guides/<slug>/<name>-<version>.pdf`, for example `public/guides/classical-mechanics/classical-mechanics-v1.0.pdf`. The slug is the one already in the record. The name uses only letters, digits, spaces and `. _ -`, and ends with the version.
2. **Metadata.** Run `pdfinfo <file>` and `exiftool -a -G1 <file>`. Look at Author, Creator, Producer, Title, Subject, Keywords and any XMP. Remove personal names, user names and file paths, for example with `exiftool -all:all= -overwrite_original <file>` then `qpdf --linearize --replace-input <file>`. Check again. Do not change the content of the PDF.
3. **Numbers.** Record the real page count from `pdfinfo` and the exact size in bytes from `stat -c %s <file>`.
4. **Chapters.** List each chapter with the PDF page it starts on (the page number the reader shows, not the number printed on the page). Keep them in page order.
5. **Cover.** Render page 1 to WebP, 1280 px wide, under 200 KB: `pdftoppm -f 1 -l 1 -png -scale-to-x 1280 -scale-to-y -1 <file> cover`, then convert to `public/guides/<slug>/cover.webp`. Write alt text that says what the cover shows, in six words or more. Record its width and height.
6. **Record.** Change the edition's `status` to `"available"` and fill in version, updated date, pages, bytes, pdf, cover, summary (under 155 characters), chapters, prerequisites (only what the edition really expects) and a one line audience. Keep the owner's title and topics as written. No em dashes, en dashes, semicolons or middle dots, and no names of people.
7. **Tests.** `pnpm exec tsx --conditions=react-server --test lib/guides-editions.test.ts` checks the record against the real file. Then run the browser test and the sweep on a local production build (see `tests/guides.browser.mjs`).

The test fixture in `tests/fixtures/guides/` is for tests only. Never copy it into `public/`.
