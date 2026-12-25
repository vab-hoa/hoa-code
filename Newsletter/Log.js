/**
 * Durable log in HOA Board Documents. Apps Script's own execution log expires.
 */

var LOG_HEADER = [
  'timestamp', 'event', 'target month', 'doc id', 'pdf id', 'actor', 'status', 'detail'
];

function logEvent(event, targetMonth, docId, pdfId, status, detail) {
  var sheet = getLogSheet();
  var actor = '';
  try {
    actor = Session.getActiveUser().getEmail() || '';
  } catch (e) {
    actor = '';
  }
  sheet.appendRow([
    new Date(),
    event,
    targetMonth || '',
    docId || '',
    pdfId || '',
    actor,
    status || '',
    detail || ''
  ]);
}

function getLogSheet() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('LOG_SHEET_ID');
  if (id) {
    try {
      return ensureLogHeader(SpreadsheetApp.openById(id).getSheets()[0]);
    } catch (err) {
      props.deleteProperty('LOG_SHEET_ID');
    }
  }
  var existing = findLogSpreadsheet();
  if (existing) {
    props.setProperty('LOG_SHEET_ID', existing.id);
    return ensureLogHeader(SpreadsheetApp.openById(existing.id).getSheets()[0]);
  }
  id = createLogSpreadsheet();
  props.setProperty('LOG_SHEET_ID', id);
  return ensureLogHeader(SpreadsheetApp.openById(id).getSheets()[0]);
}

/** Drive's search index lags behind a file we just created, which used to make
 *  the next logEvent create a second spreadsheet. The id is cached in script
 *  properties so the log stays in one place. */
function ensureLogHeader(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(LOG_HEADER);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findLogSpreadsheet() {
  var q = "name = '" + CONFIG.LOG_SHEET_NAME.replace(/'/g, "\\'") +
    "' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false";
  var res = Drive.Files.list({
    q: q,
    corpora: 'drive',
    driveId: CONFIG.BOARD_DRIVE_ID,
    includeItemsFromAllDrives: true,
    supportsAllDrives: true,
    fields: 'files(id, name, createdTime)',
    pageSize: 10
  });
  var files = res.files || [];
  if (files.length > 1) {
    files.sort(function (a, b) {
      return String(a.createdTime || '').localeCompare(String(b.createdTime || ''));
    });
    Logger.log('WARNING: multiple "' + CONFIG.LOG_SHEET_NAME +
      '" spreadsheets; using the oldest (' + files[0].id + ')');
  }
  return files.length > 0 ? files[0] : null;
}

function createLogSpreadsheet() {
  var created = Drive.Files.create({
    name: CONFIG.LOG_SHEET_NAME,
    mimeType: 'application/vnd.google-apps.spreadsheet',
    parents: [CONFIG.BOARD_DRIVE_ID]
  }, null, { supportsAllDrives: true, fields: 'id' });
  return created.id;
}

function notifyAdmin(subject, body) {
  MailApp.sendEmail(CONFIG.ADMIN_EMAIL, subject, body);
}

function failRun(step, targetMonth, err) {
  var message = step + ': ' + (err && err.message ? err.message : String(err));
  try {
    logEvent('FAILED', targetMonth, '', '', 'FAILED', message);
  } catch (logErr) {
    Logger.log('Could not write failure log: ' + logErr);
  }
  try {
    notifyAdmin(
      'Newsletter automation FAILED',
      'Step: ' + step + '\n\n' + message + '\n\nDRY_RUN=' + CONFIG.DRY_RUN
    );
  } catch (mailErr) {
    Logger.log('Could not email admin: ' + mailErr);
  }
}
