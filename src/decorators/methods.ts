import 'reflect-metadata';

export const ROUTES_METADATA = Symbol('routes');

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RouteDefinition {
  method: HttpMethod;
  path: string;
  propertyKey: string | symbol;
}

function createMethodDecorator(method: HttpMethod) {
  return (path = ''): MethodDecorator =>
    (target, propertyKey) => {
      const existing: RouteDefinition[] =
        Reflect.getMetadata(ROUTES_METADATA, target.constructor) ?? [];
      Reflect.defineMetadata(
        ROUTES_METADATA,
        [...existing, { method, path, propertyKey }],
        target.constructor,
      );
    };
}

export const Get = createMethodDecorator('GET');
export const Post = createMethodDecorator('POST');
export const Put = createMethodDecorator('PUT');
export const Patch = createMethodDecorator('PATCH');
export const Delete = createMethodDecorator('DELETE');
