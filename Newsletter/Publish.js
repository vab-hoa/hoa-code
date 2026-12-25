/**
 * Component B. A person runs this from the Newsletter Console spreadsheet.
 * Nothing publishes itself. The draft is resolved by name for the current
 * month. Homeowner mail is a Gmail draft in the clicking user's mailbox.
 */

function publishCurrentIssue() {
  var step = 'start';
  var docName = '';
  var ui = SpreadsheetApp.getUi();
  try {
    step = 'resolve current draft';
    var issue = currentIssue(new Date());
    var draft = findCurrentDraft(issue);
    var docId = draft.id;
    docName = draft.name;

    if (docId === CONFIG.TEMPLATE_ID) {
      ui.alert('Refusing to publish the template (' + CONFIG.TEMPLATE_ID + ').');
      return;
    }

    var pdfName = issue.name + ' Newsletter.pdf';

    step = 'editor note';
    var body = exportPlainText(docId);
    if (body.indexOf(CONFIG.EDITOR_NOTE_MARKER) !== -1) {
      ui.alert(
        'This draft still contains "' + CONFIG.EDITOR_NOTE_MARKER +
        '". Delete that block, then publish again.'
      );
      return;
    }

    step = 'email wording';
    assertEmailWording();

    step = 'export pdf';
    var bytes = exportPdf(docId);
    var newPages = pdfPageCount(bytes);
    Logger.log('Exported PDF bytes: ' + bytes.getBytes().length + ', pages: ' + newPages);

    step = 'resolve publish folder';
    var publishRoot = publishNewslettersFolder();
    var yearFolderId = findYearFolder(publishRoot.id, issue.year);

    step = 'page counts';
    var prior = previousIssue(issue);
    var priorFolderId = findYearFolder(publishRoot.id, prior.year);
    var priorPdf = priorFolderId ? findPdf(priorFolderId, prior.name + ' Newsletter.pdf') : null;
    var priorPages = priorPdf ? pdfPageCount(downloadFile(priorPdf.id)) : null;
    var existing = yearFolderId ? findPdf(yearFolderId, pdfName) : null;
    var existingPages = existing ? pdfPageCount(downloadFile(existing.id)) : null;

    step = 'confirm';
    var pageLine = 'This PDF is ' + newPages + ' pages; last month\'s was ' +
      (priorPages === null ? 'not found' : String(priorPages)) + '.';
    if (existingPages !== null) {
      pageLine += '\nThe PDF already in the folder for this month is ' + existingPages + ' pages.';
    }
    var go = ui.alert(
      'Publish newsletter',
      'Publish "' + docName + '" as "' + pdfName + '" to HOA Documents?\n\n' +
      'This is visible to every homeowner.\n\n' +
      pageLine + '\n\n' +
      (CONFIG.DRY_RUN ? 'DRY RUN is on. No PDF and no Gmail draft will be created.\n\n' : '') +
      'Cancel leaves everything unchanged.',
      ui.ButtonSet.OK_CANCEL
    );
    if (go !== ui.Button.OK) return;

    step = 'page-count guard';
    if (!confirmPageJump(ui, newPages, priorPages, existingPages)) return;

    step = 'existing pdf';
    var replace = false;
    if (existing) {
      var modified = existing.modifiedTime || 'unknown';
      var replaceAnswer = ui.alert(
        'PDF already exists',
        'A PDF with this name already exists (modified ' + modified + '). Replace it?\n\n' +
        'Cancel leaves the existing PDF in place.',
        ui.ButtonSet.OK_CANCEL
      );
      if (replaceAnswer !== ui.Button.OK) {
        ui.alert('Publish cancelled. The existing PDF was not changed.');
        return;
      }
      replace = true;
    }

    if (!yearFolderId) {
      step = 'create publish year folder';
      yearFolderId = ensureYearFolder(publishRoot.id, issue.year);
    }

    step = 'write pdf';
    var pdf = writePdf(yearFolderId, pdfName, bytes, existing, replace, issue.name, docId);
    step = 'share pdf';
    sharePdfWithLink(pdf.id, issue.name);
    step = 'gmail draft';
    var draftUrl = createHomeownerDraft(issue, pdf);
    step = 'revoke bot';
    revokeBotOnFile(docId, 'REVOKED');

    logEvent('DRAFT_EMAILED', issue.name, docId, pdf.id || '', CONFIG.DRY_RUN ? 'DRY_RUN' : 'OK', draftUrl);
    ui.alert(
      'Publish finished' + (CONFIG.DRY_RUN ? ' (dry run)' : ''),
      'PDF: ' + (pdf.url || '(not created)') + '\n\nGmail draft: ' + draftUrl
    );
  } catch (err) {
    failRun(step, docName, err);
    ui.alert('Publish failed at ' + step + '.\n\n' + (err.message || err));
  }
}

/** The Google Doc named for this month under Communications/Newsletters/YYYY. */
function findCurrentDraft(issue) {
  var root = draftNewslettersFolder();
  var yearFolderId = findYearFolder(root.id, issue.year);
  if (!yearFolderId) {
    throw new Error('No ' + issue.year + ' folder under Communications/Newsletters');
  }
  var docs = findIssueFiles(yearFolderId, issue.name).filter(function (file) {
    return file.mimeType === DOC_MIME;
  });
  if (docs.length !== 1) {
    throw new Error(
      'Expected one Google Doc whose name starts with "' + issue.name +
      '" in Communications/Newsletters/' + issue.year + ', found ' + docs.length
    );
  }
  return docs[0];
}

/**
 * A jump of 2 or more pages is the blank-tail artifact.
 * Compare with last month, and with the PDF already stored for this month.
 */
function confirmPageJump(ui, newPages, priorPages, existingPages) {
  var jumps = [];
  if (priorPages !== null && newPages >= priorPages + 2) {
    jumps.push('last month (' + priorPages + ' pages)');
  }
  if (existingPages !== null && newPages >= existingPages + 2) {
    jumps.push('the PDF already stored for this month (' + existingPages + ' pages)');
  }
  if (jumps.length === 0) return true;
  var answer = ui.alert(
    'Page count jumped',
    'This PDF is ' + newPages + ' pages, which is at least 2 more than ' +
    jumps.join(' and ') + '.\n\n' +
    'That is the blank-tail signature. Publish anyway?\n\n' +
    'Cancel leaves everything unchanged.',
    ui.ButtonSet.OK_CANCEL
  );
  return answer === ui.Button.OK;
}

function exportPlainText(docId) {
  var url = 'https://www.googleapis.com/drive/v3/files/' + docId +
    '/export?mimeType=' + encodeURIComponent('text/plain') +
    '&supportsAllDrives=true';
  var response = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Doc text export HTTP ' + response.getResponseCode());
  }
  return response.getContentText();
}

function downloadFile(fileId) {
  var url = 'https://www.googleapis.com/drive/v3/files/' + fileId +
    '?alt=media&supportsAllDrives=true';
  var response = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Download HTTP ' + response.getResponseCode() + ' for ' + fileId);
  }
  return response.getBlob();
}

/** Count /Type /Page in a Google-exported PDF. /Type /Pages is not a page. */
function pdfPageCount(blob) {
  var text = blob.getDataAsString();
  var matches = text.match(/\/Type\s*\/Page(?!s)/g);
  return matches ? matches.length : 0;
}

function exportPdf(docId) {
  var url = 'https://www.googleapis.com/drive/v3/files/' + docId +
    '/export?mimeType=' + encodeURIComponent('application/pdf') +
    '&supportsAllDrives=true';
  var response = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('PDF export HTTP ' + response.getResponseCode() + ' ' + response.getContentText().slice(0, 300));
  }
  return response.getBlob().setName('export.pdf');
}

function findPdf(folderId, pdfName) {
  var matches = listChildren(folderId).filter(function (file) {
    return file.name === pdfName;
  });
  if (matches.length > 1) {
    throw new Error('More than one file named "' + pdfName + '" in the publish folder');
  }
  return matches.length === 1 ? matches[0] : null;
}

function writePdf(yearFolderId, pdfName, bytes, existing, replace, issueName, docId) {
  if (!yearFolderId || CONFIG.DRY_RUN) {
    logEvent(replace ? 'WOULD_REPLACE' : 'WOULD_PUBLISH', issueName, docId, existing ? existing.id : '',
      'DRY_RUN', pdfName);
    return {
      id: existing ? existing.id : '',
      url: '(dry run, PDF not written)'
    };
  }
  if (replace && existing) {
    Drive.Files.update({}, existing.id, bytes, { supportsAllDrives: true });
    logEvent('REPLACED', issueName, docId, existing.id, 'OK', pdfName);
    return {
      id: existing.id,
      url: 'https://drive.google.com/file/d/' + existing.id + '/view'
    };
  }
  var created = Drive.Files.create({
    name: pdfName,
    mimeType: 'application/pdf',
    parents: [yearFolderId]
  }, bytes, { supportsAllDrives: true, fields: 'id' });
  logEvent('PUBLISHED', issueName, docId, created.id, 'OK', pdfName);
  return {
    id: created.id,
    url: 'https://drive.google.com/file/d/' + created.id + '/view'
  };
}

function sharePdfWithLink(pdfId, issueName) {
  if (!pdfId || CONFIG.DRY_RUN) {
    logEvent('WOULD_GRANT', issueName, '', pdfId || '', 'DRY_RUN', 'anyone reader on PDF only');
    return;
  }
  Drive.Permissions.create({
    type: 'anyone',
    role: 'reader',
    allowFileDiscovery: false
  }, pdfId, { supportsAllDrives: true, fields: 'id' });
}

function assertEmailWording() {
  if (CONFIG.EMAIL_INTRO.indexOf('[Paste') === 0 || CONFIG.EMAIL_SIGNOFF.indexOf('[Paste') === 0) {
    throw new Error(
      'EMAIL_INTRO and EMAIL_SIGNOFF in Config.js still hold placeholders. ' +
      'Paste the previous month\'s wording before publishing.'
    );
  }
}

function createHomeownerDraft(issue, pdf) {
  var link = pdf.url;
  var html = '<p>' + escapeHtml(CONFIG.EMAIL_INTRO) + '</p>' +
    '<p><a href="' + link + '">' + escapeHtml(issue.name) + ' Newsletter</a></p>' +
    '<p>' + escapeHtml(CONFIG.EMAIL_SIGNOFF) + '</p>';
  var plain = CONFIG.EMAIL_INTRO + '\n\n' + link + '\n\n' + CONFIG.EMAIL_SIGNOFF;
  var subject = 'Villas at the Boulders — ' + issue.name + ' Newsletter';
  if (CONFIG.DRY_RUN) {
    return '(dry run, Gmail draft not created) To: ' + CONFIG.RECIPIENTS.join(', ');
  }
  var draft = GmailApp.createDraft(CONFIG.RECIPIENTS.join(','), subject, plain, { htmlBody: html });
  return 'https://mail.google.com/mail/u/0/#drafts?compose=' + draft.getId();
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
