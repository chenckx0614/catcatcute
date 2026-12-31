import React from 'react';
import {
  Cat,
  CloudRain,
  Flame,
  HeartHandshake,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AmbientSoundId, AudioSettings, CatModelId, CatSkinId, PomodoroState } from '../types';
import { CAT_MODELS, CAT_SKINS } from '../scene/catSkins';

export type ActivePanel = 'skins' | 'settings' | null;

interface TopRightControlsProps {
  activePanel: ActivePanel;
  onTogglePanel: (panel: 'skins' | 'settings') => void;
  onClosePanel: () => void;
  modelId: CatModelId;
  onSelectModel: (id: CatModelId) => void;
  skinId: CatSkinId;
  onSelectSkin: (id: CatSkinId) => void;
  audio: AudioSettings;
  onToggleAmbient: (id: AmbientSoundId) => void;
  onToggleMute: () => void;
  onToggleSfx: () => void;
  onChangeVolume: (v: number) => void;
  pomodoro: PomodoroState;
  onTogglePomodoro: () => void;
  onResetPomodoro: () => void;
  onSelectPomodoroDuration: (minutes: number) => void;
  glassFrost: number;
  onChangeGlassFrost: (v: number) => void;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Top-right circular Liquid Glass controls (pure icons with aria-label)
 * and Elevated secondary panels (strictly NO glass-on-glass inside panels).
 */
export const TopRightControls: React.FC<TopRightControlsProps> = ({
  activePanel,
  onTogglePanel,
  onClosePanel,
  modelId,
  onSelectModel,
  skinId,
  onSelectSkin,
  audio,
  onToggleAmbient,
  onToggleMute,
  onToggleSfx,
  onChangeVolume,
  pomodoro,
  onTogglePomodoro,
  onResetPomodoro,
  onSelectPomodoroDuration,
  glassFrost,
  onChangeGlassFrost,
}) => {
  const hasActiveAmbient =
    !audio.muted && (audio.ambient.purr || audio.ambient.rain || audio.ambient.fireplace);

  return (
    <>
      <div className="top-bar-right">
        <button
          type="button"
          className="liquid-glass icon-glass-btn"
          aria-label="切换猫咪花色"
          aria-expanded={activePanel === 'skins'}
          aria-haspopup="dialog"
          onClick={() => onTogglePanel('skins')}
        >
          <Cat size={20} strokeWidth={1.85} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="liquid-glass icon-glass-btn"
          aria-label="白噪音、番茄钟与玻璃质感设置"
          aria-expanded={activePanel === 'settings'}
          aria-haspopup="dialog"
          onClick={() => onTogglePanel('settings')}
        >
          {audio.muted ? (
            <VolumeX size={20} strokeWidth={1.85} aria-hidden="true" />
          ) : (
            <SlidersHorizontal size={19} strokeWidth={1.85} aria-hidden="true" />
          )}
          {(hasActiveAmbient || pomodoro.running) && (
            <span className="icon-glass-btn__dot" aria-hidden="true" />
          )}
        </button>
      </div>

      {activePanel !== null && (
        <div
          className="sheet-backdrop"
          aria-hidden="true"
          onClick={onClosePanel}
        />
      )}

      {activePanel === 'skins' && (
        <section
          className="elevated-sheet"
          role="dialog"
          aria-label="选择猫咪模型与花色"
        >
          <div className="sheet-header">
            <h2 className="sheet-title">切换猫咪</h2>
            <span className="sheet-subtitle">4 套独立 3D 模型</span>
          </div>

          <div className="setting-section-label">
            <span>选择独立 3D 品种模型</span>
          </div>
          <div className="model-grid" role="group" aria-label="选择猫咪 3D 建模">
            {CAT_MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                className="model-card"
                aria-pressed={modelId === m.id}
                onClick={() => onSelectModel(m.id)}
              >
                <div className="skin-swatches" aria-hidden="true">
                  {m.swatchColors.map((hex, i) => (
                    <span
                      key={i}
                      className="skin-swatch-dot"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <span className="model-card__name">{m.name}</span>
                <span className="model-card__desc">{m.subtitle}</span>
              </button>
            ))}
          </div>

          {modelId === 'clay_toon' ? (
            <>
              <div className="setting-section-label">
                <span>黏土手办花色</span>
              </div>
              <div className="skin-grid">
                {CAT_SKINS.map((skin, idx) => {
                  const isLastOdd = CAT_SKINS.length % 2 === 1 && idx === CAT_SKINS.length - 1;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      className={`skin-card ${isLastOdd ? 'skin-card--wide' : ''}`}
                      aria-pressed={skinId === skin.id}
                      onClick={() => onSelectSkin(skin.id)}
                    >
                      <div className="skin-swatches" aria-hidden="true">
                        {skin.swatchColors.map((hex, i) => (
                          <span
                            key={i}
                            className="skin-swatch-dot"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div className="skin-card__meta">
                        <span className="skin-card__name">{skin.name}</span>
                        <span className="skin-card__desc">{skin.subtitle}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="credit-note">
              当前为独立写实品种建模与原生 2K 毛色贴图；切换回「黏土手办猫」可自由更换 5 套卡通黏土花色。
            </p>
          )}

          <p className="credit-note">
            卡通模型基于 Omabuarts Studio “Toon Cat FREE” (CC-BY-4.0) 3.7 万面细分；橘幼猫 / 蓝波斯 / 暹罗猫雕塑模型源自 animaJS (MIT)。
          </p>
        </section>
      )}

      {activePanel === 'settings' && (
        <section
          className="elevated-sheet"
          role="dialog"
          aria-label="声音、专注计时与界面设置"
        >
          <div className="sheet-header">
            <h2 className="sheet-title">声音与陪伴设置</h2>
            <div className="pomo-actions">
              <button
                type="button"
                className="pomo-btn"
                onClick={onToggleSfx}
                aria-pressed={audio.sfxEnabled}
              >
                {audio.sfxEnabled ? '猫声开' : '猫声关'}
              </button>
              <button
                type="button"
                className="pomo-btn"
                onClick={onToggleMute}
                aria-pressed={audio.muted}
              >
                {audio.muted ? '已静音' : '声音开'}
              </button>
            </div>
          </div>

          {/* Ambient Sound Chips */}
          <div className="setting-section-label">
            <span>环境白噪音</span>
            <Volume2 size={14} strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div className="sound-pills">
            <button
              type="button"
              className="sound-chip"
              aria-pressed={audio.ambient.purr}
              onClick={() => onToggleAmbient('purr')}
            >
              <HeartHandshake size={17} strokeWidth={1.85} aria-hidden="true" />
              <span>呼噜声</span>
            </button>
            <button
              type="button"
              className="sound-chip"
              aria-pressed={audio.ambient.rain}
              onClick={() => onToggleAmbient('rain')}
            >
              <CloudRain size={17} strokeWidth={1.85} aria-hidden="true" />
              <span>细雨声</span>
            </button>
            <button
              type="button"
              className="sound-chip"
              aria-pressed={audio.ambient.fireplace}
              onClick={() => onToggleAmbient('fireplace')}
            >
              <Flame size={17} strokeWidth={1.85} aria-hidden="true" />
              <span>暖炉声</span>
            </button>
          </div>

          <div className="slider-row">
            <div className="slider-row__head">
              <label htmlFor="master-volume">整体音量</label>
              <span className="slider-row__value">{Math.round(audio.masterVolume * 100)}%</span>
            </div>
            <input
              id="master-volume"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={audio.masterVolume}
              onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
              className="ios-slider"
            />
          </div>

          <div className="sheet-divider" />

          {/* Pomodoro Focus Timer */}
          <div className="setting-section-label">
            <span>专注番茄钟</span>
            <span className="slider-row__value">
              已完成 {pomodoro.completedCount} 次
            </span>
          </div>
          <div className="pomo-row">
            <span className="pomo-time">{formatClock(pomodoro.remainingSeconds)}</span>
            <div className="pomo-actions">
              <button
                type="button"
                className="pomo-btn pomo-btn--primary"
                onClick={onTogglePomodoro}
              >
                {pomodoro.running ? '暂停' : '开始'}
              </button>
              <button type="button" className="pomo-btn" onClick={onResetPomodoro}>
                重置
              </button>
            </div>
          </div>

          <div className="pomo-presets" role="group" aria-label="选择番茄钟时长">
            {[15, 25, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                className="pomo-preset-btn"
                aria-pressed={pomodoro.durationMinutes === mins}
                onClick={() => onSelectPomodoroDuration(mins)}
              >
                {mins} 分钟
              </button>
            ))}
          </div>

          <div className="sheet-divider" />

          {/* iOS 27 System-style Liquid Glass Opacity Calibration */}
          <div className="slider-row">
            <div className="slider-row__head">
              <label htmlFor="glass-frost">玻璃通透度</label>
              <span className="slider-row__value">
                {glassFrost < 0.35 ? '偏透' : glassFrost > 0.65 ? '偏磨砂' : '标准'}
              </span>
            </div>
            <input
              id="glass-frost"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={glassFrost}
              onChange={(e) => onChangeGlassFrost(parseFloat(e.target.value))}
              className="ios-slider"
            />
          </div>
        </section>
      )}
    </>
  );
};
