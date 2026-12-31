import React from 'react';
import type { AppMode } from '../types';

interface TopModeCapsuleProps {
  mode: AppMode;
  onChangeMode: (next: AppMode) => void;
}

/**
 * Top-center iOS 27 Liquid Glass segmented capsule.
 * Strictly pure text (陪伴 / 交互), zero icons mixed inside,
 * concentric corner radii with spring-animated sliding thumb.
 */
export const TopModeCapsule: React.FC<TopModeCapsuleProps> = ({ mode, onChangeMode }) => {
  return (
    <nav className="top-bar-center" aria-label="模式切换">
      <div className="liquid-glass mode-capsule" data-mode={mode} role="group" aria-label="陪伴与交互模式">
        <div className="mode-capsule__thumb" aria-hidden="true" />
        <button
          type="button"
          className="mode-capsule__btn"
          aria-pressed={mode === 'companion'}
          onClick={() => onChangeMode('companion')}
        >
          陪伴
        </button>
        <button
          type="button"
          className="mode-capsule__btn"
          aria-pressed={mode === 'interactive'}
          onClick={() => onChangeMode('interactive')}
        >
          交互
        </button>
      </div>
    </nav>
  );
};
