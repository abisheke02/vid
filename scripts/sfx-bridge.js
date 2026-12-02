#!/usr/bin/env node
/**
 * ReelNex — SFX Generator Bridge (Node.js → Python)
 *
 * Bridges the Electron/Node.js app to the Python SFX module.
 * Primary: NumPy DSP synthesizer (instant, no AI model).
 * Secondary: AudioCraft AI backend (if installed).
 *
 * Usage:
 *   node sfx-bridge.js --type whoosh --duration 1.0 --output ./output/whoosh.wav
 *   node sfx-bridge.js --type impact --intensity 0.9 --output ./output/boom.wav
 *   node sfx-bridge.js --prompt "laser beam" --duration 2 --output laser.wav
 *   node sfx-bridge.js --list-types
 *
 * Programmatic (require):
 *   const { generateSFX } = require('./sfx-bridge');
 *   const result = await generateSFX({ type: 'whoosh', duration: 1.0, output: './out.wav' });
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

const AI_DIR = path.join(__dirname, '..', 'ai', 'sfx');
const SCRIPT_PATH = path.join(AI_DIR, 'generate_sfx.py');
const SYNTH_PATH = path.join(AI_DIR, 'synthesize_sfx.py');
const VENV_PYTHON_WIN = path.join(AI_DIR, 'venv_sfx', 'Scripts', 'python.exe');
const VENV_PYTHON_UNIX = path.join(AI_DIR, 'venv_sfx', 'bin', 'python');

// Supported synthesizer types (instant, no AI)
const SYNTH_TYPES = ['whoosh', 'click', 'notification', 'transition', 'impact', 'rise'];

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

function printFooter(success) {
    console.log('');
    console.log('───────────────────────────────────────────────────────────────────');
    console.log(`  Status: ${success ? '✅ Success' : '❌ Failed'}`);
    console.log('═══════════════════════════════════════════════════════════════════');
    console.log('');
}

/**
 * Find the best Python executable.
 * Priority: venv → PYTHON_PATH env → system python
 */
function findPython() {
    // Check venv first
    if (fs.existsSync(VENV_PYTHON_WIN)) {
        return VENV_PYTHON_WIN;
    }
    if (fs.existsSync(VENV_PYTHON_UNIX)) {
        return VENV_PYTHON_UNIX;
    }

    // Check environment variable
    if (process.env.PYTHON_PATH && fs.existsSync(process.env.PYTHON_PATH)) {
        return process.env.PYTHON_PATH;
    }

    // Check common Windows locations
    const commonPaths = [
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'python.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python310', 'python.exe'),
        'python',
        'python3'
    ];

    for (const p of commonPaths) {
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
 * Parse command-line arguments
 */
function parseArgs() {
    const args = {
        type: null,
        prompt: null,
        duration: null,
        intensity: null,
        output: null,
        sampleRate: null,
        seed: null,
        forceAI: false,
        listTypes: false,
        json: false,
    };

    const argv = process.argv.slice(2);

    for (let i = 0; i < argv.length; i++) {
        switch (argv[i]) {
            case '--type':
                args.type = argv[++i];
                break;
            case '--prompt':
                args.prompt = argv[++i];
                break;
            case '--duration':
                args.duration = parseFloat(argv[++i]);
                break;
            case '--intensity':
                args.intensity = parseFloat(argv[++i]);
                break;
            case '--output':
                args.output = argv[++i];
                break;
            case '--sample-rate':
                args.sampleRate = parseInt(argv[++i], 10);
                break;
            case '--seed':
                args.seed = parseInt(argv[++i], 10);
                break;
            case '--force-ai':
                args.forceAI = true;
                break;
            case '--list-types':
            case '--list-presets':
                args.listTypes = true;
                break;
            case '--json':
                args.json = true;
                break;
            case '--help':
            case '-h':
                printUsage();
                process.exit(0);
            default:
                if (!argv[i].startsWith('-')) {
                    // Positional — treat as type if no type set
                    if (!args.type) {
                        args.type = argv[i];
                    }
                } else {
                    console.error(`Unknown argument: ${argv[i]}`);
                    process.exit(1);
                }
        }
    }

    return args;
}

function printUsage() {
    printBanner('ReelNex SFX Bridge — Usage');
    console.log('  node sfx-bridge.js [options]');
    console.log('');
    console.log('  Options:');
    console.log('    --type <name>       SFX type (whoosh, click, notification, transition, impact, rise)');
    console.log('    --prompt <text>     Text prompt for AI generation');
    console.log('    --duration <secs>   Duration in seconds (default varies by type)');
    console.log('    --intensity <0-1>   Effect intensity (default: 0.7)');
    console.log('    --output <path>     Output WAV file path');
    console.log('    --sample-rate <hz>  Sample rate (default: 44100)');
    console.log('    --seed <int>        Random seed for reproducibility');
    console.log('    --force-ai          Force AI backend even for synth types');
    console.log('    --json              Output result as JSON');
    console.log('    --list-types        List available SFX types');
    console.log('    --help              Show this help message');
    console.log('');
    console.log('  Synth Types (instant, no AI):');
    console.log(`    ${SYNTH_TYPES.join(', ')}`);
    console.log('');
    console.log('  Examples:');
    console.log('    node sfx-bridge.js --type whoosh --output ./output/whoosh.wav');
    console.log('    node sfx-bridge.js --type impact --duration 2 --intensity 0.9 --output boom.wav');
    console.log('    node sfx-bridge.js --prompt "thunder rumble" --duration 5 --output thunder.wav');
    console.log('    node sfx-bridge.js --type notification --json');
    console.log('');
}

// ═══════════════════════════════════════════════════════════════════
// Core Generation (Sync — for CLI use)
// ═══════════════════════════════════════════════════════════════════

function generateSync(args) {
    const pythonPath = findPython();
    if (!pythonPath) {
        return { success: false, error: 'Python not found. Run setup_sfx.bat or install Python 3.10+' };
    }

    // Verify script exists
    if (!fs.existsSync(SCRIPT_PATH)) {
        return { success: false, error: `Generator script not found: ${SCRIPT_PATH}` };
    }

    // Build Python arguments
    const pyArgs = [SCRIPT_PATH, '--json'];

    if (args.listTypes) {
        // For list, don't use --json
        const pyListArgs = [SCRIPT_PATH, '--list-types'];
        const result = spawnSync(pythonPath, pyListArgs, {
            encoding: 'utf-8',
            stdio: ['inherit', 'pipe', 'pipe'],
            timeout: 10000,
            cwd: AI_DIR
        });
        if (result.stdout) console.log(result.stdout);
        return { success: result.status === 0 };
    }

    if (args.type) {
        pyArgs.push('--type', args.type);
    }
    if (args.prompt) {
        pyArgs.push('--prompt', args.prompt);
    }
    if (args.duration !== null) {
        pyArgs.push('--duration', String(args.duration));
    }
    if (args.intensity !== null) {
        pyArgs.push('--intensity', String(args.intensity));
    }
    if (args.output) {
        pyArgs.push('--output', args.output);
    }
    if (args.sampleRate !== null) {
        pyArgs.push('--sample-rate', String(args.sampleRate));
    }
    if (args.seed !== null) {
        pyArgs.push('--seed', String(args.seed));
    }
    if (args.forceAI) {
        pyArgs.push('--force-ai');
    }

    // Execute
    const startTime = Date.now();
    const result = spawnSync(pythonPath, pyArgs, {
        encoding: 'utf-8',
        stdio: ['inherit', 'pipe', 'pipe'],
        timeout: 300000,  // 5 minute timeout (AI models can be slow)
        cwd: AI_DIR
    });

    const elapsed = Date.now() - startTime;

    if (result.error) {
        return { success: false, error: result.error.message, elapsed_ms: elapsed };
    }

    if (result.status !== 0) {
        let errorMsg = 'Generation failed';
        if (result.stderr) {
            errorMsg = result.stderr.trim().split('\n').pop() || errorMsg;
        }
        if (result.stdout) {
            try {
                const parsed = JSON.parse(result.stdout);
                if (parsed.error) errorMsg = parsed.error;
            } catch (e) { /* not JSON */ }
        }
        return { success: false, error: errorMsg, elapsed_ms: elapsed };
    }

    // Parse JSON output
    try {
        const output = JSON.parse(result.stdout.trim());
        output.elapsed_ms = elapsed;
        return output;
    } catch (e) {
        return {
            success: true,
            raw_output: result.stdout.trim(),
            elapsed_ms: elapsed
        };
    }
}

// ═══════════════════════════════════════════════════════════════════
// Async Generation (for programmatic/Electron use)
// ═══════════════════════════════════════════════════════════════════

/**
 * Generate SFX asynchronously.
 * 
 * @param {Object} options
 * @param {string} [options.type]       - SFX type (whoosh, click, etc.)
 * @param {string} [options.prompt]     - Text prompt for AI
 * @param {number} [options.duration]   - Duration in seconds
 * @param {number} [options.intensity]  - Intensity 0.0-1.0
 * @param {string} [options.output]     - Output file path
 * @param {number} [options.sampleRate] - Sample rate
 * @param {number} [options.seed]       - Random seed
 * @param {boolean} [options.forceAI]   - Force AI backend
 * @param {function} [options.onProgress] - Progress callback
 * @returns {Promise<Object>} Generation result
 */
function generateSFX(options = {}) {
    return new Promise((resolve, reject) => {
        const pythonPath = findPython();
        if (!pythonPath) {
            return reject(new Error('Python not found. Run setup_sfx.bat or install Python 3.10+'));
        }

        if (!fs.existsSync(SCRIPT_PATH)) {
            return reject(new Error(`Generator script not found: ${SCRIPT_PATH}`));
        }

        // Build args
        const pyArgs = [SCRIPT_PATH, '--json'];

        if (options.type) pyArgs.push('--type', options.type);
        if (options.prompt) pyArgs.push('--prompt', options.prompt);
        if (options.duration != null) pyArgs.push('--duration', String(options.duration));
        if (options.intensity != null) pyArgs.push('--intensity', String(options.intensity));
        if (options.output) pyArgs.push('--output', options.output);
        if (options.sampleRate) pyArgs.push('--sample-rate', String(options.sampleRate));
        if (options.seed != null) pyArgs.push('--seed', String(options.seed));
        if (options.forceAI) pyArgs.push('--force-ai');

        const startTime = Date.now();
        let stdout = '';
        let stderr = '';

        const proc = spawn(pythonPath, pyArgs, {
            cwd: AI_DIR,
            env: { ...process.env },
        });

        proc.stdout.on('data', (data) => {
            stdout += data.toString();
            if (options.onProgress) {
                options.onProgress(data.toString());
            }
        });

        proc.stderr.on('data', (data) => {
            stderr += data.toString();
        });

        proc.on('error', (err) => {
            reject(new Error(`Process error: ${err.message}`));
        });

        proc.on('close', (code) => {
            const elapsed = Date.now() - startTime;

            if (code !== 0) {
                let errorMsg = stderr.trim().split('\n').pop() || 'Generation failed';
                try {
                    const parsed = JSON.parse(stdout.trim());
                    if (parsed.error) errorMsg = parsed.error;
                } catch (e) { /* not JSON */ }
                return reject(new Error(errorMsg));
            }

            try {
                const result = JSON.parse(stdout.trim());
                result.elapsed_ms = elapsed;
                resolve(result);
            } catch (e) {
                resolve({
                    success: true,
                    raw_output: stdout.trim(),
                    elapsed_ms: elapsed
                });
            }
        });
    });
}

/**
 * Get available SFX types and their info.
 * @returns {Object} Types and availability info
 */
function getAvailableTypes() {
    return {
        synth_types: SYNTH_TYPES,
        description: 'NumPy DSP synthesizer types — instant generation, no AI required',
        ai_available: (() => {
            try {
                const result = spawnSync(findPython(), [
                    '-c',
                    'from generate_sfx import get_ai_backend; print(get_ai_backend() or "none")'
                ], { encoding: 'utf-8', cwd: AI_DIR, timeout: 10000 });
                const backend = result.stdout.trim();
                return backend !== 'none' ? backend : null;
            } catch (e) {
                return null;
            }
        })()
    };
}

// ═══════════════════════════════════════════════════════════════════
// CLI Execution
// ═══════════════════════════════════════════════════════════════════

function main() {
    const args = parseArgs();

    // JSON mode — minimal output
    if (args.json && !args.listTypes) {
        const result = generateSync(args);
        console.log(JSON.stringify(result, null, 2));
        process.exit(result.success ? 0 : 1);
        return;
    }

    printBanner('ReelNex SFX Generator Bridge v2.0');

    // Find Python
    const pythonPath = findPython();
    if (!pythonPath) {
        console.error('  ❌ Python not found!');
        console.error('     Run setup_sfx.bat first, or install Python 3.10+');
        printFooter(false);
        process.exit(1);
    }
    printResult('Python', pythonPath);
    printResult('Script', SCRIPT_PATH);

    // List types
    if (args.listTypes) {
        console.log('');
        generateSync(args);
        process.exit(0);
    }

    // Validate input
    if (!args.type && !args.prompt) {
        console.error('  ❌ Please provide --type or --prompt');
        printUsage();
        printFooter(false);
        process.exit(1);
    }

    // Show generation info
    printResult('Type', args.type || '(from prompt)');
    printResult('Prompt', args.prompt || '(none)');
    printResult('Duration', args.duration ? `${args.duration}s` : '(default)');
    printResult('Intensity', args.intensity ? String(args.intensity) : '0.7');
    printResult('Output', args.output || '(default)');
    printResult('Engine', args.forceAI ? 'AI (forced)' :
        (SYNTH_TYPES.includes(args.type) ? '⚡ NumPy DSP' : '🤖 AI / Fallback'));
    console.log('');
    console.log('───────────────────────────────────────────────────────────────────');
    console.log('');

    // Generate
    const result = generateSync(args);

    if (result.success) {
        printResult('Engine', result.engine || 'unknown');
        printResult('File', result.file || result.raw_output || '');
        printResult('Duration', result.duration_seconds ? `${result.duration_seconds}s` : '');
        printResult('Size', result.file_size_kb ? `${result.file_size_kb} KB` : '');
        printResult('Gen Time', result.generation_time_ms ? `${result.generation_time_ms}ms` : `${result.elapsed_ms}ms`);
        printFooter(true);
    } else {
        console.error(`  ❌ ${result.error}`);
        printFooter(false);
        process.exit(1);
    }
}

// ═══════════════════════════════════════════════════════════════════
// Module Exports (for require() usage in Electron app)
// ═══════════════════════════════════════════════════════════════════

module.exports = {
    generateSFX,
    generateSync,
    getAvailableTypes,
    findPython,
    SYNTH_TYPES,
    AI_DIR,
    SCRIPT_PATH,
};

// Run CLI if executed directly
if (require.main === module) {
    main();
}
