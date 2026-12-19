const API_ENDPOINT = "https://snaplog-ai.simonhillblue.workers.dev";
const STORAGE_KEY = "snaplog_v2";
const RING_CIRC = 2 * Math.PI * 72; // 452.39
const WATER_GOAL_ML = 2000;

// Edit PERSON_2_DEFAULTS below before sharing a pre-configured copy with your girlfriend.
const PERSON_2_DEFAULTS = {
  name: "Nikki",
  age: 40,
  sex: "female",
  heightCm: 168,
  weightKg: 68,
  targetWeightKg: 60,
  targetDate: "",
  activity: 1.55,
  deficit: 400,
  macroStyle: "uk_loss",
  overrideKcal: null
};

const UK_MEAL_IDEAS = {
  breakfast: [
    { name: "Porridge with skimmed milk & berries", cal: 340, pro: 15, carb: 52, fat: 7, note: "UK breakfast" },
    { name: "2 poached eggs on wholemeal granary toast", cal: 360, pro: 21, carb: 33, fat: 15, note: "UK breakfast" },
    { name: "0% Greek yoghurt, banana & oats", cal: 320, pro: 24, carb: 44, fat: 4, note: "UK breakfast" }
  ],
  lunch: [
    { name: "Jacket potato, tuna & light mayo + salad", cal: 460, pro: 32, carb: 58, fat: 10, note: "UK lunch" },
    { name: "Chicken & salad wholemeal wrap", cal: 430, pro: 36, carb: 42, fat: 12, note: "UK lunch" },
    { name: "Lentil & vegetable soup + 1 granary roll", cal: 350, pro: 17, carb: 54, fat: 7, note: "UK lunch" }
  ],
  dinner: [
    { name: "Baked cod, new potatoes & tenderstem broccoli", cal: 490, pro: 42, carb: 52, fat: 11, note: "UK dinner" },
    { name: "Lean chicken tikka, cauliflower rice & salad", cal: 520, pro: 46, carb: 34, fat: 19, note: "UK dinner" },
    { name: "Turkey chilli con carne & brown rice", cal: 540, pro: 44, carb: 58, fat: 12, note: "UK dinner" }
  ],
  snack: [
    { name: "Cottage cheese on 2 oatcakes", cal: 180, pro: 16, carb: 18, fat: 5, note: "UK snack" },
    { name: "Apple & 15g peanut butter", cal: 195, pro: 4, carb: 22, fat: 10, note: "UK snack" },
    { name: "Skyr pot with raspberries", cal: 140, pro: 18, carb: 14, fat: 1, note: "UK snack" }
  ]
};

const todayISO = () => new Date().toISOString().slice(0, 10);

function rideKey(profile, date) {
  return `${profile}:${date}`;
}

function defaultState() {
  const initialProfile = new URLSearchParams(window.location.search).get("profile") === "user_b"
    ? "user_b"
    : "user_a";

  return {
    activeProfile: initialProfile,
    profiles: {
      user_a: {
        name: "Simon", age: 51, sex: "male", heightCm: 178,
        weightKg: 83, targetWeightKg: 73, targetDate: "", activity: 1.55,
        deficit: 500, macroStyle: "uk_loss", overrideKcal: null
      },
      user_b: { ...PERSON_2_DEFAULTS }
    },
    weights: { user_a: [], user_b: [] },
    meals: [],
    water: {}
  };
}

let state = loadState();
let selectedDate = todayISO();
let activeSlot = "breakfast";
let compressedBase64 = null;
let rideCaloriesByDate = {};
let workoutsByDate = {};
let lastWorkoutByProfile = { user_a: null, user_b: null };
let editingMealId = null;

async function syncRideCalories(date) {
  const profile = state.activeProfile;
  const key = rideKey(profile, date);
  try {
    const res = await fetch(
      `${API_ENDPOINT}/intervals/ride?date=${encodeURIComponent(date)}&profile=${encodeURIComponent(profile)}`
    );
    if (!res.ok) return;
    const data = await res.json();
    rideCaloriesByDate[key] = Number(data.rideKcal) || 0;
    if (Array.isArray(data.activities)) {
      workoutsByDate[key] = data.activities;
    } else if (data.lastWorkout && data.lastWorkout.date === date) {
      workoutsByDate[key] = [data.lastWorkout];
    } else {
      workoutsByDate[key] = [];
    }
    lastWorkoutByProfile[profile] = data.lastWorkout || null;
    if (state.activeProfile === profile && selectedDate === date) {
      render();
    }
  } catch {
    // Fail silently if offline
  }
}

async function pushWeightToIntervals(date, weightKg) {
  const profile = state.activeProfile;
  try {
    await fetch(`${API_ENDPOINT}/intervals/weight`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, weightKg, profile }),
    });
  } catch {
    // Fail silently if offline
  }
}

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!raw) return defaultState();
    const base = defaultState();
    const queryProfile = new URLSearchParams(window.location.search).get("profile");
    const activeProfile = (queryProfile === "user_a" || queryProfile === "user_b")
      ? queryProfile
      : (raw.activeProfile || base.activeProfile);
    return {
      ...base,
      ...raw,
      activeProfile,
      profiles: {
        user_a: { ...base.profiles.user_a, ...(raw.profiles?.user_a || {}) },
        user_b: { ...base.profiles.user_b, ...(raw.profiles?.user_b || {}) }
      }
    };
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

function calcMacroTargets(kcal, profile) {
  if (profile.macroStyle === "balanced") {
    return {
      pro: Math.round((kcal * 0.30) / 4),
      carb: Math.round((kcal * 0.40) / 4),
      fat: Math.min(Math.round((kcal * 0.35) / 9), Math.round((kcal * 0.30) / 9)),
      label: "Balanced 30/40/30"
    };
  }
  const weightRef = Number(profile.targetWeightKg) || Number(profile.weightKg) || 70;
  const pro = Math.max(55, Math.round(weightRef * 1.6));
  const fatCap = Math.floor((kcal * 0.35) / 9);
  const fat = Math.min(fatCap, Math.max(45, Math.round((kcal * 0.28) / 9)));
  const carb = Math.max(60, Math.round((kcal - pro * 4 - fat * 9) / 4));
  return { pro, carb, fat, label: "UK loss (1.6g/kg P)" };
}

function calcGoalPace(currKg, targetKg, targetDateStr, dailyDeficit) {
  if (!targetDateStr) return null;
  const diff = Number(currKg) - Number(targetKg);
  if (diff <= 0) return { text: "At or below goal weight — ready for maintenance.", warn: false };
  const now = new Date(todayISO() + "T12:00:00");
  const end = new Date(targetDateStr + "T12:00:00");
  const days = Math.round((end - now) / 86400000);
  if (days <= 0) return { text: "Target date is in the past — pick a future date.", warn: true };
  const weeks = Math.max(1, days / 7);
  const kgPerWeek = diff / weeks;
  const plannedPerWeek = Math.max(0, (Number(dailyDeficit) || 0) * 7 / 7700);
  const warn = kgPerWeek > 0.9;
  const paceStr = `~${kgPerWeek.toFixed(2)} kg/wk needed (${Math.round(days)} days left)`;
  if (warn) {
    return { text: `${paceStr} — aggressive pace, consider pushing date out.`, warn: true };
  }
  return {
    text: `${paceStr} · current deficit ≈ ${plannedPerWeek.toFixed(2)} kg/wk.`,
    warn: false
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

const manualTitle = manualModal.querySelector("h3");
const saveManualBtn = document.getElementById("save-manual-btn");

function resetManualModal() {
  editingMealId = null;
  if (manualTitle) manualTitle.textContent = "Add Manual Entry";
  if (saveManualBtn) saveManualBtn.textContent = "Save Meal";
  ["man-name", "man-cal", "man-pro", "man-carb", "man-fat"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const si = document.getElementById("food-search-input");
  const sr = document.getElementById("search-results");
  const ss = document.getElementById("search-status");
  if (si) si.value = "";
  if (sr) sr.innerHTML = "";
  if (ss) ss.textContent = "";
}

function openEditMeal(meal) {
  editingMealId = meal.id;
  if (manualTitle) manualTitle.textContent = "Edit Meal";
  if (saveManualBtn) saveManualBtn.textContent = "Update Meal";
  document.getElementById("man-name").value = meal.meal_name || "";
  document.getElementById("man-cal").value = Math.round(meal.total_calories || 0);
  document.getElementById("man-pro").value = Math.round((meal.protein_g || 0) * 10) / 10;
  document.getElementById("man-carb").value = Math.round((meal.carbs_g || 0) * 10) / 10;
  document.getElementById("man-fat").value = Math.round((meal.fat_g || 0) * 10) / 10;
  const sr = document.getElementById("search-results");
  const ss = document.getElementById("search-status");
  if (sr) sr.innerHTML = "";
  if (ss) ss.textContent = "Edit values below, or search above to replace.";
  openModal(manualModal);
}

function openModal(el) { el.classList.add("open"); }
function closeModal(el) { el.classList.remove("open"); }

document.getElementById("open-profile-btn").addEventListener("click", () => { syncProfileForm(); openModal(profileModal); });
document.getElementById("close-profile-btn").addEventListener("click", () => closeModal(profileModal));
document.getElementById("open-manual-btn").addEventListener("click", () => { resetManualModal(); openModal(manualModal); });
document.getElementById("close-manual-btn").addEventListener("click", () => { resetManualModal(); closeModal(manualModal); });
document.getElementById("close-photo-btn").addEventListener("click", () => closeModal(photoModal));

[photoModal, manualModal, profileModal].forEach((m) => {
  m.addEventListener("click", (e) => {
    if (e.target === m) {
      if (m === manualModal) resetManualModal();
      closeModal(m);
    }
  });
});

document.querySelectorAll("#idea-chips .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    activeSlot = chip.dataset.slot;
    document.querySelectorAll("#idea-chips .chip").forEach((c) => c.classList.toggle("active", c === chip));
    renderIdeas();
  });
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

function shiftDate(days) {
  const d = new Date(selectedDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  selectedDate = d.toISOString().slice(0, 10);
  render();
  syncRideCalories(selectedDate);
}

document.getElementById("prev-day").addEventListener("click", () => shiftDate(-1));
document.getElementById("next-day").addEventListener("click", () => shiftDate(1));
logDateInput.addEventListener("change", (e) => {
  if (e.target.value) {
    selectedDate = e.target.value;
    render();
    syncRideCalories(selectedDate);
  }
});

profileSelect.addEventListener("change", (e) => {
  state.activeProfile = e.target.value;
  saveState();
  syncProfileForm();
  render();
  syncRideCalories(selectedDate);
});

function updatePacePreview() {
  const el = document.getElementById("pace-preview");
  if (!el) return;
  const curr = document.getElementById("prof-weight").value;
  const targ = document.getElementById("prof-target-weight").value;
  const tDate = document.getElementById("prof-target-date").value;
  const def = document.getElementById("prof-deficit").value;
  const pace = calcGoalPace(curr, targ, tDate, def);
  if (!pace) {
    el.style.display = "none";
    return;
  }
  el.style.display = "block";
  el.textContent = pace.text;
  el.className = pace.warn ? "pace-note warn" : "pace-note";
}

["prof-weight", "prof-target-weight", "prof-target-date", "prof-deficit"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", updatePacePreview);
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
  document.getElementById("prof-target-weight").value = p.targetWeightKg || "";
  document.getElementById("prof-target-date").value = p.targetDate || "";
  document.getElementById("prof-activity").value = String(p.activity || 1.55);
  document.getElementById("prof-deficit").value = String(p.deficit ?? 500);
  document.getElementById("prof-macro-style").value = p.macroStyle || "uk_loss";
  document.getElementById("prof-override").value = p.overrideKcal || "";
  updatePacePreview();
}

document.getElementById("save-profile-btn").addEventListener("click", () => {
  const id = state.activeProfile;
  const p = state.profiles[id];
  p.name = document.getElementById("prof-name").value.trim() || id;
  p.age = Number(document.getElementById("prof-age").value) || 35;
  p.sex = document.getElementById("prof-sex").value;
  p.heightCm = Number(document.getElementById("prof-height").value) || 170;
  p.weightKg = Number(document.getElementById("prof-weight").value) || 70;
  p.targetWeightKg = Number(document.getElementById("prof-target-weight").value) || p.weightKg;
  p.targetDate = document.getElementById("prof-target-date").value || "";
  p.activity = Number(document.getElementById("prof-activity").value) || 1.55;
  p.deficit = Number(document.getElementById("prof-deficit").value) || 0;
  p.macroStyle = document.getElementById("prof-macro-style").value || "uk_loss";
  const ov = Number(document.getElementById("prof-override").value);
  p.overrideKcal = ov > 0 ? ov : null;

  const list = state.weights[id] || [];
  const filtered = list.filter((w) => w.date !== selectedDate);
  filtered.push({ date: selectedDate, kg: p.weightKg });
  filtered.sort((a, b) => a.date.localeCompare(b.date));
  state.weights[id] = filtered.slice(-60);

  saveState();
  pushWeightToIntervals(selectedDate, p.weightKg);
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
    reader.onload
