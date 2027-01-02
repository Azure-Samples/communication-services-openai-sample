// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import logger from 'morgan';
import path from 'path';
import http from 'http';
import WebSocket from 'ws';

import { MEDIA_STREAMING_PATH } from './constants';
import { isFromCallAutomation, requireAppServiceUser, requireCallAutomation, requireLocalHost } from './utils/auth';
import { initWebsocket } from './utils/azureOpenAiService';
import { processWebsocketMessageAsync } from './utils/mediaStreamingHandler';

import issueToken from './routes/issueToken';
import callAutomationEvent from './routes/callAutomationEvent';
import agentStatusEventsRouter from './routes/agentStatusEvents';
import joinGroupCallWithAutomation from './routes/joinGroupCallWithAutomation';

// App Service sets this variable on every app it runs.
const isAppService = Boolean(process.env.WEBSITE_SITE_NAME);

/**
 * Routes for the browser. They create access tokens and connect the AI agent to calls, so they must never be reachable
 * without one of the checks below.
 */
const browserApi = express.Router();
browserApi.use(express.json());
browserApi.use(express.static(path.resolve(__dirname, 'build')));
browserApi.use('/token', issueToken);
browserApi.use('/joinGroupCallWithAutomation', joinGroupCallWithAutomation);
browserApi.use('/api/agentStatusEvents', agentStatusEventsRouter);

/**
 * Public server. Call Automation reaches it from the internet, so its routes only accept Call Automation tokens.
 */
const callbackApp = express();
callbackApp.use(logger('tiny'));
callbackApp.use('/callAutomationEvent', requireCallAutomation, express.json({ limit: '50mb' }), callAutomationEvent);
if (isAppService) {
  callbackApp.use(requireAppServiceUser, browserApi);
}
export const callbackServer = http.createServer(callbackApp);

/**
 * Local server for the browser API, which the client's development server proxies to. App Service exposes one port, so
 * there the public server serves the browser API to signed-in users instead.
 */
const localApp = express();
localApp.use(logger('tiny'), requireLocalHost, browserApi);
export const localServer = isAppService ? undefined : http.createServer(localApp);

/**
 * Websocket for receiving mediastreaming
 */
const wss = new WebSocket.Server({
  server: callbackServer,
  path: MEDIA_STREAMING_PATH,
  verifyClient: async ({ req }, done) => done(await isFromCallAutomation(req), 401)
});

wss.on('connection', async (ws: WebSocket) => {
  ws.on('open', () => {
    // Note: 'open' event is for client-side WebSockets. For 'ws' server, connection is already open here.
    console.log('WebSocket connection is open and ready.');
  });

  try {
    await initWebsocket(ws);
  } catch (error) {
    console.error('Error during WebSocket initialization or starting conversation:', error);
    ws.close(1011, 'Initialization error'); // 1011: Internal Error
    return;
  }

  ws.on('message', async (packetData: ArrayBuffer) => {
    try {
      if (ws.readyState === WebSocket.OPEN) {
        await processWebsocketMessageAsync(packetData);
      } else {
        console.warn(`WebSocket message received, but socket readyState is: ${ws.readyState}`);
      }
    } catch (error) {
      console.error('Error processing WebSocket message:', error);
      // Optionally, send an error message back to the client if appropriate
      // ws.send(JSON.stringify({ type: 'error', message: 'Error processing your message.' }));
    }
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });

  // It's good practice to confirm connection to the client.
  // Ensure the client expects this message format.
  ws.send(JSON.stringify({ type: 'connection_ack', message: 'Welcome to the WebSocket server!' }));
});
