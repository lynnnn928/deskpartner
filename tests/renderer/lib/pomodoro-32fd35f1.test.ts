import { describe, expect, it } from 'vitest'
import {
  POMODORO_DEFAULT_MINUTES,
  POMODORO_MAX_MS,
  clampMinutes,
  clockLabel,
  elapsedMs,
  formatSeconds,
  isFinished,
  isPaused,
  parseStoredPomodoro,
  pauseTimer,
  resumeTimer,
  serializePomodoro,
  startTimer
} from '../../../src/renderer/lib/pomodoro'

/**
 * 番茄钟计时算法（卡 32fd35f1）
 *
 * 这一层的判据集中在两件事上：
 *  ① **显示由起点现算** —— 秒数不是被谁一格一格加上去的，所以系统睡眠、
 *     主线程卡顿、应用重启都不会让计时偏掉；
 *  ② **一律按分钟** —— 上限 99 分钟且不进位成小时，`99:00` 是最长的形态。
 */
const MIN = 60_000

describe('番茄钟：时间格式化（一律分:秒，不进位成小时）', () => {
  it('不足一分钟、整分钟、上限都排得下', () => {
    expect(formatSeconds(0)).toBe('0:00')
    expect(formatSeconds(59)).toBe('0:59')
    expect(formatSeconds(65)).toBe('1:05')
    expect(formatSeconds(25 * 60)).toBe('25:00')
    expect(formatSeconds(99 * 60)).toBe('99:00')
  })

  it('没有小时这一档：100 分钟也照样写成 100:00（上限挡住它，但格式不撒谎）', () => {
    expect(formatSeconds(100 * 60)).toBe('100:00')
  })
})

describe('番茄钟：分钟数夹取', () => {
  it('1–99，四舍五入；不是数就回默认值', () => {
    expect(clampMinutes(0)).toBe(1)
    expect(clampMinutes(-5)).toBe(1)
    expect(clampMinutes(200)).toBe(99)
    expect(clampMinutes(25.6)).toBe(26)
    expect(clampMinutes(Number.NaN)).toBe(POMODORO_DEFAULT_MINUTES)
  })
})

describe('番茄钟：两种计时的形状', () => {
  it('倒计时的上限是选的分钟数，正向计时的上限是 99 分钟', () => {
    expect(startTimer('countdown', 25, 1000).targetMs).toBe(25 * MIN)
    expect(startTimer('stopwatch', 25, 1000).targetMs).toBe(POMODORO_MAX_MS)
    expect(POMODORO_MAX_MS).toBe(99 * MIN)
  })

  it('起点就是传进来的那一刻，没有"已经过了多少秒"这种东西', () => {
    const state = startTimer('countdown', 25, 1_700_000_000_000)
    expect(state.startedAt).toBe(1_700_000_000_000)
    expect(state.pausedAccumMs).toBe(0)
    expect(state.pausedAt).toBeNull()
    expect(Object.keys(state).sort()).toEqual(
      ['mode', 'pausedAccumMs', 'pausedAt', 'startedAt', 'targetMs'].sort()
    )
  })
})

describe('番茄钟：显示由起点现算，不是逐秒累加', () => {
  it('倒计时：走了多久就剩多少，与"谁在数"无关', () => {
    const start = 1_700_000_000_000
    const state = startTimer('countdown', 25, start)
    expect(clockLabel(state, start)).toBe('25:00')
    expect(clockLabel(state, start + 65_000)).toBe('23:55')
    // 中间"没人看着"（应用没跑、主线程序列被卡住）也不影响：问的是现在几点
    expect(clockLabel(state, start + 20 * MIN)).toBe('5:00')
  })

  it('倒计时按下那一瞬间是 25:00，不是 24:59（两个方向的取整不一样）', () => {
    const start = 1_700_000_000_000
    const state = startTimer('countdown', 25, start)
    // 还剩 1499.999 秒 —— 取下限会写成 1499，看起来"一开始就偷吃了一秒"
    expect(clockLabel(state, start + 1)).toBe('25:00')
    expect(clockLabel(state, start + 999)).toBe('25:00')
    expect(clockLabel(state, start + 1000)).toBe('24:59')
  })

  it('正向计时：从 0:00 往上走，到 99:00 夹住', () => {
    const start = 1_700_000_000_000
    const state = startTimer('stopwatch', 25, start)
    expect(clockLabel(state, start)).toBe('0:00')
    expect(clockLabel(state, start + 65_000)).toBe('1:05')
    expect(clockLabel(state, start + 300 * MIN)).toBe('99:00')
  })

  it('倒计时到 0 就停住，不会变成负数', () => {
    const start = 1_700_000_000_000
    const state = startTimer('countdown', 25, start)
    expect(clockLabel(state, start + 25 * MIN)).toBe('0:00')
    expect(clockLabel(state, start + 90 * MIN)).toBe('0:00')
    expect(isFinished(state, start + 90 * MIN)).toBe(true)
  })
})

describe('番茄钟：暂停是"扣掉一段"，不是"停住计数"', () => {
  it('暂停期间怎么走，数字都不动', () => {
    const start = 1_700_000_000_000
    const running = startTimer('countdown', 25, start)
    const paused = pauseTimer(running, start + MIN)
    expect(isPaused(paused)).toBe(true)
    expect(clockLabel(paused, start + MIN)).toBe('24:00')
    expect(clockLabel(paused, start + 60 * MIN)).toBe('24:00')
    expect(elapsedMs(paused, start + 60 * MIN)).toBe(MIN)
  })

  it('继续之后把停住的那一段扣掉', () => {
    const start = 1_700_000_000_000
    const paused = pauseTimer(startTimer('countdown', 25, start), start + MIN)
    const resumed = resumeTimer(paused, start + 10 * MIN)
    expect(isPaused(resumed)).toBe(false)
    expect(resumed.pausedAccumMs).toBe(9 * MIN)
    // 又走了 2 分钟 → 只算 3 分钟
    expect(clockLabel(resumed, start + 12 * MIN)).toBe('22:00')
  })

  it('重复暂停／继续不会把累计算乱', () => {
    const start = 1_700_000_000_000
    const paused = pauseTimer(startTimer('stopwatch', 25, start), start + MIN)
    expect(pauseTimer(paused, start + 2 * MIN)).toBe(paused)
    const resumed = resumeTimer(paused, start + 5 * MIN)
    expect(resumeTimer(resumed, start + 9 * MIN)).toBe(resumed)
    expect(resumed.pausedAccumMs).toBe(4 * MIN)
  })
})

describe('番茄钟：读回上一次的计时', () => {
  const now = 1_700_000_000_000
  const valid = serializePomodoro(startTimer('countdown', 25, now - 5 * MIN))

  it('形状对、且不过期 → 接着走', () => {
    const restored = parseStoredPomodoro(valid, now)
    expect(restored).not.toBeNull()
    expect(clockLabel(restored!, now)).toBe('20:00')
  })

  it('空、坏 JSON、形状不对、模式不认识 → 当作没有', () => {
    expect(parseStoredPomodoro(null, now)).toBeNull()
    expect(parseStoredPomodoro('{', now)).toBeNull()
    expect(parseStoredPomodoro('[]', now)).toBeNull()
    expect(parseStoredPomodoro('{"mode":"timer"}', now)).toBeNull()
    expect(
      parseStoredPomodoro(JSON.stringify({ mode: 'countdown', startedAt: now, targetMs: 0 }), now)
    ).toBeNull()
    expect(
      parseStoredPomodoro(
        JSON.stringify({ mode: 'countdown', startedAt: now, targetMs: MIN, pausedAccumMs: -1 }),
        now
      )
    ).toBeNull()
  })

  it('隔得太久（上次没关干净）→ 丢掉，不要挂一个走了一天的秒表', () => {
    const stale = serializePomodoro(startTimer('stopwatch', 25, now - 13 * 60 * MIN))
    expect(parseStoredPomodoro(stale, now)).toBeNull()
  })

  it('暂停了两天的计时照样接得上：按"停住的那一刻"算，不按现在算', () => {
    const paused = pauseTimer(startTimer('countdown', 25, now - 13 * 60 * MIN), now - 13 * 60 * MIN + MIN)
    const restored = parseStoredPomodoro(serializePomodoro(paused), now)
    expect(restored).not.toBeNull()
    expect(isPaused(restored!)).toBe(true)
  })

  it('起点跑到未来（系统时间被改过）→ 当作没有', () => {
    const future = serializePomodoro(startTimer('countdown', 25, now + 60 * MIN))
    expect(parseStoredPomodoro(future, now)).toBeNull()
  })
})
