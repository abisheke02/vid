#!/usr/bin/env node
/**
 * ReelNex — Music Generator Bridge (Node.js → Python)
 *
 * Production bridge that spawns the Python MusicGen generator,
 * parses [PROGRESS:XX] markers for real-time UI updates, and
 * returns structured JSON metadata on completion.
 *
 * Features:
 *   - Auto-finds Python from venv → PYTHON_PATH env → system
 *   - Streams [PROGRESS:XX] markers to stdout in real-time
 *   - Parses [METADATA]{...} output for programmatic consumption
 *   - Supports all presets from music_presets.json
 *   - Configurable timeout (default: 10 minutes)
 *   - Returns exit code 0 on success, non-zero on failure
 *
 * Usage:
 *   node music-bridge.js --prompt "upbeat corporate music" --duration 30 --output ./output/music.wav
 *   node music-bridge.js --preset corporate --duration 60 --output ./output/bg.wav
 *   node music-bridge.js --list-presets
 *   node music-bridge.js --preset epic --duration 45 --model large --json
 *
 * Programmatic (require):
 *   const { generateMusic } = require('./music-bridge');
 *   const result = await generateMusic({ preset: 'corporate', duration: 30 });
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

const AI_DIR = path.join(__dirname, '..', 'ai', 'music');
const SCRIPT_PATH = path.join(AI_DIR, 'generate_music.py');
const PRESETS_FILE = path.join(AI_DIR, 'music_presets.json');
const VENV_PYTHON_WIN = path.join(AI_DIR, 'venv_music', 'Scripts', 'python.exe');
const VENV_PYTHON_UNIX = path.join(AI_DIR, 'venv_music', 'bin', 'python');

const DEFAULT_TIMEOUT = 600000; // 10 minutes (model download + generation)

// ═══════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════

function printBanner(title) {
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════════');
    console.log(`  ${title}`);
    console.log('═══════════════════════════════════════════════════════════════════');
    console.log('');
}

function printResult(label, value) {
    console.log(`  ${label.padEnd(14)} │ ${value}`);
}

function printFooter(success, elapsed) {
    console.log('');
    console.log('───────────────────────────────────────────────────────────────────');
    console.log(`  Status: ${success ? '✅ Success' : '❌ Failed'}${elapsed ? ` (${elapsed}s)` : ''}`);
    console.log('═══════════════════════════════════════════════════════════════════');
    console.log('');
}

/**
 * Find the best Python executable.
 * Priority: venv → PYTHON_PATH env → system python
 */
function findPython() {
    // Check venv first (most reliable)
    if (fs.existsSync(VENV_PYTHON_WIN)) return VENV_PYTHON_WIN;
    if (fs.existsSync(VENV_PYTHON_UNIX)) return VENV_PYTHON_UNIX;

    // Check environment variable
    if (process.env.PYTHON_PATH && fs.existsSync(process.env.PYTHON_PATH)) {
        return process.env.PYTHON_PATH;
    }

    // Check common Windows locations
    const candidates = [
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'python.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python310', 'python.exe'),
        'python',
        'python3'
    ];

    for (const p of candidates) {
        try {
            const result = spawnSync(p, ['--version'], { encoding: 'utf-8', timeout: 5000 });
            if (result.status === 0) return p;
        } catch (e) {
            continue;
        }
    }

    return null;
}

/**
 * Load presets from JSON file for validation.
 */
function loadPresets() {
    try {
        if (fs.existsSync(PRESETS_FILE)) {
            const data = JSON.parse(fs.readFileSync(PRESETS_FILE, 'utf-8'));
            return data.presets || data;
        }
    } catch (e) {
        // Fall through to defaults
    }
    return {
        corporate: {}, epic: {}, chill: {}, dramatic: {},
        uplifting: {}, electronic: {}, ambient: {}, cinematic: {},
        happy: {}, tech: {}, romantic: {}, action: {}, nature: {}, horror: {}
    };
}

/**
 * Parse command-line arguments.
 */
function parseArgs() {
    const args = {
        prompt: null,
        preset: null,
        duration: 30,
        output: null,
        model: null,
        cfg: null,
        temp: null,
        topK: null,
        seed: null,
        noFade: false,
        noNormalize: false,
        fadeIn: null,
        fadeOut: null,
        listPresets: false,
        json: false,
        timeout: DEFAULT_TIMEOUT,
        help: false
    };

    const argv = process.argv.slice(2);

    for (let i = 0; i < argv.length; i++) {
        switch (argv[i]) {
            case '--prompt':
                args.prompt = argv[++i];
                break;
            case '--preset':
            case '--style':
                args.preset = argv[++i];
                break;
            case '--duration':
                args.duration = parseFloat(argv[++i]);
                break;
            case '--output':
            case '-o':
                args.output = argv[++i];
                break;
            case '--model':
                args.model = argv[++i];
                break;
            case '--cfg':
                args.cfg = parseFloat(argv[++i]);
                break;
            case '--temp':
            case '--temperature':
                args.temp = parseFloat(argv[++i]);
                break;
            case '--top-k':
                args.topK = parseInt(argv[++i]);
                break;
            case '--seed':
                args.seed = parseInt(argv[++i]);
                break;
            case '--no-fade':
                args.noFade = true;
                break;
            case '--no-normalize':
                args.noNormalize = true;
                break;
            case '--fade-in':
                args.fadeIn = parseInt(argv[++i]);
                break;
            case '--fade-out':
                args.fadeOut = parseInt(argv[++i]);
                break;
            case '--list-presets':
            case '--list-styles':
                args.listPresets = true;
                break;
            case '--json':
                args.json = true;
                break;
            case '--timeout':
                args.timeout = parseInt(argv[++i]) * 1000; // Convert seconds to ms
                break;
            case '--help':
            case '-h':
                args.help = true;
                break;
            default:
                if (!args.json) {
                    console.error(`⚠️  Unknown argument: ${argv[i]}`);
                }
                break;
        }
    }

    return args;
}

function printUsage() {
    printBanner('ReelNex Music Bridge — Usage');
    console.log('  node music-bridge.js [options]');
    console.log('');
    console.log('  Input (one required):');
    console.log('    --prompt <text>       Text description of desired music');
    console.log('    --preset <name>       Use a preset (corporate, epic, chill, dramatic, ...)');
    console.log('    --list-presets        Show all available presets');
    console.log('');
    console.log('  Generation:');
    console.log('    --duration <secs>     Duration in seconds (default: 30, max: 300)');
    console.log('    --model <size>        Model: small, medium, large (default: medium)');
    console.log('    --cfg <float>         Classifier-free guidance (default: 3.0)');
    console.log('    --temp <float>        Temperature (default: 1.0)');
    console.log('    --top-k <int>         Top-k sampling (default: 250)');
    console.log('    --seed <int>          Random seed for reproducibility');
    console.log('');
    console.log('  Output:');
    console.log('    --output <path>       Output file path (.wav)');
    console.log('    --no-fade             Disable fade-in/fade-out');
    console.log('    --no-normalize        Disable loudness normalization');
    console.log('    --fade-in <ms>        Fade-in duration (default: 500ms)');
    console.log('    --fade-out <ms>       Fade-out duration (default: 1000ms)');
    console.log('');
    console.log('  Misc:');
    console.log('    --json                Output only JSON result (for programmatic use)');
    console.log('    --timeout <secs>      Process timeout in seconds (default: 600)');
    console.log('    --help                Show this help message');
    console.log('');
    console.log('  Examples:');
    console.log('    node music-bridge.js --preset corporate --duration 60 --output ./output/bg.wav');
    console.log('    node music-bridge.js --prompt "happy ukulele" --duration 30 --output music.wav');
    console.log('    node music-bridge.js --preset epic --model large --duration 45 --json');
    console.log('');
}

// ═══════════════════════════════════════════════════════════════════
// Programmatic API (for require() usage)
// ═══════════════════════════════════════════════════════════════════

/**
 * Generate music programmatically.
 *
 * @param {Object} options
 * @param {string} [options.prompt] - Text prompt
 * @param {string} [options.preset] - Preset name
 * @param {number} [options.duration=30] - Duration in seconds
 * @param {string} [options.output] - Output file path
 * @param {string} [options.model='medium'] - Model size
 * @param {number} [options.cfg] - CFG coefficient
 * @param {number} [options.temperature] - Sampling temperature
 * @param {number} [options.topK] - Top-k sampling
 * @param {number} [options.seed] - Random seed
 * @param {function} [options.onProgress] - Progress callback (percent, message)
 * @param {number} [options.timeout=600000] - Timeout in ms
 * @returns {Promise<Object>} Metadata object with file path, duration, etc.
 */
function generateMusic(options = {}) {
    return new Promise((resolve, reject) => {
        const pythonPath = findPython();
        if (!pythonPath) {
            return reject(new Error('Python not found. Run setup_music.bat first.'));
        }

        if (!fs.existsSync(SCRIPT_PATH)) {
            return reject(new Error(`Generator script not found: ${SCRIPT_PATH}`));
        }

        // Build Python arguments
        const pyArgs = [SCRIPT_PATH, '--json'];

        if (options.preset) {
            pyArgs.push('--preset', options.preset);
        } else if (options.prompt) {
            pyArgs.push('--prompt', options.prompt);
        } else {
            return reject(new Error('Either prompt or preset is required'));
        }

        pyArgs.push('--duration', String(options.duration || 30));

        if (options.output) pyArgs.push('--output', options.output);
        if (options.model) pyArgs.push('--model', options.model);
        if (options.cfg != null) pyArgs.push('--cfg', String(options.cfg));
        if (options.temperature != null) pyArgs.push('--temp', String(options.temperature));
        if (options.topK != null) pyArgs.push('--top-k', String(options.topK));
        if (options.seed != null) pyArgs.push('--seed', String(options.seed));
        if (options.noFade) pyArgs.push('--no-fade');
        if (options.noNormalize) pyArgs.push('--no-normalize');
        if (options.fadeIn != null) pyArgs.push('--fade-in', String(options.fadeIn));
        if (options.fadeOut != null) pyArgs.push('--fade-out', String(options.fadeOut));

        const onProgress = options.onProgress || (() => {});
        const timeout = options.timeout || DEFAULT_TIMEOUT;

        let stdout = '';
        let stderr = '';
        let metadata = null;

        const proc = spawn(pythonPath, pyArgs, {
            cwd: AI_DIR,
            timeout: timeout,
            env: { ...process.env, PYTHONUNBUFFERED: '1' }
        });

        proc.stdout.on('data', (data) => {
            const text = data.toString();
            stdout += text;

            // Parse progress markers
            const progressMatches = text.matchAll(/\[PROGRESS:(\d+)\]\s*(.*)/g);
            for (const match of progressMatches) {
                const percent = parseInt(match[1]);
                const message = match[2].trim();
                onProgress(percent, message);
            }

            // Parse metadata
            const metaMatch = text.match(/\[METADATA\](.+)/);
            if (metaMatch) {
                try {
                    metadata = JSON.parse(metaMatch[1]);
                } catch (e) {
                    // Ignore parse errors
                }
            }
        });

        proc.stderr.on('data', (data) => {
            const text = data.toString();
            stderr += text;
        });

        proc.on('close', (code) => {
            if (code === 0 && metadata && metadata.success) {
                resolve(metadata);
            } else if (metadata && !metadata.success) {
                reject(new Error(metadata.error || 'Generation failed'));
            } else if (code !== 0) {
                const errorMsg = stderr.split('\n')
                    .filter(l => !l.includes('UserWarning') && l.trim())
                    .join('\n').trim();
                reject(new Error(errorMsg || `Process exited with code ${code}`));
            } else {
                // code === 0 but no metadata — try to extract file path from stdout
                resolve(metadata || { success: true, stdout });
            }
        });

        proc.on('error', (err) => {
            reject(new Error(`Failed to start process: ${err.message}`));
        });
    });
}

// ═══════════════════════════════════════════════════════════════════
// CLI Main
// ═══════════════════════════════════════════════════════════════════

async function main() {
    const args = parseArgs();

    // Help
    if (args.help) {
        printUsage();
        process.exit(0);
    }

    // List presets
    if (args.listPresets) {
        // Delegate to Python for consistent output
        const pythonPath = findPython();
        if (pythonPath && fs.existsSync(SCRIPT_PATH)) {
            const result = spawnSync(pythonPath, [SCRIPT_PATH, '--list-presets'], {
                encoding: 'utf-8',
                stdio: 'inherit',
                cwd: AI_DIR
            });
            process.exit(result.status || 0);
        } else {
            // Fallback: print presets from JSON
            const presets = loadPresets();
            printBanner('ReelNex Music Generator — Presets');
            for (const [name, preset] of Object.entries(presets)) {
                console.log(`  ${name.padEnd(14)} │ ${(preset.description || '').substring(0, 48)}`);
            }
            console.log('');
            process.exit(0);
        }
    }

    // Validate input
    if (!args.prompt && !args.preset) {
        if (!args.json) {
            console.error('❌ ERROR: Please provide --prompt or --preset');
            console.error('   Use --list-presets to see available presets');
            console.error('   Use --help for full usage information');
        } else {
            console.log(JSON.stringify({ success: false, error: 'No prompt or preset provided' }));
        }
        process.exit(1);
    }

    // Validate preset exists
    if (args.preset) {
        const presets = loadPresets();
        if (!presets[args.preset]) {
            const available = Object.keys(presets).join(', ');
            if (args.json) {
                console.log(JSON.stringify({ success: false, error: `Unknown preset '${args.preset}'. Available: ${available}` }));
            } else {
                console.error(`❌ Unknown preset '${args.preset}'`);
                console.error(`   Available: ${available}`);
            }
            process.exit(1);
        }
    }

    // Non-JSON banner
    if (!args.json) {
        printBanner('ReelNex Music Generator Bridge');

        const pythonPath = findPython();
        if (!pythonPath) {
            console.error('❌ ERROR: Python not found!');
            console.error('   Run setup_music.bat first, or install Python 3.10+');
            printFooter(false);
            process.exit(1);
        }

        printResult('Python', pythonPath);
        printResult('Script', SCRIPT_PATH);
        printResult('Input', args.preset ? `preset: ${args.preset}` : `prompt: "${args.prompt}"`);
        printResult('Duration', `${args.duration}s`);
        printResult('Model', args.model || 'medium (default)');
        printResult('Output', args.output || '(auto-generated)');
        console.log('');
        console.log('───────────────────────────────────────────────────────────────────');
        console.log('');
    }

    // Generate
    const startTime = Date.now();

    try {
        const result = await generateMusic({
            prompt: args.prompt,
            preset: args.preset,
            duration: args.duration,
            output: args.output,
            model: args.model,
            cfg: args.cfg,
            temperature: args.temp,
            topK: args.topK,
            seed: args.seed,
            noFade: args.noFade,
            noNormalize: args.noNormalize,
            fadeIn: args.fadeIn,
            fadeOut: args.fadeOut,
            timeout: args.timeout,
            onProgress: (percent, message) => {
                if (!args.json) {
                    // Re-emit progress for upstream consumers (Electron, etc.)
                    console.log(`[PROGRESS:${String(percent).padStart(2, '0')}] ${message}`);
                }
            }
        });

        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

        if (args.json) {
            // Pure JSON output for programmatic use
            console.log(JSON.stringify(result, null, 2));
        } else {
            printFooter(true, elapsed);
        }

        process.exit(0);

    } catch (err) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

        if (args.json) {
            console.log(JSON.stringify({ success: false, error: err.message }));
        } else {
            console.error(`\n❌ Error: ${err.message}`);
            printFooter(false, elapsed);
        }

        process.exit(1);
    }
}

// ═══════════════════════════════════════════════════════════════════
// Exports & Entry
// ═══════════════════════════════════════════════════════════════════

// Export for programmatic use
module.exports = { generateMusic, findPython, loadPresets };

// Run CLI if executed directly
if (require.main === module) {
    main().catch(err => {
        console.error(`Fatal: ${err.message}`);
        process.exit(1);
    });
}
