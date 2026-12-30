import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_TTS_MODELS = new Set([
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
]);

const BASE64_REGEX = /^[A-Za-z0-9+/=\s]+$/;
const SAFE_VOICE_ID_REGEX = /^[a-zA-Z0-9_-]{3,160}$/;
const MAX_AUDIO_BASE64_CHARS = 22_000_000; // ~16 MB decoded

// Dedicated v1beta client for Gemini 3.8 TTS and Voices API.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface NormalizedVoice {
  id: string;
  key?: string;
  name: string;
  type: 'replicated' | 'prompted' | 'prebuilt';
  storage: 'stateful' | 'stateless' | 'catalog';
  accent?: string;
  gender?: string;
  languageCode?: string;
  description?: string;
  model?: string;
  expireTime?: string;
}

function getApiError(err: unknown): { status: number; message: string } {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: number;
    message?: string;
    body?: string;
  };
  let status = Number(anyErr?.status || anyErr?.statusCode || anyErr?.code) || 500;
  if (status < 400 || status > 599) status = 500;

  let rawMessage = typeof anyErr?.message === 'string' ? anyErr.message : 'Unexpected server error.';

  // Try extracting cleaner message if SDK embedded JSON in message or body
  const source = typeof anyErr?.body === 'string' && anyErr.body ? anyErr.body : rawMessage;
  const jsonStart = source.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(source.slice(jsonStart)) as {
        error?: { message?: string; status?: string; code?: number };
      };
      if (parsed?.error?.message) {
        rawMessage = parsed.error.message;
      }
      if (parsed?.error?.code && parsed.error.code >= 400 && parsed.error.code <= 599) {
        status = parsed.error.code;
      }
    } catch {
      // keep rawMessage
    }
  }

  if (/API_KEY_INVALID|API key not valid/i.test(rawMessage) || status === 401) {
    return {
      status: 401,
      message: 'Gemini API key is missing or invalid. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/PERMISSION_DENIED/i.test(rawMessage) || status === 403) {
    return {
      status: 403,
      message: 'Permission denied by the Gemini API. Please check your API key permissions in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED/i.test(rawMessage) || status === 429) {
    return {
      status: 429,
      message: 'Rate limit or quota reached on the Gemini API. Please wait a moment or check your billing tier in Settings > Secrets.',
    };
  }

  return { status, message: rawMessage.slice(0, 400) };
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets and restart the preview.',
    });
    return false;
  }
  return true;
}

function normalizeVoice(v: {
  id?: string;
  key?: string;
  display_name?: string;
  type?: string;
  accent?: string;
  gender?: string;
  language_code?: string;
  description?: string;
  model?: string;
  expire_time?: string;
}): NormalizedVoice | null {
  const identifier = v.id || v.key || '';
  if (!identifier) return null;

  const rawType = v.type || 'prebuilt';
  const type: NormalizedVoice['type'] =
    rawType === 'replicated' || rawType === 'prompted' ? rawType : 'prebuilt';

  const storage: NormalizedVoice['storage'] =
    type === 'prebuilt' ? 'catalog' : v.key && !v.id ? 'stateless' : 'stateful';

  return {
    id: identifier,
    key: v.key,
    name: v.display_name || identifier,
    type,
    storage,
    accent: v.accent,
    gender: v.gender,
    languageCode: v.language_code,
    description: v.description,
    model: v.model,
    expireTime: v.expire_time,
  };
}

function isValidWavBase64(b64: string): boolean {
  if (!b64 || b64.length > MAX_AUDIO_BASE64_CHARS) return false;
  return BASE64_REGEX.test(b64);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // List custom stored voices + prebuilt Gemini studio voices
  app.get('/api/voices', async (_req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const collected: NormalizedVoice[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 5; page++) {
        const result = await audioAi.voices.list({
          page_size: 100,
          ...(pageToken ? { page_token: pageToken } : {}),
        });
        const items = Array.isArray(result?.voices) ? result.voices : [];
        for (const item of items) {
          const normalized = normalizeVoice(item);
          if (normalized) collected.push(normalized);
        }
        if (!result?.next_page_token) break;
        pageToken = result.next_page_token;
      }

      res.json({ voices: collected });
    } catch (err) {
      const { status, message } = getApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Create a replicated custom voice from 24kHz mono 16-bit WAV reference + consent audio
  app.post('/api/voices/clone', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as {
      displayName?: unknown;
      store?: unknown;
      languageCode?: unknown;
      sourceAudioBase64?: unknown;
      consentAudioBase64?: unknown;
    };

    const displayName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const store = body?.store !== false;
    const languageCode =
      typeof body?.languageCode === 'string' && body.languageCode.trim()
        ? body.languageCode.trim().slice(0, 20)
        : undefined;
    const sourceAudioBase64 =
      typeof body?.sourceAudioBase64 === 'string' ? body.sourceAudioBase64.trim() : '';
    const consentAudioBase64 =
      typeof body?.consentAudioBase64 === 'string' ? body.consentAudioBase64.trim() : '';

    if (!displayName || displayName.length > 100) {
      res.status(400).json({ error: 'Please provide a valid voice name (1–100 characters).' });
      return;
    }
    if (!isValidWavBase64(sourceAudioBase64)) {
      res.status(400).json({ error: 'Reference audio sample is missing, invalid, or exceeds the size limit.' });
      return;
    }
    if (!isValidWavBase64(consentAudioBase64)) {
      res.status(400).json({ error: 'Consent audio recording is missing, invalid, or exceeds the size limit.' });
      return;
    }

    try {
      const created = await audioAi.voices.create({
        store,
        voice: {
          type: 'replicated',
          display_name: displayName,
          ...(languageCode ? { language_code: languageCode } : {}),
          replicated: {
            source_audio: {
              data: sourceAudioBase64,
              mime_type: 'audio/wav',
            },
            consent_audio: {
              data: consentAudioBase64,
              mime_type: 'audio/wav',
            },
          },
        },
      });

      const normalized = normalizeVoice({
        ...created,
        display_name: created?.display_name || displayName,
        type: created?.type || 'replicated',
      });

      if (!normalized) {
        res.status(502).json({ error: 'Gemini Voices API did not return a voice identifier or key.' });
        return;
      }

      res.status(201).json({ voice: normalized });
    } catch (err) {
      const { status, message } = getApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Delete a custom stored voice (store: true)
  app.delete('/api/voices/:id', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const rawId = decodeURIComponent(String(req.params.id || '')).trim();
    const cleanId = rawId.startsWith('voices/') ? rawId.slice('voices/'.length) : rawId;

    if (!SAFE_VOICE_ID_REGEX.test(cleanId)) {
      res.status(400).json({ error: 'Invalid voice identifier.' });
      return;
    }
    if (!cleanId.startsWith('voice_')) {
      res.status(400).json({ error: 'Only server-stored custom voices (voice_*) can be deleted via the API.' });
      return;
    }

    try {
      await audioAi.voices.delete(cleanId);
      res.json({ deleted: true, id: cleanId });
    } catch (err) {
      const { status, message } = getApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Generate Khmer speech using Gemini 3.8 TTS via Interactions API (v1beta)
  app.post('/api/tts/generate', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as {
      text?: unknown;
      voice?: unknown;
      model?: unknown;
      style?: unknown;
      language?: unknown;
    };

    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const voice = typeof body?.voice === 'string' ? body.voice.trim() : '';
    const model =
      typeof body?.model === 'string' && ALLOWED_TTS_MODELS.has(body.model)
        ? body.model
        : 'gemini-3.8-flash-tts';
    const style = typeof body?.style === 'string' ? body.style.trim().slice(0, 500) : '';
    const language =
      typeof body?.language === 'string' && body.language.trim()
        ? body.language.trim().slice(0, 20)
        : undefined;

    if (!text) {
      res.status(400).json({ error: 'Please enter text to synthesize.' });
      return;
    }
    if (text.length > 2000) {
      res.status(400).json({ error: 'Input text must be 2,000 characters or fewer.' });
      return;
    }
    if (!voice || voice.length > 300) {
      res.status(400).json({ error: 'Please select a valid voice.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model,
        input: [
          {
            type: 'text',
            text,
            ...(style
              ? {
                  annotations: [
                    {
                      type: 'speech_metadata',
                      style,
                    },
                  ],
                }
              : {}),
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              voice,
              ...(language ? { language } : {}),
            },
          ],
        },
        store: false,
      });

      let audioData = interaction.output_audio?.data;
      let mimeType = interaction.output_audio?.mime_type || 'audio/wav';

      if (!audioData && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const item of step.content) {
              if (item.type === 'audio' && item.data) {
                audioData = item.data;
                mimeType = item.mime_type || 'audio/wav';
              }
            }
          }
        }
      }

      if (!audioData) {
        res.status(502).json({ error: 'Gemini TTS did not return audio data for this request.' });
        return;
      }

      res.json({
        audioBase64: audioData,
        mimeType,
        model,
        voice,
      });
    } catch (err) {
      const { status, message } = getApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Return 404 JSON for unknown /api routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KhmerVoice Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
