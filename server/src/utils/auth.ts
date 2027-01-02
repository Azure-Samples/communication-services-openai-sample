// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { RequestHandler } from 'express';
import { IncomingMessage } from 'http';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getServerConfig } from './getConfig';

const CALL_AUTOMATION_ISSUER = 'https://acscallautomation.communication.azure.com';
const callAutomationKeys = createRemoteJWKSet(new URL(`${CALL_AUTOMATION_ISSUER}/calling/keys`));

/**
 * Checks the signed token that Call Automation sends with every webhook and WebSocket request.
 * See https://learn.microsoft.com/azure/communication-services/how-tos/call-automation/secure-webhook-endpoint
 *
 * @returns Whether the token is valid and was issued for this Communication Services resource.
 */
export const isFromCallAutomation = async (req: IncomingMessage): Promise<boolean> => {
  try {
    const audience = getServerConfig().acsResourceId;
    // jose skips the audience check when the audience is empty, which would accept tokens for any resource.
    if (!audience) {
      throw new Error('ACS_RESOURCE_ID is not set');
    }

    const token = req.headers.authorization?.replace(/^Bearer /i, '') ?? '';
    await jwtVerify(token, callAutomationKeys, {
      issuer: CALL_AUTOMATION_ISSUER,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
      clockTolerance: '1 minute'
    });
    return true;
  } catch (error) {
    console.warn(`Rejected a Call Automation request: ${(error as Error).message}`);
    return false;
  }
};

/**
 * Only lets Call Automation through.
 */
export const requireCallAutomation: RequestHandler = async (req, res, next) => {
  if (!(await isFromCallAutomation(req))) {
    res.sendStatus(401);
    return;
  }
  next();
};

/**
 * Only answers requests addressed to this machine. The local server already listens on loopback only.
 * Checking the host as well stops other websites from reaching it through DNS rebinding.
 */
export const requireLocalHost: RequestHandler = (req, res, next) => {
  if (!['127.0.0.1', 'localhost'].includes(req.hostname)) {
    res.sendStatus(403);
    return;
  }
  next();
};

/**
 * Only lets users through who signed in with App Service Authentication, which sets this header and removes it from
 * incoming requests. While App Service Authentication is off, anyone could send the header, so nobody gets through.
 * See https://learn.microsoft.com/azure/app-service/configure-authentication-user-identities
 */
export const requireAppServiceUser: RequestHandler = (req, res, next) => {
  const isAuthenticationOn = process.env.WEBSITE_AUTH_ENABLED?.toLowerCase() === 'true';
  if (!isAuthenticationOn || !req.headers['x-ms-client-principal-id']) {
    res.sendStatus(401);
    return;
  }
  next();
};
