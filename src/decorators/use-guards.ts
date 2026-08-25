import 'reflect-metadata';
import type { Constructor } from '../container.js';
import type { Guard } from '../guards/guard.js';

export const GUARDS_METADATA = Symbol('guards');

export type GuardClass = Constructor<Guard>;

export function UseGuards(...guards: GuardClass[]): MethodDecorator {
  return (target, propertyKey) => {
    Reflect.defineMetadata(GUARDS_METADATA, guards, target, propertyKey);
  };
}
