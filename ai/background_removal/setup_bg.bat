@echo off
echo ========================================
echo  ReelNex Background Removal - Setup
echo ========================================
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found. Install Python 3.10+ from python.org
    pause
    exit /b 1
)

:: Check if we're in the ai venv already
if defined VIRTUAL_ENV (
    echo Using active virtual environment: %VIRTUAL_ENV%
    goto :install
)

:: Check if parent venv exists
if exist "%~dp0..\venv\Scripts\activate.bat" (
    echo [1/3] Using existing ai\venv...
    call "%~dp0..\venv\Scripts\activate.bat"
    goto :install
)

:: Create new venv
echo [1/3] Creating virtual environment...
python -m venv "%~dp0..\venv"
if errorlevel 1 (
    echo ERROR: Could not create venv
    pause
    exit /b 1
)
call "%~dp0..\venv\Scripts\activate.bat"

:install
echo [2/3] Installing PyTorch with CUDA support...
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121

echo [3/3] Installing background removal dependencies...
pip install -r "%~dp0requirements_bg.txt"

echo.
echo ========================================
echo  Background Removal Setup Complete!
echo ========================================
echo.
echo  Test it:
echo    python ai/background_removal/remove_bg.py --input photo.jpg --output nobg.png
echo.
echo  GPU check:
echo    python -c "import onnxruntime; print(onnxruntime.get_available_providers())"
echo.
pause
