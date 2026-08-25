import 'reflect-metadata';
import type { Constructor } from '../container.js';
import type { Interceptor } from '../interceptors/interceptor.js';

export const INTERCEPTORS_METADATA = Symbol('interceptors');

export type InterceptorClass = Constructor<Interceptor>;

export function UseInterceptors(...interceptors: InterceptorClass[]): ClassDecorator {
  return (target) => {
    Reflect.defineMetadata(INTERCEPTORS_METADATA, interceptors, target);
  };
}
