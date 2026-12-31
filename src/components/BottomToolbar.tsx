import React from 'react';
import {
  Fish,
  Hand,
  Pause,
  PawPrint,
  Play,
  Smile,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppMode, AudioSettings, CatAction, InteractiveTool, PomodoroState } from '../types';

interface BottomToolbarProps {
  mode: AppMode;
  activeTool: InteractiveTool;
  action: CatAction;
  companionStatus: string;
  idleFaded: boolean;
  audio: AudioSettings;
  pomodoro: PomodoroState;
  onSelectTool: (tool: InteractiveTool) => void;
  onFeedFish: () => void;
  onHighFive: () => void;
  onPlayfulTrick: () => void;
  onQuickTogglePurr: () => void;
  onTogglePomodoro: () => void;
  onOpenSettings: () => void;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Bottom-center floating dynamic dock (NOT a full-width bar).
 * - Interactive Mode: pure-icon floating pill (抚摸, 逗猫棒, 小鱼干, 招财举爪, 伸懒腰/打滚卖萌)
 * - Companion Mode: pure-icon quick capsule + SEPARATE pure-text status/Pomodoro pill
 *   (strictly obeying Apple HIG / PRD rule: never mix text & icons in the same capsule!)
 */
export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  mode,
  activeTool,
  action,
  companionStatus,
  idleFaded,
  audio,
  pomodoro,
  onSelectTool,
  onFeedFish,
  onHighFive,
  onPlayfulTrick,
  onQuickTogglePurr,
  onTogglePomodoro,
  onOpenSettings,
}) => {
  const purrPlaying = !audio.muted && (audio.ambient.purr || audio.ambient.rain || audio.ambient.fireplace);
  const timerActiveOrUsed =
    pomodoro.running || pomodoro.remainingSeconds !== pomodoro.durationMinutes * 60;

  return (
    <footer
      className="bottom-dock-wrap"
      data-idle-faded={mode === 'companion' && idleFaded ? 'true' : 'false'}
      aria-label={mode === 'interactive' ? '互动工具栏' : '陪伴状态栏'}
    >
      {mode === 'interactive' ? (
        <div className="liquid-glass tool-dock" role="toolbar" aria-label="撸猫互动工具与动作">
          <button
            type="button"
            className="tool-dock__btn"
            aria-label="抚摸猫咪（摸头、挠下巴、点耳朵、捏尾巴或轻触肚子）"
            title="抚摸互动"
            aria-pressed={activeTool === 'pet' && action !== 'high_five' && action !== 'bow_stretch' && action !== 'roll_cute' && action !== 'eat_fish'}
            onClick={() => onSelectTool('pet')}
          >
            <Hand size={20} strokeWidth={1.85} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="tool-dock__btn"
            aria-label="逗猫棒（移动鼠标逗猫触发星星眼扑击）"
            title="逗猫棒"
            aria-pressed={activeTool === 'teaser'}
            onClick={() => onSelectTool('teaser')}
          >
            <Sparkles size={20} strokeWidth={1.85} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="tool-dock__btn"
            aria-label="投喂小鱼干"
            title="投喂小鱼干"
            aria-pressed={action === 'eat_fish'}
            onClick={onFeedFish}
          >
            <Fish size={20} strokeWidth={1.85} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="tool-dock__btn"
            aria-label="招财举爪求抱抱"
            title="招财举爪"
            aria-pressed={action === 'high_five'}
            onClick={onHighFive}
          >
            <PawPrint size={20} strokeWidth={1.85} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="tool-dock__btn"
            aria-label="猫式伸懒腰与开心打滚卖萌"
            title="伸懒腰 / 打滚"
            aria-pressed={action === 'bow_stretch' || action === 'roll_cute'}
            onClick={onPlayfulTrick}
          >
            <Smile size={20} strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          {/* Separate Pure-Icon Capsule */}
          <div className="liquid-glass companion-icon-pill" role="group" aria-label="快捷声音与番茄钟开关">
            <button
              type="button"
              className="companion-icon-btn"
              aria-label={purrPlaying ? '关闭陪伴呼噜白噪音' : '开启陪伴呼噜白噪音'}
              aria-pressed={purrPlaying}
              title={purrPlaying ? '关闭白噪音' : '开启呼噜声'}
              onClick={onQuickTogglePurr}
            >
              {purrPlaying ? (
                <Volume2 size={18} strokeWidth={1.9} aria-hidden="true" />
              ) : (
                <VolumeX size={18} strokeWidth={1.9} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="companion-icon-btn"
              aria-label={pomodoro.running ? '暂停番茄钟' : '开始专注番茄钟'}
              aria-pressed={pomodoro.running}
              title={pomodoro.running ? '暂停专注' : '开始专注'}
              onClick={onTogglePomodoro}
            >
              {pomodoro.running ? (
                <Pause size={17} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Play size={17} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Separate Pure-Text Status / Tabular-Nums Pomodoro Capsule */}
          <button
            type="button"
            className="liquid-glass companion-status-pill"
            aria-label="打开白噪音与专注番茄钟面板"
            onClick={onOpenSettings}
          >
            {timerActiveOrUsed ? formatClock(pomodoro.remainingSeconds) : companionStatus}
          </button>
        </>
      )}
    </footer>
  );
};
