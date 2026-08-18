import 'reflect-metadata';
import type { InjectionToken } from '../tokens.js';

export const INJECT_METADATA = Symbol('inject:tokens');

export function Inject(token: InjectionToken): ParameterDecorator {
  return (target, _propertyKey, parameterIndex) => {
    const existing: Record<number, InjectionToken> =
      Reflect.getMetadata(INJECT_METADATA, target) ?? {};
    existing[parameterIndex] = token;
    Reflect.defineMetadata(INJECT_METADATA, existing, target);
  };
}
