# Dou Dizhu (鬥地主) Development Plan

**Project:** `boardgamesonline` — Traditional Chinese (zh-Hant) web board-game app
**Location:** `C:\Users\User\Desktop\boardgamesonline\doudizhu-plan.md`
**Target game:** 鬥地主 (Dou Dizhu / Fight the Landlord)
**Rule source:** `鬥地主規則.md` (converted from `鬥地主規則.txt`, all content preserved)

---

## Strategy (per user request)

1. **Local play first** — hotseat (3-player) + PvE (human vs AI), fully offline.
2. **Then online** — PvP over the **same Firebase Realtime Database** already used by Chinese Chess and Gomoku (one new game tree, no new project).
3. Follow the existing `STRUCTURES.md` architecture exactly — no new build tooling, ES modules, teardown rules, Traditional Chinese UI, UTF-8.

---

## Local skills found on this computer (already installed, nothing to install)

These live under `C:\Users\User\.agents\skills\`. Load them with the `skill` tool before coding; no `npx skills add` is required.

| Skill | Why it matters for Dou Dizhu |
|-------|------------------------------|
| `modern-web-guidance` | **Mandatory first step** for all HTML/CSS/client-side JS tasks (UI layout, modals, forms, accessibility). Run before writing any Dou Dizhu view or CSS. |
| `quality-discipline` | TDD core (no production code without a failing test first), verification gate before any completion claim, systematic debugging, code-review cycle. Directly addresses your "rules / applying rules / uncaught errors / code completion" concerns. |
| `dev-lifecycle` | Full development lifecycle (ideation → planning → execution → review → integration). Use to structure Phase 1 (local) → Phase 2 (online) as discrete plan phases with verification gates. |
| `karpathy-guidelines` | Behavioral guidelines to reduce LLM coding mistakes: surgical changes, surface assumptions, verifiable success criteria. Keeps the rules implementation focused. |
| `ai-webapp-architecture-guide` | Analyze/review/design web apps built with AI tools. Useful for auditing the existing codebase before plugging Dou Dizhu into it (watch for duplication, context drift, happy-path bias). |
| `game-developer` | Game systems, state machines. Though Unity/Unreal-focused, the game-logic state-machine patterns apply to Dou Dizhu bidding/play/turn flow. |
| `design-taste-frontend` | Frontend/UI design guidance for consistent, professional card layout styling. |

**Not relevant** (all Roblox Studio–specific; this is a vanilla web/Firebase project): every `roblox-*` skill.

---

## Phase 1 — Local play (hotseat + PvE)

### New files under `doudizhu/`

| File | Responsibility |
|------|----------------|
| `game.js` | Thin barrel: re-export `DouDizhuGame`, `initDouDizhuGame`, `showToast`; plus online entry points added in Phase 2. |
| `game-controller.js` | `class DouDizhuGame extends GameBase` — local hotseat controller: canvas card renderer, bidding (1/2/3分/Pass), play/pass, move record, status bar, sounds, local rules, teardown. |
| `rules.js` | Constants (54-card deck, ranking 大鬼>小鬼>2>A>K>Q>J>10>9>8>7>6>5>4>3, suits ignored), the 13 legal card types, move validation, bidding rules (連續兩人不叫 or 3分 ends; 3人都不叫 → 荒牌重發), scoring with 炸彈/火箭 multipliers, 3-player (primary) and 4-player variants (documented). |
| `board.js` | `CardRenderer` — canvas-based card layout (hand of cards, played piles, bottom 3 底牌), card hover/selection, flip animations. Distinct from chess/gomoku grid renderer. |
| `ai.js` | PvE: bid decision + card-play decision (heuristic: play smallest valid beat, pass strategy, farmer partner-assist). |
| `audio.js` | Web Audio SFX (deal, bid, play, bomb/rocket, win). |
| `strings.js` | `STRINGS` + `formatDouDizhuString` — all UI text in Traditional Chinese. |
| `online-config.js` | `ONLINE_CONFIG` placeholder for Phase 2 (paths `doudizhu_online_users`, `doudizhu_taken_names`, `doudizhu-rooms`; 3 seats; `makeMoveAdapter` for card sets; DOM IDs with `-doudizhu` suffix). |
| `online-game-controller.js` | 12-line wrapper: `createOnlineGameBase(ONLINE_CONFIG)` + `DouDizhuGame` (Phase 2). |
| `online.js` | `initOnlineLobby()` thin wrapper around `createLobbyModule` (Phase 2). |

### Files to amend (minimal, consistent with existing patterns)

- `index.html`: add a `doudizhu` game card in the main lobby grid; add `doudizhu-mode-menu` section (local-pvp / local-pve / online-pvp); add `view-doudizhu` board section with canvas + controls (叫牌/Pass, 出牌, 不出, 重開, 悔棋) + move record panel.
- `main.js`: register `.game-card` click for `doudizhu` → `showDouDizhuModeMenu()`; add mode-card handlers for `doudizhu-local-pvp`, `doudizhu-local-pve`, `doudizhu-online-pvp`; add `launchDouDizhuLocalPvP()`, `launchDouDizhuLocalPvE(difficulty)`, `prepareLocalDouDizhuBoard()`, `teardownDouDizhu()`; add `__showDouDizhuModeMenu`, `__launchOnlineDouDizhu` window hooks; add Dou Dizhu to `hideAllViews()` and back-button routing.
- `css/doudizhu.css`: card layout, hand area, bid chips; appended in the existing build order in `build.js`.
- `css/responsive-modern.css`: extend variables if needed (card size, hand area).

### Rules implementation (from `鬥地主規則.md`)

- 54-card deck (52 + 大鬼 + 小鬼); ranking 大鬼>小鬼>2>A>K>Q>J>10>9>8>7>6>5>4>3; suits ignored.
- Deal 17 each (3-player); last 3 are 底牌; 地主 takes 底牌 → 20 cards.
- Bidding: 1/2/3分 or Pass; 連續兩人不叫 or someone叫3分 ends; highest bidder becomes 地主; 3人都不叫 → 荒牌重發.
- 13 legal card types: 單張, 一對, 三張, 三張帶一張, 三張帶一對, 順子 (5+), 連對 (3+), 三張的順子 (2+), 三張帶一張的順子, 三張帶一對的順子, 炸彈, 火箭, 四張套路/四帶二. `isValidMove(board, cards, turn)` returns validity + type + rank.
- Play: 地主 leads; must Pass or beat with same count/type; 火箭 beats all, 炸彈 beats all except rocket/larger bomb; round ends after 2 consecutive passes; winner leads next.
- Scoring: 地主出完 → 每農民付定約分; 農民先出完 → 地主付每農民; each 炸彈/火箭 ×2 (e.g. 2炸彈+1火箭, 3分叫牌 → 24分/人).
- 3-player primary; 4-player variant rules documented but not required in Phase 1.

### Phase 1 considerations

| Concern | How it's handled |
|---------|------------------|
| **rules** | `doudizhu/rules.js` is the single source of truth; unit-testable in isolation (mirror `tests/rules.test.js` pattern). |
| **applying rules** | Controller's `handleClick` validates selected cards via `rules.js` before `makeMove`; illegal selections toast and stay selected. |
| **CSS style unify** | Reuse `--bg-primary`, `--accent-gold`, `--turn-*` variables; card faces use the same dark-green shell; new `doudizhu.css` follows the existing cascade order. |
| **code syntax** | ES modules, 2-space indent, semicolons, single quotes, named exports + classes (per `STRUCTURES.md` §7.13). |
| **uncaught errors** | Guard every `getElementById` (`if (el) ...`); wrap canvas/listener attach in try/catch in `prepareLocalDouDizhuBoard`; clear `onclick=null` before rebind to prevent duplicate handlers. |
| **code completion** | JSDoc on public methods; `getCanvasId()`/`getTurnIndicatorId()` etc. follow `GameBase` abstract-method contract so IDEs and `online-game-base.js` introspection work. |

### Phase 1 verification checklist

1. Serve via HTTP (Live Server port 5501); `file://` won't work (ES modules).
2. Main lobby shows three games; entering Dou Dizhu local PvP works.
3. Moves, bidding, and score enforce `rules.js`; undo/restart work; move record copies.
4. PvE: AI bids and plays legally; difficulty modal; cancel on leave works.
5. No new console errors; responsive layout on narrow viewport.
6. `STRUCTURES.md` updated with new file tree and integration points.

---

## Phase 2 — Online PvP (same Firebase DB)

### New/changed files

- `doudizhu/online-config.js`: `gamePrefix: 'doudizhu'`, 3 seat labels (`landlordPlayer`, `farmer1Player`, `farmer2Player`), `colorCodes` for 3-seat turn validation, room paths under `doudizhu-rooms/{roomId}`, `makeMoveAdapter` serializing played card-set, DOM IDs `-doudizhu`.
- `doudizhu/online-game-controller.js`, `doudizhu/online.js` — same thin-wrapper pattern as Chinese Chess/Gomoku.
- `main.js`: `__launchOnlineDouDizhu`, `__teardownOnlineDouDizhu`, `__showDouDizhuModeMenu`, online lobby navigation, teardown bookkeeping (`activeDouDizhuGame`, `localDouDizhuGame`).
- `index.html`: room view renders 3 player slots conditionally when `currentOnlineGame === 'doudizhu'` (reuse `view-room-room` via config-driven seat labels, or add `view-room-doudizhu`).
- `config/database.rules.json`: ensure `doudizhu-rooms` path writable (same rules as `rooms` / `gomoku-rooms`).

### Online flow

1. Shared lobby identity (`online-shared`) → create/join `doudizhu-rooms/{roomId}`.
2. 3 players seat (host + 2 join); spectators allowed.
3. `initOnlineDouDizhuGame(roomData, userId, role)` → `OnlineDouDizhuBase` syncs board/history/turn to Firebase under `gameState`.
4. Turn validation via `colorCodes[this.role]`; only current player's seat may play.
5. Bidding and card plays written as moves; result (地主勝 / 農民勝 + score multiplier) written via `writeResult`.
6. Request protocol (undo/restart/draw) reused from `online-game-base.js` — Dou Dizhu undo semantics differ (undo a play or a bid); handled in `handleAcceptRequest` per game.

---

## Constraints (do not violate)

- No new build tooling or dependencies (esbuild + clasp stay; `package.json` unchanged).
- No separate Firebase project — reuse `db` from `shared/firebase-init.js`; one new game tree only.
- Do not commit unless explicitly asked.
- Preserve Traditional Chinese UI and UTF-8 encoding.
- Update `STRUCTURES.md` when structural changes are made.
- Tear down every controller/listener when leaving a game or view.
- Verify the full affected flow in a browser before declaring done.

---

## Next step

Load the relevant local skills (`modern-web-guidance`, `quality-discipline`, `dev-lifecycle`, `karpathy-guidelines`) and begin Phase 1 implementation, starting with `doudizhu/rules.js` (TDD: failing rule tests first, then implementation).
