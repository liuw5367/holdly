import type { ReactNode } from 'react'
import type { HistoryItem, HistoryMonth, HistoryTarget } from '~/lib/plan-history'
import { IconLoader2 } from '@tabler/icons-react'
import { createContext, use, useId, useState } from 'react'
import { Button } from '~/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import { buildHistory } from '~/lib/plan-history'

type Current = HistoryMonth & { items: HistoryItem[] }
type Previous = (HistoryMonth & HistoryItem)[]
const HistoryContext = createContext<{
  current: Current
  previous?: Previous
  status: 'idle' | 'loading' | 'error'
  active?: string
  toggle: (id: string, open: boolean) => void
  load: () => void
} | null>(null)

export function PlanHistoryProvider({ current, url, children }: { current: Current, url: string, children: ReactNode }) {
  const [active, setActive] = useState<string>()
  const [previous, setPrevious] = useState<Previous>()
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')

  async function load() {
    if (previous || status === 'loading')
      return
    setStatus('loading')
    try {
      const response = await fetch(url)
      if (!response.ok)
        throw new Error('历史记录加载失败')
      const items = await response.json()
      if (!Array.isArray(items))
        throw new TypeError('历史记录格式错误')
      setPrevious(items)
      setStatus('idle')
    }
    catch {
      setStatus('error')
    }
  }

  function toggle(id: string, open: boolean) {
    setActive(previousId => open ? id : previousId === id ? undefined : previousId)
    if (open)
      load()
  }

  return <HistoryContext value={{ current, previous, status, load, active, toggle }}>{children}</HistoryContext>
}

export function PlanHistoryPopover({ target, className, children }: { target: HistoryTarget, className: string, children: ReactNode }) {
  const id = useId()
  const { load, status, previous, active, toggle } = use(HistoryContext)!
  return (
    <Popover open={active === id} onOpenChange={open => toggle(id, open)}>
      <PopoverTrigger className={`cursor-pointer text-left hover:bg-foreground/5 aria-expanded:bg-foreground/5 ${className}`}>
        {children}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={5}
        aria-label={`${target.itemType === 'net' ? '净额' : target.name}月度对比`}
        className="max-h-(--available-height) w-max max-w-[calc(100vw-16px)] min-w-[min(276px,calc(100vw-16px))] overflow-auto rounded-xl border border-(--color-hairline) p-1 shadow-xl"
      >
        {previous
          ? <HistoryTable target={target} previous={previous} />
          : status === 'error'
            ? <Button variant="ghost" size="sm" onClick={load}>加载失败，点击重试</Button>
            : (
                <div role="status" className="flex items-center justify-center gap-2 py-3 text-xs">
                  <IconLoader2 className="size-4 animate-spin" />
                  加载中
                </div>
              )}
      </PopoverContent>
    </Popover>
  )
}

function HistoryTable({ target, previous }: { target: HistoryTarget, previous: Previous }) {
  const { current } = use(HistoryContext)!
  const rows = buildHistory(current, previous, target)
  return (
    <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-right text-[13px] leading-[27px] tabular-nums">
      <thead className="sticky top-0 bg-popover text-xs leading-[27px] text-muted-foreground">
        <tr>
          <th className="px-2 text-left font-normal">月份</th>
          <th className="px-2 font-normal">金额</th>
          <th className="px-2 font-normal">较上月</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, amount, difference }) => {
          const improved = target.itemType === 'expense' ? difference < 0 : difference > 0
          const color = difference === 0 ? 'muted' : improved ? 'success' : 'error'
          return (
            <tr key={label} className="first:[&>td]:bg-foreground/5 first:font-semibold">
              <td className="rounded-l-md px-2 text-left">{label}</td>
              <td className="px-2 font-mono">{amount.toLocaleString()}</td>
              <td className="rounded-r-md px-2 font-mono" style={{ color: `var(--color-${color})` }}>
                {difference > 0 ? '+' : ''}
                {difference.toLocaleString()}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
