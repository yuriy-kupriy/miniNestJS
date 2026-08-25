import './setup.js';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { z } from 'zod';
import { Container } from '../src/container.js';
import { Controller } from '../src/decorators/controller.js';
import { Get, Post } from '../src/decorators/methods.js';
import { Body } from '../src/decorators/params.js';
import { UseGuards } from '../src/decorators/use-guards.js';
import { UseInterceptors } from '../src/decorators/use-interceptors.js';
import { createApp } from '../src/app.js';
import { createServer } from '../src/dispatcher.js';
import { NotFoundError } from '../src/errors/not-found.error.js';
import type { Guard } from '../src/guards/guard.js';
import type { Interceptor, InterceptorContext } from '../src/interceptors/interceptor.js';

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('the request lifecycle runs middleware -> guard -> interceptor:before -> pipe -> handler -> interceptor:after, in that exact order', async () => {
  const trace: string[] = [];

  class TraceGuard implements Guard {
    canActivate(): boolean {
      trace.push('guard');
      return true;
    }
  }

  class TraceInterceptor implements Interceptor {
    async intercept(_ctx: InterceptorContext, next: () => Promise<unknown>): Promise<unknown> {
      trace.push('interceptor:before');
      const result = await next();
      trace.push('interceptor:after');
      return result;
    }
  }

  const schema = z.object({ value: z.string() }).transform((value) => {
    trace.push('pipe');
    return value;
  });

  @UseInterceptors(TraceInterceptor)
  @Controller('probe')
  class ProbeController {
    @UseGuards(TraceGuard)
    @Post()
    handle(@Body(schema) body: z.infer<typeof schema>) {
      trace.push('handler');
      return body;
    }
  }

  const server = createServer(new Container(), [ProbeController], {
    middleware: [() => void trace.push('middleware')],
  });
  const { baseUrl, close } = await listen(server);

  await fetch(`${baseUrl}/probe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: 'x' }),
  });
  await close();

  assert.deepEqual(trace, ['middleware', 'guard', 'interceptor:before', 'pipe', 'handler', 'interceptor:after']);
});

test('a guard that returns false blocks the request before the handler runs', async () => {
  let handlerCalls = 0;

  class DenyGuard implements Guard {
    canActivate(): boolean {
      return false;
    }
  }

  @Controller('locked')
  class LockedController {
    @UseGuards(DenyGuard)
    @Get()
    handle() {
      handlerCalls += 1;
      return {};
    }
  }

  const server = createServer(new Container(), [LockedController]);
  const { baseUrl, close } = await listen(server);

  const res = await fetch(`${baseUrl}/locked`);
  await close();

  assert.equal(res.status, 403);
  assert.equal(handlerCalls, 0);
});

test('LoggingInterceptor logs the route and duration in milliseconds', async () => {
  const { server } = createApp();
  const { baseUrl, close } = await listen(server);

  const originalLog = console.log;
  const lines: string[] = [];
  console.log = (...args: unknown[]) => {
    lines.push(args.join(' '));
  };

  try {
    await fetch(`${baseUrl}/users?limit=1`);
  } finally {
    console.log = originalLog;
    await close();
  }

  assert.match(lines.join('\n'), /[0-9]+(\.[0-9]+)? ?ms/);
});

test('an unexpected error is reported as 500 without leaking its message or stack', async () => {
  @Controller('boom')
  class BoomController {
    @Get()
    handle(): never {
      throw new Error('boom');
    }
  }

  const server = createServer(new Container(), [BoomController]);
  const { baseUrl, close } = await listen(server);

  const res = await fetch(`${baseUrl}/boom`);
  const text = await res.text();
  await close();

  assert.equal(res.status, 500);
  assert.doesNotMatch(text, /boom|at .*\.ts:/);
});

test('NotFoundError is mapped to 404 with a meaningful message', async () => {
  @Controller('missing')
  class MissingController {
    @Get(':id')
    handle(): never {
      throw new NotFoundError('Item "42" not found');
    }
  }

  const server = createServer(new Container(), [MissingController]);
  const { baseUrl, close } = await listen(server);

  const res = await fetch(`${baseUrl}/missing/42`);
  const body = await res.json();
  await close();

  assert.equal(res.status, 404);
  assert.match(body.error, /Item "42" not found/);
});
