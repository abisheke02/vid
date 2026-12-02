@echo off
setlocal EnableDelayedExpansion

echo.
echo ╔══════════════════════════════════════════════════╗
echo ║  ReelNex — Local Whisper Setup (Windows)         ║
echo ║  faster-whisper + word-level timestamps          ║
echo ╚══════════════════════════════════════════════════╝
echo.
echo This will install faster-whisper for FREE offline
echo transcription. No API keys needed after setup!
echo.

:: ─── Check Python ─────────────────────────────────────────────────
echo [1/6] Checking Python installation...
python --version >nul 2>&1
if errorlevel 1 (
    echo.
    echo   ERROR: Python not found in PATH!
    echo   Install Python 3.10+ from https://python.org
    echo   IMPORTANT: Check "Add to PATH" during install.
    echo.
    pause
    exit /b 1
)
for /f "tokens=2 delims= " %%v in ('python --version 2^>^&1') do (
    echo   Found Python %%v
)

:: ─── Navigate to ai directory ─────────────────────────────────────
cd /d "%~dp0.."
echo   Working directory: %CD%

:: ─── Virtual Environment ──────────────────────────────────────────
echo.
if exist "venv\Scripts\activate.bat" (
    echo [2/6] Using existing virtual environment...
    call venv\Scripts\activate.bat
) else (
    echo [2/6] Creating Python virtual environment...
    python -m venv venv
    if errorlevel 1 (
        echo   ERROR: Could not create virtual environment
        echo   Try: python -m pip install --upgrade pip virtualenv
        pause
        exit /b 1
    )
    call venv\Scripts\activate.bat
    echo   Created: ai\venv\
)

:: ─── Upgrade pip ──────────────────────────────────────────────────
echo.
echo [3/6] Upgrading pip...
python -m pip install --upgrade pip --quiet 2>nul
if errorlevel 1 (
    echo   WARNING: pip upgrade failed, continuing...
)

:: ─── Install Dependencies ─────────────────────────────────────────
echo.
echo [4/6] Installing faster-whisper and dependencies...
echo   This may take a few minutes on first install...
pip install -r transcription\requirements_whisper.txt --quiet
if errorlevel 1 (
    echo.
    echo   ERROR: Dependency installation failed!
    echo   Try manually: pip install faster-whisper
    echo.
    echo   If you have CUDA GPU, also install:
    echo     pip install torch --index-url https://download.pytorch.org/whl/cu121
    echo.
    pause
    exit /b 1
)

:: ─── Verify Installation ──────────────────────────────────────────
echo.
echo [5/6] Verifying installation...

python -c "from faster_whisper import WhisperModel; print('   faster-whisper ... OK')"
if errorlevel 1 (
    echo   ERROR: faster-whisper verification failed!
    pause
    exit /b 1
)

python -c "import ctranslate2; print('   ctranslate2 .... OK')"
if errorlevel 1 (
    echo   WARNING: ctranslate2 not found (should be auto-installed)
)

:: Check for CUDA
python -c "import torch; assert torch.cuda.is_available(); print('   CUDA GPU ....... OK (' + torch.cuda.get_device_name(0) + ')')" 2>nul
if errorlevel 1 (
    echo    CUDA GPU ....... Not available (will use CPU + INT8)
    echo    TIP: For 5-10x faster transcription, install CUDA toolkit
    echo         and: pip install torch --index-url https://download.pytorch.org/whl/cu121
)

:: ─── Download Default Model ───────────────────────────────────────
echo.
echo [6/6] Downloading default model (base, ~150 MB)...
echo   Models cached in: ai_models\whisper\
echo   (Skip this step with Ctrl+C if you want a different model)

python -c "from faster_whisper import WhisperModel; import os; cache = os.path.join('..', 'ai_models', 'whisper'); os.makedirs(cache, exist_ok=True); m = WhisperModel('base', device='cpu', compute_type='int8', download_root=cache); print('   Model base downloaded OK')"
if errorlevel 1 (
    echo   WARNING: Model download failed. Will auto-download on first use.
)

:: ─── Done ─────────────────────────────────────────────────────────
echo.
echo ══════════════════════════════════════════════════════
echo   Setup Complete!
echo ══════════════════════════════════════════════════════
echo.
echo   Transcribe:
echo     python transcription\transcribe_local.py --input video.mp4 --output out.json --model large-v3
echo.
echo   Generate subtitles:
echo     python transcription\generate_subtitles.py --input out.json --format vtt --style karaoke
echo.
echo   Models (auto-download on first use):
echo     tiny      ~75 MB   fastest     lower accuracy
echo     base      ~150 MB  fast        good balance (installed)
echo     small     ~500 MB  moderate    better accuracy
echo     medium    ~1.5 GB  slow        high accuracy
echo     large-v3  ~3 GB    slowest     best quality (production)
echo.
echo   Node.js bridge:
echo     node scripts\whisper-bridge.js --input video.mp4 --model large-v3
echo.
echo   Languages: auto, ta, en, hi, te, kn, ml
echo.
pause
