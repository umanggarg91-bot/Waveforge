# WaveForge — fresh Flask project

WaveForge is a new, self-contained Flask app with two different discovery experiences:
- **Talk & Discover:** record a short voice clip, estimate vocal emotion with an audio-classification model, then show recommendations.
- **Silent Discovery:** choose one of ten music vibes without using a microphone.
- **Music Library:** search/filter tracks, play audio, view a waveform, and adjust bass/mid/treble/volume.

## 1. Project structure

```text
WaveForge/
├── app.py
├── requirements.txt
├── templates/
│   ├── index.html
│   ├── talk.html
│   ├── silent.html
│   └── songs.html
└── static/
    ├── css/style.css
    ├── js/catalog.js
    ├── js/talk.js
    ├── js/silent.js
    ├── js/songs.js
    └── music/
        ├── happy/
        ├── sad/
        ├── calm/
        ├── energetic/
        ├── angry/
        ├── romantic/
        ├── dreamy/
        ├── focus/
        ├── dark/
        └── gaming/
```

## 2. Install prerequisites on Windows

Install Python 3.10 or newer. Install FFmpeg and make sure the `ffmpeg` command works in a **new** PowerShell window:

```powershell
ffmpeg -version
```

If that command is not recognized, install FFmpeg and add its `bin` folder to your Windows PATH before continuing. FFmpeg converts browser-recorded audio to a format the AI model can process.

## 3. Start the Flask backend

Open PowerShell in the `WaveForge` project folder:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python app.py
```

If PowerShell blocks activation, use Command Prompt instead:

```bat
.venv\Scripts\activate.bat
```

Then run `python app.py`.

Open **http://127.0.0.1:5000**. Keep the terminal running. The `/api/health` endpoint should return JSON indicating the Flask API is running.

The first voice analysis downloads the Hugging Face model and PyTorch dependencies may take time and disk space. The site itself can load before the model has downloaded. An internet connection is needed for the first model download.

## 4. Add your music

Put your audio files under `static/music/`, for example:

```text
static/music/happy/my-song.mp3
static/music/gaming/game-track.mp3
```

Then edit `static/js/catalog.js` and replace the sample objects in `WAVEFORGE_SONGS` with your tracks. Example:

```js
{
  id: "my-happy-song",
  title: "My Happy Song",
  artist: "Artist Name",
  mood: "happy",
  file: "music/happy/my-song.mp3",
  cover: "☀️",
  description: "An upbeat track"
}
```

Use one of these exact mood IDs: `happy`, `sad`, `calm`, `energetic`, `angry`, `romantic`, `dreamy`, `focus`, `dark`, `gaming`. The `file` path is relative to `static/`.

## 5. How voice analysis works

The browser records a short clip and sends it to `POST /api/analyze`. Flask converts it with FFmpeg and runs `superb/wav2vec2-base-superb-er`. The model's limited emotion labels are mapped to a starting music vibe:
- `hap` → Happy
- `sad` → Sad
- `ang` → Angry
- `neu` → Calm

This is an estimate from voice audio, not a definitive reading of a person's feelings. The model does **not** directly recognize all ten music vibes. Recommendations can only show tracks that have been added to the catalogue.

## 6. Notes

- The microphone works on `localhost`/`127.0.0.1` in supported browsers after permission is granted.
- Do not open the HTML files directly with `file://`; open the Flask site at `http://127.0.0.1:5000`.
- The bass, mid, and treble sliders use Web Audio API filters in the browser. They affect playback in the current browser session.
- The AI model downloads the first time it is used; it is not bundled in this ZIP.


## Private admin uploads

The public `/songs` page is for listening only. Admins sign in at `/admin/login`; only an authenticated session can open `/admin` or call `/api/upload-song`. Copy `.env.example` to `.env` and set `WAVEFORGE_ADMIN_USERNAME` and `WAVEFORGE_ADMIN_PASSWORD` before starting the app. Keep `.env` private. MP3 files upload directly; MP4 audio is converted using FFmpeg.
