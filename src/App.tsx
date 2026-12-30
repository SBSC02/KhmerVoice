import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Languages } from 'lucide-react';
import { TtsStudioTab } from './components/TtsStudioTab';
import { CloneVoiceTab } from './components/CloneVoiceTab';
import { VoicesLibraryTab } from './components/VoicesLibraryTab';
import { SpeechToTextTab } from './components/SpeechToTextTab';
import { ProofreadTab } from './components/ProofreadTab';
import { base64ToBlob, buildEffectiveStyle, inspectWavBlob } from './lib/audio';
import { FALLBACK_PREBUILT_VOICES, TRANSLATIONS } from './lib/i18n';
import type {
  GenerationClip,
  Language,
  TabId,
  ToastItem,
  TtsModelId,
  VoiceRecord,
} from './types';

const LOCAL_KEYS_STORAGE = 'khmervoice_local_keys_v1';
const LANG_STORAGE = 'khmervoice_lang_v1';

function readLocalStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>(() =>
    readLocalStorage<Language>(LANG_STORAGE, 'en')
  );
  const [activeTab, setActiveTab] = useState<TabId>('studio');

  const [serverVoices, setServerVoices] = useState<VoiceRecord[]>([]);
  const [localVoices, setLocalVoices] = useState<VoiceRecord[]>(() =>
    readLocalStorage<VoiceRecord[]>(LOCAL_KEYS_STORAGE, [])
  );
  const [isLoadingVoices, setIsLoadingVoices] = useState(false);
  const [voicesError, setVoicesError] = useState<string | null>(null);

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('Kore');

  const [history, setHistory] = useState<GenerationClip[]>([]);
  const [activeClip, setActiveClip] = useState<GenerationClip | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const [ttsIncomingText, setTtsIncomingText] = useState<string | null>(null);
  const [ttsIncomingSignal, setTtsIncomingSignal] = useState(0);
  const [proofreadIncomingText, setProofreadIncomingText] = useState<string | null>(null);
  const [proofreadIncomingSignal, setProofreadIncomingSignal] = useState(0);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const historyUrlsRef = useRef<string[]>([]);

  const t = TRANSLATIONS[lang];

  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3800);
    },
    []
  );

  // Merge server voices, local stateless voice keys, and fallback prebuilt catalog
  const allVoices = useMemo<VoiceRecord[]>(() => {
    const map = new Map<string, VoiceRecord>();
    for (const lv of localVoices) {
      map.set(lv.id, { ...lv, isLocalKey: true });
    }
    for (const sv of serverVoices) {
      map.set(sv.id, sv);
    }
    // Always ensure core prebuilt voices are available for testing
    for (const pv of FALLBACK_PREBUILT_VOICES) {
      if (!map.has(pv.id)) {
        map.set(pv.id, pv);
      }
    }
    const list = Array.from(map.values());
    // Sort: custom replicated/prompted first, then prebuilt
    return list.sort((a, b) => {
      const aCustom = a.type !== 'prebuilt' ? 0 : 1;
      const bCustom = b.type !== 'prebuilt' ? 0 : 1;
      return aCustom - bCustom;
    });
  }, [serverVoices, localVoices]);

  useEffect(() => {
    if (!allVoices.some((v) => v.id === selectedVoiceId) && allVoices.length > 0) {
      setSelectedVoiceId(allVoices[0].id);
    }
  }, [allVoices, selectedVoiceId]);

  useEffect(() => {
    writeLocalStorage(LANG_STORAGE, lang);
    document.documentElement.lang = lang === 'km' ? 'km' : 'en';
  }, [lang]);

  useEffect(() => {
    return () => {
      historyUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const fetchVoices = useCallback(async () => {
    setIsLoadingVoices(true);
    setVoicesError(null);
    try {
      const response = await fetch('/api/voices');
      const data = (await response.json().catch(() => ({}))) as {
        voices?: VoiceRecord[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || `Failed to fetch voices (${response.status})`);
      }
      setServerVoices(Array.isArray(data.voices) ? data.voices : []);
    } catch (err) {
      setVoicesError(err instanceof Error ? err.message : 'Unable to load voices.');
    } finally {
      setIsLoadingVoices(false);
    }
  }, []);

  useEffect(() => {
    void fetchVoices();
  }, [fetchVoices]);

  const handleVoiceCreated = (voice: VoiceRecord) => {
    if (voice.storage === 'stateless' || voice.id.startsWith('voicekey_')) {
      const localRecord: VoiceRecord = { ...voice, isLocalKey: true };
      setLocalVoices((prev) => {
        const next = [localRecord, ...prev.filter((v) => v.id !== localRecord.id)];
        writeLocalStorage(LOCAL_KEYS_STORAGE, next);
        return next;
      });
    } else {
      setServerVoices((prev) => [voice, ...prev.filter((v) => v.id !== voice.id)]);
    }
    setSelectedVoiceId(voice.id);
    setActiveTab('studio');
    notify(t.voiceCreatedToast, 'success');
  };

  const handleDeleteVoice = async (voice: VoiceRecord) => {
    if (voice.isLocalKey || voice.id.startsWith('voicekey_')) {
      setLocalVoices((prev) => {
        const next = prev.filter((v) => v.id !== voice.id);
        writeLocalStorage(LOCAL_KEYS_STORAGE, next);
        return next;
      });
      notify(t.voiceDeletedToast, 'info');
      return;
    }

    try {
      const response = await fetch(`/api/voices/${encodeURIComponent(voice.id)}`, {
        method: 'DELETE',
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || `Delete failed (${response.status})`);
      }
      setServerVoices((prev) => prev.filter((v) => v.id !== voice.id));
      notify(t.voiceDeletedToast, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete voice.';
      notify(msg, 'error');
    }
  };

  const handleGenerateSpeech = async (params: {
    text: string;
    voiceId: string;
    model: TtsModelId;
    style: string;
    pacing: number;
  }) => {
    setTtsError(null);
    const trimmed = params.text.trim();
    if (!trimmed) {
      setTtsError(t.enterTextWarning);
      return;
    }

    setIsGenerating(true);
    try {
      const effectiveStyle = buildEffectiveStyle(params.style, params.pacing);
      const response = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voice: params.voiceId,
          model: params.model,
          style: effectiveStyle,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };

      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || `Synthesis failed (${response.status})`);
      }

      const wavBlob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const { duration, peaks, url } = await inspectWavBlob(wavBlob);
      historyUrlsRef.current.push(url);

      const voiceMeta = allVoices.find((v) => v.id === params.voiceId);
      const clip: GenerationClip = {
        id: `clip_${Date.now()}`,
        text: trimmed,
        voiceId: params.voiceId,
        voiceName: voiceMeta?.name || params.voiceId,
        model: params.model,
        style: effectiveStyle,
        pacing: params.pacing,
        duration,
        peaks,
        url,
        wavBlob,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setHistory((prev) => [clip, ...prev].slice(0, 15));
      setActiveClip(clip);
      setAutoPlaySignal((n) => n + 1);
      notify(t.speechGeneratedToast, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech generation failed.';
      setTtsError(msg);
      notify(msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectClip = (clip: GenerationClip, autoPlay = false) => {
    setActiveClip(clip);
    if (autoPlay) setAutoPlaySignal((n) => n + 1);
  };

  const handleClearHistory = () => {
    history.forEach((c) => URL.revokeObjectURL(c.url));
    historyUrlsRef.current = [];
    setHistory([]);
    setActiveClip(null);
  };

  const handleSendToTts = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setTtsIncomingText(trimmed.slice(0, 2000));
    setTtsIncomingSignal((n) => n + 1);
    setActiveTab('studio');
    notify(t.sttSentToTtsToast, 'success');
  };

  const handleSendToProofread = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setProofreadIncomingText(trimmed.slice(0, 10000));
    setProofreadIncomingSignal((n) => n + 1);
    setActiveTab('proofread');
    notify(t.sttSentToProofreadToast, 'success');
  };

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'studio', label: t.tabStudio },
    { id: 'clone', label: t.tabClone },
    { id: 'library', label: t.tabLibrary },
    { id: 'stt', label: t.tabStt },
    { id: 'proofread', label: t.tabProofread },
  ];

  const toastStyles: Record<ToastItem['type'], string> = {
    info: 'bg-slate-900 text-white border-slate-800',
    success: 'bg-emerald-700 text-white border-emerald-600',
    error: 'bg-rose-700 text-white border-rose-600',
    warning: 'bg-amber-700 text-white border-amber-600',
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Clean 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="flex items-center gap-2.5 text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AudioLines className="w-5 h-5 text-indigo-600 shrink-0" />
            <span className="font-semibold text-[15px] sm:text-base tracking-tight">
              KhmerVoice Studio
            </span>
          </button>

          {/* Zone 2: Clean Typography Navigation Links */}
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-indigo-700 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-indigo-600 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Bilingual Switch */}
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'en' ? 'km' : 'en'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Switch language between English and Khmer"
          >
            <Languages className="w-3.5 h-3.5 text-indigo-600" />
            <span>{t.switchLangLabel}</span>
          </button>
        </div>

        {/* Compact Mobile / Tablet Navigation Row */}
        <div className="lg:hidden border-t border-slate-100 px-3 py-1.5 flex items-center gap-1 bg-slate-50/90 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'studio' && (
          <TtsStudioTab
            lang={lang}
            voices={allVoices}
            selectedVoiceId={selectedVoiceId}
            onSelectVoice={setSelectedVoiceId}
            onGoToClone={() => setActiveTab('clone')}
            history={history}
            activeClip={activeClip}
            onSelectClip={handleSelectClip}
            onClearHistory={handleClearHistory}
            onGenerate={handleGenerateSpeech}
            isGenerating={isGenerating}
            error={ttsError}
            onDismissError={() => setTtsError(null)}
            autoPlaySignal={autoPlaySignal}
            incomingText={ttsIncomingText}
            incomingTextSignal={ttsIncomingSignal}
          />
        )}

        {activeTab === 'clone' && (
          <CloneVoiceTab
            lang={lang}
            onVoiceCreated={handleVoiceCreated}
            onNotify={notify}
          />
        )}

        {activeTab === 'library' && (
          <VoicesLibraryTab
            lang={lang}
            voices={allVoices}
            selectedVoiceId={selectedVoiceId}
            onSelectVoice={(id) => {
              setSelectedVoiceId(id);
              setActiveTab('studio');
            }}
            onDeleteVoice={handleDeleteVoice}
            onRefresh={fetchVoices}
            onGoToClone={() => setActiveTab('clone')}
            isLoading={isLoadingVoices}
            loadError={voicesError}
            onNotify={notify}
          />
        )}

        {activeTab === 'stt' && (
          <SpeechToTextTab
            lang={lang}
            onSendToTts={handleSendToTts}
            onSendToProofread={handleSendToProofread}
            onNotify={notify}
          />
        )}

        {activeTab === 'proofread' && (
          <ProofreadTab
            lang={lang}
            incomingText={proofreadIncomingText}
            incomingTextSignal={proofreadIncomingSignal}
            onSendToTts={handleSendToTts}
            onNotify={notify}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 py-5 mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 text-center text-xs text-slate-500">
          {t.footerNote}
        </div>
      </footer>

      {/* Toast Notifications */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium shadow-md pointer-events-auto ${toastStyles[toast.type]}`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
