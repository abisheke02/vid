@echo off
echo ========================================
echo  ReelNex Speed Ramp - Setup
echo ========================================
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found. Install Python 3.10+ from python.org
    pause
    exit /b 1
)

:: Check FFmpeg
ffmpeg -version >nul 2>&1
if errorlevel 1 (
    echo ERROR: FFmpeg not found in PATH.
    echo Download from: https://github.com/BtbN/FFmpeg-Builds/releases
    echo Extract and add bin\ to your system PATH.
    pause
    exit /b 1
)
echo FFmpeg found: OK

:: Check if we're in the ai venv already
if defined VIRTUAL_ENV (
    echo Using active virtual environment: %VIRTUAL_ENV%
    goto :install
)

:: Check if parent venv exists
if exist "%~dp0..\venv\Scripts\activate.bat" (
    echo [1/4] Using existing ai\venv...
    call "%~dp0..\venv\Scripts\activate.bat"
    goto :install
)

:: Create new venv
echo [1/4] Creating virtual environment...
python -m venv "%~dp0..\venv"
if errorlevel 1 (
    echo ERROR: Could not create venv
    pause
    exit /b 1
)
call "%~dp0..\venv\Scripts\activate.bat"

:install
echo [2/4] Installing PyTorch with CUDA support...
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121

echo [3/4] Installing speed ramp dependencies...
pip install -r "%~dp0requirements_speed.txt"

echo [4/4] Downloading RIFE model...
set RIFE_DIR=%~dp0models\rife
if not exist "%RIFE_DIR%" mkdir "%RIFE_DIR%"

:: Download RIFE v4.6 model weights
echo Downloading RIFE v4.6 model weights...
python -c "import urllib.request, os; dest=r'%RIFE_DIR%'; os.makedirs(dest, exist_ok=True); urllib.request.urlretrieve('https://github.com/hzwer/Practical-RIFE/releases/download/v4.6/rife46.zip', os.path.join(dest, 'rife46.zip')); print('Downloaded rife46.zip')"

:: Extract model
python -c "import zipfile, os; z=zipfile.ZipFile(r'%RIFE_DIR%\rife46.zip'); z.extractall(r'%RIFE_DIR%'); z.close(); os.remove(r'%RIFE_DIR%\rife46.zip'); print('Extracted RIFE model')"

echo.
echo ========================================
echo  Speed Ramp Setup Complete!
echo ========================================
echo.
echo  Test it:
echo    python ai/speed_ramp/speed_ramp.py --input clip.mp4 --output slow.mp4 --preset dramatic_slowmo
echo.
echo  Available presets:
echo    dramatic_slowmo   - 0.25x with frame interpolation
echo    smooth_slowmo     - 0.5x with frame interpolation
echo    timelapse         - 4x speed up
echo    speed_2x          - 2x speed up
echo    smooth_zoom_in    - Ken Burns zoom in
echo    smooth_zoom_out   - Ken Burns zoom out
echo    pan_left_right    - Ken Burns pan
echo.
pause
