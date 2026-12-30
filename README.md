# Company story

- **Live page:** https://badamiamarnath.github.io/filesure-company-story/
- **Code:** https://github.com/BadamiAmarnath/filesure-company-story

A web page that turns one company's filings (`filings.json`) into a story a business owner can read in a minute: what happened each year, how revenue and profit changed, and what was wrong in the data and how it was handled.

Internship demo made for FileSure. Not an official FileSure page. The company (Tarangini Packaging Private Limited) and every figure are made up.

## Run it on your computer

You need Node.js (version 20 or newer). There is nothing to install.

```
npm start
```

Then open http://localhost:8000. To see it at phone size in Chrome, press F12, then Ctrl+Shift+M.

If PowerShell refuses to run `npm`, use `node tools/serve.js` instead; it does the same thing.

Double-clicking `index.html` does not work, because browsers block the page's scripts when it is opened straight from a folder. The page says so if you try.

## Check it

```
npm test          # 35 tests: cleaning, problems, wording, number formats, chart scale, samples
npm run report    # prints the cleaned tables and the problems list, to compare with filings.json
```

## Put it online (GitHub Pages)

1. Push this folder to a GitHub repository.
2. In the repository, open Settings, then Pages. Under "Build and deployment", choose "Deploy from a branch", branch `main`, folder `/ (root)`.
3. After a minute the page is live at `https://<your-username>.github.io/<repository-name>/`.

Every link in the page is relative (`js/app.js`, not `/js/app.js`), so it works inside the repository's folder on github.io. There is no build step.

## How it works

The data step and the page step are kept apart, so the data step can be tested without a browser.

| File | What it does |
| --- | --- |
| `js/clean.js` | Reads the file, cleans each row, removes duplicates, sorts by date, picks one set of accounts per year, fixes the lakhs/crores mistake, builds the years |
| `js/checks.js` | Checks that only report: loans, missing years, quiet periods, capital, first year, unknown forms |
| `js/dates.js`, `js/format.js` | Dates and financial years; rupees as lakh and crore, Indian style |
| `js/words.js` | Every sentence on the page, built from the cleaned data |
| `js/page.js` | Draws the summary, charts, year cards and findings |
| `js/chart.js` | The bar charts, drawn by hand in SVG (no chart library) |
| `js/dom.js` | Small helpers that build the page. File text always goes in as text, never as HTML |
| `js/app.js` | Starts the page and runs the "Try your own file" box |
| `js/samples.js` | The Empty, Broken and Very long sample files |
| `tools/serve.js` | The local server for `npm start` (only reachable from this computer) |

## Decisions

- **Nothing disappears silently.** Every row is counted on the page: rows in the file = shown + duplicates counted once + left out. Each left-out row is shown as it was written, with the reason. A year whose accounts were in the file but left out says "could not be used", never "missing".
- **Four kinds of problem.** *Fixed*: corrected because the evidence was strong, with the original still shown. *Flagged*: the right value can't be known, so it is shown as filed with a warning. *Missing*: not in these records, never filled in. *To check*: not an error, but worth checking.
- **2023-24 says lakhs, but it is crores.** It is corrected only because revenue and profit are both about 100× too small next to both neighbouring years, both fit once read as crores, and its margin (8.6%) is within 2 points of both neighbours (8.5% and 9.1%). A wrong unit never changes the margin, but a real bad year usually does, so a year like that is only flagged. The first and last years are never corrected, only flagged.
- **Growth is "11.7 times", from 2017-18.** It is said once, in the third key figure. 2016-17 was a short first year of about 8.7 months, so it is not used as the starting point (from there it would look like 61 times).
- **2020-21 has no accounts.** The charts leave it empty (never zero), and no growth is worked out across the gap.
- **The loan repayment dated before the loan** is shown with both dates as filed and a warning. Whether the loan was repaid can't be confirmed from these records.
- **Capital** (₹1 lakh at incorporation, then ₹45 lakh raised in 2019) is a point to check, not a conclusion.
- **"Revenue", not "sales"**, because that is the word the file uses.

## Input it handles

| Input | What happens |
| --- | --- |
| Empty file | "The file is empty." The last good story stays on screen |
| Not valid JSON | Says so, and suggests looking for a missing comma, quote or bracket |
| Bad rows (wrong date, unknown unit, text instead of a number…) | The rest of the file is shown; each bad row is listed with its reason |
| Very long file (about 1,000 rows) | Long lists show the first few items and a "Show more" button; long charts scroll sideways with the ₹ scale pinned; long names wrap or fold |
| Over 2 MB | Refused before reading, with a message |

Your file stays in the browser. Nothing is uploaded.

## Known limits

The lakhs/crores rule checks each year against the years on both sides, so it can't sort out mistakes that sit close together, and one real change looks exactly like a mistake:

- **Two mistakes in a row** (say 2022-23 and 2023-24 both typed in lakhs). Each looks normal next to the other, so neither is corrected, and both are shown as filed. If one of them is next to the first or last year, that year gets a warning (in this file it would be 2024-25); otherwise there may be no warning at all.
- **Mistakes in the first and third years.** The first year has a year on one side only, so it is never corrected. The second year, which is right, then looks 100× too big between two small years. If it was filed in crores, it is wrongly "corrected" down: it gets the "Corrected" tag with its filed figures shown next to it, and the first and third years stay as filed, possibly with no warning. If it was filed in lakhs, nothing is corrected, and the first three years are all flagged.
- **A real drop that keeps the same margin.** If revenue and profit really fell by about the same factor in one year (between about 20× and 500×) and came back the next year, the year was filed in lakhs, and its margin stayed within 2 points of the years on both sides, it looks exactly like a lakhs/crores mistake, so it is corrected. No rule can tell the two apart without the original filing, which is why the filed figures are always shown beside the corrected ones.

## Where to change things

| To change | Look in |
| --- | --- |
| Colours, spacing, fonts | `css/style.css`, the `:root` block at the top |
| Any sentence on the page | `js/words.js` |
| When a unit looks wrong (20× away, within 5× once fixed, margin within 2 points of both neighbours) | `FAR_OFF`, `CLOSE` and `MARGIN_POINTS` in `js/clean.js` |
| How long a gap in filings must be to be pointed out (18 months) | `QUIET_MONTHS` in `js/checks.js` |
| Bar width, chart margins | the constants at the top of `js/chart.js` |
| Largest file accepted | `MAX_CHARS` in `js/clean.js` |

## Fonts

Geist and Geist Mono, under the SIL Open Font License (`fonts/OFL.txt`), cut down to the characters the page uses.

## How I used AI

- I built this with Claude Code, in one chat.
- Inside that chat, Claude Code also had its work checked by a separate AI reviewer, which found four fixes in the data step.
- I also used a second Claude chat as my mentor and reviewer. It helped me plan and write my prompts, checked Claude Code's numbers against `filings.json`, and reviewed screenshots of the page.
- Both chats will be in the `ai-chats/` folder. From the mentor chat, only the part about this project is included; the rest of that chat is personal.
