// #region Dou Dizhu Online Configuration (Phase 2)
import { 
  RANK_VALUE, 
  getCardType, 
  isValidMove, 
  validatePlay,
  checkBiddingEnd,
  calculateScore,
  nextPlayer,
  isRoundEnd,
  getRoundWinner,
  BID_VALUES,
  PASS,
  dealCards
} from './rules.js';
import { normalizeDouDizhuState } from '../online-shared/firebase-normalizers.js';

/**
 * Create initial game state for a new room or rematch.
 *
 * In Dou Dizhu every game (including a rematch after resetRoomAfterGame)
 * starts with a fresh shuffled deal, so this deals new cards each time it is
 * called. That is intentional: online reset = new deal, not a continuation of
 * the previous game's hands.
 */
function createInitialGameState() {
  const { players, bottom } = dealCards();
  return {
    phase: 'bidding',
    hands: players,
    bottomCards: bottom,
    landlordIndex: -1,
    currentBid: 0,
    bidHistory: [],
    currentPlayer: 0, // Player 0 starts bidding
    playHistory: [],
    lastPlay: null,
    isGameOver: false,
    winner: null,
    score: 0,
    bombs: 0,
    rockets: 0
  };
}

export const ONLINE_CONFIG = {
  gamePrefix: 'doudizhu',
  sessionKey: 'doudizhu_session',
  paths: {
    onlineUsers: 'online_users',
    takenNames: 'taken_names',
    rooms: 'rooms'
  },
  roomDisplayPrefix: '鬥地主桌',
  seatLabels: {
    PLAYER_1: 'landlordPlayer',
    PLAYER_2: 'farmer1Player',
    PLAYER_3: 'farmer2Player'
  },
  statusLabels: {
    waiting: '等待玩家加入',
    playing: '對戰中'
  },
  spectatorLabels: {
    empty: '目前沒有旁觀者'
  },
  roleNames: (role) => {
    if (role === 'landlord') return '地主';
    if (role === 'farmer1') return '農民1';
    if (role === 'farmer2') return '農民2';
    if (role === 'unseated') return '尚未入座的玩家';
    return '旁觀者';
  },
  roleShort: (role) => {
    if (role === 'landlord') return '主';
    if (role === 'farmer1') return '農1';
    if (role === 'farmer2') return '農2';
    if (role === 'unseated') return '未';
    return '觀';
  },
  roleClass: (role) => {
    if (role === 'landlord') return 'landlord';
    if (role === 'farmer1') return 'farmer';
    if (role === 'farmer2') return 'farmer';
    if (role === 'unseated') return 'unseated';
    return 'spectator';
  },
  // Game-specific functions for online sync
  initialBoardFn: createInitialGameState,
  initialTurn: 0, // player 0 starts bidding
  validateMoveFn: (controller, fromCards, toData) => {
    // Validation is handled in controller's makeMove
    return true;
  },
  checkGameStateFn: (controller) => {
    // Check if game ended after a move
    if (controller.isGameOver) return;
    
    // CODE GUARD: Bidding phase end must be detected here so remote clients
    // can transition from bidding to playing when synced state arrives.
    // See ISSUES.md: "Dou Dizhu: Online game doesn't sync bidding phase correctly".
    if (controller.phase === 'bidding') {
      const result = checkBiddingEnd(controller.bidHistory);
      if (result.ended) {
        if (result.winnerIndex === null) {
          // Misdeal - all passed
          controller.phase = 'ended';
          controller.isGameOver = true;
          controller.onTerminal({ winnerColor: null, winner: '廢牌', reason: 'misdeal' });
          return;
        }
        // Someone won the bid
        controller.landlordIndex = result.winnerIndex;
        controller.currentBid = result.bid;
        // Give bottom cards to landlord
        if (controller.hands && controller.bottomCards) {
          controller.hands[controller.landlordIndex].push(...controller.bottomCards);
          controller.hands[controller.landlordIndex].sort((a, b) => RANK_VALUE[a.rank] - RANK_VALUE[b.rank]);
        }
        // Landlord leads first
        controller.phase = 'playing';
        controller.currentPlayer = controller.landlordIndex;
        controller.updateRendererState();
        controller.updateStatus();
        controller.render();
        return;
      }
    }
    
    // Check if current player has no cards (win)
    if (controller.hands && controller.hands[controller.currentPlayer] && controller.hands[controller.currentPlayer].length === 0) {
      const landlordWon = controller.currentPlayer === controller.landlordIndex;
      controller.winner = landlordWon ? 'landlord' : 'farmers';
      controller.isGameOver = true;
      controller._pendingResult = { 
        winner: landlordWon ? 'landlord' : 'farmer', 
        reason: 'win' 
      };
      controller.onTerminal({ 
        winnerColor: landlordWon ? 'landlord' : 'farmer', 
        winner: landlordWon ? '地主' : '農民', 
        reason: 'win' 
      });
      return;
    }
    
    // Check if round ended (two consecutive passes)
    if (controller.isRoundEnd && controller.isRoundEnd(controller.playHistory)) {
      const winner = controller.getRoundWinner ? controller.getRoundWinner(controller.playHistory) : null;
      if (winner !== null) {
        controller.currentPlayer = winner;
        controller.lastPlay = null;
      }
    }
    
    controller.updateStatus();
  },
  getWinCellsFn: () => null, // Not used for card games
  // Hook names for window functions
  launchOnlineGameFn: '__launchOnlineDouDizhu',
  onOnlineGameEndedHook: '__onOnlineDouDizhuGameEnded',
  teardownOnlineGameHook: '__teardownOnlineDouDizhu',
  showRoomRouteHook: '__showRoomRoute',
  returnToOnlineLobbyHook: '__returnToOnlineLobby',
  showOnlineLobbyHook: '__showOnlineLobby',
  showModeMenuHook: '__showDouDizhuModeMenu',
  bodyClassOnline: 'online-doudizhu',
  // Color code per seat for turn validation (keyed by seat label VALUE)
  // Used by online-game-base.js handleClick to verify it's the player's turn
  colorCodes: {
    landlordPlayer: 'landlord',
    farmer1Player: 'farmer',
    farmer2Player: 'farmer'
  },
  // Adapter to convert online base's makeMove(from, to) to Dou Dizhu's format
  // from = selected card indices, to = { action: 'play'|'pass', cards: [...] }
  makeMoveAdapter: (from, to) => [from, to],
  // Dou Dizhu uses CardRenderer hit-testing (card indices, pass/play buttons),
  // not a row/col board grid. Handle clicks per game and route actions through
  // makeMove so makeMoveAdapter + Firebase sync are used.
  handleClickFn(e) {
    if (this.isGameOver) return;
    if (this.role === 'spectator') return;
    if (this.phase !== 'playing') return;
    if (this.currentPlayer !== this.humanIndex) return;

    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const index = this.renderer.getCardIndexAt(x, y);
    if (!(index >= 0 || index === -2 || index === -3)) return;

    if (index >= 0) {
      if (this.selectedIndices.has(index)) {
        this.selectedIndices.delete(index);
      } else {
        this.selectedIndices.add(index);
      }
      this.updateRendererState();
      this.render();
      return;
    }

    if (index === -2) {
      if (!this.lastPlay || this.lastPlay.type === 'pass') {
        if (typeof this.showToast === 'function') this.showToast('首出不能不出');
        return;
      }
      this.makeMove('pass', { action: 'pass' });
      return;
    }

    if (index === -3) {
      const selected = Array.from(this.selectedIndices).sort((a, b) => a - b);
      if (selected.length === 0) return;
      const hand = this.hands[this.currentPlayer] || [];
      const cards = selected.map(i => hand[i]);
      if (cards.some(card => !card)) return;
      const validation = validatePlay(cards, this.lastPlay, hand);
      if (!validation.valid) {
        if (typeof this.showInvalidPlayModal === 'function') {
          this.showInvalidPlayModal(validation.error || '不合法的牌型');
        }
        return;
      }
      this.makeMove(selected, { action: 'play', cards });
    }
  },
  // DOM IDs for online side panel (spectator list + chat)
  domIds: {
    sideColumn: 'online-side-column-doudizhu',
    spectatorList: 'live-spectator-list-doudizhu',
    spectatorCount: 'live-spectator-count-doudizhu',
    chatMount: 'live-chat-mount-doudizhu'
  },
  // Function to enter a room (used by room list)
  enterRoomFn: (roomId) => {
    if (typeof window.joinRoom === 'function') {
      window.joinRoom(roomId);
    }
  },

  // Sync protocol for Dou Dizhu: serializes/deserializes the full game state
  // (hands, bottomCards, phase, etc.) so online state restoration preserves
  // card ownership across a Firebase round-trip.
  // CODE GUARD: do not remove — Dou Dizhu online state restoration depends on
  // hands/bottomCards being proper arrays (ISSUES.md: Firebase Normalizers
  // Dou Dizhu card arrays bug).
  syncProtocol: {
    serialize: (controller) => {
      const state = controller.getSerializableState ? controller.getSerializableState() : {};
      return {
        board: null, // Dou Dizhu doesn't use a board grid
        turn: controller.currentPlayer,
        lastMove: controller.lastPlay ? { ...controller.lastPlay } : null,
        moveCount: controller.moveCount || 0,
        history: [],
        moves: [],
        ...state // hands, bottomCards, phase, landlordIndex, currentBid, etc.
      };
    },
    deserialize: (payload) => {
      return normalizeDouDizhuState({
        board: null,
        turn: payload.currentPlayer,
        lastMove: payload.lastPlay || null,
        moveCount: payload.moveCount || 0,
        history: [],
        moves: [],
        ...payload // hands, bottomCards, phase, etc.
      });
    },
    validateMove: () => true, // Dou Dizhu validates moves in its controller
    applyMove: () => ({ success: true }), // Dou Dizhu applies moves via handleClickFn + makeMove
    getStateVersion: (controller) => controller.moveCount || 0,
    restore: (controller, state, version) => {
      controller.restoreState(normalizeDouDizhuState(state));
    }
  }
};
// #endregion