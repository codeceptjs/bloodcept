export interface Shape { name: string }
export type Size = number

export namespace Shapes {
  export const square: Shape = { name: 'square' }
}

export class Box {
  constructor(public readonly size: Size) {}
}
