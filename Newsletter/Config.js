/**
 * Newsletter automation configuration.
 * Logic files read CONFIG. They do not hardcode folders, addresses, or the bot.
 *
 * DRY_RUN stays true until Dee has watched a full dry run.
 * Admin notices use MailApp (script.send_mail). Homeowner mail is
 * GmailApp.createDraft only. There is no gmail.send scope.
 */
var CONFIG = {
  TEMPLATE_NAME: 'Newsletter Template',
  TEMPLATE_ID: '1tCQ3fqEEu9k-5Tjb8dkonlBXTINp6BZbeEgzbheGx64',
  /** 1NpPyaoU-xq-ObknIhFZ9LnM-W8bgKwzRFVEgUwdsNUc is in the trash. Do not use it. */
  /** Live January issue. Never copy this id and never overwrite it. */
  JANUARY_2027_DOC_ID: '1OmK0g_jqOPizcvodWLn8cheqVfWSHjkrSlz6ZWiYj4U',

  BOT_EMAIL: 'grok@wmbuck.net',

  COMMUNICATIONS_FOLDER_ID: '1zILbRY783f5wjbP4SCJKilaSo955cs-2',
  DRAFT_ROOT_NAME: 'Newsletters',
  TEMPLATES_FOLDER_NAME: 'Templates',
  FORBIDDEN_FOLDER_NAME: 'Newsletter Drafts',

  BOARD_DRIVE_ID: '0AExYZWmfRm9JUk9PVA',
  PUBLISH_DRIVE_ID: '0ALIbXXUEyG4GUk9PVA',
  PUBLISH_ROOT: 'Newsletters',

  LOG_SHEET_NAME: 'Newsletter Automation Log',
  /** Spreadsheet this project is bound to. Not a document, and not the template. */
  CONSOLE_NAME: 'Newsletter Console',
  /** The spreadsheet this project is bound to; used to install the onEdit trigger. */
  CONSOLE_ID: '1xYK6kD72J7P0EsMhKpDXcct-ds2sIUHwloWa0hIz5aM',

  ADMIN_EMAIL: 'admin@villasboulders.org',
  RECIPIENTS: ['owners@villasboulders.org', 'nonowneroccupant@villasboulders.org'],

  SEND_NOTIFICATION_EMAIL: false,
  BACKSTOP_DAYS: 45,
  DRY_RUN: false,

  EDITOR_NOTE_MARKER: 'NOTE TO EDITOR',

  /**
   * Replace both strings from the previous month's sent newsletter
   * before the first live publish. publishCurrentIssue will not create
   * a homeowner draft while either value still starts with "[Paste".
   */
  EMAIL_INTRO: 'Here is this month\'s newsletter:',
  EMAIL_SIGNOFF: 'Please feel free to reply with feedback or questions for the board.'
};
