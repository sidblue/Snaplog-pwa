const API_ENDPOINT = "https://your-worker.your-subdomain.workers.dev";
const STORAGE_KEY = "snaplog_v2";
const RING_CIRC = 2 * Math.PI * 72; // 452.39
const WATER_GOAL_ML = 2000;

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

function calcMacroTargets(kcal) {
  return {
    pro: Math.round((kcal * 0.30) / 4),
    carb: Math.round((kcal * 0.40) / 4),
    fat: Math.round((kcal * 0.30) / 9)
  };
}

const profileSelect = document.getElementById("profile-select");
const logDateInput = document.getElementById("log-date");
const cameraInput = document.getElementById("camera-input");
const preview = document.getElementById("preview");
const analyzeBtn = document.getElementById("analyze-btn");
const statusEl = document.getElementById("status");

const photoModal = document.getElementById("photo-modal");
const manualModal = document.getElementById("manual-modal");
const profileModal = document.getElementById("profile-modal");

function openModal(el) { el.classList.add("open"); }
function closeModal(el) { el.classList.remove("open"); }

document.getElementById("open-profile-btn").addEventListener("click", () => { syncProfileForm(); openModal(profileModal); });
document.getElementById("close-profile-btn").addEventListener("click", () => closeModal(profileModal));
document.getElementById("open-manual-btn").addEventListener("click", () => openModal(manualModal));
document.getElementById("close-manual-btn").addEventListener("click", () => closeModal(manualModal));
document.getElementById("close-photo-btn").addEventListener("click", () => closeModal(photoModal));

[photoModal, manualModal, profileModal].forEach((m) => {
  m.addEventListener("click", (e) => { if (e.target === m) closeModal(m); });
});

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
  closeModal(profileModal);
});

cameraInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  statusEl.textContent = "Optimising photo...";
  openModal(photoModal);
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
    statusEl.textContent = "";
    closeModal(photoModal);
  } catch (err) {
    console.error(err);
    statusEl.textContent = "AI proxy not connected yet — use + Manual for now.";
    analyzeBtn.disabled = false;
  }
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
  closeModal(manualModal);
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
  const macroTargets = calcMacroTargets(targetKcal);

  const dayMeals = state.meals.filter((m) => m.profile === state.activeProfile && m.date === selectedDate);
  let cal = 0, pro = 0, carb = 0, fat = 0;

  const list = document.getElementById("meal-list");
  list.innerHTML = dayMeals.length
    ? ""
    : `<div class="empty-state">No meals logged yet.<br>Tap <strong>Snap Meal</strong> below to start.</div>`;

  dayMeals.forEach((m) => {
    cal += m.total_calories; pro += m.protein_g; carb += m.carbs_g; fat += m.fat_g;
    const div = document.createElement("div");
    div.className = "meal-item";
    div.innerHTML = `
      <div>
        <div class="meal-title">${m.meal_name}</div>
        <div class="meal-macros">
          <span>${m.time}</span>
          <span><span class="dot" style="background:var(--pro);"></span> ${m.protein_g}g P</span>
          <span><span class="dot" style="background:var(--carb);"></span> ${m.carbs_g}g C</span>
          <span><span class="dot" style="background:var(--fat);"></span> ${m.fat_g}g F</span>
        </div>
      </div>
      <div class="row">
        <span class="cal-pill">${Math.round(m.total_calories)} kcal</span>
        <button class="del-btn" data-del="${m.id}" aria-label="Delete">×</button>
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

  const rem = targetKcal - Math.round(cal);
  document.getElementById("rem-cal").textContent = Math.abs(rem);
  document.getElementById("rem-label").textContent = rem >= 0 ? "kcal left" : "kcal over";
  document.getElementById("tot-cal").textContent = Math.round(cal);
  document.getElementById("target-cal").textContent = targetKcal;
  document.getElementById("meal-count").textContent = `${dayMeals.length} logged`;

  const ring = document.getElementById("cal-ring");
  const pct = Math.min(1, cal / targetKcal);
  ring.style.strokeDashoffset = String(RING_CIRC * (1 - pct));
  ring.style.stroke = rem < 0 ? "#ef4444" : "#10b981";

  document.getElementById("tot-pro").textContent = `${Math.round(pro)}g`;
  document.getElementById("tot-carb").textContent = `${Math.round(carb)}g`;
  document.getElementById("tot-fat").textContent = `${Math.round(fat)}g`;

  document.getElementById("bar-pro").style.width = `${Math.min(100, Math.round((pro / macroTargets.pro) * 100))}%`;
  document.getElementById("bar-carb").style.width = `${Math.min(100, Math.round((carb / macroTargets.carb) * 100))}%`;
  document.getElementById("bar-fat").style.width = `${Math.min(100, Math.round((fat / macroTargets.fat) * 100))}%`;

  const wKey = `${state.activeProfile}:${selectedDate}`;
  const ml = (state.water[wKey] || 0) * 250;
  document.getElementById("water-count").textContent = `${ml} / ${WATER_GOAL_ML}ml`;
  document.getElementById("water-fill").style.width = `${Math.min(100, Math.round((ml / WATER_GOAL_ML) * 100))}%`;

  const wList = state.weights[state.activeProfile] || [];
  document.getElementById("weight-history").textContent = wList.length
    ? "Recent weights: " + wList.slice(-5).map((w) => `${w.date.slice(5)} ${w.kg}kg`).join(" · ")
    : "No weight entries yet.";
}

syncProfileForm();
render();
