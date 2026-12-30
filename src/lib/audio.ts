import type { ConvertedAudio } from '../types';

export const TARGET_SAMPLE_RATE = 24000;

/**
 * Encodes mono Float32 PCM samples into a 24kHz, mono, 16-bit LINEAR16 WAV Blob.
 */
export function encodeWav24kMono(floatSamples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): Blob {
  const numSamples = floatSamples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // LINEAR16 PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function computePeaks(samples: Float32Array, barCount = 68): number[] {
  const peaks: number[] = [];
  if (samples.length === 0) return peaks;
  const step = Math.max(1, Math.floor(samples.length / barCount));
  for (let i = 0; i < barCount; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.max(0.08, Math.min(1, max)));
  }
  return peaks;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio buffer.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Decodes any browser-supported audio Blob/File via Web Audio API and resamples
 * it to 24kHz, mono, 16-bit LINEAR16 WAV.
 */
export async function convertBlobTo24kWav(
  blob: Blob,
  sourceLabel = 'Recording'
): Promise<ConvertedAudio> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();

  try {
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
    const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offlineCtx = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    const channelData = rendered.getChannelData(0);
    const wavBlob = encodeWav24kMono(channelData, TARGET_SAMPLE_RATE);
    const base64 = await blobToBase64(wavBlob);
    const peaks = computePeaks(channelData, 68);
    const url = URL.createObjectURL(wavBlob);

    return {
      wavBlob,
      base64,
      duration: rendered.duration,
      peaks,
      url,
      sizeBytes: wavBlob.size,
      sourceLabel,
    };
  } finally {
    await decodeCtx.close().catch(() => {});
  }
}

/**
 * Extracts duration and waveform peaks from an already-valid WAV blob returned by Gemini TTS
 * without re-encoding or altering the server-returned WAV bytes.
 */
export async function inspectWavBlob(
  wavBlob: Blob
): Promise<{ duration: number; peaks: number[]; url: string }> {
  const url = URL.createObjectURL(wavBlob);
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buffer = await wavBlob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const peaks = computePeaks(decoded.getChannelData(0), 76);
    return { duration: decoded.duration, peaks, url };
  } catch {
    return { duration: 0, peaks: [], url };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

export function buildEffectiveStyle(style: string, pacing: number): string {
  const trimmed = style.trim();
  const pacingHint =
    pacing <= 0.85
      ? 'slow, deliberate pacing'
      : pacing <= 0.94
        ? 'slightly slower, measured pacing'
        : pacing >= 1.2
          ? 'brisk, energetic pacing'
          : pacing >= 1.08
            ? 'slightly faster pacing'
            : '';

  if (trimmed && pacingHint) return `${trimmed}; ${pacingHint}`;
  return trimmed || pacingHint;
}
