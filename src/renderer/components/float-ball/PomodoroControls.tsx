import React from 'react'
import { cn } from '../../lib/utils'
import { Icon } from '../ui/Icon'

interface PomodoroControlsProps {
  /** 控件摆在球的哪一侧（左 = 球在屏幕右半边，往屏幕内侧放） */
  side: 'left' | 'right'
  /** 暂停中时首个图标变「继续」 */
  paused: boolean
  /**
   * 鼠标是否在球上（含本控件）
   *
   * 不直接拿它决定"渲染不渲染"：一直渲染、只切透明度与鼠标响应，
   * 鼠标从球挪到按钮上时才不会中途掉进"两边都不在"的空档。
   * 真正让这条路走得通的，是下面那 8px 内边距（见说明）。
   */
  visible: boolean
  onTogglePause: () => void
  onStop: () => void
}

/**
 * 计时中的悬停控制（卡 32fd35f1）
 *
 * ── 为什么朝球的那一侧要留 8px 内边距 ──
 *
 * 这个控件挂在球的**外侧**（产品口径：鼠标移到球上就出现，不走右键菜单）。
 * 鼠标要从球挪到按钮上，中间那 8px 是陷阱：空隙既不在球里、也不在按钮里，
 * DOM 的 `mouseleave` 会在半路触发 —— 表现是"图标刚要碰到就消失了"。
 *
 * 于是把这段空隙做成控件的**内边距**：它是控件盒子的一部分，照样参与命中
 * 测试，从球到按钮就是一条连着的路。视觉上按钮仍旧离球 8px。
 */
export const PomodoroControls: React.FC<PomodoroControlsProps> = ({
  side,
  paused,
  visible,
  onTogglePause,
  onStop
}) => {
  const toggleLabel = paused ? '继续计时' : '暂停计时'
  const buttonClass =
    'w-7 h-7 rounded-full frosted-glass shadow-float flex items-center justify-center text-text-primary hover:text-accent'

  return (
    <div
      data-testid="pomodoro-controls"
      className={cn(
        'flex flex-col gap-2 transition-opacity duration-150',
        side === 'left' ? 'pr-2' : 'pl-2'
      )}
      style={{ opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none' }}
    >
      <button
        type="button"
        onClick={onTogglePause}
        title={toggleLabel}
        aria-label={toggleLabel}
        className={buttonClass}
      >
        <Icon name={paused ? 'play' : 'pause'} size={14} />
      </button>
      <button
        type="button"
        onClick={onStop}
        title="结束计时"
        aria-label="结束计时"
        className={buttonClass}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}
