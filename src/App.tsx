import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Music,
  Send,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FireworkAudioEngine,
  MUSIC_TRACKS,
  MusicTrackId,
} from './audio/fireworkAudio';
import { TaichungFireworksEngine } from './engine/fireworksEngine';
import { TEXT_PALETTES, TextPaletteId } from './engine/palettes';

const QUICK_WISHES = ['2027 新年快樂', '心想事成', '平安喜樂', '我愛台中'];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TaichungFireworksEngine | null>(null);
  const audioRef = useRef<FireworkAudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioMenuRef = useRef<HTMLDivElement | null>(null);

  const [wishText, setWishText] = useState('2027 新年快樂');
  const [paletteId, setPaletteId] = useState<TextPaletteId>('gold');
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [musicTrack, setMusicTrack] = useState<MusicTrackId>('festive');
  const [customFileName, setCustomFileName] = useState('');
  const [sfxVolume, setSfxVolume] = useState(0.85);
  const [musicVolume, setMusicVolume] = useState(0.6);
  const [autoShow, setAutoShow] = useState(true);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHint, setShowHint] = useState(true);

  // Initialize audio & fireworks canvas engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const audio = new FireworkAudioEngine();
    audioRef.current = audio;

    let initialLaunched = false;
    const triggerOpeningWish = () => {
      if (initialLaunched) return;
      initialLaunched = true;
      window.setTimeout(() => {
        engineRef.current?.launchTextFirework('2027 新年快樂', 'gold');
      }, 450);
    };

    const engine = new TaichungFireworksEngine(canvas, audio, {
      onPhotoReady: () => {
        void document.fonts?.ready.then(triggerOpeningWish).catch(triggerOpeningWish);
      },
    });
    engineRef.current = engine;

    // Fallback in case photo onload fires slowly or cached synchronously
    const fallbackTimer = window.setTimeout(triggerOpeningWish, 1500);

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);

    // Unlock Web Audio cleanly on first pointer/key interaction
    const unlockOnce = () => {
      audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);

    // Fade quiet hint after several seconds
    const hintTimer = window.setTimeout(() => setShowHint(false), 7500);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(hintTimer);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      engine.dispose();
      audio.dispose();
      engineRef.current = null;
      audioRef.current = null;
    };
  }, []);

  // Close music popover on outside click
  useEffect(() => {
    if (!audioMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (audioMenuRef.current && !audioMenuRef.current.contains(e.target as Node)) {
        setAudioMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [audioMenuOpen]);

  const handleCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    audioRef.current?.unlock();
    engineRef.current?.launchAt(e.clientX, e.clientY);
    setShowHint(false);
  }, []);

  const launchWish = useCallback(
    (text?: string, overridePalette?: TextPaletteId) => {
      const finalText = (text ?? wishText).trim() || '2027 新年快樂';
      const finalPalette = overridePalette ?? paletteId;
      audioRef.current?.unlock();
      engineRef.current?.launchTextFirework(finalText, finalPalette);
      setShowHint(false);
    },
    [wishText, paletteId]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    launchWish();
  };

  const toggleSfx = () => {
    audioRef.current?.unlock();
    const next = !sfxEnabled;
    setSfxEnabled(next);
    audioRef.current?.setSfxEnabled(next);
  };

  const toggleMusic = () => {
    audioRef.current?.unlock();
    const next = !musicEnabled;
    setMusicEnabled(next);
    audioRef.current?.setMusicEnabled(next);
  };

  const selectTrack = (track: MusicTrackId) => {
    audioRef.current?.unlock();
    if (track === 'custom' && !customFileName) {
      fileInputRef.current?.click();
      return;
    }
    setMusicTrack(track);
    audioRef.current?.setTrack(track);
    if (!musicEnabled) {
      setMusicEnabled(true);
      audioRef.current?.setMusicEnabled(true);
    }
  };

  const handleFileImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !audioRef.current) return;
    audioRef.current.unlock();
    const name = audioRef.current.loadCustomAudioFile(file);
    setCustomFileName(name);
    setMusicTrack('custom');
    setMusicEnabled(true);
    e.target.value = '';
  };

  const handleSfxVolume = (val: number) => {
    setSfxVolume(val);
    audioRef.current?.setSfxVolume(val);
    if (val > 0 && !sfxEnabled) {
      setSfxEnabled(true);
      audioRef.current?.setSfxEnabled(true);
    }
  };

  const handleMusicVolume = (val: number) => {
    setMusicVolume(val);
    audioRef.current?.setMusicVolume(val);
  };

  const toggleAutoShow = () => {
    audioRef.current?.unlock();
    const next = !autoShow;
    setAutoShow(next);
    engineRef.current?.setAutoShow(next);
  };

  const triggerFinale = () => {
    audioRef.current?.unlock();
    engineRef.current?.launchFinaleSalute();
    setShowHint(false);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen restriction inside sandboxed iframes
    }
  };

  const currentTrackLabel =
    musicTrack === 'custom' && customFileName
      ? customFileName
      : MUSIC_TRACKS.find((t) => t.id === musicTrack)?.label ?? '璀璨序曲';

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#050811] text-stone-100">
      {/* Hidden local audio uploader for custom New Year's music */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleFileImport}
      />

      {/* Full-bleed interactive Huxinting lake & fireworks canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        className="block h-full w-full cursor-crosshair touch-none"
        aria-label="臺中公園湖心亭跨年煙火夜空，點擊任意處施放煙火"
      />

      {/* Subtle top atmospheric scrim for crisp editorial legibility */}
      {!uiHidden && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-[#040712]/72 via-[#040712]/28 to-transparent"
        />
      )}

      {/* Minimal Top Bar */}
      {!uiHidden ? (
        <header className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-7">
          {/* Brand Title — clean unboxed typography */}
          <div className="pointer-events-auto flex min-w-0 items-baseline gap-2.5">
            <h1 className="font-display-tc truncate text-lg font-bold tracking-[0.06em] text-stone-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)] sm:text-[22px]">
              2027 湖心亭跨年煙火
            </h1>
            <span className="hidden text-xs tracking-widest text-amber-200/75 sm:inline whitespace-nowrap shrink-0">
              · 臺中公園
            </span>
          </div>

          {/* Right Functional Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Sound FX Toggle */}
            <button
              type="button"
              onClick={toggleSfx}
              aria-label={sfxEnabled ? '關閉煙火音效' : '開啟煙火音效'}
              title={sfxEnabled ? '關閉煙火音效' : '開啟煙火音效'}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium backdrop-blur-md transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
                sfxEnabled
                  ? 'border-amber-200/30 bg-[#0c1324]/70 text-amber-100 hover:bg-[#141f3a]/80'
                  : 'border-white/12 bg-[#0a0f1c]/55 text-stone-400 hover:text-stone-200'
              }`}
            >
              {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">音效</span>
            </button>

            {/* Music Toggle + Track Popover */}
            <div ref={audioMenuRef} className="relative flex items-center">
              <div
                className={`flex h-9 items-center overflow-hidden rounded-lg border backdrop-blur-md transition-all duration-150 ${
                  musicEnabled
                    ? 'border-amber-200/35 bg-[#0c1324]/78 text-amber-100'
                    : 'border-white/12 bg-[#0a0f1c]/55 text-stone-300'
                }`}
              >
                <button
                  type="button"
                  onClick={toggleMusic}
                  aria-label={musicEnabled ? '暫停跨年配樂' : '播放跨年配樂'}
                  title={musicEnabled ? '暫停跨年配樂' : '播放跨年配樂'}
                  className="flex h-full items-center gap-1.5 px-2.5 text-xs font-medium transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  <Music className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {musicEnabled ? currentTrackLabel.slice(0, 6) : '配樂'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAudioMenuOpen((o) => !o)}
                  aria-label="選擇音樂與音量設定"
                  aria-expanded={audioMenuOpen}
                  className="flex h-full items-center border-l border-white/10 px-1.5 text-stone-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none"
                >
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${audioMenuOpen ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {audioMenuOpen && (
                <div className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-white/15 bg-[#090f1e]/92 p-3 text-left shadow-2xl shadow-black/60 backdrop-blur-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium tracking-wide text-stone-300">
                      跨年配樂
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1 text-[11px] text-amber-200/90 transition-colors hover:text-amber-100 whitespace-nowrap"
                    >
                      <Upload className="h-3 w-3" />
                      匯入音樂
                    </button>
                  </div>

                  <div className="space-y-1">
                    {MUSIC_TRACKS.map((track) => {
                      const active = musicTrack === track.id && musicEnabled;
                      const isSelected = musicTrack === track.id;
                      const sub =
                        track.id === 'custom' && customFileName
                          ? customFileName
                          : track.subtitle;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => selectTrack(track.id)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'bg-amber-300/18 text-amber-100'
                              : isSelected
                              ? 'bg-white/8 text-stone-100 hover:bg-white/12'
                              : 'text-stone-300 hover:bg-white/8 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium">{track.label}</div>
                            <div className="truncate text-[11px] text-stone-400">{sub}</div>
                          </div>
                          {active && (
                            <span className="ml-2 text-[11px] text-amber-200 shrink-0">
                              播放中
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
                    <label className="block">
                      <div className="mb-1 flex items-center justify-between text-[11px] text-stone-300">
                        <span>煙火音效</span>
                        <span className="tabular-nums text-stone-400">
                          {Math.round((sfxEnabled ? sfxVolume : 0) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={sfxEnabled ? sfxVolume : 0}
                        onChange={(e) => handleSfxVolume(Number(e.target.value))}
                        className="firework-slider w-full"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex items-center justify-between text-[11px] text-stone-300">
                        <span>配樂音量</span>
                        <span className="tabular-nums text-stone-400">
                          {Math.round(musicVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={musicVolume}
                        onChange={(e) => handleMusicVolume(Number(e.target.value))}
                        className="firework-slider w-full"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Auto Show Toggle */}
            <button
              type="button"
              onClick={toggleAutoShow}
              aria-pressed={autoShow}
              title={autoShow ? '暫停背景自動施放' : '開啟背景自動施放'}
              className={`hidden h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium backdrop-blur-md transition-all duration-150 sm:flex whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
                autoShow
                  ? 'border-amber-200/25 bg-[#0c1324]/70 text-amber-100 hover:bg-[#141f3a]/80'
                  : 'border-white/12 bg-[#0a0f1c]/55 text-stone-400 hover:text-stone-200'
              }`}
            >
              <span>自動秀</span>
            </button>

            {/* Multi-shell Finale Volley */}
            <button
              type="button"
              onClick={triggerFinale}
              title="五連發齊放"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#0c1324]/65 px-2.5 text-xs font-medium text-stone-100 backdrop-blur-md transition-all duration-150 hover:border-amber-200/35 hover:bg-[#16213d]/80 active:scale-95 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-200" />
              <span className="hidden md:inline">連發</span>
            </button>

            {/* Hide UI for pure scenic viewing */}
            <button
              type="button"
              onClick={() => {
                setUiHidden(true);
                setAudioMenuOpen(false);
              }}
              aria-label="隱藏介面"
              title="隱藏介面"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#0a0f1c]/55 text-stone-300 backdrop-blur-md transition-colors hover:bg-white/12 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? '離開全螢幕' : '全螢幕觀賞'}
              title={isFullscreen ? '離開全螢幕' : '全螢幕觀賞'}
              className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#0a0f1c]/55 text-stone-300 backdrop-blur-md transition-colors hover:bg-white/12 hover:text-white sm:flex shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </header>
      ) : (
        <button
          type="button"
          onClick={() => setUiHidden(false)}
          className="fixed right-4 top-4 z-30 flex h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-[#070b16]/60 px-3 text-xs text-stone-200 backdrop-blur-md transition-all hover:bg-[#0c1324]/85"
        >
          <Eye className="h-3.5 w-3.5" />
          顯示介面
        </button>
      )}

      {/* Subtle transient interactive cue on sky */}
      {!uiHidden && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 bottom-[118px] z-10 flex justify-center transition-opacity duration-700 sm:bottom-[104px] ${
            showHint ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span className="text-xs tracking-wider text-stone-200/80 drop-shadow-[0_1px_8px_rgba(0,0,0,0.9)]">
            點擊夜空任意處也能放煙火
          </span>
        </div>
      )}

      {/* Compact Floating Bottom Control Dock */}
      {!uiHidden && (
        <div className="pb-safe pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 sm:px-6">
          <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-white/14 bg-[#070c18]/76 p-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-3">
            {/* Primary Text Firework Input Row */}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={wishText}
                onChange={(e) => setWishText(e.target.value)}
                maxLength={20}
                placeholder="輸入想施放的祝福文字…"
                aria-label="煙火祝福文字"
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/14 bg-white/[0.06] px-4 text-[15px] font-medium tracking-wide text-stone-50 placeholder:text-stone-400/75 outline-none transition-colors duration-150 focus:border-amber-200/60 focus:bg-white/[0.09]"
              />
              <button
                type="submit"
                className="flex h-11 items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#f8dfa0] to-[#e0a84b] px-5 text-sm font-bold tracking-wider text-[#1a1306] shadow-[0_4px_18px_rgba(240,185,84,0.35)] transition-all duration-150 hover:brightness-105 active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
              >
                <Send className="h-4 w-4" />
                <span>施放</span>
              </button>
            </form>

            {/* Secondary Row: Color Palette Selector & Quick Traditional Chinese Presets */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-0.5">
              {/* Color Style Picker */}
              <div className="flex items-center gap-1.5" role="group" aria-label="煙火色系">
                {TEXT_PALETTES.map((pal) => {
                  const selected = pal.id === paletteId;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setPaletteId(pal.id)}
                      aria-pressed={selected}
                      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-white/14 font-medium text-amber-100'
                          : 'text-stone-400 hover:bg-white/7 hover:text-stone-200'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/25"
                        style={{ background: pal.swatch }}
                      />
                      <span>{pal.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Wish Text Buttons (unboxed typographic separators) */}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto text-xs text-stone-400">
                {QUICK_WISHES.map((phrase, idx) => (
                  <div key={phrase} className="flex items-center gap-2 shrink-0">
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-white/20">
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setWishText(phrase);
                        launchWish(phrase);
                      }}
                      className="transition-colors hover:text-amber-200 whitespace-nowrap"
                    >
                      {phrase}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
