import React, { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '../lib/utils'
import { invoke } from '../lib/ipc-client'
import { Slider } from '../components/ui/Slider'
import { Button } from '../components/ui/Button'
import {
  POMODORO_DEFAULT_MINUTES,
  POMODORO_MAX_MINUTES,
  POMODORO_MIN_MINUTES,
  type PomodoroMode
} from '../lib/pomodoro'

const MODES: { value: PomodoroMode; label: string }[] = [
  { value: 'countdown', label: '倒计时' },
  { value: 'stopwatch', label: '正向计时' }
]

/**
 * 番茄钟窗口（卡 32fd35f1）
 *
 * ── 为什么它必须是一个独立窗口 ──
 *
 * 悬浮球窗口设了 `focusable: false`（见 windows.ts 的 createFloatBallWindow），
 * 它拿不到键盘焦点：在里面画一条拖动条，方向键推不动、光标也进不去。
 * 快速面板当年单独开一个窗口，正是同一个原因。
 *
 * ── 它只做一件事：把选择交给主进程 ──
 *
 * 这个窗口不持有计时状态（那是悬浮球窗口的事，它才是显示时间的那一个）。
 * 点「开始」＝ invoke 一条命令，主进程关掉本窗口并把命令转给球窗口。
 */
const PomodoroDialog: React.FC = () => {
  const [mode, setMode] = useState<PomodoroMode>('countdown')
  const [minutes, setMinutes] = useState(POMODORO_DEFAULT_MINUTES)
  const [busy, setBusy] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

  const close = useCallback(() => {
    void invoke('window:hidePomodoro')
  }, [])

  /**
   * 窗口高度贴着内容走
   *
   * 正向计时少一行时长，卡片就矮一截。窗口是透明的，多出来的空白区照样
   * 吃鼠标 —— 猜一个"够大的固定高度"会在没人察觉的情况下挡住下面的窗口
   * （与快速新增、提醒横幅同一条理由），所以量完上报。
   */
  useEffect(() => {
    const height = cardRef.current?.getBoundingClientRect().height
    if (height && height > 0) {
      void invoke('window:fitPomodoroDialog', { height: Math.ceil(height) })
    }
  }, [mode])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  const start = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      await invoke('pomodoro:start', { mode, minutes })
    } finally {
      setBusy(false)
    }
  }, [busy, mode, minutes])

  return (
    <div className="w-screen h-screen p-2">
      <div ref={cardRef} className="frosted-glass rounded-card shadow-float p-4">
        <div className="text-label font-semibold text-text-primary mb-3">番茄钟</div>

        <div className="flex bg-black/5 rounded-button p-0.5 gap-0.5">
          {MODES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setMode(item.value)}
              aria-pressed={mode === item.value}
              className={cn(
                'flex-1 py-1.5 text-label rounded-button transition-colors',
                mode === item.value
                  ? 'bg-accent text-white'
                  : 'text-text-secondary hover:text-text-primary'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {mode === 'countdown' && (
          <div className="mt-4">
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-label text-text-secondary">时长</span>
              <span className="text-label font-semibold text-text-primary tabular-nums">
                {minutes} 分钟
              </span>
            </div>
            <Slider
              value={minutes}
              min={POMODORO_MIN_MINUTES}
              max={POMODORO_MAX_MINUTES}
              onChange={setMinutes}
              showValue={false}
              className="w-full"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={close}>
            取消
          </Button>
          <Button variant="primary" size="sm" onClick={start}>
            开始
          </Button>
        </div>
      </div>
    </div>
  )
}

export default PomodoroDialog
