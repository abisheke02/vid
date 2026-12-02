@echo off
echo ============================================
echo   ReelNex Lip-Sync Setup - MuseTalk
echo ============================================
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found! Install Python 3.10+ first.
    pause
    exit /b 1
)

:: Check Git
git --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Git not found! Install Git first.
    pause
    exit /b 1
)

cd /d "%~dp0"

:: Step 1: Clone MuseTalk
echo [1/5] Cloning MuseTalk repository...
if not exist "MuseTalk" (
    git clone https://github.com/TMElyralab/MuseTalk.git
    if errorlevel 1 (
        echo ERROR: Failed to clone MuseTalk. Check internet connection.
        pause
        exit /b 1
    )
) else (
    echo   Already exists, pulling latest...
    cd MuseTalk
    git pull
    cd ..
)

:: Step 2: Create virtual environment
echo [2/5] Creating virtual environment...
cd MuseTalk
if not exist "venv_lipsync" (
    python -m venv venv_lipsync
)
call venv_lipsync\Scripts\activate

:: Step 3: Install PyTorch (CUDA 11.8 — change if needed)
echo [3/5] Installing PyTorch...
echo NOTE: Installing CPU version. For GPU acceleration (recommended),
echo       change to cu118 or cu121 below.
pip install torch==2.5.1 torchvision==0.20.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu

:: Step 4: Install MuseTalk dependencies
echo [4/5] Installing MuseTalk dependencies...
pip install -r requirements.txt 2>nul
pip install numpy opencv-python pillow scipy tqdm ffmpeg-python

:: Step 5: Download model weights
echo [5/5] Downloading model weights (~3 GB)...
if exist "download_weights.sh" (
    echo   Running download script...
    python -c "import subprocess; subprocess.run(['bash', 'download_weights.sh'])" 2>nul
)

:: If no download script, provide manual instructions
if not exist "models" (
    echo.
    echo   NOTE: Model weights need to be downloaded manually.
    echo   Check MuseTalk README for download links.
    echo   Place weights in: %cd%\models\
    echo.
)

:: Create avatars directory
if not exist "..\avatars" mkdir "..\avatars"

echo.
echo ============================================
echo   Setup complete!
echo ============================================
echo.
echo   To test:
echo     cd ai\lipsync
echo     MuseTalk\venv_lipsync\Scripts\python sync_video.py --test
echo.
echo   Add avatar photos to:
echo     ai\lipsync\avatars\
echo     (Clear frontal face, 512x512+ resolution)
echo.
pause
