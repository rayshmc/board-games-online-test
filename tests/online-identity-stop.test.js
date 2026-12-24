// tests/online-identity-stop.test.js
// stopPresenceHeartbeat() is called during mode cleanup even when the user
// never entered online mode (online context not initialized). It must be a
// safe no-op in that case.

import { stopPresenceHeartbeat } from '../online-shared/online-identity.js';

console.log('Running online identity stop tests...');

let threw = null;
try {
  stopPresenceHeartbeat();
} catch (err) {
  threw = err;
}
if (threw) {
  throw new Error(`stopPresenceHeartbeat should not throw without online context: ${threw.message}`);
}

console.log('All online identity stop tests passed!');
