import { Command, Option, OptionValues } from 'commander';
import { loadConfig } from './config';
import { synthesize, synthesizeSpeech, SynthesizerFn } from './tts';
import * as fs from 'fs';
import * as readline from 'readline';

export interface RunCliOptions {
  argv: string[];
  synthesizer: SynthesizerFn;
  onOutput: (line: string) => void;
  onPrompt?: (question: string, callback: (answer: string) => void) => void;
}

interface BatchEntry {
  text: string;
  voice?: string;
  speed?: number;
}

function defaultPrompt(
  question: string,
  callback: (answer: string) => void
): void {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question(question, (answer) => {
    rl.close();
    callback(answer);
  });
}

function promptAsync(
  onPrompt: (question: string, callback: (answer: string) => void) => void,
  question: string
): Promise<string> {
  return new Promise((resolve) => onPrompt(question, resolve));
}

async function runInteractive(
  config: ReturnType<typeof loadConfig>,
  synthesizer: SynthesizerFn,
  onOutput: (line: string) => void,
  onPrompt: (question: string, callback: (answer: string) => void) => void,
): Promise<void> {
  onOutput('Entering interactive mode. Press Enter on an empty line to exit.');

  while (true) {
    const text = await promptAsync(onPrompt, '> ');

    if (text.trim() === '') {
      onOutput('Exiting interactive mode.');
      break;
    }

    const outputPath = await synthesizeSpeech({
      text: text.trim(),
      voice: config.voice,
      speed: config.speed,
      outputDir: config.outputDir,
      synthesizer,
    });
    onOutput(`Generated: ${outputPath}`);
  }
}

export async function runCli(options: RunCliOptions): Promise<void> {
  const { argv, synthesizer, onOutput, onPrompt = defaultPrompt } = options;

  const program = new Command();

  // Throw CommanderError instead of calling process.exit(), so callers (tests
  // and index.ts) can handle errors programmatically.
  program.exitOverride();

  program
    .name('ossharu')
    .description('Generate language-study audio segments via Azure TTS')
    .option('--config <path>', 'path to config file')
    .addOption(
      new Option('--profile <name>', 'named profile from XDG config (mutually exclusive with --config)')
        .conflicts('config'),
    )
    .option('--voice <voice>', 'voice name')
    .option('--speed <number>', 'speech speed', parseFloat)
    .option('--pronunciation <phones>', 'SAPI phones to read a single text with, e.g. "zhang 3"')
    .option('--output-dir <path>', 'output directory')
    .option('--region <region>', 'Azure region')
    .option('--api-key <key>', 'Azure API key')
    .option('--batch <path>', 'path to batch JSON file')
    .option('--continue', 'continue batch processing after a failed entry')
    .option('--force', 'overwrite existing files instead of skipping them')
    .option('--json', 'emit machine-readable JSON objects instead of human-readable lines')
    .argument('[text]', 'text to synthesize')
    .action(async (text: string | undefined, opts: OptionValues) => {
      const config = loadConfig({
        configFile: opts.config,
        profile: opts.profile,
        overrides: {
          ...(opts.voice && { voice: opts.voice }),
          ...(opts.speed && { speed: opts.speed }),
          ...(opts.outputDir && { outputDir: opts.outputDir }),
          ...(opts.region && { region: opts.region }),
          ...(opts.apiKey && { apiKey: opts.apiKey }),
        },
      });

      if (!fs.existsSync(config.outputDir)) {
        fs.mkdirSync(config.outputDir, { recursive: true });
      }

      if (opts.batch) {
        const raw = fs.readFileSync(opts.batch, 'utf-8');
        const entries: BatchEntry[] = JSON.parse(raw);

	for (const entry of entries) {
	  try {
	    const { path: outputPath, reused } = await synthesize({
	      text: entry.text,
	      voice: entry.voice ?? config.voice,
	      speed: entry.speed ?? config.speed,
	      outputDir: config.outputDir,
	      synthesizer,
	      force: opts.force,
	    });
	    if (opts.json) {
	      onOutput(JSON.stringify({ status: 'ok', text: entry.text, path: outputPath, reused }));
	    } else {
	      onOutput(`Generated: ${outputPath}`);
	    }
	  } catch (err) {
	    if (opts.json) {
	      onOutput(JSON.stringify({ status: 'failed', text: entry.text, error: (err as Error).message }));
	    } else if (opts.continue) {
	      onOutput(`FAILED: ${entry.text} — ${(err as Error).message}`);
	    } else {
	      throw err;
	    }
	  }
	}
      } else if (text) {
        try {
          const { path: outputPath, reused } = await synthesize({
            text,
            pronunciation: opts.pronunciation,
            voice: config.voice,
            speed: config.speed,
            outputDir: config.outputDir,
            synthesizer,
            force: opts.force,
          });
          if (opts.json) {
            onOutput(JSON.stringify({ status: 'ok', text, path: outputPath, reused }));
          } else {
            onOutput(`Generated: ${outputPath}`);
          }
        } catch (err) {
          if (opts.json) {
            onOutput(JSON.stringify({ status: 'failed', text, error: (err as Error).message }));
          } else {
            throw err;
          }
        }
      } else {
        await runInteractive(config, synthesizer, onOutput, onPrompt);
      }
    });

  await program.parseAsync(argv);
}
