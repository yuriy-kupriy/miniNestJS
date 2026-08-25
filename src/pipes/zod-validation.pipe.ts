import type { ZodType } from 'zod';

export interface FieldIssue {
  field: string;
  message: string;
}

export class ValidationError extends Error {
  constructor(public readonly issues: FieldIssue[]) {
    super('Validation failed');
  }
}

export function validateBody(schema: ZodType | undefined, raw: unknown): unknown {
  if (!schema) {
    return raw;
  }

  const result = schema.safeParse(raw ?? {});
  if (!result.success) {
    // Zod 4: the failure carries `.issues`, not the `.errors` alias from v3.
    throw new ValidationError(
      result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(root)',
        message: issue.message,
      })),
    );
  }

  return result.data;
}
