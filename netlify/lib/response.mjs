const DEFAULT_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

export class AppError extends Error {
  constructor(statusCode, message, code = 'APP_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: DEFAULT_HEADERS,
    body: JSON.stringify(payload)
  };
}

export function ok(data = {}, message = 'Success') {
  return jsonResponse(200, {
    success: true,
    data,
    message
  });
}

export function created(data = {}, message = 'Resource created') {
  return jsonResponse(201, {
    success: true,
    data,
    message
  });
}

export function errorResponse(statusCode, message) {
  return jsonResponse(statusCode, {
    success: false,
    message
  });
}

export function badRequest(message = 'Invalid request') {
  return errorResponse(400, message);
}

export function unauthorized(message = 'Authentication required') {
  return errorResponse(401, message);
}

export function forbidden(message = 'You do not have permission to perform this action') {
  return errorResponse(403, message);
}

export function notFound(message = 'Resource not found') {
  return errorResponse(404, message);
}

export function methodNotAllowed(allowedMethods = []) {
  const headerNote = allowedMethods.length > 0 ? ` Allowed: ${allowedMethods.join(', ')}` : '';
  return {
    statusCode: 405,
    headers: {
      ...DEFAULT_HEADERS,
      ...(allowedMethods.length > 0 ? { Allow: allowedMethods.join(', ') } : {})
    },
    body: JSON.stringify({
      success: false,
      message: `Method not allowed.${headerNote}`
    })
  };
}

export function conflict(message = 'Resource conflict') {
  return errorResponse(409, message);
}

export function serverError(message = 'An unexpected server error occurred') {
  return errorResponse(500, message);
}
