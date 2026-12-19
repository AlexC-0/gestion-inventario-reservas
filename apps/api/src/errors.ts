export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export function pgCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined;
}
export function databaseUnavailable(error:unknown):boolean {
  const code=pgCode(error)??'';
  return /^08[0-9A-Z]{3}$/.test(code) ||
    ['ECONNREFUSED','ECONNRESET','EPIPE','ETIMEDOUT','EAI_AGAIN','ENOTFOUND','ENETUNREACH','EHOSTUNREACH','57P01','57P02','57P03','53300','53400'].includes(code) ||
    (error instanceof Error && /^(?:timeout exceeded when trying to connect|Connection terminated(?: unexpectedly| due to connection timeout)?|Client has encountered a connection error and is not queryable)$/.test(error.message));
}
