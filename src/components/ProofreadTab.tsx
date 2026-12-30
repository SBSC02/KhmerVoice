import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Copy,
  Loader2,
  Trash2,
} from 'lucide-react';
import { copyToClipboard } from '../lib/audio';
import { countKhmerAndLatinWords } from '../lib/subtitles';
import { TRANSLATIONS } from '../lib/i18n';
import type { Language, ProofreadAction, ProofreadResult, ProofreadTone } from '../types';

interface ProofreadTabProps {
  lang: Language;
  incomingText: string | null;
  incomingTextSignal: number;
  onSendToTts: (text: string) => void;
  onNotify: (message: string, type?: 'info' | 'success' | 'error' | 'warning') => void;
}

const MAX_CHARS = 10000;

export function ProofreadTab({
  lang,
  incomingText,
  incomingTextSignal,
  onSendToTts,
  onNotify,
}: ProofreadTabProps) {
  const t = TRANSLATIONS[lang];

  const [sourceText, setSourceText] = useState('');
  const [action, setAction] = useState<ProofreadAction>('fix');
  const [tone, setTone] = useState<ProofreadTone>('formal');
  const [targetLang, setTargetLang] = useState<'en' | 'km'>('en');

  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProofreadResult | null>(null);

  useEffect(() => {
    if (incomingTextSignal > 0 && typeof incomingText === 'string') {
      setSourceText(incomingText.slice(0, MAX_CHARS));
      setResult(null);
      setError(null);
    }
  }, [incomingText, incomingTextSignal]);

  const wordCount = countKhmerAndLatinWords(sourceText);

  const handleRun = async () => {
    setError(null);
    const trimmed = sourceText.trim();
    if (!trimmed) {
      setError(t.enterTextWarning);
      return;
    }

    setIsRunning(true);
    try {
      const response = await fetch('/api/proofread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          action,
          tone,
          targetLang,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as ProofreadResult & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      setResult(data);
      onNotify(t.proofreadDoneToast, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsRunning(false);
    }
  };

  const handleCopyOutput = async () => {
    if (!result?.outputText) return;
    const ok = await copyToClipboard(result.outputText);
    if (ok) onNotify(t.copied, 'success');
  };

  const handleUseAsSource = () => {
    if (!result?.outputText) return;
    setSourceText(result.outputText.slice(0, MAX_CHARS));
    setResult(null);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t.proofreadTitle}</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-3xl leading-relaxed">
            {t.proofreadSubtitle}
          </p>
        </div>

        {/* Action Segmented Bar + Sub-options */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Proofread action"
            className="inline-flex flex-wrap items-center p-1 rounded-xl bg-slate-200/70 gap-0.5"
          >
            {(
              [
                { id: 'fix', label: t.proofreadActionFix },
                { id: 'tone', label: t.proofreadActionTone },
                { id: 'summarize', label: t.proofreadActionSummarize },
                { id: 'translate', label: t.proofreadActionTranslate },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAction(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  action === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={isRunning || !sourceText.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isRunning ? t.proofreadRunningBtn : t.proofreadRunBtn}</span>
          </button>
        </div>

        {/* Contextual Controls */}
        {action === 'tone' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'formal', label: t.toneFormal },
                { id: 'casual', label: t.toneCasual },
                { id: 'news', label: t.toneNews },
                { id: 'social', label: t.toneSocial },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTone(item.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  tone === item.id
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {action === 'translate' && (
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTargetLang('en')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                targetLang === 'en'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{t.translateKmToEn}</span>
            </button>
            <button
              type="button"
              onClick={() => setTargetLang('km')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                targetLang === 'km'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{t.translateEnToKm}</span>
            </button>
          </div>
        )}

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

        {/* Side-by-Side Comparison Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Source Editor */}
          <div className="flex flex-col space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="proofread-source" className="font-semibold text-slate-700">
                {t.proofreadSourceLabel}
              </label>
              <div className="flex items-center gap-2 text-slate-500 tabular-nums">
                <span>
                  {wordCount} {t.proofreadWords}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {sourceText.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} {t.proofreadChars}
                </span>
                {sourceText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceText('');
                        setResult(null);
                      }}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.clearText}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <textarea
              id="proofread-source"
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value.slice(0, MAX_CHARS))}
              rows={9}
              maxLength={MAX_CHARS}
              placeholder={t.proofreadPlaceholder}
              className="flex-1 min-h-[240px] w-full rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none p-4 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 resize-y"
            />
          </div>

          {/* Output Panel */}
          <div className="flex flex-col space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">{t.proofreadOutputLabel}</span>
              {result?.action === 'translate' && (result.sourceLanguage || result.targetLanguage) && (
                <span className="text-slate-500">
                  {[result.sourceLanguage, result.targetLanguage].filter(Boolean).join(' → ')}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[240px] rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4">
              {isRunning ? (
                <div className="flex-1 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                  <span>{t.proofreadRunningBtn}</span>
                </div>
              ) : !result ? (
                <div className="flex-1 flex items-center justify-center text-center text-xs sm:text-sm text-slate-400 px-4 leading-relaxed">
                  {t.proofreadEmptyOutput}
                </div>
              ) : result.action === 'summarize' && result.bullets && result.bullets.length > 0 ? (
                <ul className="space-y-2 text-[15px] leading-relaxed text-slate-900 list-disc pl-5">
                  {result.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[15px] leading-relaxed text-slate-900 whitespace-pre-wrap">
                  {result.outputText}
                </p>
              )}

              {result && !isRunning && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyOutput}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.proofreadCopyOutput}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleUseAsSource}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {t.proofreadUseAsSource}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSendToTts(result.outputText)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{t.proofreadSendToTts}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Summary & Corrections Breakdown for Fix / Tone actions */}
      {result && (result.summary || (result.corrections && result.corrections.length > 0)) && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
          {result.summary && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{t.proofreadSummaryLabel}</h3>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">{result.summary}</p>
            </div>
          )}

          {result.action === 'fix' && (
            <div className={result.summary ? 'pt-4 border-t border-slate-100' : ''}>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                {t.proofreadCorrectionsLabel} ({result.corrections?.length || 0})
              </h3>
              {!result.corrections || result.corrections.length === 0 ? (
                <p className="text-xs text-slate-500">{t.proofreadNoCorrections}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {result.corrections.map((item, idx) => (
                    <div
                      key={idx}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-4 text-sm"
                    >
                      <div className="flex flex-wrap items-baseline gap-2 shrink-0 sm:max-w-[50%]">
                        <span className="line-through text-rose-700">{item.original}</span>
                        <span className="text-slate-400" aria-hidden="true">→</span>
                        <span className="font-semibold text-emerald-700">{item.corrected}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
