import { SIDES } from '@trade-scope/shared';
import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../src/app.ts';

test('an unknown route is 404', async () => {
  const response = await request(createApp()).get('/api/nope');
  expect(response.status).toBe(404);
});

test('shared resolves from source, without a build', () => {
  expect(SIDES).toContain('BUY');
});
