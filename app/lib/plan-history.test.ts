import { describe, expect, it } from 'vitest'
import { buildHistory } from './plan-history'

const rent = { memberId: 'a', itemType: 'expense', name: '房租', amount: '0.10' } as const
const current = { year: 2026, month: 1, items: [rent, { ...rent, name: ' 房租 ', amount: '0.20' }, { ...rent, memberId: 'b' }, { ...rent, itemType: 'income' as const }, { ...rent, name: '水费' }] }
describe('计划月度对比', () => {
  it('按成员、类型和名称汇总，跨年补零并使用第八个月计算末行', () => {
    const rows = buildHistory(current, [
      { ...rent, year: 2025, month: 12 },
      { ...rent, year: 2025, month: 6, amount: '123.45' },
    ], rent)
    expect(rows).toHaveLength(7)
    expect(rows[0]).toEqual({ label: '2026-01', amount: 0.3, difference: 0.2 })
    expect(rows[1]).toEqual({ label: '2025-12', amount: 0.1, difference: 0.1 })
    expect(rows[2]).toEqual({ label: '2025-11', amount: 0, difference: 0 })
    expect(rows[6]).toEqual({ label: '2025-07', amount: 0, difference: -123.45 })
  })

  it('净额包含个人全部收支，保留负值', () => {
    const rows = buildHistory(current, [{ ...rent, year: 2025, month: 12 }], { memberId: 'a', itemType: 'net' })
    expect(rows[0]).toEqual({ label: '2026-01', amount: -0.3, difference: -0.2 })
  })
})
