const API_ENDPOINT = "https://your-worker.your-subdomain.workers.dev";
const STORAGE_KEY = "snaplog_v2";

const todayISO = () => new Date().toISOString().slice(0, 10);

function defaultState() {
  return {
    activeProfile: "user_a",
    profiles: {
      user_a: { name: "Person 1", age: 45, sex: "male", heightCm: 178, weightKg: 83, activity: 1.55, deficit: 500, overrideKcal: null },
      user_b: { name: "Person 2", age: 40, sex: "female", heightCm: 168, weightKg: 68, activity: 1.55, deficit: 400, overrideKcal: null }
    },
    weights: { user_a: [], user_b: [] },
    meals: [],
    water: {}
  };
}

let state = loadState();
let selectedDate = todayISO();
let compressedBase64 = null;

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!raw) return defaultState();
    return { ...defaultState(), ...raw, profiles: { ...defaultState().profiles, ...(raw.profiles || {}) } };
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function calcTargetKcal(p) {
  if (p.overrideKcal && Number(p.overrideKcal) > 0) return Number(p.overrideKcal);
  const sexOffset = p.sex === "male" ? 5 : -161;
  const bmr = 10 * Number(p.weightKg) + 6.25 * Number(p.heightCm) - 5 * Number(p.age) + sexOffset;
  return Math.max(1200, Math.round(bmr * Number(p.activity) - Number(p.deficit)));
}

const profileSelect = document.getElementById("profile-select");
const logDateInput = document.getElementById("log-date");
const cameraInput = document.getElementById("camera-input");
const preview = document.getElementById("preview");
const analyzeBtn = document.getElementById("analyze-btn");
const statusEl = document.getElementById("status");

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

function shiftDate(days) {
  const d = new Date(selectedDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  selectedDate = d.toISOString().slice(0, 10);
  render();
}

document.getElementById("prev-day").addEventListener("click", () => shiftDate(-1));
document.getElementById("next-day").addEventListener("click", () => shiftDate(1));
logDateInput.addEventListener("change", (e) => {
  if (e.target.value) { selectedDate = e.target.value; render(); }
});

profileSelect.addEventListener("change", (e) => {
  state.activeProfile = e.target.value;
  saveState();
  syncProfileForm();
  render();
});

function syncProfileForm() {
  const p = state.profiles[state.activeProfile];
  profileSelect.options[0].textContent = state.profiles.user_a.name || "Person 1";
  profileSelect.options[1].textContent = state.profiles.user_b.name || "Person 2";
  profileSelect.value = state.activeProfile;
  document.getElementById("prof-name").value = p.name || "";
  document.getElementById("prof-age").value = p.age || "";
  document.getElementById("prof-sex").value = p.sex || "female";
  document.getElementById("prof-height").value = p.heightCm || "";
  document.getElementById("prof-weight").value = p.weightKg || "";
  document.getElementById("prof-activity").value = String(p.activity || 1.55);
  document.getElementById("prof-deficit").value = String(p.deficit ?? 500);
  document.getElementById("prof-override").value = p.overrideKcal || "";
}

document.getElementById("save-profile-btn").addEventListener("click", () => {
  const id = state.activeProfile;
  const p = state.profiles[id];
  p.name = document.getElementById("prof-name").value.trim() || id;
  p.age = Number(document.getElementById("prof-age").value) || 35;
  p.sex = document.getElementById("prof-sex").value;
  p.heightCm = Number(document.getElementById("prof-height").value) || 170;
  p.weightKg = Number(document.getElementById("prof-weight").value) || 70;
  p.activity = Number(document.getElementById("prof-activity").value) || 1.55;
  p.deficit = Number(document.getElementById("prof-deficit").value) || 0;
  const ov = Number(document.getElementById("prof-override").value);
  p.overrideKcal = ov > 0 ? ov : null;

  const list = state.weights[id] || [];
  const filtered = list.filter((w) => w.date !== selectedDate);
  filtered.push({ date: selectedDate, kg: p.weightKg });
  filtered.sort((a, b) => a.date.localeCompare(b.date));
  state.weights[id] = filtered.slice(-30);

  saveState();
  syncProfileForm();
  render();
});

cameraInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  statusEl.textContent = "Optimising photo...";
  const dataUrl = await compressImage(file, 1024, 0.8);
  compressedBase64 = dataUrl.split(",")[1];
  preview.src = dataUrl;
  preview.style.display = "block";
  analyzeBtn.disabled = false;
  statusEl.textContent = "";
});

function compressImage(file, maxWidth, quality) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function addMealEntry(entry) {
  state.meals.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    profile: state.activeProfile,
    date: selectedDate,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    meal_name: entry.meal_name || "Meal",
    total_calories: Number(entry.total_calories) || 0,
    protein_g: Number(entry.protein_g) || 0,
    carbs_g: Number(entry.carbs_g) || 0,
    fat_g: Number(entry.fat_g) || 0,
    note: entry.note || ""
  });
  saveState();
  render();
}

analyzeBtn.addEventListener("click", async () => {
  if (!compressedBase64) return;
  analyzeBtn.disabled = true;
  statusEl.textContent = "Analyzing meal...";
  const note = document.getElementById("meal-note").value.trim();

  try {
    const res = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: compressedBase64, note })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    addMealEntry({ ...data, note });
    document.getElementById("meal-note").value = "";
    preview.style.display = "none";
    compressedBase64 = null;
    statusEl.textContent = "Logged!";
  } catch (err) {
    console.error(err);
    statusEl.textContent = "AI proxy not connected yet—use Manual or check API_ENDPOINT.";
    analyzeBtn.disabled = false;
  }
});

document.getElementById("manual-toggle-btn").addEventListener("click", () => {
  const box = document.getElementById("manual-box");
  box.style.display = box.style.display === "none" ? "block" : "none";
});

document.getElementById("save-manual-btn").addEventListener("click", () => {
  addMealEntry({
    meal_name: document.getElementById("man-name").value.trim() || "Manual entry",
    total_calories: document.getElementById("man-cal").value,
    protein_g: document.getElementById("man-pro").value,
    carbs_g: document.getElementById("man-carb").value,
    fat_g: document.getElementById("man-fat").value
  });
  ["man-name", "man-cal", "man-pro", "man-carb", "man-fat"].forEach((id) => (document.getElementById(id).value = ""));
});

document.getElementById("add-water-btn").addEventListener("click", () => {
  const key = `${state.activeProfile}:${selectedDate}`;
  state.water[key] = (state.water[key] || 0) + 1;
  saveState();
  render();
});

function render() {
  logDateInput.value = selectedDate;
  const profile = state.profiles[state.activeProfile];
  const targetKcal = calcTargetKcal(profile);

  const dayMeals = state.meals.filter((m) => m.profile === state.activeProfile && m.date === selectedDate);
  let cal = 0, pro = 0, carb = 0, fat = 0;

  const list = document.getElementById("meal-list");
  list.innerHTML = dayMeals.length ? "" : `<div class="muted">No meals logged for ${selectedDate}.</div>`;

  dayMeals.forEach((m) => {
    cal += m.total_calories; pro += m.protein_g; carb += m.carbs_g; fat += m.fat_g;
    const div = document.createElement("div");
    div.className = "meal-item";
    div.innerHTML = `
      <div>
        <strong>${m.meal_name}</strong>
        <div class="muted">${m.date} · ${m.time} · P:${m.protein_g}g C:${m.carbs_g}g F:${m.fat_g}g${m.note ? ` · ${m.note}` : ""}</div>
      </div>
      <div style="text-align:right;">
        <strong>${Math.round(m.total_calories)}</strong><br>
        <button class="btn secondary small" data-del="${m.id}" style="margin-top:4px;">×</button>
      </div>
    `;
    list.appendChild(div);
  });

  list.querySelectorAll("[data-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.meals = state.meals.filter((m) => m.id !== btn.dataset.del);
      saveState();
      render();
    });
  });

  document.getElementById("tot-cal").textContent = Math.round(cal);
  document.getElementById("target-cal").textContent = targetKcal;
  document.getElementById("tot-pro").textContent = Math.round(pro) + "g";
  document.getElementById("tot-carb").textContent = Math.round(carb) + "g";
  document.getElementById("tot-fat").textContent = Math.round(fat) + "g";

  const pct = Math.min(100, Math.round((cal / targetKcal) * 100));
  const bar = document.getElementById("cal-bar");
  bar.style.width = pct + "%";
  bar.style.background = cal > targetKcal ? "#ef4444" : "#22c55e";

  const rem = targetKcal - Math.round(cal);
  document.getElementById("target-summary").textContent =
    rem >= 0 ? `${rem} kcal remaining (${profile.age}y, ${profile.sex})` : `${Math.abs(rem)} kcal over target`;

  const wKey = `${state.activeProfile}:${selectedDate}`;
  const glasses = state.water[wKey] || 0;
  document.getElementById("water-count").textContent = `${glasses * 250}ml`;

  const wList = state.weights[state.activeProfile] || [];
  document.getElementById("weight-history").textContent = wList.length
    ? "Recent weights: " + wList.slice(-5).map((w) => `${w.date.slice(5)} ${w.kg}kg`).join(" · ")
    : "No weight entries yet.";
}

syncProfileForm();
render();
