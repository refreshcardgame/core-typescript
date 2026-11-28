import { DoublyLinkedList } from "data-structure-typed";
import { isNumber, isString } from "lodash-es";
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
import { CoreTypedPayload, getID } from "./payload.ts";
import { type CoreObjectIndex, type CorePlayerZone } from "./position.ts";

export const CorePlayerPayload = Type.Call(CoreTypedPayload, [CorePlayerType]);
export type CorePlayerPayload = Type.Static<typeof CorePlayerPayload>;
export const CorePlayerStarting = Type.Object({
  characters: Type.Array(Type.Number()),
  deck: Type.Array(Type.String()),
  extra: Type.Array(Type.String()),
});
export type CorePlayerStarting = Type.Static<typeof CorePlayerStarting>;
export const CorePlayerData = Type.Interface([CorePlayerPayload], {
  characters: Type.Array(Type.String()),
  deck: Type.Array(Type.String()),
  extra: Type.Array(Type.String()),
  hand: Type.Array(Type.String()),
  integrity: Type.Number(),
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
  characters: Set<string>;
  deck: DoublyLinkedList<string, string>;
  extra: DoublyLinkedList<string, string>;
  game: CoreGame;
  hand: DoublyLinkedList<string, string>;
  id: string;
  integrity: number;
  recycle: DoublyLinkedList<string, string>;
  starting: CorePlayerStarting;
  type = CORE_PLAYER_TYPE;

  constructor(
    game: CoreGame,
    { characters, deck, extra, hand, id, integrity, recycle, starting }: CorePlayerOptions,
  ) {
    this.game = game;
    this.id = id;
    this.characters = new Set(characters);
    this.deck = new DoublyLinkedList(deck);
    this.extra = new DoublyLinkedList(extra);
    this.hand = new DoublyLinkedList(hand);
    this.integrity = integrity ?? CORE_INITIAL_PLAYER_INTEGRITY;
    this.recycle = new DoublyLinkedList(recycle);
    this.starting = starting;
  }

  addCharacter(character: CoreObject): this {
    this.characters.add(character.id);
    return this;
  }

  draw(count: number): CoreEvent | undefined {
    if (count <= 0) return;
    const objects = this.getTopDeck(count);
    if (objects.length)
      return this.game.transfer(
        [{ objects, position: { zone: CORE_HAND_ZONE, player: this.id } }],
        this,
      );
  }

  endPhase(): CoreEvent {
    return this.game.state
      .run(new CoreEvent(this.game, CoreEventOptionsValidator.Parse(endPhase)))
      .setActor(this);
  }

  getAllCharacters(): CoreObject[] {
    return this.game.state.getObjects(this.characters.values().toArray());
  }

  getCharacter(index?: number): CoreObject | undefined {
    if (isNumber(index))
      return this.game.state.getObject(this.characters.values().find((_, i) => i === index));
  }

  getHand(
    predicate?: (object: CoreObject, index: number, hand: CoreObject[]) => boolean,
  ): CoreObject[] {
    const objects = this.game.state.getObjects(this.hand.toArray());
    return predicate ? objects.filter(predicate) : objects;
  }

  getMainCharacter(): CoreObject | undefined {
    return this.getCharacter(0);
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
      return this.game.transfer(
        [{ objects: objects.map(getID), position: { zone: CORE_BUFFER_ZONE } }],
        this,
      );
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
    const { characters, deck, extra, hand, id, integrity, recycle, starting, type } = this;
    const data: CorePlayerData = {
      characters: characters.values().toArray(),
      deck: deck.toArray(),
      extra: extra.toArray(),
      hand: hand.toArray(),
      id,
      integrity,
      recycle: recycle.toArray(),
      starting: structuredClone(starting),
      type,
    };
    return data;
  }

  transferIn(
    objects: CoreObject | CoreObject[],
    zone: CorePlayerZone,
    { side, target }: CoreObjectIndex = { side: CORE_AFTER_SIDE },
  ): number {
    if (!Array.isArray(objects)) objects = [objects];

    for (const object of objects) {
      this[zone].delete(object.id);
      object.position = { player: this.id, zone };
    }

    if (!target) {
      this[zone][side === CORE_BEFORE_SIDE ? "unshiftMany" : "pushMany"](objects.map(getID));
      return objects.length;
    }

    const node = this[zone].getNode(this.game.state.getObject(target)?.id);

    if (!node) {
      this[zone][side === CORE_BEFORE_SIDE ? "unshiftMany" : "pushMany"](objects.map(getID));
      return objects.length;
    }

    if (side === CORE_BEFORE_SIDE)
      for (const { id } of objects) {
        this[zone].addBefore(node, id);
      }
    else
      for (const { id } of objects.toReversed()) {
        this[zone].addAfter(node, id);
      }

    return objects.length;
  }

  transferOut(objects: CoreObject | CoreObject[]): number {
    if (!Array.isArray(objects)) objects = [objects];
    let count = 0;

    for (const object of objects) {
      switch (object.position?.zone) {
        case CORE_DECK_ZONE:
        case CORE_EXTRA_ZONE:
        case CORE_HAND_ZONE:
        case CORE_RECYCLE_ZONE:
          if (!this[object.position.zone].delete(object.id)) continue;
          delete object.position;
          count++;
      }
    }

    return count;
  }
}
