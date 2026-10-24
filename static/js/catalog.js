// Add your own tracks here. Paths are relative to the /static folder.
// Put audio files in static/music/<folder>/ and update each file path below.
window.WAVEFORGE_MOODS = [
  { id: "happy", name: "Happy", emoji: "☀️", description: "Bright, upbeat, feel-good sounds", color: "sun" },
  { id: "sad", name: "Sad", emoji: "🌧️", description: "Emotional tracks for reflective moments", color: "rain" },
  { id: "calm", name: "Calm", emoji: "🌿", description: "Gentle music to slow things down", color: "leaf" },
  { id: "energetic", name: "Energetic", emoji: "⚡", description: "High-energy tracks to get moving", color: "bolt" },
  { id: "angry", name: "Angry", emoji: "🔥", description: "Intense, powerful, hard-hitting music", color: "fire" },
  { id: "romantic", name: "Romantic", emoji: "💜", description: "Warm, heartfelt melodies", color: "love" },
  { id: "dreamy", name: "Dreamy", emoji: "🌙", description: "Floaty, atmospheric soundscapes", color: "dream" },
  { id: "focus", name: "Focus", emoji: "🎯", description: "Music for concentration and flow", color: "focus" },
  { id: "dark", name: "Dark", emoji: "🌑", description: "Moody, shadowy, cinematic sounds", color: "dark" },
  { id: "gaming", name: "Gaming", emoji: "🎮", description: "Battle-ready tracks and game energy", color: "game" }
];

window.WAVEFORGE_SONGS = [
  // Replace these example paths/titles with your own songs when adding audio files.
  { id: "track-1", title: "Add Your First Track", artist: "Your collection", mood: "happy", file: "", cover: "☀️", description: "Put an audio file in static/music/ and enter its path here." },
  { id: "track-2", title: "Your Next Favourite", artist: "Your collection", mood: "energetic", file: "", cover: "⚡", description: "Add more tracks to grow your WaveForge library." }
];

window.waveforgeMood = function(id) {
  return window.WAVEFORGE_MOODS.find(mood => mood.id === id) || window.WAVEFORGE_MOODS[0];
};

window.waveforgeSongsForMood = function(id) {
  return window.WAVEFORGE_SONGS.filter(song => song.mood === id && song.file);
};
