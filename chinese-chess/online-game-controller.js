// #region Chinese Chess Online Game Controller (thin wrapper using shared base)
import { createOnlineGameBase } from '../online-shared/online-game-base.js';
import { GameController } from './game-controller.js';
import { ONLINE_CONFIG } from './online-config.js';
import { initTrustedGame } from '../online-shared/trusted-game.js';
import { usesTrustedOnline } from '../online-shared/trusted-client.js';

// Create the parameterized base class with Chinese Chess config
const OnlineChessBase = createOnlineGameBase(ONLINE_CONFIG);

export function initOnlineChessGame(roomData, userId, role) {
  if (usesTrustedOnline()) return initTrustedGame(GameController, ONLINE_CONFIG, roomData, userId, role);
  return new OnlineChessBase(GameController, roomData, userId, role);
}
// #endregion
