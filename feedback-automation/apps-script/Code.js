/**
 * Feedback Collector Web App for BoardGamesOnline
 * Reads Form Responses sheet, filters unresolved (non-green) rows,
 * returns JSON for backend to process with LLM
 *
 * SHEET STRUCTURE (from your HTML export):
 *   Col A (1): Timestamp
 *   Col B (2): Would you like to receive Email notification...
 *   Col C (3): If you answered Yes, please provide your Email Address
 *   Col D (4): Your First Feedback?  <-- GREEN background here = resolved
 *   Col E (5): Your Second Feedback?
 *   Col F (6): Your Third Feedback?
 *
 * SETUP:
 * 1. Open your Google Sheet > Extensions > Apps Script
 * 2. Paste this entire file
 * 3. Run setWebAppSecret('your-secret') once
 * 4. Deploy > New deployment > Web App > Execute as Me > Anyone with link
 */

const CONFIG = {
  SHEET_NAME: 'Form responses 1',
  STATUS_COLUMN: 4,
  GREEN_HEX: '#00ff00',
  MAX_ROWS_PER_CALL: 100,
  COLUMN_MAP: {
    TIMESTAMP: 'Timestamp',
    EMAIL_NOTIF: 'Would you like to receive Email notification from me when I see your response? 在我看到你的反饋時，你想收到我的電郵通知嗎？',
    EMAIL_ADDR: 'If you answered Yes, please provide your Email Address. 如果你回答了Yes，請提供你的電郵地址。',
    FEEDBACK_1: 'Your First Feedback? 你的第一項意見反饋？',
    FEEDBACK_2: 'Your Second Feedback? 你的第二項意見反饋？',
    FEEDBACK_3: 'Your Third Feedback? 你的第三項意見反饋？',
  },
};

function doGet(e) {
  try {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json',
    };
    const secret = PropertiesService.getScriptProperties().getProperty('WEBAPP_SECRET');
    if (secret && e?.parameter?.secret !== secret) {
      return ContentService.createTextOutput(JSON.stringify({
        error: 'Unauthorized',
        message: 'Invalid or missing secret parameter'
      })).setMimeType(ContentService.MimeType.JSON).setHeaders(headers);
    }
    const result = fetchUnresolvedFeedback();
    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON)
      .setHeaders(headers);
  } catch (err) {
    console.error('doGet error:', err);
    return ContentService.createTextOutput(JSON.stringify({
      error: 'Internal Error',
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON).setHeaders({
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json',
    });
  }
}

function fetchUnresolvedFeedback() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    throw new Error('Sheet not found: ' + CONFIG.SHEET_NAME);
  }
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return { feedback: [], count: 0, message: 'No responses yet' };
  }
  const range = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn());
  const values = range.getValues();
  const backgrounds = range.getBackgrounds();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const statusColIdx = CONFIG.STATUS_COLUMN - 1;
  const colIndex = {};
  headers.forEach(function(h, i) { colIndex[String(h).trim()] = i; });
  const unresolved = [];
  let processed = 0;
  for (let i = 0; i < values.length && processed < CONFIG.MAX_ROWS_PER_CALL; i++) {
    const rowBg = backgrounds[i][statusColIdx];
    const isResolved = normalizeColor(rowBg) === CONFIG.GREEN_HEX.toLowerCase();
    if (!isResolved) {
      const rowData = { __rowNum: i + 2 };
      Object.entries(CONFIG.COLUMN_MAP).forEach(function(entry) {
        var key = entry[0];
        var headerName = entry[1];
        var idx = colIndex[headerName];
        rowData[key.toLowerCase()] = idx !== undefined ? values[i][idx] : '';
      });
      headers.forEach(function(h, idx) {
        var cleanKey = String(h).trim().toLowerCase().replace(/s+/g, '_').replace(/[?。，]/g, '');
        if (!rowData.hasOwnProperty(cleanKey)) {
          rowData[cleanKey] = values[i][idx];
        }
      });
      unresolved.push(rowData);
      processed++;
    }
  }
  return {
    feedback: unresolved,
    count: unresolved.length,
    totalRows: lastRow - 1,
    timestamp: new Date().toISOString(),
    sheetUrl: ss.getUrl()
  };
}

function normalizeColor(color) {
  if (!color) return '';
  color = color.toString().toLowerCase().trim();
  if (color.startsWith('rgb')) {
    var match = color.match(/rgb((d+),s*(d+),s*(d+))/);
    if (match) {
      var r = parseInt(match[1]).toString(16).padStart(2, '0');
      var g = parseInt(match[2]).toString(16).padStart(2, '0');
      var b = parseInt(match[3]).toString(16).padStart(2, '0');
      return '#' + r + g + b;
    }
  }
  return color;
}

function setWebAppSecret(secret) {
  PropertiesService.getScriptProperties().setProperty('WEBAPP_SECRET', secret);
  console.log('Secret set. Use this in your backend: ' + secret);
}

function testFetch() {
  var result = fetchUnresolvedFeedback();
  console.log(JSON.stringify(result, null, 2));
  return result;
}

function markRowResolved(rowNum) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Sheet not found');
  var range = sheet.getRange(rowNum, 1, 1, sheet.getLastColumn());
  range.setBackground(CONFIG.GREEN_HEX);
  return { success: true, row: rowNum };
}
