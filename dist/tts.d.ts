export interface SynthesizeOptions {
    text: string;
    voice: string;
    speed: number;
    pronunciation?: string | undefined;
}
export type SynthesizerFn = (options: SynthesizeOptions) => Promise<Buffer>;
export interface SpeechOptions {
    text: string;
    voice: string;
    speed: number;
    pronunciation?: string | undefined;
    outputDir: string;
    synthesizer: SynthesizerFn;
    force?: boolean;
}
/** The index of clips in an output dir: which file holds which text, voice and speed. */
export declare const INDEX_FILE = "index.json";
export interface SpeechResult {
    path: string;
    /** True when an existing clip was returned and nothing was synthesized. */
    reused: boolean;
}
/**
 * Synthesize `text`, or return the clip already made for exactly this text, pronunciation,
 * voice and speed.
 * With `force`, that clip (and only that one) is made again in place.
 */
export declare function synthesize(options: SpeechOptions): Promise<SpeechResult>;
export declare function synthesizeSpeech(options: SpeechOptions): Promise<string>;
//# sourceMappingURL=tts.d.ts.map