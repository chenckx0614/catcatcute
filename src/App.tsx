import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AmbientSoundId,
  AppMode,
  AudioSettings,
  CatAction,
  CatModelId,
  CatSkinId,
  CatZone,
  InteractionFeedback,
  InteractiveTool,
  PomodoroState,
} from './types';
import { getModelPreset } from './scene/catSkins';
import { soundEngine } from './audio/soundEngine';
import { CatScene } from './scene/CatScene';
import { TopModeCapsule } from './components/TopModeCapsule';
import { ActivePanel, TopRightControls } from './components/TopRightControls';
import { BottomToolbar } from './components/BottomToolbar';
import { FeedbackToast } from './components/FeedbackToast';

const INITIAL_AUDIO: AudioSettings = {
  muted: false,
  masterVolume: 0.8,
  ambient: {
    purr: false,
    rain: false,
    fireplace: false,
  },
  ambientVolumes: {
    purr: 0.85,
    rain: 0.58,
    fireplace: 0.52,
  },
  sfxEnabled: true,
};

const INITIAL_POMODORO: PomodoroState = {
  running: false,
  durationMinutes: 25,
  remainingSeconds: 25 * 60,
  completedCount: 0,
};

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

export const App: React.FC = () => {
  const isDark = useMediaQuery('(prefers-color-scheme: dark)');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const [mode, setMode] = useState<AppMode>('companion');
  const [activeTool, setActiveTool] = useState<InteractiveTool>('pet');
  const [modelId, setModelId] = useState<CatModelId>('clay_toon');
  const [skinId, setSkinId] = useState<CatSkinId>('orange');
  const [action, setAction] = useState<CatAction>('sleep');
  const [companionStatus, setCompanionStatus] = useState<string>('打盹陪伴中');
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [audio, setAudio] = useState<AudioSettings>(INITIAL_AUDIO);
  const [pomodoro, setPomodoro] = useState<PomodoroState>(INITIAL_POMODORO);
  const [glassFrost, setGlassFrost] = useState<number>(0.5);
  const [feedTrigger, setFeedTrigger] = useState<number>(0);
  const [idleFaded, setIdleFaded] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<InteractionFeedback | null>(null);

  const trickToggleRef = useRef<boolean>(false);

  const actionResetTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef<number>(1);
  const toastClearRef = useRef<number | null>(null);

  const showFeedback = useCallback(
    (text: string, kind: InteractionFeedback['kind'] = 'calm') => {
      const id = toastIdRef.current++;
      setFeedback({ id, text, kind });
      if (toastClearRef.current) window.clearTimeout(toastClearRef.current);
      toastClearRef.current = window.setTimeout(() => {
        setFeedback((curr) => (curr?.id === id ? null : curr));
      }, 2200);
    },
    []
  );

  // Sync Liquid Glass frost CSS variable
  useEffect(() => {
    document.documentElement.style.setProperty('--glass-frost', String(glassFrost));
  }, [glassFrost]);

  // Sync Web Audio Engine settings
  useEffect(() => {
    soundEngine.applySettings(audio);
  }, [audio]);

  // Preload & unlock real cat audio buffers on first user interaction anywhere
  useEffect(() => {
    const unlockOnce = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      soundEngine.dispose();
    };
  }, []);

  // Companion mode idle auto-fade timer (fades bottom controls softly after 3.8s stillness)
  useEffect(() => {
    if (mode !== 'companion' || activePanel !== null) {
      setIdleFaded(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      return;
    }

    const resetIdle = () => {
      setIdleFaded(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => {
        setIdleFaded(true);
      }, 3800);
    };

    resetIdle();
    window.addEventListener('pointermove', resetIdle, { passive: true });
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle);

    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener('pointermove', resetIdle);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, [mode, activePanel]);

  // Escape closes any open popover panel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePanel(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Pomodoro tick interval
  useEffect(() => {
    if (!pomodoro.running) return;
    const id = window.setInterval(() => {
      setPomodoro((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          soundEngine.playChime();
          showFeedback('专注时间到！休息一下摸摸小猫吧～', 'calm');
          return {
            ...prev,
            running: false,
            remainingSeconds: prev.durationMinutes * 60,
            completedCount: prev.completedCount + 1,
          };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomodoro.running, showFeedback]);

  const scheduleActionReturn = useCallback(
    (delayMs: number, fallbackAction: CatAction) => {
      if (actionResetTimerRef.current) window.clearTimeout(actionResetTimerRef.current);
      actionResetTimerRef.current = window.setTimeout(() => {
        setAction(fallbackAction);
      }, delayMs);
    },
    []
  );

  // Smooth Mode Switch (always triggers transitional animation, zero teleport!)
  const handleChangeMode = useCallback(
    (next: AppMode) => {
      if (next === mode) return;
      soundEngine.playGlassTap();
      setActivePanel(null);
      if (actionResetTimerRef.current) window.clearTimeout(actionResetTimerRef.current);

      setMode(next);
      if (next === 'interactive') {
        setActiveTool('pet');
        setAction('waking_up');
        soundEngine.playMeow('chirp');
        showFeedback('起身啦，试着摸头、挠下巴或挥动逗猫棒～', 'play');
      } else {
        setActiveTool('pet');
        setAction('lying_down');
        soundEngine.setPettingPurr(false);
        showFeedback('蜷缩趴好，安静陪你专注～', 'calm');
      }
    },
    [mode, showFeedback]
  );

  const handleActionSettled = useCallback((settled: CatAction) => {
    setAction(settled);
  }, []);

  // Anatomical zone interactions (head, chin, ears, back, belly, tail)
  const handleZoneInteract = useCallback(
    (zone: CatZone) => {
      soundEngine.unlock();
      if (mode === 'companion') {
        soundEngine.setPettingPurr(true);
        showFeedback('睡梦中发出了暖暖的呼噜声…', 'love');
        window.setTimeout(() => soundEngine.setPettingPurr(false), 1800);
        return;
      }

      if (zone === 'head') {
        setAction('pet_head');
        soundEngine.playMeow('happy');
        showFeedback('呼噜呼噜～ 摸摸头好舒服', 'love');
        scheduleActionReturn(2200, 'idle');
      } else if (zone === 'chin') {
        setAction('pet_chin');
        soundEngine.playMeow('chirp');
        showFeedback('抬起下巴，继续挠挠～', 'love');
        scheduleActionReturn(2200, 'idle');
      } else if (zone === 'ears') {
        setAction('ear_flick');
        soundEngine.playMeow('chirp');
        showFeedback('抖抖耳朵歪头杀：喵？', 'play');
        scheduleActionReturn(2000, 'idle');
      } else if (zone === 'back') {
        setAction('pet_back');
        soundEngine.playMeow('happy');
        showFeedback('顺顺背，尾巴开心得翘起来啦', 'love');
        scheduleActionReturn(2100, 'idle');
      } else if (zone === 'tail') {
        setAction('tail_surprise');
        soundEngine.playMeow('grumpy');
        showFeedback('哎呀！尾巴被偷捏了一下！', 'play');
        scheduleActionReturn(1800, 'idle');
      } else if (zone === 'belly') {
        setAction('belly_resist');
        soundEngine.setPettingPurr(false);
        soundEngine.playMeow('grumpy');
        showFeedback(
          modelId === 'clay_toon'
            ? '肚皮是禁区！怒目兔兔蹬腿！'
            : '肚皮不能乱摸哦！瞬间飞机耳警告～',
          'resist'
        );
        scheduleActionReturn(1850, 'idle');
      }
    },
    [mode, modelId, scheduleActionReturn, showFeedback]
  );

  const handlePetStateChange = useCallback((petting: boolean) => {
    soundEngine.setPettingPurr(petting);
  }, []);

  const handleSelectTool = useCallback(
    (tool: InteractiveTool) => {
      soundEngine.playGlassTap();
      setActiveTool(tool);
      if (tool === 'teaser') {
        setAction('teaser_chase');
        showFeedback('移动鼠标晃动逗猫棒，小猫会扑过来哦～', 'play');
      } else if (tool === 'pet') {
        setAction('idle');
        showFeedback('轻点或抚摸小猫的头、下巴、后背或肚皮', 'love');
      }
    },
    [showFeedback]
  );

  const handleFeedFish = useCallback(() => {
    soundEngine.playGlassTap();
    setActiveTool('pet');
    setFeedTrigger((n) => n + 1);
    setAction('eat_fish');
    soundEngine.playMeow('treat');
    window.setTimeout(() => soundEngine.playMunch(), 460);
    showFeedback(
      modelId === 'clay_toon'
        ? '星星眼上线！啊呜啊呜吃小鱼干～'
        : '低头香香地吃小鱼干～',
      'treat'
    );
    scheduleActionReturn(2950, 'idle');
  }, [modelId, scheduleActionReturn, showFeedback]);

  const handleHighFive = useCallback(() => {
    soundEngine.playGlassTap();
    setActiveTool('pet');
    setAction('high_five');
    soundEngine.playMeow('happy');
    if (modelId === 'clay_toon') {
      showFeedback('招财举爪求抱抱！喵呜～', 'love');
      scheduleActionReturn(2650, 'idle');
    } else {
      showFeedback('乖巧坐好，静静望着你～', 'love');
      scheduleActionReturn(4200, 'idle');
    }
  }, [modelId, scheduleActionReturn, showFeedback]);

  const handlePlayfulTrick = useCallback(() => {
    soundEngine.playGlassTap();
    setActiveTool('pet');
    trickToggleRef.current = !trickToggleRef.current;
    if (trickToggleRef.current) {
      setAction('bow_stretch');
      soundEngine.playMeow('chirp');
      showFeedback(
        modelId === 'clay_toon' ? '标准猫式大伸懒腰～ 哈啊～' : '趴下来舒展前爪伸个懒腰～',
        'calm'
      );
      scheduleActionReturn(modelId === 'clay_toon' ? 2800 : 4800, 'idle');
    } else {
      setAction('roll_cute');
      soundEngine.playMeow('happy');
      soundEngine.setPettingPurr(true);
      window.setTimeout(() => soundEngine.setPettingPurr(false), 2600);
      showFeedback(
        modelId === 'clay_toon' ? '开心打滚踩奶卖萌～' : '坐下来优雅舔爪洗脸中～',
        'love'
      );
      scheduleActionReturn(modelId === 'clay_toon' ? 2800 : 4800, 'idle');
    }
  }, [modelId, scheduleActionReturn, showFeedback]);

  const handleSelectModel = useCallback(
    (id: CatModelId) => {
      soundEngine.playGlassTap();
      setModelId(id);
      if (mode === 'interactive') {
        soundEngine.playMeow('chirp');
        setAction('curious_tilt');
        scheduleActionReturn(1600, 'idle');
      }
      showFeedback(`已切换为「${getModelPreset(id).name}」`, 'calm');
    },
    [mode, scheduleActionReturn, showFeedback]
  );

  const handleTeaserBat = useCallback(() => {
    if (Math.random() < 0.45) {
      soundEngine.playMeow('chirp');
    }
  }, []);

  const handleToggleSfx = useCallback(() => {
    soundEngine.unlock();
    setAudio((prev) => ({ ...prev, muted: false, sfxEnabled: !prev.sfxEnabled }));
  }, []);

  // Audio controls
  const handleToggleAmbient = useCallback((id: AmbientSoundId) => {
    soundEngine.unlock();
    soundEngine.playGlassTap();
    setAudio((prev) => ({
      ...prev,
      muted: false,
      ambient: {
        ...prev.ambient,
        [id]: !prev.ambient[id],
      },
    }));
  }, []);

  const handleQuickTogglePurr = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playGlassTap();
    setAudio((prev) => {
      const anyOn = !prev.muted && (prev.ambient.purr || prev.ambient.rain || prev.ambient.fireplace);
      if (anyOn) {
        return { ...prev, muted: true };
      }
      const hadAnyTrack = prev.ambient.purr || prev.ambient.rain || prev.ambient.fireplace;
      return {
        ...prev,
        muted: false,
        ambient: hadAnyTrack ? prev.ambient : { ...prev.ambient, purr: true },
      };
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.playGlassTap();
    setAudio((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleChangeVolume = useCallback((v: number) => {
    setAudio((prev) => ({ ...prev, muted: v === 0, masterVolume: v }));
  }, []);

  // Pomodoro controls
  const handleTogglePomodoro = useCallback(() => {
    soundEngine.playGlassTap();
    setPomodoro((prev) => ({ ...prev, running: !prev.running }));
  }, []);

  const handleResetPomodoro = useCallback(() => {
    soundEngine.playGlassTap();
    setPomodoro((prev) => ({
      ...prev,
      running: false,
      remainingSeconds: prev.durationMinutes * 60,
    }));
  }, []);

  const handleSelectPomodoroDuration = useCallback((minutes: number) => {
    soundEngine.playGlassTap();
    setPomodoro((prev) => ({
      ...prev,
      running: false,
      durationMinutes: minutes,
      remainingSeconds: minutes * 60,
    }));
  }, []);

  const handleSelectSkin = useCallback(
    (id: CatSkinId) => {
      soundEngine.playGlassTap();
      setSkinId(id);
      if (mode === 'interactive') {
        soundEngine.playMeow('chirp');
      }
    },
    [mode]
  );

  const handleTogglePanel = useCallback((panel: 'skins' | 'settings') => {
    soundEngine.playGlassTap();
    setActivePanel((curr) => (curr === panel ? null : panel));
  }, []);

  return (
    <main className="app-shell">
      <CatScene
        mode={mode}
        activeTool={activeTool}
        modelId={modelId}
        skinId={skinId}
        action={action}
        feedTrigger={feedTrigger}
        isDark={isDark}
        reducedMotion={reducedMotion}
        onZoneInteract={handleZoneInteract}
        onPetStateChange={handlePetStateChange}
        onTeaserBat={handleTeaserBat}
        onActionSettled={handleActionSettled}
        onCompanionStatusChange={setCompanionStatus}
      />

      <TopModeCapsule mode={mode} onChangeMode={handleChangeMode} />

      <TopRightControls
        activePanel={activePanel}
        onTogglePanel={handleTogglePanel}
        onClosePanel={() => setActivePanel(null)}
        modelId={modelId}
        onSelectModel={handleSelectModel}
        skinId={skinId}
        onSelectSkin={handleSelectSkin}
        audio={audio}
        onToggleAmbient={handleToggleAmbient}
        onToggleMute={handleToggleMute}
        onToggleSfx={handleToggleSfx}
        onChangeVolume={handleChangeVolume}
        pomodoro={pomodoro}
        onTogglePomodoro={handleTogglePomodoro}
        onResetPomodoro={handleResetPomodoro}
        onSelectPomodoroDuration={handleSelectPomodoroDuration}
        glassFrost={glassFrost}
        onChangeGlassFrost={setGlassFrost}
      />

      <FeedbackToast feedback={feedback} />

      <BottomToolbar
        mode={mode}
        activeTool={activeTool}
        action={action}
        companionStatus={companionStatus}
        idleFaded={idleFaded}
        audio={audio}
        pomodoro={pomodoro}
        onSelectTool={handleSelectTool}
        onFeedFish={handleFeedFish}
        onHighFive={handleHighFive}
        onPlayfulTrick={handlePlayfulTrick}
        onQuickTogglePurr={handleQuickTogglePurr}
        onTogglePomodoro={handleTogglePomodoro}
        onOpenSettings={() => handleTogglePanel('settings')}
      />
    </main>
  );
};
