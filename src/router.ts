import 'reflect-metadata';
import type { Constructor } from './container.js';
import { CONTROLLER_PREFIX } from './decorators/controller.js';
import { ROUTES_METADATA, type HttpMethod, type RouteDefinition } from './decorators/methods.js';
import { PARAMS_METADATA, type ParamsMeta } from './decorators/params.js';
import { GUARDS_METADATA, type GuardClass } from './decorators/use-guards.js';
import { INTERCEPTORS_METADATA, type InterceptorClass } from './decorators/use-interceptors.js';

export interface Route {
  method: HttpMethod;
  regex: RegExp;
  controller: Constructor;
  propertyKey: string | symbol;
  paramsMeta: ParamsMeta;
  guards: GuardClass[];
  interceptors: InterceptorClass[];
}

function joinPath(prefix: string, path: string): string {
  const clean = (segment: string) => segment.replace(/^\/+|\/+$/g, '');
  return `/${[clean(prefix), clean(path)].filter(Boolean).join('/')}`;
}

function toRegex(fullPath: string): RegExp {
  const pattern = fullPath.replace(/:([A-Za-z0-9_]+)/g, (_match, name) => `(?<${name}>[^/]+)`);
  return new RegExp(`^${pattern}/?$`);
}

export function collectRoutes(controller: Constructor): Route[] {
  const prefix: string = Reflect.getMetadata(CONTROLLER_PREFIX, controller) ?? '';
  const routes: RouteDefinition[] = Reflect.getMetadata(ROUTES_METADATA, controller) ?? [];
  const interceptors: InterceptorClass[] = Reflect.getMetadata(INTERCEPTORS_METADATA, controller) ?? [];

  return routes.map(({ method, path, propertyKey }) => {
    const paramsMeta: ParamsMeta =
      Reflect.getMetadata(PARAMS_METADATA, controller.prototype, propertyKey) ?? {};
    const guards: GuardClass[] =
      Reflect.getMetadata(GUARDS_METADATA, controller.prototype, propertyKey) ?? [];

    return {
      method,
      regex: toRegex(joinPath(prefix, path)),
      controller,
      propertyKey,
      paramsMeta,
      guards,
      interceptors,
    };
  });
}
