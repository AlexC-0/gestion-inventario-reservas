export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export function pgCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined;
}
