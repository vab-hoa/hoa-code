const CONFIG = {
  sheetId: '1mhbzm-qoUvdp_AI8P59gzJrGNnBo3Zmcxjkn0Um86xE',
  adminEmail: 'admin@villasboulders.org',
  timeZone: 'America/Denver',
};

const STREET_GROUPS = {
  'All streets': { email: 'residents@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/residents' },
  'Boulder Circle': { email: 'bouldercircle@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/bouldercircle' },
  'Boulder Point': { email: 'boulderpoint@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/boulderpoint' },
  'Broadlands Lane': { email: 'broadlandslane@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/broadlandslane' },
  'Plaster Point': { email: 'plasterpoint@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/plasterpoint' },
  'Rock Point': { email: 'rockpoint@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/rockpoint' },
  'Stone Circle': { email: 'stonecircle@villasboulders.org', url: 'https://groups.google.com/a/villasboulders.org/g/stonecircle' },
};

const CATEGORIES = [
  'Vendor recommendation',
  'Help needed',
  'For sale or giveaway',
  'General',
];

// Fixed indexes. New columns are appended so 0-12 stay valid for existing rows.
const COL = {
  timestamp: 0,
  displayName: 1,
  street: 2,
  address: 3,
  category: 4,
  title: 5,
  details: 6,
  vendorName: 7,
  contactOK: 8,
  publishableContact: 9,
  emailToStreetGroup: 10,
  approved: 11,
  hiddenReason: 12,
  postId: 13,
  manageToken: 14,
  updatedAt: 15,
};

const COL_COUNT = 16;

function doGet() {
  let posts = [];
  try {
    posts = getPublishedPosts() || [];
  } catch (err) {
    posts = [];
  }
  const postsJson = JSON.stringify(posts)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const page = HtmlService.createHtmlOutputFromFile('Index').getContent();
  const marker = '__CB_POSTS__';
  if (page.indexOf(marker) === -1) {
    throw new Error('Community Board page is missing the posts marker');
  }
  return HtmlService.createHtmlOutput(page.replace(marker, postsJson))
    .setTitle('Community Board')
    .setWidth(1200)
    .setHeight(1800);
}

function submitPost(formData) {
  try {
    const fields = readPostFields_(formData, true);
    const sheet = responsesSheet_();
    const postId = Utilities.getUuid();
    const manageToken = newToken_();
    const timestamp = String((formData && formData.timestamp) || nowStamp_());

    sheet.appendRow([
      timestamp,
      fields.displayName,
      fields.street,
      fields.address,
      fields.category,
      fields.title,
      fields.details,
      '',
      'No',
      '',
      'No',
      'TRUE',
      '',
      postId,
      manageToken,
      '',
    ]);

    notifyAdmin_(
      '[Community Board] New post published: ' + fields.title,
      'A new post has been published to the Community Board.\n\n' +
        'Post ID: ' + postId + '\n' +
        'Display name: ' + fields.displayName + '\n' +
        'Street: ' + fields.street + '\n' +
        'Address: ' + fields.address + '\n' +
        'Category: ' + fields.category + '\n' +
        'Title: ' + fields.title + '\n' +
        'Details: ' + fields.details + '\n\n' +
        'To hide it, set Approved to FALSE, or delete it from the board.\n' +
        'Review at: https://docs.google.com/spreadsheets/d/' + CONFIG.sheetId
    );

    return { postId: postId, manageToken: manageToken };
  } catch (err) {
    throw new Error('Failed to submit post: ' + err.toString());
  }
}

function updatePost(request) {
  const fields = readPostFields_(request, false);
  const auth = authorize_(request);
  const row = padRow_(auth.found.row);
  row[COL.displayName] = fields.displayName;
  row[COL.street] = fields.street;
  if (fields.address) row[COL.address] = fields.address;
  row[COL.category] = fields.category;
  row[COL.title] = fields.title;
  row[COL.details] = fields.details;
  row[COL.updatedAt] = nowStamp_();
  writeRow_(auth.found.sheet, auth.found.rowNumber, row);

  notifyQuiet_(
    '[Community Board] Post edited: ' + fields.title,
    'A Community Board post was edited by the ' + auth.role + '.\n\n' +
      'Post ID: ' + auth.found.postId + '\n' +
      'Display name: ' + fields.displayName + '\n' +
      'Title: ' + fields.title + '\n\n' +
      'Review at: https://docs.google.com/spreadsheets/d/' + CONFIG.sheetId
  );
  return { ok: true };
}

function deletePost(request) {
  const auth = authorize_(request);
  const row = padRow_(auth.found.row);
  const alreadyHidden = String(row[COL.approved] || '').trim().toUpperCase() !== 'TRUE';
  if (!alreadyHidden) {
    row[COL.approved] = 'FALSE';
    row[COL.hiddenReason] = auth.role === 'admin' ? 'Deleted by admin' : 'Deleted by author';
    row[COL.updatedAt] = nowStamp_();
    writeRow_(auth.found.sheet, auth.found.rowNumber, row);
    notifyQuiet_(
      '[Community Board] Post deleted: ' + (row[COL.title] || ''),
      'A Community Board post was removed from the board by the ' + auth.role + '.\n\n' +
        'Post ID: ' + auth.found.postId + '\n' +
        'Display name: ' + (row[COL.displayName] || '') + '\n' +
        'Title: ' + (row[COL.title] || '') + '\n\n' +
        'The row is still in the sheet with Approved set to FALSE.\n' +
        'Review at: https://docs.google.com/spreadsheets/d/' + CONFIG.sheetId
    );
  }
  return { ok: true };
}

function getPublishedPosts() {
  try {
    const sheet = responsesSheet_();
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return [];

    const posts = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length === 0) continue;
      if (String(row[COL.approved] || '').trim().toUpperCase() !== 'TRUE') continue;

      const street = row[COL.street] || '';
      const streetGroup = STREET_GROUPS[street];
      const contactOK = row[COL.contactOK];
      posts.push({
        postId: String(row[COL.postId] || ''),
        timestamp: row[COL.timestamp] || '',
        displayName: row[COL.displayName] || 'Anonymous',
        street: street,
        category: row[COL.category] || '',
        title: row[COL.title] || '',
        details: row[COL.details] || '',
        vendorName: row[COL.vendorName] || '',
        contactOK: contactOK || '',
        publishableContact: (contactOK === 'Yes' || contactOK === true)
          ? (row[COL.publishableContact] || '')
          : '',
        streetGroupUrl: streetGroup ? streetGroup.url : '',
      });
    }

    posts.sort(function(a, b) {
      return new Date(b.timestamp) - new Date(a.timestamp);
    });
    return posts;
  } catch (err) {
    Logger.log('Error in getPublishedPosts: ' + err.toString());
    return [];
  }
}

// Run once from the editor if the Post ID column is missing. Safe to re-run.
// Does not create manage tokens for rows that were posted before this feature.
function addManageColumns() {
  const sheet = responsesSheet_();
  sheet.getRange(1, COL.postId + 1, 1, 3).setValues([['Post ID', 'Manage token', 'Updated at']]);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const ids = sheet.getRange(2, COL.postId + 1, lastRow - 1, 1).getValues();
  let changed = false;
  for (let i = 0; i < ids.length; i++) {
    if (!String(ids[i][0] || '').trim()) {
      ids[i][0] = Utilities.getUuid();
      changed = true;
    }
  }
  if (changed) sheet.getRange(2, COL.postId + 1, lastRow - 1, 1).setValues(ids);
}

function responsesSheet_() {
  const sheet = SpreadsheetApp.openById(CONFIG.sheetId).getSheetByName('Form Responses');
  if (!sheet) throw new Error('Form Responses tab not found');
  return sheet;
}

function findPost_(postId) {
  const id = String(postId || '').trim();
  if (!id || id.length > 80) return null;
  const sheet = responsesSheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][COL.postId] || '') === id) {
      return { sheet: sheet, rowNumber: i + 1, row: data[i], postId: id };
    }
  }
  return null;
}

function authorize_(request) {
  const found = findPost_(request && request.postId);
  if (!found) throw new Error('Post not found');
  let role = '';
  if (secretsEqual_(getAdminKey_(), request && request.adminKey)) role = 'admin';
  else if (secretsEqual_(found.row[COL.manageToken], request && request.token)) role = 'author';
  if (!role) throw new Error('Not allowed');
  return { role: role, found: found };
}

function readPostFields_(formData, addressRequired) {
  const source = formData || {};
  const displayName = requiredText_(source.displayName, 'Display name', 80);
  const street = requiredText_(source.street, 'Street', 40);
  const category = requiredText_(source.category, 'Category', 40);
  const title = requiredText_(source.title, 'Title', 140);
  const details = requiredText_(source.details, 'Details', 8000);
  const address = String(source.address || '').trim();
  if (addressRequired && !address) throw new Error('Address is required');
  if (address.length > 120) throw new Error('Address is too long');
  if (!STREET_GROUPS[street]) throw new Error('Street is not valid');
  if (CATEGORIES.indexOf(category) === -1) throw new Error('Category is not valid');
  return {
    displayName: displayName,
    street: street,
    address: address,
    category: category,
    title: title,
    details: details,
  };
}

function requiredText_(value, label, maxLen) {
  const text = String(value || '').trim();
  if (!text) throw new Error(label + ' is required');
  if (text.length > maxLen) throw new Error(label + ' is too long');
  return text;
}

function padRow_(row) {
  const padded = [];
  for (let i = 0; i < COL_COUNT; i++) padded.push(row[i] === undefined || row[i] === null ? '' : row[i]);
  return padded;
}

function writeRow_(sheet, rowNumber, row) {
  sheet.getRange(rowNumber, 1, 1, COL_COUNT).setValues([row]);
}

function getAdminKey_() {
  const fromProps = PropertiesService.getScriptProperties().getProperty('COMMUNITY_BOARD_ADMIN_KEY');
  if (fromProps) return String(fromProps);
  const config = SpreadsheetApp.openById(CONFIG.sheetId).getSheetByName('Config');
  if (!config) return '';
  if (String(config.getRange('E1').getValue() || '') !== 'COMMUNITY_BOARD_ADMIN_KEY') return '';
  return String(config.getRange('E2').getValue() || '');
}

function secretsEqual_(stored, given) {
  const a = String(stored || '');
  const b = String(given || '');
  if (!a || !b) return false;
  const da = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, a, Utilities.Charset.UTF_8);
  const db = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, b, Utilities.Charset.UTF_8);
  if (da.length !== db.length) return false;
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= (da[i] & 0xff) ^ (db[i] & 0xff);
  return diff === 0;
}

function newToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), CONFIG.timeZone, 'M/d/yyyy, h:mm:ss a');
}

function notifyAdmin_(subject, body) {
  GmailApp.sendEmail(CONFIG.adminEmail, subject, body);
}

function notifyQuiet_(subject, body) {
  try {
    notifyAdmin_(subject, body);
  } catch (err) {
    Logger.log('Community Board notice failed: ' + err.toString());
  }
}
