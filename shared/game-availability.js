const games = {
  'chinese-chess': ['local-pvp', 'online-pvp', 'local-pve'],
  gomoku: ['gomoku-local-pvp', 'gomoku-online-pvp'],
  doudizhu: ['doudizhu-local-pvp', 'doudizhu-local-pve', 'doudizhu-online-pvp']
};

export function isAvailable(id, disabled) {
  return Object.entries(games).some(([game, modes]) =>
    !disabled.includes(game) && (game === id
      ? modes.some(mode => !disabled.includes(mode))
      : modes.includes(id) && !disabled.includes(id)));
}

function runner() {
  return /** @type {any} */ (window).google?.script?.run;
}

let settings;
let pending;

function applySettings(value) {
  settings = value;
  for (const card of document.querySelectorAll('.game-card[data-game], .mode-card[data-mode]')) {
    const id = card.getAttribute('data-game') || card.getAttribute('data-mode');
    if (id === 'go') continue;
    const button = card.querySelector('button');
    const off = !value || !isAvailable(id, value.disabled);
    card.classList.toggle('disabled', off);
    card.setAttribute('aria-disabled', String(off));
    button.dataset.label ??= button.textContent;
    button.disabled = off;
    button.textContent = !value ? '載入中…' : off ? '暫停開放' : button.dataset.label;
    card.setAttribute('title', value && off ? '此遊戲模式目前暫停開放，請稍後再試。' : '');
  }
  return value;
}

// Share concurrent reads. A save supersedes any older in-flight read.
function syncSettings(disabled = undefined) {
  if (!runner()) return Promise.resolve({disabled: [], canEdit: false});
  if (pending && !disabled) return pending;
  const request = new Promise((resolve, reject) => {
    const api = runner().withSuccessHandler(resolve).withFailureHandler(reject);
    if (disabled) api.saveGameAvailability(disabled);
    else api.getGameAvailability();
  }).then(value => pending === request ? applySettings(value) : settings)
    .finally(() => { if (pending === request) pending = null; });
  pending = request;
  return request;
}

export function initAvailability() {
  const form = /** @type {HTMLFormElement} */ (document.getElementById('availability-form'));
  const options = document.getElementById('availability-options');
  if (!form || !options) return;
  const fieldset = form.querySelector('fieldset');
  const status = form.querySelector('[role=status]');
  const inputs = new Map();
  for (const [game, modes] of Object.entries(games)) {
    const group = document.createElement('div');
    group.className = 'admin-panel-section';
    const name = document.querySelector(`[data-game="${game}"] h3`).textContent;
    for (const id of [game, ...modes]) {
      const label = document.createElement('label');
      label.textContent = id === game ? name : document.querySelector(`[data-mode="${id}"] h3`).textContent;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.setAttribute('aria-label', id === game ? name : `${name} ${label.textContent}`);
      input.value = id;
      inputs.set(id, input);
      label.append(input);
      group.append(label);
    }
    options.append(group);
    inputs.get(game).onchange = () => {
      for (const mode of modes) inputs.get(mode).disabled = !inputs.get(game).checked;
    };
  }
  function reset() {
    for (const [id, input] of inputs) input.checked = !settings.disabled.includes(id);
    for (const game of Object.keys(games)) inputs.get(game).onchange();
    fieldset.disabled = !settings.canEdit;
    status.textContent = settings.canEdit ? '' : '僅限以部署者的 Google 帳號登入後儲存設定。';
  }
  document.querySelector('[data-tab="games"]').addEventListener('click', async () => {
    fieldset.disabled = true;
    status.textContent = '載入中…';
    try { applySettings(await syncSettings()); reset(); }
    catch { status.textContent = '載入失敗，請再點選遊戲管理。'; }
  });
  form.onreset = event => { event.preventDefault(); reset(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (fieldset.disabled) return;
    fieldset.disabled = true;
    status.textContent = '儲存中…';
    try {
      await syncSettings([...inputs.keys()].filter(id => !inputs.get(id).checked));
      status.textContent = '已儲存設定。';
    } catch { status.textContent = '儲存失敗，請確認帳號後再試。'; }
    finally { fieldset.disabled = false; }
  };
  if (!runner()) return;
  applySettings(null);
  const refresh = () => {
    if (!document.hidden) syncSettings().catch(() => {
      if (!settings) document.querySelectorAll('.disabled button[data-label]').forEach(b => b.textContent = '載入失敗，請重新整理');
    });
  };
  refresh();
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.setInterval(refresh, 60000);
}

export function allowed(id) {
  return !runner() || (!!settings && isAvailable(id, settings.disabled));
}

export async function checkMode(id) {
  try {
    const value = await syncSettings();
    if (isAvailable(id, value.disabled)) return true;
    alert('此遊戲模式目前暫停開放，請稍後再試。');
  } catch { alert('無法確認遊戲開放狀態，請稍後再試。'); }
  return false;
}

export function onlineMode(prefix) {
  return prefix === 'chess' ? 'online-pvp' : `${prefix}-online-pvp`;
}
