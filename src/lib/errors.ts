/** Domain errors shared by server and shared library code. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(code, message, 400, details);
export const unauthorized = (message = "You need to sign in to continue.") =>
  new AppError("unauthorized", message, 401);
export const forbidden = (message = "You do not have access to this resource.") =>
  new AppError("forbidden", message, 403);
export const notFound = (message = "The requested resource was not found.") =>
  new AppError("not_found", message, 404);
export const conflict = (code: string, message: string) => new AppError(code, message, 409);
export const tooLarge = (message: string) => new AppError("payload_too_large", message, 413);
export const rateLimited = (message = "Too many requests. Please wait a moment and try again.") =>
  new AppError("rate_limited", message, 429);
export const upstreamError = (code: string, message: string, details?: unknown) =>
  new AppError(code, message, 502, details);
