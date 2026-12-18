// Replace with your Cloudflare Worker / serverless proxy URL for production
const API_ENDPOINT = "https://your-worker.your-subdomain.workers.dev";

let compressedBase64 = null;
let meals = JSON.parse(localStorage.getItem("snaplog_meals") || "[]");

const cameraInput = document.getElementById("camera-input");
const preview = document.getElementById("preview");
const noteInput = document.getElementById("meal-note");
const analyzeBtn = document.getElementById("analyze-btn");
const statusEl = document.getElementById("status");

// Register service worker for PWA install
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}

// 1. Compress image to max 1024px wide on selection
cameraInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  statusEl.textContent = "Optimising photo...";
  const dataUrl = await compressImage(file, 1024, 0.8);
  compressedBase64 = dataUrl.split(",")[1]; // Strip header for API

  preview.src = dataUrl;
  preview.style.display = "block";
  analyzeBtn.disabled = false;
  statusEl.textContent = "";
});

function compressImage(file, maxWidth, quality) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// 2. Call your proxy -> Gemini Vision API
analyzeBtn.addEventListener("click", async () => {
  if (!compressedBase64) return;
  analyzeBtn.disabled = true;
  statusEl.textContent = "Analyzing meal...";

  const note = noteInput.value.trim();

  try {
    const response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: compressedBase64,
        note: note
      })
    });

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const mealData = await response.json();
    
    meals.unshift({
      ...mealData,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });

    localStorage.setItem("snaplog_meals", JSON.stringify(meals));
    renderMeals();

    // Reset form
    noteInput.value = "";
    preview.style.display = "none";
    compressedBase64 = null;
    statusEl.textContent = "Logged!";
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Error analyzing photo. Check connection/API.";
    analyzeBtn.disabled = false;
  }
});

// 3. Render daily log & totals
function renderMeals() {
  const list = document.getElementById("meal-list");
  list.innerHTML = "";

  let totCal = 0, totPro = 0, totCarb = 0, totFat = 0;

  meals.forEach((m) => {
    totCal += m.total_calories || 0;
    totPro += m.protein_g || 0;
    totCarb += m.carbs_g || 0;
    totFat += m.fat_g || 0;

    const div = document.createElement("div");
    div.className = "meal-item";
    div.innerHTML = `
      <div>
        <strong>${m.meal_name}</strong>
        <div class="meal-meta">${m.timestamp} · P: ${m.protein_g}g C: ${m.carbs_g}g F: ${m.fat_g}g</div>
      </div>
      <strong>${m.total_calories} kcal</strong>
    `;
    list.appendChild(div);
  });

  document.getElementById("tot-cal").textContent = Math.round(totCal);
  document.getElementById("tot-pro").textContent = Math.round(totPro) + "g";
  document.getElementById("tot-carb").textContent = Math.round(totCarb) + "g";
  document.getElementById("tot-fat").textContent = Math.round(totFat) + "g";
}

renderMeals();
