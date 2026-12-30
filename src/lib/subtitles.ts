import type { TranscriptSegment } from '../types';

function pad(num: number, width = 2): string {
  return String(Math.floor(num)).padStart(width, '0');
}

function formatSubtitleTime(seconds: number, separator: ',' | '.'): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}${separator}${pad(ms, 3)}`;
}

export function formatShortTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalSec = Math.floor(safe);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${minutes}:${pad(secs)}`;
}

export function buildSrt(segments: TranscriptSegment[], includeSpeaker = true): string {
  return segments
    .map((seg, index) => {
      const start = formatSubtitleTime(seg.start, ',');
      const end = formatSubtitleTime(Math.max(seg.end, seg.start + 0.5), ',');
      const text = seg.text.trim();
      const line = includeSpeaker && seg.speaker.trim() ? `${seg.speaker.trim()}: ${text}` : text;
      return `${index + 1}\n${start} --> ${end}\n${line}`;
    })
    .join('\n\n')
    .concat(segments.length > 0 ? '\n' : '');
}

export function buildVtt(segments: TranscriptSegment[], includeSpeaker = true): string {
  const cues = segments
    .map((seg) => {
      const start = formatSubtitleTime(seg.start, '.');
      const end = formatSubtitleTime(Math.max(seg.end, seg.start + 0.5), '.');
      const text = seg.text.trim();
      const line = includeSpeaker && seg.speaker.trim() ? `<v ${seg.speaker.trim()}>${text}` : text;
      return `${start} --> ${end}\n${line}`;
    })
    .join('\n\n');
  return cues ? `WEBVTT\n\n${cues}\n` : 'WEBVTT\n';
}

export function buildPlainText(segments: TranscriptSegment[], includeSpeaker = true): string {
  return segments
    .map((seg) => {
      const text = seg.text.trim();
      if (!text) return '';
      const ts = formatShortTimestamp(seg.start);
      if (includeSpeaker && seg.speaker.trim()) {
        return `[${ts}] ${seg.speaker.trim()}: ${text}`;
      }
      return `[${ts}] ${text}`;
    })
    .filter(Boolean)
    .join('\n');
}

export function buildCleanSpeechText(segments: TranscriptSegment[]): string {
  return segments
    .map((seg) => seg.text.trim())
    .filter(Boolean)
    .join(' ');
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function countKhmerAndLatinWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // Use Intl.Segmenter when available for accurate Khmer word boundaries
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new Intl.Segmenter('km', { granularity: 'word' });
      let count = 0;
      for (const seg of segmenter.segment(trimmed)) {
        if (seg.isWordLike) count++;
      }
      return count;
    } catch {
      // fall through
    }
  }
  return trimmed.split(/\s+/).filter(Boolean).length;
}
