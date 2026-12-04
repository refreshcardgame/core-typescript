import { DoublyLinkedList } from "data-structure-typed";
import { isString } from "lodash-es";
import { Type } from "typebox";
import {
  CORE_INITIAL_PLAYER_INTEGRITY,
  CORE_PLAYER_TYPE,
  CorePlayerType,
} from "./constants/player.ts";
import {
  CORE_AFTER_SIDE,
  CORE_BEFORE_SIDE,
  CORE_BUFFER_ZONE,
  CORE_DECK_ZONE,
  CORE_EXTRA_ZONE,
  CORE_HAND_ZONE,
  CORE_RECYCLE_ZONE,
} from "./constants/position.ts";
import { CoreEvent, CoreEventOptionsValidator } from "./event.ts";
import endPhase from "./events/phases/end.json" with { type: "json" };
import mainPhase from "./events/phases/main.json" with { type: "json" };
import startPhase from "./events/phases/start.json" with { type: "json" };
import turn from "./events/turn.json" with { type: "json" };
import type { CoreGame } from "./game.ts";
import { takeRight } from "./iterator.ts";
import type { CoreObject } from "./object.ts";
import { type CoreObjectIndex, type CorePlayerZone } from "./position.ts";
import { CoreTypedIdentifiable, getID } from "./type.ts";

export const CorePlayerPayload = Type.Call(CoreTypedIdentifiable, [CorePlayerType]);
export type CorePlayerPayload = Type.Static<typeof CorePlayerPayload>;
export const CorePlayerStarting = Type.Object({
  deck: Type.Array(Type.String()),
  extra: Type.Array(Type.String()),
  main: Type.Optional(Type.Number()),
});
export type CorePlayerStarting = Type.Static<typeof CorePlayerStarting>;
export const CorePlayerData = Type.Interface([CorePlayerPayload], {
  deck: Type.Array(Type.String()),
  extra: Type.Array(Type.String()),
  hand: Type.Array(Type.String()),
  integrity: Type.Number(),
  main: Type.Optional(Type.String()),
  recycle: Type.Array(Type.String()),
  starting: CorePlayerStarting,
});
export type CorePlayerData = Type.Static<typeof CorePlayerData>;
export const CorePlayerOptions = Type.Intersect([
  Type.Partial(Type.Omit(CorePlayerData, ["id", "starting", "type"])),
  Type.Pick(CorePlayerData, ["id", "starting"]),
]);
export type CorePlayerOptions = Type.Static<typeof CorePlayerOptions>;

export class CorePlayer {
  deck: DoublyLinkedList<string, string>;
  extra: DoublyLinkedList<string, string>;
  game: CoreGame;
  hand: DoublyLinkedList<string, string>;
  id: string;
  integrity: number;
  main?: string;
  recycle: DoublyLinkedList<string, string>;
  starting: CorePlayerStarting;
  type = CORE_PLAYER_TYPE;

  constructor(
    game: CoreGame,
    {
      deck,
      extra,
      hand,
      id,
      integrity = CORE_INITIAL_PLAYER_INTEGRITY,
      main,
      recycle,
      starting,
    }: CorePlayerOptions,
  ) {
    this.game = game;
    this.id = id;
    this.deck = new DoublyLinkedList(deck);
    this.extra = new DoublyLinkedList(extra);
    this.hand = new DoublyLinkedList(hand);
    this.integrity = integrity;
    if (isString(main)) this.main = main;
    this.recycle = new DoublyLinkedList(recycle);
    this.starting = starting;
  }

  draw(count: number): CoreEvent | undefined {
    if (count > 0) return this.game.draw(new Map([[this, count]]))?.setActor(this);
  }

  endPhase(): CoreEvent {
    return this.game.state
      .run(new CoreEvent(this.game, CoreEventOptionsValidator.Parse(endPhase)))
      .setActor(this);
  }

  /** @todo */
  getAllCharacters(): CoreObject[] {
    const characters: CoreObject[] = [];
    const mainCharacter = this.getMain();
    if (mainCharacter) characters.push(mainCharacter);
    return characters;
  }

  getExtra(
    predicate?: (object: CoreObject, index: number, extra: CoreObject[]) => boolean,
  ): CoreObject[] {
    const extra = this.game.state.getObjects(this.extra.toArray());
    return predicate ? extra.filter(predicate) : extra;
  }

  getHand(
    predicate?: (object: CoreObject, index: number, hand: CoreObject[]) => boolean,
  ): CoreObject[] {
    const hand = this.game.state.getObjects(this.hand.toArray());
    return predicate ? hand.filter(predicate) : hand;
  }

  /** @todo */
  getMain(): CoreObject | undefined {
    return this.game.state.getObject(this.main);
  }

  getNext(): CorePlayer {
    return (
      this.game.state.getPlayer(
        (this.game.state.order.getNode(this.id)?.next ?? this.game.state.order.head)?.value,
      ) ?? this
    );
  }

  getPrevious(): CorePlayer {
    return (
      this.game.state.getPlayer(
        (this.game.state.order.getNode(this.id)?.prev ?? this.game.state.order.tail)?.value,
      ) ?? this
    );
  }

  getTopDeck(count: number, exclude?: (string | CoreObject)[]): string[] {
    if (count <= 0) return [];
    if (!exclude) return takeRight(this.deck, count);
    const excludeSet = new Set(exclude.map((object) => (isString(object) ? object : object.id)));
    return takeRight(
      this.deck.filter((id) => !excludeSet.has(id)),
      count,
    );
  }

  mainPhase(): CoreEvent {
    return this.game.state
      .run(new CoreEvent(this.game, CoreEventOptionsValidator.Parse(mainPhase)))
      .setActor(this);
  }

  stage(objects: CoreObject[]): CoreEvent | undefined {
    if (objects.length)
      return this.game
        .transfer([{ objects: objects.map(getID), position: { zone: CORE_BUFFER_ZONE } }])
        ?.setActor(this);
  }

  startPhase(): CoreEvent {
    return this.game.state
      .run(new CoreEvent(this.game, CoreEventOptionsValidator.Parse(startPhase)))
      .setActor(this);
  }

  turn(): CoreEvent {
    return this.game.state
      .run(new CoreEvent(this.game, CoreEventOptionsValidator.Parse(turn)))
      .setActor(this);
  }

  toJSON(): CorePlayerData {
    const { deck, extra, hand, id, integrity, main, recycle, starting, type } = this;
    const data: CorePlayerData = {
      deck: deck.toArray(),
      extra: extra.toArray(),
      hand: hand.toArray(),
      id,
      integrity,
      recycle: recycle.toArray(),
      starting: structuredClone(starting),
      type,
    };
    if (isString(main)) data.main = main;
    return data;
  }

  transferIn(
    objects: CoreObject | CoreObject[],
    zone: CorePlayerZone,
    { side, target }: CoreObjectIndex = { side: CORE_AFTER_SIDE },
  ): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];

    for (const object of objects) {
      this[zone].delete(object.id);
      if (object.position?.zone !== zone || object.position.player !== this.id)
        object.position = { player: this.id, zone };
    }

    if (!target) {
      this[zone][side === CORE_BEFORE_SIDE ? "unshiftMany" : "pushMany"](objects.map(getID));
      return objects.slice();
    }

    const node = this[zone].getNode(this.game.state.getObject(target)?.id);

    if (!node) {
      this[zone][side === CORE_BEFORE_SIDE ? "unshiftMany" : "pushMany"](objects.map(getID));
      return objects.slice();
    }

    if (side === CORE_BEFORE_SIDE)
      for (const { id } of objects) {
        this[zone].addBefore(node, id);
      }
    else
      for (const { id } of objects.toReversed()) {
        this[zone].addAfter(node, id);
      }

    return objects.slice();
  }

  transferOut(objects: CoreObject | CoreObject[]): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const result: CoreObject[] = [];

    for (const object of objects) {
      switch (object.position?.zone) {
        case CORE_DECK_ZONE:
        case CORE_EXTRA_ZONE:
        case CORE_HAND_ZONE:
        case CORE_RECYCLE_ZONE:
          if (!this[object.position.zone].delete(object.id)) continue;
          delete object.position;
          result.push(object);
      }
    }

    return result;
  }
}
