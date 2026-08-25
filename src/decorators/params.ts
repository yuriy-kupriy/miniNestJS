import 'reflect-metadata';
import type { ZodType } from 'zod';

export const PARAMS_METADATA = Symbol('params');

export type ParamMeta =
  | { type: 'param'; name: string }
  | { type: 'query'; name: string }
  | { type: 'body'; schema?: ZodType };

export type ParamsMeta = Record<number, ParamMeta>;

function defineParamMeta(target: object, propertyKey: string | symbol, index: number, meta: ParamMeta): void {
  const existing: ParamsMeta = Reflect.getMetadata(PARAMS_METADATA, target, propertyKey) ?? {};
  existing[index] = meta;
  Reflect.defineMetadata(PARAMS_METADATA, existing, target, propertyKey);
}

function createNamedParamDecorator(type: 'param' | 'query') {
  return (name: string): ParameterDecorator =>
    (target, propertyKey, index) => {
      defineParamMeta(target, propertyKey!, index, { type, name });
    };
}

export const Param = createNamedParamDecorator('param');
export const Query = createNamedParamDecorator('query');

export function Body(schema?: ZodType): ParameterDecorator {
  return (target, propertyKey, index) => {
    defineParamMeta(target, propertyKey!, index, { type: 'body', schema });
  };
}
