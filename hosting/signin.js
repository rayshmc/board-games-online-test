// Google Sign-In popup page (hosted on Firebase Hosting)
// Verifies the Google ID token client-side (fetching Google's public certs),
// then writes the verified email to Firebase Realtime Database for the main app to pick up.
// Works around Cross-Origin-Opener-Policy blocking postMessage.
const CLIENT_ID = '725608616190-b9npdrk04f58pjbp9m8cngr1p4tl0v7m.apps.googleusercontent.com';
const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const FIREBASE_DB_URL = 'https://board-games-online-65a0c-default-rtdb.asia-southeast1.firebasedatabase.app';
let googleCerts = null;

function showStatus(msg, isError = true) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#d32f2f' : '#2e7d32';
  console.log('[signin.js] ' + msg);
}

function loadGsiScript() {
  return new Promise((resolve, reject) => {
    if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
      console.log('[signin.js] GSI already loaded');
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      console.log('[signin.js] GSI script already in DOM, waiting for load');
      existing.addEventListener('load', () => { console.log('[signin.js] GSI script loaded'); resolve(); });
      existing.addEventListener('error', () => reject(new Error('GSI script load error')));
      return;
    }
    console.log('[signin.js] loading GSI script');
    const el = document.createElement('script');
    el.src = GSI_SCRIPT_SRC;
    el.async = true;
    el.addEventListener('load', () => { console.log('[signin.js] GSI script loaded'); resolve(); });
    el.addEventListener('error', () => reject(new Error('GSI script load error')));
    document.head.appendChild(el);
  });
}

function renderGsiButton() {
  const btnEl = document.getElementById('gsi-button');
  if (!btnEl) {
    showStatus('頁面元素載入失敗，請刷新重試。');
    return;
  }
  console.log('[signin.js] rendering GSI button');
  google.accounts.id.renderButton(btnEl, {
    theme: 'filled_blue',
    size: 'large',
    width: 300,
    text: 'continue_with',
    logo_alignment: 'center'
  });
}

function closePopup() {
  console.log('[signin.js] attempting to close popup');
  try {
    window.close();
  } catch (_) {
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '關閉此視窗';
    closeBtn.style.cssText = 'margin-top:1rem;padding:0.5rem 1rem;background:#1a4a1a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:1rem;';
    closeBtn.onclick = () => { try { window.close(); } catch (_) {} };
    document.body.appendChild(closeBtn);
    showStatus('登入成功！請點擊上方按鈕關閉此視窗，或直接關閉標籤頁。', false);
  }
}

function decodeJwtPayload(jwt) {
  const b64 = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
}

async function fetchGoogleCerts() {
  if (googleCerts) return googleCerts;
  console.log('[signin.js] fetching Google public certs');
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  const data = await response.json();
  googleCerts = data.keys;
  console.log('[signin.js] Google certs fetched:', googleCerts.length, 'keys');
  return googleCerts;
}

async function verifyJwtSignature(credential) {
  const parts = String(credential).split('.');
  if (parts.length !== 3) throw new Error('Invalid JWT format');
  const header = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  const payload = decodeJwtPayload(credential);
  const signature = parts[2];

  const certs = await fetchGoogleCerts();
  const key = certs.find(k => k.kid === header.kid);
  if (!key) throw new Error('No matching cert for kid: ' + header.kid);

  // Verify RSA signature
  const signingInput = parts[0] + '.' + parts[1];
  const sigBytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    { kty: key.kty, kid: key.kid, use: key.use, alg: key.alg, n: key.n, e: key.e },
    { name: 'RSASSA-PKCS1-v1_5', hash: { name: 'SHA-256' } },
    false,
    ['verify']
  );
  const data = new TextEncoder().encode(signingInput);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, data);
  if (!valid) throw new Error('JWT signature verification failed');
  return payload;
}

async function writeEmailToFirebase(email) {
  console.log('[signin.js] writing verified email to Firebase:', email);
  try {
    const response = await fetch(FIREBASE_DB_URL + '/admin_login/.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email,
        ts: Date.now()
      })
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const result = await response.json();
    console.log('[signin.js] email written to Firebase:', result);
  } catch (err) {
    console.error('[signin.js] Firebase write failed:', err);
    showStatus('寫入驗證失敗：' + err.message);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  console.log('[signin.js] DOMContentLoaded');
  try {
    await loadGsiScript();
  } catch (err) {
    showStatus('Google 身分驗證程式庫載入失敗，請刷新重試。');
    return;
  }
  console.log('[signin.js] initializing GSI with client_id:', CLIENT_ID);
  google.accounts.id.initialize({
    client_id: CLIENT_ID,
    callback: async (response) => {
      console.log('[signin.js] GSI callback fired, has credential:', !!response.credential);
      if (!response.credential) {
        showStatus('未取得 Google 身分證，請稍後再試。');
        return;
      }
      try {
        const payload = await verifyJwtSignature(response.credential);
        const email = String(payload.email || '').toLowerCase();
        console.log('[signin.js] verified email:', email);
        if (!email) {
          showStatus('無法取得電子郵件地址。');
          return;
        }
        if (payload.aud !== CLIENT_ID) {
          showStatus('身分證不是發給此應用程式的。');
          return;
        }
        if (!payload.email_verified) {
          showStatus('電子郵件未經 Google 驗證。');
          return;
        }
        await writeEmailToFirebase(email);
        showStatus('登入成功，正在驗證管理員身分...', false);
      } catch (err) {
        console.error('[signin.js] JWT verification failed:', err);
        showStatus('身分驗證失敗：' + err.message);
        return;
      }
      setTimeout(closePopup, 500);
    },
    error_message: (msg) => {
      console.log('[signin.js] GSI error_message:', msg);
      showStatus('Google 登入初始化失敗：' + msg);
    },
    nonce: ''
  });
  renderGsiButton();
});
