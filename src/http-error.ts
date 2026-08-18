export abstract class HttpError extends Error {
  abstract readonly status: number;

  toResponseBody(): unknown {
    return { error: this.message };
  }
}
