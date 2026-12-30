import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Copy,
  Download,
  FileAudio,
  FileText,
  Loader2,
  Mic,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { WaveformCanvas } from './WaveformCanvas';
import { blobToBase64, copyToClipboard, formatBytes, formatTime } from '../lib/audio';
import {
  buildCleanSpeechText,
  buildPlainText,
  buildSrt,
  buildVtt,
  downloadTextFile,
  formatShortTimestamp,
} from '../lib/subtitles';
import { TRANSLATIONS } from '../lib/i18n';
import type { Language, TranscriptSegment } from '../types';

interface SpeechToTextTabProps {
  lang: Language;
  onSendToTts: (text: string) => void;
  onSendToProofread: (text: string) => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'error' | 'warning') => void;
}

const MAX_UPLOAD_BYTES = 18 * 1024 * 1024; // 18 MB
const ACCEPTED_TYPES = new Set([
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/flac',
  'video/mp4',
  'video/webm',
]);

function inferMimeType(file: File): string {
  const clean = (file.type || '').split(';')[0].trim().toLowerCase();
  if (clean && ACCEPTED_TYPES.has(clean)) return clean;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    mp3: 'audio/mp3',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
    webm: 'audio/webm',
    mp4: 'video/mp4',
  };
  return map[ext] || '';
}

export function SpeechToTextTab({
  lang,
  onSendToTts,
  onSendToProofread,
  onNotify,
}: SpeechToTextTabProps) {
  const t = TRANSLATIONS[lang];

  const [languageHint, setLanguageHint] = useState<'km-en' | 'km' | 'auto'>('km-en');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaBase64, setMediaBase64] = useState<string | null>(null);
  const [mediaMime, setMediaMime] = useState<string>('');
  const [mediaName, setMediaName] = useState<string>('');
  const [mediaSize, setMediaSize] = useState<number>(0);
  const [isVideo, setIsVideo] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>([]);

  const [isTranscribing, setIsTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [includeSpeakers, setIncludeSpeakers] = useState(true);
  const [currentPlaybackTime, setCurrentPlaybackTime] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const mediaUrlRef = useRef<string | null>(null);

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
          // ignore if already inactive
        }
      }
      recorderRef.current = null;
    }
    setLiveLevels([]);
  };

  useEffect(() => {
    return () => {
      stopActiveStream();
      if (mediaUrlRef.current) {
        URL.revokeObjectURL(mediaUrlRef.current);
        mediaUrlRef.current = null;
      }
    };
  }, []);

  const setLoadedMedia = (url: string, base64: string, mime: string, name: string, size: number) => {
    if (mediaUrlRef.current) {
      URL.revokeObjectURL(mediaUrlRef.current);
    }
    mediaUrlRef.current = url;
    setMediaUrl(url);
    setMediaBase64(base64);
    setMediaMime(mime);
    setMediaName(name);
    setMediaSize(size);
    setIsVideo(mime.startsWith('video/'));
    setCurrentPlaybackTime(0);
  };

  const handleClearMedia = () => {
    if (mediaUrlRef.current) {
      URL.revokeObjectURL(mediaUrlRef.current);
      mediaUrlRef.current = null;
    }
    setMediaUrl(null);
    setMediaBase64(null);
    setMediaMime('');
    setMediaName('');
    setMediaSize(0);
    setIsVideo(false);
    setSegments([]);
    setCurrentPlaybackTime(0);
    setError(null);
  };

  const handleToggleRecording = async () => {
    setError(null);
    if (isRecording && recorderRef.current) {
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

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : undefined;

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      const startedAt = Date.now();
      setIsRecording(true);
      setRecordingSeconds(0);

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
        const mimeRaw = (recorder.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
        const blob = new Blob(chunksRef.current, { type: mimeRaw });
        stopActiveStream();
        setIsRecording(false);

        if (blob.size === 0) return;
        if (blob.size > MAX_UPLOAD_BYTES) {
          setError(t.sttFileTooLarge);
          return;
        }
        try {
          const base64 = await blobToBase64(blob);
          const url = URL.createObjectURL(blob);
          setLoadedMedia(url, base64, mimeRaw, 'Microphone recording', blob.size);
        } catch {
          setError(t.decodeError);
        }
      };

      recorder.start();
    } catch {
      stopActiveStream();
      setIsRecording(false);
      setError(t.micDeniedError);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    const mime = inferMimeType(file);
    if (!mime) {
      setError(t.sttUnsupportedFile);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(t.sttFileTooLarge);
      return;
    }

    try {
      const base64 = await blobToBase64(file);
      const url = URL.createObjectURL(file);
      setLoadedMedia(url, base64, mime, file.name, file.size);
    } catch {
      setError(t.decodeError);
    }
  };

  const handleTranscribe = async () => {
    if (!mediaBase64 || !mediaMime) return;
    setError(null);
    setIsTranscribing(true);

    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: mediaBase64,
          mimeType: mediaMime,
          languageHint,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        segments?: TranscriptSegment[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || `Transcription failed (${response.status})`);
      }

      const nextSegments = Array.isArray(data.segments) ? data.segments : [];
      setSegments(nextSegments);
      onNotify(t.sttDoneToast, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transcription failed.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleSeekTo = (seconds: number) => {
    const el = mediaRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, seconds);
    setCurrentPlaybackTime(el.currentTime);
    el.play().catch(() => {});
  };

  const handleRenameSpeaker = (targetId: string, oldName: string, newName: string) => {
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === targetId || (oldName && seg.speaker === oldName)
          ? { ...seg, speaker: newName }
          : seg
      )
    );
  };

  const handleUpdateText = (targetId: string, nextText: string) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === targetId ? { ...seg, text: nextText } : seg))
    );
  };

  const handleCopyAll = async () => {
    if (segments.length === 0) return;
    const text = buildPlainText(segments, includeSpeakers);
    const ok = await copyToClipboard(text);
    if (ok) onNotify(t.copied, 'success');
  };

  const handleExport = (format: 'srt' | 'vtt' | 'txt') => {
    if (segments.length === 0) return;
    const baseName = (mediaName || 'khmer_transcript').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (format === 'srt') {
      downloadTextFile(`${baseName}.srt`, buildSrt(segments, includeSpeakers), 'text/plain');
    } else if (format === 'vtt') {
      downloadTextFile(`${baseName}.vtt`, buildVtt(segments, includeSpeakers), 'text/vtt');
    } else {
      downloadTextFile(`${baseName}.txt`, buildPlainText(segments, includeSpeakers), 'text/plain');
    }
  };

  const cleanText = buildCleanSpeechText(segments);

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">{t.sttTitle}</h2>
            <p className="text-sm text-slate-500 mt-1 leading-relaxed">{t.sttSubtitle}</p>
          </div>

          <div className="w-full sm:w-52">
            <label
              htmlFor="stt-lang-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t.sttLangLabel}
            </label>
            <select
              id="stt-lang-select"
              value={languageHint}
              onChange={(e) => setLanguageHint(e.target.value as 'km-en' | 'km' | 'auto')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none px-3 py-2 text-sm font-medium text-slate-900"
            >
              <option value="km-en">{t.sttLangKhmerEn}</option>
              <option value="km">{t.sttLangKhmer}</option>
              <option value="auto">{t.sttLangAuto}</option>
            </select>
          </div>
        </div>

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
              onClick={() => setError(null)}
              className="text-xs font-medium text-rose-700 hover:text-rose-900 whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Capture Controls & Live Waveform */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleToggleRecording}
            disabled={isTranscribing}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isRecording
                ? 'bg-rose-600 recording-pulse'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>
                  {t.stopRecording} ({formatTime(recordingSeconds)})
                </span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                <span>{t.recordMic}</span>
              </>
            )}
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>{t.sttUploadLabel}</span>
            <input
              type="file"
              accept="audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.webm,.mp4,.ogg,.flac,.aac"
              className="hidden"
              disabled={isRecording || isTranscribing}
              onChange={handleFileUpload}
            />
          </label>

          <span className="text-xs text-slate-500">{t.sttUploadHint}</span>
        </div>

        {isRecording && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <WaveformCanvas
              peaks={[]}
              liveLevels={liveLevels}
              height={48}
              ariaLabel="Live microphone waveform"
            />
          </div>
        )}

        {/* Inline Media Player + Transcribe Action */}
        {mediaUrl && !isRecording && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
                <FileAudio className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="font-semibold text-slate-900 truncate">{mediaName}</span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="text-slate-500 tabular-nums shrink-0">
                  {formatBytes(mediaSize)}
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearMedia}
                disabled={isTranscribing}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.sttClearMedia}</span>
              </button>
            </div>

            {isVideo ? (
              <video
                ref={(node) => {
                  mediaRef.current = node;
                }}
                src={mediaUrl}
                controls
                onTimeUpdate={(e) => setCurrentPlaybackTime(e.currentTarget.currentTime)}
                className="w-full max-h-64 rounded-lg bg-slate-950"
              />
            ) : (
              <audio
                ref={(node) => {
                  mediaRef.current = node;
                }}
                src={mediaUrl}
                controls
                onTimeUpdate={(e) => setCurrentPlaybackTime(e.currentTarget.currentTime)}
                className="w-full"
              />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleTranscribe}
                disabled={isTranscribing}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.sttTranscribingBtn}</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-4 h-4" />
                    <span>{t.sttTranscribeBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Transcript Segments & Export Actions */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{t.sttSegmentsTitle}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{t.sttSpeakerHint}</p>
          </div>

          {segments.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSpeakers}
                onChange={(e) => setIncludeSpeakers(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>{t.sttIncludeSpeakers}</span>
            </label>
          )}
        </div>

        {segments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs sm:text-sm text-slate-500 leading-relaxed">
            {isTranscribing ? t.sttTranscribingBtn : t.sttEmpty}
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
              {segments.map((seg) => {
                const isActive =
                  currentPlaybackTime >= seg.start && currentPlaybackTime <= Math.max(seg.end, seg.start + 0.5);

                return (
                  <div
                    key={seg.id}
                    className={`py-3.5 px-2 -mx-2 rounded-xl transition-colors flex flex-col sm:flex-row sm:items-start gap-3 ${
                      isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:flex-col sm:items-start sm:w-36 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSeekTo(seg.start)}
                        title={t.sttSeekHint}
                        className="font-mono text-xs font-semibold text-indigo-700 hover:underline tabular-nums whitespace-nowrap cursor-pointer"
                      >
                        {formatShortTimestamp(seg.start)} – {formatShortTimestamp(seg.end)}
                      </button>
                      <input
                        type="text"
                        value={seg.speaker}
                        onChange={(e) =>
                          handleRenameSpeaker(seg.id, seg.speaker, e.target.value)
                        }
                        aria-label="Speaker name"
                        className="w-28 sm:w-full rounded-lg border border-transparent hover:border-slate-200 focus:border-indigo-400 focus:bg-white bg-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-700 outline-none"
                      />
                    </div>

                    <textarea
                      value={seg.text}
                      onChange={(e) => handleUpdateText(seg.id, e.target.value)}
                      rows={Math.max(2, Math.ceil(seg.text.length / 80))}
                      aria-label="Segment transcript text"
                      className="flex-1 min-w-0 rounded-lg border border-transparent hover:border-slate-200 focus:border-indigo-400 focus:bg-white bg-transparent px-2 py-1 text-[15px] leading-relaxed text-slate-900 outline-none resize-y"
                    />
                  </div>
                );
              })}
            </div>

            {/* Export & Pipeline Action Bar */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('srt')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.sttExportSrt}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('vtt')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.sttExportVtt}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('txt')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.sttExportTxt}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.sttCopyAll}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSendToProofread(cleanText)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{t.sttSendToProofread}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSendToTts(cleanText)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>{t.sttSendToTts}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
