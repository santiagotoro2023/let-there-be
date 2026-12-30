import type { ApiError, ErrorCode } from '@let-there-be/shared'

const status: Record<ErrorCode, number> = {
  invalid: 400,
  signed_out: 401,
  wrong: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_many: 429,
  internal: 500,
  // Something behind this server failed, not the request.
  unreachable: 502,
  refused: 502,
  credential_rejected: 502,
  certificate_changed: 502,
  certificate_unknown: 502,
  unsupported_version: 502,
  timeout: 504,
}

/** Throw this to answer with an error. Everything else that is thrown becomes `internal`. */
export class Problem extends Error {
  override name = 'Problem'
  readonly body: ApiError

  constructor(code: ErrorCode, more: Omit<ApiError, 'code'> = {}, options?: ErrorOptions) {
    super(more.detail ? `${code}: ${more.detail}` : code, options)
    this.body = { code, ...more }
  }

  get status() {
    return status[this.body.code]
  }
}
