/**
 * Action panel on the Newsletter Console sheet.
 *
 * Checkbox in column A runs the action in column B. The click is handled by an
 * INSTALLABLE onEdit trigger (created by installTriggers), so it runs as
 * admin@villasboulders.org for anyone who can edit the sheet — a board member
 * does not need to authorise the script themselves.
 *
 * Publish is deliberately NOT here: it needs confirmation dialogs, and dialogs
 * are unavailable inside a trigger. Publish stays on the Newsletter menu, where
 * it runs as the person clicking.
 */

var CONSOLE_SHEET = 'Console';

var CONSOLE_ACTIONS = [
  { row: 4, label: 'Create the next monthly draft', fn: 'createMonthlyDraft',
    note: 'Copies the template into Communications/Newsletters/<year>. Creates nothing if the month already exists.' },
  { row: 5, label: 'Run the stale-grant backstop', fn: 'cleanupBackstop',
    note: 'Revokes any editor grant held by the drafting bot that is older than the backstop window.' },
  { row: 6, label: 'Install / repair triggers', fn: 'installTriggers',
    note: 'Re-creates the monthly draft trigger, the daily backstop, and the button handler.' }
];

function setupConsole() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(CONSOLE_SHEET) || ss.insertSheet(CONSOLE_SHEET, 0);

  sh.clear();
  sh.setColumnWidth(1, 40);
  sh.setColumnWidth(2, 320);
  sh.setColumnWidth(3, 170);
  sh.setColumnWidth(4, 420);

  sh.getRange('B1').setValue('Newsletter Console').setFontSize(16).setFontWeight('bold');
  sh.getRange('B2')
    .setValue('Tick a box to run that action. Publish is on the Newsletter menu, because it asks for confirmation.')
    .setFontStyle('italic');

  sh.getRange('A3:D3')
    .setValues([['', 'Action', 'Last run', 'Result']])
    .setFontWeight('bold')
    .setBackground('#f1f3f4');

  CONSOLE_ACTIONS.forEach(function (action) {
    sh.getRange(action.row, 1).insertCheckboxes();
    sh.getRange(action.row, 2).setValue(action.label);
    sh.getRange(action.row, 4).setValue(action.note).setFontSize(9).setFontColor('#666666');
  });

  sh.getRange('B8').setValue('Publish a finished issue:  Newsletter ▸ Publish current issue…')
    .setFontWeight('bold');
  sh.getRange('B9').setValue('Log: the "Newsletter Automation Log" spreadsheet in Board Documents.')
    .setFontSize(9).setFontColor('#666666');
  sh.getRange('B10').setValue('DRY_RUN is set in Config.js. While true, nothing is created or published.')
    .setFontSize(9).setFontColor('#666666');

  sh.setFrozenRows(3);
  SpreadsheetApp.getActiveSpreadsheet().setActiveSheet(sh);
}

/** Installable onEdit. Runs as the trigger owner (admin@), not the clicker. */
function onConsoleEdit(e) {
  if (!e || !e.range) return;
  if (e.range.getSheet().getName() !== CONSOLE_SHEET) return;
  if (e.range.getColumn() !== 1) return;
  if (String(e.value).toUpperCase() !== 'TRUE') return;

  var row = e.range.getRow();
  var action = CONSOLE_ACTIONS.filter(function (a) { return a.row === row; })[0];
  if (!action) return;

  e.range.setValue(false);

  var sh = e.range.getSheet();
  sh.getRange(row, 3).setValue(new Date());
  sh.getRange(row, 4).setValue('running…');
  SpreadsheetApp.flush();

  try {
    runConsoleAction_(action.fn);
    sh.getRange(row, 4).setValue('done').setFontColor('#0b8043');
  } catch (err) {
    sh.getRange(row, 4).setValue('FAILED: ' + (err.message || err)).setFontColor('#c5221f');
  }
}

function runConsoleAction_(fn) {
  if (fn === 'createMonthlyDraft') return createMonthlyDraft();
  if (fn === 'cleanupBackstop') return cleanupBackstop();
  if (fn === 'installTriggers') return installTriggers();
  throw new Error('Unknown console action: ' + fn);
}
