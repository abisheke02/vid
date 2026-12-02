#!/usr/bin/env python3
"""
ReelNex — Pure NumPy DSP Sound Effects Synthesizer

Production-quality SFX generation using numpy-based digital signal processing.
No AI model required — instant generation with deterministic output.

Supported SFX types:
  whoosh        Filtered noise sweep (bandpass sweep through white noise)
  click         Short impulse with resonant decay
  notification  Pure sine tone with harmonic overtones and envelope
  transition    Frequency sweep (linear or logarithmic)
  impact        Noise burst with exponential decay and low-pass filtering
  rise          Ascending frequency riser with building intensity

Usage:
    python synthesize_sfx.py --type whoosh --duration 1.0 --output sfx.wav
    python synthesize_sfx.py --type notification --duration 0.5 --intensity 0.8 --output alert.wav
    python synthesize_sfx.py --list-types
"""

import argparse
import json
import struct
import sys
import time
from pathlib import Path
from typing import Optional

import numpy as np

# ═══════════════════════════════════════════════════════════════════
# Constants
# ═══════════════════════════════════════════════════════════════════

SAMPLE_RATE = 44100
BIT_DEPTH = 16
MAX_AMPLITUDE = 32767  # 16-bit signed max

SFX_TYPES = {
    "whoosh": {
        "description": "Filtered noise sweep — bandpass sweeping through white noise",
        "default_duration": 1.0,
        "min_duration": 0.2,
        "max_duration": 5.0,
    },
    "click": {
        "description": "Short impulse with resonant decay — UI button/tap",
        "default_duration": 0.15,
        "min_duration": 0.05,
        "max_duration": 1.0,
    },
    "notification": {
        "description": "Pleasant sine tone with harmonics — alert/chime",
        "default_duration": 0.8,
        "min_duration": 0.2,
        "max_duration": 3.0,
    },
    "transition": {
        "description": "Frequency sweep — scene change/wipe",
        "default_duration": 1.5,
        "min_duration": 0.3,
        "max_duration": 5.0,
    },
    "impact": {
        "description": "Noise burst with exponential decay — hit/boom",
        "default_duration": 1.0,
        "min_duration": 0.2,
        "max_duration": 5.0,
    },
    "rise": {
        "description": "Ascending frequency riser — tension/anticipation build",
        "default_duration": 2.0,
        "min_duration": 0.5,
        "max_duration": 10.0,
    },
}


# ═══════════════════════════════════════════════════════════════════
# DSP Utilities
# ═══════════════════════════════════════════════════════════════════


def generate_time_array(duration: float, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Generate time array for given duration."""
    n_samples = int(duration * sample_rate)
    return np.linspace(0, duration, n_samples, endpoint=False)


def apply_envelope(signal: np.ndarray, attack: float = 0.01, decay: float = 0.1,
                   sustain: float = 0.7, release: float = 0.1,
                   sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Apply ADSR envelope to signal."""
    n = len(signal)
    envelope = np.ones(n)

    attack_samples = int(attack * sample_rate)
    decay_samples = int(decay * sample_rate)
    release_samples = int(release * sample_rate)

    # Attack
    if attack_samples > 0:
        attack_samples = min(attack_samples, n)
        envelope[:attack_samples] = np.linspace(0, 1, attack_samples)

    # Decay
    decay_start = attack_samples
    decay_end = min(decay_start + decay_samples, n)
    if decay_end > decay_start:
        envelope[decay_start:decay_end] = np.linspace(1, sustain, decay_end - decay_start)

    # Sustain (already 1.0 or set by decay endpoint)
    sustain_end = n - release_samples
    if sustain_end > decay_end:
        envelope[decay_end:sustain_end] = sustain

    # Release
    if release_samples > 0 and sustain_end < n:
        release_start = max(sustain_end, 0)
        envelope[release_start:] = np.linspace(
            envelope[release_start] if release_start < n else sustain,
            0,
            n - release_start
        )

    return signal * envelope


def bandpass_filter(signal: np.ndarray, center_freq: float, bandwidth: float,
                    sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Apply FFT-based bandpass filter."""
    n = len(signal)
    freqs = np.fft.rfftfreq(n, 1.0 / sample_rate)
    fft = np.fft.rfft(signal)

    # Gaussian bandpass
    low = center_freq - bandwidth / 2
    high = center_freq + bandwidth / 2
    mask = np.exp(-0.5 * ((freqs - center_freq) / (bandwidth / 4)) ** 2)

    fft *= mask
    return np.fft.irfft(fft, n)


def lowpass_filter(signal: np.ndarray, cutoff: float,
                   sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Apply FFT-based low-pass filter with smooth rolloff."""
    n = len(signal)
    freqs = np.fft.rfftfreq(n, 1.0 / sample_rate)
    fft = np.fft.rfft(signal)

    # Butterworth-like rolloff (4th order)
    order = 4
    mask = 1.0 / (1.0 + (freqs / cutoff) ** (2 * order))
    fft *= mask

    return np.fft.irfft(fft, n)


def highpass_filter(signal: np.ndarray, cutoff: float,
                    sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Apply FFT-based high-pass filter with smooth rolloff."""
    n = len(signal)
    freqs = np.fft.rfftfreq(n, 1.0 / sample_rate)
    fft = np.fft.rfft(signal)

    order = 4
    # Avoid division by zero
    safe_freqs = np.maximum(freqs, 1e-10)
    mask = 1.0 / (1.0 + (cutoff / safe_freqs) ** (2 * order))
    mask[0] = 0  # Remove DC
    fft *= mask

    return np.fft.irfft(fft, n)


def normalize(signal: np.ndarray, peak: float = 0.95) -> np.ndarray:
    """Normalize signal to peak amplitude."""
    max_val = np.abs(signal).max()
    if max_val > 0:
        signal = signal * (peak / max_val)
    return signal


def fade_in_out(signal: np.ndarray, fade_in_ms: float = 5.0,
                fade_out_ms: float = 10.0, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Apply short fade in/out to prevent clicks at boundaries."""
    n = len(signal)
    fade_in_samples = int(fade_in_ms * sample_rate / 1000)
    fade_out_samples = int(fade_out_ms * sample_rate / 1000)

    fade_in_samples = min(fade_in_samples, n // 2)
    fade_out_samples = min(fade_out_samples, n // 2)

    if fade_in_samples > 0:
        signal[:fade_in_samples] *= np.linspace(0, 1, fade_in_samples)
    if fade_out_samples > 0:
        signal[-fade_out_samples:] *= np.linspace(1, 0, fade_out_samples)

    return signal


# ═══════════════════════════════════════════════════════════════════
# SFX Synthesis Functions
# ═══════════════════════════════════════════════════════════════════


def synthesize_whoosh(duration: float = 1.0, intensity: float = 0.7,
                      sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Whoosh: Filtered noise sweep.
    Sweeps a bandpass filter across white noise from low to high frequency,
    creating a cinematic swoosh/transition sound.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # Generate white noise
    noise = np.random.randn(n_samples)

    # Parameters scaled by intensity
    freq_start = 200 + intensity * 300
    freq_end = 2000 + intensity * 6000
    bandwidth_start = 200 + intensity * 400
    bandwidth_end = 800 + intensity * 2000

    # Time-varying bandpass: process in overlapping frames
    frame_size = 1024
    hop_size = 256
    output = np.zeros(n_samples)
    window = np.hanning(frame_size)

    n_frames = (n_samples - frame_size) // hop_size + 1

    for i in range(n_frames):
        start = i * hop_size
        end = start + frame_size
        if end > n_samples:
            break

        # Interpolate frequency and bandwidth for this frame
        progress = i / max(n_frames - 1, 1)
        center_freq = freq_start + (freq_end - freq_start) * progress
        bandwidth = bandwidth_start + (bandwidth_end - bandwidth_start) * progress

        # Extract frame and apply bandpass
        frame = noise[start:end] * window
        frame_filtered = bandpass_filter(frame, center_freq, bandwidth, sample_rate)

        output[start:end] += frame_filtered

    # Apply amplitude envelope: swell in the middle
    env = np.sin(np.pi * t / duration) ** 0.7
    output *= env

    # Add subtle high-frequency air component
    air = np.random.randn(n_samples) * 0.15 * intensity
    air = highpass_filter(air, 4000, sample_rate)
    air *= env ** 2
    output += air

    output = normalize(output, 0.9)
    output = fade_in_out(output, fade_in_ms=10, fade_out_ms=30)

    return output


def synthesize_click(duration: float = 0.15, intensity: float = 0.7,
                     sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Click: Short impulse with resonant decay.
    Simulates a UI button press or mechanical click with a sharp transient
    followed by a brief resonant ring.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # Sharp impulse (first few samples)
    impulse_len = int(0.001 * sample_rate)  # 1ms
    impulse = np.zeros(n_samples)
    impulse[:impulse_len] = np.random.randn(impulse_len) * intensity

    # Resonant decay — damped sine at click frequency
    click_freq = 2500 + intensity * 2000  # 2500-4500 Hz
    decay_rate = 30 + intensity * 40  # faster decay at higher intensity
    resonance = np.sin(2 * np.pi * click_freq * t) * np.exp(-decay_rate * t)

    # Secondary lower resonance for body
    body_freq = 800 + intensity * 400
    body = np.sin(2 * np.pi * body_freq * t) * np.exp(-50 * t) * 0.3

    # Combine
    output = impulse * 0.5 + resonance * 0.7 + body * 0.3

    # Sharp attack envelope
    attack_samples = int(0.002 * sample_rate)
    env = np.exp(-15 * t / duration)
    env[:attack_samples] = np.linspace(0, 1, attack_samples)
    output *= env

    output = normalize(output, 0.85)
    output = fade_in_out(output, fade_in_ms=0.5, fade_out_ms=5)

    return output


def synthesize_notification(duration: float = 0.8, intensity: float = 0.7,
                            sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Notification: Pleasant sine tone with harmonic overtones.
    Clean digital chime with a two-note pattern and gentle decay.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # Two-note chime (major third interval)
    base_freq = 880 + intensity * 200  # A5 range
    second_freq = base_freq * 5 / 4  # Major third above

    # First note: first half
    half = n_samples // 2
    note1_t = t[:half]
    note1 = np.sin(2 * np.pi * base_freq * note1_t)
    # Add harmonics
    note1 += 0.3 * np.sin(2 * np.pi * base_freq * 2 * note1_t)
    note1 += 0.1 * np.sin(2 * np.pi * base_freq * 3 * note1_t)
    # Apply envelope
    note1_env = np.exp(-3 * note1_t / (duration / 2))
    note1_env[:int(0.005 * sample_rate)] *= np.linspace(0, 1, int(0.005 * sample_rate))
    note1 *= note1_env

    # Second note: second half
    note2_t = t[:n_samples - half]
    note2 = np.sin(2 * np.pi * second_freq * note2_t)
    note2 += 0.3 * np.sin(2 * np.pi * second_freq * 2 * note2_t)
    note2 += 0.1 * np.sin(2 * np.pi * second_freq * 3 * note2_t)
    note2_env = np.exp(-4 * note2_t / (duration / 2))
    note2_env[:int(0.005 * sample_rate)] *= np.linspace(0, 1, int(0.005 * sample_rate))
    note2 *= note2_env

    # Combine with slight overlap blending
    output = np.zeros(n_samples)
    output[:half] = note1
    output[half:] = note2

    # Add subtle shimmer (high-frequency modulation)
    shimmer_freq = base_freq * 6
    shimmer = np.sin(2 * np.pi * shimmer_freq * t) * 0.05 * np.exp(-5 * t / duration)
    output += shimmer

    output = normalize(output, 0.85)
    output = fade_in_out(output, fade_in_ms=2, fade_out_ms=20)

    return output


def synthesize_transition(duration: float = 1.5, intensity: float = 0.7,
                          sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Transition: Frequency sweep (logarithmic).
    Smooth ascending or descending tone sweep for scene transitions/wipes.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # Logarithmic frequency sweep
    freq_start = 100 + intensity * 200
    freq_end = 1500 + intensity * 3000

    # Logarithmic sweep: frequency increases exponentially
    log_sweep = np.logspace(np.log10(freq_start), np.log10(freq_end), n_samples)
    # Compute instantaneous phase by integrating frequency
    phase = 2 * np.pi * np.cumsum(log_sweep) / sample_rate

    # Main sweep tone
    sweep = np.sin(phase)

    # Add harmonics for richness
    sweep += 0.4 * np.sin(phase * 2) * np.exp(-2 * t / duration)
    sweep += 0.15 * np.sin(phase * 3) * np.exp(-4 * t / duration)

    # Add filtered noise layer for texture
    noise = np.random.randn(n_samples) * 0.2 * intensity
    # Apply time-varying filter following the sweep
    noise_filtered = np.zeros(n_samples)
    frame_size = 512
    hop = 128
    window = np.hanning(frame_size)
    n_frames = (n_samples - frame_size) // hop + 1

    for i in range(n_frames):
        start = i * hop
        end = start + frame_size
        if end > n_samples:
            break
        progress = i / max(n_frames - 1, 1)
        cf = freq_start + (freq_end - freq_start) * progress
        frame = noise[start:end] * window
        frame = bandpass_filter(frame, cf, cf * 0.5, sample_rate)
        noise_filtered[start:end] += frame

    output = sweep * 0.7 + noise_filtered * 0.3

    # Bell-shaped amplitude envelope
    env = np.sin(np.pi * t / duration) ** 0.5
    output *= env

    output = normalize(output, 0.88)
    output = fade_in_out(output, fade_in_ms=10, fade_out_ms=20)

    return output


def synthesize_impact(duration: float = 1.0, intensity: float = 0.8,
                      sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Impact: Noise burst with exponential decay.
    Deep hit/boom with sub-bass rumble and sharp transient attack.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # 1. Sharp transient attack (first 5-20ms)
    attack_duration = 0.005 + intensity * 0.015
    attack_samples = int(attack_duration * sample_rate)
    transient = np.zeros(n_samples)
    transient[:attack_samples] = np.random.randn(attack_samples)
    transient[:attack_samples] *= np.linspace(1, 0.3, attack_samples)

    # 2. Sub-bass thump (30-80 Hz)
    sub_freq = 30 + intensity * 50
    sub = np.sin(2 * np.pi * sub_freq * t)
    sub *= np.exp(-4 * t / duration)
    # Pitch drop on the sub
    pitch_drop = np.sin(2 * np.pi * sub_freq * 1.5 * t * np.exp(-3 * t))
    sub = sub * 0.6 + pitch_drop * 0.4

    # 3. Mid-range body (noise filtered and decayed)
    body_noise = np.random.randn(n_samples)
    body_noise = lowpass_filter(body_noise, 300 + intensity * 500, sample_rate)
    body_noise *= np.exp(-(6 + intensity * 4) * t / duration)

    # 4. High crack/snap
    crack = np.random.randn(n_samples)
    crack = highpass_filter(crack, 2000, sample_rate)
    crack *= np.exp(-40 * t)

    # Combine layers
    output = (
        transient * 0.6 +
        sub * (0.5 + intensity * 0.3) +
        body_noise * 0.4 +
        crack * 0.2 * intensity
    )

    # Overall decay envelope
    master_env = np.exp(-(2 + intensity * 2) * t / duration)
    # Sharp attack
    attack_env_samples = int(0.003 * sample_rate)
    if attack_env_samples > 0:
        master_env[:attack_env_samples] = np.linspace(0, 1, attack_env_samples)
    output *= master_env

    # Low-pass the entire output slightly to remove harshness
    output = lowpass_filter(output, 8000, sample_rate)

    output = normalize(output, 0.92)
    output = fade_in_out(output, fade_in_ms=1, fade_out_ms=30)

    return output


def synthesize_rise(duration: float = 2.0, intensity: float = 0.7,
                    sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Rise: Ascending frequency riser with building intensity.
    Cinematic tension builder with layered tones and noise.
    """
    n_samples = int(duration * sample_rate)
    t = np.linspace(0, duration, n_samples, endpoint=False)

    # Progress curve (exponential acceleration)
    progress = (t / duration) ** 1.5

    # 1. Rising sine tone (exponential frequency rise)
    freq_start = 80 + intensity * 50
    freq_end = 800 + intensity * 2000
    freq_curve = freq_start * (freq_end / freq_start) ** progress
    phase = 2 * np.pi * np.cumsum(freq_curve) / sample_rate
    tone = np.sin(phase)

    # Add harmonics that build over time
    harm2 = np.sin(phase * 2) * progress * 0.4
    harm3 = np.sin(phase * 3) * progress ** 2 * 0.2
    tone = tone + harm2 + harm3

    # 2. Rising noise (filtered, increasing amplitude)
    noise = np.random.randn(n_samples)
    # High-pass cutoff rises over time
    noise_output = np.zeros(n_samples)
    chunk_size = 2048
    n_chunks = n_samples // chunk_size

    for i in range(n_chunks):
        start = i * chunk_size
        end = start + chunk_size
        prog = i / max(n_chunks - 1, 1)
        cutoff = 200 + prog * 4000
        chunk = noise[start:end]
        chunk = highpass_filter(chunk, cutoff, sample_rate)
        noise_output[start:end] = chunk * prog * intensity

    # Handle remaining samples
    remaining = n_samples - n_chunks * chunk_size
    if remaining > 0:
        noise_output[-remaining:] = noise[-remaining:] * intensity

    # 3. Amplitude builds exponentially
    amplitude_env = progress ** 1.2
    # Start very quiet, end at full
    amplitude_env = amplitude_env * 0.9 + 0.1

    # Combine
    output = tone * 0.6 + noise_output * 0.4
    output *= amplitude_env

    # Add tremolo that speeds up (increasing tension)
    tremolo_freq = 2 + progress * 20  # 2 Hz to 22 Hz
    tremolo_phase = 2 * np.pi * np.cumsum(tremolo_freq) / sample_rate
    tremolo = 1.0 - 0.3 * intensity * np.sin(tremolo_phase) * progress
    output *= tremolo

    output = normalize(output, 0.9)
    output = fade_in_out(output, fade_in_ms=20, fade_out_ms=5)

    return output


# ═══════════════════════════════════════════════════════════════════
# Synthesis Router
# ═══════════════════════════════════════════════════════════════════

SYNTHESIZERS = {
    "whoosh": synthesize_whoosh,
    "click": synthesize_click,
    "notification": synthesize_notification,
    "transition": synthesize_transition,
    "impact": synthesize_impact,
    "rise": synthesize_rise,
}


def synthesize(sfx_type: str, duration: Optional[float] = None,
               intensity: float = 0.7, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """
    Main synthesis function — routes to appropriate synthesizer.

    Args:
        sfx_type: One of the supported SFX types
        duration: Duration in seconds (None = use default for type)
        intensity: Effect intensity 0.0-1.0 (affects timbre/energy)
        sample_rate: Output sample rate

    Returns:
        numpy array of audio samples (float64, range -1 to 1)
    """
    if sfx_type not in SYNTHESIZERS:
        raise ValueError(
            f"Unknown SFX type: '{sfx_type}'. "
            f"Available: {', '.join(SYNTHESIZERS.keys())}"
        )

    type_info = SFX_TYPES[sfx_type]

    # Resolve duration
    if duration is None:
        duration = type_info["default_duration"]
    else:
        duration = np.clip(duration, type_info["min_duration"], type_info["max_duration"])

    # Clamp intensity
    intensity = np.clip(intensity, 0.0, 1.0)

    # Synthesize
    audio = SYNTHESIZERS[sfx_type](
        duration=duration,
        intensity=intensity,
        sample_rate=sample_rate
    )

    return audio


# ═══════════════════════════════════════════════════════════════════
# WAV File Writing (pure Python — no scipy dependency)
# ═══════════════════════════════════════════════════════════════════


def write_wav(filepath: str, audio: np.ndarray, sample_rate: int = SAMPLE_RATE,
              bit_depth: int = BIT_DEPTH) -> str:
    """
    Write audio array to WAV file (PCM format).

    Args:
        filepath: Output path (will add .wav if missing)
        audio: Audio data as float64 numpy array (-1.0 to 1.0)
        sample_rate: Sample rate in Hz
        bit_depth: Bits per sample (16 or 24)

    Returns:
        Absolute path to written file
    """
    filepath = Path(filepath)
    if filepath.suffix.lower() != ".wav":
        filepath = filepath.with_suffix(".wav")

    # Ensure output directory exists
    filepath.parent.mkdir(parents=True, exist_ok=True)

    # Convert to integer samples
    if bit_depth == 16:
        max_val = 32767
        audio_int = np.clip(audio * max_val, -max_val, max_val).astype(np.int16)
        sample_format = "<h"  # little-endian signed short
    elif bit_depth == 24:
        max_val = 8388607
        audio_int = np.clip(audio * max_val, -max_val, max_val).astype(np.int32)
        sample_format = None  # 24-bit needs special handling
    else:
        raise ValueError(f"Unsupported bit depth: {bit_depth}")

    n_channels = 1
    n_samples = len(audio_int)
    bytes_per_sample = bit_depth // 8
    data_size = n_samples * n_channels * bytes_per_sample
    file_size = 36 + data_size

    with open(filepath, "wb") as f:
        # RIFF header
        f.write(b"RIFF")
        f.write(struct.pack("<I", file_size))
        f.write(b"WAVE")

        # Format chunk
        f.write(b"fmt ")
        f.write(struct.pack("<I", 16))  # Chunk size
        f.write(struct.pack("<H", 1))   # PCM format
        f.write(struct.pack("<H", n_channels))
        f.write(struct.pack("<I", sample_rate))
        f.write(struct.pack("<I", sample_rate * n_channels * bytes_per_sample))  # Byte rate
        f.write(struct.pack("<H", n_channels * bytes_per_sample))  # Block align
        f.write(struct.pack("<H", bit_depth))

        # Data chunk
        f.write(b"data")
        f.write(struct.pack("<I", data_size))

        if bit_depth == 16:
            f.write(audio_int.tobytes())
        elif bit_depth == 24:
            # Write 24-bit samples (3 bytes each, little-endian)
            for sample in audio_int:
                # Pack as 3 bytes of a 32-bit int
                b = struct.pack("<i", sample)
                f.write(b[:3])

    return str(filepath.resolve())


# ═══════════════════════════════════════════════════════════════════
# CLI Interface
# ═══════════════════════════════════════════════════════════════════


def print_progress(message: str, level: str = "INFO"):
    """Print formatted progress message."""
    timestamp = time.strftime("%H:%M:%S")
    prefix = {
        "INFO": "ℹ️ ",
        "SUCCESS": "✅",
        "ERROR": "❌",
        "WARN": "⚠️ ",
        "PROGRESS": "🔊"
    }.get(level, "  ")
    print(f"[{timestamp}] {prefix} {message}", flush=True)


def list_types():
    """Print available SFX types."""
    print("\n╔══════════════════════════════════════════════════════════════════╗")
    print("║         ReelNex SFX Synthesizer — Available Types              ║")
    print("╠══════════════════════════════════════════════════════════════════╣")
    for name, info in SFX_TYPES.items():
        dur = info["default_duration"]
        desc = info["description"]
        print(f"║  {name:<14} │ {desc:<35} ({dur}s) ║")
    print("╚══════════════════════════════════════════════════════════════════╝\n")


def main():
    parser = argparse.ArgumentParser(
        description="ReelNex Pure NumPy DSP Sound Effects Synthesizer",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python synthesize_sfx.py --type whoosh --duration 1.0 --output sfx.wav
  python synthesize_sfx.py --type click --output ./output/click.wav
  python synthesize_sfx.py --type notification --intensity 0.9 --output alert.wav
  python synthesize_sfx.py --type impact --duration 2.0 --output boom.wav
  python synthesize_sfx.py --list-types
        """
    )

    parser.add_argument("--type", type=str, choices=list(SFX_TYPES.keys()),
                        help="Type of sound effect to synthesize")
    parser.add_argument("--duration", type=float, default=None,
                        help="Duration in seconds (default varies by type)")
    parser.add_argument("--intensity", type=float, default=0.7,
                        help="Effect intensity 0.0-1.0 (default: 0.7)")
    parser.add_argument("--output", type=str, default="./output/synthesized_sfx.wav",
                        help="Output WAV file path (default: ./output/synthesized_sfx.wav)")
    parser.add_argument("--sample-rate", type=int, default=SAMPLE_RATE,
                        help=f"Sample rate in Hz (default: {SAMPLE_RATE})")
    parser.add_argument("--seed", type=int, default=None,
                        help="Random seed for reproducible output")
    parser.add_argument("--list-types", action="store_true",
                        help="List available SFX types")
    parser.add_argument("--json", action="store_true",
                        help="Output metadata as JSON (for programmatic use)")

    args = parser.parse_args()

    # List types mode
    if args.list_types:
        list_types()
        sys.exit(0)

    # Validate type
    if not args.type:
        print_progress("Error: Please provide --type or use --list-types", "ERROR")
        parser.print_help()
        sys.exit(1)

    # Set seed for reproducibility
    if args.seed is not None:
        np.random.seed(args.seed)

    # Generate
    if not args.json:
        print("\n╔══════════════════════════════════════════════════════════════════╗")
        print("║            ReelNex SFX Synthesizer (NumPy DSP)                 ║")
        print("╚══════════════════════════════════════════════════════════════════╝\n")
        print_progress(f"Synthesizing: {args.type}", "PROGRESS")

    start_time = time.time()

    try:
        audio = synthesize(
            sfx_type=args.type,
            duration=args.duration,
            intensity=args.intensity,
            sample_rate=args.sample_rate
        )

        output_path = write_wav(args.output, audio, args.sample_rate)
        elapsed = time.time() - start_time

        # Compute stats
        file_size = Path(output_path).stat().st_size
        actual_duration = len(audio) / args.sample_rate
        peak_db = 20 * np.log10(np.abs(audio).max() + 1e-10)
        rms = np.sqrt(np.mean(audio ** 2))
        rms_db = 20 * np.log10(rms + 1e-10)

        metadata = {
            "file": output_path,
            "type": args.type,
            "duration_seconds": round(actual_duration, 3),
            "sample_rate": args.sample_rate,
            "bit_depth": BIT_DEPTH,
            "file_size_bytes": file_size,
            "file_size_kb": round(file_size / 1024, 2),
            "peak_db": round(peak_db, 1),
            "rms_db": round(rms_db, 1),
            "intensity": args.intensity,
            "seed": args.seed,
            "generation_time_ms": round(elapsed * 1000, 1),
            "engine": "numpy_dsp"
        }

        if args.json:
            print(json.dumps(metadata, indent=2))
        else:
            print_progress(f"Duration: {actual_duration:.3f}s", "INFO")
            print_progress(f"Peak: {peak_db:.1f} dB | RMS: {rms_db:.1f} dB", "INFO")
            print_progress(f"Generated in {elapsed * 1000:.1f}ms", "SUCCESS")
            print_progress(f"Saved: {output_path} ({file_size / 1024:.1f} KB)", "SUCCESS")

    except Exception as e:
        if args.json:
            print(json.dumps({"error": str(e), "type": args.type}))
        else:
            print_progress(f"Synthesis failed: {e}", "ERROR")
        sys.exit(1)


if __name__ == "__main__":
    main()
