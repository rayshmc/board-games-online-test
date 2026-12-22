// #region Dou Dizhu Web Audio Sound Effects
// Synthesized sounds using Web Audio API (no external files needed)

let audioContext = null;
let audioEnabled = true;

let _userInteracted = false;
let _gestureHandler = null;

function _setupGestureHandler() {
  if (!_gestureHandler) {
    _gestureHandler = () => _onUserGesture();
    document.addEventListener('click', _gestureHandler, { once: true, passive: true });
    document.addEventListener('touchstart', _gestureHandler, { once: true, passive: true });
    document.addEventListener('keydown', _gestureHandler, { once: true, passive: true });
  }
}

function _onUserGesture() {
  _userInteracted = true;
  if (audioContext && audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }
}

function getAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    _setupGestureHandler();
  }
  // Resume context if suspended (browser autoplay policy)
  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }
  return audioContext;
}

function createTone(frequency, duration, type = 'sine', volume = 0.1) {
  const ctx = getAudioContext();
  const oscillator = ctx.createOscillator();
  const gainNode = ctx.createGain();
  
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gainNode.gain.value = volume;
  
  oscillator.connect(gainNode);
  gainNode.connect(ctx.destination);
  
  const now = ctx.currentTime;
  oscillator.start(now);
  gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.stop(now + duration);
}

function createNoise(duration, volume = 0.05) {
  const ctx = getAudioContext();
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * volume;
  }
  
  const source = ctx.createBufferSource();
  const gainNode = ctx.createGain();
  source.buffer = buffer;
  gainNode.gain.value = volume;
  source.connect(gainNode);
  gainNode.connect(ctx.destination);
  source.start(ctx.currentTime);
}

// Sound effects
export const sounds = {
  // Enable/disable all sounds
  setEnabled(enabled) {
    audioEnabled = enabled;
  },
  
  // Card deal sound
  playDeal() {
    if (!audioEnabled) return;
    createTone(440, 0.08, 'sine', 0.08);
    setTimeout(() => createTone(550, 0.08, 'sine', 0.06), 50);
  },
  
  // Bid sound
  playBid() {
    if (!audioEnabled) return;
    createTone(523, 0.15, 'triangle', 0.1); // C5
  },
  
  // Pass bid sound
  playPass() {
    if (!audioEnabled) return;
    createTone(261, 0.1, 'square', 0.08); // C4
  },
  
  // Play cards sound
  playCards(cardType) {
    if (!audioEnabled) return;
    
    switch (cardType) {
      case 'rocket':
        // Rocket - triumphant ascending chord
        createTone(659, 0.1, 'sine', 0.15); // E5
        setTimeout(() => createTone(880, 0.1, 'sine', 0.15), 80); // A5
        setTimeout(() => createTone(1318, 0.2, 'sine', 0.15), 160); // E6
        break;
      case 'bomb':
        // Bomb - explosive sound
        createNoise(0.3, 0.15);
        setTimeout(() => createTone(150, 0.2, 'sawtooth', 0.1), 50);
        break;
      case 'straight':
      case 'double_straight':
      case 'triple_straight':
      case 'triple_straight_with_ones':
      case 'triple_straight_with_pairs':
        // Sequence - ascending notes
        createTone(440, 0.08, 'sine', 0.1);
        setTimeout(() => createTone(554, 0.08, 'sine', 0.1), 60);
        setTimeout(() => createTone(659, 0.08, 'sine', 0.1), 120);
        break;
      case 'three_with_pair':
      case 'four_with_two_pairs':
      case 'four_with_two_singles':
        // Complex combination - chord
        createTone(440, 0.1, 'triangle', 0.1);
        setTimeout(() => createTone(554, 0.1, 'triangle', 0.08), 50);
        break;
      default:
        // Single, pair, three - simple pop
        createTone(523, 0.08, 'sine', 0.1);
    }
  },
  
  // Pass (not playing cards) - during play phase
  playCardPass() {
    if (!audioEnabled) return;
    createTone(220, 0.15, 'square', 0.08); // A3 low tone
  },
  
  // Win sound
  playWin() {
    if (!audioEnabled) return;
    // Victory fanfare
    const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6
    notes.forEach((freq, i) => {
      setTimeout(() => createTone(freq, 0.3, 'sine', 0.15), i * 150);
    });
  },
  
  // Lose sound
  playLose() {
    if (!audioEnabled) return;
    // Sad descending notes
    const notes = [392, 349, 329, 293]; // G4, F4, E4, D4
    notes.forEach((freq, i) => {
      setTimeout(() => createTone(freq, 0.4, 'sine', 0.1), i * 200);
    });
  },
  
  // Button click
  playClick() {
    if (!audioEnabled) return;
    createTone(800, 0.04, 'sine', 0.05);
  },
  
  // Error/invalid move
  playError() {
    if (!audioEnabled) return;
    createTone(200, 0.2, 'square', 0.1);
    setTimeout(() => createTone(150, 0.2, 'square', 0.1), 100);
  },
  
  // Shuffle/start game
  playShuffle() {
    if (!audioEnabled) return;
    createNoise(0.5, 0.08);
  },
  
  // Cleanup
  cleanup() {
    if (audioContext) {
      audioContext.close();
      audioContext = null;
    }
  },

  isAudioReady() {
    return _userInteracted && audioContext && audioContext.state === 'running';
  }
};
// #endregion