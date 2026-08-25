import './setup.js';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { Container } from '../src/container.js';
import { Controller } from '../src/decorators/controller.js';
import { Get } from '../src/decorators/methods.js';
import { Param } from '../src/decorators/params.js';
import { createApp } from '../src/app.js';
import { createServer } from '../src/dispatcher.js';
import { getRequestId } from '../src/context/request-context.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

@Controller('probe')
class DelayProbeController {
  @Get(':delayMs')
  async probe(@Param('delayMs') delayMs: string) {
    await sleep(Number(delayMs));
    return { requestId: getRequestId() };
  }
}

test('X-Request-Id is generated and returned when the client sends none', async () => {
  const { server } = createApp();
  const { baseUrl, close } = await listen(server);

  const res = await fetch(`${baseUrl}/users?limit=1`);
  await close();

  assert.ok(res.headers.get('x-request-id'));
});

test('X-Request-Id is echoed back verbatim when the client supplies one', async () => {
  const { server } = createApp();
  const { baseUrl, close } = await listen(server);

  const res = await fetch(`${baseUrl}/users?limit=1`, {
    headers: { 'X-Request-Id': 'client-supplied-id' },
  });
  await close();

  assert.equal(res.headers.get('x-request-id'), 'client-supplied-id');
});

test('concurrent requests keep isolated AsyncLocalStorage contexts', async () => {
  const server = createServer(new Container(), [DelayProbeController]);
  const { baseUrl, close } = await listen(server);

  const requests = Array.from({ length: 10 }, (_, index) => {
    const requestId = `req-${index}`;
    const delay = Math.floor(Math.random() * 20);
    return fetch(`${baseUrl}/probe/${delay}`, { headers: { 'X-Request-Id': requestId } }).then(async (res) => ({
      sent: requestId,
      headerEcho: res.headers.get('x-request-id'),
      body: (await res.json()) as { requestId: string },
    }));
  });

  const results = await Promise.all(requests);
  await close();

  for (const result of results) {
    assert.equal(result.headerEcho, result.sent);
    assert.equal(result.body.requestId, result.sent);
  }
});

test('a service two calls deep reads the same requestId from AsyncLocalStorage, not a parameter', async () => {
  const { server } = createApp();
  const { baseUrl, close } = await listen(server);

  const originalLog = console.log;
  const lines: string[] = [];
  console.log = (...args: unknown[]) => {
    lines.push(args.join(' '));
  };

  let headerRequestId = '';
  try {
    const res = await fetch(`${baseUrl}/users/1`, { headers: { 'X-Request-Id': 'trace-me-42' } });
    headerRequestId = res.headers.get('x-request-id') ?? '';
    await res.text();
  } finally {
    console.log = originalLog;
    await close();
  }

  assert.equal(headerRequestId, 'trace-me-42');
  assert.ok(lines.some((line) => line.includes('trace-me-42')));
});
