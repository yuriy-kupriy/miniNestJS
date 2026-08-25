import { randomUUID } from 'node:crypto';
import http from 'node:http';
import type { Container, Constructor } from './container.js';
import { runWithRequestContext } from './context/request-context.js';
import { toHttpResponse } from './filters/exception.filter.js';
import { HttpError } from './http-error.js';
import type { Middleware } from './middleware/middleware.js';
import { validateBody } from './pipes/zod-validation.pipe.js';
import { collectRoutes, type Route } from './router.js';

const MAX_BODY_BYTES = 1_000_000;

class MalformedBodyError extends HttpError {
  readonly status = 400;
  constructor() {
    super('Malformed JSON body');
  }
}

class PayloadTooLargeError extends HttpError {
  readonly status = 413;
  constructor() {
    super('Payload Too Large');
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(new PayloadTooLargeError());
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new MalformedBodyError());
      }
    });

    req.on('error', reject);
  });
}

function routeNeedsBody(route: Route): boolean {
  return Object.values(route.paramsMeta).some((meta) => meta.type === 'body');
}

function buildArgs(
  route: Route,
  groups: Record<string, string>,
  searchParams: URLSearchParams,
  rawBody: unknown,
): unknown[] {
  const indices = Object.keys(route.paramsMeta).map(Number);
  const maxIndex = indices.length > 0 ? Math.max(...indices) : -1;
  const args: unknown[] = [];

  for (let index = 0; index <= maxIndex; index += 1) {
    const meta = route.paramsMeta[index];
    if (!meta) {
      args.push(undefined);
      continue;
    }
    if (meta.type === 'param') {
      args.push(groups[meta.name]);
    } else if (meta.type === 'query') {
      args.push(searchParams.get(meta.name) ?? undefined);
    } else {
      args.push(validateBody(meta.schema, rawBody)); // Pipe
    }
  }

  return args;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(payload);
}

export interface CreateServerOptions {
  middleware?: Middleware[];
}

export function createServer(
  container: Container,
  controllers: Constructor[],
  options: CreateServerOptions = {},
): http.Server {
  const routes = controllers.flatMap(collectRoutes);
  const middleware = options.middleware ?? [];

  return http.createServer(async (req, res) => {
    const incomingRequestId = req.headers['x-request-id'];
    const requestId = (Array.isArray(incomingRequestId) ? incomingRequestId[0] : incomingRequestId) || randomUUID();
    // Set unconditionally, before any early return — every response (404/403/500 included) carries it.
    res.setHeader('X-Request-Id', requestId);

    await runWithRequestContext({ requestId }, async () => {
      try {
        for (const mw of middleware) {
          await mw(req, res);
        }

        const url = new URL(req.url ?? '/', 'http://localhost');
        const matchingPath = routes.filter((candidate) => candidate.regex.test(url.pathname));
        const route = matchingPath.find((candidate) => candidate.method === req.method);

        if (!route) {
          send(res, matchingPath.length > 0 ? 405 : 404, {
            error: matchingPath.length > 0 ? 'Method Not Allowed' : 'Not Found',
          });
          return;
        }

        for (const GuardCtor of route.guards) {
          const allowed = await new GuardCtor().canActivate(req);
          if (!allowed) {
            send(res, 403, { error: 'Forbidden' });
            return;
          }
        }

        const match = route.regex.exec(url.pathname);
        const groups = match?.groups ?? {};
        const rawBody = routeNeedsBody(route) ? await readJsonBody(req) : undefined;

        const controllerInstance = container.resolve<Record<string | symbol, (...args: unknown[]) => unknown>>(
          route.controller,
        );

        const callHandler = async () => {
          const args = buildArgs(route, groups, url.searchParams, rawBody);
          return controllerInstance[route.propertyKey](...args);
        };

        const pipeline = route.interceptors.reduceRight<() => Promise<unknown>>(
          (next, InterceptorCtor) => () =>
            new InterceptorCtor().intercept({ method: route.method, path: url.pathname }, next),
          callHandler,
        );

        const result = await pipeline();

        const successStatus = route.method === 'POST' ? 201 : 200;
        send(res, successStatus, result);
      } catch (error) {
        const { status, body } = toHttpResponse(error);
        send(res, status, body);
      }
    });
  });
}
