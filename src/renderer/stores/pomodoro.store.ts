import { create } from 'zustand'
import {
  parseStoredPomodoro,
  pauseTimer,
  resumeTimer,
  serializePomodoro,
  startTimer,
  type PomodoroMode,
  type PomodoroState
} from '../lib/pomodoro'

/**
 * 计时状态（卡 32fd35f1）
 *
 * ── 为什么是 localStorage，不是设置项 ──
 *
 * 设置项落盘要同时改四处（types/settings.ts、settings.repository.ts 的
 * flatten／fillDefaults／getDefaultSettings、settings.store.ts），而这东西
 * 的性质是「**此刻的桌面状态**」——与 floatBallPosition 同类，不是偏好配置。
 * 仓库里这条边界已经成文：QuickAddForm 的"上次选的项目"就明确写了
 * "这是入口的习惯，不是偏好配置"，走的是同一个出口。
 *
 * ── 跨窗口怎么同步 ──
 *
 * 弹窗是独立窗口，有自己的渲染进程，内存状态不通。它只发一条命令
 * （`pomodoro:start`），主进程转发成 `event:pomodoroStart` 给悬浮球窗口 ——
 * 状态的家始终在悬浮球这边（它才是显示时间、也是唯一常驻的那个）。
 */
export const POMODORO_STORAGE_KEY = 'deskpartner.pomodoro'

function readStored(): PomodoroState | null {
  if (typeof window === 'undefined') return null
  try {
    return parseStoredPomodoro(window.localStorage.getItem(POMODORO_STORAGE_KEY), Date.now())
  } catch {
    return null
  }
}

function writeStored(state: PomodoroState | null): void {
  if (typeof window === 'undefined') return
  try {
    if (state) window.localStorage.setItem(POMODORO_STORAGE_KEY, serializePomodoro(state))
    else window.localStorage.removeItem(POMODORO_STORAGE_KEY)
  } catch {
    /* 存不进去的后果只是"这次重启接不上"，不该让计时本身崩掉 */
  }
}

interface PomodoroStoreState {
  /** null = 没在计时 */
  pomodoro: PomodoroState | null
  start: (mode: PomodoroMode, minutes: number) => void
  pause: () => void
  resume: () => void
  stop: () => void
}

export const usePomodoroStore = create<PomodoroStoreState>()((set, get) => ({
  /* 挂载即读回上一轮：存的是起点，所以"接着走"不需要额外机制 */
  pomodoro: readStored(),

  start: (mode, minutes) => {
    const next = startTimer(mode, minutes, Date.now())
    writeStored(next)
    set({ pomodoro: next })
  },

  pause: () => {
    const current = get().pomodoro
    if (!current) return
    const next = pauseTimer(current, Date.now())
    writeStored(next)
    set({ pomodoro: next })
  },

  resume: () => {
    const current = get().pomodoro
    if (!current) return
    const next = resumeTimer(current, Date.now())
    writeStored(next)
    set({ pomodoro: next })
  },

  stop: () => {
    writeStored(null)
    set({ pomodoro: null })
  }
}))
