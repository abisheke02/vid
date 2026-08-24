@echo off
echo ========================================
echo  ReelNex AI Layer - CPU Setup
echo ========================================

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found. Install Python 3.10+ from python.org
    pause
    exit /b 1
)

echo [1/4] Creating Python virtual environment...
python -m venv venv
if errorlevel 1 (
    echo ERROR: Could not create venv
    pause
    exit /b 1
)

echo [2/4] Activating environment...
call venv\Scripts\activate.bat

echo [3/4] Installing PyTorch (CPU only)...
pip install torch==2.4.0 torchvision==0.19.0 --index-url https://download.pytorch.org/whl/cpu

echo [4/4] Installing AI dependencies...
pip install -r requirements.txt

echo.
echo ========================================
echo  Setup complete!
echo  Next: python model_manager.py --download
echo ========================================
pause
