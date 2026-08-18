import 'reflect-metadata';

export const INJECTABLE_METADATA = Symbol('injectable');
export const SCOPE_METADATA = Symbol('scope');

export type Scope = 'singleton' | 'transient';

export interface InjectableOptions {
  scope?: Scope;
}

export function Injectable(options: InjectableOptions = {}): ClassDecorator {
  return (target) => {
    Reflect.defineMetadata(INJECTABLE_METADATA, true, target);
    Reflect.defineMetadata(SCOPE_METADATA, options.scope ?? 'singleton', target);
  };
}
