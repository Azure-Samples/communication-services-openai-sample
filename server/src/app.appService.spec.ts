// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { CommunicationIdentityClient } from '@azure/communication-identity';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, describe, it, mock } from 'node:test';

const SIGNED_IN = { 'X-MS-CLIENT-PRINCIPAL-ID': 'user' };

describe('on App Service', () => {
  let server: http.Server;
  let url: string;

  before(async () => {
    process.env.WEBSITE_SITE_NAME = 'contoso';
    process.env.RESOURCE_CONNECTION_STRING = 'endpoint=https://contoso.communication.azure.com/;accesskey=dGVzdA==';
    mock.method(CommunicationIdentityClient.prototype, 'createUserAndToken', async () => ({ token: 'user-token' }));
    mock.method(console, 'warn', () => undefined);

    const { callbackServer, localServer } = await import('./app');
    assert.equal(localServer, undefined);
    server = callbackServer;
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => server.close());

  it('serves the browser API to signed-in users only', async () => {
    process.env.WEBSITE_AUTH_ENABLED = 'True';

    assert.equal((await fetch(`${url}/token`, { headers: SIGNED_IN })).status, 200);
    assert.equal((await fetch(`${url}/token`)).status, 401);
  });

  it('does not trust the sign-in header while App Service Authentication is off', async () => {
    process.env.WEBSITE_AUTH_ENABLED = 'False';

    assert.equal((await fetch(`${url}/token`, { headers: SIGNED_IN })).status, 401);
  });

  it('does not accept a signed-in user in place of Call Automation', async () => {
    process.env.WEBSITE_AUTH_ENABLED = 'True';

    assert.equal((await fetch(`${url}/callAutomationEvent`, { method: 'POST', headers: SIGNED_IN })).status, 401);
  });
});
