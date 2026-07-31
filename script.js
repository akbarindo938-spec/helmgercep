import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  getDatabase,
  ref,
  onValue,
  get,
  set
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-database.js";

// =====================================================
// FIREBASE CONFIG
// =====================================================
const firebaseConfig = {
  apiKey: "AIzaSyCgAIbXpS8bUo_AE6LyZdT4jrddp2q-O18",
  authDomain: "helmgercep.firebaseapp.com",
  databaseURL: "https://helmgercep-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "helmgercep",
  storageBucket: "helmgercep.firebasestorage.app",
  messagingSenderId: "291464350974",
  appId: "1:291464350974:web:4c704b705c451d81e169af",
  measurementId: "G-YFC6EWE261"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// =====================================================
// TELEGRAM CONFIG (MASUKKAN TOKEN & ID KAMU DI SINI)
// =====================================================
const TELEGRAM_TOKEN = "8537487681:AAHGt9VOWjEqke4Q9aMdUrWVgzSOUMCWnr8";
const TELEGRAM_CHAT_ID = "7769255218";
let hasSentTelegramAlert = false;

// =====================================================
// ROOT PATH & GLOBAL STATE
// =====================================================
const ROOT_PATH = "helmetData";
let abnormalStartTime = null;
let isConfirmedCrash = false;

// =====================================================
// ELEMENTS
// =====================================================
const powerToggle = document.getElementById("powerToggle");
const powerStatusText = document.getElementById("powerStatusText");
const dbStatus = document.getElementById("dbStatus");
const gpsStatus = document.getElementById("gpsStatus");
const mpuStatus = document.getElementById("mpuStatus");
const wifiStatus = document.getElementById("wifiStatus");
const conditionBadge = document.getElementById("conditionBadge");
const deviceName = document.getElementById("deviceName");
const timestampText = document.getElementById("timestampText");
const rollText = document.getElementById("rollText");
const pitchText = document.getElementById("pitchText");
const satText = document.getElementById("satText");
const latText = document.getElementById("latText");
const lngText = document.getElementById("lngText");
const hdopText = document.getElementById("hdopText");
const gpsValidText = document.getElementById("gpsValidText");
const accelXText = document.getElementById("accelXText");
const accelYText = document.getElementById("accelYText");
const accelZText = document.getElementById("accelZText");
const gyroXText = document.getElementById("gyroXText");
const gyroYText = document.getElementById("gyroYText");
const gyroZText = document.getElementById("gyroZText");
const accelTotalText = document.getElementById("accelTotalText");
const gyroTotalText = document.getElementById("gyroTotalText");
const conditionText = document.getElementById("conditionText");
const conditionReason = document.getElementById("conditionReason");
const historyList = document.getElementById("historyList");
const centerBtn = document.getElementById("centerBtn");
const openMapsBtn = document.getElementById("openMapsBtn");
const refreshHistoryBtn = document.getElementById("refreshHistoryBtn");
const mapsLink = document.getElementById("mapsLink");
const falseAlarmBtn = document.getElementById("falseAlarmBtn");

// =====================================================
// MAP SETUP
// =====================================================
let latestLat = null;
let latestLng = null;
const map = L.map("map").setView([-2.5, 118], 5);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors"
}).addTo(map);
const marker = L.marker([-2.5, 118]).addTo(map);
marker.bindPopup("Menunggu lokasi GPS...");

// =====================================================
// HELPERS
// =====================================================
function setBadge(el, text, mode = "ok") {
  if (!el) return;
  el.textContent = text;
  el.classList.remove("ok", "warn", "neutral");
  el.classList.add(mode);
}

function formatNumber(value, digits = 2) {
  if (value === undefined || value === null || value === "") return "-";
  const num = Number(value);
  return isNaN(num) ? "-" : num.toFixed(digits);
}

function formatTimestamp(value) {
  if (!value) return "-";
  const num = Number(value);
  if (isNaN(num)) return "-";
  if (num < 1000000000000) return `${num} ms`;
  return new Date(num).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
}

function safeValue(v, fallback = "-") {
  return (v === undefined || v === null || v === "") ? fallback : v;
}

// =====================================================
// TELEGRAM NOTIFICATION FUNCTION
// =====================================================
async function sendTelegramAlert(data, label, detail) {
  if (hasSentTelegramAlert) return; 

  const lat = data?.gps?.lat || 0;
  const lng = data?.gps?.lng || 0;
  const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

  const message = `⚠️ *KECELAKAAN TERDETEKSI (GERCEP)* ⚠️\n\n` +
                  `*Status:* ${label}\n` +
                  `*Detail:* ${detail}\n` +
                  `*Koordinat:* ${lat}, ${lng}\n\n` +
                  `📍 [Lihat Lokasi di Google Maps](${mapsUrl})\n\n` +
                  `🌐 Pantau saya melalui web: https://helmgercep.netlify.app/`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: "Markdown"
      })
    });
    if (res.ok) {
      hasSentTelegramAlert = true; 
      console.log("Notifikasi Telegram Terkirim!");
    }
  } catch (e) {
    console.error("Gagal kirim Telegram", e);
  }
}

// =====================================================
// ANALISIS KONDISI (LOGIKA UTAMA)
// =====================================================
function analyzeCondition(data) {
  const accel = data?.accel || {};
  const gyro = data?.gyro || {};
  const orientation = data?.orientation || {};
  const ax = Number(accel.x || 0); const ay = Number(accel.y || 0); const az = Number(accel.z || 0);
  const roll = Number(orientation.roll || 0);
  const pitch = Number(orientation.pitch || 0);
  
  const accelTotal = Math.sqrt(ax*ax + ay*ay + az*az);
  const gyroTotal = Math.sqrt(Math.pow(gyro.x||0,2) + Math.pow(gyro.y||0,2) + Math.pow(gyro.z||0,2));

  // Logika Kemiringan
  const isPitchAbnormal = Math.abs(pitch) > 30;
  const isRollAbnormal = Math.abs(roll - (-174.5)) > 40 && Math.abs(roll - (174.5)) > 40;
  const isPositionAbnormal = isPitchAbnormal || isRollAbnormal;

  let label = "Normal";
  let detail = "Aman";
  let badgeMode = "ok";

  if (isPositionAbnormal) {
    if (!abnormalStartTime) abnormalStartTime = Date.now();
    const durationSeconds = (Date.now() - abnormalStartTime) / 1000;
    
    if (durationSeconds >= 5) {
      isConfirmedCrash = true;
      label = "Kecelakaan";
      detail = "POSISI JATUH TERKONFIRMASI (> 5 Detik)";
      badgeMode = "warn";
      // Panggil Notifikasi Telegram
      sendTelegramAlert(data, label, detail);
    } else {
      label = "Waspada";
      const countdown = Math.ceil(5 - durationSeconds);
      detail = `Miring terdeteksi! Mengunci status dalam ${countdown}s...`;
      badgeMode = "neutral";
    }
  } else {
    abnormalStartTime = null;
    isConfirmedCrash = false;
    hasSentTelegramAlert = false; // Reset agar bisa kirim pesan lagi di kecelakaan berikutnya
  }

  return { label, detail, badgeMode, accelTotal, gyroTotal };
}

// =====================================================
// REALTIME UI UPDATE
// =====================================================
function updateRealtimeUI(data) {
  const gps = data?.gps || {};
  const accel = data?.accel || {};
  const gyro = data?.gyro || {};
  const orientation = data?.orientation || {};
  const analysis = analyzeCondition(data);

  if (deviceName) deviceName.textContent = safeValue(data?.device, "GERCEP");
  if (timestampText) timestampText.textContent = formatTimestamp(data?.timestamp_ms);
  if (rollText) rollText.textContent = `${formatNumber(orientation.roll, 2)}°`;
  if (pitchText) pitchText.textContent = `${formatNumber(orientation.pitch, 2)}°`;
  if (satText) satText.textContent = safeValue(gps.satellites, "0");
  if (latText) latText.textContent = formatNumber(gps.lat, 6);
  if (lngText) lngText.textContent = formatNumber(gps.lng, 6);
  if (hdopText) hdopText.textContent = formatNumber(gps.hdop, 2);
  if (gpsValidText) gpsValidText.textContent = data?.gps_valid ? "Valid" : "Belum valid";

  if (accelXText) accelXText.textContent = `${formatNumber(accel.x, 3)} g`;
  if (accelYText) accelYText.textContent = `${formatNumber(accel.y, 3)} g`;
  if (accelZText) accelZText.textContent = `${formatNumber(accel.z, 3)} g`;
  if (gyroXText) gyroXText.textContent = `${formatNumber(gyro.x, 2)} deg/s`;
  if (gyroYText) gyroYText.textContent = `${formatNumber(gyro.y, 2)} deg/s`;
  if (gyroZText) gyroZText.textContent = `${formatNumber(gyro.z, 2)} deg/s`;
  if (accelTotalText) accelTotalText.textContent = `${formatNumber(analysis.accelTotal, 3)} g`;
  if (gyroTotalText) gyroTotalText.textContent = `${formatNumber(analysis.gyroTotal, 2)} deg/s`;

  if (conditionText) conditionText.textContent = analysis.label;
  if (conditionReason) conditionReason.textContent = analysis.detail;

  setBadge(dbStatus, "Database: tersambung", "ok");
  setBadge(gpsStatus, data?.gps_valid ? "GPS: valid" : "GPS: belum valid", data?.gps_valid ? "ok" : "neutral");
  setBadge(mpuStatus, data?.mpu_ready ? "MPU6050: siap" : "MPU6050: tidak siap", data?.mpu_ready ? "ok" : "warn");
  setBadge(wifiStatus, data?.wifi_connected ? "WiFi: tersambung" : "WiFi: tidak tersambung", data?.wifi_connected ? "ok" : "warn");
  setBadge(conditionBadge, `Kondisi: ${analysis.label}`, analysis.badgeMode);

  if (gps.lat && gps.lng) {
    latestLat = Number(gps.lat);
    latestLng = Number(gps.lng);
    const googleMapsUrl = `https://www.google.com/maps?q=${latestLat},${latestLng}`;
    if (mapsLink) { mapsLink.href = googleMapsUrl; mapsLink.textContent = googleMapsUrl; }
    marker.setLatLng([latestLat, latestLng]);
    marker.setPopupContent(`<b>GERCEP</b><br>Kondisi: ${analysis.label}`);
  }

  // Visualisasi Helm Realtime (Dikalibrasi)
  const helmetRoll = document.getElementById('helmet-roll');
  const helmetPitch = document.getElementById('helmet-pitch');
  
  // KOREKSI TOTAL: MPU6050 ternyata dipasang menyamping 90 derajat di helm Anda!
  // Artinya data "Pitch" yang dikirim ESP32 sebenarnya adalah gerakan "Roll" (samping),
  // dan data "Roll" sebenarnya adalah gerakan "Pitch" (depan/belakang).
  // Kita tukar sumber datanya di sini:
  
  // Gambar Depan (Roll) menggunakan data orientasi Pitch (base -12), dibalik (-) agar arahnya pas
  const calRoll = orientation.pitch ? -(Number(orientation.pitch) + 12) : 0;
  
  // Gambar Samping (Pitch) menggunakan data orientasi Roll (base -180), dibalik (-) agar arahnya pas
  const calPitch = orientation.roll ? -(Number(orientation.roll) + 180) : 0;

  if (helmetRoll) helmetRoll.style.transform = `rotate(${calRoll}deg)`;
  if (helmetPitch) helmetPitch.style.transform = `rotate(${calPitch}deg)`;

  // Dynamic Alert (Efek merah berkedip saat bahaya)
  const accelCard = accelTotalText ? accelTotalText.closest('.bento-card') : null;
  const orientCard = rollText ? rollText.closest('.bento-card') : null;
  
  if (accelCard) {
    if (analysis.accelTotal > 1.5 || analysis.label === "Kecelakaan") {
      accelCard.classList.add('alert-danger');
    } else {
      accelCard.classList.remove('alert-danger');
    }
  }

  if (orientCard) {
    if (analysis.label === "Kecelakaan" || analysis.label === "Waspada") {
      orientCard.classList.add('alert-danger');
    } else {
      orientCard.classList.remove('alert-danger');
    }
  }
}

// =====================================================
// FIREBASE LISTENERS & HISTORY
// =====================================================

// Counter untuk throttle agar tidak tiap detik tulis history
let lastHistoryWrite = 0;
const HISTORY_INTERVAL_MS = 10000; // Simpan ke history setiap 10 detik

onValue(ref(db, `${ROOT_PATH}/current`), snapshot => {
  const data = snapshot.val();
  if (!data) return;

  updateRealtimeUI(data);

  // Auto-simpan ke history setiap HISTORY_INTERVAL_MS milidetik
  const now = Date.now();
  if (now - lastHistoryWrite >= HISTORY_INTERVAL_MS) {
    lastHistoryWrite = now;
    const historyKey = now.toString();
    const historyEntry = {
      ...data,
      history_id: historyKey,
      saved_at: now
    };
    set(ref(db, `${ROOT_PATH}/history/${historyKey}`), historyEntry)
      .then(() => console.log("History saved:", historyKey))
      .catch(err => console.error("Gagal simpan history:", err));
  }
}, error => {
  setBadge(dbStatus, "Database: error", "warn");
});

// Memuat history sekali (dipanggil saat awal atau tombol refresh)
async function loadHistory() {
  try {
    const historySnap = await get(ref(db, `${ROOT_PATH}/history`));
    if (historySnap.exists()) {
      const raw = historySnap.val();
      const items = Object.keys(raw).map(key => ({ key, ...raw[key] }));
      // Sort descending: key terbesar (timestamp terbaru) tampil di atas
      items.sort((a, b) => b.key.localeCompare(a.key));
      renderHistory(items.slice(0, 5));
    } else {
      if (historyList) historyList.innerHTML = `
        <div class="timeline-item">
          <div class="timeline-dot"></div>
          <div class="timeline-content">Belum ada data history.</div>
        </div>`;
    }
  } catch (e) {
    console.error("History Error", e);
    if (historyList) historyList.innerHTML = `
      <div class="timeline-item">
        <div class="timeline-dot"></div>
        <div class="timeline-content">Gagal memuat history: ${e.message}</div>
      </div>`;
  }
}

// Render history ke timeline UI
function renderHistory(items) {
  if (!historyList) return;
  if (items.length === 0) {
    historyList.innerHTML = `
      <div class="timeline-item">
        <div class="timeline-dot"></div>
        <div class="timeline-content">Belum ada data history.</div>
      </div>`;
    return;
  }
  historyList.innerHTML = items.map((item, index) => {
    const isLatest = index === 0 ? "latest" : "";
    // Format timestamp dari key (epoch ms) jadi waktu yang mudah dibaca
    const keyNum = Number(item.key);
    const timeLabel = !isNaN(keyNum) && keyNum > 1000000000000
      ? new Date(keyNum).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : (item.history_id || item.key || "-");
    const roll = item.orientation?.roll != null ? Number(item.orientation.roll).toFixed(1) + "°" : "-";
    const pitch = item.orientation?.pitch != null ? Number(item.orientation.pitch).toFixed(1) + "°" : "-";
    const accelTotal = (item.accel) ? 
      Math.sqrt(Math.pow(item.accel.x||0,2) + Math.pow(item.accel.y||0,2) + Math.pow(item.accel.z||0,2)).toFixed(2) + " g" : "-";
    const lat = item.gps?.lat || "-";
    const lng = item.gps?.lng || "-";
    const gpsValid = item.gps_valid ? "✅" : "❌";

    return `
    <div class="timeline-item ${isLatest}">
      <div class="timeline-dot"></div>
      <div class="timeline-content">
        <div class="timeline-meta">
          <span class="timeline-time">${timeLabel}</span>
          <span class="timeline-device">${item.device || "GERCEP"}</span>
        </div>
        <div class="timeline-coords">
          Roll: ${roll} | Pitch: ${pitch}<br>
          Accel: ${accelTotal} | GPS: ${gpsValid}<br>
          Lat: ${lat}, Lng: ${lng}
        </div>
      </div>
    </div>
  `}).join("");
}

// Realtime listener untuk history (auto-update saat ada data baru)
onValue(ref(db, `${ROOT_PATH}/history`), (snapshot) => {
  if (snapshot.exists()) {
    const raw = snapshot.val();
    const items = Object.keys(raw).map(key => ({ key, ...raw[key] }));
    // Sort descending: terbaru di atas
    items.sort((a, b) => b.key.localeCompare(a.key));
    renderHistory(items.slice(0, 5));
  }
}, (error) => {
  console.error("History listener error:", error);
});


// =====================================================
// BUTTON EVENTS
// =====================================================
if (centerBtn) centerBtn.addEventListener("click", () => {
  if (latestLat && latestLng) { map.setView([latestLat, latestLng], 17); marker.openPopup(); }
});

if (openMapsBtn) openMapsBtn.addEventListener("click", () => {
  if (latestLat && latestLng) window.open(`https://www.google.com/maps?q=${latestLat},${latestLng}`, "_blank");
});

// Tombol refresh history
if (refreshHistoryBtn) refreshHistoryBtn.addEventListener("click", () => {
  if (historyList) historyList.innerHTML = `
    <div class="timeline-item">
      <div class="timeline-dot"></div>
      <div class="timeline-content">Memuat ulang...</div>
    </div>`;
  loadHistory();
});

// Tombol False Alarm (Klarifikasi)
if (falseAlarmBtn) {
  falseAlarmBtn.addEventListener("click", async () => {
    const originalText = falseAlarmBtn.textContent;
    falseAlarmBtn.textContent = "Mengirim...";
    falseAlarmBtn.disabled = true;

    const message = `✅ *KLARIFIKASI AMAN (GERCEP)* ✅\n\n` +
                    `Mohon maaf, terjadi false alarm pada sistem. Saya dalam keadaan baik dan tidak ada kejadian darurat.\n\n` +
                    `🌐 Pantau saya melalui web: https://helmgercep.netlify.app/`;

    try {
      const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text: message,
          parse_mode: "Markdown"
        })
      });
      if (res.ok) {
        falseAlarmBtn.textContent = "Terkirim!";
        setTimeout(() => {
          falseAlarmBtn.textContent = originalText;
          falseAlarmBtn.disabled = false;
        }, 3000);
      } else {
        throw new Error("Failed");
      }
    } catch (e) {
      console.error(e);
      falseAlarmBtn.textContent = "Gagal Kirim";
      setTimeout(() => {
        falseAlarmBtn.textContent = originalText;
        falseAlarmBtn.disabled = false;
      }, 3000);
    }
  });
}

loadHistory();
// =====================================================
// POWER CONTROL (ON/OFF GERCEP)
// =====================================================

// Ambil status dari Firebase
onValue(ref(db, `${ROOT_PATH}/command/power`), (snapshot) => {
  const isOn = snapshot.val();

  if (isOn !== null && powerToggle) {
    powerToggle.checked = isOn;
    updatePowerUI(isOn);
  }
});

// Saat tombol diklik
if (powerToggle) {
  powerToggle.addEventListener("change", (e) => {
    const newState = e.target.checked;

    updatePowerUI(newState);

    set(ref(db, `${ROOT_PATH}/command/power`), newState)
      .then(() => console.log("Power updated:", newState))
      .catch(err => console.error(err));
  });
}

// Update tampilan UI
function updatePowerUI(isOn) {
  if (!powerStatusText) return;

  if (isOn) {
    powerStatusText.textContent = "AKTIF";
    powerStatusText.classList.remove("off");
    powerStatusText.classList.add("on");
  } else {
    powerStatusText.textContent = "NON-AKTIF";
    powerStatusText.classList.remove("on");
    powerStatusText.classList.add("off");
  }
}
