import { isNumber, isString } from "lodash-es";
import { Type } from "typebox";
import { Compile } from "typebox/schema";
import { CoreColor } from "./color.ts";
import { CORE_CARD_TYPE, CoreCardType } from "./constants/card.ts";
import type { CoreGame } from "./game.ts";
import type { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import { CoreMultiNamed, CoreTypedIdentifiable } from "./type.ts";

export const CoreCardPayload = Type.Call(CoreTypedIdentifiable, [CoreCardType]);
export type CoreCardPayload = Type.Static<typeof CoreCardPayload>;
export const CoreCardInformation = Type.Interface([CoreMultiNamed], {
  attack: Type.Optional(Type.Number()),
  colors: Type.Array(CoreColor),
  defense: Type.Optional(Type.Number()),
  owner: Type.Optional(Type.String()),
  types: Type.Array(Type.String()),
  usage: Type.Optional(Type.String()),
});
export type CoreCardInformation = Type.Static<typeof CoreCardInformation>;
export const CoreCardData = Type.Interface([CoreCardPayload, CoreCardInformation], {
  object: Type.Optional(Type.String()),
});
export type CoreCardData = Type.Static<typeof CoreCardData>;
export const CoreCardOptions = Type.Intersect([
  Type.Partial(Type.Omit(CoreCardData, ["name", "type"])),
  CoreMultiNamed,
]);
export type CoreCardOptions = Type.Static<typeof CoreCardOptions>;
export const CoreCardOptionsValidator = Compile(CoreCardOptions);

export class CoreCard {
  attack?: number;
  colors: Set<CoreColor>;
  defense?: number;
  game: CoreGame;
  id: string;
  names: Set<string>;
  object?: string;
  owner?: string;
  type = CORE_CARD_TYPE;
  types: Set<string>;
  usage?: string;

  constructor(
    game: CoreGame,
    {
      attack,
      colors,
      defense,
      names,
      id = game.generateID(this.type, ...names),
      object,
      owner,
      types,
      usage,
    }: CoreCardOptions,
  ) {
    this.game = game;
    this.names = new Set(names);
    this.id = id;
    if (isNumber(attack)) this.attack = attack;
    this.colors = new Set(colors);
    if (isNumber(defense)) this.defense = defense;
    if (isString(object)) this.object = object;
    if (isString(owner)) this.owner = owner;
    this.types = new Set(types);
    if (isString(usage)) this.usage = usage;
  }

  getObject(): CoreObject | undefined {
    return this.game.state.getObject(this.object);
  }

  getOwner(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.owner);
  }

  toJSON(): CoreCardData {
    const { attack, colors, defense, id, names, object, owner, type, types, usage } = this;
    const data: CoreCardData = {
      colors: colors.values().toArray(),
      id,
      names: names.values().toArray(),
      type,
      types: types.values().toArray(),
    };
    if (isNumber(attack)) data.attack = attack;
    if (isNumber(defense)) data.defense = defense;
    if (isString(object)) data.object = object;
    if (isString(owner)) data.owner = owner;
    if (isString(usage)) data.usage = usage;
    return data;
  }
}
