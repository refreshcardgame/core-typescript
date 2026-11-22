import { DoublyLinkedList, Stack } from "data-structure-typed";
import { capitalize, isObject } from "lodash-es";
import type { OverrideProperties } from "type-fest";
import { Type } from "typebox";
import { Compile, Validator } from "typebox/schema";
import {
  CORE_AFTER_EVENT_PHASE,
  CORE_BASIC_ACTIONS,
  CORE_BEFORE_EVENT_PHASE,
  CORE_EVENT_TYPE,
  CORE_REGISTER_EVENT_PHASE,
  CORE_RESOLVE_EVENT_PHASE,
  CORE_ROTATE_ACTION,
  CORE_SIMPLE_BASIC_ACTIONS,
  CORE_SKILL_EFFECT_TYPE,
  CORE_USAGE_EFFECT_TYPE,
  CoreAfterPhase,
  CoreBeforePhase,
  CoreEventType,
  CoreRegisterPhase,
  CoreResolvePhase,
} from "./constants/event.ts";
import type { CoreGame } from "./game.ts";
import {
  CoreInstruction,
  CoreInstructionOrLiteral,
  isInstruction,
  type CoreInstructionHandlers,
  type CoreInternalHandlers,
} from "./instruction.ts";
import { toRotated } from "./iterator.ts";
import { CoreTypedPayload } from "./payload.ts";
import type { CorePlayer } from "./player.ts";
import { isDestination } from "./position.ts";
import {
  CoreRequest,
  CoreRequestForm,
  validateResponse,
  wrapResult,
  type CoreRawResponse,
  type CoreResponse,
  type CoreResponseForm,
  type CoreRunner,
  type CoreRunnerResult,
} from "./runner.ts";
import {
  CoreNamed,
  isCoreActor,
  isCoreObject,
  isCorePlayer,
  serialize,
  type CoreActor,
} from "./type.ts";

export const CoreEventPayload = Type.Call(CoreTypedPayload, [CoreEventType]);
export type CoreEventPayload = Type.Static<typeof CoreEventPayload>;
const CoreEventPhase = Type.Union([
  CoreAfterPhase,
  CoreBeforePhase,
  CoreRegisterPhase,
  CoreResolvePhase,
]);
type CoreEventPhase = Type.Static<typeof CoreEventPhase>;
export const CoreEventPriorityData = Type.Object({
  actions: Type.Array(Type.String()),
  passed: Type.Array(Type.String()),
  pointer: Type.Optional(Type.String()),
  step: Type.Number(),
});
export type CoreEventPriorityData = Type.Static<typeof CoreEventPriorityData>;
export const CoreSubevent = Type.Object({
  instructions: Type.Array(CoreInstruction),
  result: Type.Optional(Type.Boolean()),
  step: Type.Number(),
});
export type CoreSubevent = Type.Static<typeof CoreSubevent>;
export const CoreEventData = Type.Interface([CoreEventPayload, CoreNamed], {
  aliases: Type.Array(Type.String()),
  character: Type.Optional(Type.String()),
  finished: Type.Boolean(),
  parent: Type.Optional(Type.String()),
  phase: CoreEventPhase,
  player: Type.Optional(Type.String()),
  priority: CoreEventPriorityData,
  register: Type.Array(CoreInstruction),
  request: Type.Optional(CoreRequest),
  resolve: Type.Array(CoreInstruction),
  result: Type.Optional(Type.Boolean()),
  step: Type.Number(),
  subevents: Type.Array(CoreSubevent),
  timings: Type.Array(Type.String()),
  variables: Type.Record(Type.String(), Type.Unknown()),
});
export type CoreEventData = Type.Static<typeof CoreEventData>;
export type CoreEventPriority = OverrideProperties<CoreEventPriorityData, { passed: Set<string> }>;
export const CoreEventOptions = Type.Intersect([
  Type.Partial(
    Type.Interface([Type.Omit(CoreEventData, ["name", "priority", "type"])], {
      priority: Type.Partial(CoreEventPriorityData),
    }),
  ),
  CoreNamed,
]);
export type CoreEventOptions = Type.Static<typeof CoreEventOptions>;
export const CoreEventOptionsValidator: Validator<typeof CoreEventOptions> =
  Compile(CoreEventOptions);
export const basicActions = [CORE_ROTATE_ACTION];

const internals: CoreInternalHandlers = {
  output: (event) => {
    const object = event.getVariable("object");
    if (!isCoreObject(object)) return false;
    const type = event.getVariable("type");

    switch (type) {
      case CORE_SKILL_EFFECT_TYPE:
        // Handle skill effect type
        break;

      case CORE_USAGE_EFFECT_TYPE: {
        const output = event.game.definition.getEffectDefinition(object.usage)?.output;
        if (output) event.runSubevent(output);
        break;
      }
    }
  },
  transfer: (event) => {
    const destinations = event.getVariable("destinations");
    if (!Array.isArray(destinations)) return 0;
    let count = 0;

    for (const { objects, position, index } of destinations.filter(isDestination)) {
      count += event.game.state.transfer(event.game.state.getObjects(objects), position, index);
    }

    return count;
  },
};
const instructions: CoreInstructionHandlers = {
  add: (event, { left, right }, response) =>
    Number(event.evaluate(left, response)) + Number(event.evaluate(right, response)),
  and: (event, { left, right }, response) =>
    event.evaluate(left, response) && event.evaluate(right, response),
  draw: (event, instruction, response) => {
    if ("actor" in instruction) {
      const evaluatedActor = event.evaluate(instruction.actor, response);
      return (
        isCoreActor(evaluatedActor) &&
        evaluatedActor.draw(Number(event.evaluate(instruction.count, response)))
      );
    }

    const evaluatedActors = event.evaluate(instruction.actors, response);
    if (!Array.isArray(evaluatedActors)) return;

    if (typeof instruction.each === "undefined") {
      const count = Number(event.evaluate(instruction.count, response));
      return event.game.draw(
        new Map(evaluatedActors.filter(isCoreActor).map((actor) => [actor, count])),
      );
    }

    const name = String(event.evaluate(instruction.each, response));
    const counts = new Map<CoreActor, number>();
    const previous = event.getVariable(name);

    for (const actor of evaluatedActors.filter(isCoreActor)) {
      event.setVariable(name, actor);
      counts.set(actor, Number(event.evaluate(instruction.count, response)));
    }

    event.setVariable(name, previous);
    return event.game.draw(counts);
  },
  equal: (event, { left, right }, response) =>
    event.evaluate(left, response) === event.evaluate(right, response),
  flatMap: (event, { each, of, to }, response) => {
    const array = event.evaluate(of, response);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each, response));
    const previous = event.getVariable(name);
    const result = array.flatMap((value) => {
      event.setVariable(name, value);
      return event.evaluate(to, response);
    });
    event.setVariable(name, previous);
    return result;
  },
  for: (event, { each, of, do: doInstruction }, response) => {
    const array = event.evaluate(of, response);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each, response));
    const previous = event.getVariable(name);

    for (const value of array) {
      event.setVariable(name, value);
      if (doInstruction) event.evaluate(doInstruction, response);
    }

    event.setVariable(name, previous);
  },
  get: (event, { property, from }, response) => {
    const evaluatedFrom = event.evaluate(from, response);
    if (!isObject(evaluatedFrom)) return;
    const evaluatedProperty = event.evaluate(property, response);
    if (
      (typeof evaluatedProperty === "string" || typeof evaluatedProperty === "number") &&
      evaluatedProperty in evaluatedFrom
    )
      return event.game.state.parse(Reflect.get(evaluatedFrom, evaluatedProperty));
  },
  goto: (event, { target }, response) => {
    event.setStep(Number(event.evaluate(target, response)));
  },
  greater: (event, { left, right }, response) =>
    Number(event.evaluate(left, response)) > Number(event.evaluate(right, response)),
  if: (event, { condition, then: thenInstruction, else: elseInstruction }, response) => {
    if (event.evaluate(condition, response)) return event.evaluate(thenInstruction, response);
    if (typeof elseInstruction !== "undefined") return event.evaluate(elseInstruction, response);
  },
  internal: (event, { name }, response) => internals[name]?.(event, response),
  less: (event, { left, right }, response) =>
    Number(event.evaluate(left, response)) < Number(event.evaluate(right, response)),
  map: (event, { each, of, to }, response) => {
    const array = event.evaluate(of, response);
    if (!Array.isArray(array)) return;
    const name = String(event.evaluate(each, response));
    const previous = event.getVariable(name);
    const result = array.map((value) => {
      event.setVariable(name, value);
      return event.evaluate(to, response);
    });
    event.setVariable(name, previous);
    return result;
  },
  multiply: (event, { left, right }, response) =>
    Number(event.evaluate(left, response)) * Number(event.evaluate(right, response)),
  not: (event, { value }, response) => !event.evaluate(value, response),
  notEqual: (event, { left, right }, response) =>
    event.evaluate(left, response) !== event.evaluate(right, response),
  or: (event, { left, right }, response) =>
    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
    event.evaluate(left, response) || event.evaluate(right, response),
  phase: (event, { name, player }, response) => {
    const evaluated = event.evaluate(player, response);
    if (isCorePlayer(evaluated)) return evaluated[`${name}Phase`]();
  },
  player: (event, { index }, response) =>
    typeof index === "undefined"
      ? event.getPlayer()
      : event.game.state.getPlayer(Number(event.evaluate(index, response))),
  players: ({ game: { state } }) => state.getAllPlayers(),
  request: (event, { request }, response) => {
    const evaluatedRequest: CoreRequest = {};

    for (const [player, form] of Object.entries(request)) {
      const requestForm: CoreRequestForm = (evaluatedRequest[player] = {});

      for (const [key, field] of Object.entries(form)) {
        requestForm[key] = {
          ...field,
          options: field.options.map((option) => serialize(event.evaluate(option, response))),
        };
      }
    }

    event.request = evaluatedRequest;
  },
  response: (event, { field, index, player }, response) => {
    const evaluated = event.evaluate(player, response);
    return response?.[isCorePlayer(evaluated) ? evaluated.id : String(evaluated)]?.[
      String(event.evaluate(field, response))
    ]?.[Number(event.evaluate(index, response))];
  },
  return: (event, { value }, response) => {
    event.setResult(typeof value === "undefined" ? true : Boolean(event.evaluate(value, response)));
  },
  round: ({ game }) => game.round(),
  sequence: (event, { instructions }, response) =>
    instructions.reduce<unknown>((_, instruction) => event.evaluate(instruction, response), void 0),
  subevent: (event, { instructions }, response) => {
    const evaluated = event.evaluate(instructions, response);
    if (Array.isArray(evaluated)) event.runSubevent(evaluated.filter(isInstruction));
  },
  timing: (event, { name }, response) => {
    const evaluated = event.evaluate(name, response);
    return typeof evaluated === "string" && event.timings.includes(evaluated);
  },
  transfer: (event, { destinations }, response) => {
    const evaluated = event.evaluate(destinations, response);
    if (Array.isArray(evaluated)) return event.game.transfer(evaluated.filter(isDestination));
  },
  trigger: (event, { timings }, response) => {
    if (event.phase === CORE_RESOLVE_EVENT_PHASE)
      return event.trigger(
        timings.map((instruction) => String(event.evaluate(instruction, response))),
        response ?? {},
      );
  },
  turn: (event, { player }, response) => {
    const evaluated = event.evaluate(player, response);
    if (isCorePlayer(evaluated)) return evaluated.turn();
  },
  variable: (event, { name, set }, response) =>
    typeof set === "undefined"
      ? event.getVariable(String(event.evaluate(name, response)))
      : event.setVariable(String(event.evaluate(name, response)), event.evaluate(set, response)),
  while: (event, { condition, do: doInstruction }, response) => {
    while (event.evaluate(condition, response)) {
      if (doInstruction) event.evaluate(doInstruction, response);
    }
  },
};

export class CoreEvent implements CoreRunner {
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
  result?: boolean;
  step: number;
  subevents: Stack<CoreSubevent, CoreSubevent>;
  timings: string[];
  type = CORE_EVENT_TYPE;
  variables: Map<string, unknown>;

  constructor(
    game: CoreGame,
    {
      aliases,
      character,
      finished,
      id,
      name,
      parent,
      phase,
      player,
      priority: { actions = [], passed, step: priorityStep, pointer } = {},
      register,
      resolve,
      result,
      step,
      subevents,
      timings,
      variables,
    }: CoreEventOptions,
  ) {
    this.game = game;
    this.name = name;
    this.id = id ?? this.game.state.random.generateID(this.type, name);
    this.aliases = new Set(aliases);
    if (typeof character === "string") this.character = character;
    this.finished = finished ?? false;
    if (typeof parent === "string") this.parent = parent;
    this.phase = phase ?? CORE_REGISTER_EVENT_PHASE;
    if (typeof player === "string") this.player = player;
    this.priority = { actions, passed: new Set(passed), step: priorityStep ?? 0 };
    if (typeof pointer === "string") this.priority.pointer = pointer;
    this.register = register ?? [];
    this.resolve = resolve ?? [];
    if (typeof result === "boolean") this.result = result;
    this.step = step ?? 0;
    this.subevents = new Stack(subevents);
    this.timings = timings ?? [];
    this.variables = new Map(Object.entries(variables ?? {}).map(([key, value]) => [key, value]));
  }

  evaluate(instruction: CoreInstructionOrLiteral, response?: CoreResponse): unknown {
    return typeof instruction === "string" ||
      typeof instruction === "number" ||
      typeof instruction === "boolean"
      ? instruction
      : instructions[instruction.type]?.(this, instruction as never, response);
  }

  getPlayer(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.player);
  }

  getPriorityPointer(): CorePlayer | undefined {
    return this.game.state.getPlayer(this.priority.pointer);
  }

  getResponse(rawResponse?: CoreRawResponse): CoreResponse {
    const response: CoreResponse = {};

    for (const [player, form] of Object.entries(this.request ?? {})) {
      const responseForm: CoreResponseForm = (response[player] = {});

      for (const [field, { options }] of Object.entries(form)) {
        responseForm[field] = (rawResponse?.[player]?.[field] ?? []).map((index) =>
          this.game.state.parse(options[index]),
        );
      }
    }

    return response;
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
    if (!validateResponse(this.request, rawResponse)) return wrapResult(this.request);
    const response = this.getResponse(rawResponse);
    delete this.request;
    return this[`next${capitalize(this.phase)}`](response);
  }

  nextAfter(response: CoreResponse): CoreRunnerResult {
    const timings = this.aliases
      .values()
      .map((alias) => `${CORE_AFTER_EVENT_PHASE}${capitalize(alias)}`)
      .toArray();
    timings.push(`${CORE_AFTER_EVENT_PHASE}${capitalize(this.name)}`);
    const result = this.trigger(timings, response);
    if (!result.done) return result;
    this.finished = true;
    return wrapResult(this.result ?? true);
  }

  nextBefore(response: CoreResponse): CoreRunnerResult {
    const timings = this.aliases
      .values()
      .map((alias) => `${CORE_BEFORE_EVENT_PHASE}${capitalize(alias)}`)
      .toArray();
    timings.push(`${CORE_BEFORE_EVENT_PHASE}${capitalize(this.name)}`);
    const result = this.trigger(timings, response);
    if (!result.done) return result;
    this.phase = CORE_RESOLVE_EVENT_PHASE;
    this.step = 0;
    return wrapResult();
  }

  nextRegister(response: CoreResponse): CoreRunnerResult {
    if (this.subevents.size) return this.nextSubevent(response);
    const instruction = this.register[this.step];

    if (!instruction) {
      this.phase = CORE_BEFORE_EVENT_PHASE;
      this.step = 0;
      return wrapResult();
    }

    this.step++;
    this.evaluate(instruction, response);

    if (this.result) {
      this.phase = CORE_BEFORE_EVENT_PHASE;
      delete this.result;
      this.step = 0;
      return wrapResult();
    }

    if (typeof this.result === "boolean") {
      this.finished = true;
      return wrapResult(false);
    }

    return wrapResult(this.request);
  }

  nextResolve(response: CoreResponse): CoreRunnerResult {
    if (this.timings.length) {
      const result = this.trigger(this.timings.slice(), response);
      if (!result.done) return result;
    }

    if (this.subevents.size) return this.nextSubevent(response);
    const instruction = this.resolve[this.step];

    if (!instruction) {
      this.phase = CORE_AFTER_EVENT_PHASE;
      this.result = true;
      this.step = 0;
      return wrapResult();
    }

    this.step++;
    this.evaluate(instruction, response);

    if (typeof this.result === "boolean") {
      this.phase = CORE_AFTER_EVENT_PHASE;
      this.step = 0;
      return wrapResult();
    }

    return wrapResult(this.request);
  }

  nextSubevent(response: CoreResponse): CoreRunnerResult {
    const subevent = this.subevents.peek();
    if (!subevent) return wrapResult();
    const instruction = subevent.instructions[subevent.step];

    if (!instruction) {
      this.subevents.pop();
      return wrapResult();
    }

    subevent.step++;
    this.evaluate(instruction, response);

    if (typeof subevent.result === "boolean") {
      this.subevents.pop();
      return wrapResult();
    }

    return wrapResult(this.request);
  }

  runSubevent(instructions: CoreInstruction[]): this {
    if (instructions.length) this.subevents.push({ instructions, step: 0 });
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
    if (typeof value === "undefined") this.variables.delete(name);
    else this.variables.set(name, serialize(value));
    return value;
  }

  toJSON(): CoreEventData {
    const {
      aliases,
      character,
      finished,
      id,
      name,
      parent,
      phase,
      player,
      priority: { actions, passed, pointer, step: priorityStep },
      register,
      request,
      resolve,
      result,
      step,
      subevents,
      timings,
      type,
      variables,
    } = this;
    const data: CoreEventData = {
      aliases: aliases.values().toArray(),
      finished,
      id,
      name,
      phase,
      priority: {
        actions: actions.slice(),
        passed: passed.values().toArray(),
        step: priorityStep,
      },
      register: structuredClone(register),
      resolve: structuredClone(resolve),
      step,
      timings: timings.slice(),
      type,
      subevents: subevents.toArray(),
      variables: Object.fromEntries(variables.entries().map(([key, value]) => [key, value])),
    };
    if (typeof character === "string") data.character = character;
    if (typeof parent === "string") data.parent = parent;
    if (typeof player === "string") data.player = player;
    if (typeof pointer === "string") data.priority.pointer = pointer;
    if (request) data.request = structuredClone(request);
    if (typeof result === "boolean") data.result = result;
    return data;
  }

  trigger(timings: string[], response: CoreResponse): CoreRunnerResult {
    if (!this.priority.pointer) {
      const firstPriorityPointer =
        this.game.state.getTurnPointer() ?? this.game.state.getStartingPointer();
      if (!firstPriorityPointer) return wrapResult(false);
      this.priority.pointer = firstPriorityPointer.id;
    }

    switch (this.priority.step) {
      case 0: {
        const nextPriorityPointer = toRotated(
          this.game.state.order,
          this.priority.passed.values().find(Boolean) ?? this.priority.pointer,
        ).find((player) => !this.priority.passed.has(player));

        if (!nextPriorityPointer) {
          delete this.priority.pointer;
          this.priority.passed.clear();
          this.timings.length = 0;
          return wrapResult(true);
        }

        this.priority.pointer = nextPriorityPointer;
        this.timings.length = 0;
        this.timings.push(...timings);
        /** @todo */
        const available = new DoublyLinkedList<string, string>(
          this.game.state.dimensions > 1 ? CORE_BASIC_ACTIONS : CORE_SIMPLE_BASIC_ACTIONS,
        );

        for (const action of this.priority.actions) {
          available.delete(action);
        }

        this.priority.step++;
        return wrapResult(this.request);
      }

      case 1: {
        /** @todo */
        this.priority.passed.add(this.priority.pointer);
        this.priority.step = 0;
        return this.trigger(timings, response);
      }
    }

    return wrapResult();
  }
}
