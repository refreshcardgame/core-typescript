import { isNumber, isObject, isString, isUndefined } from "lodash-es";
import { Type } from "typebox";
import { Check } from "typebox/value";
import { isActor, type CoreActor } from "./actor.ts";
import { CORE_REGISTER_EVENT_PHASE, CORE_RESOLVE_EVENT_PHASE } from "./constants/event.ts";
import {
  CORE_DELETE_INSTRUCTION_TYPE,
  CORE_VARIABLE_INSTRUCTION_TYPE,
  CoreAddInstructionType,
  CoreAndInstructionType,
  CoreCharacterInstructionType,
  CoreDeleteInstructionType,
  CoreDrawInstructionType,
  CoreEffectInternalName,
  CoreEndPhaseName,
  CoreEqualInstructionType,
  CoreFlatMapInstructionType,
  CoreForInstructionType,
  CoreGetInstructionType,
  CoreGotoInstructionType,
  CoreGreaterInstructionType,
  CoreIfInstructionType,
  CoreInitialInternalName,
  CoreInternalInstructionType,
  CoreLessInstructionType,
  CoreMainPhaseName,
  CoreMapInstructionType,
  CoreMultiplyInstructionType,
  CoreNotEqualInstructionType,
  CoreNotInstructionType,
  CoreOrInstructionType,
  CorePhaseInstructionType,
  CorePlayerInstructionType,
  CorePlayersInstructionType,
  CoreRequestInstructionType,
  CoreResponseInstructionType,
  CoreReturnInstructionType,
  CoreRoundInstructionType,
  CoreSequenceInstructionType,
  CoreStartPhaseName,
  CoreSubeventInstructionType,
  CoreTimingInstructionType,
  CoreTransferInstructionType,
  CoreTransferInternalName,
  CoreTriggerInstructionType,
  CoreTurnInstructionType,
  CoreVariableInstructionType,
  CoreWhileInstructionType,
} from "./constants/instruction.ts";
import { CORE_BUFFER_ZONE } from "./constants/position.ts";
import { CORE_OPTION_GENERIC } from "./constants/runner.ts";
import type { CoreEvent } from "./event.ts";
import type { CoreObject } from "./object.ts";
import { isDestination } from "./position.ts";
import { CoreGenericRequest, CoreRequest, CoreRequestForm } from "./runner.ts";
import { CoreTyped, isCoreObject, isCorePlayer, isDefined, serialize } from "./type.ts";

const CoreInternalName = Type.Union([
  CoreEffectInternalName,
  CoreInitialInternalName,
  CoreTransferInternalName,
]);
type CoreInternalName = Type.Static<typeof CoreInternalName>;
const CoreCyclicInstructionRef = Type.Ref("CoreCyclicInstruction");
const CoreCyclicInstructionOrLiteralRef = Type.Ref("CoreCyclicInstructionOrLiteral");
const CoreInstructionDefs = {
  CoreCyclicAddInstruction: Type.Interface([Type.Call(CoreTyped, [CoreAddInstructionType])], {
    left: CoreCyclicInstructionOrLiteralRef,
    right: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicAndInstruction: Type.Interface([Type.Call(CoreTyped, [CoreAndInstructionType])], {
    left: CoreCyclicInstructionOrLiteralRef,
    right: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicCharacterInstruction: Type.Call(CoreTyped, [CoreCharacterInstructionType]),
  CoreCyclicDeleteInstruction: Type.Interface([Type.Call(CoreTyped, [CoreDeleteInstructionType])], {
    objects: CoreCyclicInstructionRef,
  }),
  CoreCyclicSingleDrawInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreDrawInstructionType])],
    { actor: CoreCyclicInstructionRef, count: CoreCyclicInstructionOrLiteralRef },
  ),
  CoreCyclicMultipleDrawInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreDrawInstructionType])],
    {
      actors: CoreCyclicInstructionRef,
      each: Type.Optional(CoreCyclicInstructionOrLiteralRef),
      count: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicEqualInstruction: Type.Interface([Type.Call(CoreTyped, [CoreEqualInstructionType])], {
    left: CoreCyclicInstructionOrLiteralRef,
    right: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicFlatMapInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreFlatMapInstructionType])],
    {
      each: CoreCyclicInstructionOrLiteralRef,
      of: CoreCyclicInstructionRef,
      to: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicForInstruction: Type.Interface([Type.Call(CoreTyped, [CoreForInstructionType])], {
    each: CoreCyclicInstructionOrLiteralRef,
    of: CoreCyclicInstructionRef,
    do: CoreCyclicInstructionRef,
  }),
  CoreCyclicGetInstruction: Type.Interface([Type.Call(CoreTyped, [CoreGetInstructionType])], {
    property: CoreCyclicInstructionOrLiteralRef,
    from: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicGotoInstruction: Type.Interface([Type.Call(CoreTyped, [CoreGotoInstructionType])], {
    target: Type.Optional(CoreCyclicInstructionOrLiteralRef),
    offset: Type.Optional(CoreCyclicInstructionOrLiteralRef),
  }),
  CoreCyclicGreaterInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreGreaterInstructionType])],
    {
      left: CoreCyclicInstructionOrLiteralRef,
      right: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicIfInstruction: Type.Interface([Type.Call(CoreTyped, [CoreIfInstructionType])], {
    condition: CoreCyclicInstructionOrLiteralRef,
    then: CoreCyclicInstructionOrLiteralRef,
    else: Type.Optional(CoreCyclicInstructionOrLiteralRef),
  }),
  CoreCyclicInternalInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreInternalInstructionType])],
    { name: CoreInternalName },
  ),
  CoreCyclicLessInstruction: Type.Interface([Type.Call(CoreTyped, [CoreLessInstructionType])], {
    left: CoreCyclicInstructionOrLiteralRef,
    right: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicMapInstruction: Type.Interface([Type.Call(CoreTyped, [CoreMapInstructionType])], {
    each: CoreCyclicInstructionOrLiteralRef,
    of: CoreCyclicInstructionRef,
    to: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicMultiplyInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreMultiplyInstructionType])],
    {
      left: CoreCyclicInstructionOrLiteralRef,
      right: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicNotEqualInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreNotEqualInstructionType])],
    {
      left: CoreCyclicInstructionOrLiteralRef,
      right: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicNotInstruction: Type.Interface([Type.Call(CoreTyped, [CoreNotInstructionType])], {
    value: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicOrInstruction: Type.Interface([Type.Call(CoreTyped, [CoreOrInstructionType])], {
    left: CoreCyclicInstructionOrLiteralRef,
    right: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicPhaseInstruction: Type.Interface([Type.Call(CoreTyped, [CorePhaseInstructionType])], {
    name: Type.Union([CoreEndPhaseName, CoreMainPhaseName, CoreStartPhaseName]),
    player: CoreCyclicInstructionRef,
  }),
  CoreCyclicPlayerInstruction: Type.Interface([Type.Call(CoreTyped, [CorePlayerInstructionType])], {
    index: Type.Optional(CoreCyclicInstructionOrLiteralRef),
  }),
  CoreCyclicPlayersInstruction: Type.Call(CoreTyped, [CorePlayersInstructionType]),
  CoreCyclicRequestInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreRequestInstructionType])],
    {
      request: Type.Instantiate(
        { [CORE_OPTION_GENERIC]: CoreCyclicInstructionOrLiteralRef },
        CoreGenericRequest,
      ),
    },
  ),
  CoreCyclicResponseInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreResponseInstructionType])],
    {
      player: CoreCyclicInstructionOrLiteralRef,
      field: CoreCyclicInstructionOrLiteralRef,
      index: CoreCyclicInstructionOrLiteralRef,
    },
  ),
  CoreCyclicReturnInstruction: Type.Interface([Type.Call(CoreTyped, [CoreReturnInstructionType])], {
    value: Type.Optional(CoreCyclicInstructionOrLiteralRef),
  }),
  CoreCyclicRoundInstruction: Type.Call(CoreTyped, [CoreRoundInstructionType]),
  CoreCyclicSequenceInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreSequenceInstructionType])],
    { instructions: Type.Array(CoreCyclicInstructionOrLiteralRef) },
  ),
  CoreCyclicSubeventInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreSubeventInstructionType])],
    { instructions: CoreCyclicInstructionRef },
  ),
  CoreCyclicTimingInstruction: Type.Interface([Type.Call(CoreTyped, [CoreTimingInstructionType])], {
    name: CoreCyclicInstructionOrLiteralRef,
  }),
  CoreCyclicTransferInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreTransferInstructionType])],
    { destinations: CoreCyclicInstructionRef },
  ),
  CoreCyclicTriggerInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreTriggerInstructionType])],
    { timings: Type.Array(CoreCyclicInstructionOrLiteralRef) },
  ),
  CoreCyclicTurnInstruction: Type.Interface([Type.Call(CoreTyped, [CoreTurnInstructionType])], {
    player: CoreCyclicInstructionRef,
  }),
  CoreCyclicVariableInstruction: Type.Interface(
    [Type.Call(CoreTyped, [CoreVariableInstructionType])],
    {
      name: CoreCyclicInstructionOrLiteralRef,
      set: Type.Optional(CoreCyclicInstructionOrLiteralRef),
    },
  ),
  CoreCyclicWhileInstruction: Type.Interface([Type.Call(CoreTyped, [CoreWhileInstructionType])], {
    condition: CoreCyclicInstructionRef,
    do: Type.Optional(CoreCyclicInstructionRef),
  }),
  CoreCyclicInstruction: Type.Union([
    Type.Ref("CoreCyclicAddInstruction"),
    Type.Ref("CoreCyclicAndInstruction"),
    Type.Ref("CoreCyclicCharacterInstruction"),
    Type.Ref("CoreCyclicDeleteInstruction"),
    Type.Ref("CoreCyclicSingleDrawInstruction"),
    Type.Ref("CoreCyclicMultipleDrawInstruction"),
    Type.Ref("CoreCyclicEqualInstruction"),
    Type.Ref("CoreCyclicFlatMapInstruction"),
    Type.Ref("CoreCyclicForInstruction"),
    Type.Ref("CoreCyclicGetInstruction"),
    Type.Ref("CoreCyclicGotoInstruction"),
    Type.Ref("CoreCyclicGreaterInstruction"),
    Type.Ref("CoreCyclicIfInstruction"),
    Type.Ref("CoreCyclicInternalInstruction"),
    Type.Ref("CoreCyclicLessInstruction"),
    Type.Ref("CoreCyclicMapInstruction"),
    Type.Ref("CoreCyclicMultiplyInstruction"),
    Type.Ref("CoreCyclicNotEqualInstruction"),
    Type.Ref("CoreCyclicNotInstruction"),
    Type.Ref("CoreCyclicOrInstruction"),
    Type.Ref("CoreCyclicPhaseInstruction"),
    Type.Ref("CoreCyclicPlayerInstruction"),
    Type.Ref("CoreCyclicPlayersInstruction"),
    Type.Ref("CoreCyclicRequestInstruction"),
    Type.Ref("CoreCyclicResponseInstruction"),
    Type.Ref("CoreCyclicReturnInstruction"),
    Type.Ref("CoreCyclicRoundInstruction"),
    Type.Ref("CoreCyclicSequenceInstruction"),
    Type.Ref("CoreCyclicSubeventInstruction"),
    Type.Ref("CoreCyclicTimingInstruction"),
    Type.Ref("CoreCyclicTransferInstruction"),
    Type.Ref("CoreCyclicTriggerInstruction"),
    Type.Ref("CoreCyclicTurnInstruction"),
    Type.Ref("CoreCyclicVariableInstruction"),
    Type.Ref("CoreCyclicWhileInstruction"),
  ]),
  CoreCyclicInstructionOrLiteral: Type.Union([
    Type.String(),
    Type.Number(),
    Type.Boolean(),
    CoreCyclicInstructionRef,
  ]),
} satisfies Type.TProperties;

export const CoreInstruction = Type.Cyclic(CoreInstructionDefs, "CoreCyclicInstruction");
export type CoreInstruction = Type.Static<typeof CoreInstruction>;
export const CoreInstructionOrLiteral = Type.Cyclic(
  CoreInstructionDefs,
  "CoreCyclicInstructionOrLiteral",
);
export type CoreInstructionOrLiteral = Type.Static<typeof CoreInstructionOrLiteral>;
type CoreInternalHandler = (event: CoreEvent) => unknown;
export type CoreInternalHandlers = Record<CoreInternalName, CoreInternalHandler>;
type CoreInstructionHandler<TInstruction extends CoreInstruction> = (
  event: CoreEvent,
  instruction: TInstruction,
) => unknown;
export type CoreInstructionHandlers = {
  [K in CoreInstruction["type"]]: CoreInstructionHandler<Extract<CoreInstruction, { type: K }>>;
};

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
        switch (event.getStep()) {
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
  /** @todo */
  initial: (event) => {
    switch (event.getStep()) {
      case 0:
        break;

      case 1:
        break;
    }
  },
  transfer: (event) => {
    const destinations = event.getVariable("destinations");
    if (!Array.isArray(destinations)) return 0;
    const result: CoreObject[] = [];
    const staged: CoreObject[] = [];

    for (const { objects, position, index } of destinations.filter(isDestination)) {
      const transfering = event.game.state.transfer(
        event.game.state.getObjects(objects).filter(({ position }) => !position),
        position,
        index,
      );
      result.push(...transfering);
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

    return result;
  },
};
export const instructions: CoreInstructionHandlers = {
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
  goto: (event, { target, offset }) => {
    event.setStep(
      Number(event.evaluate(target) ?? event.getStep() - 1) + Number(event.evaluate(offset) ?? 0),
    );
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

export function isInstruction(value: unknown): value is CoreInstruction {
  return Check(CoreInstruction, value);
}
