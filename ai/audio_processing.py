"""Shared audio preparation helpers for WaveForge AI features."""

from pathlib import Path
import subprocess


def convert_audio(
    input_path: str | Path,
    output_path: str | Path,
    *,
    sample_rate: int = 16_000,
    channels: int = 1,
    timeout_seconds: int = 600,
) -> Path:
    """Convert an audio/video file to WAV using FFmpeg.

    Sample rate and channel count are configurable for different models.
    """
    source = Path(input_path)
    destination = Path(output_path)

    if not source.is_file():
        raise FileNotFoundError(f"Audio input does not exist: {source}")
    if not 8_000 <= sample_rate <= 192_000:
        raise ValueError("sample_rate must be between 8000 and 192000 Hz")
    if channels not in (1, 2):
        raise ValueError("channels must be 1 (mono) or 2 (stereo)")

    destination.parent.mkdir(parents=True, exist_ok=True)
    command = [
        "ffmpeg", "-nostdin", "-y", "-i", str(source),
        "-vn", "-ac", str(channels), "-ar", str(sample_rate),
        "-c:a", "pcm_s16le", str(destination),
    ]

    try:
        result = subprocess.run(
            command, capture_output=True, text=True,
            timeout=timeout_seconds, check=False,
        )
    except FileNotFoundError as exc:
        raise RuntimeError(
            "FFmpeg was not found. Install FFmpeg and make sure it is on PATH."
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("Audio conversion timed out. Try a shorter file.") from exc

    if result.returncode != 0:
        detail = (result.stderr or "Unknown FFmpeg error")[-1000:]
        raise RuntimeError(f"Audio conversion failed: {detail}")
    if not destination.is_file() or destination.stat().st_size == 0:
        raise RuntimeError("FFmpeg produced an empty audio file.")

    return destination
