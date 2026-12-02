@echo off
echo ============================================
echo   ReelNex TTS Setup - F5-TTS Installation
echo ============================================
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Python not found! Install Python 3.10+ first.
    pause
    exit /b 1
)

:: Create virtual environment
echo [1/4] Creating virtual environment...
if not exist "venv_tts" (
    python -m venv venv_tts
)
call venv_tts\Scripts\activate

:: Install PyTorch (CPU version - change to cu118 if you have NVIDIA GPU)
echo [2/4] Installing PyTorch...
echo NOTE: Installing CPU version, pinned to 2.5.1 (newer torchaudio drops its
echo       built-in audio backend in favor of torchcodec, which needs FFmpeg
echo       shared libs not set up on this machine). For GPU, edit this script
echo       to use cu118/cu121.
pip install torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu

:: Install F5-TTS
echo [3/4] Installing F5-TTS...
pip install f5-tts numpy soundfile cached_path

:: Test installation
echo [4/4] Testing installation...
python -c "from f5_tts.api import F5TTS; print('SUCCESS: F5-TTS is ready!')"

echo.
echo ============================================
echo   Setup complete! 
echo   To use: activate venv first:
echo     call venv_tts\Scripts\activate
echo     python generate_voice.py --text "Hello" --lang en
echo ============================================
pause
