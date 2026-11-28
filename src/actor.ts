import type { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import { isCoreObject, isCorePlayer } from "./type.ts";

export type CoreActor = CoreObject | CorePlayer;

export function getPlayer(actor?: CoreActor): CorePlayer | undefined {
  if (isCorePlayer(actor)) return actor;
  if (actor?.isActiveCharacter()) return actor.getController();
}

export function isActor(value: unknown): value is CoreActor {
  return isCoreObject(value) || isCorePlayer(value);
}
