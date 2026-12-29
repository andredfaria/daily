import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatPctComSinal, formatRelativeDate } from '../format'

describe('formatRelativeDate', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 28, 22, 30)) })
  afterEach(() => { vi.useRealTimers() })

  it.each([
    ['2026-12-27', 'Atrasado'],
    ['2026-12-28', 'Hoje'],
    ['2026-12-29', 'Amanhã'],
    ['2026-12-30', 'Em 2 dias'],
    ['2027-01-27', 'Em 30 dias'],
  ])('%s é "%s"', (data, rotulo) => {
    expect(formatRelativeDate(data).label).toBe(rotulo)
  })
})

describe('formatPctComSinal', () => {
  it('sempre mostra o sinal, menos no zero', () => {
    expect(formatPctComSinal(12.5)).toContain('+')
    expect(formatPctComSinal(-3)).toMatch(/[-−]/)
    expect(formatPctComSinal(0)).not.toContain('+')
  })
})
