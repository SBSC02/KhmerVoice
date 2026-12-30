import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Copy,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { WaveformCanvas } from './WaveformCanvas';
import {
  convertBlobTo24kWav,
  copyToClipboard,
  formatBytes,
  formatTime,
} from '../lib/audio';
import { CONSENT_PHRASE, TRANSLATIONS } from '../lib/i18n';
import type { ConvertedAudio, Language, VoiceRecord } from '../types';

interface CloneVoiceTabProps {
  lang: Language;
  onVoiceCreated: (voice: VoiceRecord) => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'error' | 'warning') => void;
}

type CaptureSlot = 'ref' | 'consent';

export function CloneVoiceTab({ lang, onVoiceCreated, onNotify }: CloneVoiceTabProps) {
  const t = TRANSLATIONS[lang];

  const [voiceName, setVoiceName] = useState('');
  const [storeMode, setStoreMode] = useState<'stateful' | 'stateless'>('stateful');
  const [languageCode, setLanguageCode] = useState('km-KH');

  const [refAudio, setRefAudio] = useState<ConvertedAudio | null>(null);
  const [consentAudio, setConsentAudio] = useState<ConvertedAudio | null>(null);

  const [convertingSlot, setConvertingSlot] = useState<CaptureSlot | null>(null);
  const [recordingSlot, setRecordingSlot] = useState<CaptureSlot | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>([]);

  const [playingSlot, setPlayingSlot] = useState<CaptureSlot | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      stopActiveStream();
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
  }, []);

  const stopActiveStream = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (recorderRef.current) {
      recorderRef.current.ondataavailable = null;
      recorderRef.current.onstop = null;
      if (recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore if already stopped
        }
      }
      recorderRef.current = null;
    }
    setLiveLevels([]);
  };

  const replaceSlotAudio = (slot: CaptureSlot, next: ConvertedAudio | null) => {
    if (slot === 'ref') {
      setRefAudio((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return next;
      });
    } else {
      setConsentAudio((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return next;
      });
    }
  };

  const handleToggleRecording = async (slot: CaptureSlot) => {
    setError(null);

    if (recordingSlot === slot && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (recordingSlot && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(t.micUnavailableError);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : undefined;
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      const startedAt = Date.now();
      setRecordingSlot(slot);
      setRecordingSeconds(0);

      // Live microphone waveform levels via Web Audio AnalyserNode
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      const sampleLevels = () => {
        analyser.getByteFrequencyData(freqData);
        const bars: number[] = [];
        const barCount = 48;
        for (let i = 0; i < barCount; i++) {
          const idx = Math.floor((i / barCount) * Math.min(freqData.length, 40));
          bars.push(Math.max(0.08, freqData[idx] / 255));
        }
        setLiveLevels(bars);
        analyserRafRef.current = requestAnimationFrame(sampleLevels);
      };
      analyserRafRef.current = requestAnimationFrame(sampleLevels);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((Date.now() - startedAt) / 1000);
      }, 200);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const rawBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stopActiveStream();
        setRecordingSlot(null);

        if (rawBlob.size === 0) return;

        setConvertingSlot(slot);
        try {
          const converted = await convertBlobTo24kWav(rawBlob, 'Microphone');
          replaceSlotAudio(slot, converted);
          onNotify(
            slot === 'ref'
              ? 'Reference sample converted to 24kHz mono 16-bit WAV.'
              : 'Consent clip converted to 24kHz mono 16-bit WAV.',
            'success'
          );
        } catch {
          setError(t.decodeError);
        } finally {
          setConvertingSlot(null);
        }
      };

      recorder.start();
    } catch {
      stopActiveStream();
      setRecordingSlot(null);
      setError(t.micDeniedError);
    }
  };

  const handleFileUpload = async (slot: CaptureSlot, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setConvertingSlot(slot);
    try {
      const converted = await convertBlobTo24kWav(file, file.name);
      replaceSlotAudio(slot, converted);
      onNotify(`Converted "${file.name}" to 24kHz mono WAV.`, 'success');
    } catch {
      setError(t.decodeError);
    } finally {
      setConvertingSlot(null);
    }
  };

  const handleTogglePreview = (slot: CaptureSlot) => {
    const audioEl = previewAudioRef.current;
    const data = slot === 'ref' ? refAudio : consentAudio;
    if (!audioEl || !data) return;

    if (playingSlot === slot && !audioEl.paused) {
      audioEl.pause();
      setPlayingSlot(null);
      return;
    }

    audioEl.pause();
    audioEl.src = data.url;
    setPlayingSlot(slot);
    audioEl.play().catch(() => setPlayingSlot(null));
  };

  const handleCopyPhrase = async () => {
    const ok = await copyToClipboard(CONSENT_PHRASE);
    if (ok) onNotify(t.copied, 'success');
  };

  const handleSubmitClone = async () => {
    setError(null);
    const trimmedName = voiceName.trim();
    if (!trimmedName) {
      setError(t.enterNameWarning);
      return;
    }
    if (!refAudio || !consentAudio) {
      setError(t.bothClipsWarning);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/voices/clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: trimmedName,
          store: storeMode === 'stateful',
          languageCode,
          sourceAudioBase64: refAudio.base64,
          consentAudioBase64: consentAudio.base64,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        voice?: VoiceRecord;
        error?: string;
      };

      if (!response.ok || !data.voice) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      onVoiceCreated(data.voice);
      setVoiceName('');
      replaceSlotAudio('ref', null);
      replaceSlotAudio('consent', null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Voice cloning failed.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const refDurationHint =
    refAudio && refAudio.duration < 10
      ? t.durationShortWarn
      : refAudio && refAudio.duration > 30
        ? t.durationLongWarn
        : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 space-y-6">
      <audio
        ref={previewAudioRef}
        onEnded={() => setPlayingSlot(null)}
        onPause={() => setPlayingSlot(null)}
        className="hidden"
      />

      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.cloneTitle}</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-3xl leading-relaxed">{t.cloneSubtitle}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <p className="leading-snug">{error}</p>
        </div>
      )}

      {/* Voice Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-6">
          <label
            htmlFor="clone-voice-name"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {t.voiceNameLabel}
          </label>
          <input
            id="clone-voice-name"
            type="text"
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            maxLength={100}
            placeholder={t.voiceNamePlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="clone-storage-mode"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {t.storageModeLabel}
          </label>
          <select
            id="clone-storage-mode"
            value={storeMode}
            onChange={(e) => setStoreMode(e.target.value as 'stateful' | 'stateless')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3 py-2.5 text-sm font-medium text-slate-900"
          >
            <option value="stateful">{t.storageStateful}</option>
            <option value="stateless">{t.storageStateless}</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="clone-lang-code"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            {t.voiceLanguageLabel}
          </label>
          <select
            id="clone-lang-code"
            value={languageCode}
            onChange={(e) => setLanguageCode(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3 py-2.5 text-sm font-medium text-slate-900"
          >
            <option value="km-KH">km-KH</option>
            <option value="en-US">en-US</option>
            <option value="th-TH">th-TH</option>
            <option value="vi-VN">vi-VN</option>
          </select>
        </div>
      </div>

      {/* Two Capture Sections separated by hairline divider */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
        {/* Step 1: Reference Sample */}
        <div className="flex flex-col justify-between gap-4 pt-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{t.step1Title}</h3>
              <span
                className={`text-xs font-medium tabular-nums ${
                  refAudio ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {convertingSlot === 'ref'
                  ? t.convertingAudio
                  : recordingSlot === 'ref'
                    ? `Recording · ${formatTime(recordingSeconds)}`
                    : refAudio
                      ? `24kHz WAV · ${formatTime(refAudio.duration)}`
                      : '10–30s'}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{t.step1Desc}</p>

            <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200/80">
              <WaveformCanvas
                peaks={refAudio?.peaks || []}
                liveLevels={recordingSlot === 'ref' ? liveLevels : undefined}
                height={56}
                ariaLabel="Reference voice sample waveform"
              />
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                <span className="truncate">
                  {refAudio
                    ? `${refAudio.sourceLabel} · 24kHz Mono · ${formatBytes(refAudio.sizeBytes)}`
                    : t.waitingRef}
                </span>
                <span>
                  {recordingSlot === 'ref'
                    ? formatTime(recordingSeconds)
                    : refAudio
                      ? formatTime(refAudio.duration)
                      : '0:00'}
                </span>
              </div>
            </div>

            {refDurationHint && (
              <p className="text-xs text-amber-700 leading-snug">{refDurationHint}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleRecording('ref')}
              disabled={convertingSlot === 'ref' || (recordingSlot !== null && recordingSlot !== 'ref')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                recordingSlot === 'ref'
                  ? 'bg-rose-600 text-white recording-pulse'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              {recordingSlot === 'ref' ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{t.stopRecording}</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t.recordMic}</span>
                </>
              )}
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{t.uploadAudio}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => handleFileUpload('ref', e)}
                disabled={recordingSlot !== null || convertingSlot !== null}
              />
            </label>

            {refAudio && (
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => handleTogglePreview('ref')}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
                >
                  {playingSlot === 'ref' ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>{t.stopPreview}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span>{t.playPreview}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => replaceSlotAudio('ref', null)}
                  title={t.clearClip}
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Step 2: Spoken Consent */}
        <div className="flex flex-col justify-between gap-4 pt-2 lg:border-l lg:border-slate-100 lg:pl-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{t.step2Title}</h3>
              <span
                className={`text-xs font-medium tabular-nums ${
                  consentAudio ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {convertingSlot === 'consent'
                  ? t.convertingAudio
                  : recordingSlot === 'consent'
                    ? `Recording · ${formatTime(recordingSeconds)}`
                    : consentAudio
                      ? `24kHz WAV · ${formatTime(consentAudio.duration)}`
                      : 'Required'}
              </span>
            </div>

            <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-amber-900">{t.readAloudLabel}</span>
                <button
                  type="button"
                  onClick={handleCopyPhrase}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 whitespace-nowrap"
                >
                  <Copy className="w-3 h-3" />
                  <span>{t.copyPhrase}</span>
                </button>
              </div>
              <p className="text-sm font-medium text-amber-950 leading-snug">
                &ldquo;{CONSENT_PHRASE}&rdquo;
              </p>
              <p className="text-[11px] text-amber-900/80 mt-2 leading-relaxed">{t.step2Note}</p>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200/80">
              <WaveformCanvas
                peaks={consentAudio?.peaks || []}
                liveLevels={recordingSlot === 'consent' ? liveLevels : undefined}
                height={56}
                ariaLabel="Spoken consent waveform"
              />
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                <span className="truncate">
                  {consentAudio
                    ? `${consentAudio.sourceLabel} · 24kHz Mono · ${formatBytes(consentAudio.sizeBytes)}`
                    : t.waitingConsent}
                </span>
                <span>
                  {recordingSlot === 'consent'
                    ? formatTime(recordingSeconds)
                    : consentAudio
                      ? formatTime(consentAudio.duration)
                      : '0:00'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleRecording('consent')}
              disabled={
                convertingSlot === 'consent' ||
                (recordingSlot !== null && recordingSlot !== 'consent')
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                recordingSlot === 'consent'
                  ? 'bg-rose-600 text-white recording-pulse'
                  : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
            >
              {recordingSlot === 'consent' ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{t.stopRecording}</span>
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>{t.recordConsent}</span>
                </>
              )}
            </button>

            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{t.uploadAudio}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => handleFileUpload('consent', e)}
                disabled={recordingSlot !== null || convertingSlot !== null}
              />
            </label>

            {consentAudio && (
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => handleTogglePreview('consent')}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
                >
                  {playingSlot === 'consent' ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>{t.stopPreview}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span>{t.playPreview}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => replaceSlotAudio('consent', null)}
                  title={t.clearClip}
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Submit Bar */}
      <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{t.wavGuarantee}</span>
        </div>

        <button
          type="button"
          onClick={handleSubmitClone}
          disabled={isSubmitting || recordingSlot !== null || convertingSlot !== null}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.creatingCloneBtn}</span>
            </>
          ) : (
            <span>{t.createCloneBtn}</span>
          )}
        </button>
      </div>
    </div>
  );
}
