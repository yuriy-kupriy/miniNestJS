import type { Interceptor, InterceptorContext } from './interceptor.js';

export class LoggingInterceptor implements Interceptor {
  // No try/finally on purpose: if next() throws, this "after" side never
  // runs and the error goes straight to the exception filter, matching the
  // lifecycle diagram (Handler/Pipe -> Exception Filter, not through here).
  async intercept(context: InterceptorContext, next: () => Promise<unknown>): Promise<unknown> {
    const start = performance.now();
    const result = await next();
    const duration = (performance.now() - start).toFixed(1);
    console.log(`${context.method} ${context.path} — ${duration} ms`);
    return result;
  }
}
