import { Snowflake } from "@sapphire/snowflake";
import { DoublyLinkedList } from "data-structure-typed";
import { isUndefined } from "lodash-es";
import type { Constructor } from "type-fest";
import { Type } from "typebox";
import { Check } from "typebox/value";
import { CORE_CARD_TYPE } from "./constants/card.ts";
import { CORE_EVENT_TYPE } from "./constants/event.ts";
import { CORE_OBJECT_TYPE } from "./constants/object.ts";
import { CORE_PLAYER_TYPE } from "./constants/player.ts";
import { CORE_EPOCH, CORE_TYPE_GENERIC } from "./constants/type.ts";
import type { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import type { CoreState } from "./state.ts";

export type CoreCall<Target extends Type.TSchema, Arguments extends unknown[]> = Type.Static<
  ReturnType<
    typeof Type.Call<Target, { [TIndex in keyof Arguments]: Type.TUnsafe<Arguments[TIndex]> }>
  >
>;
export type CoreEquals<Parameter extends Type.TParameter> = Type.Static<Parameter["equals"]>;
export type CoreExtends<Parameter extends Type.TParameter> = Type.Static<Parameter["extends"]>;

export const CoreTypeGeneric = Type.Parameter(CORE_TYPE_GENERIC, Type.String());
export type CoreTypeGenericExtends = CoreExtends<typeof CoreTypeGeneric>;
export const CoreTypeRef = Type.Ref(CORE_TYPE_GENERIC);
export const CoreGenericTyped = Type.Object({ type: CoreTypeRef });
export const CoreTyped = Type.Generic([CoreTypeGeneric], CoreGenericTyped);
export type CoreTyped<TType extends CoreTypeGenericExtends> = CoreCall<typeof CoreTyped, [TType]>;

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

export const CoreNamed = Type.Object({ name: Type.String() });
export type CoreNamed = Type.Static<typeof CoreNamed>;
export const CoreMultiNamed = Type.Object({ names: Type.Array(Type.String()) });
export type CoreMultiNamed = Type.Static<typeof CoreMultiNamed>;

export type CoreObtainable = {
  [K in keyof CoreState]: K extends `${string}s`
    ? CoreState[K] extends Map<string, infer V>
      ? V
      : never
    : never;
}[keyof CoreState];
export type CoreObtainableType = CoreObtainable["type"];
export type CoreObtainableIdentifiable = CoreTypedIdentifiable<CoreObtainableType>;

export const registry = new Map<string, Constructor<CoreObtainable>>();
export const snowflake = new Snowflake(CORE_EPOCH);

export function getID({ id }: CoreIdentifiable): string {
  return id;
}

export function isCoreObject(value: unknown): value is CoreObject {
  const constructor = registry.get("CoreObject");
  return isDefined(constructor) && value instanceof constructor;
}

export function isCorePlayer(value: unknown): value is CorePlayer {
  const constructor = registry.get("CorePlayer");
  return isDefined(constructor) && value instanceof constructor;
}

export function isDefined<T>(value: T | undefined): value is T {
  return !isUndefined(value);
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
  return Check(Type.Call(CoreTypedIdentifiable, [Type.String()]), value);
}

export function serialize(value: unknown): unknown {
  if (isObtainableIdentifiable(value)) return toTypedIdentifiable(value);
  if (Array.isArray(value)) return value.map(serialize);
  return structuredClone(value);
}

export function stubDoublyLinkedList(): DoublyLinkedList {
  return new DoublyLinkedList();
}

export function stubZero(): 0 {
  return 0;
}

export function toTypedIdentifiable<TType extends string>(
  identifiable: CoreTypedIdentifiable<TType>,
): CoreTypedIdentifiable<TType> {
  const { id, type } = identifiable;
  return { id, type };
}
