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

const PERSON_3_DEFAULTS = {
  name: "Eva",
  age: 20,
  sex: "female",
  heightCm: 165,
  weightKg: 60,
  targetWeightKg: 60,
  targetDate: "",
  activity: 1.55,
  deficit: 0,
  macroStyle: "balanced",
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

function getIntervalsUrl(workout) {
  if (workout && workout.intervalsUrl) return workout.intervalsUrl;
  if (workout && workout.url) return workout.url;
  if (workout && workout.id) return `https://intervals.icu/activities/${encodeURIComponent(workout.id)}`;
  return "https://intervals.icu/";
}

function defaultState() {
  const qProf = new URLSearchParams(window.location.search).get("profile");
  const initialProfile = (qProf === "user_b" || qProf === "user_c") ? qProf : "user_a";

  return {
    activeProfile: initialProfile,
    profiles: {
      user_a: {
        name: "Simon", age: 51, sex: "male", heightCm: 178,
        weightKg: 83, targetWeightKg: 73, targetDate: "", activity: 1.55,
        deficit: 500, macroStyle: "uk_loss", overrideKcal: null
      },
      user_b: { ...PERSON_2_DEFAULTS },
      user_c: { ...PERSON_3_DEFAULTS }
    },
    weights: { user_a: [], user_b: [], user_c: [] },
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
let lastWorkoutByProfile = { user_a: null, user_b: null, user_c: null };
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
    const activeProfile = (queryProfile === "user_a" || queryProfile === "user_b" || queryProfile === "user_c")
      ? queryProfile
      : (raw.activeProfile || base.activeProfile);
    return {
      ...base,
      ...raw,
      activeProfile,
      profiles: {
        user_a: { ...base.profiles.user_a, ...(raw.profiles?.user_a || {}) },
        user_b: { ...base.profiles.user_b, ...(raw.profiles?.user_b || {}) },
        user_c: { ...base.profiles.user_c, ...(raw.profiles?.user_c || {}) }
      },
      weights: {
        user_a: raw.weights?.user_a || [],
        user_b: raw.weights?.user_b || [],
        user_c: raw.weights?.user_c || []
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
const portionModal = document.getElementById("portion-modal");
let portionMealId = null;
let portionBase = null;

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
document.getElementById("close-portion-btn")?.addEventListener("click", () => closeModal(portionModal));

[photoModal, manualModal, profileModal, portionModal].forEach((m) => {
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
  if (profileSelect.options[2]) {
    profileSelect.options[2].textContent = state.profiles.user_c.name || "Person 3";
  }
  profileSelect.value = state.activeProfile;
  const activeLabel = document.getElementById("active-profile-label");
  const fallbackName = state.activeProfile === "user_c" ? "Eva" : (state.activeProfile === "user_b" ? "Nikki" : "Simon");
  if (activeLabel) activeLabel.textContent = p.name || fallbackName;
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
      body: JSON.stringify({
        imageBase64: compressedBase64,
        mimeType: "image/jpeg",
        note
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }

    const item = Array.isArray(data) ? data[0] : data;
    addMealEntry({
      meal_name: item.meal_name || item.name || "Scanned meal",
      total_calories: item.total_calories ?? item.calories ?? 0,
      protein_g: item.protein_g ?? item.protein ?? 0,
      carbs_g: item.carbs_g ?? item.carbs ?? 0,
      fat_g: item.fat_g ?? item.fat ?? 0,
      note
    });

    document.getElementById("meal-note").value = "";
    preview.style.display = "none";
    compressedBase64 = null;
    statusEl.textContent = "";
    closeModal(photoModal);
  } catch (err) {
    console.error(err);
    statusEl.textContent = `AI error: ${err?.message || "request failed"}`;
    analyzeBtn.disabled = false;
  }
});

// ---------------------------------------------------------
// MANUAL FOOD SEARCH: Open Food Facts (UK) + Gemini AI Text
// ---------------------------------------------------------
const searchInput = document.getElementById("food-search-input");
const searchStatus = document.getElementById("search-status");
const searchResults = document.getElementById("search-results");

function fillManualForm(item) {
  document.getElementById("man-name").value = item.meal_name || "";
  document.getElementById("man-cal").value = Math.round(item.total_calories || 0);
  document.getElementById("man-pro").value = Math.round((item.protein_g || 0) * 10) / 10;
  document.getElementById("man-carb").value = Math.round((item.carbs_g || 0) * 10) / 10;
  document.getElementById("man-fat").value = Math.round((item.fat_g || 0) * 10) / 10;
  if (searchResults) searchResults.innerHTML = "";
  if (searchStatus) searchStatus.textContent = "Filled — tweak portion if needed, then Save.";
}

document.getElementById("search-db-btn")?.addEventListener("click", async () => {
  const q = searchInput?.value.trim();
  if (!q) return;
  searchStatus.textContent = "Searching Open Food Facts (UK)...";
  searchResults.innerHTML = "";

  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=6&fields=product_name,brands,serving_size,nutriments`;
    const res = await fetch(url);
    const data = await res.json();
    const products = (data.products || []).filter((p) => p.product_name && p.nutriments);

    if (!products.length) {
      searchStatus.textContent = "No packaged matches — try Ask AI instead.";
      return;
    }

    searchStatus.textContent = "Tap a match (values shown per serving or 100g):";
    products.forEach((p) => {
      const n = p.nutriments;
      const hasServing = n["energy-kcal_serving"] != null;
      const cal = hasServing ? n["energy-kcal_serving"] : (n["energy-kcal_100g"] || 0);
      const pro = hasServing ? n.proteins_serving : (n.proteins_100g || 0);
      const carb = hasServing ? n.carbohydrates_serving : (n.carbohydrates_100g || 0);
      const fat = hasServing ? n.fat_serving : (n.fat_100g || 0);
      const basis = hasServing ? (p.serving_size || "serving") : "100g";
      const label = p.brands ? `${p.product_name} (${p.brands.split(",")[0]})` : p.product_name;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn secondary small";
      btn.style.cssText = "text-align:left; width:100%; justify-content:space-between; display:flex; padding:8px 10px;";
      btn.innerHTML = `<span>${label} · ${basis}</span><span>${Math.round(cal)} kcal</span>`;
      btn.addEventListener("click", () => {
        fillManualForm({
          meal_name: `${label} (${basis})`,
          total_calories: cal,
          protein_g: pro,
          carbs_g: carb,
          fat_g: fat,
        });
      });
      searchResults.appendChild(btn);
    });
  } catch {
    searchStatus.textContent = "Search failed — try Ask AI instead.";
  }
});

document.getElementById("search-ai-btn")?.addEventListener("click", async () => {
  const q = searchInput?.value.trim();
  if (!q) return;
  searchStatus.textContent = "Asking AI...";
  searchResults.innerHTML = "";

  try {
    const res = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const item = Array.isArray(data) ? data[0] : data;
    fillManualForm(item);
  } catch (err) {
    searchStatus.textContent = `AI lookup failed: ${err?.message || "check Worker deployment"}`;
  }
});

saveManualBtn.addEventListener("click", () => {
  const payload = {
    meal_name: document.getElementById("man-name").value.trim() || "Manual entry",
    total_calories: Number(document.getElementById("man-cal").value) || 0,
    protein_g: Number(document.getElementById("man-pro").value) || 0,
    carbs_g: Number(document.getElementById("man-carb").value) || 0,
    fat_g: Number(document.getElementById("man-fat").value) || 0
  };

  if (editingMealId) {
    const target = state.meals.find((m) => m.id === editingMealId);
    if (target) {
      Object.assign(target, payload);
      saveState();
      render();
    }
  } else {
    addMealEntry(payload);
  }

  resetManualModal();
  closeModal(manualModal);
});

document.getElementById("add-water-btn").addEventListener("click", () => {
  const key = `${state.activeProfile}:${selectedDate}`;
  state.water[key] = (state.water[key] || 0) + 1;
  saveState();
  render();
});

function renderWeeklyProgress(profile, baseTarget) {
  const weightWrap = document.getElementById("weight-chart-wrap");
  const kcalWrap = document.getElementById("kcal-chart-wrap");
  const banner = document.getElementById("encouragement-banner");
  const streakPill = document.getElementById("streak-pill");
  const badgeRow = document.getElementById("badge-row");
  if (!weightWrap || !kcalWrap || !banner) return;

  const firstName = (profile.name || "").trim().split(" ")[0] || "there";

  // Build last 7 dates ending on selectedDate
  const days = [];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    days.push({ iso, label: dayNames[d.getDay()], isToday: i === 0 });
  }

  // 1. Calorie adherence bars + streak calculation
  let daysLogged = 0;
  let daysOnTrack = 0;
  const dayStatuses = [];
  kcalWrap.innerHTML = "";

  days.forEach((day) => {
    const total = state.meals
      .filter((m) => m.profile === state.activeProfile && m.date === day.iso)
      .reduce((acc, m) => acc + (Number(m.total_calories) || 0), 0);
    const bonus = rideCaloriesByDate[rideKey(state.activeProfile, day.iso)] || 0;
    const dayTarget = baseTarget + bonus;
    const pct = total > 0 ? Math.min(100, Math.round((total / dayTarget) * 100)) : 0;
    const onTrack = total > 0 && total <= dayTarget + 100;

    if (total > 0) {
      daysLogged++;
      if (onTrack) daysOnTrack++;
    }
    dayStatuses.push({ total, onTrack });

    const col = document.createElement("div");
    col.className = "kcal-col";
    const starHtml = onTrack ? `<div class="kcal-star" title="On target!">🌟</div>` : `<div class="kcal-star"></div>`;
    const fillClass = total === 0 ? "" : (onTrack ? "on-track" : "over");
    col.innerHTML = `
      ${starHtml}
      <div class="kcal-track ${total > 0 ? "logged" : ""}" title="${Math.round(total)} / ${dayTarget} kcal">
        <div class="kcal-fill ${fillClass}" style="height:${pct}%;"></div>
      </div>
      <div class="kcal-day ${day.isToday ? "today" : ""}">${day.label}</div>
    `;
    kcalWrap.appendChild(col);
  });

  // Compute current consecutive streak ending on selectedDate
  let streak = 0;
  for (let i = dayStatuses.length - 1; i >= 0; i--) {
    if (dayStatuses[i].onTrack) streak++;
    else break;
  }

  if (streakPill) {
    streakPill.textContent = `🔥 ${streak}-DAY STREAK`;
    streakPill.style.opacity = streak > 0 ? "1" : "0.55";
  }

  // 2. Weight trend SVG (or unlocking teaser card)
  const wList = (state.weights[state.activeProfile] || []).slice(-7);
  if (wList.length < 2) {
    const needed = Math.max(1, 2 - wList.length);
    weightWrap.innerHTML = `
      <div class="weight-unlock-box">
        <div style="flex:1; min-width:0;">
          <div class="weight-unlock-title">📈 Weight Trend Unlocking... ⚖️</div>
          <div class="muted" style="font-size:12px;">Log ${needed} more weigh-in${needed > 1 ? "s" : ""} in Profile to draw your downward curve! ✨</div>
        </div>
        <svg viewBox="0 0 90 36" style="width:90px; height:36px; flex-shrink:0; opacity:0.85;">
          <path d="M4 8 Q 22 22, 40 16 T 82 26" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="4 3" stroke-linecap="round"/>
          <circle cx="4" cy="8" r="2.5" fill="#38bdf8"/>
          <circle cx="40" cy="16" r="2.5" fill="#38bdf8"/>
          <circle cx="82" cy="26" r="3" fill="#34d399"/>
        </svg>
      </div>
    `;
  } else {
    const minKg = Math.min(...wList.map((w) => w.kg)) - 0.5;
    const maxKg = Math.max(...wList.map((w) => w.kg)) + 0.5;
    const range = Math.max(0.5, maxKg - minKg);
    const W = 320, H = 74, padX = 18, padY = 14;
    const pts = wList.map((w, idx) => {
      const x = padX + (idx / (wList.length - 1)) * (W - padX * 2);
      const y = padY + (1 - (w.kg - minKg) / range) * (H - padY * 2);
      return { x, y, kg: w.kg, date: w.date.slice(5) };
    });
    const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const dots = pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#34d399" />`).join("");
    const labels = pts.map((p, idx) => {
      if (idx === 0 || idx === pts.length - 1) {
        return `<text x="${p.x.toFixed(1)}" y="${H - 2}" font-size="9" fill="#93a1b8" text-anchor="middle">${p.kg.toFixed(1)}kg</text>`;
      }
      return "";
    }).join("");

    weightWrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:74px; display:block;">
        <polyline fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${polyline}" />
        ${dots}
        ${labels}
      </svg>
    `;
  }

  // 3. Vibrant encouragement banner
  if (wList.length >= 2) {
    const delta = wList[wList.length - 1].kg - wList[0].kg;
    if (delta <= -0.3) {
      banner.innerHTML = `<strong>✨ Down ${Math.abs(delta).toFixed(1)} kg, ${firstName}! 🚀</strong>Steady progress toward your goal — keep the streak rolling.`;
    } else if (Math.abs(delta) < 0.3) {
      banner.innerHTML = `<strong>💪 Holding steady (${delta >= 0 ? "+" : ""}${delta.toFixed(1)} kg)</strong>Often just water or salt. ${daysOnTrack}/${daysLogged || 1} logged days on target!`;
    } else {
      banner.innerHTML = `<strong>🌱 Stay the course, ${firstName}</strong>Up ${delta.toFixed(1)} kg recently — normal daily swings happen. Focus on the next meal!`;
    }
  } else if (daysLogged > 0 && daysOnTrack > 0) {
    banner.innerHTML = `<strong>✨ ${daysOnTrack}/${daysLogged} day${daysLogged > 1 ? "s" : ""} on target! You're crushing it, ${firstName}! 🚀</strong>Consistency beats perfection!`;
  } else if (daysLogged > 0) {
    banner.innerHTML = `<strong>👍 Logged ${daysLogged} day${daysLogged > 1 ? "s" : ""} this week</strong>Tracking is half the battle — tomorrow is a fresh bar!`;
  } else {
    banner.innerHTML = `<strong>✨ Ready to roll, ${firstName}?</strong>Log a meal or weigh-in to start your 7-day trend.`;
  }

  // 4. Achievement badge pills
  if (badgeRow) {
    const pills = [];
    if (daysOnTrack > 0) {
      pills.push(`<span class="badge-pill gold">★ Consistency Star</span>`);
    }
    if (streak > 0) {
      pills.push(`<span class="badge-pill amber">⚡ Streak Active</span>`);
    }
    if (daysLogged >= 5) {
      pills.push(`<span class="badge-pill gold">🏆 5+ Days Logged</span>`);
    }
    if (!pills.length) {
      pills.push(`<span class="badge-pill">☆ Log today to earn your first badge</span>`);
    }
    badgeRow.innerHTML = pills.join("");
  }
}

function renderIdeas(remKcal = 2000) {
  const list = document.getElementById("idea-list");
  const ideas = UK_MEAL_IDEAS[activeSlot] || [];
  list.innerHTML = "";
  ideas.forEach((idea) => {
    const fits = remKcal <= 0 || idea.cal <= remKcal;
    const div = document.createElement("div");
    div.className = "idea-card";
    const ytQuery = encodeURIComponent(`${idea.name} healthy high protein recipe UK`);
    div.innerHTML = `
      <div style="flex:1; min-width:0;">
        <div class="idea-title">${idea.name}</div>
        <div class="idea-meta">${idea.cal} kcal · ${idea.pro}g P · ${idea.carb}g C · ${idea.fat}g F${fits ? "" : " · over left"}</div>
      </div>
      <div class="idea-actions">
        <a class="yt-pill" href="https://www.youtube.com/results?search_query=${ytQuery}" target="_blank" rel="noopener noreferrer" aria-label="Watch recipe video for ${idea.name}">🎥 Video</a>
        <button class="btn secondary small" type="button">+ Log</button>
      </div>
    `;
    div.querySelector("button").addEventListener("click", () => {
      addMealEntry({
        meal_name: idea.name,
        total_calories: idea.cal,
        protein_g: idea.pro,
        carbs_g: idea.carb,
        fat_g: idea.fat,
        note: idea.note
      });
    });
    list.appendChild(div);
  });
}

function renderReminderBanner(dayMealsCount) {
  const banner = document.getElementById("reminder-banner");
  const textEl = document.getElementById("reminder-text");
  if (!banner || !textEl) return;

  const isToday = selectedDate === todayISO();
  const dismissKey = `snaplog_rem_dismissed_${state.activeProfile}_${selectedDate}`;
  let dismissed = false;
  try { dismissed = sessionStorage.getItem(dismissKey) === "1"; } catch {}

  if (!isToday || dayMealsCount > 0 || dismissed) {
    banner.classList.remove("show");
    return;
  }

  const hour = new Date().getHours();
  if (hour < 11) {
    textEl.textContent = "Good morning — nothing logged yet today. Snap your breakfast when you're ready.";
  } else if (hour < 17) {
    textEl.textContent = "Quick check-in: no meals logged yet today. A quick photo or manual entry keeps your trend accurate.";
  } else {
    textEl.textContent = "Quiet day in SnapLog — log dinner or a quick estimate so your weekly chart stays on track.";
  }
  banner.classList.add("show");
}

document.getElementById("dismiss-reminder-btn")?.addEventListener("click", () => {
  const dismissKey = `snaplog_rem_dismissed_${state.activeProfile}_${selectedDate}`;
  try { sessionStorage.setItem(dismissKey, "1"); } catch {}
  document.getElementById("reminder-banner")?.classList.remove("show");
});

document.getElementById("reminder-manual-btn")?.addEventListener("click", () => {
  resetManualModal();
  openModal(manualModal);
});

function switchMainTab(tab) {
  const diaryBtn = document.getElementById("tab-btn-diary");
  const exBtn = document.getElementById("tab-btn-exercise");
  const diaryPanel = document.getElementById("tab-panel-diary");
  const exPanel = document.getElementById("tab-panel-exercise");
  if (!diaryBtn || !exBtn || !diaryPanel || !exPanel) return;

  const isEx = tab === "exercise";
  diaryBtn.classList.toggle("active", !isEx);
  diaryBtn.setAttribute("aria-selected", String(!isEx));
  exBtn.classList.toggle("active", isEx);
  exBtn.setAttribute("aria-selected", String(isEx));
  diaryPanel.classList.toggle("active", !isEx);
  exPanel.classList.toggle("active", isEx);
}

document.getElementById("tab-btn-diary")?.addEventListener("click", () => switchMainTab("diary"));
document.getElementById("tab-btn-exercise")?.addEventListener("click", () => switchMainTab("exercise"));

function renderExerciseBox(date, baseTarget) {
  const box = document.getElementById("workout-list-box");
  const badge = document.getElementById("tab-ex-badge");
  if (!box) return;

  const profile = state.activeProfile;
  const key = rideKey(profile, date);
  const bonus = Number(rideCaloriesByDate[key]) || 0;
  const lastWorkout = lastWorkoutByProfile[profile] || null;
  const list = workoutsByDate[key] || (lastWorkout && lastWorkout.date === date ? [lastWorkout] : []);
  const adjustedTarget = baseTarget + bonus;

  if (badge) {
    if (bonus > 0) {
      badge.textContent = `+${bonus}`;
      badge.style.display = "inline-block";
    } else {
      badge.style.display = "none";
      badge.textContent = "";
    }
  }

  if (bonus > 0 || list.length > 0) {
    box.className = "exercise-card-box";
    const itemsHtml = list.length
      ? list.map((w) => {
          const url = getIntervalsUrl(w);
          return `
            <a class="exercise-item exercise-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Open ${w.name || "Workout"} in Intervals.icu">
              <span><strong>${w.name || "Workout"}</strong>${w.minutes ? ` · ${w.minutes} min` : ""} <span style="opacity:0.65; font-size:12px;">↗</span></span>
              <span style="color:#6ee7b7; font-weight:700;">+${w.kcal || bonus} kcal</span>
            </a>
          `;
        }).join("")
      : `<a class="exercise-item exercise-link" href="https://intervals.icu/" target="_blank" rel="noopener noreferrer"><span>Synced workout <span style="opacity:0.65; font-size:12px;">↗</span></span><span style="color:#6ee7b7; font-weight:700;">+${bonus} kcal</span></a>`;

    box.innerHTML = `
      <div class="exercise-header">
        <span>🚴 Exercise Today</span>
        <span class="exercise-badge">+${bonus} kcal added</span>
      </div>
      ${itemsHtml}
      <div class="muted" style="font-size:12.5px; margin-top:6px;">
        Target adjusted: <strong>${baseTarget}</strong> → <strong style="color:#f3f6fb;">${adjustedTarget} kcal</strong>
      </div>
    `;
  } else {
    box.className = "exercise-card-box none";
    const lastText = lastWorkout
      ? `<a href="${getIntervalsUrl(lastWorkout)}" target="_blank" rel="noopener noreferrer" style="color:var(--muted); text-decoration:none;">Last workout: ${lastWorkout.name} (${lastWorkout.date}) · ${lastWorkout.minutes} min · ${lastWorkout.kcal} kcal ↗</a>`
      : "No recent workouts found on Intervals.icu.";
    box.innerHTML = `
      <div class="exercise-header">
        <span>🚴 Exercise Today</span>
        <span class="exercise-badge muted-badge">No adjustment</span>
      </div>
      <div class="muted" style="font-size:13px;">No exercise logged on this date — using base target (${baseTarget} kcal).</div>
      <div class="muted" style="font-size:12px; margin-top:4px;">${lastText}</div>
    `;
  }
}


function getScaledMealValues(base, mult) {
  const m = Math.max(0.05, Number(mult) || 1);
  return {
    total_calories: Math.round((Number(base.total_calories) || 0) * m),
    protein_g: Math.round((Number(base.protein_g) || 0) * m * 10) / 10,
    carbs_g: Math.round((Number(base.carbs_g) || 0) * m * 10) / 10,
    fat_g: Math.round((Number(base.fat_g) || 0) * m * 10) / 10
  };
}

function stripPortionSuffix(name) {
  return String(name || "Meal").replace(/\s*\(\d+(?:\.\d+)?×\)\s*$/, "").trim() || "Meal";
}

function updatePortionPreview() {
  if (!portionBase) return;
  const input = document.getElementById("portion-mult-input");
  const slider = document.getElementById("portion-mult-slider");
  const mult = Math.max(0.05, Number(input?.value) || 1);
  if (slider) slider.value = String(Math.min(3, Math.max(0.25, mult)));

  const scaled = getScaledMealValues(portionBase, mult);
  const delta = scaled.total_calories - Math.round(Number(portionBase.total_calories) || 0);

  document.getElementById("portion-preview-cal").textContent = `${scaled.total_calories} kcal`;
  document.getElementById("portion-preview-macros").textContent =
    `${scaled.protein_g}g P · ${scaled.carbs_g}g C · ${scaled.fat_g}g F`;

  const deltaEl = document.getElementById("portion-delta-pill");
  if (deltaEl) {
    deltaEl.textContent = `${delta >= 0 ? "+" : ""}${delta} kcal`;
    deltaEl.style.color = delta > 0 ? "#fcd34d" : (delta < 0 ? "#6ee7b7" : "var(--text)");
  }

  document.querySelectorAll("#portion-presets .portion-preset").forEach((btn) => {
    const presetMult = Number(btn.dataset.mult);
    btn.classList.toggle("active", Math.abs(presetMult - mult) < 0.001);
  });
}

function openPortionModal(meal) {
  portionMealId = meal.id;
  portionBase = {
    meal_name: meal.meal_name || "Meal",
    total_calories: Number(meal.total_calories) || 0,
    protein_g: Number(meal.protein_g) || 0,
    carbs_g: Number(meal.carbs_g) || 0,
    fat_g: Number(meal.fat_g) || 0,
    note: meal.note || ""
  };
  document.getElementById("portion-meal-name").textContent = portionBase.meal_name;
  document.getElementById("portion-base-meta").textContent =
    `Base: ${Math.round(portionBase.total_calories)} kcal · ${portionBase.protein_g}g P · ${portionBase.carbs_g}g C · ${portionBase.fat_g}g F`;
  document.getElementById("portion-mult-input").value = "1";
  document.getElementById("portion-mult-slider").value = "1";
  updatePortionPreview();
  openModal(portionModal);
}

document.querySelectorAll("#portion-presets .portion-preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("portion-mult-input").value = btn.dataset.mult;
    updatePortionPreview();
  });
});

document.getElementById("portion-mult-input")?.addEventListener("input", updatePortionPreview);
document.getElementById("portion-mult-slider")?.addEventListener("input", (e) => {
  document.getElementById("portion-mult-input").value = e.target.value;
  updatePortionPreview();
});

document.getElementById("portion-update-btn")?.addEventListener("click", () => {
  if (!portionMealId || !portionBase) return;
  const mult = Math.max(0.05, Number(document.getElementById("portion-mult-input")?.value) || 1);
  const scaled = getScaledMealValues(portionBase, mult);
  const target = state.meals.find((m) => m.id === portionMealId);
  if (target) {
    const cleanName = stripPortionSuffix(target.meal_name);
    target.meal_name = Math.abs(mult - 1) < 0.001 ? cleanName : `${cleanName} (${mult}×)`;
    target.total_calories = scaled.total_calories;
    target.protein_g = scaled.protein_g;
    target.carbs_g = scaled.carbs_g;
    target.fat_g = scaled.fat_g;
    saveState();
    render();
  }
  closeModal(portionModal);
});

document.getElementById("portion-save-copy-btn")?.addEventListener("click", () => {
  if (!portionBase) return;
  const mult = Math.max(0.05, Number(document.getElementById("portion-mult-input")?.value) || 1);
  const scaled = getScaledMealValues(portionBase, mult);
  const cleanName = stripPortionSuffix(portionBase.meal_name);
  addMealEntry({
    meal_name: Math.abs(mult - 1) < 0.001 ? cleanName : `${cleanName} (${mult}×)`,
    ...scaled,
    note: portionBase.note || ""
  });
  closeModal(portionModal);
});

function render() {
  logDateInput.value = selectedDate;
  const profile = state.profiles[state.activeProfile];
  const baseTarget = calcTargetKcal(profile);
  const rideBonus = rideCaloriesByDate[rideKey(state.activeProfile, selectedDate)] || 0;
  const targetKcal = baseTarget + rideBonus;
  const macroTargets = calcMacroTargets(targetKcal, profile);

  const dayMeals = state.meals.filter((m) => m.profile === state.activeProfile && m.date === selectedDate);
  let cal = 0, pro = 0, carb = 0, fat = 0;

  const list = document.getElementById("meal-list");
  list.innerHTML = dayMeals.length
    ? ""
    : `<div class="empty-state">No meals logged yet.<br>Tap <strong>Snap Meal</strong> below or <strong>+ Log</strong> on a UK idea.</div>`;

  dayMeals.forEach((m) => {
    cal += m.total_calories; pro += m.protein_g; carb += m.carbs_g; fat += m.fat_g;
    const div = document.createElement("div");
    div.className = "meal-item";
    div.innerHTML = `
      <div style="flex:1; min-width:0;">
        <div class="meal-title">${m.meal_name}</div>
        <div class="meal-macros">
          <span>${m.time}</span>
          <span class="macro-pill"><span class="dot" style="background:var(--pro);"></span>${m.protein_g}g P</span>
          <span class="macro-pill"><span class="dot" style="background:var(--carb);"></span>${m.carbs_g}g C</span>
          <span class="macro-pill"><span class="dot" style="background:var(--fat);"></span>${m.fat_g}g F</span>
        </div>
        <div class="row" style="gap:6px; margin-top:6px; flex-wrap:wrap;">
          <button class="btn secondary small" type="button" data-edit="${m.id}">Edit</button>
          <button class="btn secondary small" type="button" data-portion="${m.id}">Portion</button>
          <button class="btn secondary small" type="button" data-scale="0.5" data-id="${m.id}">+½</button>
          <button class="btn secondary small" type="button" data-scale="1" data-id="${m.id}">+1× Again</button>
          <button class="btn secondary small" type="button" data-scale="1.5" data-id="${m.id}">+1½</button>
        </div>
      </div>
      <div class="row">
        <span class="cal-pill">${Math.round(m.total_calories)} kcal</span>
        <button class="del-btn" data-del="${m.id}" aria-label="Delete">×</button>
      </div>
    `;
    list.appendChild(div);
  });

  list.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = state.meals.find((m) => m.id === btn.dataset.edit);
      if (target) openEditMeal(target);
    });
  });

  list.querySelectorAll("[data-portion]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = state.meals.find((m) => m.id === btn.dataset.portion);
      if (target) openPortionModal(target);
    });
  });

  list.querySelectorAll("[data-scale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const orig = state.meals.find((m) => m.id === btn.dataset.id);
      if (!orig) return;
      const mult = Number(btn.dataset.scale);
      const label = mult === 1 ? orig.meal_name : `${orig.meal_name} (${mult}×)`;
      addMealEntry({
        meal_name: label,
        total_calories: Math.round(orig.total_calories * mult),
        protein_g: Math.round(orig.protein_g * mult * 10) / 10,
        carbs_g: Math.round(orig.carbs_g * mult * 10) / 10,
        fat_g: Math.round(orig.fat_g * mult * 10) / 10,
        note: orig.note || ""
      });
    });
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

  document.getElementById("target-pro").textContent = `/ ${macroTargets.pro}g`;
  document.getElementById("target-carb").textContent = `/ ${macroTargets.carb}g`;
  document.getElementById("target-fat").textContent = `/ ${macroTargets.fat}g`;

  const MACRO_CIRC = 2 * Math.PI * 32; // 201.06
  const setMacroRing = (id, val, target, baseColor) => {
    const el = document.getElementById(id);
    if (!el) return;
    const pct = Math.min(1, target > 0 ? val / target : 0);
    el.style.strokeDashoffset = String(MACRO_CIRC * (1 - pct));
    el.style.stroke = val > target ? "#ef4444" : baseColor;
  };
  setMacroRing("ring-pro", pro, macroTargets.pro, "var(--pro)");
  setMacroRing("ring-carb", carb, macroTargets.carb, "var(--carb)");
  setMacroRing("ring-fat", fat, macroTargets.fat, "var(--fat)");

  const currKg = Number(profile.weightKg) || 0;
  const targKg = Number(profile.targetWeightKg) || currKg;
  const diffKg = Math.max(0, currKg - targKg).toFixed(1);
  document.getElementById("weight-summary").textContent =
    `Now ${currKg.toFixed(1)}kg · Goal ${targKg.toFixed(1)}kg (${diffKg > 0 ? `-${diffKg}kg` : "at goal"})`;
  document.getElementById("macro-note").textContent = macroTargets.label;

  const paceEl = document.getElementById("goal-pace-summary");
  if (paceEl) {
    const pace = calcGoalPace(currKg, targKg, profile.targetDate, profile.deficit);
    paceEl.textContent = pace ? pace.text : "";
  }

  const wKey = `${state.activeProfile}:${selectedDate}`;
  const ml = (state.water[wKey] || 0) * 250;
  document.getElementById("water-count").textContent = `${ml} / ${WATER_GOAL_ML}ml`;
  document.getElementById("water-fill").style.width = `${Math.min(100, Math.round((ml / WATER_GOAL_ML) * 100))}%`;

  const wList = state.weights[state.activeProfile] || [];
  document.getElementById("weight-history").textContent = wList.length
    ? "Recent weights: " + wList.slice(-5).map((w) => `${w.date.slice(5)} ${w.kg}kg`).join(" · ")
    : "No weight entries yet.";

  const lwEl = document.getElementById("last-workout");
  const lastWorkout = lastWorkoutByProfile[state.activeProfile] || null;
  if (lwEl) {
    if (lastWorkout) {
      lwEl.innerHTML = `<a href="${getIntervalsUrl(lastWorkout)}" target="_blank" rel="noopener noreferrer" style="color:inherit; text-decoration:none;">Last workout: ${lastWorkout.name} (${lastWorkout.date}) · ${lastWorkout.minutes} min · ${lastWorkout.kcal} kcal ↗</a>`;
    } else {
      lwEl.textContent = "Last workout: none in the last 14 days";
    }
  }

  try {
    renderWeeklyProgress(profile, baseTarget);
  } catch (err) {
    console.error("Weekly progress render error:", err);
  }
  renderExerciseBox(selectedDate, baseTarget);
  renderReminderBanner(dayMeals.length);
  document.getElementById("idea-fit").textContent = rem >= 0 ? `${rem} kcal left` : "Over target";
  renderIdeas(rem);
}

syncProfileForm();
render();
syncRideCalories(selectedDate);
