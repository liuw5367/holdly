# Holdly API 接口文档

> 所有路由使用 React Router v7 的 loader/action 模式。loader 负责数据获取，action 负责数据变更。
> 认证路由统一在 `app-shell.tsx` loader 中检查登录状态，未登录重定向 `/login?next=`。

---

## Auth 模块

### `/login`

| 类型 | 说明 |
|---|---|
| Loader | 已登录 → redirect `/dashboard`（或 `?next=` 参数）|
| Action `oauth` | 接收 `provider`（github/google），返回 OAuth redirect URL |
| Action（默认） | 邮箱密码登录，Zod 验证后调用 `signInWithPassword`，成功 → redirect |

### `/register`

| 类型 | 说明 |
|---|---|
| Loader | 已登录 → redirect `/dashboard` |
| Action | 验证 `{ displayName, email, password, confirmPassword }`，调用 `signUp`，邮件确认回跳 `/auth/callback?registered=1`。无 session 时通过响应 cookie 保存 PKCE verifier 并返回 `{ success: true }`，有 session 时 redirect `/dashboard?registered=1` |

### `/forgot-password`

| 类型 | 说明 |
|---|---|
| Loader | 无 |
| Action | 验证 email，调用 `resetPasswordForEmail`，返回 `{ success: true }` 或 `{ error }`；恢复邮件模板携带 `token_hash` |

### `/auth/callback`

| 类型 | 说明 |
|---|---|
| Loader | OAuth / 邮箱确认使用 PKCE code 换取 session；密码恢复使用邮件中的 `token_hash` 调用 `verifyOtp(type: recovery)` 建立 session，成功后按 `next` 跳转至 `/account/update-password` |

### `/account/update-password`

| 类型 | 说明 |
|---|---|
| Loader | 检查 Supabase 登录会话；`?mode=change` 表示账户内改密，否则为恢复模式 |
| Action | 账户内改密先调用 `signInWithPassword` 验证旧密码；恢复模式使用当前登录会话调用 `updateUser`。成功后跳转 `/settings/account?passwordChanged=1` |

---

## Dashboard 模块

### `GET /dashboard`

| 类型 | 说明 |
|---|---|
| Loader | 登录校验后返回 `{ content: Promise<DashboardData> }`，数据区域通过 `Await` 读取结果 |
| Action | 无 |

**`content` 解析后的数据**：

```typescript
{
  kpiByType: {
    one_time: {
      activeCount: number,
      dailyCostTotal: number,
      purchaseTotal: number,
      yearlyCostTotal: number
    },
    subscription: {
      activeCount: number,
      monthlyCostByCurrency: Record<string, number>,
      yearlyCostByCurrency: Record<string, number>,
      attentionCount: number,
      attentionDetail: {
        overdue: number,
        sevenDays: number,
        thirtyDays: number
      }
    }
  },
  statsByType: {
    one_time: {
      categorySpending: [{ categoryName, emoji, amount, percentage }],
      monthlyTrend: [{ month, amount }]
    },
    subscription: {
      categorySpending: [{ categoryName, emoji, amount, percentage }],
      monthlyTrend: [{ month, amount }]
    }
  },
  expiring: [{
    id, emoji, name, detail, reminderEnabled
  }]
}
```

> **到期日计算**：优先使用 `nextRenewalDate`，否则从 `subscriptionStartDate` / `purchaseDate` 推算。到期日为 `nextRenewalDate - 1 天`。

---

## Assets 模块

### `GET /assets`

| 类型 | 说明 |
|---|---|
| Loader | 登录校验后返回 `{ content: Promise<AssetsData> }`，数据区域通过 `Await` 读取结果 |
| Action | 无 |

**`content` 解析后的数据**：

```typescript
{
  assets: [{
    id, name, emoji, assetType, categoryId,
    purchasePrice, currentValue, purchaseDate,
    subscriptionPrice, billingCycle, nextRenewalDate, subscriptionStatus,
    dailyCost,       // 计算字段
    holdingDays,     // 计算字段
    deletedAt, tradedInAt,
    createdAt, updatedAt
  }],
  categories: [{ id, name, emoji, isPreset, sortOrder }],
  tags: [{ id, name, color }],
  assetTagMap: Record<assetId, Array<{ id, name, color }>>
}
```

### `GET /assets/:id`

| 类型 | 说明 |
|---|---|
| Loader | 订阅型 → redirect `/subscriptions/:id`。返回完整资产详情 |
| Action | 支持下表所列 intent |

**loader 返回数据**：

```typescript
{
  asset,                  // 完整资产对象
  tagIds: string[],
  warranty: { id, assetId, startDate, endDate, notes } | null,
  repairRecords: [{ id, repairDate, cost, reason, vendor, result, isDone }],
  valueRecords: [{ id, value, valuedOn, source, notes }],
  dailyCost: number,
  holdingDays: number,
  allCategories, allTags, paymentTypes, paymentAccounts,
  tradedFromAsset: { id, name, emoji } | null,   // 换新来源
  tradeToAsset: { id, name, emoji } | null        // 换新目标
}
```

**action intents**：

| Intent | 参数 | 说明 |
|---|---|---|
| `delete` | 无 | 软删除资产，redirect `/assets` |
| `sell` | `tradeInPrice`, `tradedInAt` | 校验非负金额和日期后标记卖出；已卖出/换新时拒绝重复操作 |
| `add-repair` | `repairDate`, `cost`, `reason`, `vendor`, `result`, `isDone` | 校验日期、非负费用和文本长度后创建维修记录 |
| `update-repair` | `repairId` + 同上字段 | 更新当前资产的维修记录；不属于该资产时返回 404 |
| `delete-repair` | `repairId` | 删除当前资产的维修记录（硬删除）；不属于该资产时返回 404 |
| `upsert-warranty` | `startDate`, `endDate`, `notes` | 校验结束日期不早于开始日期后创建或更新保修信息 |
| `update_reminder` | `reminderEnabled`, `reminderWarrantyDaysOverride` | 更新当前资产的保修提醒开关与提前天数覆盖 |
| `add-value-record` | `value`, `valuedOn`, `source`, `notes` | 在事务中新增估值并同步当前估值 |
| `delete-value-record` | `recordId` | 软删除估值；若为最新记录则回退当前估值 |

### `POST /assets/new`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ categories, tags, paymentTypes, paymentAccounts }` |
| Action | 验证 `assetFormSchema`（含可选 `purchaseReceipt`），调用 `createAsset`，成功 → redirect 详情页 |

### `POST /assets/:id/edit`

| 类型 | 说明 |
|---|---|
| Loader | 返回现有资产数据 + 表单下拉数据。模式不匹配时 redirect 至正确编辑路径 |
| Action | 验证 `assetFormSchema`，调用 `updateAsset`，成功 → redirect 详情页 |

### `POST /assets/:id/trade-in`

| 类型 | 说明 |
|---|---|
| Loader | 返回旧资产 + 表单下拉数据 |
| Action | 校验父资产、日期与金额；在事务中创建新资产、关联新旧、添加换新标签并标记旧资产；成功后 redirect 新资产详情 |

**action 参数**：`tradeInPrice`（回收价）、`tradeInDate`（换新日期）、新资产表单字段

---

## Subscriptions 模块

### `GET /subscriptions/:id`

| 类型 | 说明 |
|---|---|
| Loader | 非订阅型 → redirect `/assets/:id`。返回订阅详情 + 计算指标 |
| Action | 支持下表所列 intent |

**loader 返回数据**：

```typescript
{
  asset, tagIds, allCategories, allTags,
  paymentTypes, paymentAccounts,
  holdingDays: number,
  dailyCost: number,
  globalReminderSubscriptionDays: number,
  latestRenewal: { startDate, price } | null,
  renewals: [{ id, billingCycle, price, startDate, notes }]
}
```

**action intents**：

| Intent | 参数 | 说明 |
|---|---|---|
| `cancel` | `stoppedAt` | 取消订阅，设置 `subscriptionStoppedAt` + `subscriptionStatus: 'cancelled'` |
| `resume` | 无 | 恢复订阅，清除 `subscriptionStoppedAt` + `subscriptionStatus: 'active'` |
| `delete` | 无 | 软删除，redirect `/assets` |
| `update_reminder` | `reminderEnabled`, `reminderSubscriptionDaysOverride` | 更新续费提醒开关与提前天数覆盖 |
| `delete-renewal` | `recordId` | 校验归属后软删除续费历史；保留续费日期、预计价格和周期确认键 |
| `renew` | `price`, `expectedStartDate`, `notes`, `updateExpectedPrice` | 锁定资产行并核对页面周期令牌后幂等确认，只推进一个周期；可同步后续预计价格 |

### `POST /subscriptions/new`

| 类型 | 说明 |
|---|---|
| Loader | 返回表单下拉数据 |
| Action | 验证 `assetFormSchema`，调用 `createAsset`（`assetType: 'subscription'`），成功 → redirect 详情页 |

### `POST /subscriptions/:id/edit`

| 类型 | 说明 |
|---|---|
| Loader | 返回现有数据 + 下拉数据。非订阅型 → redirect `/assets/:id/edit` |
| Action | 验证 + `updateAsset`，成功 → redirect 详情页 |

---

## Plans 模块

### `GET /plans`

| 类型 | 说明 |
|---|---|
| Loader | 登录校验后返回 `{ plans: Promise<PlanSummary[]> }`，解析后为用户参与的所有计划摘要 |
| Action | 无 |

**loader 返回数据**：

```typescript
{
  plans: [{
    id, name, emoji, planMode, permission,
    members: [{ userId, displayName, avatarEmoji, role, note }],
    latestNetIncome: number,
    latestMonth: string
  }]
}
```

### `GET /plans/:id`

| 类型 | 说明 |
|---|---|
| Loader | 返回完整计划详情 |
| Action | 支持下表所列 intent |

**loader 返回数据**：

```typescript
{
  id, name, emoji, planMode, startingValue, permission, ownerId,
  members, defaultItems,
  records: [{ id, year, month, recordedTotalValue, totalIncome, totalExpense, netIncome, totalValue }],
  trend: [{ month, label, amount }],
  canManage: boolean,
  canEditAllItems: boolean,
  inviteLink: string | null,
  inviteExpiresAt: string | null
}
```

`recordedTotalValue` 是保留字段，当前返回 `null`。snapshot 模式的 `totalValue` 由当月收入项减支出项得到。

**action intents**：

| Intent | 参数 | 说明 |
|---|---|---|
| `delete-plan` | 无 | 软删除计划，redirect `/plans` |
| `regenerate-invite` | 无 | 撤销旧链接 + 创建新链接（30 天有效）|
| `revoke-invite` | 无 | 撤销所有活跃邀请链接 |

### `POST /plans/new`

| 类型 | 说明 |
|---|---|
| Loader | 返回默认编辑器数据（`mode: 'create'`）|
| Action `save-plan` | 验证 `planSaveSchema`，调用 `savePlan`，成功 → redirect `/plans/:planId` |
| Action `regenerate-invite` / `revoke-invite` | 报错（需先保存计划）|

### `POST /plans/:id/edit`

| 类型 | 说明 |
|---|---|
| Loader | 返回现有计划数据（`mode: 'edit'`）|
| Action `save-plan` | 验证 + 更新计划，成功 → redirect |
| Action `regenerate-invite` | 重新生成邀请链接 |
| Action `revoke-invite` | 撤销邀请链接 |
| Action `import-history` | 解析 CSV 文件，调用 `importPlanSnapshotHistory` |

### `GET /plans/:id/records/:month`

| 类型 | 说明 |
|---|---|
| Loader | 返回月度记录详情（items + memberNotes + members + currentUserId），客户端按成员派生分组和小计 |
| GET `/plans/:id/records/:month/history` | 仅当前计划成员可读。返回所选月之前七个月的有效明细数组（year、month、memberId、itemType、name、amount），与详情当月数据合并，最早一个月仅用于计算差额。未登录返回 401，月份格式错误返回 400，无权限返回 404 |
| Action `delete-record` | 需 `confirmMonth` 匹配，软删除记录，redirect `/plans/:id` |

### `POST /plans/:id/records/:month/edit`

| 类型 | 说明 |
|---|---|
| Loader | 返回现有记录或默认项（支持 `?blank=1` 创建空记录）|
| Action | 解析 JSON payload，验证 `planRecordPatchSchema`，调用 `savePlanRecordPatch` |

**savePlanRecordPatch 数据结构**：

```typescript
{
  mode: 'accumulate' | 'snapshot',
  year, month,
  expectedRecordUpdatedAt?: string,
  addedItems: [{ memberId, itemType, name, amount }],
  updatedItems: [{ id, memberId, name, amount, expectedUpdatedAt? }],
  deletedItems: [{ id, expectedUpdatedAt? }],
  memberNotes: [{ memberId, note, expectedUpdatedAt? }]
}
```

`planId` 来自路由参数，不在请求 payload 中。

版本字段在读取后由应用代码比较，但数据库更新语句没有附带版本条件。它能发现保存前已经发生的修改，不能提供原子并发写入保证。

### `GET /plans/invite/:token`

| 类型 | 说明 |
|---|---|
| Loader | 验证 token，接受邀请。成功 → redirect `/plans/:planId?invite=joined` |
| Action | 无 |

**redirect 规则**：
- 未登录 → `/login?next=/plans/invite/:token`（登录后继续接受邀请）
- token 无效 → `/plans?invite=invalid`
- 已加入 → `/plans/:planId?invite=already`
- 新加入 → `/plans/:planId?invite=joined`
- 被 owner 移除的成员不能复用移除前生成的旧链接；需要使用移除后新生成的邀请链接重新加入

## Settings 模块

### `GET /settings`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ profile: { displayName, email, avatarEmoji }, counts }` |
| Action `update_profile` | 更新 `displayName` + `avatarEmoji` |

### `GET/POST /settings/account`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ email, hasPassword }` |
| Action `send_password_email` | OAuth-only 账户发送密码设置邮件；恢复邮件模板携带 `token_hash` |
| Action `logout` | `supabase.auth.signOut()`，redirect `/login` |

### `GET /settings/reminders`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ reminderEnabled, reminderSubscriptionDays, reminderWarrantyDays, isLocal }` |
| Action `update_reminder` | 更新 `reminderEnabled` + `reminderSubscriptionDays` + `reminderWarrantyDays` |
| Action `manual_reminder_check` | 直接调用共享提醒逻辑处理当前登录用户，返回 `{ sent }`；入口仅在本地环境显示 |

### `GET/POST /settings/categories`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ categories }` |
| Action `create` | 参数 `name` + `emoji` |
| Action `update` | 参数 `id` + `name` |
| Action `delete` | 参数 `id`，软删除 + 关联资产 `category_id` 设 null |

### `GET/POST /settings/tags`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ tags }`（含 `assetCount`）|
| Action `create` | 参数 `name` + `color` |
| Action `update` | 参数 `id` + `name` + `color` |
| Action `delete` | 参数 `id`，软删除 + 清除 `asset_tags` 关联 |

### `GET/POST /settings/payment-types`

| 类型 | 说明 |
|---|---|
| Loader | 返回排序后的 `{ paymentTypes }`，预置类型优先，Apple Pay 和其他位于预置末尾 |
| Action `create` | 参数 `name`；拒绝与现有有效类型重名 |
| Action `update` | 参数 `id` + `name`；仅允许自定义类型且拒绝重名 |
| Action `delete` | 参数 `id`；仅允许自定义类型，软删除并级联软删除下级 `payment_accounts` |

### 支付账户编辑与信用卡资料

| 路由 | 说明 |
|---|---|
| `GET/POST /settings/payment-accounts/new` | 统一新增账户；固定预置信用卡类型校验完整卡片资料，其他类型只校验名称 |
| `GET/POST /settings/payment-accounts/:id/edit` | 统一编辑账户；支付类型不可变更 |
| `GET /settings/payment-accounts/card/:id?` | 兼容旧链接并重定向到统一新增或编辑页 |
| `GET/POST /settings/payment-accounts/:id` | 展示资料、关联订阅和未来 30 天预计扣费；POST 切换启停状态 |

所有查询验证支付账户属于当前用户。接口只接受四位尾号，不定义完整卡号、CVV、密码或余额字段。

### `GET/POST /settings/payment-accounts`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ paymentTypes, paymentAccounts }`，账户列表包含信用卡账单日期计算所需字段 |
| Action `delete` | 参数 `id`，软删除 |

### `GET /settings/data`

| 类型 | 说明 |
|---|---|
| Loader | 返回 `{ backupEnabled, backupDayOfMonth, backupFrequency, isLocal }` |
| Action `update_backup` | 更新 `backupEnabled` + `backupDayOfMonth` + `backupFrequency` |
| Action `manual_backup` | 直接调用共享备份逻辑，向当前登录用户发送一次备份；入口仅在本地环境显示 |

### `GET /settings/export-xlsx`

| 类型 | 说明 |
|---|---|
| Loader | 返回 XLSX 文件二进制流（`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`）|
| Action | 无 |

资产工作表包含购买凭证文本或 URL。工作簿还包含估值历史、订阅续费历史、支付账户和计划月度记录；当前不导出保修与维修记录。

---

## Cron 模块

### `POST /api/cron/send-reminders`

| 类型 | 说明 |
|---|---|
| Action | Cron 鉴权通过时处理所有开启全局提醒的用户；否则要求 Supabase session，并只处理当前用户 |

**鉴权**：`x-cron-secret` 与环境变量 `CRON_SECRET` 相等，或携带 `x-cron-trigger: true` 时进入全局 Cron 模式；否则使用当前用户 session，仅处理该用户。密钥按原值直接比较，不额外校验非空。

**处理逻辑**：
1. 全局任务查询所有 `reminderEnabled = true` 的 profile；手动请求只使用当前用户
2. 调用 `processUserReminders(userId)` 检查已开启提醒且未软删除的资产
3. 对订阅续费和保修到期分别计算提醒日期，以 `asset + reminderType + scheduledAt` 去重
4. 邮件发送成功后写入 `reminder_jobs`；发送失败不写任务记录，也不计入 `sent`

**响应**：返回 `{ ok, sent }`；未通过 Cron 鉴权且没有登录 session 时返回 401。

### `POST /api/cron/send-backup`

| 类型 | 说明 |
|---|---|
| Action | 每日触发，匹配用户 `backupDayOfMonth` → 生成 HTML 邮件，通过 Resend 发送 |

**鉴权**：`x-cron-secret` 与环境变量 `CRON_SECRET` 相等，或携带 `x-cron-trigger: true` 时允许执行；否则返回 401。密钥按原值直接比较，不额外校验非空。

**处理逻辑**：
1. 查询所有 `backupEnabled = true` 的用户
2. 过滤 `backupDayOfMonth === today.getDate()` 且 `backupFrequency === 'monthly'` 的用户
3. 对每个用户调用 `generateBackupHtml(userId)` 生成资产 + 计划数据的 HTML 表格
4. 通过 Resend API 发送到 `profile.email`

**响应**：返回 `{ ok, sent, checked, skipped, failed }`。`skipped` 包含 `noEmail`、`differentDay`、`unsupportedFrequency`，用于区分 cron 已运行但没有邮件发送的原因；Resend 发送失败时计入 `failed`，不计入 `sent`。

---

## 数据查询层

所有查询实现在 `app/db/queries/` 目录：

| 文件 | 职责 |
|---|---|
| `assets.ts` | 资产 CRUD、保修、维修、换新、提醒与续费记录 |
| `dashboard.ts` | Dashboard 按买断/订阅聚合 KPI、分类花费、趋势与到期项；订阅预计费用按币种分组 |
| `plans.read.ts` / `plans.write.ts` | 计划、成员和月记录的读取与写入 |
| `plans.invite.ts` / `plans.import.ts` | 邀请链接与 CSV 历史导入 |
| `plans.types.ts` / `plans.ts` | 计划类型、纯函数与统一导出入口 |
| `settings.ts` | 个人资料、分类、标签、支付方式、提醒与备份配置 |
