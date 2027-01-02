// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { CommunicationIdentityClient } from '@azure/communication-identity';
import { exportJWK, generateKeyPair, KeyLike, SignJWT } from 'jose';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { after, before, describe, it, mock } from 'node:test';
import WebSocket from 'ws';
import { callbackServer, localServer } from './app';
import { MEDIA_STREAMING_PATH } from './constants';

const RESOURCE_ID = '00000000-0000-0000-0000-000000000001';
const ISSUER = 'https://acscallautomation.communication.azure.com';
const CALL_CONNECTED = [{ type: 'Microsoft.Communication.CallConnected', data: {} }];
const PARTICIPANTS_UPDATED = [{ type: 'Microsoft.Communication.ParticipantsUpdated', data: {} }];

let callAutomationKey: KeyLike;
let otherKey: KeyLike;
let publicUrl: string;
let localUrl: string;

const listen = async (server: http.Server): Promise<string> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const signToken = (
  claims: { audience?: string; issuer?: string; expires?: string; key?: KeyLike } = {}
): Promise<string> =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(claims.issuer ?? ISSUER)
    .setAudience(claims.audience ?? RESOURCE_ID)
    .setExpirationTime(claims.expires ?? '5 minutes')
    .sign(claims.key ?? callAutomationKey);

const postEvent = async (events: unknown, token?: string): Promise<number> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return (await fetch(`${publicUrl}/callAutomationEvent`, { method: 'POST', headers, body: JSON.stringify(events) }))
    .status;
};

/** Resolves with the type of the first message, or with the HTTP status when the server refuses the connection. */
const openWebSocket = (path: string, token?: string): Promise<string | number | undefined> =>
  new Promise((resolve, reject) => {
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    const socket = new WebSocket(publicUrl.replace('http', 'ws') + path, { headers });
    socket.on('message', (data) => {
      resolve(JSON.parse(data.toString()).type);
      socket.close();
    });
    socket.on('unexpected-response', (_request, response) => resolve(response.statusCode));
    socket.on('error', reject);
  });

before(async () => {
  process.env.ACS_RESOURCE_ID = RESOURCE_ID;
  process.env.RESOURCE_CONNECTION_STRING = 'endpoint=https://contoso.communication.azure.com/;accesskey=dGVzdA==';

  const keys = await generateKeyPair('RS256');
  callAutomationKey = keys.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;

  // Stands in for the endpoint that publishes the Call Automation signing keys.
  const signingKeys = JSON.stringify({ keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'test', use: 'sig' }] });
  mock.method(https, 'get', () => {
    const request = new EventEmitter();
    const response = Object.assign(Readable.from([Buffer.from(signingKeys)]), { statusCode: 200 });
    setImmediate(() => request.emit('response', response));
    return request;
  });
  mock.method(CommunicationIdentityClient.prototype, 'createUserAndToken', async () => ({ token: 'user-token' }));
  mock.method(console, 'warn', () => undefined);

  publicUrl = await listen(callbackServer);
  localUrl = await listen(localServer as http.Server);
});

after(() => {
  callbackServer.close();
  localServer?.close();
});

describe('public server', () => {
  it('only accepts events signed by Call Automation for this resource', async () => {
    assert.equal(await postEvent(PARTICIPANTS_UPDATED, await signToken()), 200);
    assert.equal(await postEvent(CALL_CONNECTED), 401);
    assert.equal(await postEvent(CALL_CONNECTED, 'not-a-token'), 401);
    assert.equal(await postEvent(CALL_CONNECTED, await signToken({ key: otherKey })), 401);
    assert.equal(await postEvent(CALL_CONNECTED, await signToken({ audience: 'another-resource' })), 401);
    assert.equal(await postEvent(CALL_CONNECTED, await signToken({ issuer: 'https://contoso.com' })), 401);
    assert.equal(await postEvent(CALL_CONNECTED, await signToken({ expires: '5 minutes ago' })), 401);
  });

  it('accepts no events while ACS_RESOURCE_ID is not set', async () => {
    process.env.ACS_RESOURCE_ID = '';
    try {
      assert.equal(await postEvent(CALL_CONNECTED, await signToken()), 401);
      assert.equal(await postEvent(CALL_CONNECTED, await signToken({ audience: '' })), 401);
    } finally {
      process.env.ACS_RESOURCE_ID = RESOURCE_ID;
    }
  });

  it('only accepts media streaming connections from Call Automation', async () => {
    assert.equal(await openWebSocket(MEDIA_STREAMING_PATH, await signToken()), 'connection_ack');
    assert.equal(await openWebSocket(MEDIA_STREAMING_PATH), 401);
    assert.equal(await openWebSocket(MEDIA_STREAMING_PATH, await signToken({ audience: 'another-resource' })), 401);
    assert.equal(await openWebSocket('/', await signToken()), 400);
  });

  it('does not serve the browser API', async () => {
    for (const path of ['/token', '/joinGroupCallWithAutomation', '/api/agentStatusEvents']) {
      assert.equal((await fetch(publicUrl + path)).status, 404, `GET ${path}`);
      assert.equal((await fetch(publicUrl + path, { method: 'POST' })).status, 404, `POST ${path}`);
    }
  });
});

describe('local server', () => {
  it('serves the browser API', async () => {
    assert.deepEqual(await (await fetch(`${localUrl}/token`)).json(), { token: 'user-token' });
  });

  it('refuses requests addressed to another host', async () => {
    const status = await new Promise((resolve, reject) => {
      http
        .get(`${localUrl}/token`, { headers: { Host: 'contoso.com' } }, (res) => resolve(res.resume().statusCode))
        .on('error', reject);
    });
    assert.equal(status, 403);
  });
});
