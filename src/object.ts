import { isNumber, isString } from "lodash-es";
import { Type } from "typebox";
import { CoreCardInformation, CoreCardOptions, type CoreCard } from "./card.ts";
import type { CoreColor } from "./color.ts";
import { CORE_CHARACTER_CARD_TYPE } from "./constants/card.ts";
import { CORE_USAGE_ALIAS } from "./constants/event.ts";
import { CORE_OBJECT_TYPE, CoreObjectType } from "./constants/object.ts";
import { CORE_FIELD_ZONE } from "./constants/position.ts";
import { CoreEvent, CoreEventOptionsValidator } from "./event.ts";
import effect from "./events/effect.json" with { type: "json" };
import type { CoreGame } from "./game.ts";
import type { CorePlayer } from "./player.ts";
import { CoreFieldPosition, CorePosition } from "./position.ts";
import { CoreMultiNamed, CoreTypedIdentifiable } from "./type.ts";

export const CoreObjectPayload = Type.Call(CoreTypedIdentifiable, [CoreObjectType]);
export type CoreObjectPayload = Type.Static<typeof CoreObjectPayload>;
export const CoreObjectInformation = Type.Interface([CoreCardInformation], {
  cards: Type.Array(Type.String()),
  controller: Type.Optional(Type.String()),
  parent: Type.Optional(Type.String()),
  position: Type.Optional(CorePosition),
  virtual: Type.Boolean(),
});
export type CoreObjectInformation = Type.Static<typeof CoreObjectInformation>;
export const CoreObjectData = Type.Intersect([CoreObjectInformation, CoreObjectPayload]);
export type CoreObjectData = Type.Static<typeof CoreObjectData>;
export const CoreObjectOptions = Type.Intersect([
  Type.Partial(Type.Omit(CoreObjectData, ["name", "type"])),
  CoreMultiNamed,
]);
export type CoreObjectOptions = Type.Static<typeof CoreObjectOptions>;

export class CoreObject {
  attack?: number;
  cards: Set<string>;
  colors: Set<CoreColor>;
  controller?: string;
  defense?: number;
  game: CoreGame;
  id: string;
  names: Set<string>;
  owner?: string;
  parent?: string;
  position?: CorePosition;
  type = CORE_OBJECT_TYPE;
  types: Set<string>;
  usage?: string;
  virtual: boolean;

  constructor(
    game: CoreGame,
    {
      attack,
      cards,
      colors,
      controller,
      defense,
      names,
      id = game.generateID(this.type, ...names),
      owner,
      parent,
      position,
      types,
      usage,
      virtual = false,
    }: CoreObjectOptions,
  ) {
    this.game = game;
    this.names = new Set(names);
    this.id = id;
    if (isNumber(attack)) this.attack = attack;
    this.cards = new Set(cards);
    this.colors = new Set(colors);
    if (isString(controller)) this.controller = controller;
    if (isNumber(defense)) this.defense = defense;
    if (isString(owner)) this.owner = owner;
    if (isString(parent)) this.parent = parent;
    if (position) this.position = position;
    this.types = new Set(types);
    if (isString(usage)) this.usage = usage;
    this.virtual = virtual;
  }

  static from = (card: CoreCard): CoreObject => {
    const { attack, colors, defense, game, id, names, owner, types } = card;
    const options: CoreObjectOptions = {
      cards: [id],
      colors: colors.values().toArray(),
      names: names.values().toArray(),
      types: types.values().toArray(),
    };
    if (isNumber(attack)) options.attack = attack;
    if (isNumber(defense)) options.defense = defense;
    if (isString(owner)) options.owner = owner;
    const object = new CoreObject(game, options);
    card.object = object.id;
    return object;
  };

  static fromVirtual = (game: CoreGame, definition: CoreCardOptions): CoreObject =>
    new CoreObject(game, { ...definition, virtual: true });

  draw(count: number): CoreEvent | undefined {
    if (this.isActiveCharacter()) return this.getController()?.draw(count)?.setActor(this);
  }

  extract(exact = false): CoreObject[] {
    const objects = exact
      ? [new CoreObject(this.game, this.toJSON())]
      : this.getCards().map(CoreObject.from);

    for (const object of objects) {
      object.parent = this.id;
    }

    this.cards.clear();
    return objects;
  }

  getCards(): CoreCard[] {
    return this.game.state.getCards(this.cards.values().toArray());
  }

  getController(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.controller);
  }

  getOwner(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.owner);
  }

  isActiveCharacter(): this is { position: CoreFieldPosition } {
    return this.position?.zone === CORE_FIELD_ZONE && this.types.has(CORE_CHARACTER_CARD_TYPE);
  }

  stage(objects: CoreObject[]): CoreEvent | undefined {
    if (this.isActiveCharacter()) return this.getController()?.stage(objects)?.setActor(this);
  }

  toJSON(): CoreObjectData {
    const {
      attack,
      cards,
      colors,
      controller,
      defense,
      id,
      names,
      owner,
      parent,
      position,
      type,
      types,
      usage,
      virtual,
    } = this;
    const data: CoreObjectData = {
      cards: cards.values().toArray(),
      colors: colors.values().toArray(),
      id,
      names: names.values().toArray(),
      type,
      types: types.values().toArray(),
      virtual,
    };
    if (isNumber(attack)) data.attack = attack;
    if (isString(controller)) data.controller = controller;
    if (isNumber(defense)) data.defense = defense;
    if (position) data.position = position;
    if (isString(owner)) data.owner = owner;
    if (isString(parent)) data.parent = parent;
    if (isString(usage)) data.usage = usage;
    return data;
  }

  use(object: CoreObject): CoreEvent | undefined {
    if (this.isActiveCharacter())
      return this.game.state
        .run(
          new CoreEvent(this.game, {
            ...CoreEventOptionsValidator.Parse(effect),
            aliases: [CORE_USAGE_ALIAS],
            variables: { effect: object.usage, object: object.id },
          }),
        )
        .setActor(this);
  }
}
