import 'reflect-metadata';
import { INJECTABLE_METADATA, SCOPE_METADATA, type Scope } from './decorators/injectable.js';
import { INJECT_METADATA } from './decorators/inject.js';
import type { InjectionToken } from './tokens.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Constructor<T = unknown> = new (...args: any[]) => T;
type Target = Constructor | InjectionToken;

function isToken(target: Target): target is InjectionToken {
  return typeof target === 'string' || typeof target === 'symbol';
}

function nameOf(target: Target): string {
  return isToken(target) ? String(target) : target.name;
}

export class Container {
  private readonly singletons = new Map<Constructor, unknown>();
  private readonly values = new Map<InjectionToken, unknown>();
  private readonly classTokens = new Map<InjectionToken, Constructor>();

  registerValue(token: InjectionToken, value: unknown): void {
    this.values.set(token, value);
  }

  registerClass(token: InjectionToken, target: Constructor): void {
    this.classTokens.set(token, target);
  }

  resolve<T>(target: Target, path: string[] = []): T {
    if (isToken(target)) {
      // Tokens are aliases, not graph nodes on their own — resolving one doesn't
      // count as "visiting" it, so the path is passed through unchanged and the
      // cycle check happens once the underlying class is reached below.
      if (this.classTokens.has(target)) {
        return this.resolve<T>(this.classTokens.get(target)!, path);
      }
      if (this.values.has(target)) {
        return this.values.get(target) as T;
      }
      throw new Error(`No provider registered for token "${nameOf(target)}"`);
    }

    const name = nameOf(target);
    if (path.includes(name)) {
      throw new Error(`Circular dependency detected: ${[...path, name].join(' -> ')}`);
    }
    const nextPath = [...path, name];

    if (!Reflect.getMetadata(INJECTABLE_METADATA, target)) {
      throw new Error(`Class "${name}" is not decorated with @Injectable()`);
    }

    const scope: Scope = Reflect.getMetadata(SCOPE_METADATA, target) ?? 'singleton';
    if (scope === 'singleton' && this.singletons.has(target)) {
      return this.singletons.get(target) as T;
    }

    const paramTypes: Constructor[] = Reflect.getMetadata('design:paramtypes', target) ?? [];
    const injectTokens: Record<number, InjectionToken> =
      Reflect.getMetadata(INJECT_METADATA, target) ?? {};

    const args = paramTypes.map((paramType, index) => {
      const explicitToken = injectTokens[index];
      return this.resolve(explicitToken ?? paramType, nextPath);
    });

    const instance = new target(...args) as T;
    if (scope === 'singleton') {
      this.singletons.set(target, instance);
    }
    return instance;
  }
}
