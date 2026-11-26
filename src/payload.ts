import { Type } from "typebox";
import { Value } from "typebox/value";
import type { CoreState } from "./state.ts";
import {
  CoreGenericTyped,
  CoreTypeGeneric,
  type CoreCall,
  type CoreTypeGenericExtends,
} from "./type.ts";

export const CorePayload = Type.Object({ id: Type.String() });
export type CorePayload = Type.Static<typeof CorePayload>;
export const CoreTypedPayload = Type.Generic(
  [CoreTypeGeneric],
  Type.Intersect([CorePayload, CoreGenericTyped]),
);
export type CoreTypedPayload<TType extends CoreTypeGenericExtends> = CoreCall<
  typeof CoreTypedPayload,
  [TType]
>;
export type CoreObtainable = {
  [K in keyof CoreState]: K extends `${string}s`
    ? CoreState[K] extends Map<string, infer V>
      ? V
      : never
    : never;
}[keyof CoreState];
export type CoreObtainableType = CoreObtainable["type"];
export type CoreObtainablePayload = CoreTypedPayload<CoreObtainableType>;

export function getID({ id }: CorePayload): string {
  return id;
}

export function isTypedPayload(value: unknown): value is CoreTypedPayload<string> {
  return Value.Check(Type.Call(CoreTypedPayload, [Type.String()]), value);
}

export function toTypedPayload<TType extends string>(
  payload: CoreTypedPayload<TType>,
): CoreTypedPayload<TType> {
  const { id, type } = payload;
  return { id, type };
}
