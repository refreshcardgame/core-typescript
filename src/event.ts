import { DoublyLinkedList, Stack } from "data-structure-typed";
import { capitalize, isBoolean, isNumber, isString, isUndefined, stubArray } from "lodash-es";
import type { OverrideProperties } from "type-fest";
import { Type } from "typebox";
import { Compile, Validator } from "typebox/schema";
import { type CoreActor } from "./actor.ts";
import {
  CORE_AFTER_EVENT_PHASE,
  CORE_BASIC_ACTIONS,
  CORE_BEFORE_EVENT_PHASE,
  CORE_EVENT_TYPE,
  CORE_MAIN_TIMING,
  CORE_REGISTER_EVENT_PHASE,
  CORE_RESOLVE_EVENT_PHASE,
  CORE_ROTATE_ACTION,
  CORE_SIMPLE_BASIC_ACTIONS,
  CORE_USE_ACTION,
  CoreAfterPhase,
  CoreBeforePhase,
  CoreEventType,
  CoreRegisterPhase,
  CoreResolvePhase,
} from "./constants/event.ts";
import type { CoreGame } from "./game.ts";
import { CoreInstruction, CoreInstructionOrLiteral, instructions } from "./instruction.ts";
import type { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import {
  CoreRequest,
  CoreResponse,
  createActionRequest,
  createObjectsRequest,
  validateResponse,
  wrapResult,
  type CoreRawResponse,
  type CoreRunner,
  type CoreRunnerResult,
} from "./runner.ts";
import {
  CoreNamed,
  CoreTypedIdentifiable,
  isCoreObject,
  isCorePlayer,
  isDefined,
  serialize,
} from "./type.ts";

export const CoreEventPayload = Type.Call(CoreTypedIdentifiable, [CoreEventType]);
export type CoreEventPayload = Type.Static<typeof CoreEventPayload>;
const CoreEventPhase = Type.Union([
  CoreAfterPhase,
  CoreBeforePhase,
  CoreRegisterPhase,
  CoreResolvePhase,
]);
type CoreEventPhase = Type.Static<typeof CoreEventPhase>;
export const CoreEventPriorityData = Type.Object({
  action: Type.Optional(Type.String()),
  actions: Type.Record(Type.String(), Type.Array(Type.String())),
  character: Type.Optional(Type.String()),
  passed: Type.Array(Type.String()),
  pointer: Type.Optional(Type.String()),
  step: Type.Number(),
  timings: Type.Array(Type.String()),
});
export type CoreEventPriorityData = Type.Static<typeof CoreEventPriorityData>;
export const CoreSubevent = Type.Object({
  instructions: Type.Array(CoreInstruction),
  result: Type.Optional(Type.Boolean()),
  step: Type.Number(),
});
export type CoreSubevent = Type.Static<typeof CoreSubevent>;
export const CoreEventData = Type.Interface([CoreEventPayload, CoreNamed], {
  after: Type.Array(CoreInstruction),
  aliases: Type.Array(Type.String()),
  character: Type.Optional(Type.String()),
  finished: Type.Boolean(),
  parent: Type.Optional(Type.String()),
  phase: CoreEventPhase,
  player: Type.Optional(Type.String()),
  priority: CoreEventPriorityData,
  register: Type.Array(CoreInstruction),
  request: Type.Optional(Type.Call(CoreRequest, [Type.Unknown()])),
  resolve: Type.Array(CoreInstruction),
  response: Type.Optional(Type.Call(CoreResponse, [Type.Unknown()])),
  result: Type.Optional(Type.Boolean()),
  step: Type.Number(),
  subevents: Type.Array(CoreSubevent),
  variables: Type.Record(Type.String(), Type.Unknown()),
});
export type CoreEventData = Type.Static<typeof CoreEventData>;
export type CoreEventPriority = OverrideProperties<
  CoreEventPriorityData,
  { actions: Map<string, string[]>; passed: Set<string>; timings: Set<string> }
>;
export const CoreEventOptions = Type.Interface(
  [
    Type.Partial(
      Type.Omit(CoreEventData, [
        "name",
        "priority",
        "type",
      ] as const satisfies (keyof CoreEventData)[]),
    ),
  ],
  { name: Type.String(), priority: Type.Optional(Type.Partial(CoreEventPriorityData)) },
);
export type CoreEventOptions = Type.Static<typeof CoreEventOptions>;
export const CoreEventOptionsValidator: Validator<typeof CoreEventOptions> =
  Compile(CoreEventOptions);
export const basicActions = [CORE_ROTATE_ACTION];

export class CoreEvent implements CoreRunner {
  after: CoreInstruction[];
  aliases: Set<string>;
  character?: string;
  game: CoreGame;
  finished: boolean;
  id: string;
  name: string;
  parent?: string;
  phase: CoreEventPhase;
  player?: string;
  priority: CoreEventPriority;
  register: CoreInstruction[];
  request?: CoreRequest;
  resolve: CoreInstruction[];
  response?: CoreResponse;
  result?: boolean;
  step: number;
  subevents: Stack<CoreSubevent, CoreSubevent>;
  type = CORE_EVENT_TYPE;
  variables: Map<string, unknown>;

  constructor(
    game: CoreGame,
    {
      after,
      aliases,
      character,
      finished,
      id,
      name,
      parent,
      phase,
      player,
      priority: {
        action,
        actions,
        character: priorityCharacter,
        passed,
        pointer,
        step: priorityStep,
        timings,
      } = {},
      register,
      request,
      resolve,
      response,
      result,
      step,
      subevents,
      variables,
    }: CoreEventOptions,
  ) {
    this.game = game;
    this.name = name;
    this.id = id ?? this.game.state.random.generateID(this.type, name);
    this.after = after ?? [];
    this.aliases = new Set(aliases);
    if (isString(character)) this.character = character;
    this.finished = finished ?? false;
    if (isString(parent)) this.parent = parent;
    this.phase = phase ?? CORE_REGISTER_EVENT_PHASE;
    if (isString(player)) this.player = player;
    this.priority = {
      actions: new Map(Object.entries(actions ?? {})),
      passed: new Set(passed),
      step: priorityStep ?? 0,
      timings: new Set(timings),
    };
    if (isString(action)) this.priority.action = action;
    if (isString(priorityCharacter)) this.priority.character = priorityCharacter;
    if (isString(pointer)) this.priority.pointer = pointer;
    this.register = register ?? [];
    if (request) this.request = request;
    this.resolve = resolve ?? [];
    if (response) this.response = response;
    if (isBoolean(result)) this.result = result;
    this.step = step ?? 0;
    this.subevents = new Stack(subevents);
    this.variables = new Map(Object.entries(variables ?? {}).map(([key, value]) => [key, value]));
  }

  canTrigger(effect?: string): boolean {
    const definition = this.game.definition.getEffectDefinition(effect);
    return isDefined(definition) && Boolean(this.evaluate(definition.trigger));
  }

  clearPriority(result: boolean): CoreRunnerResult {
    delete this.priority.action;
    this.priority.actions.clear();
    delete this.priority.character;
    this.priority.passed.clear();
    delete this.priority.pointer;
    this.priority.step = 0;
    this.priority.timings.clear();
    return wrapResult(result);
  }

  evaluate(instruction?: CoreInstructionOrLiteral): unknown {
    if (isDefined(instruction))
      return isString(instruction) || isNumber(instruction) || isBoolean(instruction)
        ? instruction
        : instructions[instruction.type]?.(this, instruction as never);
  }

  getCharacter(): CoreObject | undefined {
    return this.game.state.getObject(this.character);
  }

  getParent(): CoreEvent | undefined {
    return this.game.state.getEvent(this.parent);
  }

  getPlayer(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.player);
  }

  getPriorityPointer(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.priority.pointer);
  }

  getResult(): boolean | undefined {
    return (this.subevents.peek() ?? this).result;
  }

  getStep(): number {
    return (this.subevents.peek() ?? this).step;
  }

  getVariable(name: string): unknown {
    return this.game.state.parse(this.variables.get(name));
  }

  next(rawResponse?: CoreRawResponse): CoreRunnerResult {
    if (this.finished) return wrapResult(this.result ?? true);
    const response = validateResponse(this.request, rawResponse);
    if (!response) return wrapResult(this.request);
    delete this.request;
    this.response = response;
    return this[`next${capitalize(this.phase)}`]();
  }

  nextAfter(): CoreRunnerResult {
    const timings = this.aliases
      .values()
      .map((alias) => `${CORE_AFTER_EVENT_PHASE}${capitalize(alias)}`)
      .toArray();
    timings.push(`${CORE_AFTER_EVENT_PHASE}${capitalize(this.name)}`);
    const result = this.trigger(timings);
    if (!result.done) return result;
    this.finished = true;
    return wrapResult(this.result ?? true);
  }

  nextBefore(): CoreRunnerResult {
    const timings = this.aliases
      .values()
      .map((alias) => `${CORE_BEFORE_EVENT_PHASE}${capitalize(alias)}`)
      .toArray();
    timings.push(`${CORE_BEFORE_EVENT_PHASE}${capitalize(this.name)}`);
    const result = this.trigger(timings);
    if (!result.done) return result;
    this.phase = CORE_RESOLVE_EVENT_PHASE;
    this.step = 0;
    return wrapResult();
  }

  nextRegister(): CoreRunnerResult {
    if (this.subevents.size) return this.nextSubevent();
    const instruction = this.register[this.step];

    if (!instruction) {
      this.phase = CORE_BEFORE_EVENT_PHASE;
      this.step = 0;
      return wrapResult();
    }

    this.step++;
    this.evaluate(instruction);

    if (this.result) {
      this.phase = CORE_BEFORE_EVENT_PHASE;
      delete this.result;
      this.step = 0;
      return wrapResult();
    }

    if (isBoolean(this.result)) {
      this.finished = true;
      return wrapResult(false);
    }

    return wrapResult(this.request);
  }

  nextResolve(): CoreRunnerResult {
    if (this.priority.timings.size) {
      const result = this.trigger(this.priority.timings.values().toArray());
      if (!result.done) return result;
    }

    if (this.subevents.size) return this.nextSubevent();
    const instruction = this.resolve[this.step];

    if (!instruction) {
      this.phase = CORE_AFTER_EVENT_PHASE;
      this.result = true;
      this.step = 0;
      return wrapResult();
    }

    this.step++;
    this.evaluate(instruction);

    if (isBoolean(this.result)) {
      this.phase = CORE_AFTER_EVENT_PHASE;
      this.step = 0;
      return wrapResult();
    }

    return wrapResult(this.request);
  }

  nextSubevent(): CoreRunnerResult {
    const subevent = this.subevents.peek();
    if (!subevent) return wrapResult();
    const instruction = subevent.instructions[subevent.step];

    if (!instruction) {
      this.subevents.pop();
      return wrapResult();
    }

    subevent.step++;
    this.evaluate(instruction);

    if (isBoolean(subevent.result)) {
      this.subevents.pop();
      return wrapResult();
    }

    return wrapResult(this.request);
  }

  passPriority(pointer: CorePlayer, action?: boolean): CoreRunnerResult {
    let next;

    if (action) {
      this.priority.passed.clear();
      next = pointer.getNext();
    } else {
      this.priority.passed.add(pointer.id);
      next = this.game.state.getAllPlayers(pointer).find(({ id }) => !this.priority.passed.has(id));
    }

    if (!next) return this.clearPriority(true);
    this.priority.pointer = next.id;
    this.priority.step = 0;
    return wrapResult();
  }

  runSubevent(instructions?: CoreInstruction[]): this {
    if (instructions?.length) this.subevents.push({ instructions, step: 0 });
    return this;
  }

  setActor(actor?: CoreActor): this {
    if (isCoreObject(actor)) {
      this.character = actor.id;
      if (isString(actor.controller)) this.player = actor.controller;
    } else if (isCorePlayer(actor)) {
      delete this.character;
      this.player = actor.id;
    }

    return this;
  }

  setResult(result: boolean): this {
    (this.subevents.peek() ?? this).result = result;
    return this;
  }

  setStep(step: number): this {
    (this.subevents.peek() ?? this).step = step;
    return this;
  }

  setVariable(name: string, value?: unknown): unknown {
    if (isUndefined(value)) this.variables.delete(name);
    else this.variables.set(name, serialize(value));
    return value;
  }

  toJSON(): CoreEventData {
    const {
      after,
      aliases,
      character,
      finished,
      id,
      name,
      parent,
      phase,
      player,
      priority: {
        action,
        actions,
        character: priorityCharacter,
        passed,
        pointer,
        step: priorityStep,
        timings,
      },
      register,
      request,
      resolve,
      response,
      result,
      step,
      subevents,
      type,
      variables,
    } = this;
    const data: CoreEventData = {
      after: structuredClone(after),
      aliases: aliases.values().toArray(),
      finished,
      id,
      name,
      phase,
      priority: {
        actions: Object.fromEntries(actions.entries().map(([key, value]) => [key, value.slice()])),
        passed: passed.values().toArray(),
        step: priorityStep,
        timings: timings.values().toArray(),
      },
      register: structuredClone(register),
      resolve: structuredClone(resolve),
      step,
      type,
      subevents: subevents.toArray(),
      variables: Object.fromEntries(variables.entries().map(([key, value]) => [key, value])),
    };
    if (isString(character)) data.character = character;
    if (isString(parent)) data.parent = parent;
    if (isString(player)) data.player = player;
    if (isString(action)) data.priority.action = action;
    if (isString(priorityCharacter)) data.priority.character = priorityCharacter;
    if (isString(pointer)) data.priority.pointer = pointer;
    if (request) data.request = structuredClone(request);
    if (isBoolean(result)) data.result = result;
    if (response) data.response = structuredClone(response);
    return data;
  }

  trigger(timings: string[]): CoreRunnerResult {
    if (!this.priority.pointer) {
      const first = this.game.state.getTurnPointer() ?? this.game.state.getStartingPointer();
      if (!first) return wrapResult(false);
      this.priority.pointer = first.id;
    }

    const pointer = this.game.state.getPlayer(this.priority.pointer);
    if (!pointer) return this.clearPriority(false);
    this.priority.timings.clear();

    for (const timing of timings) {
      this.priority.timings.add(timing);
    }

    const character = this.game.state.getObject(this.priority.character);

    switch (this.priority.step) {
      case 0:
        this.priority.step++;
        return wrapResult(
          (this.request = createObjectsRequest(pointer, pointer.getAllCharacters(), 1, 0)),
        );

      case 1: {
        const id = this.response?.[this.priority.pointer]?.objects?.[0];

        if (isString(id)) {
          this.priority.character = id;
          /** @todo */
          const available = new DoublyLinkedList<string, string>();
          const main = this.priority.timings.has(CORE_MAIN_TIMING);
          if (main)
            available.pushMany(
              this.game.state.dimensions > 1 ? CORE_BASIC_ACTIONS : CORE_SIMPLE_BASIC_ACTIONS,
            );

          for (const action of this.priority.actions.getOrInsertComputed(id, stubArray)) {
            available.delete(action);
          }

          if (!main) available.push(CORE_USE_ACTION);
          this.priority.step++;
          return wrapResult((this.request = createActionRequest(pointer, available.toArray())));
        }

        return this.passPriority(pointer);
      }

      case 2:
        if (character) {
          const action = this.response?.[this.priority.pointer]?.action?.[0];

          if (isString(action))
            /** @todo */
            switch (action) {
              case CORE_USE_ACTION: {
                this.priority.actions
                  .getOrInsertComputed(character.id, stubArray)
                  .push((this.priority.action = action));
                const usable = pointer.getHand(({ usage }) => this.canTrigger(usage));

                if (usable.length) {
                  this.priority.step++;
                  return wrapResult((this.request = createObjectsRequest(pointer, usable, 1, 0)));
                }
              }
            }
        }

        return this.passPriority(pointer);

      case 3:
        if (character)
          /** @todo */
          switch (this.priority.action) {
            case CORE_USE_ACTION: {
              const object = this.game.state.getObject(
                this.response?.[this.priority.pointer]?.objects?.find(isString),
              );
              if (!object) break;
              character.use(object);
              return this.passPriority(pointer, true);
            }
          }

        return this.passPriority(pointer);
    }

    return wrapResult();
  }
}
