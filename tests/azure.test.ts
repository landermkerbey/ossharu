import { buildSsml } from '../src/azure';

describe('buildSsml', () => {
  it.each([
    ['ru-RU-DmitryNeural', 'ru-RU'],
    ['zh-CN-Yunfan:DragonHDLatestNeural', 'zh-CN'],
    ['ja-JP-NanamiNeural', 'ja-JP'],
  ])('declares the language of %s', (voice, language) => {
    expect(buildSsml({ text: 'x', voice, speed: 1.0 })).toContain(`xml:lang="${language}"`);
  });

  it('marks up a pronunciation', () => {
    const voice = 'zh-CN-Yunfan:DragonHDLatestNeural';
    expect(buildSsml({ text: '长', voice, speed: 1.0, pronunciation: 'zhang 3' }))
      .toContain('<phoneme alphabet="sapi" ph="zhang 3">长</phoneme>');
    expect(buildSsml({ text: '长', voice, speed: 1.0 })).not.toContain('phoneme');
  });
});
