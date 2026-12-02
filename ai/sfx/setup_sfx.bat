@echo off
REM ═══════════════════════════════════════════════════════════════════
REM  ReelNex — SFX Module Setup (Windows)
REM  Primary: NumPy DSP synthesizer (lightweight, instant)
REM  Optional: AudioCraft AI backend for text-prompt generation
REM ═══════════════════════════════════════════════════════════════════

echo.
echo ╔══════════════════════════════════════════════════════════════════╗
echo ║         ReelNex SFX Module — Setup Installer v2.0              ║
echo ║         NumPy DSP Synthesizer + Optional AI Backend            ║
echo ╚══════════════════════════════════════════════════════════════════╝
echo.

REM Get script directory
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

REM ─────────────────────────────────────────────────────────────────
REM  Step 1: Check Python
REM ─────────────────────────────────────────────────────────────────
echo [1/5] Checking Python installation...
python --version >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo   ❌ ERROR: Python not found. Install Python 3.10+ from python.org
    pause
    exit /b 1
)

for /f "tokens=2 delims= " %%v in ('python --version 2^>^&1') do set PYTHON_VERSION=%%v
echo       Found Python %PYTHON_VERSION%

REM ─────────────────────────────────────────────────────────────────
REM  Step 2: Create virtual environment
REM ─────────────────────────────────────────────────────────────────
echo.
echo [2/5] Creating virtual environment (venv_sfx)...
if exist "venv_sfx" (
    echo       venv_sfx already exists — skipping creation
) else (
    python -m venv venv_sfx
    if %ERRORLEVEL% neq 0 (
        echo   ❌ ERROR: Failed to create virtual environment
        pause
        exit /b 1
    )
    echo       ✅ Virtual environment created
)

REM ─────────────────────────────────────────────────────────────────
REM  Step 3: Activate venv
REM ─────────────────────────────────────────────────────────────────
echo.
echo [3/5] Activating virtual environment...
call venv_sfx\Scripts\activate.bat
if %ERRORLEVEL% neq 0 (
    echo   ❌ ERROR: Failed to activate virtual environment
    pause
    exit /b 1
)
echo       ✅ Activated

REM ─────────────────────────────────────────────────────────────────
REM  Step 4: Install dependencies
REM ─────────────────────────────────────────────────────────────────
echo.
echo [4/5] Installing core dependencies...
echo       Installing numpy (required for DSP synthesis)...
pip install numpy --quiet
if %ERRORLEVEL% neq 0 (
    echo   ❌ ERROR: Failed to install numpy
    pause
    exit /b 1
)
echo       ✅ numpy installed

REM Ask about AI backend
echo.
echo ┌──────────────────────────────────────────────────────────────────┐
echo │  Optional: Install AI backend for text-prompt SFX generation?   │
echo │  This adds ~5GB of downloads (PyTorch + AudioCraft model).      │
echo │  The NumPy synthesizer works without this.                      │
echo └──────────────────────────────────────────────────────────────────┘
echo.
set /p INSTALL_AI="Install AI backend? (y/N): "

if /i "%INSTALL_AI%"=="y" (
    echo.
    echo       Installing PyTorch with CUDA support...
    pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu121 --quiet
    if %ERRORLEVEL% neq 0 (
        echo       ⚠️  CUDA install failed, trying CPU-only PyTorch...
        pip install torch torchaudio --quiet
    )

    echo       Installing AudioCraft...
    pip install audiocraft --quiet
    if %ERRORLEVEL% neq 0 (
        echo       ⚠️  AudioCraft install failed. Trying stable-audio-tools...
        pip install stable-audio-tools --quiet
    )
    echo       ✅ AI backend installed
) else (
    echo       Skipping AI backend — numpy synthesizer only
)

REM ─────────────────────────────────────────────────────────────────
REM  Step 5: Verification test
REM ─────────────────────────────────────────────────────────────────
echo.
echo [5/5] Running verification test...

REM Test numpy synthesizer
python -c "import numpy; print(f'       numpy {numpy.__version__} ✅')"
if %ERRORLEVEL% neq 0 (
    echo   ❌ ERROR: numpy import failed
    pause
    exit /b 1
)

REM Test synthesizer module
python -c "from synthesize_sfx import synthesize, write_wav; audio = synthesize('click', duration=0.1); write_wav('./output/test_click.wav', audio); print('       synthesize_sfx module ✅')"
if %ERRORLEVEL% neq 0 (
    echo   ❌ ERROR: Synthesizer module test failed
    pause
    exit /b 1
)

REM Test AI backend (if installed)
python -c "from generate_sfx import get_ai_backend; ai = get_ai_backend(); print(f'       AI backend: {ai if ai else \"not installed (OK)\"} ✅')"

REM Clean up test file
if exist "output\test_click.wav" del "output\test_click.wav"

echo.
echo ╔══════════════════════════════════════════════════════════════════╗
echo ║                    Setup Complete! ✅                           ║
echo ╠══════════════════════════════════════════════════════════════════╣
echo ║                                                                 ║
echo ║  Quick Start:                                                   ║
echo ║    venv_sfx\Scripts\activate                                    ║
echo ║    python generate_sfx.py --type whoosh --output out.wav        ║
echo ║    python generate_sfx.py --list-types                          ║
echo ║                                                                 ║
echo ║  Synthesizer CLI:                                               ║
echo ║    python synthesize_sfx.py --type impact --duration 2 -o hit   ║
echo ║    python synthesize_sfx.py --list-types                        ║
echo ║                                                                 ║
echo ║  Available types (instant, no AI):                              ║
echo ║    whoosh, click, notification, transition, impact, rise        ║
echo ║                                                                 ║
echo ╚══════════════════════════════════════════════════════════════════╝
echo.
pause
