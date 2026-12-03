import * as Sentry from '@sentry/cloudflare'
import { sendDueReminders } from './notify'
import { pushHeartbeat } from './monitoring'

type ScheduledEnv = Parameters<typeof sendDueReminders>[0] & Parameters<typeof pushHeartbeat>[0]

// 每日排程：寄提醒信，成功才推心跳。失敗記 log 並上報，不往外丟（避免重試造成重複寄信）。
export async function runDailyReminders(env: ScheduledEnv): Promise<void> {
  try {
    const summary = await sendDueReminders(env)
    console.log('提醒信排程完成', JSON.stringify(summary))
  } catch (e) {
    console.error('提醒信排程失敗', e)
    Sentry.captureException(e)
    return
  }
  await pushHeartbeat(env)
}
