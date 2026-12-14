/**
 * An error with an HTTP status and a message written for a person, not a log.
 * The API returns `{ error: { code, message, field } }` for every failure.
 */
export class HttpError extends Error {
  constructor(status, message, code = 'bad_request', field = undefined) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export const notFound = (message, code = 'not_found') => new HttpError(404, message, code);
export const conflict = (message, code = 'conflict') => new HttpError(409, message, code);
export const invalid = (message, field) => new HttpError(422, message, 'invalid_input', field);
