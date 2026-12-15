import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError } from '../lib/http';
import { errorPage } from '../views/pages/error';

export const notFoundHandler: RequestHandler = (req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: { message: 'Route not found' } });
    return;
  }
  res
    .status(404)
    .type('html')
    .send(
      errorPage({
        status: 404,
        title: 'Page not found',
        message: `We could not find ${req.path}.`,
        user: req.user ?? null,
      }),
    );
};

interface BodyParserError extends Error {
  type?: string;
  status?: number;
  statusCode?: number;
}

/**
 * Express' body parsers report bad input as errors. Those are the client's
 * fault, so they get 400/413/415 instead of a generic 500 and an error log line.
 */
function fromBodyParser(error: BodyParserError): { status: number; message: string } | null {
  switch (error.type) {
    case 'entity.parse.failed':
      return { status: 400, message: 'Request body is not valid JSON' };
    case 'entity.too.large':
      return { status: 413, message: 'Request body is too large' };
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return { status: 415, message: 'Unsupported request body encoding' };
    case 'parameters.too.many':
      return { status: 413, message: 'Too many parameters in the request body' };
    default:
      return null;
  }
}

interface PrismaLikeError {
  name?: string;
  code?: string;
  message?: string;
}

/** Database errors we can translate into a client-facing status. */
function fromPrisma(error: PrismaLikeError): { status: number; message: string } | null {
  if (error.name === 'PrismaClientKnownRequestError') {
    switch (error.code) {
      case 'P2002':
        return { status: 409, message: 'That value is already in use' };
      case 'P2025':
        return { status: 404, message: 'Not found' };
      case 'P2003':
      case 'P2000':
        return { status: 400, message: 'One of the submitted values is not valid' };
      default:
        return { status: 500, message: 'Something went wrong on our side.' };
    }
  }
  if (error.name === 'PrismaClientValidationError') {
    return { status: 400, message: 'One of the submitted values is not valid' };
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = err instanceof HttpError ? err.status : 500;
  let message = err instanceof HttpError ? err.message : 'Something went wrong on our side.';
  const details = err instanceof HttpError ? err.details : undefined;

  if (!(err instanceof HttpError) && err instanceof Error) {
    const mapped = fromBodyParser(err as BodyParserError) ?? fromPrisma(err as PrismaLikeError);
    if (mapped) {
      status = mapped.status;
      message = mapped.message;
    }
  }

  if (status >= 500) {
    console.error('[error]', req.method, req.originalUrl, err);
  }

  if (req.path.startsWith('/api/') || req.accepts(['html', 'json']) === 'json') {
    res.status(status).json({ error: { message, ...(details ? { details } : {}) } });
    return;
  }

  res
    .status(status)
    .type('html')
    .send(
      errorPage({
        status,
        title: status === 404 ? 'Not found' : status === 403 ? 'Not allowed' : 'Something went wrong',
        message,
        user: req.user ?? null,
      }),
    );
};
