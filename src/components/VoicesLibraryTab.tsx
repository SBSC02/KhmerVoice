import { useState } from 'react';
import {
  AlertCircle,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { copyToClipboard } from '../lib/audio';
import { TRANSLATIONS } from '../lib/i18n';
import type { Language, VoiceRecord } from '../types';

interface VoicesLibraryTabProps {
  lang: Language;
  voices: VoiceRecord[];
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
  onDeleteVoice: (voice: VoiceRecord) => Promise<void>;
  onRefresh: () => Promise<void>;
  onGoToClone: () => void;
  isLoading: boolean;
  loadError: string | null;
  onNotify: (message: string, type?: 'info' | 'success' | 'error' | 'warning') => void;
}

type FilterMode = 'all' | 'cloned' | 'prebuilt';

export function VoicesLibraryTab({
  lang,
  voices,
  selectedVoiceId,
  onSelectVoice,
  onDeleteVoice,
  onRefresh,
  onGoToClone,
  isLoading,
  loadError,
  onNotify,
}: VoicesLibraryTabProps) {
  const t = TRANSLATIONS[lang];

  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const normalizedQuery = search.trim().toLowerCase();
  const filtered = voices.filter((voice) => {
    const isCloned = voice.type === 'replicated' || voice.type === 'prompted';
    if (filter === 'cloned' && !isCloned) return false;
    if (filter === 'prebuilt' && isCloned) return false;
    if (normalizedQuery) {
      const hay = `${voice.name} ${voice.id} ${voice.accent || ''} ${voice.gender || ''} ${voice.languageCode || ''}`.toLowerCase();
      return hay.includes(normalizedQuery);
    }
    return true;
  });

  const handleCopyId = async (id: string) => {
    const ok = await copyToClipboard(id);
    if (ok) onNotify(t.copied, 'success');
  };

  const handleConfirmDelete = async (voice: VoiceRecord) => {
    setDeletingId(voice.id);
    try {
      await onDeleteVoice(voice);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t.libraryTitle}</h2>
          <p className="text-sm text-slate-500 mt-0.5">{t.librarySubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{t.refreshVoices}</span>
          </button>
          <button
            type="button"
            onClick={onGoToClone}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newVoiceBtn}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter voices"
          className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 gap-0.5"
        >
          {(
            [
              { id: 'all', label: t.filterAll },
              { id: 'cloned', label: t.filterCloned },
              { id: 'prebuilt', label: t.filterPrebuilt },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                filter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p>
              <strong className="font-semibold">{t.syncWarningPrefix}</strong> {loadError}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.retry}
          </button>
        </div>
      )}

      {isLoading && voices.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-36 rounded-2xl border border-slate-200 bg-white p-5 animate-pulse"
            >
              <div className="h-4 w-1/2 bg-slate-200 rounded mb-3" />
              <div className="h-3 w-3/4 bg-slate-100 rounded mb-6" />
              <div className="h-8 w-full bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center space-y-3">
          <p className="text-sm text-slate-500">{t.emptyVoices}</p>
          <button
            type="button"
            onClick={onGoToClone}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newVoiceBtn}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((voice) => {
            const isSelected = voice.id === selectedVoiceId;
            const isCustom = voice.type === 'replicated' || voice.type === 'prompted';
            const typeText =
              voice.type === 'replicated'
                ? t.typeCloned
                : voice.type === 'prompted'
                  ? t.typePrompted
                  : t.typePrebuilt;

            const metadataParts = [
              typeText,
              voice.gender,
              voice.accent,
              voice.languageCode,
              voice.isLocalKey ? t.statelessBadge : null,
            ].filter(Boolean);

            const isConfirming = confirmDeleteId === voice.id;
            const isDeleting = deletingId === voice.id;

            return (
              <article
                key={voice.id}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-100'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">{voice.name}</h3>
                    <button
                      type="button"
                      onClick={() => handleCopyId(voice.id)}
                      title="Copy voice ID"
                      className="text-slate-400 hover:text-slate-700 p-1 -mr-1 -mt-1 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {metadataParts.join(' · ')}
                  </p>

                  {voice.description && (
                    <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                      {voice.description}
                    </p>
                  )}

                  <p className="font-mono text-[11px] text-slate-400 mt-2 truncate tabular-nums">
                    {voice.id}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleConfirmDelete(voice)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>{t.confirmDelete}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="py-2 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                      >
                        {t.cancelDelete}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectVoice(voice.id)}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-800'
                        }`}
                      >
                        {isSelected ? t.activeInStudio : t.useInStudio}
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(voice.id)}
                          title={t.deleteVoice}
                          className="p-2 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
