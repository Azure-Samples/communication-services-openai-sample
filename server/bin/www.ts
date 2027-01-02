// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

// Load environment variables first
import 'dotenv/config';

import { callbackServer, localServer } from '../src/app';
import { LOCAL_API_PORT } from '../src/constants';

const port = normalizePort(process.env.PORT || '8080');

callbackServer.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

callbackServer.on('error', onError);
callbackServer.on('listening', onListening);

// Loopback only: this port must not be reachable from other machines.
localServer?.listen(LOCAL_API_PORT, '127.0.0.1', () => {
  console.log(`Browser API listening on http://127.0.0.1:${LOCAL_API_PORT}`);
});

/**
 * Normalize a port into a number, string, or false.
 */
function normalizePort(val: string): number | string | false {
  const portNum = parseInt(val, 10);
  if (isNaN(portNum)) {
    // named pipe
    return val;
  }
  if (portNum >= 0) {
    // port number
    return portNum;
  }
  return false;
}

/**
 * Event listener for HTTP server "error" event.
 */
function onError(error: NodeJS.ErrnoException): void {
  if (error.syscall !== 'listen') {
    throw error;
  }
  const bind = typeof port === 'string' ? 'Pipe ' + port : 'Port ' + port;
  // handle specific listen errors with friendly messages
  switch (error.code) {
    case 'EACCES':
      console.error(bind + ' requires elevated privileges');
      process.exit(1);
      break;
    case 'EADDRINUSE':
      console.error(bind + ' is already in use');
      process.exit(1);
      break;
    default:
      throw error;
  }
}

/**
 * Event listener for HTTP server "listening" event.
 */
function onListening(): void {
  const addr = callbackServer.address();
  const bind = typeof addr === 'string' ? 'pipe ' + addr : addr ? 'port ' + addr.port : '';
  console.log('Listening on ' + bind);
}
