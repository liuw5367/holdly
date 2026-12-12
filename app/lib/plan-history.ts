import currency from 'currency.js'

export interface HistoryItem {
  memberId: string
  itemType: 'income' | 'expense'
  name: string
  amount: string | number
}

export interface HistoryMonth {
  year: number
  month: number
}

export type HistoryTarget = Pick<HistoryItem, 'memberId' | 'itemType' | 'name'> | { memberId: string, itemType: 'net' }

// 第八个月只用作最早一行的比较基数。
export function historyMonths({ year, month }: HistoryMonth) {
  return Array.from({ length: 8 }, (_, offset) => {
    const index = year * 12 + month - 1 - offset
    return { year: Math.floor(index / 12), month: index % 12 + 1 }
  })
}

export function buildHistory(current: HistoryMonth & { items: HistoryItem[] }, previous: (HistoryMonth & HistoryItem)[], target: HistoryTarget) {
  const totals = historyMonths(current).map(({ year, month }, index) => {
    const items = index === 0 ? current.items : previous.filter(item => item.year === year && item.month === month)
    let sum = currency(0)
    for (const item of items) {
      if (item.memberId !== target.memberId)
        continue
      if (target.itemType === 'net')
        sum = item.itemType === 'income' ? sum.add(item.amount) : sum.subtract(item.amount)
      else if (item.itemType === target.itemType && item.name.trim() === target.name.trim())
        sum = sum.add(item.amount)
    }
    return { label: `${year}-${String(month).padStart(2, '0')}`, amount: sum.value }
  })
  return totals.slice(0, -1).map((row, index) => ({
    ...row,
    difference: currency(row.amount).subtract(totals[index + 1].amount).value,
  }))
}
