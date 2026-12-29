import { describe, expect, it } from 'vitest'
import { adviceOn } from './passwordAdvice'

const text = (password: string, name = 'Anna') => adviceOn(password, name).text

describe('adviceOn', () => {
  it('asks for length first', () => {
    expect(adviceOn('kurz', '')).toEqual({ level: 0, text: 'short' })
  })

  it('knows the usual ones', () => {
    expect(text('Passwort-2026')).toBe('common')
  })

  it('does not accept the own name', () => {
    expect(text('anna mag kuchen')).toBe('name')
  })

  it('sees through repetition', () => {
    expect(text('aaaaaaaaaaaaaaaa')).toBe('repeats')
  })

  it('likes a sentence more than signs', () => {
    expect(text('lampe regnet leise blau')).toBe('strong')
    expect(text('x7Kq!mZ2vR9p')).toBe('good')
  })
})
