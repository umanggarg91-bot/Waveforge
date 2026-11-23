from pathlib import Path
import json
import os
import re
import secrets
import hmac
import subprocess
import tempfile
import uuid

from flask import Flask, jsonify, render_template, request, redirect, url_for, session, flash
from werkzeug.utils import secure_filename
from urllib.parse import urlparse
from dotenv import load_dotenv
from ai.music_mood import analyze_music_mood

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
STATIC_DIR = BASE_DIR / "static"
MUSIC_DIR = STATIC_DIR / "music"
UPLOADS_INDEX = MUSIC_DIR / "uploads.json"
VOICE_EXTENSIONS = {".wav", ".mp3", ".ogg", ".webm", ".m4a", ".mp4", ".mpeg", ".mpga"}
SONG_EXTENSIONS = {".mp3", ".mp4"}
ALLOWED_MOODS = {"happy", "sad", "calm", "energetic", "angry", "romantic", "dreamy", "focus", "dark", "gaming"}

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(STATIC_DIR),
)

# Keep the session signing key out of the public static folder.
_secret_file = BASE_DIR / ".waveforge_session_key"
_secret_from_env = os.environ.get("WAVEFORGE_SECRET_KEY")
if _secret_from_env:
    app.secret_key = _secret_from_env
else:
    if not _secret_file.exists():
        _secret_file.write_text(secrets.token_hex(32), encoding="utf-8")
    app.secret_key = _secret_file.read_text(encoding="utf-8").strip()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("WAVEFORGE_HTTPS", "0") == "1",
)
ADMIN_USERNAME = os.environ.get("WAVEFORGE_ADMIN_USERNAME", "").strip()
ADMIN_PASSWORD = os.environ.get("WAVEFORGE_ADMIN_PASSWORD", "")


def is_admin_logged_in():
    return session.get("is_admin") is True


def csrf_token():
    token = session.get("csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return token

app.jinja_env.globals["csrf_token"] = csrf_token

# Song uploads are larger than voice recordings, so permit uploads up to 200 MB.
app.config["MAX_CONTENT_LENGTH"] = 200 * 1024 * 1024

emotion_classifier = None


def get_classifier():
    global emotion_classifier
    if emotion_classifier is None:
        from transformers import pipeline
        emotion_classifier = pipeline(
            "audio-classification",
            model="superb/wav2vec2-base-superb-er",
        )
    return emotion_classifier


def run_ffmpeg(command, error_prefix):
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=600)
    except FileNotFoundError as exc:
        raise RuntimeError("FFmpeg was not found. Install FFmpeg, reopen PowerShell, and restart WaveForge.") from exc
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("The conversion took too long. Try a shorter or smaller file.") from exc
    if result.returncode != 0:
        detail = (result.stderr or "")[-900:]
        raise RuntimeError(f"{error_prefix}. {detail}")


def convert_to_wav(input_path: str, output_path: str) -> None:
    """Convert browser-recorded audio to mono 16 kHz WAV using FFmpeg."""
    run_ffmpeg([
        "ffmpeg", "-y", "-i", input_path,
        "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", output_path,
    ], "FFmpeg could not read this audio")


def read_uploaded_songs():
    if not UPLOADS_INDEX.exists():
        return []
    try:
        data = json.loads(UPLOADS_INDEX.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        app.logger.exception("Could not read uploaded-song index")
        return []


def write_uploaded_song(song):
    songs = read_uploaded_songs()
    songs = [item for item in songs if item.get("id") != song["id"]]
    songs.insert(0, song)
    UPLOADS_INDEX.parent.mkdir(parents=True, exist_ok=True)
    temp_index = UPLOADS_INDEX.with_suffix(".tmp")
    temp_index.write_text(json.dumps(songs, ensure_ascii=False, indent=2), encoding="utf-8")
    temp_index.replace(UPLOADS_INDEX)


def safe_title(filename):
    title = Path(filename).stem.replace("_", " ").replace("-", " ").strip()
    return re.sub(r"\s+", " ", title) or "Untitled track"


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/talk")
def talk():
    return render_template("talk.html")


@app.get("/silent")
def silent():
    return render_template("silent.html")


@app.get("/songs")
def songs():
    return render_template("songs.html")


@app.get("/discover")
def discover():
    return render_template("discover.html")


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if is_admin_logged_in():
        return redirect(url_for("admin_dashboard"))
    if not ADMIN_USERNAME or not ADMIN_PASSWORD:
        return render_template("admin_login.html", config_error=True), 503
    if request.method == "POST":
        submitted_csrf = request.form.get("csrf_token", "")
        if not hmac.compare_digest(submitted_csrf, session.get("csrf_token", "")):
            flash("Your login page expired. Please try again.", "error")
            return redirect(url_for("admin_login"))
        username = request.form.get("username", "")
        password = request.form.get("password", "")
        if hmac.compare_digest(username, ADMIN_USERNAME) and hmac.compare_digest(password, ADMIN_PASSWORD):
            session.clear()
            session["is_admin"] = True
            session["csrf_token"] = secrets.token_urlsafe(32)
            return redirect(url_for("admin_dashboard"))
        flash("Incorrect username or password.", "error")
    return render_template("admin_login.html", config_error=False)


@app.get("/admin")
def admin_dashboard():
    if not is_admin_logged_in():
        return redirect(url_for("admin_login"))
    return render_template("admin.html")


@app.post("/admin/logout")
def admin_logout():
    if not is_admin_logged_in():
        return redirect(url_for("admin_login"))
    submitted_csrf = request.form.get("csrf_token", "")
    if not hmac.compare_digest(submitted_csrf, session.get("csrf_token", "")):
        return "Invalid security token. Refresh and try again.", 400
    session.clear()
    return redirect(url_for("admin_login"))


@app.get("/api/health")
def health():
    return jsonify({"ok": True, "service": "WaveForge Flask API"})


@app.get("/api/songs")
def api_songs():
    """Return songs uploaded through the WaveForge Music Library form."""
    return jsonify({"ok": True, "songs": read_uploaded_songs()})


@app.post("/api/add-external-song")
def add_external_song():
    """Admin-only: save a link to an official YouTube, SoundCloud, or Spotify player."""
    if not is_admin_logged_in():
        return jsonify({"ok": False, "error": "Admin login required."}), 401
    submitted_csrf = request.headers.get("X-CSRF-Token", "") or request.form.get("csrf_token", "")
    if not hmac.compare_digest(submitted_csrf, session.get("csrf_token", "")):
        return jsonify({"ok": False, "error": "Security token expired. Refresh the admin page and try again."}), 403

    raw_url = request.form.get("url", "").strip()
    title = request.form.get("title", "").strip()[:120]
    artist = request.form.get("artist", "").strip()[:120] or "External platform"
    mood = request.form.get("mood", "happy").strip().lower()
    platform = request.form.get("platform", "").strip().lower()
    if mood not in ALLOWED_MOODS:
        return jsonify({"ok": False, "error": "Choose a valid mood."}), 400
    allowed_hosts = {
        "youtube": {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"},
        "soundcloud": {"soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"},
        "spotify": {"open.spotify.com"},
    }
    if platform not in allowed_hosts:
        return jsonify({"ok": False, "error": "Choose YouTube, SoundCloud, or Spotify."}), 400
    try:
        parsed = urlparse(raw_url)
        if parsed.scheme != "https" or parsed.hostname not in allowed_hosts[platform] or not parsed.path.strip("/"):
            raise ValueError
    except (ValueError, AttributeError):
        return jsonify({"ok": False, "error": "Paste a valid HTTPS song or playlist link from the selected platform."}), 400
    # Do not save URL fragments or arbitrary schemes; preserve query parameters for playlist links.
    clean_url = parsed._replace(fragment="").geturl()
    if not title:
        path_parts = [part for part in parsed.path.split("/") if part]
        title = (path_parts[-1].replace("-", " ").replace("_", " ") if path_parts else "Untitled track")[:120]
    mood_names = {
        "happy": ("Happy", "☀️"), "sad": ("Sad", "🌧️"), "calm": ("Calm", "🌿"),
        "energetic": ("Energetic", "⚡"), "angry": ("Angry", "🔥"),
        "romantic": ("Romantic", "💜"), "dreamy": ("Dreamy", "🌙"),
        "focus": ("Focus", "🎯"), "dark": ("Dark", "🌑"), "gaming": ("Gaming", "🎮"),
    }
    mood_name, emoji = mood_names[mood]
    song = {
        "id": "external-" + uuid.uuid4().hex,
        "title": title,
        "artist": artist,
        "mood": mood,
        "file": "",
        "external_url": clean_url,
        "platform": platform,
        "cover": emoji,
        "description": f"Saved {platform.title()} link · {mood_name}",
    }
    write_uploaded_song(song)
    return jsonify({"ok": True, "message": "External song link saved to WaveForge! It will appear in Discover Music and the public library.", "song": song})


@app.post("/api/upload-song")
def upload_song():
    """Admin-only: save MP3 directly or extract MP3 audio from an uploaded MP4."""
    if not is_admin_logged_in():
        return jsonify({"ok": False, "error": "Admin login required."}), 401
    submitted_csrf = request.headers.get("X-CSRF-Token", "")
    if not hmac.compare_digest(submitted_csrf, session.get("csrf_token", "")):
        return jsonify({"ok": False, "error": "Security token expired. Refresh the admin page and try again."}), 403
    uploaded = request.files.get("song")
    if uploaded is None or not uploaded.filename:
        return jsonify({"ok": False, "error": "Choose an MP3 or MP4 file first."}), 400

    original_name = secure_filename(uploaded.filename)
    extension = Path(original_name).suffix.lower()
    if extension not in SONG_EXTENSIONS:
        return jsonify({"ok": False, "error": "Only MP3 audio and MP4 video files are supported."}), 400

    mood = request.form.get("mood", "happy").strip().lower()
    if mood not in ALLOWED_MOODS:
        return jsonify({"ok": False, "error": "Choose a valid mood."}), 400

    title = request.form.get("title", "").strip()[:120] or safe_title(original_name)
    artist = request.form.get("artist", "").strip()[:120] or "Your collection"
    mood_dir = MUSIC_DIR / mood
    mood_dir.mkdir(parents=True, exist_ok=True)
    unique_stem = f"{Path(original_name).stem[:70]}-{uuid.uuid4().hex[:8]}"
    output_path = mood_dir / f"{unique_stem}.mp3"

    try:
        with tempfile.TemporaryDirectory(prefix="waveforge_upload_") as temp_dir:
            input_path = Path(temp_dir) / original_name
            uploaded.save(input_path)
            if extension == ".mp4":
                # -vn discards video; libmp3lame creates a standard MP3 audio file.
                run_ffmpeg([
                    "ffmpeg", "-y", "-i", str(input_path), "-vn",
                    "-codec:a", "libmp3lame", "-q:a", "2", str(output_path),
                ], "Could not extract audio from this MP4")
            else:
                # MP3 is already the target format; save it without re-encoding.
                output_path.write_bytes(input_path.read_bytes())

        if not output_path.exists() or output_path.stat().st_size == 0:
            output_path.unlink(missing_ok=True)
            return jsonify({"ok": False, "error": "The output MP3 was empty. Try another file."}), 422

        mood_names = {
            "happy": ("Happy", "☀️"), "sad": ("Sad", "🌧️"), "calm": ("Calm", "🌿"),
            "energetic": ("Energetic", "⚡"), "angry": ("Angry", "🔥"),
            "romantic": ("Romantic", "💜"), "dreamy": ("Dreamy", "🌙"),
            "focus": ("Focus", "🎯"), "dark": ("Dark", "🌑"), "gaming": ("Gaming", "🎮"),
        }
        mood_name, emoji = mood_names[mood]
        song = {
            "id": "upload-" + uuid.uuid4().hex,
            "title": title,
            "artist": artist,
            "mood": mood,
            "file": "/static/music/" + output_path.relative_to(MUSIC_DIR).as_posix(),
            "cover": emoji,
            "description": f"Uploaded to {mood_name}",
        }
        write_uploaded_song(song)
        return jsonify({"ok": True, "message": "Song uploaded and added to your library!", "song": song})
    except RuntimeError as exc:
        output_path.unlink(missing_ok=True)
        return jsonify({"ok": False, "error": str(exc)}), 500
    except OSError:
        output_path.unlink(missing_ok=True)
        app.logger.exception("Song upload failed")
        return jsonify({"ok": False, "error": "WaveForge could not save this file. Check folder permissions and try again."}), 500


@app.post("/api/analyze/music-mood")
def analyze_music():
    if "audio" not in request.files:
        return jsonify({"ok": False, "error": "No audio file was received."}), 400

    audio_file = request.files["audio"]
    if not audio_file.filename:
        return jsonify({"ok": False, "error": "The audio file is empty."}), 400

    suffix = Path(secure_filename(audio_file.filename)).suffix.lower()
    if suffix not in VOICE_EXTENSIONS:
        return jsonify({"ok": False, "error": "Unsupported audio format."}), 400

    try:
        with tempfile.TemporaryDirectory(prefix="waveforge_music_") as temp_dir:
            source_path = Path(temp_dir) / ("upload" + suffix)
            wav_path = Path(temp_dir) / "music.wav"
            audio_file.save(source_path)
            convert_to_wav(str(source_path), str(wav_path))
            result = analyze_music_mood(wav_path)
            return jsonify({"ok": True, **result})
    except FileNotFoundError:
        return jsonify({"ok": False, "error": "FFmpeg was not found. Install FFmpeg and restart WaveForge."}), 500
    except Exception:
        app.logger.exception("Music mood analysis failed")
        return jsonify({"ok": False, "error": "Music mood analysis failed. Check the audio file and try again."}), 500


@app.post("/api/analyze")
def analyze_voice():
    if "audio" not in request.files:
        return jsonify({"error": "No audio file was received. Please record your voice again."}), 400

    audio_file = request.files["audio"]
    if not audio_file.filename:
        return jsonify({"error": "The audio recording is empty."}), 400

    suffix = Path(secure_filename(audio_file.filename)).suffix.lower()
    if suffix not in VOICE_EXTENSIONS:
        suffix = ".webm"

    try:
        with tempfile.TemporaryDirectory(prefix="waveforge_") as temp_dir:
            source_path = os.path.join(temp_dir, "recording" + suffix)
            wav_path = os.path.join(temp_dir, "recording.wav")
            audio_file.save(source_path)
            convert_to_wav(source_path, wav_path)

            predictions = get_classifier()(wav_path, top_k=4)
            if not predictions:
                return jsonify({"error": "The AI could not identify a vocal emotion. Try recording again."}), 422

            top = max(predictions, key=lambda item: float(item.get("score", 0)))
            raw_label = str(top.get("label", "neu")).lower()
            mood_map = {
                "hap": ("Happy", "happy"), "sad": ("Sad", "sad"),
                "ang": ("Angry", "angry"), "neu": ("Neutral", "calm"),
            }
            display_mood, suggested_vibe = mood_map.get(raw_label, ("Neutral", "calm"))
            return jsonify({
                "ok": True,
                "emotion": display_mood,
                "vibe": suggested_vibe,
                "confidence": round(float(top.get("score", 0)), 4),
                "note": "This is an estimate from vocal audio, not a definitive reading of your feelings.",
                "predictions": [
                    {"label": str(item.get("label", "")), "score": round(float(item.get("score", 0)), 4)}
                    for item in predictions
                ],
            })
    except FileNotFoundError:
        return jsonify({"error": "FFmpeg was not found. Install FFmpeg, reopen your terminal, and restart WaveForge."}), 500
    except Exception as exc:
        app.logger.exception("Voice analysis failed")
        return jsonify({"error": f"Voice analysis failed: {exc}"}), 500


@app.errorhandler(413)
def too_large(_error):
    return jsonify({"ok": False, "error": "That file is too large. The maximum upload size is 200 MB."}), 413


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
