import { SynthesizeOptions, SynthesizerFn } from './tts';
export declare function createAzureSynthesizer(region: string, apiKey: string): SynthesizerFn;
/**
 * The locale a voice name starts with, for `xml:lang`: "zh-CN-Yunfan:DragonHDLatestNeural" →
 * "zh-CN", "zh-CN-liaoning-XiaobeiNeural" → "zh-CN-liaoning", "zh-Multitalker:…" → "zh".
 * A wrong label can make a multilingual voice read text shared between languages (汉字/漢字)
 * in the wrong one. Names without a locale get "en-US": SSML requires some value.
 */
export declare function voiceLocale(voice: string): string;
export declare function buildSsml({ text, voice, speed, pronunciation }: SynthesizeOptions): string;
//# sourceMappingURL=azure.d.ts.map