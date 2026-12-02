import React, { useState, useRef, useCallback, useEffect } from 'react'
import { cn } from '../../lib/utils'
import { GlowEffect } from './GlowEffect'
import { UnreadBadge } from '../notification/UnreadBadge'
import { useSettingsStore } from '../../stores/settings.store'
import logoWhite from '../../assets/logo-white.svg'

interface FloatBallCoreProps {
  onClick: () => void
  onDoubleClick: () => void
  onContextMenu: (e: React.MouseEvent) => void
  hasUnread?: boolean
  /**
   * 计时中球心要显示的那串时间（null = 没在计时，回到图标）
   *
   * 为什么不在这里自己读计时状态：这个组件只管"球长什么样"，
   * 计时归 EdgeHide 那一层管（它同时还要管菜单与悬停图标）。
   */
  clockLabel?: string | null
  /**
   * 暂停中：球体压暗一档
   *
   * 计时暂停时数字会停住，但"停住"和"卡住了"在屏幕上是同一个样子 ——
   * 整颗球暗下来才一眼看得出是它自己停的。
   */
  dimmed?: boolean
}

export const FloatBallCore: React.FC<FloatBallCoreProps> = ({
  onClick,
  onDoubleClick,
  onContextMenu,
  hasUnread = false,
  clockLabel = null,
  dimmed = false
}) => {
  const { settings } = useSettingsStore()
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [isHovered, setIsHovered] = useState(false)

  // 单击/双击区分
  const handleClick = useCallback(() => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current)
      clickTimer.current = null
      onDoubleClick()
    } else {
      clickTimer.current = setTimeout(() => {
        clickTimer.current = null
        onClick()
      }, 250)
    }
  }, [onClick, onDoubleClick])

  /**
   * 卸载时清掉待触发的单击定时器（1.0.40）。
   *
   * 不清的话，那 250ms 内组件被卸载（窗口关闭/热重载）后定时器照样触发，
   * 回调里再调 onClick —— 对一个已经不在的悬浮球做事。轻微泄漏，
   * 但在开发期频繁热重载时会累积成一批悬挂回调。
   */
  useEffect(() => {
    return () => {
      if (clickTimer.current) {
        clearTimeout(clickTimer.current)
        clickTimer.current = null
      }
    }
  }, [])

  const size = settings.floatBallSize
  const opacity = settings.floatBallOpacity

  return (
    <div
      className={cn(
        'relative rounded-full flex items-center justify-center cursor-pointer',
        'frosted-glass shadow-float',
        'transition-all duration-200',
        isHovered && 'scale-110 shadow-card-hover'
      )}
      style={{
        width: size,
        height: size,
        // 严格使用用户设定值（默认 1 = 完全不透明），悬停反馈交给缩放与阴影
        // 暂停中再压一档：见 dimmed
        opacity: dimmed ? opacity * 0.6 : opacity,
        // 球体主色由设置项驱动
        // null = 跟随全局强调色（2026-09-25）
        backgroundColor: settings.floatBallColor ?? 'var(--color-accent)'
      }}
      onClick={handleClick}
      onContextMenu={onContextMenu}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* 光晕 */}
      {hasUnread && settings.floatBallShowGlow && <GlowEffect />}

      {/*
        中央内容：计时中显示时间，平时显示图标（两者在 48px 的球里放不下，只能二选一）。

        字号只能跟着球径走（球是用户可调的，36–64px），所以这里是行内值 ——
        与上面那个图标同一个做法。`tabular-nums` 不是装饰：数字不等宽时，
        秒数每跳一下整串都会左右抖。
      */}
      {clockLabel ? (
        <span
          data-testid="float-ball-clock"
          className="pointer-events-none select-none text-white font-medium tabular-nums leading-none"
          style={{ fontSize: Math.round(size * 0.28) }}
        >
          {clockLabel}
        </span>
      ) : (
        settings.floatBallShowIcon && (
          <img
            src={settings.appIcon || logoWhite}
            alt=""
            draggable={false}
            style={{ width: size * 0.82, height: size * 0.82 }}
            className={cn(
              'pointer-events-none select-none',
              settings.appIcon && 'rounded-full object-contain bg-white'
            )}
          />
        )
      )}

      {/* 未读红点 */}
      {hasUnread && <UnreadBadge />}
    </div>
  )
}
