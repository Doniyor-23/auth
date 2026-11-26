import { AppError } from '../errors.js';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    if (err.details?.retryAfterSeconds) res.set('Retry-After', String(err.details.retryAfterSeconds));
    return res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: { code: 'BAD_JSON', message: 'Malformed JSON body.' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request too large.' } });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ success: false, error: { code: 'CONFLICT', message: 'Resource already exists.' } });
  }
  // Log name + message only: never bodies, headers, tokens or passwords.
  console.error('[auth] unexpected error:', err?.name, err?.message);
  res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
}
