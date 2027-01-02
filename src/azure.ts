import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import { SynthesizeOptions, SynthesizerFn } from './tts';

export function createAzureSynthesizer(region: string, apiKey: string): SynthesizerFn {
  return ({ text, voice, speed, pronunciation }: SynthesizeOptions): Promise<Buffer> => {
    return new Promise((resolve, reject) => {
      const speechConfig = sdk.SpeechConfig.fromSubscription(apiKey, region);
      speechConfig.speechSynthesisVoiceName = voice;
      speechConfig.speechSynthesisOutputFormat =
        sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;

      const ssml = buildSsml({ text, voice, speed, pronunciation });

      const synthesizer = new sdk.SpeechSynthesizer(speechConfig);

      synthesizer.speakSsmlAsync(
        ssml,
        (result: sdk.SpeechSynthesisResult) => {
          synthesizer.close();
          if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
            resolve(Buffer.from(result.audioData));
          } else {
            reject(new Error(
              `Synthesis failed: ${sdk.ResultReason[result.reason]}. ` +
              `Details: ${result.errorDetails}`
            ));
          }
        },
        (error: string) => {
          synthesizer.close();
          reject(new Error(`Synthesis error: ${error}`));
        }
      );
    });
  };
}

/**
 * The locale a voice name starts with, for `xml:lang`: "zh-CN-Yunfan:DragonHDLatestNeural" →
 * "zh-CN", "zh-CN-liaoning-XiaobeiNeural" → "zh-CN-liaoning", "zh-Multitalker:…" → "zh".
 * A wrong label can make a multilingual voice read text shared between languages (汉字/漢字)
 * in the wrong one. Names without a locale get "en-US": SSML requires some value.
 */
export function voiceLocale(voice: string): string {
  const locale = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3})(-[a-z]+)?)?(?=-)/.exec(voice);
  return locale?.[0] ?? 'en-US';
}

export function buildSsml(
  { text, voice, speed, pronunciation }: SynthesizeOptions
): string {
  const rate = speedToSsmlRate(speed);
  const content = pronunciation
    ? `<phoneme alphabet="sapi" ph="${escapeXml(pronunciation)}">${escapeXml(text)}</phoneme>`
    : escapeXml(text);
  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voiceLocale(voice)}">`,
    `  <voice name="${voice}">`,
    `    <prosody rate="${rate}">`,
    `      ${content}`,
    `    </prosody>`,
    `  </voice>`,
    `</speak>`,
  ].join('\n');
}

function speedToSsmlRate(speed: number): string {
  if (speed === 1.0) return 'medium';
  if (speed < 1.0) return `${Math.round(speed * 100)}%`;
  return `${Math.round(speed * 100)}%`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}