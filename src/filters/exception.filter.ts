import { NotFoundError } from '../errors/not-found.error.js';
import { HttpError } from '../http-error.js';
import { ValidationError } from '../pipes/zod-validation.pipe.js';

export interface HttpResponse {
  status: number;
  body: unknown;
}

export function toHttpResponse(error: unknown): HttpResponse {
  if (error instanceof NotFoundError) {
    return { status: 404, body: { error: error.message } };
  }
  if (error instanceof ValidationError) {
    return { status: 400, body: { errors: error.issues } };
  }
  if (error instanceof HttpError) {
    return { status: error.status, body: error.toResponseBody() };
  }
  // Anything else is unexpected — no message or stack trace leaves this process.
  return { status: 500, body: { error: 'Internal Server Error' } };
}
