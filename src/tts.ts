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

// The part of the filename before the timestamp. If the text does not fit
// unchanged, a hash keeps similar texts apart.
function fileStem(text: string): string {
  const slug = text.slice(0, MAX_TEXT_IN_FILENAME).replace(/[/\\?%*:|"<>]/g, '-');
  if (slug === text) return slug;
  return `${slug}-${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
}

function isFileFor(stem: string, file: string): boolean {
  return file === `${stem}.mp3`
    || (file.startsWith(`${stem}-`) && /^\d+\.mp3$/.test(file.slice(stem.length + 1)));
}

export async function synthesizeSpeech(options: SpeechOptions): Promise<string> {
  const { text, voice, speed, pronunciation, outputDir, synthesizer, force } = options;

  const stem = fileStem(text) + (pronunciation ? ` (${pronunciation})` : '');

  const existingFile = fs.readdirSync(outputDir).find(file => isFileFor(stem, file));

  if (existingFile && !force) {
    return path.join(outputDir, existingFile);
  }

  const audioData = await synthesizer({
    text, voice, speed, ...(pronunciation && { pronunciation }),
  });

  const outputPath = existingFile
    ? path.join(outputDir, existingFile)
    : path.join(outputDir, `${stem}-${Date.now()}.mp3`);

  fs.writeFileSync(outputPath, audioData);

  return outputPath;
}
