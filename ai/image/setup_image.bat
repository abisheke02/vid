@echo off
setlocal EnableDelayedExpansion

echo.
echo ╔══════════════════════════════════════════════════╗
echo ║  ReelNex — AI Image Generation Setup            ║
echo ║  SDXL-Turbo by Stability AI (diffusers)         ║
echo ╚══════════════════════════════════════════════════╝
echo.
echo  This installs local AI image generation (~7 GB model).
echo.
echo  Requirements:
echo    - Python 3.10+
echo    - 16 GB RAM minimum (32 GB recommended)
echo    - NVIDIA GPU with 8+ GB VRAM (optional; CPU fallback available)
echo.
echo ─────────────────────────────────────────────────────
echo.

:: ─── Check Python ───────────────────────────────────────────────────────────
echo [1/6] Checking Python...
python --version >nul 2>&1
if errorlevel 1 (
    echo   ERROR: Python not found in PATH!
    echo   Install Python 3.10+ from https://python.org
    echo   Make sure "Add Python to PATH" is checked during install.
    pause
    exit /b 1
)
for /f "tokens=2 delims= " %%v in ('python --version 2^>^&1') do set PYVER=%%v
echo   Python %PYVER% found.

:: ─── Navigate to ai directory ───────────────────────────────────────────────
cd /d "%~dp0.."

:: ─── Create/activate venv ───────────────────────────────────────────────────
echo.
echo [2/6] Setting up virtual environment...
if exist "venv\Scripts\activate.bat" (
    echo   Using existing venv.
    call venv\Scripts\activate.bat
) else (
    echo   Creating new Python venv...
    python -m venv venv
    if errorlevel 1 (
        echo   ERROR: Could not create virtual environment.
        echo   Ensure python -m venv is available (python3-venv on Linux).
        pause
        exit /b 1
    )
    call venv\Scripts\activate.bat
    echo   Venv created and activated.
)

:: ─── Upgrade pip ────────────────────────────────────────────────────────────
echo.
echo [3/6] Upgrading pip...
python -m pip install --upgrade pip --quiet 2>nul

:: ─── Detect GPU and install PyTorch ─────────────────────────────────────────
echo.
echo [4/6] Detecting GPU and installing PyTorch...

set GPU_FOUND=0
nvidia-smi >nul 2>&1
if not errorlevel 1 (
    set GPU_FOUND=1
)

if "!GPU_FOUND!"=="1" (
    echo   NVIDIA GPU detected!
    for /f "tokens=*" %%g in ('nvidia-smi --query-gpu=name --format=csv,noheader 2^>nul') do (
        echo   GPU: %%g
    )
    echo   Installing PyTorch with CUDA 12.1 support...
    pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121 --quiet
    if errorlevel 1 (
        echo   WARNING: CUDA PyTorch install failed. Trying CPU fallback...
        pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu --quiet
    )
) else (
    echo   No NVIDIA GPU detected.
    echo   Installing CPU-only PyTorch (image generation will be slower).
    echo   For best performance, use an NVIDIA GPU with 8+ GB VRAM.
    pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu --quiet
)

if errorlevel 1 (
    echo   ERROR: PyTorch installation failed.
    echo   Check your internet connection and try again.
    pause
    exit /b 1
)

:: ─── Install diffusers and dependencies ─────────────────────────────────────
echo.
echo [5/6] Installing image generation dependencies...
pip install -r image\requirements_image.txt --quiet
if errorlevel 1 (
    echo   ERROR: Dependency installation failed.
    echo   Trying without --quiet for details:
    pip install -r image\requirements_image.txt
    pause
    exit /b 1
)

:: ─── Verify installation ────────────────────────────────────────────────────
echo.
echo [6/6] Verifying installation...
echo.

python -c "from diffusers import AutoPipelineForText2Image; print('   [OK] diffusers')" 2>nul
if errorlevel 1 (
    echo   [FAIL] diffusers — import failed
    echo   Try: pip install diffusers --force-reinstall
    pause
    exit /b 1
)

python -c "import torch; cuda = torch.cuda.is_available(); name = torch.cuda.get_device_name(0) if cuda else 'N/A'; print(f'   [OK] torch (CUDA: {cuda}, GPU: {name})')" 2>nul
if errorlevel 1 (
    echo   [FAIL] torch — import failed
    pause
    exit /b 1
)

python -c "from transformers import CLIPTokenizer; print('   [OK] transformers')" 2>nul
if errorlevel 1 (
    echo   [FAIL] transformers — import failed
    pause
    exit /b 1
)

python -c "import accelerate; print('   [OK] accelerate')" 2>nul
if errorlevel 1 (
    echo   [FAIL] accelerate — import failed
    pause
    exit /b 1
)

python -c "from PIL import Image; print('   [OK] Pillow')" 2>nul
if errorlevel 1 (
    echo   [FAIL] Pillow — import failed
    pause
    exit /b 1
)

:: ─── Success ────────────────────────────────────────────────────────────────
echo.
echo ╔══════════════════════════════════════════════════╗
echo ║  Setup Complete!                                ║
echo ╚══════════════════════════════════════════════════╝
echo.
echo  NOTE: The SDXL-Turbo model (~7 GB) downloads
echo  automatically on first image generation.
echo  It's cached at: ai_models\image\
echo.
echo  ─── Quick Start ──────────────────────────────────
echo.
echo  Single image:
echo    python image\generate_image.py --prompt "cinematic sunset" --size 1920x1080
echo.
echo  With preset:
echo    python image\generate_image.py --preset avatar_background --prompt "soft gradient"
echo    python image\generate_image.py --preset youtube_thumbnail --prompt "tech review"
echo    python image\generate_image.py --preset broll_scene --prompt "city at night"
echo.
echo  Custom size:
echo    python image\generate_image.py --prompt "office background" --output bg.png --size 1080x1920
echo.
echo  Batch mode:
echo    python image\generate_image.py --batch prompts.json --output ./thumbnails
echo.
echo  Node.js bridge:
echo    node scripts/image-bridge.js --prompt "sunset over ocean" --size 1920x1080
echo    node scripts/image-bridge.js --preset youtube_thumbnail --prompt "gadget review"
echo.
echo  List presets:
echo    python image\generate_image.py --list-presets
echo.
echo  ─── Performance ─────────────────────────────────
echo.
if "!GPU_FOUND!"=="1" (
    echo  GPU mode: ~1-3 seconds per image
) else (
    echo  CPU mode: ~30-120 seconds per image
    echo  TIP: Add an NVIDIA GPU for 10-50x speedup!
)
echo.
echo  512x512 = fastest, 1920x1080 = best for video
echo  Steps: 1-4 (default 2). More steps ≈ marginal gain.
echo.

pause
