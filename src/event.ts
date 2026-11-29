import { DoublyLinkedList, Stack } from "data-structure-typed";
import {
  capitalize,
  isBoolean,
  isNumber,
  isObject,
  isString,
  isUndefined,
  stubArray,
} from "lodash-es";
import type { OverrideProperties } from "type-fest";
import { Type } from "typebox";
import { Compile, Validator } from "typebox/schema";
import { isActor, type CoreActor } from "./actor.ts";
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
import {
  CORE_DELETE_INSTRUCTION_TYPE,
  CORE_VARIABLE_INSTRUCTION_TYPE,
} from "./constants/instruction.ts";
import { CORE_BUFFER_ZONE } from "./constants/position.ts";
import type { CoreGame } from "./game.ts";
import { CoreTypedIdentifiable } from "./identifiable.ts";
import {
  CoreInstruction,
  CoreInstructionOrLiteral,
  isInstruction,
  type CoreInstructionHandlers,
  type CoreInternalHandlers,
} from "./instruction.ts";
import type { CoreObject } from "./object.ts";
import type { CorePlayer } from "./player.ts";
import { isDestination } from "./position.ts";
import {
  CoreRequest,
  CoreRequestForm,
  CoreResponse,
  createActionRequest,
  createObjectsRequest,
  validateResponse,
  wrapResult,
  type CoreRawResponse,
  type CoreRunner,
  type CoreRunnerResult,
} from "./runner.ts";
import { CoreNamed, isCoreObject, isCorePlayer, isDefined, serialize } from "./type.ts";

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

const internals: CoreInternalHandlers = {
  /** @todo */
  effect: (event) => {
    const character = event.getCharacter();
    if (!character) return false;
    const name = event.getVariable("effect");
    if (!isString(name)) return false;
    const effect = event.game.definition.getEffectDefinition(name);
    if (!effect) return false;

    switch (event.phase) {
      case CORE_REGISTER_EVENT_PHASE:
        switch (event.step) {
          case 0: {
            const id = event.getVariable("object");
            if (!isString(id)) break;
            const object = event.game.state.getObject(id);
            if (object) character.stage([object]);
            break;
          }

          case 1:
            event.runSubevent(effect.input);
            break;
        }

        break;

      case CORE_RESOLVE_EVENT_PHASE:
        if (event.getParent()?.evaluate(effect.condition)) event.runSubevent(effect.output);
        break;
    }
  },
  transfer: (event) => {
    const destinations = event.getVariable("destinations");
    if (!Array.isArray(destinations)) return 0;
    let count = 0;
    const staged: CoreObject[] = [];

    for (const { objects, position, index } of destinations.filter(isDestination)) {
      const transfering = event.game.state.getObjects(objects);
      count += event.game.state.transfer(transfering, position, index);
      if (position.zone === CORE_BUFFER_ZONE) staged.push(...transfering);
    }

    /** @todo */
    if (staged.length) {
      event.setVariable("staged", staged);
      event.after.push({
        type: CORE_DELETE_INSTRUCTION_TYPE,
        objects: { type: CORE_VARIABLE_INSTRUCTION_TYPE, name: "staged" },
      });
    }

    return count;
  },
};
const instructions: CoreInstructionHandlers = {
  add: (event, { left, right }) => Number(event.evaluate(left)) + Number(event.evaluate(right)),
  and: (event, { left, right }) => event.evaluate(left) && event.evaluate(right),
  character: (event) => event.getCharacter(),
  delete: (event, { objects }) => {
    const evaluated = event.evaluate(objects);
    if (Array.isArray(evaluated)) return event.game.deleteObjects(evaluated.filter(isCoreObject));
  },
  draw: (event, instruction) => {
    if ("actor" in instruction) {
      const evaluatedActor = event.evaluate(instruction.actor);
      return (
        isActor(evaluatedActor) && evaluatedActor.draw(Number(event.evaluate(instruction.count)))
      );
    }

    const evaluatedActors = event.evaluate(instruction.actors);
    if (!Array.isArray(evaluatedActors)) return;

    if (isUndefined(instruction.each)) {
      const count = Number(event.evaluate(instruction.count));
      return event.game.draw(
        new Map(evaluatedActors.filter(isActor).map((actor) => [actor, count])),
      );
    }

    const name = String(event.evaluate(instruction.each));
    const counts = new Map<CoreActor, number>();
    const previous = event.getVariable(name);

    for (const actor of evaluatedActors.filter(isActor)) {
      event.setVariable(name, actor);
      counts.set(actor, Number(event.evaluate(instruction.count)));
    }

    event.setVariable(name, previous);
    return event.game.draw(counts);
  },
  equal: (event, { left, right }) => event.evaluate(left) === event.evaluate(right),
  flatMap: (event, { each, of, to }) => {
    const array = event.evaluate(of);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each));
    const previous = event.getVariable(name);
    const result = array.flatMap((value) => {
      event.setVariable(name, value);
      return event.evaluate(to);
    });
    event.setVariable(name, previous);
    return result;
  },
  for: (event, { each, of, do: doInstruction }) => {
    const array = event.evaluate(of);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each));
    const previous = event.getVariable(name);

    for (const value of array) {
      event.setVariable(name, value);
      if (doInstruction) event.evaluate(doInstruction);
    }

    event.setVariable(name, previous);
  },
  get: (event, { property, from }) => {
    const evaluatedFrom = event.evaluate(from);
    if (!isObject(evaluatedFrom)) return;
    const evaluatedProperty = event.evaluate(property);
    if (
      (isString(evaluatedProperty) || isNumber(evaluatedProperty)) &&
      evaluatedProperty in evaluatedFrom
    )
      return event.game.state.parse(Reflect.get(evaluatedFrom, evaluatedProperty));
  },
  goto: (event, { target }) => {
    event.setStep(Number(event.evaluate(target)));
  },
  greater: (event, { left, right }) => Number(event.evaluate(left)) > Number(event.evaluate(right)),
  if: (event, { condition, then: thenInstruction, else: elseInstruction }) => {
    if (event.evaluate(condition)) return event.evaluate(thenInstruction);
    if (isDefined(elseInstruction)) return event.evaluate(elseInstruction);
  },
  internal: (event, { name }) => internals[name]?.(event),
  less: (event, { left, right }) => Number(event.evaluate(left)) < Number(event.evaluate(right)),
  map: (event, { each, of, to }) => {
    const array = event.evaluate(of);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each));
    const previous = event.getVariable(name);
    const result = array.map((value) => {
      event.setVariable(name, value);
      return event.evaluate(to);
    });
    event.setVariable(name, previous);
    return result;
  },
  multiply: (event, { left, right }) =>
    Number(event.evaluate(left)) * Number(event.evaluate(right)),
  not: (event, { value }) => !event.evaluate(value),
  notEqual: (event, { left, right }) => event.evaluate(left) !== event.evaluate(right),
  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  or: (event, { left, right }) => event.evaluate(left) || event.evaluate(right),
  phase: (event, { name, player }) => {
    const evaluated = event.evaluate(player);
    if (isCorePlayer(evaluated)) return evaluated[`${name}Phase`]();
  },
  player: (event, { index }) =>
    isUndefined(index)
      ? event.getPlayer()
      : event.game.state.getPlayer(Number(event.evaluate(index))),
  players: ({ game: { state } }) => state.getAllPlayers(),
  request: (event, { request }) => {
    const evaluatedRequest: CoreRequest = {};

    for (const [player, form] of Object.entries(request)) {
      const requestForm: CoreRequestForm = (evaluatedRequest[player] = {});

      for (const [key, field] of Object.entries(form)) {
        requestForm[key] = {
          ...field,
          options: field.options.map((option) => serialize(event.evaluate(option))),
        };
      }
    }

    event.request = evaluatedRequest;
  },
  response: (event, { field, index, player }) => {
    const evaluated = event.evaluate(player);
    return event.response?.[isCorePlayer(evaluated) ? evaluated.id : String(evaluated)]?.[
      String(event.evaluate(field))
    ]?.[Number(event.evaluate(index))];
  },
  return: (event, { value }) => {
    event.setResult(isUndefined(value) || Boolean(event.evaluate(value)));
  },
  round: ({ game }) => game.round(),
  sequence: (event, { instructions }) =>
    instructions.reduce<unknown>((_, instruction) => event.evaluate(instruction), void 0),
  subevent: (event, { instructions }) => {
    const evaluated = event.evaluate(instructions);
    if (Array.isArray(evaluated)) event.runSubevent(evaluated.filter(isInstruction));
  },
  timing: (event, { name }) => {
    const evaluated = event.evaluate(name);
    return isString(evaluated) && event.priority.timings.has(evaluated);
  },
  transfer: (event, { destinations }) => {
    const evaluated = event.evaluate(destinations);
    if (Array.isArray(evaluated)) return event.game.transfer(evaluated.filter(isDestination));
  },
  trigger: (event, { timings }) => {
    if (event.phase === CORE_RESOLVE_EVENT_PHASE)
      return event.trigger(timings.map((instruction) => String(event.evaluate(instruction))));
  },
  turn: (event, { player }) => {
    const evaluated = event.evaluate(player);
    if (isCorePlayer(evaluated)) return evaluated.turn();
  },
  variable: (event, { name, set }) =>
    isUndefined(set)
      ? event.getVariable(String(event.evaluate(name)))
      : event.setVariable(String(event.evaluate(name)), event.evaluate(set)),
  while: (event, { condition, do: doInstruction }) => {
    while (event.evaluate(condition)) {
      if (doInstruction) event.evaluate(doInstruction);
    }
  },
};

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
    return !!definition && Boolean(this.evaluate(definition.trigger));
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

  passPriority(pointer: CorePlayer): CoreRunnerResult {
    this.priority.passed.add(pointer.id);
    if (this.game.state.getAllPlayers().every(({ id }) => this.priority.passed.has(id)))
      return this.clearPriority(true);
    this.priority.pointer = pointer.getNext().id;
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
              if (object) character.use(object);
            }
          }

        return this.passPriority(pointer);
    }

    return wrapResult();
  }
}
