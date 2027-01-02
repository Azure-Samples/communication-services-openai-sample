// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.
import * as express from 'express';
import { addSseClient } from '../utils/sseClients';

const router = express.Router();

router.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  // no-transform stops the client dev server from compressing the stream, which would hold events back
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  // Important for proxy servers and Azure App Service
  res.setHeader('X-Accel-Buffering', 'no');

  // Ensure all browsers get proper encoding
  res.setHeader('Content-Encoding', 'identity');
  res.flushHeaders(); // Important to send headers immediately
  res.write(':\n\n'); // An empty comment, because the dev server only forwards the headers along with data

  addSseClient(res);
});

export default router;
