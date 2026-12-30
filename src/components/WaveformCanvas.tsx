import { useEffect, useRef, type MouseEvent } from 'react';

interface WaveformCanvasProps {
  peaks: number[];
  progress?: number;
  dark?: boolean;
  height?: number;
  interactive?: boolean;
  onSeek?: (ratio: number) => void;
  liveLevels?: number[];
  ariaLabel?: string;
}

export function WaveformCanvas({
  peaks,
  progress = 0,
  dark = false,
  height = 56,
  interactive = false,
  onSeek,
  liveLevels,
  ariaLabel = 'Audio waveform',
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(200, Math.round(rect.width || 440));
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const activeData = liveLevels && liveLevels.length > 0 ? liveLevels : peaks;

    if (!activeData || activeData.length === 0) {
      const barCount = 52;
      const gap = 3;
      const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);
      ctx.fillStyle = dark ? '#334155' : '#e2e8f0';
      for (let i = 0; i < barCount; i++) {
        const bh = 6 + ((i * 7) % 12);
        const x = i * (barW + gap);
        const y = (height - bh) / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, bh, 2);
        ctx.fill();
      }
      return;
    }

    const bars = activeData.length;
    const gap = 2.5;
    const barW = Math.max(2, (width - gap * (bars - 1)) / bars);
    const playedIdx = Math.floor(Math.max(0, Math.min(1, progress)) * bars);

    for (let i = 0; i < bars; i++) {
      const val = Math.max(0.08, Math.min(1, activeData[i]));
      const bh = Math.max(4, val * (height - 10));
      const x = i * (barW + gap);
      const y = (height - bh) / 2;

      if (liveLevels && liveLevels.length > 0) {
        ctx.fillStyle = '#e11d48';
      } else if (progress > 0 && i <= playedIdx) {
        ctx.fillStyle = dark ? '#818cf8' : '#4f46e5';
      } else {
        ctx.fillStyle = dark ? '#475569' : '#cbd5e1';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barW, bh, 2);
      ctx.fill();
    }
  }, [peaks, progress, dark, height, liveLevels]);

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!interactive || !onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      aria-label={ariaLabel}
      style={{ height: `${height}px` }}
      className={`block w-full ${interactive ? 'cursor-pointer' : ''}`}
    />
  );
}
