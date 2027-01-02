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
    const ssml = buildSsml({ text: '三日', voice: 'zh-CN-Yunfan:DragonHDLatestNeural', speed: 1.0 });
    expect(ssml).toContain('xml:lang="zh-CN"');
    expect(ssml).not.toContain('ja-JP');
  });

  it('keeps Japanese voices labelled Japanese', () => {
    expect(buildSsml({ text: '三日', voice: 'ja-JP-Masaru:DragonHDLatestNeural', speed: 1.0 })).toContain('xml:lang="ja-JP"');
  });

  it('marks up a pronunciation', () => {
    const voice = 'zh-CN-Yunfan:DragonHDLatestNeural';
    expect(buildSsml({ text: '长', voice, speed: 1.0, pronunciation: 'zhang 3' }))
      .toContain('<phoneme alphabet="sapi" ph="zhang 3">长</phoneme>');
    expect(buildSsml({ text: '长', voice, speed: 1.0 })).not.toContain('phoneme');
  });
});
