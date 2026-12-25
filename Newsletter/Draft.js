/**
 * Component A. Time trigger on the 20th creates next month's draft.
 * The first live create is February 2027 on 2027-01-20.
 * A run before that finds January 2027 and must not copy the template.
 */

function createMonthlyDraft() {
  var step = 'start';
  var targetName = '';
  try {
    step = 'target month';
    var issue = nextIssue(new Date());
    targetName = issue.name;

    step = 'resolve Communications/Newsletters';
    var newsletters = draftNewslettersFolder();

    step = 'resolve year folder ' + issue.year;
    var yearFolderId = ensureYearFolder(newsletters.id, issue.year);

    step = 'collision check';
    var existing = yearFolderId ? findIssueFiles(yearFolderId, issue.name) : [];
    var googleDoc = existing.filter(function (file) { return file.mimeType === DOC_MIME; })[0];
    if (googleDoc) {
      keepExistingDoc(issue, googleDoc);
      return;
    }
    if (existing.length > 0) {
      logEvent('EXISTS_DOCX', issue.name, existing[0].id, '', 'OK', existing[0].name);
      notifyAdmin(
        'Newsletter draft needs a Google Doc',
        'A .docx newsletter for ' + issue.name +
        ' already exists but the automation needs a Google Doc. Convert, rename, or delete it.\n\n' +
        existing[0].id
      );
      return;
    }

    step = 'copy template';
    var doc = copyTemplate(issue, yearFolderId);
    step = 'grant bot';
    grantBotWriter(doc.id);
    step = 'stale sweep';
    sweepStaleBotGrants(doc.id);
    step = 'notify';
    notifyAdmin(
      'Newsletter draft ready: ' + issue.name + (CONFIG.DRY_RUN ? ' (dry run)' : ''),
      (CONFIG.DRY_RUN ? 'DRY RUN. Nothing was created.\n\n' : '') +
      issue.name + ' Newsletter\n' + doc.url
    );
  } catch (err) {
    failRun(step, targetName, err);
  }
}

function keepExistingDoc(issue, googleDoc) {
  logEvent('EXISTS', issue.name, googleDoc.id, '', 'OK', googleDoc.name);
  var grantMissing = !botPermission(googleDoc.id);
  var isLiveJanuary = googleDoc.id === CONFIG.JANUARY_2027_DOC_ID;
  if (!isLiveJanuary || grantMissing) {
    grantBotWriter(googleDoc.id);
  }
  sweepStaleBotGrants(googleDoc.id);
  notifyAdmin(
    'Newsletter draft already exists: ' + issue.name + (CONFIG.DRY_RUN ? ' (dry run)' : ''),
    'No new document was created.\n\n' +
    googleDoc.name + '\nhttps://docs.google.com/document/d/' + googleDoc.id + '/edit'
  );
}

function findIssueFiles(folderId, issueName) {
  return listChildren(folderId).filter(function (file) {
    return file.mimeType !== FOLDER_MIME && filePrefixMatches(file.name, issueName);
  });
}

function copyTemplate(issue, yearFolderId) {
  var title = issue.name + ' Newsletter';
  var template = resolveTemplate();
  if (template.id === CONFIG.JANUARY_2027_DOC_ID) {
    throw new Error('Refusing to copy the January 2027 draft');
  }
  if (!yearFolderId) {
    logEvent('WOULD_CREATE', issue.name, template.id, '', 'DRY_RUN', 'copy template as ' + title);
    return {
      id: '',
      url: '(dry run, year folder ' + issue.year + ' does not exist yet)'
    };
  }
  if (CONFIG.DRY_RUN) {
    logEvent('WOULD_CREATE', issue.name, template.id, '', 'DRY_RUN', 'copy template as ' + title);
    return {
      id: '',
      url: '(dry run, template ' + template.id + ' was not copied)'
    };
  }
  var copied = Drive.Files.copy({
    name: title,
    parents: [yearFolderId]
  }, template.id, { supportsAllDrives: true, fields: 'id, name' });
  var url = 'https://docs.google.com/document/d/' + copied.id + '/edit';
  logEvent('CREATED', issue.name, copied.id, '', 'OK', url);
  return { id: copied.id, url: url };
}

/**
 * The configured id only. A wrong name, a trash hit, or a missing file is a
 * hard failure. Do not search Communications/Newsletters for another template.
 */
function resolveTemplate() {
  var meta = getFileIfPresent(CONFIG.TEMPLATE_ID);
  if (!meta || meta.trashed) {
    throw new Error(
      'Template id ' + CONFIG.TEMPLATE_ID +
      ' is missing or in the trash. Refusing to look up "Newsletter Template" by name.'
    );
  }
  if (meta.name !== CONFIG.TEMPLATE_NAME) {
    throw new Error(
      'Template id ' + CONFIG.TEMPLATE_ID + ' is named "' + meta.name +
      '", expected "' + CONFIG.TEMPLATE_NAME + '". Refusing to copy it.'
    );
  }
  return meta;
}

function getFileIfPresent(fileId) {
  if (!fileId) return null;
  try {
    return Drive.Files.get(fileId, {
      supportsAllDrives: true,
      fields: 'id, name, mimeType, trashed'
    });
  } catch (err) {
    return null;
  }
}
