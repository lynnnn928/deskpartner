import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import { EdgeHide } from '../../../src/renderer/components/float-ball/EdgeHide'
import { useSettingsStore } from '../../../src/renderer/stores/settings.store'
import { usePomodoroStore, POMODORO_STORAGE_KEY } from '../../../src/renderer/stores/pomodoro.store'
import { startTimer } from '../../../src/renderer/lib/pomodoro'

/**
 * 悬浮球番茄钟（卡 32fd35f1）
 *
 * 判据（都在这一个文件里可观测）：
 *  1. 右键菜单第一项是「番茄钟」，点它去开番茄钟窗口（带球的坐标）；
 *  2. 计时中菜单里**不再有**「番茄钟」——控制权那时在悬停图标上；
 *  3. 计时中球里显示时间、图标让位；那串数字**由起点现算**（把起点拨到
 *     65 秒前，球上就该是 23:55／1:05，而不是从 0 重新数）；
 *  4. 鼠标移到球上，暂停／结束两个图标才出现（默认是透明且不吃鼠标的）；
 *  5. 暂停后首个图标变「继续」；点「结束」球回到图标、状态清空。
 *
 * ⚠️ 这个组件调的是 `window.api.invoke`（不是 ipc-client 的 invoke），
 * 所以桩要挂在 window.api 上；happy-dom 没有布局，任何"量出来多宽"的判据
 * 都不在这里做（那些在 src/main/windows.ts 一侧）。
 */
const calls: { channel: string; input: unknown }[] = []

const noop = () => {}

function renderBall() {
  return render(
    <EdgeHide
      onClick={noop}
      onDoubleClick={noop}
      onShowKanban={noop}
      onShowSettings={noop}
      onQuit={noop}
    />
  )
}

/** 右键球打开菜单（菜单挂在触发器的 contextmenu 上） */
function openMenu(container: HTMLElement) {
  const ball = container.querySelector('.cursor-pointer') as HTMLElement
  act(() => {
    fireEvent.contextMenu(ball)
  })
}

/** 把状态直接摆成"起点在 65 秒前"，模拟走了一分多钟 */
function seed(startedAt: number, patch: Partial<PomodoroState> = {}) {
  const base = startTimer('countdown', 25, startedAt)
  act(() => {
    usePomodoroStore.setState({ pomodoro: { ...base, ...patch } })
  })
}

beforeEach(() => {
  calls.length = 0
  cleanup()
  window.localStorage.clear()
  usePomodoroStore.setState({ pomodoro: null })
  ;(window as unknown as { api: unknown }).api = {
    invoke: async (channel: string, input: unknown) => {
      calls.push({ channel, input })
      return { ok: true, data: undefined }
    },
    on: () => () => {}
  }
})

afterEach(() => {
  // 先卸载再改 store：组件还挂着时直接 setState 会被 React 记一笔"没包在 act 里"
  cleanup()
  usePomodoroStore.setState({ pomodoro: null })
})

describe('番茄钟（32fd35f1）：入口', () => {
  it('右键菜单第一项是「番茄钟」，点它去开番茄钟窗口并带上球的坐标', () => {
    const { container } = renderBall()
    openMenu(container)

    expect(screen.getByText('番茄钟')).toBeTruthy()

    act(() => {
      fireEvent.click(screen.getByText('番茄钟'))
    })

    const shown = calls.filter((c) => c.channel === 'window:showPomodoro')
    expect(shown.length).toBe(1)
    expect(shown[0].input).toHaveProperty('anchor')
  })

  it('计时中菜单里不再有「番茄钟」：控制权在悬停图标上，不留第二个入口', () => {
    const { container } = renderBall()
    seed(Date.now())

    openMenu(container)

    expect(screen.queryByText('番茄钟')).toBeNull()
    // 其余三项照旧
    expect(screen.getByText(/打开看板/)).toBeTruthy()
    expect(screen.getByText(/设置/)).toBeTruthy()
    expect(screen.getByText(/退出/)).toBeTruthy()
  })
})

describe('番茄钟（32fd35f1）：球里那串数字', () => {
  it('倒计时显示剩下的时间，图标让位', () => {
    const { container } = renderBall()
    expect(container.querySelector('img')).toBeTruthy()

    seed(Date.now())

    expect(screen.getByTestId('float-ball-clock').textContent).toBe('25:00')
    expect(container.querySelector('img'), '计时时球里还留着图标').toBeNull()
  })

  it('数字由起点现算：起点拨到 65 秒前，倒计时就该是 23:55', () => {
    renderBall()
    seed(Date.now() - 65_000)
    expect(screen.getByTestId('float-ball-clock').textContent).toBe('23:55')
  })

  it('正向计时是往上走：同一条起点，显示 1:05', () => {
    renderBall()
    const startedAt = Date.now() - 65_000
    act(() => {
      usePomodoroStore.setState({ pomodoro: startTimer('stopwatch', 25, startedAt) })
    })
    expect(screen.getByTestId('float-ball-clock').textContent).toBe('1:05')
  })

  it('字号跟着球径走（36→10px / 48→13px / 64→18px）', () => {
    renderBall()
    seed(Date.now())

    const fontSizeAt = (size: number) => {
      act(() => {
        useSettingsStore.setState({
          settings: { ...useSettingsStore.getState().settings, floatBallSize: size }
        })
      })
      return (screen.getByTestId('float-ball-clock') as HTMLElement).style.fontSize
    }

    expect(fontSizeAt(36)).toBe('10px')
    expect(fontSizeAt(48)).toBe('13px')
    expect(fontSizeAt(64)).toBe('18px')
  })
})

describe('番茄钟（32fd35f1）：悬停图标', () => {
  it('没计时的时候不出现', () => {
    const { container } = renderBall()
    const root = container.firstChild as HTMLElement
    act(() => {
      fireEvent.mouseEnter(root)
    })
    expect(screen.queryByTestId('pomodoro-controls')).toBeNull()
  })

  it('计时中鼠标移上去才出现（之前是透明的、也不吃鼠标）', () => {
    const { container } = renderBall()
    seed(Date.now())
    const root = container.firstChild as HTMLElement

    const before = screen.getByTestId('pomodoro-controls')
    expect(before.style.opacity).toBe('0')
    expect(before.style.pointerEvents).toBe('none')

    act(() => {
      fireEvent.mouseEnter(root)
    })

    const after = screen.getByTestId('pomodoro-controls')
    expect(after.style.opacity).toBe('1')
    expect(after.style.pointerEvents).toBe('auto')
    expect(screen.getByLabelText('暂停计时')).toBeTruthy()
    expect(screen.getByLabelText('结束计时')).toBeTruthy()
  })

  it('点「暂停」后图标变「继续」，状态里记下暂停的那一刻', () => {
    const { container } = renderBall()
    seed(Date.now())
    act(() => {
      fireEvent.mouseEnter(container.firstChild as HTMLElement)
    })
    const ball = container.querySelector('.cursor-pointer') as HTMLElement
    expect(ball.style.opacity, '计时中不该是暗的').toBe('1')

    act(() => {
      fireEvent.click(screen.getByLabelText('暂停计时'))
    })

    expect(typeof usePomodoroStore.getState().pomodoro?.pausedAt).toBe('number')
    expect(screen.getByLabelText('继续计时')).toBeTruthy()
    expect(screen.queryByLabelText('暂停计时')).toBeNull()
    // 暂停时球体压暗一档：「停住」和「卡住了」在屏幕上否则是同一个样子
    expect(ball.style.opacity).toBe('0.6')
  })

  it('点「结束」：图标消失、球回到原样、状态与存档一起清空', () => {
    const { container } = renderBall()
    seed(Date.now())
    act(() => {
      fireEvent.mouseEnter(container.firstChild as HTMLElement)
    })

    act(() => {
      fireEvent.click(screen.getByLabelText('结束计时'))
    })

    expect(screen.queryByTestId('pomodoro-controls')).toBeNull()
    expect(screen.queryByTestId('float-ball-clock')).toBeNull()
    expect(container.querySelector('img')).toBeTruthy()
    expect(usePomodoroStore.getState().pomodoro).toBeNull()
    expect(window.localStorage.getItem(POMODORO_STORAGE_KEY)).toBeNull()
  })
})

describe('番茄钟（32fd35f1）：计时状态落在 localStorage', () => {
  it('开始计时写存档、暂停改存档 —— 存的是起点，重启才接得上', () => {
    renderBall()

    act(() => {
      usePomodoroStore.getState().start('countdown', 25)
    })

    const stored = JSON.parse(window.localStorage.getItem(POMODORO_STORAGE_KEY) as string)
    expect(stored.mode).toBe('countdown')
    expect(stored.targetMs).toBe(25 * 60_000)
    expect(typeof stored.startedAt).toBe('number')
    expect(stored.pausedAt).toBeNull()

    const before = stored.startedAt
    act(() => {
      usePomodoroStore.getState().pause()
    })
    const afterPause = JSON.parse(window.localStorage.getItem(POMODORO_STORAGE_KEY) as string)
    expect(afterPause.startedAt, '暂停不该改写起点').toBe(before)
    expect(typeof afterPause.pausedAt).toBe('number')
  })
})

describe('番茄钟（32fd35f1）：心跳只在跑着的时候跳', () => {
  it('走一分钟就少一分钟，暂停之后十分钟都不动', () => {
    vi.useFakeTimers()
    try {
      const { container } = renderBall()
      seed(Date.now())
      act(() => {
        fireEvent.mouseEnter(container.firstChild as HTMLElement)
      })
      const label = () => screen.getByTestId('float-ball-clock').textContent
      expect(label()).toBe('25:00')

      act(() => {
        vi.advanceTimersByTime(60_000)
      })
      expect(label(), '心跳没在走').toBe('24:00')

      act(() => {
        fireEvent.click(screen.getByLabelText('暂停计时'))
      })
      const frozen = label()
      act(() => {
        vi.advanceTimersByTime(600_000)
      })
      expect(label(), '暂停之后数字还在动').toBe(frozen)
    } finally {
      vi.useRealTimers()
    }
  })
})
