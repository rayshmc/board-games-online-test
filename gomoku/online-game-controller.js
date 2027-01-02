// #region Gomoku Online Game Controller (thin wrapper using shared base)
import { createOnlineGameBase } from '../online-shared/online-game-base.js';
import { GomokuGame } from './game-controller.js';
import { ONLINE_CONFIG } from './online-config.js';
import { initTrustedGame } from '../online-shared/trusted-game.js';
import { usesTrustedOnline } from '../online-shared/trusted-client.js';

// Create the parameterized base class with Gomoku config
const OnlineGomokuBase = createOnlineGameBase(ONLINE_CONFIG);

export function initOnlineGomokuGame(roomData, userId, role) {
  if (usesTrustedOnline()) return initTrustedGame(GomokuGame, ONLINE_CONFIG, roomData, userId, role);
  return new OnlineGomokuBase(GomokuGame, roomData, userId, role);
}
// #endregion
