/**
 * 番茄钟的计时算法（卡 32fd35f1）
 *
 * ── 为什么只存「起点」 ──
 *
 * 正向计时与倒计时只有"往哪边算"的区别，所以状态里**没有**"已经过了多少秒"，
 * 只有起点时刻（startedAt）、本轮上限（targetMs）与暂停累计（pausedAccumMs）。
 * 球上那串数字每次都由 `now` 现算。
 *
 * 存累计秒数是行不通的：那样每跳一格就要落一次盘，而系统睡眠、主线程卡顿、
 * 应用重启都会让这份累计值与真实时间对不上 —— 差得越久越回不来。
 * 存起点天然免疫：算出来的永远是"从起点到现在"，重启也接得上。
 *
 * ── 上限一律按分钟 ──
 *
 * 两种计时都封顶 99 分钟，且**不进位成小时**（产品口径，卡里写死）：
 * 一旦出现 `1:40:12`，36px 的球上就多出两个字符 —— 而那时正是它在屏幕上
 * 最小的时候。分钟数本身就是「分:秒」里的分，格式化不需要第二种形态。
 */

export type PomodoroMode = 'countdown' | 'stopwatch'

export interface PomodoroState {
  mode: PomodoroMode
  /** 起点时刻（epoch ms）。整个计时只认它 */
  startedAt: number
  /** 本轮上限：倒计时 = 用户选的分钟数，正向计时 = 99 分钟（到顶即停） */
  targetMs: number
  /** 历次暂停累计的毫秒数 */
  pausedAccumMs: number
  /** 正在暂停中的那一刻；null = 正在跑 */
  pausedAt: number | null
}

export const POMODORO_MIN_MINUTES = 1
export const POMODORO_MAX_MINUTES = 99
export const POMODORO_DEFAULT_MINUTES = 25

const MINUTE_MS = 60_000

/** 正向计时的到顶线，与倒计时的上限同源 */
export const POMODORO_MAX_MS = POMODORO_MAX_MINUTES * MINUTE_MS

/**
 * 隔多久算「上一轮没关干净的残留」
 *
 * 存的是起点，所以一台停了两天的机器再打开时，球上会走出一个巨大的秒表 ——
 * 那不是"你专注了两天"，是上一轮没停。超过这个跨度就不恢复它。
 * 暂停中的计时按"停住的那一刻"算，不按现在算：暂停了两天照样接得上。
 */
const STALE_MS = 12 * 60 * 60 * 1000

/** 夹到 1–99 分钟；不是数就回默认值 */
export function clampMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return POMODORO_DEFAULT_MINUTES
  return Math.min(POMODORO_MAX_MINUTES, Math.max(POMODORO_MIN_MINUTES, Math.round(minutes)))
}

/** 已经走了多久（扣掉暂停、且暂停中不再增长），不会为负 */
export function elapsedMs(state: PomodoroState, now: number): number {
  const end = state.pausedAt ?? now
  return Math.max(0, end - state.startedAt - state.pausedAccumMs)
}

export function isPaused(state: PomodoroState): boolean {
  return state.pausedAt !== null
}

/** 该显示的那个数：倒计时给剩余，正向计时给已走，都夹在 [0, targetMs] */
export function shownMs(state: PomodoroState, now: number): number {
  const elapsed = Math.min(elapsedMs(state, now), state.targetMs)
  return state.mode === 'countdown' ? state.targetMs - elapsed : elapsed
}

export function isFinished(state: PomodoroState, now: number): boolean {
  return elapsedMs(state, now) >= state.targetMs
}

/**
 * 秒 → 「分:秒」
 *
 * 分钟不封顶到小时（见文件头），所以 `99:00` 是最长的形态，五个字符 ——
 * 这是球径 36px 时也排得下的字符数上限。
 */
export function formatSeconds(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/**
 * 球里那串数字
 *
 * 取整方向按计时方向分开：往上走的按「已经走满多少秒」，往下走的按
 * 「还剩多少个整秒」。
 *
 * 倒计时若取下限，按下的那一瞬间就会显示 `24:59` —— 还剩 1499.999 秒被写成
 * 1499 秒，看起来像"一开始就偷吃了你一秒"。这是渲染断言逼出来的：
 * 它本来断的是 `25:00`，实测收到 `24:59`。
 */
export function clockLabel(state: PomodoroState, now: number): string {
  const ms = shownMs(state, now)
  const seconds = state.mode === 'countdown' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000)
  return formatSeconds(seconds)
}

export function startTimer(mode: PomodoroMode, minutes: number, now: number): PomodoroState {
  return {
    mode,
    startedAt: now,
    targetMs: mode === 'countdown' ? clampMinutes(minutes) * MINUTE_MS : POMODORO_MAX_MS,
    pausedAccumMs: 0,
    pausedAt: null
  }
}

export function pauseTimer(state: PomodoroState, now: number): PomodoroState {
  if (state.pausedAt !== null) return state
  return { ...state, pausedAt: now }
}

export function resumeTimer(state: PomodoroState, now: number): PomodoroState {
  if (state.pausedAt === null) return state
  return {
    ...state,
    pausedAccumMs: state.pausedAccumMs + Math.max(0, now - state.pausedAt),
    pausedAt: null
  }
}

export function serializePomodoro(state: PomodoroState): string {
  return JSON.stringify(state)
}

/**
 * 读回上一轮的计时
 *
 * 形状不对（手改过 localStorage、跨版本残留）或已经隔得太久，一律当作没有。
 * 宁可当作没有，也不要让球上挂着一个算不出来的数 —— 那比"计时没了"更难解释。
 */
export function parseStoredPomodoro(raw: string | null, now: number): PomodoroState | null {
  if (!raw) return null

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null

  const v = value as Record<string, unknown>
  const mode = v.mode
  if (mode !== 'countdown' && mode !== 'stopwatch') return null

  const startedAt = Number(v.startedAt)
  const targetMs = Number(v.targetMs)
  const pausedAccumMs = Number(v.pausedAccumMs)
  const pausedAt = v.pausedAt === null || v.pausedAt === undefined ? null : Number(v.pausedAt)

  if (!Number.isFinite(startedAt) || !Number.isFinite(targetMs) || !Number.isFinite(pausedAccumMs)) {
    return null
  }
  if (targetMs <= 0 || targetMs > POMODORO_MAX_MS) return null
  if (pausedAccumMs < 0) return null
  if (pausedAt !== null && !Number.isFinite(pausedAt)) return null

  // 起点跑到未来：系统时间被改过，算出来的数没有意义
  if (startedAt > now + 1000) return null
  const end = pausedAt ?? now
  if (end - startedAt > STALE_MS) return null

  return { mode, startedAt, targetMs, pausedAccumMs, pausedAt }
}
