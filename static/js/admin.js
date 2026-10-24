const uploadForm = document.getElementById("songUploadForm");
const songFileInput = document.getElementById("songFile");
const selectedFileName = document.getElementById("selectedFileName");
const uploadStatus = document.getElementById("uploadStatus");
const uploadSongBtn = document.getElementById("uploadSongBtn");

songFileInput.addEventListener("change", () => {
  selectedFileName.textContent = songFileInput.files[0]?.name || "No file selected";
  if (!document.getElementById("songTitle").value && songFileInput.files[0]) {
    document.getElementById("songTitle").value = songFileInput.files[0].name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  }
});

uploadForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!songFileInput.files.length) {
    uploadStatus.textContent = "Choose an MP3 or MP4 file first.";
    uploadStatus.classList.add("error");
    return;
  }
  const file = songFileInput.files[0];
  if (file.size > 200 * 1024 * 1024) {
    uploadStatus.textContent = "That file is over 200 MB. Choose a smaller file.";
    uploadStatus.classList.add("error");
    return;
  }
  uploadSongBtn.disabled = true;
  uploadSongBtn.classList.add("is-busy");
  uploadSongBtn.textContent = file.name.toLowerCase().endsWith(".mp4") ? "Converting MP4…" : "Uploading MP3…";
  uploadStatus.classList.remove("error");
  uploadStatus.textContent = "Uploading your file. Large files may take a little while…";
  try {
    const response = await fetch("/api/upload-song", {
      method: "POST",
      body: new FormData(uploadForm),
      headers: { "X-CSRF-Token": window.WAVEFORGE_CSRF_TOKEN }
    });
    const data = await response.json();
    if (response.status === 401) { location.href = "/admin/login"; return; }
    if (!response.ok || !data.ok) throw new Error(data.error || "Upload failed. Please try again.");
    uploadStatus.textContent = data.message || "Song added to your library!";
    uploadForm.reset();
    selectedFileName.textContent = "No file selected";
  } catch (error) {
    uploadStatus.textContent = error.message || "Upload failed. Check the file and try again.";
    uploadStatus.classList.add("error");
  } finally {
    uploadSongBtn.disabled = false;
    uploadSongBtn.classList.remove("is-busy");
    uploadSongBtn.textContent = "Upload & Add to Library";
  }
});