import { DoublyLinkedList, Stack } from "data-structure-typed";
import { capitalize, isNumber, isString } from "lodash-es";
import { Type } from "typebox";
import { CoreCard, CoreCardData, CoreCardOptions } from "./card.ts";
import { CORE_TURN_EVENT_NAME } from "./constants/event.ts";
import {
  CORE_AFTER_SIDE,
  CORE_BEFORE_SIDE,
  CORE_BUFFER_ZONE,
  CORE_FIELD_ZONE,
  CORE_VOID_ZONE,
} from "./constants/position.ts";
import { CoreEvent, CoreEventData, CoreEventOptions } from "./event.ts";
import type { CoreGame } from "./game.ts";
import { toRotated } from "./iterator.ts";
import { CoreTuple } from "./math.ts";
import { CoreObject, CoreObjectData, CoreObjectOptions } from "./object.ts";
import { CorePlayer, CorePlayerData, CorePlayerOptions } from "./player.ts";
import {
  CoreFieldLocation,
  isSamePosition,
  type CoreObjectIndex,
  type CorePosition,
} from "./position.ts";
import { CoreRandom, CoreRandomData, CoreRandomOptions } from "./random.ts";
import {
  getID,
  isDefined,
  isObtainableIdentifiable,
  stubDoublyLinkedList,
  type CoreObtainable,
  type CoreTypedIdentifiable,
} from "./type.ts";

export const CoreStateData = Type.Object({
  buffer: Type.Array(Type.String()),
  cards: Type.Record(Type.String(), CoreCardData),
  dimensions: Type.Number(),
  events: Type.Record(Type.String(), CoreEventData),
  field: Type.Record(Type.String(), Type.Array(Type.String())),
  objects: Type.Record(Type.String(), CoreObjectData),
  order: Type.Array(Type.String()),
  players: Type.Record(Type.String(), CorePlayerData),
  random: CoreRandomData,
  stack: Type.Array(Type.String()),
  void: Type.Array(Type.String()),
});
export type CoreStateData = Type.Static<typeof CoreStateData>;
export const CoreStateOptions = Type.Interface(
  [
    Type.Partial(
      Type.Omit(CoreStateData, [
        "cards",
        "dimensions",
        "events",
        "objects",
        "players",
        "random",
      ] as const satisfies (keyof CoreStateData)[]),
    ),
  ],
  {
    cards: Type.Optional(Type.Record(Type.String(), CoreCardOptions)),
    dimensions: Type.Number(),
    events: Type.Optional(Type.Record(Type.String(), CoreEventOptions)),
    objects: Type.Optional(Type.Record(Type.String(), CoreObjectOptions)),
    players: Type.Optional(Type.Record(Type.String(), CorePlayerOptions)),
    random: Type.Optional(CoreRandomOptions),
  },
);
export type CoreStateOptions = Type.Static<typeof CoreStateOptions>;

export class CoreState {
  buffer: Set<string>;
  cards = new Map<string, CoreCard>();
  dimensions: number;
  events = new Map<string, CoreEvent>();
  field: Map<string, DoublyLinkedList<string, string>>;
  game: CoreGame;
  objects = new Map<string, CoreObject>();
  order: DoublyLinkedList<string, string>;
  players = new Map<string, CorePlayer>();
  random: CoreRandom;
  stack: Stack<string, string>;
  void: Set<string>;

  constructor(
    game: CoreGame,
    {
      buffer,
      cards,
      dimensions,
      events,
      field,
      objects,
      order,
      players,
      random,
      stack,
      void: voidZone,
    }: CoreStateOptions,
  ) {
    this.game = game;
    this.buffer = new Set(buffer);
    this.dimensions = dimensions;
    this.field = new Map(
      Object.entries(field ?? {}).map(([position, objects]) => [
        position,
        new DoublyLinkedList(objects),
      ]),
    );
    this.random = new CoreRandom(random);
    this.stack = new Stack(stack);
    this.void = new Set(voidZone);

    for (const [id, card] of Object.entries(cards ?? {})) {
      this.cards.set(id, new CoreCard(this.game, card));
    }

    for (const [id, object] of Object.entries(objects ?? {})) {
      this.objects.set(id, new CoreObject(this.game, object));
    }

    for (const [id, player] of Object.entries(players ?? {})) {
      this.players.set(id, new CorePlayer(this.game, player));
    }

    for (const [id, event] of Object.entries(events ?? {})) {
      this.events.set(id, new CoreEvent(this.game, event));
    }

    this.order = new DoublyLinkedList(order ?? this.players.keys());
  }

  get<TObtainable extends CoreObtainable>({
    id,
    type,
  }: CoreTypedIdentifiable<TObtainable["type"]>): TObtainable | undefined {
    return this[`${type}s`]?.get(id) as TObtainable | undefined;
  }

  getAllPlayers(first = this.getTurnPointer()): CorePlayer[] {
    return this.getPlayers((first ? toRotated(this.order, first.id) : this.order).toArray());
  }

  getCard(id?: string): CoreCard | undefined {
    if (isString(id)) return this.cards.get(id);
  }

  getCards(ids: string[] = []): CoreCard[] {
    return ids.map((id) => this.getCard(id)).filter(isDefined);
  }

  getCurrentEvent(name?: string): CoreEvent | undefined {
    return isString(name)
      ? this.getEvents(this.stack.elements).findLast(({ name: eventName }) => eventName === name)
      : this.getEvent(this.stack.peek());
  }

  getEvent(id?: string): CoreEvent | undefined {
    if (isString(id)) return this.events.get(id);
  }

  getEvents(ids: string[] = []): CoreEvent[] {
    return ids.map((id) => this.getEvent(id)).filter(isDefined);
  }

  getField(coordinates: CoreTuple): CoreObject[] {
    return this.getObjects(this.field.get(coordinates.toString())?.toArray());
  }

  getObject(id?: string): CoreObject | undefined {
    if (isString(id)) return this.objects.get(id);
  }

  getObjects(ids: string[] = []): CoreObject[] {
    return ids.map((id) => this.getObject(id)).filter(isDefined);
  }

  getPlayer(idOrOrdinal?: string | number): CorePlayer | undefined {
    if (isNumber(idOrOrdinal)) return this.getPlayer(this.order.at(idOrOrdinal));
    if (isString(idOrOrdinal)) return this.players.get(idOrOrdinal);
  }

  getPlayers(idsOrOrdinals: (string | number)[] = []): CorePlayer[] {
    return idsOrOrdinals.map((idOrOrdinal) => this.getPlayer(idOrOrdinal)).filter(isDefined);
  }

  getTurnPointer(): CorePlayer | undefined {
    return this.getCurrentEvent(CORE_TURN_EVENT_NAME)?.getPlayer();
  }

  getPriorityPointer(): CorePlayer | undefined {
    return this.getEvent(this.stack.peek())?.getPriorityPointer();
  }

  getStartingPointer(): CorePlayer | undefined {
    const id = this.order.head?.value;
    if (isString(id)) return this.players.get(id);
  }

  parse(value: unknown): unknown {
    if (isObtainableIdentifiable(value)) return this.get(value);
    if (Array.isArray(value)) return value.map((v) => this.parse(v));
    return value;
  }

  run(event: CoreEvent): CoreEvent {
    const { id } = event;
    this.events.set(id, event);
    const parent = this.stack.peek();
    if (isString(parent)) event.parent = parent;
    this.stack.push(id);
    return event;
  }

  setCard(card: CoreCard): CoreCard {
    this.cards.set(card.id, card);
    return card;
  }

  setObject(object: CoreObject): CoreObject {
    this.objects.set(object.id, object);
    return object;
  }

  setObjects(objects: CoreObject[]): CoreObject[] {
    for (const object of objects) {
      this.setObject(object);
    }

    return objects;
  }

  toJSON(): CoreStateData {
    const {
      buffer,
      cards,
      dimensions,
      events,
      field,
      objects,
      order,
      players,
      random,
      stack,
      void: voidZone,
    } = this;
    const data: CoreStateData = {
      buffer: buffer.values().toArray(),
      cards: Object.fromEntries(cards.entries().map(([id, card]) => [id, card.toJSON()])),
      dimensions,
      events: Object.fromEntries(events.entries().map(([id, event]) => [id, event.toJSON()])),
      field: Object.fromEntries(
        field.entries().map(([position, objects]) => [position, objects.toArray()]),
      ),
      objects: Object.fromEntries(objects.entries().map(([id, object]) => [id, object.toJSON()])),
      order: order.toArray(),
      players: Object.fromEntries(players.entries().map(([id, player]) => [id, player.toJSON()])),
      random: random.toJSON(),
      stack: stack.toArray(),
      void: voidZone.values().toArray(),
    };
    return data;
  }

  transfer(
    objects: CoreObject | CoreObject[],
    destination: CorePosition,
    index: CoreObjectIndex = { side: CORE_AFTER_SIDE },
  ): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const notSamePosition = objects.filter(
      ({ position }) => !isSamePosition(position, destination),
    );
    this.transferOut(notSamePosition);
    const out = new Set(notSamePosition);
    return this.transferIn(
      objects.flatMap((object) =>
        out.has(object) && object.position?.zone !== destination.zone
          ? this.setObjects(object.extract())
          : object,
      ),
      destination,
      index,
    );
  }

  transferIn(
    objects: CoreObject | CoreObject[],
    position: CorePosition,
    index: CoreObjectIndex = { side: CORE_AFTER_SIDE },
  ): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const zone = position?.zone;
    if (!zone) return [];

    switch (zone) {
      case CORE_BUFFER_ZONE:
        return this.transferInBuffer(objects);

      case CORE_FIELD_ZONE:
        return this.transferInField(objects, position, index);

      case CORE_VOID_ZONE:
        return this.transferInVoid(objects);

      default:
        return this.getPlayer(position.player)?.transferIn(objects, position.zone, index) ?? [];
    }
  }

  transferInBuffer(objects: CoreObject | CoreObject[]): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];

    for (const object of objects) {
      this.buffer.delete(object.id);
      if (object.position?.zone !== CORE_BUFFER_ZONE) object.position = { zone: CORE_BUFFER_ZONE };
      this.buffer.add(object.id);
    }

    return objects.slice();
  }

  transferInField(
    objects: CoreObject | CoreObject[],
    { coordinates, direction }: CoreFieldLocation,
    { side, target }: CoreObjectIndex = { side: CORE_AFTER_SIDE },
  ): CoreObject[] {
    if (CoreTuple.parse(coordinates).getDimensions() !== this.dimensions) return [];
    if (!Array.isArray(objects)) objects = [objects];
    const fieldObjects = this.field.getOrInsertComputed(coordinates, stubDoublyLinkedList);

    for (const object of objects) {
      fieldObjects.delete(object.id);
      if (
        object.position?.zone !== CORE_FIELD_ZONE ||
        object.position.coordinates !== coordinates ||
        object.position.direction !== direction
      )
        object.position = { coordinates, direction, zone: CORE_FIELD_ZONE };
    }

    if (!target) {
      fieldObjects[`${side === CORE_BEFORE_SIDE ? "unshift" : "push"}Many`](objects.map(getID));
      return objects.slice();
    }

    const node = fieldObjects.getNode(this.getObject(target)?.id);

    if (!node) {
      fieldObjects[`${side === CORE_BEFORE_SIDE ? "unshift" : "push"}Many`](objects.map(getID));
      return objects.slice();
    }

    if (side === CORE_BEFORE_SIDE)
      for (const { id } of objects) {
        fieldObjects.addBefore(node, id);
      }
    else
      for (const { id } of objects.toReversed()) {
        fieldObjects.addAfter(node, id);
      }

    return objects.slice();
  }

  transferInVoid(objects: CoreObject | CoreObject[]): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];

    for (const object of objects) {
      this.void.delete(object.id);
      if (object.position?.zone !== CORE_VOID_ZONE) object.position = { zone: CORE_VOID_ZONE };
      this.void.add(object.id);
    }

    return objects.slice();
  }

  transferOut(objects: CoreObject[] | CoreObject): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const result: CoreObject[] = [];

    for (const object of objects) {
      const zone = object.position?.zone;
      if (!zone) continue;

      switch (zone) {
        case CORE_BUFFER_ZONE:
        case CORE_FIELD_ZONE:
        case CORE_VOID_ZONE:
          result.push(...this[`transferOut${capitalize(zone)}`](object));
          break;

        default:
          result.push(...(this.getPlayer(object.position?.player)?.transferOut(object) ?? []));
          break;
      }
    }

    return result;
  }

  transferOutBuffer(objects: CoreObject[] | CoreObject): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const result: CoreObject[] = [];

    for (const object of objects) {
      if (object.position?.zone !== CORE_BUFFER_ZONE || !this.buffer.delete(object.id)) continue;
      delete object.position;
      result.push(object);
    }

    return result;
  }

  transferOutField(objects: CoreObject[] | CoreObject): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const result: CoreObject[] = [];

    for (const object of objects) {
      if (object.position?.zone !== CORE_FIELD_ZONE) continue;
      const fieldObjects = this.field.getOrInsertComputed(
        object.position.coordinates,
        stubDoublyLinkedList,
      );
      if (!fieldObjects.delete(object.id)) continue;
      delete object.position;
      result.push(object);
    }

    return result;
  }

  transferOutVoid(objects: CoreObject[] | CoreObject): CoreObject[] {
    if (!Array.isArray(objects)) objects = [objects];
    const result: CoreObject[] = [];

    for (const object of objects) {
      if (object.position?.zone !== CORE_VOID_ZONE || !this.void.delete(object.id)) continue;
      delete object.position;
      result.push(object);
    }

    return result;
  }
}
