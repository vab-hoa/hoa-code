# Newsletter

Apps Script that creates the monthly newsletter draft, publishes a PDF when a person says so, and keeps `grok@wmbuck.net` on the current draft only.

It runs in Google Workspace as `admin@villasboulders.org`. It does not use a machine in Dee's house.

`DRY_RUN` in `Config.js` is `true`. A dry run reads Drive, can export PDF bytes, writes the log sheet, and emails `admin@`. It does not copy a doc, create a folder, write a PDF, change a permission, or create a Gmail draft.

## One project: Newsletter Console

The project is bound to a spreadsheet named **Newsletter Console** in HOA Board Documents. That spreadsheet is the only home for both jobs:

- the time triggers (`createMonthlyDraft` on the 20th, `cleanupBackstop` daily)
- the **Newsletter → Publish current issue** menu

Publish looks up the current month's Google Doc by name under `Communications/Newsletters/YYYY`. It does not use the active document.

A container-bound script is not copied when its document is copied. Binding this project to the template, or to a monthly draft, does not put a menu on next month's issue. Do not move the script back onto a Doc.

## What already exists

- Template: `Communications/Newsletters/Templates/Newsletter Template` (`1tCQ3fqEEu9k-5Tjb8dkonlBXTINp6BZbeEgzbheGx64`). The script copies that id. If the file is missing, trashed, or not named `Newsletter Template`, the run fails. It does not search for another file by name. `1NpPyaoU-xq-ObknIhFZ9LnM-W8bgKwzRFVEgUwdsNUc` is in the trash.
- January 2027 draft: `1OmK0g_jqOPizcvodWLn8cheqVfWSHjkrSlz6ZWiYj4U`. The first run that should create a file is **2027-01-20**, for **February 2027**. A run before that must log `EXISTS` for January and must not create a second January doc. It refreshes the bot's writer grant on January only when that grant is missing.
- `grok@wmbuck.net` has reader on `HOA Documents/Newsletters`. This script does not grant that and does not revoke it. The stale sweep only walks `Communications/Newsletters`.

December 2027 rolls to January 2028. The script creates `Communications/Newsletters/2028` when a listing shows that folder is missing, and does the same for `Newsletters/2028` in HOA Documents. It does not keep a list of years.

## Deploy

1. In HOA Board Documents, create a spreadsheet named `Newsletter Console`. Do not put a script on the template doc. If one was opened there, remove it so there is a single project.
2. Extensions → Apps Script on the console spreadsheet. Note the script id.
3. From this directory, with clasp logged in as `admin@`:

   ```
   clasp clone <scriptId> --rootDir .
   ```

   If clone would overwrite these files, create `.clasp.json` by hand (`scriptId`, `rootDir` `.`) and `clasp push`. `.clasp.json` is gitignored.

4. In the Apps Script editor, enable the Drive advanced service if the push did not turn it on (it is declared in `appsscript.json`).
5. Run `installTriggers` once from the editor as `admin@`. That installs the monthly draft trigger (day 20, 09:00 America/Denver) and the daily backstop (07:00).
6. Run `createMonthlyDraft` once while `DRY_RUN` is true. Expect an `EXISTS` row for January 2027, `WOULD_*` rows, an email to `admin@`, and no new file.
7. Paste the previous month's email wording into `EMAIL_INTRO` and `EMAIL_SIGNOFF`. Publish will not create a homeowner draft while those still start with `[Paste`.
8. Flip `DRY_RUN` to `false` only after that dry run looks right. Push again.

Reload the console spreadsheet. **Newsletter → Publish current issue** exports the current month's draft, shows the PDF page count against last month's, and asks a second time if the new count is at least 2 pages higher. That jump is the blank-tail artifact.

Publish runs as the person who clicks the menu. The Gmail draft lands in that person's mailbox. The script never sends homeowner mail. Admin failure mail uses `MailApp` (`script.send_mail`), not `gmail.send`.

## Log

`Newsletter Automation Log` in the HOA Board Documents shared drive. One row per event. It is a different file from the console spreadsheet.
