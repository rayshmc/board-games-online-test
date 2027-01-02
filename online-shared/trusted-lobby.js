import { trustedRequest } from './trusted-client.js';
import { initOnlineContext } from './online-context.js';
import { createChatWidgets } from './chat.js';

/** @param {any} config */
export async function createTrustedLobby(config) {
  const { session } = await initOnlineContext(config);
  const win = /** @type {any} */ (window);
  const el = id => document.getElementById(id);
  const button = (text, action) => { const node = document.createElement('button'); node.type = 'button'; node.className = 'btn-primary'; node.textContent = text; node.onclick = action; return node; };
  const modal = el('username-modal');
  const input = /** @type {HTMLInputElement} */ (el('username-input'));
  const error = el('username-error');
  let token = null, room = null, controller = null, destroyed = false, busy = false, polling = false, launching = false;
  let timer, heartbeatAt = 0, roomVisit = 0, currentChatMount = null, previousVersion = -1;
  const handlers = [];
  const { ChatPanel } = createChatWidgets(config);
  let chat = null;
  const active = () => !destroyed;
  const notice = message => { const target = el('room-status-tip'); if (target) target.textContent = message; if (controller?.showToast) controller.showToast(message); else { error.textContent = message; error.classList.remove('hidden'); } };
  const bind = (id, handler) => { const node = el(id); if (!node) return; node.addEventListener('click', handler); handlers.push([node, handler]); };
  const clearGame = () => { if (controller) controller.teardown(); controller = null; previousVersion = -1; };
  const clearChat = () => { chat?.destroy(); chat = null; currentChatMount = null; };
  const identityDialog = () => { modal.classList.remove('hidden'); input.value = ''; input.focus(); };
  const request = (op, payload = {}, options = {}) => trustedRequest({ op, payload, token, ...options });
  const action = async (op, payload = {}) => {
    if (!active() || !token || busy || !room) return;
    busy = true; const visit = roomVisit; const id = room.id;
    try {
      const next = await request(op, payload, { roomId: id, version: room.version });
      if (active() && visit === roomVisit && room?.id === id) await acceptRoom(next);
    } catch (e) { if (active() && visit === roomVisit) handleError(e); }
    finally { busy = false; }
  };
  const leave = (silent = false) => {
    roomVisit++; const id = room?.id; room = null; session.roomId = null; session.roomUnsubscribe = null;
    clearGame(); clearChat(); el('request-modal')?.classList.add('hidden');
    if (id && token) request('leave', {}, { roomId: id }).catch(e => { if (active()) notice(e.message); });
    if (!silent && active()) win.__showOnlineLobby();
  };
  win.__leaveOnlineRoom = leave;
  function handleError(error) {
    if (error.message.includes('身分已過期')) {
      leave(true); token = null; session.username = ''; win.__showOnlineLobby(); identityDialog();
    } else if (error.message.includes('房間已關閉')) {
      leave(true); win.__showOnlineLobby();
    }
    notice(error.message);
  }
  function renderChat(mount) {
    if (currentChatMount !== mount) {
      clearChat();
      chat = new ChatPanel({ roomId: room.id, userId: session.userId, username: session.username, role: room.role });
      chat._subscribe = () => {};
      chat.send = () => {
        if (!chat?.inputEl) return; const text = chat.inputEl.value.trim(); if (!text || busy) return;
        chat.inputEl.value = ''; action('chat', { text });
      };
      chat.mount(el(mount), room.id); currentChatMount = mount;
      chat.inputEl?.setAttribute('aria-label', '聊天訊息');
    }
    chat.setRole(room.role); chat.messages = room.chat; chat._renderMessages();
  }
  function renderSpectators(listId, countId) {
    const list = el(listId), count = el(countId); if (!list) return;
    list.replaceChildren(); const names = Object.values(room.spectators).map(p => /** @type {any} */ (p).name);
    if (count) count.textContent = String(names.length);
    for (const name of names) { const line = document.createElement('div'); line.textContent = String(name); list.append(line); }
    if (!names.length) list.textContent = '目前沒有旁觀者';
  }
  async function acceptRoom(next) {
    if (!active() || !next || room && next.id !== room.id || room && next.version < room.version) return;
    room = next; session.roomId = room.id; session.role = room.role;
    if (!session.roomUnsubscribe) session.roomUnsubscribe = () => {};
    if (room.status === 'playing') {
      if (!controller && !launching) {
        launching = true; const visit = roomVisit;
        try {
          const game = await win[config.launchOnlineGameFn]({ ...room, roomId: room.id, trusted: action }, session.userId, room.role);
          if (!active() || visit !== roomVisit) { game?.teardown(); return; }
          controller = game;
        } finally { launching = false; }
      }
      if (!active() || !room || !controller) return;
      if (previousVersion !== room.version) { controller.applyTrustedRoom(room); previousVersion = room.version; }
      el(config.domIds.sideColumn)?.classList.remove('hidden');
      renderChat(config.domIds.chatMount); renderSpectators(config.domIds.spectatorList, config.domIds.spectatorCount);
    } else {
      clearGame(); win.__showRoomRoute();
      el('room-title-display').textContent = room.roomName;
      const players = document.querySelector('.room-players-info'); players.replaceChildren();
      Object.values(config.seatLabels).forEach((seat, index) => {
        const slot = document.createElement('div'); slot.className = 'player-slot';
        const heading = document.createElement('h4'); heading.textContent = config.seatNames?.[index] || config.roleNames(seat);
        const name = document.createElement('p'); name.textContent = room.players[index]?.name || '等待加入';
        slot.append(heading, name);
        if (!room.players[index] && room.role === 'spectator') slot.append(button('加入' + heading.textContent, () => action('seat', { index })));
        players.append(slot);
      });
      el('room-status-tip').textContent = '等待玩家入座以開始對局。';
      const seatLeave = el('btn-leave-room-seat'); seatLeave.style.display = room.role === 'spectator' ? 'none' : '';
      renderChat('room-chat-mount'); renderSpectators('spectator-list', 'spectator-count');
    }
    const pending = room.request; const dialog = el('request-modal');
    if (pending && pending.fromId !== session.userId && room.role !== 'spectator' && Date.now() - pending.at < 30000) {
      const hidden = dialog.classList.contains('hidden');
      el('request-message').textContent = '對手請求' + ({ undo: '悔棋', restart: '重開', draw: '和棋' }[pending.type] || '') + '。';
      dialog.classList.remove('hidden'); if (hidden) el('btn-request-accept')?.focus();
    } else dialog.classList.add('hidden');
  }
  function renderList(result) {
    if (!active() || room) return;
    el('online-count-badge').textContent = '線上玩家: ' + result.onlineCount;
    const list = el('room-list-container'); list.replaceChildren();
    for (const item of result.rooms.filter(r => r.game === config.gamePrefix)) {
      const card = document.createElement('div'); card.className = 'room-card';
      const title = document.createElement('h4'); title.textContent = item.roomName;
      const info = document.createElement('p'); info.textContent = item.status === 'playing' ? '對戰中' : '等待玩家加入';
      card.append(title, info, button(item.status === 'playing' ? '觀戰' : '進入房間', () => join(item.id))); list.append(card);
    }
    if (!list.childElementCount) list.textContent = '目前沒有房間，建立一桌開始遊玩。';
  }
  async function join(id) {
    if (busy || !active()) return; busy = true; const visit = ++roomVisit;
    try { const next = await request('join', {}, { roomId: id }); if (active() && visit === roomVisit) await acceptRoom(next); }
    catch (e) { if (active()) notice(e.message); } finally { busy = false; }
  }
  async function poll() {
    if (!active() || !token || polling || busy) return;
    const leaseInterval = document.hidden ? 45000 : 15000;
    if (document.hidden && Date.now() - heartbeatAt <= leaseInterval) return;
    polling = true; const visit = roomVisit;
    try {
      if (Date.now() - heartbeatAt > leaseInterval) { await request('heartbeat'); heartbeatAt = Date.now(); }
      if (!active() || visit !== roomVisit) return;
      if (document.hidden) return;
      if (room) {
        const next = await request('read', {}, { roomId: room.id });
        if (active() && visit === roomVisit && !busy) await acceptRoom(next);
      } else { const result = await request('list'); if (active() && visit === roomVisit) renderList(result); }
    } catch (e) { if (active() && visit === roomVisit) handleError(e); }
    finally { polling = false; }
  }
  bind('btn-submit-username', async () => {
    if (busy || !active()) return; busy = true; const name = input.value.trim();
    try {
      const identity = await trustedRequest({ op: 'claim', name });
      if (!active()) { trustedRequest({ op: 'logout', token: identity.token }).catch(() => {}); return; }
      token = identity.token; session.userId = identity.userId; session.username = identity.name;
      heartbeatAt = Date.now(); el('current-username-display').textContent = identity.name; modal.classList.add('hidden'); error.classList.add('hidden');
    } catch (e) { if (active()) { error.textContent = e.message; error.classList.remove('hidden'); } }
    finally { busy = false; if (active()) poll(); }
  });
  bind('btn-create-room', async () => {
    if (busy || !token || !active()) return; busy = true; const visit = ++roomVisit;
    try { const next = await request('create', { game: config.gamePrefix }); if (active() && visit === roomVisit) await acceptRoom(next); }
    catch (e) { if (active()) notice(e.message); } finally { busy = false; }
  });
  bind('btn-leave-room', () => leave());
  bind('btn-leave-room-seat', () => action('leave', { spectate: true }));
  bind('btn-change-username', async () => {
    if (busy || !token) return; busy = true;
    try { leave(true); await request('logout'); token = null; session.username = ''; identityDialog(); }
    catch (e) { if (active()) notice(e.message); } finally { busy = false; }
  });
  for (const [id, accept] of [['btn-request-accept', true], ['btn-request-decline', false]]) bind(id, () => { if (room?.request) action('respond', { id: room.request.id, accept }); });
  return {
    initOnlineLobby() {
      if (!active()) return; el('session-modal')?.classList.add('hidden');
      if (!token) identityDialog();
      if (!timer) timer = setInterval(poll, 2500);
      poll();
    },
    resetLobbyListeners() {},
    destroy() {
      if (destroyed) return; destroyed = true; roomVisit++; clearInterval(timer); clearGame(); clearChat();
      for (const [node, handler] of handlers) node.removeEventListener('click', handler);
      if (win.__leaveOnlineRoom === leave) win.__leaveOnlineRoom = null;
      modal.classList.add('hidden'); el('request-modal')?.classList.add('hidden');
      if (token) request('logout').catch(() => {}); token = null;
    }
  };
}
