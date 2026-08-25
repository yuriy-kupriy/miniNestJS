import type { IncomingMessage } from 'node:http';
import { getRequestId } from '../context/request-context.js';
import type { Middleware } from './middleware.js';

export const requestLoggingMiddleware: Middleware = (req: IncomingMessage): void => {
  console.log(`[${getRequestId()}] -> ${req.method} ${req.url}`);
};
