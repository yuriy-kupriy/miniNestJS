import './setup.js';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';

const AUTH_HEADER = { Authorization: 'Bearer test-token' };

let baseUrl: string;
let close: () => Promise<void>;
let seededUserId: string;

before(async () => {
  const { server } = createApp();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
  close = () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));

  const seedRes = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
    body: JSON.stringify({ email: 'seed@example.com', name: 'Seed' }),
  });
  seededUserId = (await seedRes.json()).id;
});

after(async () => {
  await close();
});

test('GET /users/:id resolves the @Param value', async () => {
  const res = await fetch(`${baseUrl}/users/${seededUserId}`);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.id, seededUserId);
});

test('GET /users?limit= resolves the @Query value as a separate argument', async () => {
  const res = await fetch(`${baseUrl}/users?limit=5`);
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.limit, '5');
});

test('POST /users without an Authorization header is blocked by the guard', async () => {
  const res = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'x@example.com', name: 'X' }),
  });

  assert.equal(res.status, 403);
});

test('POST /users with an invalid body returns 400 naming the field', async () => {
  const res = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
    body: JSON.stringify({ email: 'not-an-email', name: 'Ann' }),
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.match(JSON.stringify(body), /email/);
});

test('POST /users with a valid body reaches the handler through the Zod pipe', async () => {
  const res = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
    body: JSON.stringify({ email: 'ann@example.com', name: 'Ann' }),
  });
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.email, 'ann@example.com');
  assert.equal(body.name, 'Ann');
});

test('GET /users/:id for a missing user returns 404 via NotFoundError', async () => {
  const res = await fetch(`${baseUrl}/users/does-not-exist`);
  const body = await res.json();

  assert.equal(res.status, 404);
  assert.match(JSON.stringify(body), /does-not-exist/);
});

test('PUT /users/:id updates the record', async () => {
  const res = await fetch(`${baseUrl}/users/7`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'new@example.com', name: 'New Name' }),
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.id, '7');
  assert.equal(body.email, 'new@example.com');
});

test('DELETE /users/:id removes the record', async () => {
  const res = await fetch(`${baseUrl}/users/7`, { method: 'DELETE' });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.deleted, true);
});

test('POST /users with malformed JSON returns 400, not 500', async () => {
  const res = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
    body: '{not valid json',
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.match(JSON.stringify(body), /Malformed JSON/);
});

test('a known path with an unregistered method returns 405, not 404', async () => {
  const res = await fetch(`${baseUrl}/users/7`, { method: 'PATCH' });
  const body = await res.json();

  assert.equal(res.status, 405);
  assert.match(JSON.stringify(body), /Method Not Allowed/);
});
