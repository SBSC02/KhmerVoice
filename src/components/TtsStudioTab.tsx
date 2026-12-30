import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Code2,
  Download,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { WaveformCanvas } from './WaveformCanvas';
import { buildEffectiveStyle, formatTime } from '../lib/audio';
import { KHMER_SAMPLES, STYLE_PRESETS, TRANSLATIONS, VOCAL_TAGS } from '../lib/i18n';
import type { GenerationClip, Language, TtsModelId, VoiceRecord } from '../types';

interface TtsStudioTabProps {
  lang: Language;
  voices: VoiceRecord[];
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
  onGoToClone: () => void;
  history: GenerationClip[];
  activeClip: GenerationClip | null;
  onSelectClip: (clip: GenerationClip, autoPlay?: boolean) => void;
  onClearHistory: () => void;
  onGenerate: (params: {
    text: string;
    voiceId: string;
    model: TtsModelId;
    style: string;
    pacing: number;
  }) => Promise<void>;
  isGenerating: boolean;
  error: string | null;
  onDismissError: () => void;
  autoPlaySignal: number;
  incomingText?: string | null;
  incomingTextSignal?: number;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5] as const;

export function TtsStudioTab({
  lang,
  voices,
  selectedVoiceId,
  onSelectVoice,
  onGoToClone,
  history,
  activeClip,
  onSelectClip,
  onClearHistory,
  onGenerate,
  isGenerating,
  error,
  onDismissError,
  autoPlaySignal,
  incomingText,
  incomingTextSignal = 0,
}: TtsStudioTabProps) {
  const t = TRANSLATIONS[lang];

  const [text, setText] = useState<string>(KHMER_SAMPLES.greeting);
  const [model, setModel] = useState<TtsModelId>('gemini-3.8-flash-tts');
  const [style, setStyle] = useState<string>(STYLE_PRESETS[0].style);
  const [pacing, setPacing] = useState<number>(1.0);
  const [showPayload, setShowPayload] = useState(false);

  useEffect(() => {
    if (incomingTextSignal > 0 && typeof incomingText === 'string' && incomingText.trim()) {
      setText(incomingText.trim().slice(0, 2000));
    }
  }, [incomingText, incomingTextSignal]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const clonedVoices = voices.filter((v) => v.type === 'replicated' || v.type === 'prompted');
  const prebuiltVoices = voices.filter((v) => v.type === 'prebuilt');

  const estimatedSec = Math.max(
    0,
    Math.round(text.replace(/<[^>]+>/g, '').trim().length / 12 / pacing)
  );
  const pacingLabel =
    pacing < 0.9 ? t.pacingSlow : pacing > 1.12 ? t.pacingFast : t.pacingNormal;

  const effectiveStyle = buildEffectiveStyle(style, pacing);

  const payloadPreview = {
    endpoint: 'POST /v1beta/interactions (proxied via POST /api/tts/generate)',
    model,
    input: [
      {
        type: 'text',
        text: text.trim(),
        ...(effectiveStyle
          ? {
              annotations: [
                {
                  type: 'speech_metadata',
                  style: effectiveStyle,
                },
              ],
            }
          : {}),
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [{ voice: selectedVoiceId }],
    },
    store: false,
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeClip) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    audio.src = activeClip.url;
    audio.playbackRate = playbackRate;
    setCurrentTime(0);
    setDuration(activeClip.duration || 0);

    if (autoPlaySignal > 0) {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      setIsPlaying(false);
    }
  }, [activeClip, autoPlaySignal]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }
    const tick = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
        if (Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
          setDuration(audioRef.current.duration);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying]);

  const handleInsertTag = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => `${prev} ${tag}`.slice(0, 2000));
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)} ${tag} ${text.slice(end)}`.replace(/\s{2,}/g, ' ').slice(0, 2000);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = Math.min(next.length, start + tag.length + 2);
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !activeClip) return;
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !activeClip) return;
    const targetDur =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : activeClip.duration;
    if (targetDur > 0) {
      audio.currentTime = ratio * targetDur;
      setCurrentTime(audio.currentTime);
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  };

  const handleDownloadWav = () => {
    if (!activeClip) return;
    const a = document.createElement('a');
    a.href = activeClip.url;
    const safeName = activeClip.voiceId.replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `khmer_tts_${safeName}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(duration);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        className="hidden"
      />

      {/* Left Column: Script & Synthesis Controls */}
      <div className="lg:col-span-7 space-y-5">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="leading-snug">{error}</p>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-medium text-rose-700 hover:text-rose-900 whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Script Editor Card */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t.scriptTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.scriptHint}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setText(KHMER_SAMPLES.greeting)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {t.sampleGreeting}
              </button>
              <button
                type="button"
                onClick={() => setText(KHMER_SAMPLES.news)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {t.sampleNews}
              </button>
              <button
                type="button"
                onClick={() => setText(KHMER_SAMPLES.promo)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                {t.samplePromo}
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 2000))}
            rows={5}
            maxLength={2000}
            placeholder={t.scriptPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none p-4 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors resize-y"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">{t.vocalTags}</span>
              {VOCAL_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleInsertTag(tag)}
                  className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] transition-colors whitespace-nowrap shrink-0"
                >
                  {tag}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 text-xs text-slate-500 tabular-nums">
              <span>
                <strong className="text-slate-800 font-semibold">{text.length}</strong> / 2,000
              </span>
              <span aria-hidden="true">·</span>
              <span>~{estimatedSec}s</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setText('')}
                disabled={!text}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 disabled:opacity-40 transition-colors whitespace-nowrap"
                title={t.clearText}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearText}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Controls Card */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="studio-voice-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.selectVoice}
              </label>
              <div className="flex gap-2">
                <select
                  id="studio-voice-select"
                  value={selectedVoiceId}
                  onChange={(e) => onSelectVoice(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3 py-2.5 text-sm font-medium text-slate-900"
                >
                  {clonedVoices.length > 0 && (
                    <optgroup label={t.clonedGroup}>
                      {clonedVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={t.prebuiltGroup}>
                    {prebuiltVoices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <button
                  type="button"
                  onClick={onGoToClone}
                  title={t.newVoiceBtn}
                  className="px-3 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 text-indigo-700 transition-colors shrink-0 flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="studio-model-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.selectModel}
              </label>
              <select
                id="studio-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value as TtsModelId)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3 py-2.5 text-sm font-medium text-slate-900"
              >
                <option value="gemini-3.8-flash-tts">{t.modelFlashLabel}</option>
                <option value="gemini-3.8-flash-lite-tts">{t.modelLiteLabel}</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="studio-style-input"
                className="text-xs font-semibold text-slate-700"
              >
                {t.deliveryStyle}
              </label>
              <span className="text-xs text-slate-400">{t.optional}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {STYLE_PRESETS.map((preset) => {
                const isActive = style.trim() === preset.style;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setStyle(preset.style)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    {lang === 'km' ? preset.labelKm : preset.labelEn}
                  </button>
                );
              })}
            </div>
            <input
              id="studio-style-input"
              type="text"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              placeholder={t.stylePlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex-1 max-w-xs">
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="studio-pacing" className="font-semibold text-slate-700">
                  {t.pacing}
                </label>
                <span className="font-medium text-indigo-700 tabular-nums">
                  {pacingLabel} ({pacing.toFixed(2)}x)
                </span>
              </div>
              <input
                id="studio-pacing"
                type="range"
                min={0.75}
                max={1.35}
                step={0.05}
                value={pacing}
                onChange={(e) => setPacing(parseFloat(e.target.value))}
                className="w-full studio-slider cursor-pointer"
              />
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={() =>
                onGenerate({
                  text,
                  voiceId: selectedVoiceId,
                  model,
                  style,
                  pacing,
                })
              }
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.generatingBtn}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>{t.generateBtn}</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Right Column: Audio Output Player & History */}
      <div className="lg:col-span-5 space-y-5">
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-indigo-600" />
              <span>{t.outputPlayer}</span>
            </h2>
            <span className="text-xs text-slate-500 font-medium tabular-nums">
              {activeClip ? t.wavReadyLabel : t.readyLabel}
            </span>
          </div>

          <div className="rounded-xl bg-slate-900 p-4 mb-4">
            <WaveformCanvas
              peaks={activeClip?.peaks || []}
              progress={progress}
              dark
              height={56}
              interactive={Boolean(activeClip)}
              onSeek={handleSeek}
              ariaLabel="Output audio waveform"
            />
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              <span>{formatTime(currentTime)}</span>
              <span className="truncate text-slate-300">
                {activeClip
                  ? `${activeClip.voiceName} · ${activeClip.model.replace('gemini-3.8-', '')}`
                  : t.noClipYet}
              </span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={!activeClip}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center transition-colors shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCycleSpeed}
                className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-mono text-xs font-medium text-slate-700 tabular-nums transition-colors whitespace-nowrap"
                title="Playback speed"
              >
                {playbackRate.toFixed(playbackRate === 1 || playbackRate === 1.5 ? 1 : 2)}x
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadWav}
              disabled={!activeClip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.downloadWav}</span>
            </button>
          </div>

          <div className="mt-4 pt-3.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowPayload((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600 transition-colors"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{showPayload ? t.hidePayload : t.inspectPayload}</span>
            </button>
            {showPayload && (
              <pre className="mt-2.5 p-3.5 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
                {JSON.stringify(payloadPreview, null, 2)}
              </pre>
            )}
          </div>
        </section>

        {/* Generation History */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h3 className="text-sm font-semibold text-slate-900">{t.historyTitle}</h3>
            <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span>
                {history.length} {history.length === 1 ? 'clip' : 'clips'}
              </span>
              {history.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-slate-500 hover:text-rose-600 transition-colors"
                  >
                    {t.clearHistory}
                  </button>
                </>
              )}
            </div>
          </div>

          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-7 text-center text-xs text-slate-500 leading-relaxed">
              {t.historyEmpty}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto -mx-2 px-2">
              {history.map((clip) => {
                const isSelected = activeClip?.id === clip.id;
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => onSelectClip(clip, true)}
                    className={`w-full text-left py-3 px-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-slate-900 truncate">
                          {clip.voiceName}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 tabular-nums shrink-0">
                          {formatTime(clip.duration)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">{clip.text}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums truncate">
                        {clip.model.replace('gemini-3.8-', '')} · {clip.timestamp}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-full border border-slate-200 bg-white text-indigo-600 flex items-center justify-center shrink-0">
                      <Play className="w-3.5 h-3.5 ml-0.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
