import { SynthesizeOptions, SynthesizerFn } from './tts';
export declare function createAzureSynthesizer(region: string, apiKey: string): SynthesizerFn;
export declare function buildSsml({ text, voice, speed, pronunciation }: SynthesizeOptions): string;
//# sourceMappingURL=azure.d.ts.map