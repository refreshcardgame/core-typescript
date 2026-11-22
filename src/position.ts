import { Type } from "typebox";
import { Value } from "typebox/value";
import {
  CORE_DECK_ZONE,
  CORE_EXTRA_ZONE,
  CORE_FIELD_ZONE,
  CORE_HAND_ZONE,
  CORE_RECYCLE_ZONE,
  CORE_VOID_ZONE,
  CORE_ZONE_GENERIC,
  CoreBufferZone,
  CoreCardinals,
  CoreFieldZone,
  CorePlayerZones,
  CoreSides,
  CoreVoidZone,
} from "./constants/position.ts";
import { type CoreCall, type CoreExtends } from "./type.ts";

export const CoreCardinal = Type.Index(CoreCardinals, Type.Number());
export type CoreCardinal = Type.Static<typeof CoreCardinal>;
export const CorePlayerZone = Type.Index(CorePlayerZones, Type.Number());
export type CorePlayerZone = Type.Static<typeof CorePlayerZone>;
const CoreZoneGeneric = Type.Parameter(CORE_ZONE_GENERIC, Type.String());
type CoreZoneGenericExtends = CoreExtends<typeof CoreZoneGeneric>;
export const CoreZoned = Type.Generic(
  [CoreZoneGeneric],
  Type.Object({ zone: Type.Ref(CORE_ZONE_GENERIC) }),
);
export type CoreZoned<TZone extends CoreZoneGenericExtends> = CoreCall<typeof CoreZoned, [TZone]>;
export const CoreBufferPosition = Type.Call(CoreZoned, [CoreBufferZone]);
export type CoreBufferPosition = Type.Static<typeof CoreBufferPosition>;
export const CoreVoidPosition = Type.Call(CoreZoned, [CoreVoidZone]);
export type CoreVoidPosition = Type.Static<typeof CoreVoidPosition>;
export const CoreFieldLocation = Type.Object({
  coordinates: Type.String(),
  direction: CoreCardinal,
});
export type CoreFieldLocation = Type.Static<typeof CoreFieldLocation>;
export const CoreFieldPosition = Type.Intersect([
  Type.Call(CoreZoned, [CoreFieldZone]),
  CoreFieldLocation,
]);
export type CoreFieldPosition = Type.Static<typeof CoreFieldPosition>;
export const CorePlayerPosition = Type.Interface([Type.Call(CoreZoned, [CorePlayerZone])], {
  player: Type.String(),
});
export type CorePlayerPosition = Type.Static<typeof CorePlayerPosition>;
export const CorePosition = Type.Union([
  CoreBufferPosition,
  CoreFieldPosition,
  CorePlayerPosition,
  CoreVoidPosition,
]);
export type CorePosition = Type.Static<typeof CorePosition>;
export const CoreSide = Type.Index(CoreSides, Type.Number());
export type CoreSide = Type.Static<typeof CoreSide>;
export const CoreObjectIndex = Type.Object({
  side: CoreSide,
  target: Type.Optional(Type.String()),
});
export type CoreObjectIndex = Type.Static<typeof CoreObjectIndex>;
export const CoreDestination = Type.Object({
  objects: Type.Array(Type.String()),
  position: CorePosition,
  index: Type.Optional(CoreObjectIndex),
});
export type CoreDestination = Type.Static<typeof CoreDestination>;

export function isDestination(value: unknown): value is CoreDestination {
  return Value.Check(CoreDestination, value);
}

export function isPosition(value: unknown): value is CorePosition {
  return Value.Check(CorePosition, value);
}

export function isSamePosition(a?: CorePosition, b?: CorePosition): boolean {
  if (!a || !b || a.zone !== b.zone) return false;
  if (a.zone === CORE_VOID_ZONE && b.zone === CORE_VOID_ZONE) return true;
  if (a.zone === CORE_FIELD_ZONE && b.zone === CORE_FIELD_ZONE)
    return a.coordinates === b.coordinates && a.direction === b.direction;
  return (
    (a.zone === CORE_DECK_ZONE ||
      a.zone === CORE_EXTRA_ZONE ||
      a.zone === CORE_HAND_ZONE ||
      a.zone === CORE_RECYCLE_ZONE) &&
    (b.zone === CORE_DECK_ZONE ||
      b.zone === CORE_EXTRA_ZONE ||
      b.zone === CORE_HAND_ZONE ||
      b.zone === CORE_RECYCLE_ZONE) &&
    a.player === b.player
  );
}
