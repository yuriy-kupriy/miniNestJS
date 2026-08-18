import http from 'node:http';
import type { Container, Constructor } from './container.js';
import { ValidationException, validateBody } from './pipes/validation.pipe.js';
import { collectRoutes, type Route } from './router.js';

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Malformed JSON body'));
      }
    });
    req.on('error', reject);
  });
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
      const route = routes.find(
        (candidate) => candidate.method === req.method && candidate.regex.test(url.pathname),
      );

      if (!route) {
        send(res, 404, { error: 'Not Found' });
        return;
      }

      const match = route.regex.exec(url.pathname);
      const groups = match?.groups ?? {};

      const needsBody = ['POST', 'PUT', 'PATCH'].includes(route.method);
      const rawBody = needsBody ? await readJsonBody(req) : undefined;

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
        return;
      }
      send(res, 500, { error: 'Internal Server Error' });
    }
  });
}
