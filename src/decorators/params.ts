import 'reflect-metadata';

export const PARAMS_METADATA = Symbol('params');

export type ParamType = 'body' | 'param' | 'query';

export interface ParamMeta {
  type: ParamType;
  name?: string;
}

export type ParamsMeta = Record<number, ParamMeta>;

function createParamDecorator(type: ParamType) {
  return (name?: string): ParameterDecorator =>
    (target, propertyKey, index) => {
      const existing: ParamsMeta =
        Reflect.getMetadata(PARAMS_METADATA, target, propertyKey!) ?? {};
      existing[index] = { type, name };
      Reflect.defineMetadata(PARAMS_METADATA, existing, target, propertyKey!);
    };
}

export const Body = createParamDecorator('body');
export const Param = createParamDecorator('param');
export const Query = createParamDecorator('query');
