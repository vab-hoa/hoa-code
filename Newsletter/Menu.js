/**
 * This project is bound to the Newsletter Console spreadsheet in Board Documents.
 * A container-bound script is not copied when its document is copied, so the
 * Publish menu must not live on the template or on a monthly draft.
 * Time triggers and the console onEdit trigger are installed on this same
 * project, as admin@.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Newsletter')
    .addItem('Publish current issue…', 'publishCurrentIssue')
    .addSeparator()
    .addItem('Create next draft', 'menuCreateDraft')
    .addItem('Run backstop now', 'menuBackstop')
    .addSeparator()
    .addItem('Set up console buttons', 'setupConsole')
    .addItem('Install / repair triggers', 'menuInstallTriggers')
    .addToUi();
}

/** Confirmation, then run. Dialogs need the menu context; triggers can't show them. */
function menuCreateDraft() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert(
    'Create the next draft?',
    'Copies the template into Communications/Newsletters/<year> for the next month.\n\n' +
    'If that month already exists, nothing is created and the log records EXISTS.',
    ui.ButtonSet.OK_CANCEL
  );
  if (answer !== ui.Button.OK) return;
  report_('createMonthlyDraft');
}

function menuBackstop() {
  report_('cleanupBackstop');
}

function menuInstallTriggers() {
  report_('installTriggers');
}

function report_(fn) {
  var ui = SpreadsheetApp.getUi();
  try {
    runConsoleAction_(fn);
    ui.alert(fn + ' finished.\n\nDetails are in the Newsletter Automation Log spreadsheet.');
  } catch (err) {
    ui.alert(fn + ' failed at ' + (err.message || err));
  }
}

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    var handler = trigger.getHandlerFunction();
    if (handler === 'createMonthlyDraft' || handler === 'cleanupBackstop' ||
        handler === 'onConsoleEdit') {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger('createMonthlyDraft')
    .timeBased()
    .onMonthDay(20)
    .atHour(9)
    .create();

  ScriptApp.newTrigger('cleanupBackstop')
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .create();

  // Installable onEdit: runs as admin@, so any board editor can use the
  // console checkboxes without authorising the script themselves.
  ScriptApp.newTrigger('onConsoleEdit')
    .forSpreadsheet(CONFIG.CONSOLE_ID)
    .onEdit()
    .create();

  Logger.log('Triggers installed: createMonthlyDraft day 20 09:00, cleanupBackstop daily 07:00, onConsoleEdit on the console sheet');
}
