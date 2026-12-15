import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { requestCode, verifyCode } from '../src/koboldAuth.js';

const email = 'user@example.test';
const code = '012345';
const fetchMock = vi.fn<typeof fetch>();

describe('Kobold settings sign-in', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the supported MyKobold client for both steps and returns only the ID token', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ email }))
      .mockResolvedValueOnce(Response.json({ id_token: 'id-token', access_token: 'access-token' }));

    await expect(requestCode({ email: ` ${email} ` })).resolves.toEqual({ sent: true });
    await expect(verifyCode({ email, code })).resolves.toEqual({ token: 'id-token' });

    const [start, exchange] = fetchMock.mock.calls;
    expect(start[0]).toBe('https://mykobold.eu.auth0.com/passwordless/start');
    expect(exchange[0]).toBe('https://mykobold.eu.auth0.com/oauth/token');
    for (const [, options] of fetchMock.mock.calls) {
      expect(options).toMatchObject({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: expect.any(AbortSignal),
      });
    }
    const clientId = 'FPSBig7ePFvAE6q99cEDROM8gYUTygkD';
    expect(JSON.parse(String(start[1]?.body))).toEqual({ email, connection: 'email', send: 'code', client_id: clientId });
    expect(JSON.parse(String(exchange[1]?.body))).toMatchObject({
      client_id: clientId,
      username: email,
      otp: '012345',
      realm: 'email',
      grant_type: 'http://auth0.com/oauth/grant-type/passwordless/otp',
      scope: 'openid email profile read:current_user',
      audience: 'https://mykobold.eu.auth0.com/userinfo',
    });
  });

  it('rejects invalid input before making requests', async () => {
    await expect(requestCode({ email: 'bad email' })).rejects.toThrow('email address');
    await expect(verifyCode({ code })).rejects.toThrow('email address');
    for (const invalid of [undefined, 123456, '12345', '01234a']) {
      await expect(verifyCode({ email, code: invalid })).rejects.toThrow('six-digit');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 429, 500])('reports safe errors for HTTP %i', async status => {
    fetchMock.mockResolvedValueOnce(Response.json({ error_description: email, code }, { status }));
    const failure = verifyCode({ email, code });
    await expect(failure).rejects.toMatchObject({ name: 'RequestError', requestError: { status } });
    await expect(failure).rejects.not.toThrow(email);
    await expect(failure).rejects.not.toThrow(code);
  });

  it('does not pass through network errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error(email));
    await expect(requestCode({ email })).rejects.toThrow('Could not reach Vorwerk');
  });

  it.each(['not JSON', 'null', '{"access_token":"other"}', '{"id_token":" "}'])('rejects invalid token responses (%s)', async body => {
    fetchMock.mockResolvedValueOnce(new Response(body));
    await expect(verifyCode({ email, code })).rejects.toThrow('did not return an ID token');
  });
});
