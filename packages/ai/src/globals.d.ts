// Timer available in every runtime this package targets (Workers, Node, browsers).
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(handle: unknown): void;
// AbortController is global in Workers, Node and browsers; the AI SDK accepts its signal.
declare class AbortController {
  readonly signal: AbortSignal;
  abort(): void;
}

declare function btoa(data: string): string;
