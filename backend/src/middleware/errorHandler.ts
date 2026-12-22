import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Request payload failed validation.',
      details: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }

  if (err instanceof Error) {
    if (err.message === 'PASSPORT_NOT_FOUND') {
      res.status(404).json({
        error: 'NOT_FOUND',
        message: 'Battery passport not found.',
      });
      return;
    }

    if (err.message.includes('UNIQUE constraint') || err.message.includes('Duplicate entry')) {
      res.status(409).json({
        error: 'CONFLICT',
        message: 'A record with this unique identifier or GS1 key already exists.',
      });
      return;
    }

    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: err.message,
    });
    return;
  }

  res.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred.',
  });
}
