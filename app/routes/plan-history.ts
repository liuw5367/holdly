import type { Route } from './+types/plan-history'
import { getPlanHistory } from '~/db/queries/plans.read'
import { historyMonths } from '~/lib/plan-history'
import { createSupabaseServerClient } from '~/lib/supabase.server'

export async function loader({ request, params }: Route.LoaderArgs) {
  const { supabase, headers } = createSupabaseServerClient(request)
  headers.set('Cache-Control', 'private, no-store')
  const { data: { user } } = await supabase.auth.getUser()
  if (!user)
    return new Response(null, { status: 401, headers })

  // 只接受月详情使用的 YYYY-MM，避免无效月份滚入其他年份。
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(params.month))
    return new Response(null, { status: 400, headers })

  const [year, month] = params.month.split('-').map(Number)
  const items = await getPlanHistory(params.id, user.id, historyMonths({ year, month }).slice(1))
  return items ? Response.json(items, { headers }) : new Response(null, { status: 404, headers })
}
