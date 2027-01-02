import { buildSsml, voiceLocale } from '../src/azure';

describe('voiceLocale', () => {
  it.each([
    ['ja-JP-NanamiNeural', 'ja-JP'],
    ['zh-CN-Yunfan:DragonHDLatestNeural', 'zh-CN'],
    ['vi-VN-NamMinhNeural', 'vi-VN'],
    ['fil-PH-AngeloNeural', 'fil-PH'],
    ['sr-Latn-RS-NicholasNeural', 'sr-Latn-RS'],
    ['zh-CN-liaoning-XiaobeiNeural', 'zh-CN-liaoning'],
    ['zh-Multitalker:DragonHDLatestNeural', 'zh'],
    ['MyCustomVoice', 'en-US'],
  ])('%s → %s', (voice, locale) => {
    expect(voiceLocale(voice)).toBe(locale);
  });
});

describe('buildSsml', () => {
  it("labels the text with the voice's language, not Japanese", () => {
    const ssml = buildSsml('三日', 'zh-CN-Yunfan:DragonHDLatestNeural', 1.0);
    expect(ssml).toContain('xml:lang="zh-CN"');
    expect(ssml).not.toContain('ja-JP');
  });

  it('keeps Japanese voices labelled Japanese', () => {
    expect(buildSsml('三日', 'ja-JP-Masaru:DragonHDLatestNeural', 1.0)).toContain('xml:lang="ja-JP"');
  });
});
