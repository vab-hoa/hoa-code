/**
 * Component C. Publish calls revokeBotOnFile directly.
 * cleanupBackstop is the daily trigger for a grant that outlived its issue.
 * The walk stays inside Communications/Newsletters. HOA Documents is not touched,
 * so the bot's reader grant on the published Newsletters folder stays.
 */

function cleanupBackstop() {
  var step = 'walk drafts';
  try {
    var root = draftNewslettersFolder();
    var revokedNames = [];
    collectDraftTree(root.id).forEach(function (item) {
      if (item.mimeType === FOLDER_MIME) return;
      if (!olderThanDays(item, CONFIG.BACKSTOP_DAYS)) return;
      var hit = botPermission(item.id);
      if (!hit) return;
      if (CONFIG.DRY_RUN) {
        logEvent('WOULD_BACKSTOP_REVOKE', '', item.id, '', 'DRY_RUN', item.name);
        revokedNames.push(item.name + ' (dry run)');
        return;
      }
      Drive.Permissions.remove(item.id, hit.id, { supportsAllDrives: true });
      logEvent('BACKSTOP_REVOKED', '', item.id, '', 'OK', item.name);
      revokedNames.push(item.name);
    });
    if (revokedNames.length > 0) {
      notifyAdmin(
        'Newsletter bot grant revoked by backstop' + (CONFIG.DRY_RUN ? ' (dry run)' : ''),
        'Editor grants for ' + CONFIG.BOT_EMAIL + ' older than ' +
        CONFIG.BACKSTOP_DAYS + ' days:\n\n' + revokedNames.join('\n')
      );
    }
  } catch (err) {
    failRun(step, '', err);
  }
}

function botPermission(fileId) {
  var found = null;
  listPermissions(fileId).forEach(function (perm) {
    if ((perm.emailAddress || '').toLowerCase() === CONFIG.BOT_EMAIL.toLowerCase()) found = perm;
  });
  return found;
}
