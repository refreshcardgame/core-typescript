import type { CoreCardOptions } from "./card.ts";
import basicCharacter from "./cards/basic-character.json" with { type: "json" };
import type { CoreEffectOptions } from "./effect.ts";

export interface CoreDefinitionOptions {
  cards?: Record<string, CoreCardOptions>;
  effects?: Record<string, CoreEffectOptions>;
}

export class CoreDefinition {
  cards: Map<string, CoreCardOptions>;
  effects: Map<string, CoreEffectOptions>;

  constructor({ cards, effects }: CoreDefinitionOptions = {}) {
    this.cards = new Map(Object.entries(cards ?? {}));
    this.effects = new Map(Object.entries(effects ?? {}));
    this.defineCard(basicCharacter);
  }

  defineCard(options: CoreCardOptions): CoreCardOptions {
    this.cards.set(options.name, options);
    return options;
  }

  defineEffect(options: CoreEffectOptions): CoreEffectOptions {
    this.effects.set(options.name, options);
    return options;
  }
}
