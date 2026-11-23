from pathlib import Path

from transformers import pipeline

MODEL_ID = "guyPerry/audio-mood-classifier"
MOOD_VIBES = {
    "calm_melancholic": "sad",
    "moderate_neutral": "calm",
    "energetic_upbeat": "energetic",
}

_classifier = None


def get_music_mood_classifier():
    global _classifier
    if _classifier is None:
        _classifier = pipeline(
            "audio-classification",
            model=MODEL_ID,
        )
    return _classifier


def analyze_music_mood(audio_path):
    path = Path(audio_path)
    if not path.is_file():
        raise FileNotFoundError("The audio file does not exist.")

    predictions = get_music_mood_classifier()(str(path), top_k=3)
    if not predictions:
        raise RuntimeError("The music mood model returned no predictions.")

    results = []
    for item in predictions:
        label = str(item.get("label", "")).strip().lower()
        score = float(item.get("score", 0.0))
        results.append({
            "label": label,
            "vibe": MOOD_VIBES.get(label, "calm"),
            "confidence": round(score, 4),
        })

    best = results[0]
    return {
        "mood": best["label"],
        "vibe": best["vibe"],
        "confidence": best["confidence"],
        "predictions": results,
        "model": MODEL_ID,
    }
