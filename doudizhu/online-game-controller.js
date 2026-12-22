// #region Dou Dizhu Online Game Controller
import { createOnlineGameBase } from '../online-shared/online-game-base.js';
import { DouDizhuGame } from './game-controller.js';
import { ONLINE_CONFIG } from './online-config.js';

// Create the parameterized base class with Dou Dizhu config
const OnlineDouDizhuBase = createOnlineGameBase(ONLINE_CONFIG);

export function initOnlineDouDizhuGame(roomData, userId, role) {
  const game = /** @type {any} */ (new OnlineDouDizhuBase(DouDizhuGame, roomData, userId, role));
  
  // Map role to humanIndex (0=landlord, 1=farmer1, 2=farmer2)
  const roleToIndex = {
    landlord: 0,
    farmer1: 1,
    farmer2: 2,
    landlordPlayer: 0,
    farmer1Player: 1,
    farmer2Player: 2,
  };
  game.humanIndex = roleToIndex[role] ?? 0;

  // NOTE: CardRenderer already bound its canvas listeners exactly once in its
  // constructor. Re-calling bindEvents() here used to stack a duplicate set,
  // making every click toggle card selection on and off again.

  return game;
}
// #endregion