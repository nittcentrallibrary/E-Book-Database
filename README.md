# NIT Tiruchirappalli Central Library – E-Book Discovery Portal

A responsive, static website for discovering the subscribed e-book collection. It is prepared with the **Total** sheet of the supplied workbook (3,287 records).

## Project contents

- `index.html` – portal page
- `style.css` – responsive design
- `script.js` – search, filters, pagination, book details and cover lookup
- `ebooks.json` – data exported from the workbook's **Total** sheet
- `excel_to_json.py` – repeatable Excel-to-JSON converter
- `config.js` – optional anonymous analytics configuration
- `supabase-setup.sql` – optional database table and insert-only policy
- `README.md` – deployment and maintenance instructions

## Run locally

Do not open `index.html` by double-clicking because browsers may block local JSON loading. Start a local web server from this folder:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Publish on GitHub Pages

1. Sign in to GitHub and create a new repository, for example `nitt-ebook-portal`.
2. Upload all files and folders from this project to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch `main` and folder `/ (root)`, then Save.
6. GitHub will provide the published website URL after deployment.

Use the resulting HTTPS URL in an iframe on the NIT Trichy website, subject to the institute website's embedding/security policy:

```html
<iframe
  src="https://YOUR-GITHUB-USERNAME.github.io/nitt-ebook-portal/"
  title="NIT Tiruchirappalli Central Library E-Book Discovery Portal"
  width="100%"
  height="900"
  loading="lazy"
  style="border:0;"
></iframe>
```

Replace the example URL with the actual GitHub Pages URL.

## Update the collection in the future

1. Edit the **Total** sheet in the Excel workbook.
2. Keep the column headings unchanged: `S.No.`, `Title `, `Author`, `Edition`, `Year`, `Publisher`, `Subject `, `ISBN`, `eISBN`, `URL's/DOI`, `Remarks`.
3. Install Python packages once:

```bash
pip install pandas openpyxl
```

4. Run the converter, replacing the file name with your updated workbook:

```bash
python excel_to_json.py "Updated E-Book.xlsx"
```

5. The script updates `ebooks.json`. Commit and push the updated JSON file to GitHub. GitHub Pages will serve the updated catalogue.

The converter reads only the `Total` sheet. It does not merge the other sheets.

## Book cover retrieval

The portal tries:
1. Google Books API lookup by valid ISBN/eISBN.
2. Open Library cover lookup by valid ISBN/eISBN (large, medium and small cover sizes).
3. A Google Books title-and-author search when an e-book ISBN is not indexed.
4. A designed NIT e-book placeholder when no matching cover is available.

Missing-value text such as `None` is ignored as an ISBN. Returned images are checked before display, and broken external images revert to the placeholder. Not every title has a publicly indexed cover; a placeholder is expected for titles without a match.

The cover lookup runs in the browser as catalogue cards are displayed. It does not alter the Excel data. ISBN matches should be checked before relying on a returned cover. Cover availability, API quotas, image rights and external-service terms may vary.

### Other OPAC catalogues

There is no universal OPAC image API. A library OPAC can be added as an automatic cover source only if it provides a documented API, an allowed image endpoint, or permission for integration. Many OPACs block cross-origin browser requests or restrict automated extraction. Do not scrape OPAC pages or reuse protected cover images without permission. Provide the OPAC URL(s) to the library's IT team/developer for a permitted integration.

DOI is retained as an access/bibliographic link; it is not generally a direct book-cover identifier. ISBN/eISBN is the primary cover lookup key.

## Anonymous usage analytics (optional)

Analytics is disabled by default. The portal works without a Supabase account and without tracking.

To enable anonymous event counting:
1. Create a Supabase project owned by/approved for the institute.
2. Open its SQL Editor and run `supabase-setup.sql`.
3. In Supabase project settings, copy the Project URL and the **anon/public key**.
4. Put those two values in `config.js` and set `enabled: true`.
5. Redeploy the changed files.

Example:

```js
window.PORTAL_CONFIG = {
  analytics: {
    enabled: true,
    supabaseUrl: "https://YOUR-PROJECT.supabase.co",
    supabaseAnonKey: "YOUR_SUPABASE_ANON_PUBLIC_KEY"
  }
};
```

Never put a Supabase `service_role` key in this public website. The SQL deliberately allows anonymous inserts only and does not grant public read access. There is no admin dashboard in this project. Library-authorized administrators can view/export aggregate events from the Supabase console if permitted.

The current implementation uses a random session identifier stored in `sessionStorage` to estimate unique browsing sessions. It does not collect names, email addresses, roll numbers or login credentials. The analytics configuration should be reviewed by the institute's IT/privacy team before activation. Search phrases are recorded for queries of at least three characters and are truncated to 100 characters; avoid entering personal information in the search box.

## Important notes and limitations

- This is a static discovery catalogue. It does not authenticate users to publisher platforms or grant subscription access.
- Access depends on publisher subscription terms, IP access, proxy/SSO arrangements and the institute's network.
- Portal access-link clicks are measurable only after analytics is configured. Actual downloads/reading on publisher sites require publisher or COUNTER usage reports.
- The collection currently has 3,287 records in the supplied `Total` sheet. The source file has missing ISBNs for some records and some records have no DOI/URL; these have been retained rather than guessed.
- This portal uses text branding and does not include an official institute logo. Add an approved NIT Trichy logo file only after obtaining the correct official asset and permission.

## Responsive layout and Daily Discovery shelf

The landing area is designed to keep the institute heading, search, publisher/subject/year filters, daily featured books, and collection statistics together near the first screen on typical desktop and laptop displays. On smaller screens the layout stacks vertically and the filters adapt to touch-sized controls. The full catalogue remains scrollable and paginated.

The **Daily Discovery** shelf automatically selects between 5 and 10 titles at random from the complete catalogue. The selection and the number of books stay consistent during the same local calendar day and change automatically on the next day. No manual selection or database update is required. Its book covers can be browsed horizontally (swipe on touch screens or use the horizontal scrollbar). Covers are looked up from Google Books and Open Library where publicly available; a branded placeholder remains for titles without a matching public cover.
