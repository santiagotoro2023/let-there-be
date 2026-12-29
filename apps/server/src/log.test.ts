import { describe, expect, it } from 'vitest'
import { createLog, removed } from './log.ts'

function written(write: (log: ReturnType<typeof createLog>) => void) {
  const lines: string[] = []
  write(createLog({ write: (line) => void lines.push(line) }))
  return lines.join('')
}

describe('SECURITY 6: the log', () => {
  const secret = 'hunter2hunter2'

  it.each([
    'password',
    'newPassword',
    'token',
    'access_token',
    'Authorization',
    'cookie',
    'set-cookie',
    'apiKey',
    'X-Api-Key',
    'clientSecret',
    'master_key',
    'setupCode',
    'recoveryCodes',
  ])('never holds the value of "%s"', (name) => {
    const text = written((log) => {
      log.info({ [name]: secret }, 'plain')
      log.info({ a: { b: [{ [name]: secret }] } }, 'deep')
      log.info({ [name]: { inside: [secret] } }, 'as an object')
      log.child({ [name]: secret }).info('from a child')
      log.error({ err: Object.assign(new Error('failed'), { request: { [name]: secret } }) })
    })
    expect(text).not.toContain(secret)
    expect(text.split(removed)).toHaveLength(6)
  })

  it('keeps what is needed to find a mistake', () => {
    const text = written((log) => {
      log.error({ err: new Error('disk is full'), connection: 'c1' }, 'backup failed')
    })
    const line = JSON.parse(text) as Record<string, unknown>
    expect(line).toMatchObject({
      level: 'error',
      msg: 'backup failed',
      connection: 'c1',
      err: { message: 'disk is full' },
    })
    expect(text).toContain('log.test.ts')
  })

  it('shows bytes only by their number', () => {
    expect(
      written((log) => {
        log.info({ body: Buffer.from(secret) })
      }),
    ).toContain('[14 bytes]')
  })
})
