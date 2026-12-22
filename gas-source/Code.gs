function doGet(e) {
  const html = HtmlService.createHtmlOutputFromFile('index').getContent();
  return HtmlService.createHtmlOutput(html)
    .setTitle('線上棋類大廳')
    .setSandboxMode(HtmlService.SandboxMode.NATIVE)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

/**
 * Returns the visiting user's Google account email, or '' when unavailable.
 * Identity is available when the deployer runs the web app ("execute as me");
 * the admin login uses this to verify the admin's Google account.
 */
function getGoogleUserEmail() {
  return Session.getActiveUser().getEmail() || '';
}

// OAuth client ID used by the Firebase Hosting sign-in popup (admin login).
const ADMIN_OAUTH_CLIENT_ID = '725608616190-b9npdrk04f58pjbp9m8cngr1p4tl0v7m.apps.googleusercontent.com';

/**
 * Verifies a Google ID token issued by the Firebase Hosting sign-in popup.
 * Returns { email } on success, { error } on failure.
 */
function verifyIdToken(idToken) {
  try {
    const url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken);
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const code = response.getResponseCode();
    if (code !== 200) {
      return { error: 'Token verification failed: HTTP ' + code };
    }
    const data = JSON.parse(response.getContentText());
    if (data.error) {
      return { error: data.error };
    }
    if (data.iss !== 'accounts.google.com' && data.iss !== 'https://accounts.google.com') {
      return { error: 'Invalid token issuer' };
    }
    if (data.aud !== ADMIN_OAUTH_CLIENT_ID) {
      return { error: 'Token not issued for this app' };
    }
    if (data.email_verified !== 'true') {
      return { error: 'Email not verified by Google' };
    }
    return { email: String(data.email || '').toLowerCase() };
  } catch (e) {
    return { error: String(e) };
  }
}
