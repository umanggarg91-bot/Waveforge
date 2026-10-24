const recordBtn = document.getElementById("recordBtn");
const stopBtn = document.getElementById("stopBtn");
const voiceStatus = document.getElementById("voiceStatus");
const voiceOrb = document.getElementById("voiceOrb");
const detectedMood = document.getElementById("detectedMood");
const analysisNote = document.getElementById("analysisNote");
const resultState = document.getElementById("resultState");
const confidenceWrap = document.getElementById("confidenceWrap");
const confidenceText = document.getElementById("confidenceText");
const confidenceFill = document.getElementById("confidenceFill");
const recommendGrid = document.getElementById("recommendGrid");
const showMoreBtn = document.getElementById("showMoreBtn");
const vibeChips = document.getElementById("vibeChips");
const viewAllLink = document.getElementById("viewAllLink");

let recorder = null;
let recordedChunks = [];
let currentRecommendations = [];
let showingAll = false;
let stream = null;

function renderVibeChips(selected = "") {
  vibeChips.innerHTML = "";
  WAVEFORGE_MOODS.forEach(mood => {
    const button = document.createElement("button");
    button.className = "vibe-chip" + (mood.id === selected ? " selected" : "");
    button.innerHTML = `${mood.emoji} ${mood.name}`;
    button.addEventListener("click", () => window.location.href = `/songs?mood=${encodeURIComponent(mood.id)}`);
    vibeChips.appendChild(button);
  });
}
renderVibeChips();

function getRecommendations(vibe) {
  const exact = WAVEFORGE_SONGS.filter(song => song.mood === vibe && song.file);
  const other = WAVEFORGE_SONGS.filter(song => song.file && song.mood !== vibe);
  return [...exact, ...other];
}

function renderRecommendations() {
  const visible = showingAll ? currentRecommendations : currentRecommendations.slice(0, 6);
  recommendGrid.innerHTML = "";
  if (!visible.length) {
    recommendGrid.innerHTML = `<div class="empty-recommend"><span>♫</span><b>Your library is ready for your tracks</b><small>Add audio files to static/music and update static/js/catalog.js.</small><a class="text-link" href="/songs">Open music library ↗</a></div>`;
    showMoreBtn.classList.add("hidden");
    return;
  }
  visible.forEach((song, index) => {
    const card = document.createElement("article");
    card.className = "song-card";
    card.innerHTML = `<div class="song-cover cover-${index % 5}"><span>${song.cover || "♫"}</span><button class="mini-play" aria-label="Open ${song.title}">▶</button></div><div class="song-card-info"><b>${escapeHTML(song.title)}</b><small>${escapeHTML(song.artist)}</small><span class="song-tag">${waveforgeMood(song.mood).emoji} ${waveforgeMood(song.mood).name}</span></div>`;
    card.querySelector(".mini-play").addEventListener("click", () => {
      localStorage.setItem("waveforgeSelectedSong", song.id);
      window.location.href = `/songs?mood=${encodeURIComponent(song.mood)}&song=${encodeURIComponent(song.id)}`;
    });
    recommendGrid.appendChild(card);
  });
  showMoreBtn.classList.toggle("hidden", currentRecommendations.length <= 6);
  showMoreBtn.textContent = showingAll ? "Show Less ↑" : "Show More Songs ↓";
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
showMoreBtn.addEventListener("click", () => { showingAll = !showingAll; renderRecommendations(); });

recordBtn.addEventListener("click", async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find(type => MediaRecorder.isTypeSupported(type));
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recorder.ondataavailable = event => { if (event.data.size) recordedChunks.push(event.data); };
    recorder.onstop = analyzeRecording;
    recorder.start();
    voiceOrb.classList.add("recording");
    voiceStatus.textContent = "Listening… speak naturally for a few seconds";
    recordBtn.classList.add("hidden");
    stopBtn.classList.remove("hidden");
    resultState.textContent = "LISTENING";
    // Automatically stop after 7 seconds, but the user can stop earlier.
    window.recordTimeout = setTimeout(() => { if (recorder && recorder.state === "recording") recorder.stop(); }, 7000);
  } catch (error) {
    voiceStatus.textContent = "Microphone permission was not granted or is unavailable.";
    analysisNote.textContent = "Allow microphone access in your browser, or use Silent Discovery.";
  }
});

stopBtn.addEventListener("click", () => {
  if (recorder && recorder.state === "recording") recorder.stop();
});

async function analyzeRecording() {
  clearTimeout(window.recordTimeout);
  if (stream) stream.getTracks().forEach(track => track.stop());
  voiceOrb.classList.remove("recording");
  stopBtn.classList.add("hidden");
  recordBtn.classList.remove("hidden");
  voiceStatus.textContent = "Analyzing your voice…";
  resultState.textContent = "ANALYZING";
  const blob = new Blob(recordedChunks, { type: recorder.mimeType || "audio/webm" });
  if (!blob.size) {
    voiceStatus.textContent = "No audio captured. Try again.";
    resultState.textContent = "RETRY";
    return;
  }
  const form = new FormData();
  form.append("audio", blob, "waveforge-recording.webm");
  try {
    const response = await fetch("/api/analyze", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Voice analysis failed.");
    const mood = waveforgeMood(data.vibe);
    detectedMood.innerHTML = `Your voice sounds<br><span>${escapeHTML(data.emotion)} ${mood.emoji}</span>`;
    analysisNote.textContent = `${data.note || "Your voice analysis is an estimate."} We'll use ${mood.name} as a starting point for music discovery.`;
    resultState.textContent = "ANALYZED";
    confidenceWrap.classList.remove("hidden");
    const percent = Math.round((data.confidence || 0) * 100);
    confidenceText.textContent = `${percent}%`;
    confidenceFill.style.width = `${percent}%`;
    currentRecommendations = getRecommendations(data.vibe);
    showingAll = false;
    renderRecommendations();
    renderVibeChips(data.vibe);
    viewAllLink.href = `/songs?mood=${encodeURIComponent(data.vibe)}`;
    localStorage.setItem("waveforgeLastVibe", data.vibe);
    localStorage.setItem("waveforgeLastEmotion", data.emotion);
    voiceStatus.textContent = "Your discovery is ready";
  } catch (error) {
    resultState.textContent = "ERROR";
    voiceStatus.textContent = "We couldn't analyze that recording.";
    analysisNote.textContent = error.message + " Check that the Flask server and FFmpeg are running.";
  }
}
