// A domain error — it knows nothing about HTTP. Mapping it to a status code
// is the exception filter's job (src/filters/exception.filter.ts), not this class's.
export class NotFoundError extends Error {}
