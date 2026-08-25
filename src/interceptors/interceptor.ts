export interface InterceptorContext {
  method: string;
  path: string;
}

export interface Interceptor {
  intercept(context: InterceptorContext, next: () => Promise<unknown>): Promise<unknown>;
}
