import { RequestError } from '@homebridge/plugin-ui-utils';

const AUTH0_ORIGIN = 'https://mykobold.eu.auth0.com';
// Public MyKobold client used by kobold-token-get. Beehive rejects tokens from the old client.
const CLIENT_ID = 'FPSBig7ePFvAE6q99cEDROM8gYUTygkD';

function validateEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RequestError('Enter your Vorwerk account email address.', { status: 400 });
  }
  return email;
}

async function post(path: '/passwordless/start' | '/oauth/token', payload: Record<string, string>) {
  let response: Response;
  try {
    response = await fetch(AUTH0_ORIGIN + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: CLIENT_ID, ...payload }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new RequestError('Could not reach Vorwerk. Check the Homebridge connection and try again.', { status: 502 });
  }

  // Never send upstream responses or exception details to the UI or the Homebridge log.
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    const status = response.status;
    if (status === 429) {
      throw new RequestError('Too many attempts. Wait a few minutes before trying again.', { status });
    }
    if (path === '/oauth/token' && (status === 400 || status === 401 || status === 403)) {
      throw new RequestError('Vorwerk rejected the code. Check the latest email or request a new code.', { status });
    }
    throw new RequestError('Vorwerk could not complete sign-in. Please try again later.', { status });
  }
  return response;
}

export async function requestCode({ email }: { email?: unknown }) {
  const response = await post('/passwordless/start', {
    email: validateEmail(email),
    connection: 'email',
    send: 'code',
  });
  await response.body?.cancel().catch(() => undefined);
  return { sent: true };
}

export async function verifyCode({ email, code }: { email?: unknown; code?: unknown }) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    throw new RequestError('Enter the six-digit code from your email.', { status: 400 });
  }
  const response = await post('/oauth/token', {
    username: validateEmail(email),
    otp: code.trim(),
    realm: 'email',
    grant_type: 'http://auth0.com/oauth/grant-type/passwordless/otp',
    audience: AUTH0_ORIGIN + '/userinfo',
    scope: 'openid email profile read:current_user',
    prompt: 'login',
    locale: 'en',
    source: 'vorwerk_auth0',
    platform: 'ios',
    country_code: 'DE',
  });

  const result = await response.json().catch(() => null);
  if (typeof result?.id_token !== 'string' || !result.id_token.trim()) {
    throw new RequestError('Vorwerk did not return an ID token. Request a new code and try again.', { status: 502 });
  }
  return { token: result.id_token };
}
