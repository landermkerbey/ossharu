import { INDEX_FILE, synthesize, synthesizeSpeech } from '../src/tts';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('synthesizeSpeech', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ossharu-tts-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true });
  });

  it('writes an audio file to the output directory', async () => {
    const mockSynthesize = jest.fn().mockResolvedValue(Buffer.from('fake-audio-data'));

    const outputPath = await synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    expect(mockSynthesize).toHaveBeenCalledWith({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
    });
    expect(fs.existsSync(outputPath)).toBe(true);
    expect(fs.readFileSync(outputPath)).toEqual(Buffer.from('fake-audio-data'));
    expect(outputPath).toMatch(/\.mp3$/);
  });

  it('generates a filename derived from the source text', async () => {
    const mockSynthesize = jest.fn().mockResolvedValue(Buffer.from('fake-audio-data'));

    const outputPath = await synthesizeSpeech({
      text: 'こんにちは世界',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    const filename = path.basename(outputPath, '.mp3');
    expect(filename).toMatch(/^こんにちは世界/);
  });

  it('rejects if the synthesizer throws', async () => {
    const mockSynthesize = jest.fn().mockRejectedValue(
      new Error('Azure API error: invalid API key')
    );

    await expect(synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    })).rejects.toThrow('Azure API error: invalid API key');

    const files = fs.readdirSync(tmpDir);
    expect(files).toHaveLength(0);
  });

  it('skips synthesis if an output file for the same text already exists', async () => {
    const mockSynthesize = jest.fn().mockResolvedValue(Buffer.from('fake-audio-data'));

    // First call — should synthesize and write
    const firstPath = await synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    expect(mockSynthesize).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(firstPath)).toBe(true);

    // Second call with identical text — should skip synthesis entirely
    const secondPath = await synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    expect(mockSynthesize).toHaveBeenCalledTimes(1); // not called again
    expect(secondPath).toBe(firstPath);              // same path returned
  });

  it('does not use a cached file whose slug is a prefix of a longer phrase', async () => {
    // Simulate a pre-existing sentence audio file whose filename slug starts
    // with the target word (e.g. a sentence beginning with 「市場」 cached
    // before the standalone word was studied).
    const sentenceSlug = '市場の動向が不安定なので、しばらく様子見'; // 18 chars — starts with 市場
    const sentenceFile = `${sentenceSlug}-1700000000000.mp3`;
    fs.writeFileSync(path.join(tmpDir, sentenceFile), Buffer.from('sentence-audio'));

    const mockSynthesize = jest.fn().mockResolvedValue(Buffer.from('word-audio'));

    const outputPath = await synthesizeSpeech({
      text: '市場',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    // Must have synthesized fresh audio, not returned the sentence file
    expect(mockSynthesize).toHaveBeenCalledTimes(1);
    expect(path.basename(outputPath)).not.toBe(sentenceFile);
    expect(fs.readFileSync(outputPath)).toEqual(Buffer.from('word-audio'));
  });

  it('re-synthesizes and overwrites an existing file when force is true', async () => {
    const mockSynthesize = jest.fn()
      .mockResolvedValueOnce(Buffer.from('original-audio'))
      .mockResolvedValueOnce(Buffer.from('new-audio'));

    // First call — writes the file
    const firstPath = await synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
    });

    expect(fs.readFileSync(firstPath)).toEqual(Buffer.from('original-audio'));

    // Second call with force — should re-synthesize and overwrite
    const secondPath = await synthesizeSpeech({
      text: 'こんにちは',
      voice: 'ja-JP-NanamiNeural',
      speed: 1.0,
      outputDir: tmpDir,
      synthesizer: mockSynthesize,
      force: true,
    });

    expect(mockSynthesize).toHaveBeenCalledTimes(2);
    expect(secondPath).toBe(firstPath);
    expect(fs.readFileSync(secondPath)).toEqual(Buffer.from('new-audio'));
  });


  describe('reuse is exact', () => {
    const say = (text: string, more: { voice?: string; speed?: number; force?: boolean; audio?: string } = {}) => {
      const synthesizer = jest.fn().mockResolvedValue(Buffer.from(more.audio ?? `audio of ${text}`));
      return synthesize({
        text,
        voice: more.voice ?? 'fr-FR-Remy:DragonHDLatestNeural',
        speed: more.speed ?? 1.0,
        outputDir: tmpDir,
        synthesizer,
        ...(more.force ? { force: true } : {}),
      }).then((r) => ({ ...r, synthesizer }));
    };

    it('a word is not taken for a hyphenated word it begins ("peut" vs "peut-être")', async () => {
      const longer = await say('peut-être');
      const word = await say('peut');
      expect(word.reused).toBe(false);
      expect(word.synthesizer).toHaveBeenCalledTimes(1);
      expect(word.path).not.toBe(longer.path);
      expect(fs.readFileSync(word.path, 'utf-8')).toBe('audio of peut');
      const again = await say('peut');
      expect(again).toMatchObject({ path: word.path, reused: true });
      expect(again.synthesizer).not.toHaveBeenCalled();
    });

    it('two long texts that share their first 30 characters get two clips', async () => {
      const opening = 'Le 15 septembre 1840, vers six heures du matin, ';
      const a = await say(`${opening}la Ville-de-Montereau fumait.`);
      const b = await say(`${opening}des gens arrivaient hors d'haleine.`);
      expect(b.reused).toBe(false);
      expect(b.path).not.toBe(a.path);
      expect(fs.readFileSync(a.path, 'utf-8')).toContain('Montereau');
      expect(fs.readFileSync(b.path, 'utf-8')).toContain('haleine');
    });

    it('the same text in another voice or speed is another clip', async () => {
      const remy = await say('bonjour');
      const vivienne = await say('bonjour', { voice: 'fr-FR-Vivienne:DragonHDLatestNeural' });
      const slow = await say('bonjour', { speed: 0.8 });
      expect(new Set([remy.path, vivienne.path, slow.path]).size).toBe(3);
      expect([vivienne.reused, slow.reused]).toEqual([false, false]);
    });

    it('force remakes only the clip for this text', async () => {
      const other = await say('peut-être');
      const word = await say('peut', { audio: 'first' });
      const remade = await say('peut', { force: true, audio: 'second' });
      expect(remade.path).toBe(word.path);
      expect(fs.readFileSync(remade.path, 'utf-8')).toBe('second');
      expect(fs.readFileSync(other.path, 'utf-8')).toBe('audio of peut-être');
    });

    it('a clip made before the index is reused only by its exact name, then indexed', async () => {
      fs.writeFileSync(path.join(tmpDir, 'peut-être-1700000000000.mp3'), 'legacy hyphenated');
      fs.writeFileSync(path.join(tmpDir, 'bonjour-1700000000000.mp3'), 'legacy bonjour');
      const bonjour = await say('bonjour');
      expect(bonjour).toMatchObject({ reused: true });
      expect(path.basename(bonjour.path)).toBe('bonjour-1700000000000.mp3');
      const peut = await say('peut');
      expect(peut.reused).toBe(false);
      const index = JSON.parse(fs.readFileSync(path.join(tmpDir, INDEX_FILE), 'utf-8'));
      expect(Object.values(index.clips)).toContain('bonjour-1700000000000.mp3');
      expect(fs.readdirSync(tmpDir).some((f) => f.endsWith('.tmp'))).toBe(false);
    });
  });

  it.each([
    ['a hyphenated compound', 'что', 'что-то'],
    ['a question', 'Ça va', 'Ça va?'],
    ['a sentence with the same first 30 characters',
      'Est-ce que vous pourriez répéter ?',
      'Est-ce que vous pourriez répéter plus lentement ?'],
  ])('does not reuse the audio of %s', async (_, text, similar) => {
    const synthesizer = jest.fn(async ({ text }) => Buffer.from(text));
    const options = { voice: 'fr-FR-HenriNeural', speed: 1.0, outputDir: tmpDir, synthesizer };

    const similarPath = await synthesizeSpeech({ ...options, text: similar });
    const outputPath = await synthesizeSpeech({ ...options, text });

    expect(outputPath).not.toBe(similarPath);
    expect(fs.readFileSync(outputPath, 'utf-8')).toBe(text);
    // Both are found again.
    expect(await synthesizeSpeech({ ...options, text: similar })).toBe(similarPath);
    expect(await synthesizeSpeech({ ...options, text })).toBe(outputPath);
    expect(synthesizer).toHaveBeenCalledTimes(2);
  });

  it('keeps the pronunciations of a text apart', async () => {
    const synthesizer = jest.fn(async ({ pronunciation }) => Buffer.from(pronunciation ?? 'none'));
    const options = {
      text: '长', voice: 'zh-CN-YunyangNeural', speed: 1.0, outputDir: tmpDir, synthesizer,
    };

    for (const pronunciation of [undefined, 'zhang 3', 'chang 2', 'zhang 3']) {
      const outputPath = await synthesizeSpeech({ ...options, pronunciation });
      expect(fs.readFileSync(outputPath, 'utf-8')).toBe(pronunciation ?? 'none');
    }
    expect(synthesizer).toHaveBeenCalledTimes(3);
  });

  it('reuses a clip named by its hash or pronunciation that the index does not know', async () => {
    const synthesizer = jest.fn(async () => Buffer.from('audio'));
    const options = { voice: 'zh-CN-YunyangNeural', speed: 1.0, outputDir: tmpDir, synthesizer };
    const question = await synthesizeSpeech({ ...options, text: 'Ça va?' });
    const zhang = await synthesizeSpeech({ ...options, text: '长', pronunciation: 'zhang 3' });
    fs.unlinkSync(path.join(tmpDir, INDEX_FILE));

    expect(await synthesizeSpeech({ ...options, text: 'Ça va?' })).toBe(question);
    expect(await synthesizeSpeech({ ...options, text: '长', pronunciation: 'zhang 3' })).toBe(zhang);
    expect(synthesizer).toHaveBeenCalledTimes(2);
    expect(await synthesizeSpeech({ ...options, text: '长' })).not.toBe(zhang);
  });
});
