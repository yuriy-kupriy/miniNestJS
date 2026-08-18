import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Constructor } from '../container.js';
import { HttpError } from '../http-error.js';

export interface FieldError {
  field: string;
  constraints: string[];
}

export class ValidationException extends HttpError {
  readonly status = 400;

  constructor(public readonly errors: FieldError[]) {
    super('Validation failed');
  }

  override toResponseBody() {
    return { errors: this.errors };
  }
}

export async function validateBody(dtoClass: unknown, raw: unknown): Promise<unknown> {
  // No usable DTO type (missing @Body() type, or an interface erased to Object) — pass through raw.
  if (typeof dtoClass !== 'function' || dtoClass === Object) {
    return raw;
  }

  const instance = plainToInstance(dtoClass as Constructor, raw ?? {});
  const errors = await validate(instance as object);

  if (errors.length > 0) {
    throw new ValidationException(
      errors.map((error) => ({
        field: error.property,
        constraints: Object.values(error.constraints ?? {}),
      })),
    );
  }

  return instance;
}
