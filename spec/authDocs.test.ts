import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the supported MyKobold client in both README requests', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const clientId = readme.match(/^CLIENT_ID="([^"]+)"$/m)?.[1];
  expect(clientId).toBe('FPSBig7ePFvAE6q99cEDROM8gYUTygkD');

  for (const endpoint of ['passwordless/start', 'oauth/token']) {
    const example = readme.split(`https://mykobold.eu.auth0.com/${endpoint}`)[1]?.split('```')[0];
    const body = example?.match(/<<EOF\n([\s\S]*?)\nEOF/);
    expect(body, endpoint).toBeTruthy();
    expect(JSON.parse(body![1]).client_id).toBe('$CLIENT_ID');
  }
});
