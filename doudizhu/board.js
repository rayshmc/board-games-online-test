// #region Dou Dizhu Card Renderer
// Canvas-based card layout for hand, played piles, and bottom cards

import { RANK_ORDER, RANK_VALUE } from './rules.js';

// Card dimensions
const CARD_WIDTH = 80;
const CARD_HEIGHT = 112;
const CARD_RADIUS = 8;
const CARD_SPACING = 32; // Horizontal spacing between cards in hand (more breathing room)
const CARD_OVERLAP = 40; // Overlap when many cards (increased spacing)

// Colors
const COLORS = {
  background: '#1e291d',
  cardBack: '#2b3a2a',
  cardFront: '#ffffff',
  cardBorder: '#3b5039',
  redText: '#d32f2f',
  blackText: '#1a1a1a',
  goldText: '#ffd700',
  selectedGlow: '#ffd700',
  playAreaBg: '#2a3f2a',
  textPrimary: '#e8e8e8',
  textSecondary: '#a0a0a0',
  turnIndicator: '#ffd700',
  farmerColor: '#4db6ac',
  landlordColor: '#ff5252'
};

// Suit symbols
const SUIT_SYMBOLS = {
  '♠': '♠', '♥': '♥', '♣': '♣', '♦': '♦', '★': '★'
};

// Rank display names
const RANK_DISPLAY = {
  '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  '10': '10', 'J': 'J', 'Q': 'Q', 'K': 'K', 'A': 'A', '2': '2',
  'SJ': '小鬼', 'BJ': '大鬼'
};

/**
 * CardRenderer - handles all canvas drawing for Dou Dizhu
 * 
 * @class CardRenderer
 * @description Renders the game state including hand cards, played piles, 
 * bottom cards, current play, and turn indicator.
 * Handles mouse/touch events for card selection.
 * 
 * @param {HTMLCanvasElement} canvas - The canvas element to draw on
 * 
 * @property {Array<Object>} handCards - Current player's hand cards
 * @property {Set<number>} selectedIndices - Indices of selected cards
 * @property {number} hoverIndex - Index of hovered card (-1 if none)
 * @property {Array<Object>} bottomCards - The 3 bottom cards (底牌)
 * @property {Array<Array>} playedPiles - Cards played by each player [3]
 * @property {Object|null} lastPlay - Last play on table {playerIndex, cards, type}
 * @property {number} currentPlayer - Current player index (0, 1, 2)
 * @property {string} playerRole - 'landlord' | 'farmer' | 'spectator'
 * @property {number} landlordIndex - Which player is landlord (0-2)
 * @property {boolean} showBottomCards - Whether to reveal bottom cards
 * @property {string} phase - Game phase: 'idle' | 'bidding' | 'playing' | 'ended'
 * @property {boolean} isHotseat - Whether in hotseat mode (3 local players)
 * @property {number} humanIndex - Local human's seat index (PvE/online)
 * @property {Function} onCardSelect - Callback when card is clicked (index)
 */
export class CardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = window.devicePixelRatio || 1;
    
    // Layout state
    this.handCards = [];           // Current player's hand
    this.selectedIndices = new Set(); // Selected card indices
    this.hoverIndex = -1;          // Hovered card index
    this.bottomCards = [];         // Bottom 3 cards
    this.playedPiles = [[], [], []]; // Cards played by each player (0=landlord, 1=farmer1, 2=farmer2)
    this.lastPlay = null;          // Last play on table { playerIndex, cards, type }
    this.currentPlayer = 0;        // Current player index (0, 1, 2)
    this.playerRole = 'farmer';    // 'landlord' | 'farmer' | 'spectator'
    this.landlordIndex = 0;        // Which player is landlord
    this.showBottomCards = false;  // Whether to reveal bottom cards
    this.phase = 'idle';           // 'idle' | 'bidding' | 'playing' | 'ended'
    this.isHotseat = false;        // Hotseat: every seat is a local human
    this.humanIndex = 0;           // Local human's seat (PvE / online)
    
    // Hand card horizontal scroll (for narrow screens where cards overflow)
    this.handScrollX = 0;          // Current horizontal scroll offset (px)
    this._touchStartX = 0;         // Touch start X for drag detection
    this._touchStartScrollX = 0;   // Scroll X at touch start
    this._isDragging = false;      // Whether current touch is a drag (not tap)
    
    // Animation state
    this.animations = [];
    
    // Callbacks
    this.onCardSelect = null;
    
    this.resize();
    this.bindEvents();
    // Paint the board immediately so it never starts blank (even if
    // GameBase.init()'s deferred first frame races a layout shift that
    // zeroes the canvas size). render() is idempotent and safe to call here.
    this.render();
  }
  
  /**
   * Handle canvas resize
   */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    let width = rect.width || 0;
    let height = rect.height || 0;

    // Fallbacks so the canvas is never left 0x0 (which would clear the bitmap
    // and leave the board blank until the next interaction). Matches the
    // fallback pattern used by the Gomoku / Chinese Chess renderers.
    if (!width && this.canvas.clientWidth) width = this.canvas.clientWidth;
    if (!height && this.canvas.clientHeight) height = this.canvas.clientHeight;
    const parent = this.canvas.parentElement;
    if (!width && parent) width = parent.getBoundingClientRect().width || 0;
    if (!height && parent) height = parent.getBoundingClientRect().height || 0;
    if (!width) width = 360;
    if (!height) height = 360;

    const dpr = this.dpr || 1;

    // Reset any previous transform before applying DPR scale, otherwise
    // repeated resize() calls (constructor + GameBase.init + window resize)
    // compound the scale.
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.scale(dpr, dpr);
    this.width = width;
    this.height = height;
  }
  
  /**
   * Bind mouse/touch events
    * Idempotent: previous bindings are removed first so repeated calls
    * (e.g. re-entering online mode) never stack duplicate listeners.
   */
  bindEvents() {
    this.unbindEvents();

    this._boundMouseMove = (e) => this.handleMouseMove(e);
    this._boundMouseLeave = () => { this.hoverIndex = -1; this.render(); };
    this._boundClick = (e) => this.handleClick(e);
    this._boundTouchStart = (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      this._touchStartX = touch.clientX;
      this._touchStartScrollX = this.handScrollX;
      this._isDragging = false;
      this.handleMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    };
    this._boundTouchMove = (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      const dx = touch.clientX - this._touchStartX;
      // If moved beyond threshold, treat as drag (scroll), not tap
      if (Math.abs(dx) > 8) {
        this._isDragging = true;
        const newScroll = this._touchStartScrollX - dx;
        this.handScrollX = this.clampScroll(newScroll);
        this.render();
      }
      this.handleMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    };
    this._boundTouchEnd = (e) => {
      e.preventDefault();
      // Only treat as click if it wasn't a drag
      if (!this._isDragging) {
        this.handleClick(e.changedTouches[0]);
      }
    };
    this._boundWheel = (e) => {
      e.preventDefault();
      // Horizontal scroll with wheel (Shift + wheel or just wheel)
      const dx = e.deltaY || 0;
      if (Math.abs(dx) > 2) {
        const newScroll = this.handScrollX + dx;
        this.handScrollX = this.clampScroll(newScroll);
        this.render();
      }
    };

    this.canvas.addEventListener('mousemove', this._boundMouseMove);
    this.canvas.addEventListener('mouseleave', this._boundMouseLeave);
    this.canvas.addEventListener('click', this._boundClick);
    this.canvas.addEventListener('touchstart', this._boundTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this._boundTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._boundTouchEnd, { passive: false });
    this.canvas.addEventListener('wheel', this._boundWheel, { passive: false });
  }
  
  /**
   * Remove all bound event listeners (safe to call multiple times)
   * Cleans up mouse, touch, and click event listeners to prevent memory leaks
   */
  unbindEvents() {
    if (!this.canvas) return;
    const remove = (type, fn, opts) => {
      if (fn) this.canvas.removeEventListener(type, fn, opts);
    };
    remove('mousemove', this._boundMouseMove);
    remove('mouseleave', this._boundMouseLeave);
    remove('click', this._boundClick);
    remove('touchstart', this._boundTouchStart, { passive: false });
    remove('touchmove', this._boundTouchMove, { passive: false });
    remove('touchend', this._boundTouchEnd, { passive: false });
    remove('wheel', this._boundWheel, { passive: false });
    this._boundMouseMove = null;
    this._boundMouseLeave = null;
    this._boundClick = null;
    this._boundTouchStart = null;
    this._boundTouchMove = null;
    this._boundTouchEnd = null;
    this._boundWheel = null;
  }
  
  /**
   * Handle mouse/touch move for hover effect on cards
   * @param {{ clientX: number, clientY: number }} e - Mouse or touch coordinates
   */
  handleMouseMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    this.hoverIndex = this.getCardIndexAt(x, y);
    this.render();
  }
  
  /**
   * Handle click/tap on cards
   * @param {{ clientX: number, clientY: number }} e - Click or touch coordinates
   */
  handleClick(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const index = this.getCardIndexAt(x, y);
    if (index >= 0 && this.onCardSelect) {
      this.onCardSelect(index);
    }
  }
  
  /**
   * Get card index at screen coordinates
   * Checks hand cards only
   * @param {number} x - X coordinate relative to canvas
   * @param {number} y - Y coordinate relative to canvas
   * @returns {number} Card index (>=0), or -1 for none
   */
  getCardIndexAt(x, y) {
    // Check hand cards (bottom area)
    const handY = this.getHandY();
    if (y >= handY && y <= handY + CARD_HEIGHT) {
      const layout = this.calculateHandLayout();
      // Offset x by scroll amount since cards are drawn at x - handScrollX
      const adjustedX = x + this.handScrollX;
      for (let i = layout.length - 1; i >= 0; i--) { // Top card first
        const card = layout[i];
        if (adjustedX >= card.x && adjustedX <= card.x + CARD_WIDTH &&
            y >= card.y && y <= card.y + CARD_HEIGHT) {
          return card.index;
        }
      }
    }
    return -1;
  }
  
  /**
   * Calculate hand card layout positions
   * Handles overlapping for many cards and centers the hand horizontally
   * @returns {Array<Object>} Array of card layout objects {index, x, y, card, selected, hovered}
   */
  calculateHandLayout() {
    const count = this.handCards.length;
    if (count === 0) return [];
    
    const availableWidth = this.width - 40;
    const totalWidth = count * CARD_WIDTH;
    const spacing = count > 10 ? CARD_OVERLAP : Math.min(CARD_SPACING, availableWidth / (count + 1));
    // Left margin so leftmost card never touches screen edge
    const leftMargin = 14;
    const centeredStart = (this.width - (count - 1) * spacing - CARD_WIDTH) / 2;
    const startX = Math.max(leftMargin, centeredStart);
    // Track total hand width and start position for scroll clamping
    this._handTotalWidth = (count - 1) * spacing + CARD_WIDTH;
    this._handStartX = startX;
    // Reset scroll when hand changes and no longer needs scrolling
    if (this._handTotalWidth <= this.width) {
      this.handScrollX = 0;
    } else {
      // Clamp scroll to valid range after hand changes
      this.handScrollX = this.clampScroll(this.handScrollX);
    }
    // Add more bottom margin to prevent cards from being too close to edge
    const bottomMargin = 30;
    const handY = this.height - CARD_HEIGHT - bottomMargin;
    
    return this.handCards.map((card, index) => ({
      index,
      x: startX + index * spacing,
      y: handY,
      card,
      selected: this.selectedIndices.has(index),
      hovered: this.hoverIndex === index
    }));
  }
  
  /**
   * Get the Y position of the hand area (used for click detection)
   * @returns {number} Y coordinate of the top of the hand cards
   */
  getHandY() {
    const bottomMargin = 30;
    return this.height - CARD_HEIGHT - bottomMargin;
  }

  /**
   * Clamp the horizontal scroll offset so cards never scroll past either edge.
   * @param {number} scrollX - Desired scroll offset
   * @returns {number} Clamped scroll offset
   */
  clampScroll(scrollX) {
    if (!this._handTotalWidth || this._handTotalWidth <= this.width) return 0;
    // Scroll range: 0 (leftmost card at startX) to startX + totalWidth - width
    // (rightmost card's right edge at screen right edge)
    const maxScroll = this._handStartX + this._handTotalWidth - this.width;
    return Math.max(0, Math.min(scrollX, maxScroll));
  }
  
  /**
   * Check if it's current player's turn
   * Action buttons (pass/play) are only meaningful while the playing phase is active.
   * Bidding uses the dedicated bid buttons in the toolbar.
   * - Hotseat: all 3 players are local, show buttons for any player's turn
   * - PvE: only human player (humanIndex) sees buttons on their turn
   * - Spectator: never shows buttons
   * @returns {boolean} True if current player should see action buttons
   */
  isCurrentPlayerTurn() {
    if (this.phase !== 'playing') return false;
    if (this.playerRole === 'spectator') return false;

    // Hotseat mode: all players are human, show buttons on every turn
    if (this.isHotseat) {
      return this.currentPlayer >= 0 && this.currentPlayer <= 2;
    }

    // PvE / online: only the local human sees buttons on their turn
    if (this.playerRole === 'landlord' || this.playerRole === 'farmer') {
      if (this.humanIndex !== undefined && this.humanIndex !== null) {
        return this.currentPlayer === this.humanIndex;
      }
      // Fallback: assume human is player 0
      return this.currentPlayer === 0;
    }

    return this.currentPlayer === 0;
  }
  
  /**
   * Update game state from controller
   * @param {Object} state - Partial game state to update
   * @param {Array<Object>} [state.handCards] - Current player's hand
   * @param {Array<Object>} [state.bottomCards] - Bottom 3 cards
   * @param {Array<Array>} [state.playedPiles] - Played cards for each player
   * @param {Object|null} [state.lastPlay] - Last play on table
   * @param {number} [state.currentPlayer] - Current player index
   * @param {string} [state.playerRole] - 'landlord' | 'farmer' | 'spectator'
   * @param {number} [state.landlordIndex] - Landlord player index
   * @param {boolean} [state.showBottomCards] - Whether to show bottom cards
   * @param {Array<number>} [state.selectedIndices] - Selected card indices
   * @param {string} [state.phase] - Game phase
   * @param {boolean} [state.isHotseat] - Hotseat mode flag
   * @param {number} [state.humanIndex] - Human player seat index
   */
  updateState(state) {
    if (state.handCards !== undefined) this.handCards = state.handCards;
    if (state.bottomCards !== undefined) this.bottomCards = state.bottomCards;
    if (state.playedPiles !== undefined) this.playedPiles = state.playedPiles;
    if (state.lastPlay !== undefined) this.lastPlay = state.lastPlay;
    if (state.currentPlayer !== undefined) this.currentPlayer = state.currentPlayer;
    if (state.playerRole !== undefined) this.playerRole = state.playerRole;
    if (state.landlordIndex !== undefined) this.landlordIndex = state.landlordIndex;
    if (state.showBottomCards !== undefined) this.showBottomCards = state.showBottomCards;
    if (state.selectedIndices !== undefined) this.selectedIndices = new Set(state.selectedIndices);
    if (state.phase !== undefined) this.phase = state.phase;
    if (state.isHotseat !== undefined) this.isHotseat = state.isHotseat;
    if (state.humanIndex !== undefined) this.humanIndex = state.humanIndex;
    this.render();
  }
  
  /**
   * Set selected card indices
   */
  setSelection(indices) {
    this.selectedIndices = new Set(indices);
    this.render();
  }
  
  /**
   * Main render function
   */
  render() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    
    // Draw background
    this.ctx.fillStyle = COLORS.background;
    this.ctx.fillRect(0, 0, this.width, this.height);
    
    // Draw table/felt
    this.drawTable();
    
    // Draw bottom cards (top center)
    this.drawBottomCards();
    
    // Draw played piles for each player
    this.drawPlayedPiles();
    
    // Draw current play in center (cards only, no text labels inside board)
    this.drawCurrentPlay();
    
    // Draw hand cards (bottom)
    this.drawHand();
    
    // Draw animations
    this.drawAnimations();
  }
  
  /**
   * Draw table background
   */
  drawTable() {
    // Green felt oval
    const cx = this.width / 2;
    const cy = this.height / 2;
    const rx = this.width * 0.4;
    const ry = this.height * 0.35;
    
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    this.ctx.fillStyle = '#1a3a1a';
    this.ctx.fill();
    this.ctx.restore();
  }
  
  /**
   * Draw bottom cards (底牌)
   */
  drawBottomCards() {
    const cx = this.width / 2;
    const y = 40;
    const count = this.bottomCards.length;
    
    if (count === 0) return;
    
    const spacing = 90;
    const cardWidth = CARD_WIDTH * 0.8;
    const totalWidth = (count - 1) * spacing + cardWidth;
    const startX = cx - totalWidth / 2;
    
    this.bottomCards.forEach((card, i) => {
      const x = startX + i * spacing;
      const faceUp = this.showBottomCards;
      this.drawCard(this.ctx, x, y, card, faceUp, 0.8);
    });
    
    // Label
    this.ctx.fillStyle = COLORS.textSecondary;
    this.ctx.font = '14px sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('底牌', cx, y - 8);
  }
  
  /**
   * Draw played cards for each player
   */
  drawPlayedPiles() {
    // Player positions: 0=bottom (local), 1=left, 2=right
    const positions = [
      { x: this.width / 2, y: this.height - CARD_HEIGHT - 160, align: 'center' }, // Local player (hand area)
      { x: 80, y: this.height / 2, align: 'left', rotate: -Math.PI / 2 }, // Left player
      { x: this.width - 80, y: this.height / 2, align: 'right', rotate: Math.PI / 2 } // Right player
    ];
    
    positions.forEach((pos, i) => {
      const pile = this.playedPiles[i];
      if (pile.length === 0) return;
      
      // Only show last play for each player
      const lastPlay = pile[pile.length - 1];
      if (!lastPlay) return;
      
      this.ctx.save();
      if (pos.rotate) {
        this.ctx.translate(pos.x, pos.y);
        this.ctx.rotate(pos.rotate);
        this.drawCardRow(this.ctx, lastPlay.cards, 0, 0, 0.6);
        this.ctx.rotate(-pos.rotate);
        this.ctx.translate(-pos.x, -pos.y);
      } else {
        this.drawCardRow(this.ctx, lastPlay.cards, pos.x, pos.y, 0.6);
      }
      
      // Player label
      this.ctx.fillStyle = this.getPlayerColor(i);
      this.ctx.font = 'bold 14px sans-serif';
      this.ctx.textAlign = 'center';
      const seatNames = ['玩家一', '玩家二', '玩家三'];
      const seatName = seatNames[i] || `玩家${i + 1}`;
      const label = i === this.landlordIndex ? `地主 (${seatName})` : seatName;
      this.ctx.fillText(label, pos.x, pos.y - (pos.rotate ? 60 : 80));
      this.ctx.restore();
    });
  }
  
  /**
   * Draw current play in center of table
   */
  drawCurrentPlay() {
    if (!this.lastPlay) return;
    
    const cx = this.width / 2;
    const cy = this.height / 2 - 20;
    
    this.ctx.save();
    this.drawCardRow(this.ctx, this.lastPlay.cards, cx, cy, 0.8);
    this.ctx.restore();
  }
  
  /**
   * Draw player info (role indicators)
   */
  drawPlayerInfo() {
    const landlord = this.landlordIndex;
    const viewedPlayer = this.isHotseat ? this.currentPlayer : this.humanIndex;
    const viewedRole = landlord >= 0 && viewedPlayer === landlord ? 'landlord' : 'farmer';

    let roleText;
    if (this.isHotseat) {
      const seatNames = ['玩家一', '玩家二', '玩家三'];
      const seatName = seatNames[viewedPlayer] || `玩家${viewedPlayer + 1}`;
      roleText = landlord >= 0 && viewedPlayer === landlord
        ? `${seatName}（地主）`
        : (this.phase === 'bidding' ? `${seatName}（叫牌中）` : `${seatName}（農民）`);
    } else {
      roleText = viewedRole === 'landlord' ? '你是地主' :
                 this.playerRole === 'spectator' ? '旁觀模式' : '你是農民';
    }
    const roleColor = landlord >= 0 && viewedPlayer === landlord
      ? COLORS.landlordColor : COLORS.farmerColor;
    
    this.ctx.fillStyle = roleColor;
    this.ctx.font = 'bold 18px sans-serif';
    this.ctx.textAlign = 'center';
    // Position further up to create more space between texts
    this.ctx.fillText(roleText, this.width / 2, this.height - CARD_HEIGHT - 125);
  }
  
  /**
   * Draw turn indicator
   */
  drawTurnIndicator() {
    if (this.playerRole === 'spectator') return;
    
    let isMyTurn, text;
    if (this.phase === 'bidding') {
      if (this.isHotseat) {
        text = `輪到玩家${this.currentPlayer + 1}叫牌`;
      } else {
        isMyTurn = this.currentPlayer === this.humanIndex;
        text = isMyTurn ? '輪到你叫牌' : '等待其他玩家叫牌...';
      }
      isMyTurn = isMyTurn || this.isHotseat;
    } else if (this.isHotseat) {
      text = `輪到玩家${this.currentPlayer + 1}出牌`;
      isMyTurn = true;
    } else {
      isMyTurn = this.currentPlayer === this.humanIndex;
      text = isMyTurn ? '輪到你出牌' : '等待對手...';
    }
    const color = isMyTurn ? COLORS.turnIndicator : COLORS.textSecondary;
    
    this.ctx.fillStyle = color;
    this.ctx.font = 'bold 20px sans-serif';
    this.ctx.textAlign = 'center';
    // Position further down to create more space between texts
    this.ctx.fillText(text, this.width / 2, this.height - CARD_HEIGHT - 165);
  }
  
  /**
   * Draw hand cards
   */
  drawHand() {
    const layout = this.calculateHandLayout();
    
    // Draw from bottom to top (first card first, so selected/hovered on top)
    layout.forEach(({ index, x, y, card, selected, hovered }) => {
      // Apply horizontal scroll offset so cards can be scrolled on narrow screens
      this.drawCard(this.ctx, x - this.handScrollX, y, card, true, 1, selected, hovered);
    });
    
    // Draw scroll hint when cards overflow and can be scrolled
    if (this._handTotalWidth > this.width && this.handCards.length > 0) {
      this.drawScrollHint();
    }
  }
  
  /**
   * Draw scroll hint indicator when hand cards overflow the screen width
   */
  drawScrollHint() {
    const cx = this.width / 2;
    const y = this.getHandY() + CARD_HEIGHT + 14;
    const arrowSize = 12;
    
    this.ctx.save();
    this.ctx.globalAlpha = 0.6;
    this.ctx.fillStyle = '#ffd700';
    this.ctx.textAlign = 'center';
    this.ctx.font = 'bold 14px sans-serif';
    
    // Left arrow (show when scrolled right)
    if (this.handScrollX > 0) {
      this.ctx.beginPath();
      this.ctx.moveTo(cx - 50 - arrowSize / 2, y);
      this.ctx.lineTo(cx - 50, y - arrowSize / 2);
      this.ctx.lineTo(cx - 50, y + arrowSize / 2);
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.fillText('←', cx - 50, y + 4);
    }
    
    // Right arrow (show when not scrolled to max)
    const maxScroll = this._handTotalWidth - this.width;
    if (this.handScrollX < maxScroll) {
      this.ctx.beginPath();
      this.ctx.moveTo(cx + 50 + arrowSize / 2, y);
      this.ctx.lineTo(cx + 50, y - arrowSize / 2);
      this.ctx.lineTo(cx + 50, y + arrowSize / 2);
      this.ctx.closePath();
      this.ctx.fill();
      this.ctx.fillText('→', cx + 50, y + 4);
    }
    
    this.ctx.restore();
  }
  
  /**
   * Draw a row of cards
   */
  drawCardRow(ctx, cards, cx, cy, scale = 1) {
    const count = cards.length;
    const w = CARD_WIDTH * scale;
    const spacing = Math.min(w * 0.5, w * 0.3);
    const startX = cx - (count - 1) * spacing / 2 - w / 2;
    
    cards.forEach((card, i) => {
      const x = startX + i * spacing;
      this.drawCard(ctx, x, cy, card, true, scale);
    });
  }
  
  /**
   * Draw a single card
   */
  drawCard(ctx, x, y, card, faceUp = true, scale = 1, selected = false, hovered = false) {
    const w = CARD_WIDTH * scale;
    const h = CARD_HEIGHT * scale;
    const r = CARD_RADIUS * scale;
    
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    
    if (selected) {
      // Selection glow
      ctx.shadowColor = COLORS.selectedGlow;
      ctx.shadowBlur = 15 * scale;
    } else if (hovered) {
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 10 * scale;
    }
    
    // Card background
    ctx.beginPath();
    this.roundRect(ctx, -w/2, -h/2, w, h, r);
    ctx.fillStyle = faceUp ? COLORS.cardFront : COLORS.cardBack;
    ctx.fill();
    
    // Card border
    ctx.strokeStyle = COLORS.cardBorder;
    ctx.lineWidth = 2 * scale;
    ctx.stroke();
    
    if (faceUp) {
      this.drawCardFace(ctx, card, w, h, scale);
    } else {
      this.drawCardBack(ctx, w, h, scale);
    }
    
    ctx.restore();
  }
  
  /**
   * Draw card face (rank and suit)
   */
  drawCardFace(ctx, card, w, h, scale) {
    const isRed = card.suit === '♥' || card.suit === '♦' || card.rank === 'SJ' || card.rank === 'BJ';
    const textColor = isRed ? COLORS.redText : COLORS.blackText;
    const isJoker = card.rank === 'SJ' || card.rank === 'BJ';
    const rankText = RANK_DISPLAY[card.rank] || card.rank;
    const suitSymbol = SUIT_SYMBOLS[card.suit] || '';
    
    const fontSize = Math.max(14, 24 * scale);
    const smallFont = Math.max(10, 16 * scale);
    
    // Top-left rank and suit
    ctx.fillStyle = textColor;
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(rankText, -w/2 + 8 * scale, -h/2 + 6 * scale);
    
    if (!isJoker) {
      ctx.font = `${smallFont}px sans-serif`;
      ctx.fillText(suitSymbol, -w/2 + 8 * scale, -h/2 + 6 * scale + fontSize * 0.8);
    }
    
    // Center large suit/rank
    ctx.font = `bold ${Math.max(28, 48 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isJoker) {
      // Scale down joker text so "小鬼"/"大鬼" fits inside the card width
      const centerFontSize = Math.max(28, 48 * scale);
      ctx.font = `bold ${centerFontSize}px sans-serif`;
      const textWidth = ctx.measureText(rankText).width;
      const maxWidth = w * 0.85;
      if (textWidth > maxWidth) {
        const adjustedSize = centerFontSize * (maxWidth / textWidth);
        ctx.font = `bold ${Math.max(20, adjustedSize)}px sans-serif`;
      }
      ctx.fillText(rankText, 0, 0);
    } else {
      ctx.fillText(suitSymbol, 0, 0);
    }
    
    // Bottom-right (upside down)
    ctx.save();
    ctx.translate(w/2 - 8 * scale, h/2 - 6 * scale);
    ctx.rotate(Math.PI);
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(rankText, 0, 0);
    if (!isJoker) {
      ctx.font = `${smallFont}px sans-serif`;
      ctx.fillText(suitSymbol, 0, fontSize * 0.8);
    }
    ctx.restore();
  }
  
  /**
   * Draw card back pattern
   */
  drawCardBack(ctx, w, h, scale) {
    // Simple pattern
    ctx.strokeStyle = COLORS.goldText;
    ctx.lineWidth = 1 * scale;
    ctx.setLineDash([5 * scale, 5 * scale]);
    
    const margin = 10 * scale;
    ctx.beginPath();
    ctx.roundRect(-w/2 + margin, -h/2 + margin, w - 2*margin, h - 2*margin, 4 * scale);
    ctx.stroke();
    
    ctx.setLineDash([]);
    
    // Center decoration
    ctx.fillStyle = COLORS.goldText;
    ctx.font = `${Math.max(16, 28 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 0);
  }
  
  /**
   * Draw animations
   */
  drawAnimations() {
    const now = Date.now();
    this.animations = this.animations.filter(anim => {
      const elapsed = now - anim.startTime;
      if (elapsed >= anim.duration) return false;
      anim.draw(this.ctx, elapsed / anim.duration);
      return true;
    });
  }
  
  /**
   * Add animation
   */
  addAnimation(animation) {
    this.animations.push({ ...animation, startTime: Date.now() });
  }
  
  /**
   * Get player color
   */
  getPlayerColor(playerIndex) {
    if (playerIndex === this.landlordIndex) return COLORS.landlordColor;
    return COLORS.farmerColor;
  }
  
  /**
   * Get card type display name
   */
  getTypeName(type) {
    const names = {
      single: '單張', pair: '一對', three: '三張',
      three_with_one: '三帶一', three_with_pair: '三帶一對',
      straight: '順子', double_straight: '連對', triple_straight: '三順',
      triple_straight_with_ones: '三帶單順', triple_straight_with_pairs: '三帶對順',
      bomb: '炸彈', rocket: '火箭',
      four_with_two_singles: '四帶二單', four_with_two_pairs: '四帶二對',
      pass: '不出'
    };
    return names[type] || type;
  }
  
  /**
   * Utility: rounded rectangle
   */
  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  
  /**
   * Cleanup
   */
  destroy() {
    this.unbindEvents();
  }
}
// #endregion
