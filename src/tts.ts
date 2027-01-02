import * as fs from 'fs';
import * as path from 'path';

export interface SynthesizeOptions {
  text: string;
  voice: string;
  speed: number;
}

export type SynthesizerFn = (options: SynthesizeOptions) => Promise<Buffer>;

export interface SpeechOptions {
  text: string;
  voice: string;
  speed: number;
  outputDir: string;
  synthesizer: SynthesizerFn;
  force?: boolean;
}

const MAX_TEXT_IN_FILENAME = 30;

/** The index of clips in an output dir: which file holds which text, voice and speed. */
export const INDEX_FILE = 'index.json';

interface ClipIndex {
  version: 1;
  /** `voice␟speed␟text` → filename in the output dir. */
  clips: Record<string, string>;
}

export interface SpeechResult {
  path: string;
  /** True when an existing clip was returned and nothing was synthesized. */
  reused: boolean;
}

const clipKey = (voice: string, speed: number, text: string): string =>
  `${voice}\u241f${speed}\u241f${text}`;

function readIndex(outputDir: string): ClipIndex {
  const file = path.join(outputDir, INDEX_FILE);
  if (!fs.existsSync(file)) return { version: 1, clips: {} };
  const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as ClipIndex;
  return { version: 1, clips: parsed.clips ?? {} };
}

/** Write via a temp file and rename, so a crash never leaves a half-written file. */
function writeAtomic(file: string, data: Buffer | string): void {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A clip made before the index existed, reused only when its name can only mean this text:
 * the whole text fits the slug, the name is exactly `<slug>.mp3` or `<slug>-<digits>.mp3`, and
 * the index doesn't already hold it for another voice or speed.
 * (A prefix match would take "peut-être-….mp3" for "peut".)
 */
function legacyClip(
  outputDir: string,
  text: string,
  slug: string,
  index: ClipIndex,
): string | undefined {
  if (text.length > MAX_TEXT_IN_FILENAME) return undefined;
  const exact = new RegExp(`^${escapeRegExp(slug)}(-\\d+)?\\.mp3$`);
  // A file the index knows belongs to its own text, voice and speed.
  const indexed = new Set(Object.values(index.clips));
  return fs.readdirSync(outputDir).find((f) => exact.test(f) && !indexed.has(f));
}

/** `<slug>-<ms>.mp3`, moved on a millisecond at a time until no file has the name. */
function freshName(outputDir: string, slug: string): string {
  let t = Date.now();
  while (fs.existsSync(path.join(outputDir, `${slug}-${t}.mp3`))) t += 1;
  return `${slug}-${t}.mp3`;
}

/**
 * Synthesize `text`, or return the clip already made for exactly this text, voice and speed.
 * With `force`, that clip (and only that one) is made again in place.
 */
export async function synthesize(options: SpeechOptions): Promise<SpeechResult> {
  const { text, voice, speed, outputDir, synthesizer, force } = options;

  const slug = text.slice(0, MAX_TEXT_IN_FILENAME).replace(/[/\\?%*:|"<>]/g, '-');
  const key = clipKey(voice, speed, text);
  const index = readIndex(outputDir);
  const indexed = index.clips[key];
  const known =
    indexed && fs.existsSync(path.join(outputDir, indexed))
      ? indexed
      : legacyClip(outputDir, text, slug, index);

  if (known && !force) {
    if (!indexed) {
      index.clips[key] = known;
      writeAtomic(path.join(outputDir, INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
    }
    return { path: path.join(outputDir, known), reused: true };
  }

  const audioData = await synthesizer({ text, voice, speed });

  const filename = known ?? freshName(outputDir, slug);
  writeAtomic(path.join(outputDir, filename), audioData);
  // Re-read: another process may have added clips meanwhile.
  const latest = readIndex(outputDir);
  latest.clips[key] = filename;
  writeAtomic(path.join(outputDir, INDEX_FILE), `${JSON.stringify(latest, null, 2)}\n`);

  return { path: path.join(outputDir, filename), reused: false };
}

export async function synthesizeSpeech(options: SpeechOptions): Promise<string> {
  return (await synthesize(options)).path;
}
