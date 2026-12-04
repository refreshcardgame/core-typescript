import { Type } from "typebox";
import { stubZero } from "./type.ts";

export const CoreRange = Type.Object({ max: Type.Number(), min: Type.Number() });
export type CoreRange = Type.Static<typeof CoreRange>;

export class CoreTuple {
  elements: number[];

  constructor(...elements: number[]) {
    this.elements = elements;
  }

  static from = (dimensions: number): CoreTuple =>
    new CoreTuple(...Array.from({ length: dimensions }, stubZero));

  static parse = (expression: string): CoreTuple =>
    new CoreTuple(...expression.slice(1, -1).split(",").map(parseInt));

  equals(other: CoreTuple): boolean {
    const dimensions = this.getDimensions();
    if (dimensions !== other.getDimensions()) return false;

    for (let dimension = 0; dimension < dimensions; dimension++) {
      if (this.elements[dimension] !== other.elements[dimension]) return false;
    }

    return true;
  }

  getDimensions(): number {
    return this.elements.length;
  }

  toJSON(): string {
    return this.toString();
  }

  toString(): string {
    return `(${this.elements.join()})`;
  }
}
