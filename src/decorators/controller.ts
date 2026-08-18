import 'reflect-metadata';
import { INJECTABLE_METADATA, Injectable } from './injectable.js';

export const CONTROLLER_PREFIX = Symbol('controller:prefix');

export function Controller(prefix = ''): ClassDecorator {
  return (target) => {
    Reflect.defineMetadata(CONTROLLER_PREFIX, prefix, target);
    // A controller must be resolvable through the part-1 Container just like
    // any other provider, so it needs the same metadata @Injectable() writes.
    if (!Reflect.getMetadata(INJECTABLE_METADATA, target)) {
      Injectable()(target);
    }
  };
}
