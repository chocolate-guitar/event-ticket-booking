/**
 * Base class for errors that map to an HTTP response. Services throw these;
 * the error-handling middleware turns them into `{ error: { code, message } }`.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
