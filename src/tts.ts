import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface SynthesizeOptions {
  text: string;
  voice: string;
  speed: number;
  // SAPI phones, for text that is read in several ways, e.g. "zhang 3" for 长.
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

const MAX_TEXT_IN_FILENAME = 30;

/** The index of clips in an output dir: which file holds which text, voice and speed. */
export const INDEX_FILE = 'index.json';

interface ClipIndex {
  version: 1;
  /** `voice␟speed␟text`, then `␟pronunciation` if there is one → filename in the output dir. */
  clips: Record<string, string>;
}

export interface SpeechResult {
  path: string;
  /** True when an existing clip was returned and nothing was synthesized. */
  reused: boolean;
}

const clipKey = (voice: string, speed: number, text: string, pronunciation?: string): string =>
  [voice, speed, text, ...(pronunciation ? [pronunciation] : [])].join('\u241f');

const slugOf = (text: string): string =>
  text.slice(0, MAX_TEXT_IN_FILENAME).replace(/[/\\?%*:|"<>]/g, '-');

/**
 * The part of a filename before the timestamp. If the text does not fit unchanged, a hash
 * keeps similar texts apart.
 */
function fileStem(text: string, pronunciation?: string): string {
  const slug = slugOf(text);
  const stem = slug === text
    ? slug
    : `${slug}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
  return pronunciation ? `${stem} (${pronunciation.replace(/[/\\?%*:|"<>]/g, '-')})` : stem;
}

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
 * A clip the index doesn't know, reused only when its name is exactly `<stem>.mp3` or
 * `<stem>-<digits>.mp3`. The oldest clips have the bare slug for a stem, which will do if the
 * whole text fits it and no pronunciation is asked for.
 * (A prefix match would take "peut-être-….mp3" for "peut".)
 */
function legacyClip(
  outputDir: string,
  text: string,
  pronunciation: string | undefined,
  index: ClipIndex,
): string | undefined {
  const stems = [fileStem(text, pronunciation)];
  if (!pronunciation && text.length <= MAX_TEXT_IN_FILENAME) stems.push(slugOf(text));
  const exact = new RegExp(`^(${stems.map(escapeRegExp).join('|')})(-\\d+)?\\.mp3$`);
  // A file the index knows belongs to its own text, voice and speed.
  const indexed = new Set(Object.values(index.clips));
  return fs.readdirSync(outputDir).find((f) => exact.test(f) && !indexed.has(f));
}

/** `<stem>-<ms>.mp3`, moved on a millisecond at a time until no file has the name. */
function freshName(outputDir: string, stem: string): string {
  let t = Date.now();
  while (fs.existsSync(path.join(outputDir, `${stem}-${t}.mp3`))) t += 1;
  return `${stem}-${t}.mp3`;
}

/**
 * Synthesize `text`, or return the clip already made for exactly this text, pronunciation,
 * voice and speed.
 * With `force`, that clip (and only that one) is made again in place.
 */
export async function synthesize(options: SpeechOptions): Promise<SpeechResult> {
  const { text, voice, speed, pronunciation, outputDir, synthesizer, force } = options;

  const key = clipKey(voice, speed, text, pronunciation);
  const index = readIndex(outputDir);
  const indexed = index.clips[key];
  const known =
    indexed && fs.existsSync(path.join(outputDir, indexed))
      ? indexed
      : legacyClip(outputDir, text, pronunciation, index);

  if (known && !force) {
    if (!indexed) {
      index.clips[key] = known;
      writeAtomic(path.join(outputDir, INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
    }
    return { path: path.join(outputDir, known), reused: true };
  }

  const audioData = await synthesizer({
    text, voice, speed, ...(pronunciation && { pronunciation }),
  });

  const filename = known ?? freshName(outputDir, fileStem(text, pronunciation));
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
