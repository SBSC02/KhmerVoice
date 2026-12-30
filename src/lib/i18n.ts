import type { Language, VoiceRecord } from '../types';

export const CONSENT_PHRASE =
  'I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.';

export const FALLBACK_PREBUILT_VOICES: VoiceRecord[] = [
  {
    id: 'Kore',
    name: 'Kore',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Firm · Clear',
    gender: 'Female',
    description: 'Balanced, clear prebuilt Gemini studio voice.',
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Breezy · Expressive',
    gender: 'Female',
    description: 'Warm, expressive prebuilt Gemini studio voice.',
  },
  {
    id: 'Charon',
    name: 'Charon',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Informative · Calm',
    gender: 'Male',
    description: 'Deep, steady prebuilt Gemini studio voice.',
  },
  {
    id: 'Puck',
    name: 'Puck',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Upbeat · Conversational',
    gender: 'Male',
    description: 'Lively conversational prebuilt Gemini studio voice.',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Excitable · Rich',
    gender: 'Male',
    description: 'Bold, dynamic prebuilt Gemini studio voice.',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    type: 'prebuilt',
    storage: 'catalog',
    accent: 'Bright · Natural',
    gender: 'Female',
    description: 'Light, natural prebuilt Gemini studio voice.',
  },
];

export const KHMER_SAMPLES = {
  greeting:
    'សួស្តីប្រិយមិត្តទាំងអស់គ្នា! សូមស្វាគមន៍មកកាន់កម្មវិធីបង្កើត និងចម្លងសំឡេងភាសាខ្មែរ KhmerVoice Studio។ <short pause> អ្នកអាចសាកល្បងស្តាប់សំឡេងធម្មជាតិ ឬចម្លងសំឡេងផ្ទាល់ខ្លួនរបស់អ្នកបានយ៉ាងងាយស្រួល។',
  news:
    'សួស្តីទស្សនិកជនជាទីមេត្រី! ព័ត៌មានបច្ចេកវិទ្យាថ្ងៃនេះ៖ <short pause> បច្ចេកវិទ្យាបញ្ញាសិប្បនិម្មិតជំនាន់ថ្មីកំពុងជួយអ្នកផលិតមាតិកាកម្ពុជា បង្កើតសំឡេងអានអត្ថបទភាសាខ្មែរបានយ៉ាងច្បាស់ និងធម្មជាតិ។',
  promo:
    'ចង់បង្កើតវីដេអូ និងផតខាសជាភាសាខ្មែរឱ្យកាន់តែទាក់ទាញមែនទេ? <breath> សាកល្បងប្រើ KhmerVoice Studio ថ្ងៃនេះ! គ្រាន់តែថតសំឡេង ១០ វិនាទី អ្នកនឹងទទួលបានសំឡេងផ្ទាល់ខ្លួនភ្លាមៗ។',
} as const;

export const STYLE_PRESETS = [
  {
    id: 'warm',
    style: 'Warm, friendly, natural Phnom Penh conversational tone',
    labelEn: 'Warm & Friendly',
    labelKm: 'កក់ក្ដៅ និងរាក់ទាក់',
  },
  {
    id: 'news',
    style: 'Clear, formal, authoritative news broadcast anchor',
    labelEn: 'News Anchor',
    labelKm: 'អ្នកអានព័ត៌មាន',
  },
  {
    id: 'story',
    style: 'Calm, gentle, expressive audiobook storyteller',
    labelEn: 'Storyteller',
    labelKm: 'អ្នកនិទានរឿង',
  },
  {
    id: 'promo',
    style: 'Upbeat, energetic commercial advertisement',
    labelEn: 'Energetic Promo',
    labelKm: 'ស្វាហាប់ (ពាណិជ្ជកម្ម)',
  },
] as const;

export const VOCAL_TAGS = ['<short pause>', '<breath>', '<laugh>', '<sigh>'] as const;

export const TRANSLATIONS: Record<
  Language,
  {
    tabStudio: string;
    tabClone: string;
    tabLibrary: string;
    scriptTitle: string;
    scriptHint: string;
    scriptPlaceholder: string;
    sampleGreeting: string;
    sampleNews: string;
    samplePromo: string;
    vocalTags: string;
    clearText: string;
    selectVoice: string;
    clonedGroup: string;
    prebuiltGroup: string;
    selectModel: string;
    modelFlashLabel: string;
    modelLiteLabel: string;
    deliveryStyle: string;
    optional: string;
    stylePlaceholder: string;
    pacing: string;
    pacingSlow: string;
    pacingNormal: string;
    pacingFast: string;
    generateBtn: string;
    generatingBtn: string;
    outputPlayer: string;
    noClipYet: string;
    readyLabel: string;
    wavReadyLabel: string;
    downloadWav: string;
    inspectPayload: string;
    hidePayload: string;
    historyTitle: string;
    historyEmpty: string;
    cloneTitle: string;
    cloneSubtitle: string;
    voiceNameLabel: string;
    voiceNamePlaceholder: string;
    storageModeLabel: string;
    storageStateful: string;
    storageStateless: string;
    voiceLanguageLabel: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Note: string;
    readAloudLabel: string;
    copyPhrase: string;
    recordMic: string;
    recordConsent: string;
    stopRecording: string;
    uploadAudio: string;
    convertingAudio: string;
    playPreview: string;
    stopPreview: string;
    clearClip: string;
    waitingRef: string;
    waitingConsent: string;
    durationShortWarn: string;
    durationLongWarn: string;
    wavGuarantee: string;
    createCloneBtn: string;
    creatingCloneBtn: string;
    libraryTitle: string;
    librarySubtitle: string;
    filterAll: string;
    filterCloned: string;
    filterPrebuilt: string;
    searchPlaceholder: string;
    refreshVoices: string;
    newVoiceBtn: string;
    useInStudio: string;
    activeInStudio: string;
    deleteVoice: string;
    confirmDelete: string;
    cancelDelete: string;
    emptyVoices: string;
    syncWarningPrefix: string;
    retry: string;
    typeCloned: string;
    typePrompted: string;
    typePrebuilt: string;
    statelessBadge: string;
    copied: string;
    switchLangLabel: string;
    footerNote: string;
    clearHistory: string;
    voiceCreatedToast: string;
    voiceDeletedToast: string;
    speechGeneratedToast: string;
    micDeniedError: string;
    micUnavailableError: string;
    decodeError: string;
    enterTextWarning: string;
    enterNameWarning: string;
    bothClipsWarning: string;
  }
> = {
  en: {
    tabStudio: 'TTS Studio',
    tabClone: 'Clone Voice',
    tabLibrary: 'My Voices',
    scriptTitle: 'Khmer Script Input',
    scriptHint: 'Input text is read strictly verbatim. Use delivery controls below for tone and pacing.',
    scriptPlaceholder: 'សូមបញ្ចូលអត្ថបទភាសាខ្មែរនៅទីនេះ...',
    sampleGreeting: 'សួស្តី (Greeting)',
    sampleNews: 'ព័ត៌មាន (News)',
    samplePromo: 'ផ្សព្វផ្សាយ (Promo)',
    vocalTags: 'Vocal tags:',
    clearText: 'Clear',
    selectVoice: 'Active Voice',
    clonedGroup: 'Cloned Voices (Replicated)',
    prebuiltGroup: 'Prebuilt Gemini Studio Voices',
    selectModel: 'Gemini TTS Model',
    modelFlashLabel: 'gemini-3.8-flash-tts (Highest Quality)',
    modelLiteLabel: 'gemini-3.8-flash-lite-tts (Faster)',
    deliveryStyle: 'Delivery Style',
    optional: 'Optional · speech_metadata',
    stylePlaceholder: 'e.g., calm and relaxed, warm storytelling...',
    pacing: 'Pacing',
    pacingSlow: 'Slow',
    pacingNormal: 'Normal',
    pacingFast: 'Fast',
    generateBtn: 'Generate Khmer Speech',
    generatingBtn: 'Synthesizing...',
    outputPlayer: 'Output Audio',
    noClipYet: 'No clip generated yet',
    readyLabel: 'Idle',
    wavReadyLabel: '24kHz WAV',
    downloadWav: 'Download WAV',
    inspectPayload: 'Inspect request payload',
    hidePayload: 'Hide request payload',
    historyTitle: 'Recent Generations',
    historyEmpty: 'Generated Khmer speech clips appear here for replay and WAV download.',
    cloneTitle: 'Clone a Voice',
    cloneSubtitle:
      'Record or upload a 10–30s voice sample and spoken consent clip. Your browser automatically converts audio to 24kHz mono 16-bit LINEAR16 WAV.',
    voiceNameLabel: 'Custom Voice Name',
    voiceNamePlaceholder: 'e.g., Sokha Studio Voice / សំឡេងសុខា',
    storageModeLabel: 'Storage Mode',
    storageStateful: 'Saved to Library (store: true)',
    storageStateless: 'Local 7-Day Key (store: false)',
    voiceLanguageLabel: 'Primary Language',
    step1Title: '1. Reference Voice Sample',
    step1Desc: 'Record 10–30 seconds of clear speech in Khmer or English with minimal background noise.',
    step2Title: '2. Spoken Consent Recording',
    step2Note:
      'Speak this consent phrase in English (or one of Google’s 30 supported consent locales), then use the cloned voice for Khmer speech.',
    readAloudLabel: 'Read this exact phrase aloud:',
    copyPhrase: 'Copy',
    recordMic: 'Record Mic',
    recordConsent: 'Record Consent',
    stopRecording: 'Stop Recording',
    uploadAudio: 'Upload Audio',
    convertingAudio: 'Converting to 24kHz WAV...',
    playPreview: 'Play',
    stopPreview: 'Stop',
    clearClip: 'Remove',
    waitingRef: 'Waiting for reference sample (24kHz mono WAV)',
    waitingConsent: 'Waiting for consent recording (24kHz mono WAV)',
    durationShortWarn: 'Tip: 10–30 seconds gives the best voice replication quality.',
    durationLongWarn: 'Tip: Trimming to 10–30 seconds is recommended for optimal cloning.',
    wavGuarantee: 'Converted locally via Web Audio API to 24,000 Hz · Mono · 16-bit LINEAR16 WAV.',
    createCloneBtn: 'Create Cloned Voice',
    creatingCloneBtn: 'Creating Voice...',
    libraryTitle: 'My Voices Library',
    librarySubtitle: 'Select or manage your replicated voices and prebuilt Gemini studio voices.',
    filterAll: 'All',
    filterCloned: 'Cloned',
    filterPrebuilt: 'Prebuilt',
    searchPlaceholder: 'Search voices...',
    refreshVoices: 'Refresh',
    newVoiceBtn: 'Clone New',
    useInStudio: 'Use in Studio',
    activeInStudio: 'Active in Studio',
    deleteVoice: 'Delete',
    confirmDelete: 'Confirm delete',
    cancelDelete: 'Cancel',
    emptyVoices: 'No matching voices found. Try clearing your filter or clone a new voice.',
    syncWarningPrefix: 'Could not load live voice list:',
    retry: 'Retry',
    typeCloned: 'Cloned',
    typePrompted: 'Designed',
    typePrebuilt: 'Prebuilt',
    statelessBadge: 'Local key · 7 days',
    copied: 'Copied to clipboard.',
    switchLangLabel: 'ខ្មែរ',
    footerNote: 'Powered by Gemini 3.8 TTS & Voices API (v1beta) · Kantumruy Pro',
    clearHistory: 'Clear all',
    voiceCreatedToast: 'Cloned voice created and activated in Studio.',
    voiceDeletedToast: 'Custom voice removed.',
    speechGeneratedToast: 'Khmer speech generated.',
    micDeniedError: 'Microphone permission was denied. Please allow access or upload an audio file.',
    micUnavailableError: 'Microphone recording is not available in this browser. Please upload an audio file.',
    decodeError: 'Could not decode this audio file. Please try WAV, MP3, M4A, or WebM.',
    enterTextWarning: 'Please enter Khmer text to synthesize.',
    enterNameWarning: 'Please enter a name for your cloned voice.',
    bothClipsWarning: 'Both the reference sample and the spoken consent recording are required.',
  },
  km: {
    tabStudio: 'បង្កើតសំឡេង',
    tabClone: 'ចម្លងសំឡេង',
    tabLibrary: 'បណ្ណាល័យសំឡេង',
    scriptTitle: 'អត្ថបទភាសាខ្មែរ',
    scriptHint: 'អត្ថបទត្រូវបានអានតាមតួអក្សរពិត។ ប្រើការកំណត់ខាងក្រោមដើម្បីប្ដូររចនាប័ទ្ម និងល្បឿន។',
    scriptPlaceholder: 'សូមបញ្ចូលអត្ថបទភាសាខ្មែរនៅទីនេះ...',
    sampleGreeting: 'សួស្តី (ស្វាគមន៍)',
    sampleNews: 'ព័ត៌មាន',
    samplePromo: 'ផ្សព្វផ្សាយ',
    vocalTags: 'សញ្ញាសំឡេង៖',
    clearText: 'សម្អាត',
    selectVoice: 'ជ្រើសរើសសំឡេង',
    clonedGroup: 'សំឡេងដែលបានចម្លង',
    prebuiltGroup: 'សំឡេងស្តង់ដាររបស់ Gemini',
    selectModel: 'ម៉ូដែល Gemini TTS',
    modelFlashLabel: 'gemini-3.8-flash-tts (គុណភាពខ្ពស់បំផុត)',
    modelLiteLabel: 'gemini-3.8-flash-lite-tts (លឿនជាង)',
    deliveryStyle: 'រចនាប័ទ្មនិយាយ',
    optional: 'ជម្រើសបន្ថែម · speech_metadata',
    stylePlaceholder: 'ឧទាហរណ៍៖ ស្ងប់ស្ងាត់ កក់ក្ដៅ ឬនិទានរឿង...',
    pacing: 'ល្បឿនអាន',
    pacingSlow: 'យឺត',
    pacingNormal: 'ធម្មតា',
    pacingFast: 'លឿន',
    generateBtn: 'បង្កើតសំឡេងភាសាខ្មែរ',
    generatingBtn: 'កំពុងបង្កើត...',
    outputPlayer: 'សំឡេងដែលបានបង្កើត',
    noClipYet: 'មិនទាន់មានសំឡេងទេ',
    readyLabel: 'រួចរាល់',
    wavReadyLabel: '24kHz WAV',
    downloadWav: 'ទាញយក WAV',
    inspectPayload: 'មើលទិន្នន័យសំណើ API',
    hidePayload: 'លាក់ទិន្នន័យសំណើ API',
    historyTitle: 'ប្រវត្តិការបង្កើតថ្មីៗ',
    historyEmpty: 'សំឡេងភាសាខ្មែរដែលបានបង្កើតនឹងបង្ហាញនៅទីនេះសម្រាប់ស្តាប់ឡើងវិញ និងទាញយក WAV។',
    cloneTitle: 'ចម្លងសំឡេងថ្មី',
    cloneSubtitle:
      'ថត ឬបង្ហោះសំឡេងគំរូ ១០–៣០ វិនាទី និងសំឡេងយល់ព្រម។ កម្មវិធីនឹងបម្លែងជា 24kHz mono 16-bit LINEAR16 WAV ដោយស្វ័យប្រវត្តិ។',
    voiceNameLabel: 'ឈ្មោះសំឡេងរបស់អ្នក',
    voiceNamePlaceholder: 'ឧទាហរណ៍៖ សំឡេងសុខា / Sokha Studio Voice',
    storageModeLabel: 'របៀបរក្សាទុក',
    storageStateful: 'រក្សាទុកក្នុងបណ្ណាល័យ (store: true)',
    storageStateless: 'សោរក្សាទុកលើឧបករណ៍ ៧ ថ្ងៃ (store: false)',
    voiceLanguageLabel: 'ភាសាចម្បង',
    step1Title: '១. សំឡេងគំរូ',
    step1Desc: 'ថតសំឡេងច្បាស់ប្រវែង ១០–៣០ វិនាទី ជាភាសាខ្មែរ ឬអង់គ្លេស ដោយគ្មានសំឡេងរំខាន។',
    step2Title: '២. សំឡេងយល់ព្រម',
    step2Note:
      'សូមអានឃ្លាយល់ព្រមនេះជាភាសាអង់គ្លេស (ឬភាសាដែលគាំទ្រ) បន្ទាប់មកអ្នកអាចប្រើសំឡេងដែលបានចម្លងដើម្បីអានភាសាខ្មែរ។',
    readAloudLabel: 'សូមអានឃ្លានេះឱ្យច្បាស់៖',
    copyPhrase: 'ចម្លង',
    recordMic: 'ថតសំឡេង',
    recordConsent: 'ថតសំឡេងយល់ព្រម',
    stopRecording: 'បញ្ឈប់ការថត',
    uploadAudio: 'បង្ហោះឯកសារ',
    convertingAudio: 'កំពុងបម្លែងជា 24kHz WAV...',
    playPreview: 'ចាក់',
    stopPreview: 'ផ្អាក',
    clearClip: 'លុប',
    waitingRef: 'កំពុងរង់ចាំសំឡេងគំរូ (24kHz mono WAV)',
    waitingConsent: 'កំពុងរង់ចាំសំឡេងយល់ព្រម (24kHz mono WAV)',
    durationShortWarn: 'គន្លឹះ៖ ប្រវែង ១០–៣០ វិនាទីផ្តល់គុណភាពចម្លងសំឡេងល្អបំផុត។',
    durationLongWarn: 'គន្លឹះ៖ គួរកាត់ឱ្យនៅប្រហែល ១០–៣០ វិនាទីសម្រាប់លទ្ធផលល្អបំផុត។',
    wavGuarantee: 'បម្លែងដោយ Web Audio API ជា 24,000 Hz · Mono · 16-bit LINEAR16 WAV ក្នុងកម្មវិធីរុករក។',
    createCloneBtn: 'បង្កើតសំឡេងចម្លង',
    creatingCloneBtn: 'កំពុងបង្កើតសំឡេង...',
    libraryTitle: 'បណ្ណាល័យសំឡេងរបស់ខ្ញុំ',
    librarySubtitle: 'ជ្រើសរើស ឬគ្រប់គ្រងសំឡេងដែលបានចម្លង និងសំឡេងស្តង់ដាររបស់ Gemini។',
    filterAll: 'ទាំងអស់',
    filterCloned: 'បានចម្លង',
    filterPrebuilt: 'ស្តង់ដារ',
    searchPlaceholder: 'ស្វែងរកសំឡេង...',
    refreshVoices: 'ធ្វើបច្ចុប្បន្នភាព',
    newVoiceBtn: 'ចម្លងសំឡេងថ្មី',
    useInStudio: 'ប្រើក្នុងស្ទូឌីយោ',
    activeInStudio: 'កំពុងប្រើ',
    deleteVoice: 'លុប',
    confirmDelete: 'បញ្ជាក់ការលុប',
    cancelDelete: 'បោះបង់',
    emptyVoices: 'រកមិនឃើញសំឡេងដែលត្រូវគ្នាទេ។ សាកល្បងសម្អាតតម្រង ឬចម្លងសំឡេងថ្មី។',
    syncWarningPrefix: 'មិនអាចទាញយកបញ្ជីសំឡេងផ្ទាល់បានទេ៖',
    retry: 'ព្យាយាមម្ដងទៀត',
    typeCloned: 'បានចម្លង',
    typePrompted: 'បានរចនា',
    typePrebuilt: 'ស្តង់ដារ',
    statelessBadge: 'សោរផ្ទាល់ · ៧ ថ្ងៃ',
    copied: 'បានចម្លងរួចរាល់។',
    switchLangLabel: 'EN',
    footerNote: 'ដំណើរការដោយ Gemini 3.8 TTS & Voices API (v1beta) · Kantumruy Pro',
    clearHistory: 'សម្អាតទាំងអស់',
    voiceCreatedToast: 'បានបង្កើតសំឡេងចម្លង និងដាក់ឱ្យប្រើក្នុងស្ទូឌីយោ។',
    voiceDeletedToast: 'បានលុបសំឡេងចម្លង។',
    speechGeneratedToast: 'បានបង្កើតសំឡេងភាសាខ្មែររួចរាល់។',
    micDeniedError: 'ការអនុញ្ញាតមីក្រូហ្វូនត្រូវបានបដិសេធ។ សូមអនុញ្ញាត ឬបង្ហោះឯកសារសំឡេង។',
    micUnavailableError: 'កម្មវិធីរុករកនេះមិនគាំទ្រការថតមីក្រូហ្វូនទេ។ សូមបង្ហោះឯកសារសំឡេង។',
    decodeError: 'មិនអាចអានឯកសារសំឡេងនេះបានទេ។ សូមប្រើ WAV, MP3, M4A ឬ WebM។',
    enterTextWarning: 'សូមបញ្ចូលអត្ថបទភាសាខ្មែរ។',
    enterNameWarning: 'សូមបញ្ចូលឈ្មោះសម្រាប់សំឡេងចម្លងរបស់អ្នក។',
    bothClipsWarning: 'ត្រូវការទាំងសំឡេងគំរូ និងសំឡេងយល់ព្រម។',
  },
};
