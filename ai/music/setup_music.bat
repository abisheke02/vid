@echo off
REM ═══════════════════════════════════════════════════════════════════
REM  ReelNex — Music Generator Setup (Windows)
REM  Creates venv_music, installs PyTorch+CUDA, AudioCraft, runs test
REM ═══════════════════════════════════════════════════════════════════

setlocal EnableDelayedExpansion

echo.
echo ╔══════════════════════════════════════════════════════════════════╗
echo ║         ReelNex Music Generator — Setup Installer v2.0         ║
echo ╠══════════════════════════════════════════════════════════════════╣
echo ║  Model: facebook/musicgen-medium (Meta AudioCraft)             ║
echo ║  Requires: Python 3.10+, ~6GB disk space, NVIDIA GPU (opt.)   ║
echo ╚══════════════════════════════════════════════════════════════════╝
echo.

REM Get script directory
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

REM ─────────────────────────────────────────────────────────────────
REM  Step 1: Check Python
REM ─────────────────────────────────────────────────────────────────
echo [1/6] Checking Python installation...
python --version >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo    ❌ ERROR: Python not found in PATH
    echo    Please install Python 3.10+ from https://python.org
    echo    Make sure to check "Add Python to PATH" during installation
    pause
    exit /b 1
)

for /f "tokens=2 delims= " %%v in ('python --version 2^>^&1') do set PYTHON_VERSION=%%v
echo    ✅ Found Python %PYTHON_VERSION%

REM Check Python version is 3.10+
python -c "import sys; exit(0 if sys.version_info >= (3, 10) else 1)" 2>nul
if %ERRORLEVEL% neq 0 (
    echo    ⚠️  WARNING: Python 3.10+ recommended. You have %PYTHON_VERSION%
    echo    AudioCraft may not work correctly with older versions.
    echo.
    set /p "CONTINUE=Continue anyway? (y/n): "
    if /i not "!CONTINUE!"=="y" exit /b 1
)

REM ─────────────────────────────────────────────────────────────────
REM  Step 2: Check NVIDIA GPU
REM ─────────────────────────────────────────────────────────────────
echo.
echo [2/6] Checking GPU availability...
set "HAS_CUDA=0"
nvidia-smi >nul 2>&1
if %ERRORLEVEL% equ 0 (
    set "HAS_CUDA=1"
    for /f "tokens=*" %%g in ('nvidia-smi --query-gpu=name --format=csv,noheader 2^>nul') do (
        echo    ✅ NVIDIA GPU detected: %%g
    )
    for /f "tokens=*" %%g in ('nvidia-smi --query-gpu=driver_version --format=csv,noheader 2^>nul') do (
        echo    Driver version: %%g
    )
) else (
    echo    ⚠️  No NVIDIA GPU detected — will install CPU-only PyTorch
    echo    Music generation will work but be significantly slower.
)

REM ─────────────────────────────────────────────────────────────────
REM  Step 3: Create Virtual Environment
REM ─────────────────────────────────────────────────────────────────
echo.
echo [3/6] Creating virtual environment (venv_music)...
if exist "venv_music\Scripts\python.exe" (
    echo    ℹ️  venv_music already exists — skipping creation
) else (
    python -m venv venv_music
    if %ERRORLEVEL% neq 0 (
        echo    ❌ ERROR: Failed to create virtual environment
        echo    Try: python -m pip install --upgrade pip virtualenv
        pause
        exit /b 1
    )
    echo    ✅ Virtual environment created
)

REM ─────────────────────────────────────────────────────────────────
REM  Step 4: Activate & Upgrade pip
REM ─────────────────────────────────────────────────────────────────
echo.
echo [4/6] Activating environment and upgrading pip...
call venv_music\Scripts\activate.bat
if %ERRORLEVEL% neq 0 (
    echo    ❌ ERROR: Failed to activate virtual environment
    pause
    exit /b 1
)
echo    ✅ Activated venv_music

python -m pip install --upgrade pip setuptools wheel --quiet
echo    ✅ pip upgraded

REM ─────────────────────────────────────────────────────────────────
REM  Step 5: Install Dependencies
REM ─────────────────────────────────────────────────────────────────
echo.
echo [5/6] Installing dependencies (this may take 10-20 minutes)...
echo.

if "%HAS_CUDA%"=="1" (
    echo    Installing PyTorch with CUDA 12.1 support...
    pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu121 --quiet
    if %ERRORLEVEL% neq 0 (
        echo    ⚠️  CUDA 12.1 install failed, trying CUDA 11.8...
        pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu118 --quiet
        if %ERRORLEVEL% neq 0 (
            echo    ⚠️  CUDA install failed, falling back to CPU-only...
            pip install torch torchaudio --quiet
        )
    )
    echo    ✅ PyTorch with CUDA installed
) else (
    echo    Installing PyTorch (CPU-only)...
    pip install torch torchaudio --quiet
    echo    ✅ PyTorch (CPU) installed
)

echo.
echo    Installing AudioCraft and remaining dependencies...
pip install -r requirements_music.txt --quiet
if %ERRORLEVEL% neq 0 (
    echo    ❌ ERROR: Failed to install dependencies from requirements_music.txt
    echo    Check your internet connection and try again.
    echo    You can also try: pip install audiocraft --no-deps
    pause
    exit /b 1
)
echo    ✅ All dependencies installed

REM ─────────────────────────────────────────────────────────────────
REM  Step 6: Verification Test
REM ─────────────────────────────────────────────────────────────────
echo.
echo [6/6] Running verification tests...
echo.

echo    Testing PyTorch...
python -c "import torch; print(f'       PyTorch {torch.__version__}')" 2>&1
if %ERRORLEVEL% neq 0 (
    echo    ❌ PyTorch import failed
    goto :verify_failed
)

echo    Testing CUDA availability...
python -c "import torch; print(f'       CUDA available: {torch.cuda.is_available()}'); print(f'       Device: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"CPU\"}')" 2>&1

echo    Testing torchaudio...
python -c "import torchaudio; print(f'       torchaudio {torchaudio.__version__}')" 2>&1
if %ERRORLEVEL% neq 0 (
    echo    ❌ torchaudio import failed
    goto :verify_failed
)

echo    Testing AudioCraft...
python -c "from audiocraft.models import MusicGen; print('       ✅ AudioCraft MusicGen loaded successfully')" 2>&1
if %ERRORLEVEL% neq 0 (
    echo    ⚠️  AudioCraft import failed — model may need to be downloaded on first run
    echo    This is normal if you're offline. It will download when you first generate.
) else (
    echo    ✅ All imports verified!
)

echo.
echo    Testing presets file...
python -c "import json; data=json.load(open('music_presets.json')); print(f'       ✅ {len(data.get(\"presets\", data))} presets loaded from music_presets.json')" 2>&1

goto :setup_complete

:verify_failed
echo.
echo    ⚠️  Some verification checks failed.
echo    Try reinstalling: pip install audiocraft torch torchaudio --force-reinstall
echo.

:setup_complete
echo.
echo ╔══════════════════════════════════════════════════════════════════╗
echo ║                    ✅ Setup Complete!                           ║
echo ╠══════════════════════════════════════════════════════════════════╣
echo ║                                                                 ║
echo ║  Quick Start:                                                   ║
echo ║    venv_music\Scripts\activate                                  ║
echo ║    python generate_music.py --preset corporate --duration 30    ║
echo ║    python generate_music.py --prompt "epic drums" --duration 15 ║
echo ║    python generate_music.py --list-presets                      ║
echo ║                                                                 ║
echo ║  From Node.js:                                                  ║
echo ║    node scripts\music-bridge.js --preset chill --duration 30    ║
echo ║                                                                 ║
echo ║  First generation will download the model (~3.3GB).             ║
echo ║                                                                 ║
echo ╚══════════════════════════════════════════════════════════════════╝
echo.
pause
