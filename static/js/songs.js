const libraryGrid = document.getElementById("libraryGrid");
const filterRow = document.getElementById("filterRow");
const searchInput = document.getElementById("searchInput");
const songCount = document.getElementById("songCount");
const audio = document.getElementById("audioPlayer");
const playBtn = document.getElementById("playBtn");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const progressBar = document.getElementById("progressBar");
const currentTime = document.getElementById("currentTime");
const duration = document.getElementById("duration");
const volumeBar = document.getElementById("volumeBar");
const waveCanvas = document.getElementById("waveCanvas");

const params = new URLSearchParams(location.search);
let activeMood = params.get("mood") || localStorage.getItem("waveforgeLastVibe") || "all";
let activeSongIndex = -1;
let filteredSongs = [];
let audioContext, sourceNode, bassFilter, midFilter, trebleFilter, analyser;
let animationFrame;

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}
function buildFilters() {
  filterRow.innerHTML = "";
  const allButton = document.createElement("button");
  allButton.className = "filter-chip" + (activeMood === "all" ? " active" : "");
  allButton.textContent = "All tracks";
  allButton.addEventListener("click", () => setMood("all"));
  filterRow.appendChild(allButton);
  WAVEFORGE_MOODS.forEach(mood => {
    const button = document.createElement("button");
    button.className = "filter-chip" + (activeMood === mood.id ? " active" : "");
    button.textContent = `${mood.emoji} ${mood.name}`;
    button.addEventListener("click", () => setMood(mood.id));
    filterRow.appendChild(button);
  });
}
function setMood(mood) {
  activeMood = mood;
  const url = new URL(location.href);
  if (mood === "all") url.searchParams.delete("mood"); else url.searchParams.set("mood", mood);
  history.replaceState({}, "", url);
  buildFilters();
  renderLibrary();
}
function renderLibrary() {
  const query = searchInput.value.trim().toLowerCase();
  filteredSongs = WAVEFORGE_SONGS.filter(song => {
    const moodMatch = activeMood === "all" || song.mood === activeMood;
    const searchMatch = `${song.title} ${song.artist} ${song.mood}`.toLowerCase().includes(query);
    return moodMatch && searchMatch;
  });
  libraryGrid.innerHTML = "";
  songCount.textContent = `${filteredSongs.length} track${filteredSongs.length === 1 ? "" : "s"}`;
  if (!filteredSongs.length || !filteredSongs.some(song => song.file)) {
    const mood = activeMood === "all" ? null : waveforgeMood(activeMood);
    libraryGrid.innerHTML = `<div class="library-empty"><span>♫</span><h3>${mood ? `No ${mood.name} tracks added yet` : "Your music library is waiting"}</h3><p>Add your audio files to <code>static/music/</code>, then edit <code>static/js/catalog.js</code> to list each track.</p></div>`;
    return;
  }
  filteredSongs.forEach(song => {
    if (!song.file) return;
    const card = document.createElement("article");
    card.className = "library-song";
    card.innerHTML = `<div class="library-cover"><span>${song.cover || "♫"}</span><button class="mini-play" aria-label="Play ${escapeHTML(song.title)}">▶</button></div><div class="library-song-info"><b>${escapeHTML(song.title)}</b><small>${escapeHTML(song.artist)}</small><span class="song-tag">${waveforgeMood(song.mood).emoji} ${waveforgeMood(song.mood).name}</span></div>`;
    card.querySelector(".mini-play").addEventListener("click", () => playSongById(song.id));
    card.addEventListener("dblclick", () => playSongById(song.id));
    libraryGrid.appendChild(card);
  });
}
function initAudioGraph() {
  if (audioContext) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  audioContext = new AudioCtx();
  sourceNode = audioContext.createMediaElementSource(audio);
  bassFilter = audioContext.createBiquadFilter();
  bassFilter.type = "lowshelf"; bassFilter.frequency.value = 200;
  midFilter = audioContext.createBiquadFilter();
  midFilter.type = "peaking"; midFilter.frequency.value = 1000; midFilter.Q.value = 0.8;
  trebleFilter = audioContext.createBiquadFilter();
  trebleFilter.type = "highshelf"; trebleFilter.frequency.value = 3000;
  analyser = audioContext.createAnalyser(); analyser.fftSize = 128;
  sourceNode.connect(bassFilter); bassFilter.connect(midFilter); midFilter.connect(trebleFilter); trebleFilter.connect(analyser); analyser.connect(audioContext.destination);
  drawWave();
}
function playSongById(id) {
  const song = WAVEFORGE_SONGS.find(item => item.id === id);
  if (!song || !song.file) return;
  activeSongIndex = WAVEFORGE_SONGS.findIndex(item => item.id === id);
  audio.src = song.file.startsWith("/") ? song.file : `/static/${song.file.replace(/^static\//, "")}`;
  document.getElementById("nowTitle").textContent = song.title;
  document.getElementById("nowArtist").textContent = song.artist;
  document.getElementById("nowCover").textContent = song.cover || "♫";
  initAudioGraph();
  if (audioContext && audioContext.state === "suspended") audioContext.resume();
  audio.play().then(() => playBtn.textContent = "Ⅱ").catch(() => { playBtn.textContent = "▶"; });
  localStorage.setItem("waveforgeSelectedSong", song.id);
}
function playRelative(direction) {
  const available = WAVEFORGE_SONGS.filter(song => song.file);
  if (!available.length) return;
  const currentId = WAVEFORGE_SONGS[activeSongIndex]?.id;
  let index = available.findIndex(song => song.id === currentId);
  index = (index + direction + available.length) % available.length;
  playSongById(available[index].id);
}
playBtn.addEventListener("click", () => {
  if (!audio.src) {
    const first = WAVEFORGE_SONGS.find(song => song.file);
    if (first) playSongById(first.id);
    else return;
  } else if (audio.paused) {
    initAudioGraph();
    if (audioContext && audioContext.state === "suspended") audioContext.resume();
    audio.play(); playBtn.textContent = "Ⅱ";
  } else { audio.pause(); playBtn.textContent = "▶"; }
});
prevBtn.addEventListener("click", () => playRelative(-1));
nextBtn.addEventListener("click", () => playRelative(1));
audio.addEventListener("play", () => playBtn.textContent = "Ⅱ");
audio.addEventListener("pause", () => playBtn.textContent = "▶");
audio.addEventListener("ended", () => playRelative(1));
audio.addEventListener("loadedmetadata", () => duration.textContent = formatTime(audio.duration));
audio.addEventListener("timeupdate", () => {
  currentTime.textContent = formatTime(audio.currentTime);
  if (audio.duration) progressBar.value = (audio.currentTime / audio.duration) * 100;
});
progressBar.addEventListener("input", () => { if (audio.duration) audio.currentTime = (progressBar.value / 100) * audio.duration; });
volumeBar.addEventListener("input", () => audio.volume = Number(volumeBar.value) / 100);
audio.volume = 0.8;
searchInput.addEventListener("input", renderLibrary);

[["bassBar", "bassValue", () => bassFilter], ["midBar", "midValue", () => midFilter], ["trebleBar", "trebleValue", () => trebleFilter]].forEach(([barId, valueId, filterGetter]) => {
  const bar = document.getElementById(barId);
  bar.addEventListener("input", () => {
    const value = Number(bar.value);
    document.getElementById(valueId).textContent = `${value > 0 ? "+" : ""}${value} dB`;
    initAudioGraph();
    const filter = filterGetter();
    if (filter) filter.gain.value = value;
  });
});
function drawWave() {
  const ctx = waveCanvas.getContext("2d");
  const width = waveCanvas.width = waveCanvas.clientWidth * (window.devicePixelRatio || 1);
  const height = waveCanvas.height = 70 * (window.devicePixelRatio || 1);
  const draw = () => {
    animationFrame = requestAnimationFrame(draw);
    ctx.clearRect(0, 0, width, height);
    const bars = 64;
    let data = new Uint8Array(bars);
    if (analyser) analyser.getByteFrequencyData(data);
    else data.fill(18);
    const gap = 4 * (window.devicePixelRatio || 1);
    const barWidth = (width - gap * (bars - 1)) / bars;
    for (let i = 0; i < bars; i++) {
      const value = analyser ? data[i] / 255 : (0.12 + Math.abs(Math.sin(i * 0.37)) * 0.18);
      const barHeight = Math.max(3, value * height * 0.85);
      ctx.fillStyle = i % 4 === 0 ? "#ff7a32" : "#ff5500";
      ctx.globalAlpha = 0.48 + value * 0.52;
      ctx.fillRect(i * (barWidth + gap), (height - barHeight) / 2, barWidth, barHeight);
    }
    ctx.globalAlpha = 1;
  };
  draw();
}
async function loadUploadedSongs() {
  try {
    const response = await fetch("/api/songs", { cache: "no-store" });
    const data = await response.json();
    if (response.ok && data.ok && Array.isArray(data.songs)) {
      const uploadedIds = new Set(data.songs.map(song => song.id));
      window.WAVEFORGE_SONGS = WAVEFORGE_SONGS.filter(song => !uploadedIds.has(song.id)).concat(data.songs);
    }
  } catch (error) {
    console.warn("Could not load uploaded WaveForge songs:", error);
  }
  buildFilters();
  renderLibrary();
  const wantedSong = params.get("song") || localStorage.getItem("waveforgeSelectedSong");
  if (wantedSong && WAVEFORGE_SONGS.some(song => song.id === wantedSong && song.file)) {
    playSongById(wantedSong);
  }
}


loadUploadedSongs();
