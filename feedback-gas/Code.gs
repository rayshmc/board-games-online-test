// Google Sheet ID from the provided URL
const SHEET_ID = '1E95JB1RVhvle0c5UvvHTwAHoMVf9fuOspYZmHjV74sI';
const SHEET_NAME = 'Sheet1'; // Default sheet name; adjust if needed

/**
 * Entry point for the web app. Serves the HTML interface.
 * Deployed as: Execute as ME, Access: MYSELF (only the deployer can access)
 */
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Feedback Responses');
}

/**
 * Check if a background color is green-ish
 */
function isGreenColor(bg) {
  if (!bg || typeof bg !== 'string') return false;
  bg = bg.toUpperCase();
  // Common green colors in hex
  const greens = [
    '#00FF00', '#008000', '#C6EFCE', '#90EE90', '#32CD32', '#228B22',
    '#00FF7F', '#7CFC00', '#7FFF00', '#98FB98', '#98FB98', '#00FA9A',
    '#00FA9A', '#3CB371', '#2E8B57'
  ];
  if (greens.includes(bg)) return true;
  // Check if it's green-dominant: G > R + 40 and G > B + 40
  if (bg.startsWith('#') && bg.length === 7) {
    const r = parseInt(bg.substring(1, 3), 16);
    const g = parseInt(bg.substring(3, 5), 16);
    const b = parseInt(bg.substring(5, 7), 16);
    if (g > r + 40 && g > b + 40 && g > 100) return true;
  }
  return false;
}

/**
 * Fetch responses from the Google Sheet.
 * Filters out individual cells with green background (marked as solved).
 * Returns responses grouped and sorted by question.
 * Column detection is done dynamically by matching header names.
 */
function getFeedbackResponses() {
  try {
    const spreadsheet = SpreadsheetApp.openById(SHEET_ID);
    const sheet = spreadsheet.getSheetByName(SHEET_NAME);
    
    if (!sheet) {
      return { success: false, error: 'Sheet not found: ' + SHEET_NAME };
    }

    const data = sheet.getDataRange().getValues();
    const backgrounds = sheet.getDataRange().getBackgrounds();
    
    if (data.length < 2) {
      return { success: true, responses: [], questions: [] };
    }

    const headers = data[0].map(h => String(h || '').trim());
    const rows = data.slice(1);
    const bgRows = backgrounds.slice(1); // Skip header row

    // Dynamically find column indices by header name
    const findColIndex = (keywords) => {
      for (let i = 0; i < headers.length; i++) {
        const h = headers[i].toLowerCase();
        for (const kw of keywords) {
          if (h.includes(kw.toLowerCase())) {
            return i;
          }
        }
      }
      return -1;
    };

    const colEmailNotify = findColIndex([
      'email notification', '電郵通知', 'email notify'
    ]);
    const colEmailAddress = findColIndex([
      'email address', '電郵地址'
    ]);
    const colQ1 = findColIndex([
      'first feedback', '第一項意見反饋', 'first', 'feedback 1'
    ]);
    const colQ2 = findColIndex([
      'second feedback', '第二項意見反饋', 'second', 'feedback 2'
    ]);
    const colQ3 = findColIndex([
      'third feedback', '第三項意見反饋', 'third', 'feedback 3'
    ]);

    // Build question definitions from found columns
    const questionDefs = [];
    if (colQ1 !== -1) questionDefs.push({ col: colQ1, question: headers[colQ1] || 'Your First Feedback?' });
    if (colQ2 !== -1) questionDefs.push({ col: colQ2, question: headers[colQ2] || 'Your Second Feedback?' });
    if (colQ3 !== -1) questionDefs.push({ col: colQ3, question: headers[colQ3] || 'Your Third Feedback?' });

    // Collect responses, filtering out green-background cells
    const responses = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const bgRow = bgRows[i];

      // Skip empty rows
      if (!row || row.every(cell => cell === '' || cell === null || cell === undefined)) {
        continue;
      }

      // Collect non-empty responses from question columns
      for (const qDef of questionDefs) {
        if (qDef.col < row.length) {
          const responseValue = String(row[qDef.col] || '').trim();
          if (responseValue && responseValue !== '') {
            // Skip if this specific cell has green background (marked as solved)
            const isCellGreen = bgRow && qDef.col < bgRow.length ? isGreenColor(bgRow[qDef.col]) : false;
            if (isCellGreen) continue;

            responses.push({
              question: qDef.question,
              questionKey: 'q' + qDef.col,
              response: responseValue,
              rowIndex: i + 1,
              emailNotify: colEmailNotify !== -1 && colEmailNotify < row.length ? String(row[colEmailNotify] || '').trim() : '',
              emailAddress: colEmailAddress !== -1 && colEmailAddress < row.length ? String(row[colEmailAddress] || '').trim() : ''
            });
          }
        }
      }
    }

    // Sort by question column index then by row index
    responses.sort((a, b) => {
      if (a.questionKey !== b.questionKey) {
        return a.questionKey.localeCompare(b.questionKey);
      }
      return a.rowIndex - b.rowIndex;
    });

    // Get unique questions in order
    const questions = questionDefs.map(q => ({ key: 'q' + q.col, text: q.question }));

    return {
      success: true,
      responses: responses,
      questions: questions,
      totalResponses: responses.length,
      headers: headers,
      colInfo: {
        emailNotify: colEmailNotify,
        emailAddress: colEmailAddress,
        q1: colQ1,
        q2: colQ2,
        q3: colQ3
      }
    };

  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Get sheet metadata (headers, etc.) for debugging
 */
function getSheetInfo() {
  try {
    const spreadsheet = SpreadsheetApp.openById(SHEET_ID);
    const sheet = spreadsheet.getSheetByName(SHEET_NAME);
    
    if (!sheet) {
      return { success: false, error: 'Sheet not found' };
    }

    const data = sheet.getDataRange().getValues();
    return {
      success: true,
      sheetName: sheet.getName(),
      lastRow: sheet.getLastRow(),
      lastColumn: sheet.getLastColumn(),
      headers: data[0] || [],
      rowCount: data.length - 1
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}
