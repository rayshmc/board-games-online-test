const endpoint = 'https://script.google.com/macros/s/AKfycbyVrIlWWoqjBDhYNmb--JdA89P1R_E0hskb7VUUSWok15f4zuqUu2JyNa1bCCohWijaIQ/exec';
let adminCredential = null;

export function usesTrustedOnline() {
  return typeof window !== 'undefined' && (!!(/** @type {any} */ (window).google?.script?.run) ||
    window.location.hostname === 'rayshmc.github.io' && window.location.pathname.startsWith('/board-games-online-test/') ||
    document.querySelector('meta[name=trusted-online-test]')?.getAttribute('content') === '1');
}

export function setAdminCredential(credential) { adminCredential = credential; }

/** @param {any} request @returns {Promise<any>} */
export async function trustedRequest(request) {
  const runner = /** @type {any} */ (window).google?.script?.run;
  let timer;
  const controller = new AbortController();
  try {
    const result = await Promise.race([runner ? new Promise((resolve, reject) => {
      runner.withSuccessHandler(resolve).withFailureHandler(reject).onlineTest(request);
    }) : fetch(endpoint, { method: 'POST', body: JSON.stringify({ action: 'online-test', request }), signal: controller.signal })
      .then(response => { if (!response.ok) throw Error('伺服器連線失敗。'); return response.json(); }),
    new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('伺服器回應逾時，請重新整理對局後再試。')); }, 20000); })]);
    if (result?.error) throw Error(result.error);
    if (!result || !Object.prototype.hasOwnProperty.call(result, 'value')) throw Error('無效伺服器回應。');
    return result.value;
  } finally { clearTimeout(timer); }
}

export function trustedAdmin(op, payload = {}, credential = adminCredential) {
  return trustedRequest({ ...payload, op: 'admin.' + op, credential });
}
