import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../app/api/auth/logout/route';

test('logout redirects browser form submissions and keeps JSON for fetch requests', async () => {
  const formResponse = await POST(new Request('https://example.test/api/auth/logout', {
    method: 'POST',
    headers: { accept: 'text/html,application/xhtml+xml' },
  }));
  assert.equal(formResponse.status, 303);
  assert.equal(formResponse.headers.get('location'), 'https://example.test/login?loggedOut=1');

  const fetchResponse = await POST(new Request('https://example.test/api/auth/logout', {
    method: 'POST',
    headers: { accept: 'application/json' },
  }));
  assert.deepEqual(await fetchResponse.json(), { success: true });
});
