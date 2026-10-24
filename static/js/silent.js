const moodGrid = document.getElementById("moodGrid");
const selectedMoodName = document.getElementById("selectedMoodName");
const selectedMoodDescription = document.getElementById("selectedMoodDescription");
const findMusicBtn = document.getElementById("findMusicBtn");
let selectedMood = "";

WAVEFORGE_MOODS.forEach(mood => {
  const card = document.createElement("button");
  card.className = `mood-card mood-${mood.color}`;
  card.type = "button";
  card.innerHTML = `<span class="mood-emoji">${mood.emoji}</span><span class="mood-name">${mood.name}</span><span class="mood-description">${mood.description}</span><span class="mood-check">✓</span>`;
  card.addEventListener("click", () => {
    selectedMood = mood.id;
    document.querySelectorAll(".mood-card").forEach(item => item.classList.remove("selected"));
    card.classList.add("selected");
    selectedMoodName.textContent = `${mood.emoji} ${mood.name}`;
    selectedMoodDescription.textContent = mood.description;
    findMusicBtn.disabled = false;
  });
  moodGrid.appendChild(card);
});

findMusicBtn.addEventListener("click", () => {
  if (!selectedMood) return;
  localStorage.setItem("waveforgeLastVibe", selectedMood);
  window.location.href = `/songs?mood=${encodeURIComponent(selectedMood)}`;
});
