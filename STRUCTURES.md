# Project Structure & AI Editing Guidelines

> **AI Agent Protocol:** Before starting any task, the AI agent must state whether it intends to edit `STRUCTURES.md` or not.

This document describes the **current** structure of the `boardgamesonline`
project and the rules every AI (or human) editor must follow when changing it.

It reflects the **working tree**, including the refactor that moved shared online
modules into `online-shared/`.

---

## 1. What this project is

A **static web app** for playing board games in the browser:

- **Chinese Chess (中國象棋)** — local hotseat, local vs AI (PvE), and online PvP
  via Firebase Realtime Database.
- **Gomoku (五子棋)** — local hotseat, and online PvP via Firebase Realtime Database.
- **Go (圍棋)** — placeholder only; disabled in the menu.
- UI text is **Traditional Chinese (zh-Hant)**.
- Project name: **BoardGamesOnline** (version v1.0.0)

**Firebase Realtime Database (production):**
`https://board-games-online-65a0c-default-rtdb.asia-southeast1.firebasedatabase.app`

> **Credential location:** All credentials (Firebase project ID, database URL, GAS
> scriptIds, Google Sheet ID, OAuth client ID, deployment IDs) are stored in
> `CRED.md`, not in this document. If you need any credential, read `CRED.md`
> instead of searching here.

> **Firebase constraint — read before making changes.** This project uses
> **Firebase Realtime Database only**. There is **no `apiKey`**, **no Firebase
> web app**, and **no Firebase Authentication**, and none of those should ever
> be added. The setup was working before with this database-only
> configuration. If a change touches Firebase config, keep it `databaseURL`-
> only.
>
> Because the client never authenticates, **`config/database.rules.json` must
> never require `auth != null` or compare against `auth.uid`** — doing so
> rejects every write with `permission_denied` (and the client has no credential
> to satisfy it). The rules only validate the *shape* of the data; `userId` is a
> random id generated per page load, and ownership is client-declared. Note that
> Realtime Database rules have no `isArray()` / `isObject()` methods — use
> `isString()` / `isNumber()` / `isBoolean()` and `hasChildren()` instead.


**Emulator (optional local testing):** port 9000 (database), 9099 (auth) — see
`config/firebase.json`. The app targets production Firebase on every host unless
the `firebase-database-url` meta tag (or a `__FIREBASE_CONFIG__` global) overrides
it. To run rules against the emulator:
`npx firebase-tools emulators:exec --only database --project demo-boardgames --config config/firebase.json "<cmd>"`.

---

## 2. Directory overview

```text
boardgamesonline/
├─ index.html                     # Single page: all views + modals + import map
├─ main.js                        # Entry module: router, view switching, game launches
├─ style.css                      # CSS entry: single @import to responsive-modern.css
├─ build.js                       # esbuild bundle -> build/index.html
├─ CRED.md                        # Credentials (GAS scriptIds, Google Sheet ID, Firebase, OAuth) — gitignored
├─ .gitignore                     # Ignores build/, node_modules/, .vscode/, database-debug.log, pnpm-lock.yaml, globals.d.ts
├─ css/
│  ├─ base.css                    # Reset, layout shell, buttons, modals
│  ├─ game.css                    # Shared game wrapper / board / controls
│  ├─ online.css                  # Lobby, room view, seats, spectators
│  ├─ chat.css                    # Chat panel, spectator lists
│  ├─ mobile.css                  # Small-screen (@media) overrides
│  ├─ record.css                  # Player name bar, move record panel
│  ├─ gomoku.css                  # Gomoku-only layout overrides
│  ├─ doudizhu.css                # Dou Dizhu layout overrides (bid/play buttons, move record)
│  └─ responsive-modern.css       # Consolidated modern responsive styles (imported by style.css)
├─ shared/
│  ├─ firebase-init.js            # Firebase app + db init (modular SDK), exports db
│  ├─ firebase-shim.js            # Modular shim wrapping compat global
│  ├─ game-base.js                # GameBase class: shared controller lifecycle (render, teardown, move record, overlay)
│  ├─ rule-flags.js               # Feature flags
│  ├─ game-registry.js            # Game module registry
│  ├─ firebase-config.js          # Firebase database URL resolution
│  ├─ firebase-shim.js            # Modular shim wrapping compat global
│  ├─ error-boundary.js           # Error boundary wrapper
│  ├─ board-renderer.js           # Shared BoardRenderer canvas class
│  └─ app-check.js                # Firebase App Check logic
├─ online-shared/                 # Shared online modules (parameterized by per-game config)
│  ├─ online-context.js           # Firebase db + session state + timing constants
│  ├─ online-admin.js             # Admin panel: admin whitelist (add/remove), room deletion, user kick
│  ├─ online-connection.js        # Firebase connection state monitoring
│  ├─ online-lobby.js             # Lobby UI: username modal, session restore, room list actions
│  ├─ online-rooms.js             # Room view, seating, leave/reset, match start
│  ├─ online-room-list.js         # Realtime room browser + room creation
│  ├─ online-identity.js          # Username claim/release + presence heartbeat
│  ├─ online-navigation.js        # View navigation via window hooks
│  ├─ chat.js                     # ChatPanel + SpectatorList widgets
│  ├─ firebase-normalizers.js     # Firebase sparse object -> plain array helpers
│  ├─ online-game-base.js         # OnlineGameBase: Firebase sync, request protocol, result handling
│  ├─ online-paths.js             # Firebase data paths per game
│  ├─ online-sync-protocol.js     # Online sync request protocol
│  └─ online-lobby.js             # Lobby entry
├─ chinese-chess/
│  ├─ game.js                     # Public barrel (re-exports entry points)
│  ├─ game-controller.js          # Local hotseat + PvE controller (extends GameBase)
│  ├─ online-game-controller.js   # Online PvP controller (wraps online-shared base)
│  ├─ online.js                   # Online lobby entry: initOnlineLobby() (thin wrapper)
│  ├─ online-config.js            # ONLINE_CONFIG for Chinese Chess (paths, seats, rules, hooks)
│  ├─ rules.js                    # Board setup, movement, check/checkmate rules
│  ├─ repetition.js               # Repetition detection
│  ├─ ai.js                       # Board evaluation + alpha-beta search
│  ├─ board.js                    # Canvas renderer (BoardRenderer)
│  ├─ notation.js                 # Traditional Chinese move notation (中式記譜)
│  ├─ audio.js                    # Web Audio synthesized sound effects
│  └─ toast.js                    # Shared non-blocking toast
├─ gomoku/
│  ├─ game.js                     # Public barrel (re-exports entry points)
│  ├─ game-controller.js          # Local hotseat controller (extends GameBase)
│  ├─ online-game-controller.js   # Online PvP controller (wraps online-shared base)
│  ├─ online.js                   # Online lobby entry: initOnlineLobby() (thin wrapper)
│  ├─ online-config.js            # ONLINE_CONFIG for Gomoku (paths, seats, rules, hooks)
│  ├─ board.js                    # Canvas renderer (BoardRenderer)
│  ├─ configurable-rules.js       # Board size, win detection, move helpers
│  ├─ firebase-normalizers.js     # Gomoku Firebase normalizers
│  ├─ audio.js                    # Web Audio sound effects
│  └─ strings.js                  # Gomoku UI strings
├─ doudizhu/
│  ├─ game.js                     # Public barrel (re-exports entry points)
│  ├─ game-controller.js          # Local hotseat + PvE controller (extends GameBase)
│  ├─ online-game-controller.js   # Online PvP controller (wraps online-shared base)
│  ├─ online.js                   # Online lobby entry: initOnlineLobby() (thin wrapper)
│  ├─ online-config.js            # ONLINE_CONFIG for Dou Dizhu (paths, seats, rules, hooks)
│  ├─ rules.js                    # 54-card deck, 13 card types, bidding, scoring, validation
│  ├─ ai.js                       # Bid/play heuristics (3 difficulty levels)
│  ├─ board.js                    # CardRenderer — canvas card layout, hand/played/bottom piles
│  ├─ audio.js                    # Web Audio sound effects
│  ├─ strings.js                  # Dou Dizhu UI strings (Traditional Chinese)
│  └─ toast.js                    # Shared non-blocking toast
├─ go/                            # (go.js deleted — game disabled)
├─ config/
│  ├─ firebase.json               # Emulator ports (database 9000, auth 9099, hosting 5000, UI 4000)
│  └─ database.rules.json         # Firebase Realtime Database security rules
├─ build/                         # Build output (gitignored)
│  ├─ index.html
│  ├─ Code.gs
│  └─ appsscript.json
├─ tests/                         # Test files
├─ tests/helpers/                 # Test helpers (fake Firebase, AI benchmarks)
├─ hosting/                       # Firebase Hosting sign-in page
│  ├─ signin.js                   # Google ID token verification
│  └─ signin.html                 # Admin sign-in page
├─ gas-source/                    # Google Apps Script source (main web app)
│  ├─ Code.gs
│  └─ appsscript.json
├─ feedback-gas/                  # Feedback web app (Google Apps Script)
│  ├─ Code.gs
│  ├─ index.html
│  └─ appsscript.json
├─ feedback-automation/           # Feedback automation backend (Python)
│  ├─ backend/
│  │  ├─ feedback_collector.py
│  │  └─ .env.example
│  └─ apps-script/
│     └─ Code.js
├─ found_error.txt                # Kept as-is (empty debug file)
├─ .vscode/settings.json          # Live Server port 5501
├─ .firebaserc                    # Firebase project alias
├─ .firebase/                     # Local Firebase state
├─ package.json                   # npm deps (firebase, esbuild, ...)
├─ package-lock.json              # Locked npm dependency tree
├─ pnpm-lock.yaml                 # pnpm lockfile
├─ tsconfig.json                  # TypeScript checkJs config for build.js type check
├─ changelog.txt                  # Release notes (v0.0.1, v1.0.0)
├─ ISSUES.md                      # Auto-generated issue tracker (do not edit manually)
├─ SEND-EMAIL.txt                 # Feedback email reply tracking
├─ doudizhu-plan.md               # Dou Dizhu implementation plan
├─ doudizhu-rule.md               # Dou Dizhu rules reference
└─ .gitignore                     # Ignores build/, node_modules/, .vscode/, database-debug.log, pnpm-lock.yaml, globals.d.ts
```

- `chinese-chess/chat.js`, `gomoku/chat.js`, and all per-game
  `online-context.js`/`online-identity.js`/`online-room-list.js`/`online-rooms.js`/
  `online-navigation.js` files have been **deleted**; their logic lives in
  `online-shared/`.
- `go/go.js` has been **deleted**. The Go menu card remains disabled.
- `build/` is gitignored build output — regenerate with `node build.js`.
- `deepseek-harness/` was present in the workspace but is the DSH application
  checkout, not part of this project.
- **Recent cleanup (Dec 2026):** Removed build artifacts `bundle.*.js`, `style.*.css` from repo root; updated `.gitignore` to include `pnpm-lock.yaml` and `globals.d.ts`.

---

## 3. HTML structure (`index.html`)

`index.html` contains every "view" up front. Views are `<section>` or `<main>`
elements with class `view-section`, toggled by adding/removing `.hidden`
(`display: none !important`).

| Element ID              | Purpose                                              |
| ----------------------- | ---------------------------------------------------- |
| `main-content`          | Main game selection lobby                            |
| `chess-mode-menu`       | Chinese Chess mode selection                         |
| `gomoku-mode-menu`      | Gomoku mode selection                                |
| `view-online-lobby`     | Online room list / lobby                             |
| `view-room-room`        | Inside an online room (seats, spectators, chat)      |
| `view-chinese-chess`    | Chinese Chess board view                             |
| `view-gomoku`           | Gomoku board view                                    |
| `view-admin-panel`      | Admin panel (Google-identity login verified server-side via GAS `getGoogleUserEmail()` / `Session.getActiveUser()`; no email typing. Works for the deployer account — non-deployer admins need an OAuth client_id setup. Dashboard: manage admins, rooms, kick users. Header has「查看回饋」button linking to feedback GAS web app (opens in new tab)) |
| `session-modal`         | Restore previous online session prompt               |
| `username-modal`        | Username entry / change                              |
| `request-modal`         | Opponent request (undo/restart/draw)                 |
| `ai-difficulty-modal`   | PvE difficulty selection                             |
| `version-tag` (bottom-left fixed div) | Referenced in docs but not present as an element ID in `index.html`; version is shown via `changelog.txt` |

The markup is annotated with `#region CELL n: ...` comments. Preserve these.

### Routing / view switching (`main.js`)

Navigation is manual; there is no URL router.

- `hideAllViews()` hides every view.
- `showMainLobby()`, `showChessModeMenu()`, `showGomokuModeMenu()`,
  `showOnlineLobby()`, `showRoomView()` display one view.
- Game entry points:
  - `launchChineseChessLocalPvP()`
  - `launchChineseChessLocalPvE(difficulty)`
  - `launchGomokuLocalPvP()`
  - `launchOnlineChess(roomData, userId, role)`
  - `launchOnlineGomoku(roomData, userId, role)`
- `main.js` exposes navigation/launch functions on `window` so online modules can
  call them synchronously:
  `__showRoomRoute`, `__returnToOnlineLobby`, `__showOnlineLobby`,
  `__showChessModeMenu`, `__showGomokuModeMenu`, `__launchOnlineChess`,
  `__launchOnlineGomoku` (and lifecycle hooks `__teardownOnlineChess`,
  `__teardownOnlineGomoku`, `__leaveOnlineRoom` set elsewhere).

### Firebase config in dev (`index.html` import map)

The dev HTML uses an import map mapping bare specifiers to the Firebase 10.8
modular CDN:
- `firebase/app`, `firebase/database`, `firebase/auth` → `https://www.gstatic.com/firebasejs/10.8.0/...`

In the build (`build.js`), the import map is removed and Firebase Compat SDK
CDN scripts + the shim are injected instead.

---

## 4. Game module architecture

### 4.1 Chinese Chess

The public entry is `chinese-chess/game.js`, a **barrel**.

**Local controller** (`game-controller.js`)

- `class GameController` extends `GameBase` (from `shared/game-base.js`).
- Owns the `#chess-board` canvas, buttons, move record, status bar, sounds and local rules.
- `initChessGame()` creates the instance.
- Configuration: `configureHotseat()`, `configureAI({ aiColor, humanColor, difficulty })`.
- Lifecycle: `undo()`, `cancelPendingAI()`, `teardown()`, `renderMoveRecord()`,
  `copyMoves()`, `renderPlayerNames()`, `updatePlayerTurnHighlight()`,
  `setRestartAttention()`.

**Online controller** (`online-game-controller.js`)

- `initOnlineChessGame(roomData, userId, role)` wraps `online-shared`'s
  `createOnlineGameBase(ONLINE_CONFIG)` with `GameController`.
- Syncs moves/history/status to Firebase under `rooms/{roomId}`.

**Supporting modules**

| File                       | Responsibility                                              |
| -------------------------- | ----------------------------------------------------------- |
| `rules.js`                 | Constants (`RED='r'`, `BLACK='b'`), initial 10x9 board, move validation, check/flying-general, legal moves |
| `ai.js`                    | `evaluateBoard`, `generateLegalMoves`, `getAIMove`, `findBestMove`; negamax + alpha-beta + quiescence |
| `board.js`                 | `BoardRenderer` — canvas drawing, input coordinate mapping |
| `notation.js`              | `moveToNotation(board, from, to)` in Traditional Chinese    |
| `audio.js`                 | `sounds` singleton (move/capture/check/win)                 |
| `toast.js`                 | `showToast(message, durationMs)`                            |

**Online infrastructure** (in `online-shared/`)

| File                       | Responsibility                                              |
| -------------------------- | ----------------------------------------------------------- |
| `online-context.js`        | Firebase db + shared mutable `session`, timing constants    |
| `online-config.js` (chess) | `ONLINE_CONFIG`: paths, seat labels, rules hooks, window hook names, DOM IDs (`domIds`), color codes per seat (`colorCodes`), make-move adapter (`makeMoveAdapter`) |
| `online-identity.js`       | Username encoding/claim/release, presence updates           |
| `online-room-list.js`      | Realtime room list, stale-room cleanup, `createNewRoom()`   |
| `online-rooms.js`          | Room rendering, seat join/leave, heartbeat, match reset      |
| `online-navigation.js`     | `navigate`, `goToRoomView`, `goToOnlineLobby`               |
| `chat.js`                  | `ChatPanel` and `SpectatorList` classes                     |
| `firebase-normalizers.js`  | Rebuild arrays from Firebase sparse objects                 |
| `online-game-base.js`      | Firebase sync, request protocol (undo/restart/draw), result handling, canvas listener replacement (online handlers override base controller's local handlers), color-coded turn validation, make-move adapter for per-game move format, Gomoku direct-cell placement |

**Online config specifics for Chinese Chess:**

| Config key | Value |
|------------|-------|
| paths | `chess_online_users`, `chess_taken_names`, `rooms` |
| seat labels | `redPlayer` / `blackPlayer` |
| color codes | `redPlayer` = `'r'`, `blackPlayer` = `'b'` |
| DOM IDs | `online-side-column`, `live-spectator-list`, `live-spectator-count`, `live-chat-mount` |
| Move adapter | Pass-through `[from, to]` (Chess `makeMove(from, to)` takes objects) |


### 4.2 Gomoku

The public entry is `gomoku/game.js`, a **barrel**.

**Local controller** (`game-controller.js`)

- `class GomokuGame` extends `GameBase`.
- Owns the `#gomoku-board` canvas, buttons, move record, status bar, sounds and local rules.
- `initGomokuGame()` creates the instance.

**Online controller** (`online-game-controller.js`)

- `initOnlineGomokuGame(roomData, userId, role)` wraps `online-shared`'s
  `createOnlineGameBase(ONLINE_CONFIG)` with `GomokuGame`.
- Syncs to Firebase under `gomoku-rooms/{roomId}`.

**Supporting modules**

| File                       | Responsibility                                              |
| -------------------------- | ----------------------------------------------------------- |
| `configurable-rules.js`    | Constants (`BLACK='b'`, `WHITE='w'`), 15x15 board, win detection, notation |
| `board.js`                 | `BoardRenderer` — canvas drawing, input coordinate mapping |
| `audio.js`                 | `sounds` singleton (move/win)                               |
| `strings.js`               | `STRINGS` + `formatGomokuString`                            |

**Online infrastructure** (shared in `online-shared/`, configured by `gomoku/online-config.js`)

- Paths: `gomoku_online_users`, `gomoku_taken_names`, `gomoku-rooms`
- Seat labels: `blackPlayer` / `whitePlayer`
- Color codes: `blackPlayer` = `'b'`, `whitePlayer` = `'w'` (used for turn validation)
- DOM IDs use `-gomoku` suffix: `online-side-column-gomoku`, `live-spectator-list-gomoku`, `live-spectator-count-gomoku`, `live-chat-mount-gomoku`
- Move adapter: passes target cell `[to.row, to.col]` to Gomoku's `makeMove(row, col)`
- Gomoku board clicks place pieces directly on empty cells (no select-deselect needed)

**Firebase data paths**

Gomoku uses a separate database tree:
- `gomoku-rooms/{roomId}` — room metadata
- `gomoku-rooms/{roomId}/gameState` — board, turn, history, moves, result
- `chess` equivalent: `rooms/{roomId}` + `rooms/{roomId}/gameState`


### 4.3 Dou Dizhu (鬥地主)

The public entry is `doudizhu/game.js`, a **barrel**.

**Local controller** (`game-controller.js`)

- `class DouDizhuGame` extends `GameBase`.
- Owns the `#doudizhu-board` canvas, buttons, move record, status bar, sounds and local rules.
- `initDouDizhuGame()` creates the instance.
- Configuration: `configureHotseat()`, `configureAI({ aiIndex, humanIndex, difficulty })`.
- Implements 3-player bidding (1/2/3分/Pass), 13 card types, play/pass logic, scoring with bomb/rocket multipliers.
- Lifecycle: `undo()`, `cancelPendingAI()`, `teardown()`, `renderMoveRecord()`, `copyMoves()`.

**Online controller** (`online-game-controller.js`)

- `initOnlineDouDizhuGame(roomData, userId, role)` wraps `online-shared`'s
  `createOnlineGameBase(ONLINE_CONFIG)` with `DouDizhuGame`.
- Syncs to Firebase under `doudizhu-rooms/{roomId}` (Phase 2).

**Supporting modules**

| File                       | Responsibility                                              |
| -------------------------- | ----------------------------------------------------------- |
| `rules.js`                 | Constants (RANK_ORDER, RANK_VALUE), 54-card deck, deal, 13 card types, move validation, bidding rules, scoring |
| `ai.js`                    | Bid decision + card-play heuristic (play smallest valid beat, pass strategy) |
| `board.js`                 | `CardRenderer` — canvas card layout, hand/played/bottom piles, selection, animations |
| `audio.js`                 | `sounds` singleton (deal, bid, play, bomb/rocket, win/lose) |
| `strings.js`               | `STRINGS` + `formatDouDizhuString` — all UI text in Traditional Chinese |
| `toast.js`                 | Shared non-blocking toast |

**Online infrastructure** (shared in `online-shared/`, configured by `doudizhu/online-config.js`)

- Paths: `doudizhu_online_users`, `doudizhu_taken_names`, `doudizhu-rooms`
- Seat labels: `landlordPlayer` / `farmer1Player` / `farmer2Player` (3 seats)
- Color codes keyed by seat label values for turn validation
- DOM IDs use `-doudizhu` suffix: `online-side-column-doudizhu`, `live-spectator-list-doudizhu`, `live-spectator-count-doudizhu`, `live-chat-mount-doudizhu`
- Move adapter: serializes played card sets for Firebase sync

**Firebase data paths**

Dou Dizhu uses a separate database tree:
- `doudizhu-rooms/{roomId}` — room metadata
- `doudizhu-rooms/{roomId}/gameState` — board, turn, history, moves, result

---

## 5. CSS architecture

`style.css` is an **entry point only**; it contains a single `@import`:

```css
@import url('css/responsive-modern.css');
```

`css/responsive-modern.css` is the consolidated stylesheet (modern units:
`100dvh`/`100vw`, `vmin` for board sizing, `fr`/`grid`, `cqw`, `rem`).

The build (`build.js`) concatenates all CSS partials in this order into
`build/index.html`:
`base.css`, `game.css`, `online.css`, `chat.css`, `mobile.css`, `record.css`,
`gomoku.css`, `doudizhu.css`, `responsive-modern.css`.

**This order is significant** because the cascade and responsive overrides depend
on it. Put new rules in the most specific existing file rather than appending to
`style.css`.

- `.hidden { display: none !important; }` is the universal visibility toggle.
- `body.online-chess` / `body.online-gomoku` scope online-only layout styles.
- Colour palette: dark green shell (`#1e291d`, `#2b3a2a`, `#3b5039`, `#4a6348`),
  gold accents (`gold`/`#ffd700`), red for primary actions (`#d32f2f`).


## 6. Build & deploy (Google Apps Script via clasp)

1. `node build.js` — runs TypeScript type checking (`tsc --noEmit`), concatenates CSS,
   bundles JS via esbuild with minification for production, inlines CSS into
   `build/index.html`, and copies `gas-source/` files.
2. `clasp login` (first time only).
3. `clasp push -f` — push `build/` contents to the Apps Script project.
4. `clasp deploy --deploymentId <id>` — deploy as web app.

`gas-source/Code.gs` serves `build/index.html` via `doGet()` with `NATIVE` sandbox.

**Deployed web app:**
https://script.google.com/macros/s/AKfycbyVrIlWWoqjBDhYNmb--JdA89P1R_E0hskb7VUUSWok15f4zuqUu2JyNa1bCCohWijaIQ/exec

Current Apps Script deployment: version **129** (clasp deployment ID
`AKfycbyVrIlWWoqjBDhYNmb--JdA89P1R_E0hskb7VUUSWok15f4zuqUu2JyNa1bCCohWijaIQ`).

> **Credential location:** All credentials (GAS scriptIds, deployment IDs, Google
> Sheet ID, Firebase project ID, OAuth client ID) are stored in `CRED.md`, not in
> this document. If you need any credential, read `CRED.md` instead of searching
> here.

---
## 7. Guidelines for every AI editor

Follow these rules unless the user explicitly instructs otherwise.

### 7.1 General workflow

1. **Read the relevant files before editing.** Understand the surrounding code,
   imports, and lifecycle before changing anything.
2. Make the **smallest correct change**. Do not refactor unrelated code, rename
   things, reformat whole files, or "clean up" beyond the task.
3. Keep changes **consistent with existing patterns** (naming, structure,
   comments, error handling).
4. **Never invent framework/build tooling.** The project already has a build
   pipeline (`build.js`, `package.json`, esbuild, clasp); do not add additional
   tooling unless the user explicitly asks.
5. **Update `STRUCTURES.md` when structural changes are made.** If you add/remove
   files, change module boundaries, modify the directory tree, add new views,
   change Firebase data shapes, or alter controller lifecycles, update the
   directory overview (§2) and corresponding sections in this document.
   **Do not delete large proportions of existing content** — only amend the
   relevant parts. Any new file added to the project must be reflected in the
   directory tree in §2.
6. After editing, **verify the affected flow** manually. A Jest-style test suite exists under `tests/`
   (run with `node tests/runner.js`); all 5 test modules currently pass.

### 7.2 ES modules and imports

- Use native ES modules (`import` / `export`), `.js` extensions in relative
  import paths (required by the browser).
- Keep `chinese-chess/game.js` and `gomoku/game.js` as thin barrels; do not move
  game logic into them.
- Avoid circular imports. `main.js` is the app entry; game modules may reference
  it only through the `window.__*` hooks or dynamic import, never a static import.
- Use **dynamic import** for mode code that may not be needed immediately
  (`import('./chinese-chess/game.js')`), matching `main.js`.

### 7.3 Controller lifecycle and teardown (critical)

The Chinese Chess local and online controllers **share the same canvas and
buttons**. Failing to tear down causes duplicated click handlers (pieces move
twice) and leaked Firebase listeners.

- Whenever you replace or leave a controller, call `teardown()` (or the matching
  `window.__teardownOnlineChess()` / `window.__teardownOnlineGomoku()` /
  `window.__leaveOnlineRoom()` hook).
- Local handles live in `main.js` (`localChessGame`, `activeChessGame`,
  `localGomokuGame`, `activeGomokuGame`). Preserve this bookkeeping when adding
  new launch paths.
- Gomoku: always call `teardownGomoku()` before starting a new Gomoku match or
  leaving the Gomoku view.
- If you add a window event listener, canvas listener, interval, or Firebase
  `onValue` subscription, **remove it in `teardown()`**.
- Clear button handlers with `el.onclick = null` (as `main.js` does) before
  re-binding, or use named handlers you can remove.

### 7.4 Routing and views

- Add new screens as `.view-section` elements and include them in
  `hideAllViews()`.
- Switch views only through the existing `show*` functions.
- If an online module needs to navigate, call the appropriate `window.__*` hook
  (via `online-navigation.js`) rather than importing `main.js` directly.
- Keep `__showRoomRoute`, `__returnToOnlineLobby`, `__showOnlineLobby`,
  `__showChessModeMenu`, `__showGomokuModeMenu`, `__launchOnlineChess`,
  `__launchOnlineGomoku` exports/hooks in sync if you change names.

### 7.5 Canvas and rendering

- One `BoardRenderer` per canvas element; do not draw to the same canvas from two
  controllers simultaneously.
- Handle high-DPI scaling and resize in the renderer, not in feature code.
- Keep DOM ids used by JS stable. Before renaming or removing an id, grep for it
  across `index.html`, `main.js`, `chinese-chess/`, `gomoku/`, and
  `online-shared/`.

### 7.6 Firebase / online rules

- Reuse `db`, `session`, and the timing constants from `online-shared/online-context.js`.
- Do **not** create a second Firebase app or duplicate `initializeApp` calls.
- Username is the real identity; `userId` is generated per page load. Do not
  share or persist `userId` across tabs.
- When reading room data, always pass it through
  `online-shared/firebase-normalizers.js` (`normalizeBoard`, `normalizeHistory`,
  `normalizeMoves`) because Firebase strips `null`s and turns arrays into
  string-keyed objects.
- If you change the Firebase data shape, update **both** the writer and the
  reader/normalizer, and check the room list, room view, and match controllers
  together.
- Clean up listeners: keep exactly one room subscription (`session.roomUnsubscribe`)
  and unsubscribe when leaving a room.
- Preserve presence/room-cleanup behavior. Do not lower the grace windows without
  considering stale-room deletion and duplicated-tab edge cases.
- The app targets production Firebase on all hosts; use the
  `firebase-database-url` meta tag or `__FIREBASE_CONFIG__` to point at an
  emulator. Do not hardcode the emulator URL outside `shared/firebase-init.js`.
- Do not re-add anonymous Firebase Auth (`signInAnonymously`) or `auth`-based
  database rules — see the Firebase constraint in §1. Online identity is
  `session.username` plus a per-page-load `session.userId`.

### 7.6b Online game cross-game compatibility rules

The online game base (`online-shared/online-game-base.js`) is shared between
Chinese Chess, Gomoku, and Dou Dizhu. Per-game differences are configured via
`chinese-chess/online-config.js`, `gomoku/online-config.js`, and `doudizhu/online-config.js`:

- **`colorCodes`**: Keys are seat label VALUES (e.g. `redPlayer`, `blackPlayer`
  for chess; `blackPlayer`, `whitePlayer` for Gomoku; `landlordPlayer`, `farmer1Player`, `farmer2Player` for Dou Dizhu), values are the turn color
  strings (`'r'`/`'b'` for chess, `'b'`/`'w'` for Gomoku, role identifiers for Dou Dizhu). Used for turn
  validation in `handleClick`.
- **`domIds`**: DOM element IDs for the spectator/chat side panel. Each game
  uses its own suffix: `-gomoku` for Gomoku, `-doudizhu` for Dou Dizhu.
- **`makeMoveAdapter`**: Converts online `makeMove(from, to)` arguments to the
  base game's expected format. Chess passes through `[from, to]` (objects);
  Gomoku extracts `[to.row, to.col]` (numbers); Dou Dizhu serializes played card sets.
- **Canvas listeners**: `OnlineGameBase` removes the base controller's local
  canvas click/move listeners and attaches its own online versions that write
  to Firebase. Never add canvas listeners directly to the base controller that
  would conflict.
- **Gomoku clicks**: Place pieces directly on empty cells (no select-deselect).
  Chess uses select piece → select destination flow.
- **Dou Dizhu clicks**: Card selection from hand → play/pass buttons (select-deselect + action buttons).

### 7.7 HTML IDs, events and DOM

- Prefer `addEventListener` for persistent handlers; use direct `el.onclick`
  only for handlers that must be replaceable/cleared (existing pattern).
- Keep all required ids present in `index.html`; JS uses many direct
  `getElementById` lookups and silently guards missing elements. A missing id
  often means a feature silently stops working.
- Keep modals closed by default (`hidden` class).
- Do not move `script type="module" src="main.js"`; it must remain at the end of
  `<body>`.

### 7.8 CSS rules

- Add styles to the correct partial under `css/`, not to `style.css`.
- Do not reorder the build CSS concatenation order without a strong reason;
  order controls cascade.
- Use `.hidden` for visibility, and keep online-only styles under
  `body.online-chess` / `body.online-gomoku` where the existing code does.
- Keep responsive behavior working down to small phones; verify both desktop and
  narrow layouts if you touch layout.
- Do not use `!important` unless toggling visibility (`.hidden`) or unavoidable.

### 7.9 Localization and encoding

- All user-facing text is **Traditional Chinese (zh-Hant)**. Keep it that way and
  match the existing tone/terms (e.g. 對局桌, 紅方, 黑方, 旁觀者, 悔棋).
- Save files as **UTF-8**. Do not let editors rewrite Chinese text into mojibake.
- Some files contain `// #region ...` / `// #endregion` markers. Keep them; they
  document structure.
- Comments may be English or Traditional Chinese; match the file's existing
  language.

### 7.10 Generated and placeholder files

- `build/` is gitignored build output — regenerate with `node build.js`.
- Leave `go/` empty (game disabled) unless Go is explicitly requested.
- `found_error.txt` is kept as-is; do not modify unless asked.

### 7.11 Verification checklist

There is no test/lint command. Before declaring work done, serve the app and check
the affected path:

1. Start a static server (VS Code Live Server on port 5501) and open the app.
2. Main lobby renders; enable/disable states are correct.
3. Chinese Chess local hotseat: moves, flip toggle, undo, restart, move record,
   copy.
4. Chinese Chess PvE: difficulty modal, AI reply, cancel when leaving.
5. Chinese Chess online: lobby identity modal, create/join room, seating,
   spectator mode, chat, move sync between two tabs, leave/reset.
6. Gomoku local: moves, win detection, undo, restart, move record, copy.
7. Gomoku online: lobby identity modal, create/join room, seating,
   spectator mode, chat, **click empty cell to place piece**, move sync between
    two tabs, leave/reset, undo/restart/draw requests. Verify black moves only
    on black's turn and white moves only on white's turn.
8. Navigating in/out repeatedly does **not** duplicate moves or leak listeners.
9. No new console errors; responsive layout still works on a narrow viewport.

### 7.12 Git and secrets

- Do not commit unless the user explicitly asks.
- Inspect `git status` / `git diff` before committing; stage only intended files.
- Never commit secrets or credentials. The Firebase config is public client
  configuration, not a secret; do not add private keys.
- Preserve the existing `.gitignore` intent.
- If some text files are not commited when trying, it is fine as long as it does not affect the web app running.

### 7.13 Code style conventions

- 2-space indentation, semicolons, mostly single quotes in JS.
- Prefer `const`/`let`; avoid `var`.
- Prefer using other units than `px`
- Use named exports; use classes for stateful controllers/renderers/widgets and
  plain functions for helpers.
- Guard DOM lookups (`if (el) ...`) as the existing code does.
- Keep public entry points thin and put logic in the dedicated module.
- Do not add comments unless they explain non-obvious behavior; do not strip
  existing explanatory comments.

### 7.14 Deployment and commit workflow

Every edit to the project must follow this complete workflow:

1. **Always plan to push to test Repo.** For every change, push and sync to the github test repo.
2. **Commit to Git.** Stage only the intended files (inspect `git status`/`git diff` first) and commit with a clear versioned message.
3. **Build for GAS.** Run `node build.js` to regenerate `build/index.html` (self-contained, CSS+JS inlined).
4. **Deploy to Google Apps Script.** Run `clasp push -f`, then `clasp version`, then `clasp deploy -i <deploymentId> -V <versionNumber>` — always update the existing deployment, never create a new one.
5. **Push to GitHub TEST repo main branch.** Run `git push test-origin HEAD:main` — always sync directly to `main`, never create feature branches.
6. **Push to production GitHub repo main branch.** Run `git push origin HEAD:main` — always sync directly to `main`, never create feature branches.

This ensures every change is reviewed by the user, deployed to the live GAS web app, and backed up in both GitHub repositories.

### 7.15 Feedback Handling Workflow (ISSUES.md + SEND-EMAIL.txt)

User feedback is collected from the Google Sheet via the feedback-gas web app and recorded in ISSUES.md as `[📝 Feedback]` entries. Follow this workflow:

1. **Read feedback from ISSUES.md.** Each `[📝 Feedback]` entry contains: Email Address, Question, Response, Translation, Received date, and Status.
2. **Mark progress in SEND-EMAIL.txt.** If the entry has an email address, add the email + question + response summary to SEND-EMAIL.txt with `[PENDING]` status. After sending the email reply, update the line to `[SENT] YYYY-MM-DD — <note>`.
3. **Remind to send email notifications back.** For entries with an email address, remind the user (or yourself) in SEND-EMAIL.txt to send email notifications back. For entries with "Not provided", mark as "SEND-EMAIL not applicable (no email)" — no reply can be sent.
4. **Update ISSUES.md status.** After handling, update the Status field in the corresponding `[📝 Feedback]` entry in ISSUES.md.

Files involved:
- `ISSUES.md` — feedback entries appended here as `[📝 Feedback]` sections
- `SEND-EMAIL.txt` — tracking list of emails to reply to, with send status

- If no feedback is left, ask user if they allow fixing existing issues in `ISSUES.md`

---
## 8. Quick reference: common tasks

| Task | Where to work |
| ---- | ------------- |
| Add a new screen | `index.html` view section + `main.js` show function + `hideAllViews` + CSS partial |
| Change Chinese Chess rules | `chinese-chess/rules.js` (keep `ai.js` move generation consistent) |
| Change AI strength | `chinese-chess/ai.js` (`getAIMove` / search depth / evaluation) |
| Change online room behavior | `online-shared/online-rooms.js`, `online-room-list.js`, `online-context.js` timing |
| Change online identity/presence | `online-shared/online-identity.js`, `online-context.js` |
| Change chat UI | `online-shared/chat.js` + `css/chat.css` |
| Change Gomoku rules/board size | `gomoku/configurable-rules.js` |
| Change Gomoku online room behavior | `online-shared/online-rooms.js`, `online-room-list.js`, `online-context.js` timing (configured by `gomoku/online-config.js`) |
| Change Dou Dizhu rules | `doudizhu/rules.js` (13 card types, bidding, scoring) |
| Change Dou Dizhu AI | `doudizhu/ai.js` (bid/play heuristics) |
| Change Dou Dizhu online room behavior | `online-shared/online-rooms.js`, `online-room-list.js`, `online-context.js` timing (configured by `doudizhu/online-config.js`) |
| Change global layout/buttons | `css/base.css` |
| Change small-screen layout | `css/mobile.css` |
| Rebuild for GAS deploy | `node build.js`, then `clasp push -f` |
| Change Firebase emulator ports | `config/firebase.json` |

---

## 9. Golden rules (summary)

1. **No new build tooling or dependencies** without explicit permission (project already has esbuild + clasp).
2. **Tear down** every controller/listener when leaving a game or view.
3. **Serve over HTTP**; ES modules do not work from `file://`.
4. **Keep the barrels** (`chinese-chess/game.js`, `gomoku/game.js`) and module boundaries intact.
5. **Normalize Firebase data**; never assume arrays survive the round-trip.
6. **Reuse `online-shared/online-context.js`** session and timing constants.
7. **Add CSS to the right partial**; never reorder imports casually.
8. **Keep DOM ids and window hooks in sync.**
9. **Preserve Traditional Chinese UI and UTF-8 encoding.**
10. **Verify the full affected flow** in a browser before finishing.

## 11. Version tagging

All edits to source code must include a version tag bump following `va.b.c` (e.g., `v1.0.0`):

| Level | When to use | What to increment |
|-------|-------------|-------------------|
| **Patch** | Every single code edit | `c` + 1 |
| **Minor** | Stable release (new feature, backwards-compatible) | `b` + 1, `c` reset to 0 |
| **Major** | Big release (breaking changes, major redesign) | Ask user first, then `a` + 1, `b` and `c` reset to 0 |

Always update the version tag in `changelog.txt` and any version display in the app after incrementing.
