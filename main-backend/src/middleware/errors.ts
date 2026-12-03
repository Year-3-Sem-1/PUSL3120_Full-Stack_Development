import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/http-error.js';

export const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.code });
    return;
  }
  if (error instanceof ZodError) {
    response.status(400).json({ error: 'INVALID_INPUT', fields: error.issues.map((issue) => issue.path.join('.')) });
    return;
  }
  if (typeof error === 'object' && error !== null && 'type' in error) {
    if (error.type === 'entity.parse.failed') {
      response.status(400).json({ error: 'INVALID_JSON' });
      return;
    }
    if (error.type === 'entity.too.large') {
      response.status(413).json({ error: 'BODY_TOO_LARGE' });
      return;
    }
  }
  console.error('Unexpected API error:', error instanceof Error ? error.name : 'UnknownError');
  response.status(500).json({ error: 'INTERNAL_ERROR' });
};
