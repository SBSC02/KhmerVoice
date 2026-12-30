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

const ALLOWED_MEDIA_MIME_MAP: Record<string, { mime: string; modality: 'audio' | 'video' }> = {
  'audio/wav': { mime: 'audio/wav', modality: 'audio' },
  'audio/x-wav': { mime: 'audio/wav', modality: 'audio' },
  'audio/wave': { mime: 'audio/wav', modality: 'audio' },
  'audio/mpeg': { mime: 'audio/mp3', modality: 'audio' },
  'audio/mp3': { mime: 'audio/mp3', modality: 'audio' },
  'audio/mp4': { mime: 'audio/mp4', modality: 'audio' },
  'audio/m4a': { mime: 'audio/mp4', modality: 'audio' },
  'audio/x-m4a': { mime: 'audio/mp4', modality: 'audio' },
  'audio/aac': { mime: 'audio/aac', modality: 'audio' },
  'audio/ogg': { mime: 'audio/ogg', modality: 'audio' },
  'audio/webm': { mime: 'audio/webm', modality: 'audio' },
  'audio/flac': { mime: 'audio/flac', modality: 'audio' },
  'video/mp4': { mime: 'video/mp4', modality: 'video' },
  'video/webm': { mime: 'video/webm', modality: 'video' },
};

const ALLOWED_PROOFREAD_ACTIONS = new Set(['fix', 'tone', 'summarize', 'translate']);
const ALLOWED_TONES: Record<string, string> = {
  formal: 'Formal, respectful, professional Khmer suitable for official documents and correspondence',
  casual: 'Natural, friendly, everyday conversational Khmer suitable for friends and general audiences',
  news: 'Clear, concise, neutral Khmer news broadcast anchor style',
  social: 'Engaging, lively, modern Khmer suitable for social media captions and posts',
};

const BASE64_REGEX = /^[A-Za-z0-9+/=\s]+$/;
const SAFE_VOICE_ID_REGEX = /^[a-zA-Z0-9_-]{3,160}$/;
const MAX_AUDIO_BASE64_CHARS = 26_000_000; // ~19.5 MB decoded
const MAX_PROOFREAD_CHARS = 10_000;

// Shared client for multimodal transcription & Khmer proofreading/translation.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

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

  // Transcribe Khmer / mixed Khmer-English audio or video into structured JSON segments
  app.post('/api/transcribe', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      languageHint?: unknown;
    };

    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawMime =
      typeof body?.mimeType === 'string'
        ? body.mimeType.split(';')[0].trim().toLowerCase()
        : '';
    const mediaSpec = ALLOWED_MEDIA_MIME_MAP[rawMime];

    if (!mediaSpec) {
      res.status(400).json({
        error: 'Unsupported media format. Please upload MP3, WAV, M4A, WEBM, MP4, OGG, AAC, or FLAC.',
      });
      return;
    }
    if (!isValidWavBase64(audioBase64)) {
      res.status(400).json({
        error: 'Audio/video data is missing, invalid, or exceeds the 18 MB upload limit.',
      });
      return;
    }

    const langHint =
      body?.languageHint === 'km' || body?.languageHint === 'km-en' || body?.languageHint === 'auto'
        ? body.languageHint
        : 'km-en';
    const langInstruction =
      langHint === 'km'
        ? 'The speech is primarily in Khmer (ខ្មែរ). Write Khmer using proper Khmer Unicode script.'
        : langHint === 'km-en'
          ? 'The speech is in Khmer (ខ្មែរ) and may include mixed English words or phrases. Keep Khmer in Khmer Unicode script and English words in Latin script.'
          : 'Auto-detect the spoken language (Khmer, English, or mixed). Write Khmer in Khmer Unicode script.';

    const prompt = [
      'Transcribe this recording accurately into chronological spoken segments.',
      langInstruction,
      'Identify distinct speakers consistently as "Speaker 1", "Speaker 2", etc. (use "Speaker 1" if there is only one speaker).',
      'Provide accurate `start` and `end` timestamps in seconds (numbers, e.g., 0, 4.2).',
      'Do not summarize, translate, or add commentary—return only the verbatim transcript segments.',
    ].join(' ');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: mediaSpec.modality,
            mime_type: mediaSpec.mime,
            data: audioBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              segments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    start: {
                      type: 'number',
                      description: 'Segment start time in seconds.',
                    },
                    end: {
                      type: 'number',
                      description: 'Segment end time in seconds.',
                    },
                    speaker: {
                      type: 'string',
                      description: 'Speaker label such as Speaker 1 or Speaker 2.',
                    },
                    text: {
                      type: 'string',
                      description: 'Verbatim transcribed text for this segment.',
                    },
                  },
                  required: ['start', 'end', 'speaker', 'text'],
                },
              },
            },
            required: ['segments'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({ error: 'Gemini did not return transcription output.' });
        return;
      }

      let parsed: {
        segments?: Array<{
          start?: unknown;
          end?: unknown;
          speaker?: unknown;
          text?: unknown;
        }>;
      };
      try {
        const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
        parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText);
      } catch {
        res.status(502).json({ error: 'Could not parse structured transcript response from Gemini.' });
        return;
      }

      const rawSegments = Array.isArray(parsed?.segments) ? parsed.segments : [];
      const segments = rawSegments
        .map((seg, idx) => {
          const text = typeof seg?.text === 'string' ? seg.text.trim() : '';
          if (!text) return null;
          const startNum = Number(seg?.start);
          const endNum = Number(seg?.end);
          const start = Number.isFinite(startNum) && startNum >= 0 ? startNum : 0;
          const end = Number.isFinite(endNum) && endNum >= start ? endNum : start + 1;
          const speaker =
            typeof seg?.speaker === 'string' && seg.speaker.trim()
              ? seg.speaker.trim().slice(0, 60)
              : 'Speaker 1';
          return {
            id: `seg_${Date.now()}_${idx}`,
            start,
            end,
            speaker,
            text,
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      res.json({ segments });
    } catch (err) {
      const { status, message } = getApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Khmer proofreading, tone rewrite, bullet-point summary, and Khmer <-> English translation
  app.post('/api/proofread', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as {
      text?: unknown;
      action?: unknown;
      tone?: unknown;
      targetLang?: unknown;
    };

    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const action = typeof body?.action === 'string' ? body.action : '';
    const tone =
      typeof body?.tone === 'string' && body.tone in ALLOWED_TONES ? body.tone : 'formal';
    const targetLang = body?.targetLang === 'km' ? 'km' : 'en';

    if (!text) {
      res.status(400).json({ error: 'Please enter text to process.' });
      return;
    }
    if (text.length > MAX_PROOFREAD_CHARS) {
      res.status(400).json({
        error: `Text must be ${MAX_PROOFREAD_CHARS.toLocaleString()} characters or fewer.`,
      });
      return;
    }
    if (!ALLOWED_PROOFREAD_ACTIONS.has(action)) {
      res.status(400).json({ error: 'Invalid proofread action.' });
      return;
    }

    try {
      if (action === 'fix') {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You are a native Cambodian Khmer language editor and proofreader. Fix Khmer spelling, Unicode subscript/vowel ordering, grammar, and punctuation while preserving the author’s exact meaning. Write the brief summary and correction reasons clearly in English (or Khmer if short and helpful).',
          input: `Proofread and correct the following text:\n\n${text}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                outputText: {
                  type: 'string',
                  description: 'The fully corrected text.',
                },
                summary: {
                  type: 'string',
                  description: 'A brief 1-2 sentence summary of what was fixed.',
                },
                corrections: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      original: { type: 'string' },
                      corrected: { type: 'string' },
                      reason: { type: 'string' },
                    },
                    required: ['original', 'corrected', 'reason'],
                  },
                },
              },
              required: ['outputText', 'summary', 'corrections'],
            },
          },
        });

        const rawText = interaction.output_text?.trim() || '';
        const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText) as {
          outputText?: string;
          summary?: string;
          corrections?: Array<{ original?: string; corrected?: string; reason?: string }>;
        };

        res.json({
          action: 'fix',
          outputText: typeof parsed.outputText === 'string' ? parsed.outputText : text,
          summary: typeof parsed.summary === 'string' ? parsed.summary : '',
          corrections: Array.isArray(parsed.corrections)
            ? parsed.corrections
                .filter((c) => c && typeof c.original === 'string' && typeof c.corrected === 'string')
                .map((c) => ({
                  original: String(c.original),
                  corrected: String(c.corrected),
                  reason: typeof c.reason === 'string' ? c.reason : '',
                }))
            : [],
        });
        return;
      }

      if (action === 'tone') {
        const toneDescription = ALLOWED_TONES[tone];
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: `You are a native Cambodian Khmer writer. Rewrite the input text in the requested tone while preserving the core facts and meaning. Target tone: ${toneDescription}. Output in the same language as the input (Khmer if the input is Khmer).`,
          input: `Rewrite this text in the target tone:\n\n${text}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                outputText: { type: 'string' },
                summary: {
                  type: 'string',
                  description: 'One short sentence describing the tone adjustments made.',
                },
              },
              required: ['outputText', 'summary'],
            },
          },
        });

        const rawText = interaction.output_text?.trim() || '';
        const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText) as {
          outputText?: string;
          summary?: string;
        };

        res.json({
          action: 'tone',
          outputText: typeof parsed.outputText === 'string' ? parsed.outputText : text,
          summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        });
        return;
      }

      if (action === 'summarize') {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You are a concise Khmer editor. Summarize the provided text into clear, accurate bullet points in the same language as the input (Khmer if Khmer, English if English). Keep each bullet short and informative.',
          input: `Summarize the following text into concise bullet points:\n\n${text}`,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                bullets: {
                  type: 'array',
                  items: { type: 'string' },
                },
                outputText: {
                  type: 'string',
                  description: 'All bullet points formatted as lines starting with "- ".',
                },
              },
              required: ['bullets', 'outputText'],
            },
          },
        });

        const rawText = interaction.output_text?.trim() || '';
        const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText) as {
          bullets?: unknown[];
          outputText?: string;
        };

        const bullets = Array.isArray(parsed.bullets)
          ? parsed.bullets.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
          : [];
        const outputText =
          typeof parsed.outputText === 'string' && parsed.outputText.trim()
            ? parsed.outputText.trim()
            : bullets.map((b) => `- ${b}`).join('\n');

        res.json({
          action: 'summarize',
          bullets,
          outputText,
        });
        return;
      }

      // action === 'translate'
      const targetName = targetLang === 'km' ? 'Khmer (ខ្មែរ, proper Unicode script)' : 'English';
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are a professional Khmer-English translator. Translate the user's text faithfully and naturally into ${targetName}. Do not add explanations outside the JSON fields.`,
        input: `Translate this text into ${targetName}:\n\n${text}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              outputText: { type: 'string' },
              sourceLanguage: { type: 'string' },
              targetLanguage: { type: 'string' },
            },
            required: ['outputText', 'sourceLanguage', 'targetLanguage'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/) || rawText.match(/(\{[\s\S]*\})/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[1] : rawText) as {
        outputText?: string;
        sourceLanguage?: string;
        targetLanguage?: string;
      };

      res.json({
        action: 'translate',
        outputText: typeof parsed.outputText === 'string' ? parsed.outputText : '',
        sourceLanguage: typeof parsed.sourceLanguage === 'string' ? parsed.sourceLanguage : '',
        targetLanguage:
          typeof parsed.targetLanguage === 'string'
            ? parsed.targetLanguage
            : targetLang === 'km'
              ? 'Khmer'
              : 'English',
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
