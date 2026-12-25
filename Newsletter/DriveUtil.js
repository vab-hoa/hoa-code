/**
 * Shared Drive helpers. All listing is by parent id and name.
 * Year folders are never looked up by a hardcoded id.
 * This file never reads or writes HOA Documents permissions for the bot.
 */

var DOC_MIME = 'application/vnd.google-apps.document';
var FOLDER_MIME = 'application/vnd.google-apps.folder';

var MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function denverParts(date) {
  var stamp = Utilities.formatDate(date, 'America/Denver', 'yyyy-MM');
  var bits = stamp.split('-');
  return { year: Number(bits[0]), month: Number(bits[1]) };
}

/** The issue a person publishes: the calendar month in America/Denver. */
function currentIssue(date) {
  var parts = denverParts(date || new Date());
  return issueLabel(parts.year, parts.month);
}

function previousIssue(issue) {
  var month = issue.month - 1;
  var year = issue.year;
  if (month === 0) {
    month = 12;
    year = year - 1;
  }
  return issueLabel(year, month);
}

/** Target issue is the month after "today" in America/Denver. December rolls the year. */
function nextIssue(date) {
  var parts = denverParts(date || new Date());
  var month = parts.month + 1;
  var year = parts.year;
  if (month === 13) {
    month = 1;
    year = year + 1;
  }
  return issueLabel(year, month);
}

function issueLabel(year, month) {
  return {
    year: year,
    month: month,
    name: MONTH_NAMES[month - 1] + ' ' + year
  };
}

function listChildren(parentId) {
  var files = [];
  var token = null;
  do {
    var res = Drive.Files.list({
      q: "'" + parentId + "' in parents and trashed = false",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      corpora: 'allDrives',
      fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, createdTime)',
      pageSize: 200,
      pageToken: token
    });
    files = files.concat(res.files || []);
    token = res.nextPageToken;
  } while (token);
  return files;
}

function requireChildFolder(parentId, name) {
  var matches = listChildren(parentId).filter(function (file) {
    return file.name === name && file.mimeType === FOLDER_MIME;
  });
  if (matches.length !== 1) {
    throw new Error(
      'Expected exactly one folder named "' + name + '" under ' + parentId +
      ', found ' + matches.length
    );
  }
  return matches[0];
}

/** Listing only. Does not create. Returns null when the year folder is absent. */
function findYearFolder(parentId, year) {
  var name = String(year);
  var matches = listChildren(parentId).filter(function (file) {
    return file.name === name && file.mimeType === FOLDER_MIME;
  });
  if (matches.length > 1) {
    throw new Error('Multiple folders named "' + name + '" under ' + parentId);
  }
  return matches.length === 1 ? matches[0].id : null;
}

/**
 * Return the year-folder id. Create it only when a listing proves it is absent.
 * In DRY_RUN, a missing folder is not created; the id comes back null.
 */
function ensureYearFolder(parentId, year) {
  var existing = findYearFolder(parentId, year);
  if (existing) return existing;
  var name = String(year);
  if (CONFIG.DRY_RUN) {
    logEvent('WOULD_CREATE', name, '', '', 'DRY_RUN', 'year folder under ' + parentId);
    return null;
  }
  var created = Drive.Files.create({
    name: name,
    mimeType: FOLDER_MIME,
    parents: [parentId]
  }, null, { supportsAllDrives: true, fields: 'id' });
  logEvent('CREATED', name, created.id, '', 'OK', 'year folder');
  return created.id;
}

function draftNewslettersFolder() {
  return requireChildFolder(CONFIG.COMMUNICATIONS_FOLDER_ID, CONFIG.DRAFT_ROOT_NAME);
}

function publishNewslettersFolder() {
  var rootId = CONFIG.PUBLISH_DRIVE_ID;
  return requireChildFolder(rootId, CONFIG.PUBLISH_ROOT);
}

function filePrefixMatches(fileName, issueName) {
  return fileName === issueName || fileName.indexOf(issueName + ' ') === 0 ||
    fileName.indexOf(issueName + '.') === 0;
}

function grantBotWriter(fileId) {
  if (CONFIG.DRY_RUN) {
    logEvent('WOULD_GRANT', '', fileId, '', 'DRY_RUN', 'writer ' + CONFIG.BOT_EMAIL);
    return { dryRun: true };
  }
  try {
    var created = Drive.Permissions.create({
      type: 'user',
      role: 'writer',
      emailAddress: CONFIG.BOT_EMAIL
    }, fileId, {
      supportsAllDrives: true,
      sendNotificationEmail: false,
      fields: 'id'
    });
    logEvent('GRANTED', '', fileId, '', 'OK', 'writer ' + CONFIG.BOT_EMAIL + ' permission ' + created.id);
    return created;
  } catch (err) {
    throw new Error(
      'Bot grant failed for ' + fileId +
      '. Board Documents may have domainUsersOnly turned on. ' +
      (err.message || err)
    );
  }
}

function listPermissions(fileId) {
  var perms = [];
  var token = null;
  do {
    var res = Drive.Permissions.list(fileId, {
      supportsAllDrives: true,
      fields: 'nextPageToken, permissions(id, emailAddress, role, type)',
      pageSize: 100,
      pageToken: token
    });
    perms = perms.concat(res.permissions || []);
    token = res.nextPageToken;
  } while (token);
  return perms;
}

/**
 * Walk Communications/Newsletters year folders and one level below them.
 * Never opens HOA Documents. keepFileId is the one draft the bot may hold.
 */
function collectDraftTree(newslettersFolderId) {
  var items = [];
  var years = listChildren(newslettersFolderId).filter(function (file) {
    return file.mimeType === FOLDER_MIME;
  });
  years.forEach(function (yearFolder) {
    if (yearFolder.name === CONFIG.FORBIDDEN_FOLDER_NAME) {
      throw new Error('Forbidden folder is back: ' + yearFolder.name + ' ' + yearFolder.id);
    }
    items.push(yearFolder);
    listChildren(yearFolder.id).forEach(function (child) {
      items.push(child);
      if (child.mimeType === FOLDER_MIME) {
        listChildren(child.id).forEach(function (nested) {
          items.push(nested);
        });
      }
    });
  });
  return items;
}

function revokeBotOnItem(item, keepFileId) {
  if (item.id === keepFileId && item.mimeType !== FOLDER_MIME) return 0;
  var removed = 0;
  listPermissions(item.id).forEach(function (perm) {
    if ((perm.emailAddress || '').toLowerCase() !== CONFIG.BOT_EMAIL.toLowerCase()) return;
    if (CONFIG.DRY_RUN) {
      logEvent('WOULD_REVOKE', '', item.id, '', 'DRY_RUN', item.name + ' ' + perm.role);
      removed++;
      return;
    }
    Drive.Permissions.remove(item.id, perm.id, { supportsAllDrives: true });
    removed++;
  });
  return removed;
}

function sweepStaleBotGrants(keepFileId) {
  var root = draftNewslettersFolder();
  var removed = 0;
  collectDraftTree(root.id).forEach(function (item) {
    removed += revokeBotOnItem(item, keepFileId);
  });
  logEvent(
    CONFIG.DRY_RUN ? 'WOULD_REVOKE_STALE' : 'REVOKED_STALE',
    '',
    keepFileId || '',
    '',
    CONFIG.DRY_RUN ? 'DRY_RUN' : 'OK',
    String(removed)
  );
  return removed;
}

function revokeBotOnFile(fileId, eventName) {
  var removed = 0;
  listPermissions(fileId).forEach(function (perm) {
    if ((perm.emailAddress || '').toLowerCase() !== CONFIG.BOT_EMAIL.toLowerCase()) return;
    if (CONFIG.DRY_RUN) {
      logEvent('WOULD_REVOKE', '', fileId, '', 'DRY_RUN', perm.role);
      removed++;
      return;
    }
    Drive.Permissions.remove(fileId, perm.id, { supportsAllDrives: true });
    removed++;
  });
  if (!CONFIG.DRY_RUN) {
    logEvent(eventName || 'REVOKED', '', fileId, '', 'OK', String(removed));
  }
  return removed;
}

function olderThanDays(file, days) {
  var raw = file.modifiedTime || file.createdTime;
  if (!raw) return false;
  var then = new Date(raw).getTime();
  return (Date.now() - then) > days * 24 * 60 * 60 * 1000;
}
