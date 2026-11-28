import { stubArray } from "lodash-es";
import { CoreCard } from "./card.ts";
import {
  CORE_DECK_ZONE,
  CORE_EXTRA_ZONE,
  CORE_HAND_ZONE,
  CORE_NORTH_CARDINAL,
} from "./constants/position.ts";
import { CoreDefinition, type CoreDefinitionOptions } from "./definition.ts";
import { CoreEvent, CoreEventOptionsValidator } from "./event.ts";
import initial from "./events/initial.json" with { type: "json" };
import round from "./events/round.json" with { type: "json" };
import transfer from "./events/transfer.json" with { type: "json" };
import { CoreTuple } from "./math.ts";
import { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import { type CoreDestination } from "./position.ts";
import {
  wrapResult,
  type CoreRawResponse,
  type CoreRunner,
  type CoreRunnerResult,
} from "./runner.ts";
import { CoreState, type CoreStateOptions } from "./state.ts";
import { isCoreObject, type CoreActor } from "./type.ts";

export interface CoreGameOptions {
  definition?: CoreDefinitionOptions;
  started?: boolean;
  state: CoreStateOptions;
  version?: bigint;
}

export class CoreGame implements CoreRunner {
  definition: CoreDefinition;
  started: boolean;
  state: CoreState;
  version: bigint;

  constructor({ definition, started, state, version }: CoreGameOptions) {
    this.definition = new CoreDefinition(definition);
    this.started = started ?? false;
    this.state = new CoreState(this, state);
    this.version = version ?? 0n;
  }

  draw(counts: Map<CoreActor, number>): CoreEvent | undefined {
    const destinations = new Map<CorePlayer, string[]>();

    for (const [actor, count] of counts) {
      if (count <= 0) continue;
      let player;

      if (isCoreObject(actor)) {
        if (!actor.isActiveCharacter()) continue;
        const controller = actor.getController();
        if (!controller) continue;
        player = controller;
      } else player = actor;

      const objects = destinations.getOrInsertComputed(player, stubArray);
      objects.unshift(...player.getTopDeck(count, objects));
    }

    if (!destinations.size) return;
    const allPlayers = new Map(this.state.getAllPlayers().map((id, index) => [id, index]));
    return this.transfer(
      destinations
        .entries()
        .toArray()
        .sort(([a], [b]) => (allPlayers.get(a) ?? Infinity) - (allPlayers.get(b) ?? Infinity))
        .map(([{ id }, objects]) => ({ objects, position: { zone: CORE_HAND_ZONE, player: id } })),
    );
  }

  initial(): CoreEvent {
    return this.state.run(new CoreEvent(this, CoreEventOptionsValidator.Parse(initial)));
  }

  next(rawResponse?: CoreRawResponse): CoreRunnerResult {
    if (!this.started) return wrapResult();
    const result = this.state.getCurrentEvent()?.next(rawResponse);
    if (!result) return wrapResult();
    this.version++;
    if (!result.done) return result;
    this.state.stack.pop();
    return wrapResult();
  }

  round(): CoreEvent {
    return this.state.run(new CoreEvent(this, CoreEventOptionsValidator.Parse(round)));
  }

  start(): this {
    if (this.started) return this;
    this.started = true;
    this.state.random.shuffle(this.state.order);

    for (const player of this.state.getAllPlayers()) {
      this.state.random.toShuffled(player.starting.deck).forEach((name, index) => {
        const options = this.definition.cards.get(name);
        if (options)
          player.transferIn(
            this.state.setObject(CoreObject.from(this.state.setCard(new CoreCard(this, options)))),
            index < player.starting.deck.length - 1 ? CORE_DECK_ZONE : CORE_HAND_ZONE,
          );
      });

      player.starting.extra.forEach((name, index) => {
        const options = this.definition.cards.get(name);
        if (!options) return;
        const object = this.state.setObject(
          CoreObject.from(this.state.setCard(new CoreCard(this, options))),
        );

        if (!player.starting.characters.includes(index)) {
          player.transferIn(object, CORE_EXTRA_ZONE);
          return;
        }

        if (this.state.dimensions === 2) {
          /** @todo */
        } else {
          this.state.transferInField(object, {
            coordinates: new CoreTuple(this.state.field.size).toString(),
            direction: CORE_NORTH_CARDINAL,
          });
          player.addCharacter(object);
        }
      });
    }

    this.initial();
    return this;
  }

  transfer(destinations: CoreDestination[], actor?: CoreActor): CoreEvent | undefined {
    if (destinations.length)
      return this.state
        .run(
          new CoreEvent(this, {
            ...CoreEventOptionsValidator.Parse(transfer),
            variables: { destinations },
          }),
        )
        .setActor(actor);
  }
}
