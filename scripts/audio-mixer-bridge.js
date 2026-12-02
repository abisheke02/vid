#!/usr/bin/env node
/**
 * ReelNex — Audio Mixer Bridge (Node.js → Python/FFmpeg)
 *
 * Calls the Python FFmpeg-based audio mixer from Node.js.
 * Combines voice, background music, and sound effects with:
 *   - Per-track volume control
 *   - Sidechain ducking
 *   - Fade in/out
 *   - EBU R128 normalization
 *
 * Usage:
 *   node audio-mixer-bridge.js --voice v.wav --music m.wav --sfx s.wav --output mix.wav
 *   node audio-mixer-bridge.js --voice v.wav --music m.wav --voice-vol 1.0 --music-vol 0.15 \
 *       --ducking --fade-in 2 --fade-out 3 --normalize --output final.wav
 */

const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// Load environment variables
try {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
} catch (e) {
    // dotenv not required
}

// ═══════════════════════════════════════════════════════════════════
// Configuration
// ═══════════════════════════════════════════════════════════════════

const AI_DIR = path.join(__dirname, '..', 'ai', 'audio_mixer');
const SCRIPT_PATH = path.join(AI_DIR, 'mix_audio.py');
const PROCESS_TIMEOUT = 180000; // 3 minutes

// Python search candidates (audio_mixer uses stdlib only — any Python works)
const VENV_CANDIDATES = [
    path.join(__dirname, '..', 'ai', 'music', 'venv_music', 'Scripts', 'python.exe'),
    path.join(__dirname, '..', 'ai', 'sfx', 'venv_sfx', 'Scripts', 'python.exe'),
    path.join(__dirname, '..', 'ai', 'tts', 'venv_tts', 'Scripts', 'python.exe'),
    path.join(__dirname, '..', 'ai', 'music', 'venv_music', 'bin', 'python'),
    path.join(__dirname, '..', 'ai', 'sfx', 'venv_sfx', 'bin', 'python'),
    path.join(__dirname, '..', 'ai', 'tts', 'venv_tts', 'bin', 'python'),
];

// Default volumes (mirrored from Python for display)
const DEFAULTS = {
    voiceVol: 1.0,
    musicVol: 0.15,
    sfxVol: 0.85,
    fadeIn: 0,
    fadeOut: 0,
    ducking: false,
    normalize: false,
};

// ═══════════════════════════════════════════════════════════════════
// Display Helpers
// ═══════════════════════════════════════════════════════════════════

function printBanner(title) {
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`  ${title}`);
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('');
}

function printRow(label, value) {
    console.log(`  ${label.padEnd(14)} │ ${value}`);
}

function printSeparator(label) {
    console.log(`  ─── ${label} ${'─'.repeat(Math.max(0, 48 - label.length))}`);
}

function printFooter(success, elapsed) {
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`  Status: ${success ? '✅ Success' : '❌ Failed'}${elapsed ? ` (${elapsed}s)` : ''}`);
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('');
}

// ═══════════════════════════════════════════════════════════════════
// Python & FFmpeg Detection
// ═══════════════════════════════════════════════════════════════════

/**
 * Find the best Python executable.
 * Priority: project venvs → PYTHON_PATH env → system python
 */
function findPython() {
    // Check existing project venvs
    for (const venvPath of VENV_CANDIDATES) {
        if (fs.existsSync(venvPath)) {
            return venvPath;
        }
    }

    // Check environment variable
    if (process.env.PYTHON_PATH && fs.existsSync(process.env.PYTHON_PATH)) {
        return process.env.PYTHON_PATH;
    }

    // System-wide search
    const candidates = [
        ...(process.env.LOCALAPPDATA ? [
            path.join(process.env.LOCALAPPDATA, 'Programs', 'Python', 'Python312', 'python.exe'),
            path.join(process.env.LOCALAPPDATA, 'Programs', 'Python', 'Python311', 'python.exe'),
            path.join(process.env.LOCALAPPDATA, 'Programs', 'Python', 'Python310', 'python.exe'),
        ] : []),
        'python',
        'python3',
    ];

    for (const p of candidates) {
        try {
            const result = spawnSync(p, ['--version'], { encoding: 'utf-8', timeout: 5000 });
            if (result.status === 0) {
                return p;
            }
        } catch (e) {
            continue;
        }
    }

    return null;
}

/**
 * Check if ffmpeg is available and return version string.
 */
function checkFfmpeg() {
    try {
        const result = spawnSync('ffmpeg', ['-version'], { encoding: 'utf-8', timeout: 5000 });
        if (result.status === 0) {
            return result.stdout.split('\n')[0].trim();
        }
    } catch (e) {
        // not found
    }
    return null;
}

// ═══════════════════════════════════════════════════════════════════
// Argument Parsing
// ═══════════════════════════════════════════════════════════════════

function parseArgs() {
    const args = {
        voice: null,
        music: null,
        sfx: null,
        output: null,
        voiceVol: null,
        musicVol: null,
        sfxVol: null,
        ducking: false,
        noDucking: false,
        fadeIn: null,
        fadeOut: null,
        normalize: false,
    };

    const argv = process.argv.slice(2);

    for (let i = 0; i < argv.length; i++) {
        switch (argv[i]) {
            case '--voice':
                args.voice = argv[++i];
                break;
            case '--music':
                args.music = argv[++i];
                break;
            case '--sfx':
                args.sfx = argv[++i];
                break;
            case '--output':
            case '-o':
                args.output = argv[++i];
                break;
            case '--voice-vol':
                args.voiceVol = parseFloat(argv[++i]);
                break;
            case '--music-vol':
            case '--music-volume':
                args.musicVol = parseFloat(argv[++i]);
                break;
            case '--sfx-vol':
            case '--sfx-volume':
                args.sfxVol = parseFloat(argv[++i]);
                break;
            case '--ducking':
                args.ducking = true;
                break;
            case '--no-ducking':
                args.noDucking = true;
                break;
            case '--fade-in':
                args.fadeIn = parseFloat(argv[++i]);
                break;
            case '--fade-out':
                args.fadeOut = parseFloat(argv[++i]);
                break;
            case '--normalize':
                args.normalize = true;
                break;
            case '--help':
            case '-h':
                printUsage();
                process.exit(0);
                break;
            default:
                if (argv[i].startsWith('-')) {
                    console.error(`❌ Unknown argument: ${argv[i]}`);
                    console.error('   Use --help for usage information.');
                    process.exit(1);
                }
        }
    }

    return args;
}

function printUsage() {
    printBanner('ReelNex Audio Mixer Bridge — Usage');
    console.log('  node audio-mixer-bridge.js [options]');
    console.log('');
    console.log('  Required:');
    console.log('    --voice <path>          Voice/narration audio file');
    console.log('');
    console.log('  Inputs:');
    console.log('    --music <path>          Background music file');
    console.log('    --sfx <spec>            SFX: "file.wav@2.5,file2.wav@10"');
    console.log('    --output <path>         Output file path');
    console.log('');
    console.log('  Volume:');
    console.log('    --voice-vol <0-2>       Voice volume (default: 1.0)');
    console.log('    --music-vol <0-1>       Music volume (default: 0.15)');
    console.log('    --sfx-vol <0-1>         SFX volume (default: 0.85)');
    console.log('');
    console.log('  Processing:');
    console.log('    --ducking               Enable music ducking under voice');
    console.log('    --no-ducking            Disable ducking (flat music level)');
    console.log('    --fade-in <seconds>     Fade-in on final mix');
    console.log('    --fade-out <seconds>    Fade-out on final mix');
    console.log('    --normalize             Apply EBU R128 loudness normalization');
    console.log('');
    console.log('  Examples:');
    console.log('    node audio-mixer-bridge.js --voice narration.wav --music bg.wav --output final.wav');
    console.log('    node audio-mixer-bridge.js --voice v.wav --music m.wav --sfx "whoosh.wav@2.5" \\');
    console.log('        --voice-vol 1.0 --music-vol 0.15 --ducking --fade-in 2 --fade-out 3 --output mix.wav');
    console.log('');
}

// ═══════════════════════════════════════════════════════════════════
// Programmatic API (for use from other Node.js modules)
// ═══════════════════════════════════════════════════════════════════

/**
 * Mix audio programmatically (returns a Promise).
 *
 * @param {Object} options
 * @param {string} options.voice       - Voice file path (required)
 * @param {string} [options.music]     - Music file path
 * @param {string} [options.sfx]       - SFX spec string ("file@ts,file@ts")
 * @param {string} [options.output]    - Output file path
 * @param {number} [options.voiceVol]  - Voice volume (0-2)
 * @param {number} [options.musicVol]  - Music volume (0-1)
 * @param {number} [options.sfxVol]    - SFX volume (0-1)
 * @param {boolean} [options.ducking]  - Enable ducking
 * @param {number} [options.fadeIn]    - Fade-in seconds
 * @param {number} [options.fadeOut]   - Fade-out seconds
 * @param {boolean} [options.normalize] - Enable normalization
 * @returns {Promise<{success: boolean, output: string, duration: number, metadata: Object}>}
 */
function mixAudio(options = {}) {
    return new Promise((resolve, reject) => {
        const pythonPath = findPython();
        if (!pythonPath) {
            return reject(new Error('Python not found'));
        }

        if (!fs.existsSync(SCRIPT_PATH)) {
            return reject(new Error(`Mixer script not found: ${SCRIPT_PATH}`));
        }

        if (!options.voice) {
            return reject(new Error('--voice is required'));
        }

        // Build args
        const pyArgs = [SCRIPT_PATH, '--voice', options.voice];

        if (options.music) pyArgs.push('--music', options.music);
        if (options.sfx) pyArgs.push('--sfx', options.sfx);
        if (options.output) pyArgs.push('--output', options.output);
        if (options.voiceVol != null) pyArgs.push('--voice-vol', String(options.voiceVol));
        if (options.musicVol != null) pyArgs.push('--music-vol', String(options.musicVol));
        if (options.sfxVol != null) pyArgs.push('--sfx-vol', String(options.sfxVol));
        if (options.ducking) pyArgs.push('--ducking');
        if (options.fadeIn != null && options.fadeIn > 0) pyArgs.push('--fade-in', String(options.fadeIn));
        if (options.fadeOut != null && options.fadeOut > 0) pyArgs.push('--fade-out', String(options.fadeOut));
        if (options.normalize) pyArgs.push('--normalize');

        const startTime = Date.now();
        let stdout = '';
        let stderr = '';

        const proc = spawn(pythonPath, pyArgs, {
            cwd: AI_DIR,
            timeout: PROCESS_TIMEOUT,
            env: { ...process.env, PYTHONUNBUFFERED: '1' },
        });

        proc.stdout.on('data', (data) => {
            const text = data.toString();
            stdout += text;
            process.stdout.write(text); // stream to console
        });

        proc.stderr.on('data', (data) => {
            const text = data.toString();
            stderr += text;
            // Only print non-ffmpeg-config stderr
            const filtered = text.split('\n')
                .filter(l => l.trim() && !l.includes('configuration:'))
                .join('\n');
            if (filtered) process.stderr.write(filtered + '\n');
        });

        proc.on('close', (code) => {
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

            if (code === 0) {
                // Try to read metadata JSON
                let metadata = null;
                if (options.output) {
                    const metaPath = options.output.replace(/\.[^.]+$/, '.json');
                    try {
                        if (fs.existsSync(metaPath)) {
                            metadata = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
                        }
                    } catch (e) { /* non-critical */ }
                }

                resolve({
                    success: true,
                    output: options.output || './output/mixed_audio.wav',
                    elapsed: parseFloat(elapsed),
                    metadata,
                    stdout,
                });
            } else {
                reject(new Error(`Mix failed (exit ${code}): ${stderr.slice(-500)}`));
            }
        });

        proc.on('error', (err) => {
            reject(new Error(`Process error: ${err.message}`));
        });
    });
}

// ═══════════════════════════════════════════════════════════════════
// CLI Main
// ═══════════════════════════════════════════════════════════════════

async function main() {
    const args = parseArgs();

    printBanner('ReelNex Audio Mixer Bridge v2.0');

    // ─── Validate ────────────────────────────────────────────────
    if (!args.voice) {
        console.error('❌ ERROR: --voice is required');
        printUsage();
        printFooter(false);
        process.exit(1);
    }

    if (!fs.existsSync(args.voice)) {
        console.error(`❌ ERROR: Voice file not found: ${args.voice}`);
        printFooter(false);
        process.exit(1);
    }

    if (args.music && !fs.existsSync(args.music)) {
        console.error(`❌ ERROR: Music file not found: ${args.music}`);
        printFooter(false);
        process.exit(1);
    }

    // ─── Environment Check ───────────────────────────────────────
    const pythonPath = findPython();
    if (!pythonPath) {
        console.error('❌ ERROR: Python not found!');
        console.error('   Install Python 3.10+ from https://python.org');
        printFooter(false);
        process.exit(1);
    }
    printRow('Python', pythonPath);

    const ffmpegVersion = checkFfmpeg();
    if (!ffmpegVersion) {
        console.error('❌ ERROR: FFmpeg not found!');
        console.error('   Install: https://ffmpeg.org/download.html');
        console.error('   Or: choco install ffmpeg');
        printFooter(false);
        process.exit(1);
    }
    printRow('FFmpeg', ffmpegVersion.substring(0, 55));

    if (!fs.existsSync(SCRIPT_PATH)) {
        console.error(`❌ ERROR: Mixer script not found: ${SCRIPT_PATH}`);
        printFooter(false);
        process.exit(1);
    }
    printRow('Script', path.relative(process.cwd(), SCRIPT_PATH));

    // ─── Display Settings ────────────────────────────────────────
    console.log('');
    printSeparator('Mix Inputs');
    printRow('Voice', args.voice);
    printRow('Music', args.music || '(none)');
    printRow('SFX', args.sfx || '(none)');
    printRow('Output', args.output || '(default)');

    console.log('');
    printSeparator('Settings');
    printRow('Voice Vol', `${args.voiceVol != null ? args.voiceVol : DEFAULTS.voiceVol}`);
    printRow('Music Vol', `${args.musicVol != null ? args.musicVol : DEFAULTS.musicVol}`);
    printRow('SFX Vol', `${args.sfxVol != null ? args.sfxVol : DEFAULTS.sfxVol}`);
    printRow('Ducking', args.ducking ? 'ON' : (args.noDucking ? 'OFF' : 'OFF'));
    printRow('Fade-in', `${args.fadeIn != null ? args.fadeIn : 0}s`);
    printRow('Fade-out', `${args.fadeOut != null ? args.fadeOut : 0}s`);
    printRow('Normalize', args.normalize ? 'ON' : 'OFF');

    console.log('');
    console.log('───────────────────────────────────────────────────────────────');
    console.log('');

    // ─── Execute ─────────────────────────────────────────────────
    const startTime = Date.now();

    try {
        const result = await mixAudio({
            voice: args.voice,
            music: args.music,
            sfx: args.sfx,
            output: args.output,
            voiceVol: args.voiceVol,
            musicVol: args.musicVol,
            sfxVol: args.sfxVol,
            ducking: args.ducking && !args.noDucking,
            fadeIn: args.fadeIn,
            fadeOut: args.fadeOut,
            normalize: args.normalize,
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        printFooter(true, elapsed);
        process.exit(0);

    } catch (err) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        console.error(`\n❌ ${err.message}`);
        printFooter(false, elapsed);
        process.exit(1);
    }
}

// ═══════════════════════════════════════════════════════════════════
// Module Exports & Entry
// ═══════════════════════════════════════════════════════════════════

module.exports = { mixAudio, findPython, checkFfmpeg };

// Run CLI if invoked directly
if (require.main === module) {
    main().catch((err) => {
        console.error(`❌ Unhandled error: ${err.message}`);
        process.exit(1);
    });
}
