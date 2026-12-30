export type Language = 'en' | 'km';

export type TabId = 'studio' | 'clone' | 'library' | 'stt' | 'proofread';

export type ProofreadAction = 'fix' | 'tone' | 'summarize' | 'translate';

export type ProofreadTone = 'formal' | 'casual' | 'news' | 'social';

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  speaker: string;
  text: string;
}

export interface ProofreadCorrection {
  original: string;
  corrected: string;
  reason: string;
}

export interface ProofreadResult {
  action: ProofreadAction;
  outputText: string;
  summary?: string;
  corrections?: ProofreadCorrection[];
  bullets?: string[];
  sourceLanguage?: string;
  targetLanguage?: string;
}

export type VoiceType = 'replicated' | 'prompted' | 'prebuilt';

export type VoiceStorage = 'stateful' | 'stateless' | 'catalog';

export type TtsModelId = 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';

export interface VoiceRecord {
  id: string;
  key?: string;
  name: string;
  type: VoiceType;
  storage: VoiceStorage;
  accent?: string;
  gender?: string;
  languageCode?: string;
  description?: string;
  model?: string;
  expireTime?: string;
  isLocalKey?: boolean;
}

export interface ConvertedAudio {
  wavBlob: Blob;
  base64: string;
  duration: number;
  peaks: number[];
  url: string;
  sizeBytes: number;
  sourceLabel: string;
}

export interface GenerationClip {
  id: string;
  text: string;
  voiceId: string;
  voiceName: string;
  model: TtsModelId;
  style: string;
  pacing: number;
  duration: number;
  peaks: number[];
  url: string;
  wavBlob: Blob;
  timestamp: string;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'warning';
}
