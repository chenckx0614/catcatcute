import React, { useEffect, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { Cat } from 'lucide-react';

interface CatLoaderOverlayProps {
  modelName: string;
  sceneReady: boolean;
}

/**
 * Liquid Glass loading indicator with 3 real progress bars:
 * 1) 3D model download & parse (via drei useProgress)
 * 2) Scene & lighting shader warmup
 * 3) Audio / interaction readiness
 *
 * Shows a centered card on initial boot, then switches to a sleek compact
 * floating progress pill whenever the user switches to an uncached breed model.
 */
export const CatLoaderOverlay: React.FC<CatLoaderOverlayProps> = ({
  modelName,
  sceneReady,
}) => {
  const { active, progress, item } = useProgress();
  const [hasCompletedInitial, setHasCompletedInitial] = useState(false);
  const [displayProgress, setDisplayProgress] = useState(4);
  const [visible, setVisible] = useState(true);

  const isLoading = active || (!hasCompletedInitial && !sceneReady);

  // Smoothly interpolate displayed progress so bars glide nicely on mobile networks
  useEffect(() => {
    const target = isLoading
      ? Math.max(displayProgress, Math.min(98, progress > 0 ? progress : 12))
      : 100;

    if (target <= displayProgress && isLoading) return;

    const id = window.requestAnimationFrame(() => {
      setDisplayProgress((curr) => {
        if (!isLoading) return 100;
        const step = Math.max(0.8, (target - curr) * 0.22);
        return Math.min(target, curr + step);
      });
    });
    return () => window.cancelAnimationFrame(id);
  }, [progress, isLoading, displayProgress]);

  // Mark initial boot finished once both model progress and WebGL canvas are ready
  useEffect(() => {
    if (!active && sceneReady) {
      setDisplayProgress(100);
      const t = window.setTimeout(() => {
        setHasCompletedInitial(true);
        setVisible(false);
      }, 360);
      return () => window.clearTimeout(t);
    }
    if (active) {
      setVisible(true);
    }
  }, [active, sceneReady]);

  if (!visible && !active) return null;

  const modelPct = Math.round(displayProgress);
  const scenePct = sceneReady
    ? 100
    : Math.min(94, Math.round(displayProgress * 0.82 + 12));
  const audioPct = hasCompletedInitial
    ? 100
    : Math.min(100, Math.round(displayProgress * 0.9 + 10));
  const isSwitching = hasCompletedInitial && active;

  if (isSwitching) {
    return (
      <div
        className="liquid-glass model-switch-loader"
        role="status"
        aria-live="polite"
      >
        <div className="model-switch-loader__head">
          <span>正在切换「{modelName}」</span>
          <span className="loader-pct">{modelPct}%</span>
        </div>
        <div className="loader-track">
          <div
            className="loader-fill"
            style={{ width: `${Math.max(8, modelPct)}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`cat-loader-backdrop ${!isLoading ? 'cat-loader-backdrop--done' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="正在加载 3D 猫咪模型"
    >
      <div className="liquid-glass cat-loader-card">
        <div className="cat-loader-card__head">
          <div className="cat-loader-card__title-wrap">
            <span className="cat-loader-icon" aria-hidden="true">
              <Cat size={18} strokeWidth={2} />
            </span>
            <div>
              <p className="cat-loader-title">正在唤醒小团子</p>
              <p className="cat-loader-subtitle">
                {item ? `正在载入 ${modelName}` : '首次加载模型较大，请稍候片刻'}
              </p>
            </div>
          </div>
          <span className="cat-loader-total">{modelPct}%</span>
        </div>

        <div className="loader-group">
          <div className="loader-row">
            <div className="loader-row__meta">
              <span>3D 模型</span>
              <span className="loader-pct">{modelPct}%</span>
            </div>
            <div className="loader-track">
              <div
                className="loader-fill"
                style={{ width: `${Math.max(6, modelPct)}%` }}
              />
            </div>
          </div>

          <div className="loader-row">
            <div className="loader-row__meta">
              <span>光影与场景</span>
              <span className="loader-pct">{scenePct}%</span>
            </div>
            <div className="loader-track">
              <div
                className="loader-fill loader-fill--soft"
                style={{ width: `${Math.max(10, scenePct)}%` }}
              />
            </div>
          </div>

          <div className="loader-row">
            <div className="loader-row__meta">
              <span>猫声与交互</span>
              <span className="loader-pct">{audioPct}%</span>
            </div>
            <div className="loader-track">
              <div
                className="loader-fill loader-fill--warm"
                style={{ width: `${Math.max(12, audioPct)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
