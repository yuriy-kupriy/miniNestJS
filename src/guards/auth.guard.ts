import type { IncomingMessage } from 'node:http';
import type { Guard } from './guard.js';

export class AuthGuard implements Guard {
  canActivate(req: IncomingMessage): boolean {
    return typeof req.headers.authorization === 'string' && req.headers.authorization.length > 0;
  }
}
