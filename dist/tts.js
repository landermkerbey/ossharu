"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.INDEX_FILE = void 0;
exports.synthesize = synthesize;
exports.synthesizeSpeech = synthesizeSpeech;
const crypto_1 = require("crypto");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const MAX_TEXT_IN_FILENAME = 30;
/** The index of clips in an output dir: which file holds which text, voice and speed. */
exports.INDEX_FILE = 'index.json';
const clipKey = (voice, speed, text, pronunciation) => [voice, speed, text, ...(pronunciation ? [pronunciation] : [])].join('\u241f');
const slugOf = (text) => text.slice(0, MAX_TEXT_IN_FILENAME).replace(/[/\\?%*:|"<>]/g, '-');
/**
 * The part of a filename before the timestamp. If the text does not fit unchanged, a hash
 * keeps similar texts apart.
 */
function fileStem(text, pronunciation) {
    const slug = slugOf(text);
    const stem = slug === text
        ? slug
        : `${slug}-${(0, crypto_1.createHash)('sha256').update(text).digest('hex').slice(0, 8)}`;
    return pronunciation ? `${stem} (${pronunciation.replace(/[/\\?%*:|"<>]/g, '-')})` : stem;
}
function readIndex(outputDir) {
    const file = path.join(outputDir, exports.INDEX_FILE);
    if (!fs.existsSync(file))
        return { version: 1, clips: {} };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return { version: 1, clips: parsed.clips ?? {} };
}
/** Write via a temp file and rename, so a crash never leaves a half-written file. */
function writeAtomic(file, data) {
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
}
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * A clip the index doesn't know, reused only when its name is exactly `<stem>.mp3` or
 * `<stem>-<digits>.mp3`. The oldest clips have the bare slug for a stem, which will do if the
 * whole text fits it and no pronunciation is asked for.
 * (A prefix match would take "peut-être-….mp3" for "peut".)
 */
function legacyClip(outputDir, text, pronunciation, index) {
    const stems = [fileStem(text, pronunciation)];
    if (!pronunciation && text.length <= MAX_TEXT_IN_FILENAME)
        stems.push(slugOf(text));
    const exact = new RegExp(`^(${stems.map(escapeRegExp).join('|')})(-\\d+)?\\.mp3$`);
    // A file the index knows belongs to its own text, voice and speed.
    const indexed = new Set(Object.values(index.clips));
    return fs.readdirSync(outputDir).find((f) => exact.test(f) && !indexed.has(f));
}
/** `<stem>-<ms>.mp3`, moved on a millisecond at a time until no file has the name. */
function freshName(outputDir, stem) {
    let t = Date.now();
    while (fs.existsSync(path.join(outputDir, `${stem}-${t}.mp3`)))
        t += 1;
    return `${stem}-${t}.mp3`;
}
/**
 * Synthesize `text`, or return the clip already made for exactly this text, pronunciation,
 * voice and speed.
 * With `force`, that clip (and only that one) is made again in place.
 */
async function synthesize(options) {
    const { text, voice, speed, pronunciation, outputDir, synthesizer, force } = options;
    const key = clipKey(voice, speed, text, pronunciation);
    const index = readIndex(outputDir);
    const indexed = index.clips[key];
    const known = indexed && fs.existsSync(path.join(outputDir, indexed))
        ? indexed
        : legacyClip(outputDir, text, pronunciation, index);
    if (known && !force) {
        if (!indexed) {
            index.clips[key] = known;
            writeAtomic(path.join(outputDir, exports.INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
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
    writeAtomic(path.join(outputDir, exports.INDEX_FILE), `${JSON.stringify(latest, null, 2)}\n`);
    return { path: path.join(outputDir, filename), reused: false };
}
async function synthesizeSpeech(options) {
    return (await synthesize(options)).path;
}
//# sourceMappingURL=tts.js.map