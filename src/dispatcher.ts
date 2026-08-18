import http from 'node:http';
import type { Container, Constructor } from './container.js';
import { ValidationException, validateBody } from './pipes/validation.pipe.js';
import { collectRoutes, type Route } from './router.js';

const MAX_BODY_BYTES = 1_000_000;

class MalformedBodyError extends Error {}
class PayloadTooLargeError extends Error {}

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

async function buildArgs(
  route: Route,
  groups: Record<string, string>,
  searchParams: URLSearchParams,
  rawBody: unknown,
): Promise<unknown[]> {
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
      args.push(groups[meta.name!]);
    } else if (meta.type === 'query') {
      args.push(searchParams.get(meta.name!) ?? undefined);
    } else {
      args.push(await validateBody(route.paramTypes[index], rawBody));
    }
  }

  return args;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(payload);
}

export function createServer(container: Container, controllers: Constructor[]): http.Server {
  const routes = controllers.flatMap(collectRoutes);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const matchingPath = routes.filter((candidate) => candidate.regex.test(url.pathname));
      const route = matchingPath.find((candidate) => candidate.method === req.method);

      if (!route) {
        send(res, matchingPath.length > 0 ? 405 : 404, {
          error: matchingPath.length > 0 ? 'Method Not Allowed' : 'Not Found',
        });
        return;
      }

      const match = route.regex.exec(url.pathname);
      const groups = match?.groups ?? {};

      const rawBody = routeNeedsBody(route) ? await readJsonBody(req) : undefined;

      const controllerInstance = container.resolve<Record<string | symbol, (...args: unknown[]) => unknown>>(
        route.controller,
      );
      const args = await buildArgs(route, groups, url.searchParams, rawBody);
      const result = await controllerInstance[route.propertyKey](...args);

      const successStatus = route.method === 'POST' ? 201 : 200;
      send(res, successStatus, result);
    } catch (error) {
      if (error instanceof ValidationException) {
        send(res, 400, { errors: error.errors });
      } else if (error instanceof MalformedBodyError) {
        send(res, 400, { error: 'Malformed JSON body' });
      } else if (error instanceof PayloadTooLargeError) {
        send(res, 413, { error: 'Payload Too Large' });
      } else {
        send(res, 500, { error: 'Internal Server Error' });
      }
    }
  });
}
