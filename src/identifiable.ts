import { Type } from "typebox";
import { Value } from "typebox/value";
import { CORE_CARD_TYPE } from "./constants/card.ts";
import { CORE_EVENT_TYPE } from "./constants/event.ts";
import { CORE_OBJECT_TYPE } from "./constants/object.ts";
import { CORE_PLAYER_TYPE } from "./constants/player.ts";
import type { CoreState } from "./state.ts";
import {
  CoreGenericTyped,
  CoreTypeGeneric,
  type CoreCall,
  type CoreTypeGenericExtends,
} from "./type.ts";

export const CoreIdentifiable = Type.Object({ id: Type.String() });
export type CoreIdentifiable = Type.Static<typeof CoreIdentifiable>;
export const CoreTypedIdentifiable = Type.Generic(
  [CoreTypeGeneric],
  Type.Intersect([CoreIdentifiable, CoreGenericTyped]),
);
export type CoreTypedIdentifiable<TType extends CoreTypeGenericExtends> = CoreCall<
  typeof CoreTypedIdentifiable,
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
export type CoreObtainableIdentifiable = CoreTypedIdentifiable<CoreObtainableType>;

export function getID({ id }: CoreIdentifiable): string {
  return id;
}

export function isObtainableIdentifiable(value: unknown): value is CoreObtainableIdentifiable {
  if (isTypedIdentifiable(value))
    switch (value.type) {
      case CORE_CARD_TYPE:
      case CORE_EVENT_TYPE:
      case CORE_OBJECT_TYPE:
      case CORE_PLAYER_TYPE:
        return true;
    }

  return false;
}

export function isTypedIdentifiable(value: unknown): value is CoreTypedIdentifiable<string> {
  return Value.Check(Type.Call(CoreTypedIdentifiable, [Type.String()]), value);
}

export function toTypedIdentifiable<TType extends string>(
  identifiable: CoreTypedIdentifiable<TType>,
): CoreTypedIdentifiable<TType> {
  const { id, type } = identifiable;
  return { id, type };
}
