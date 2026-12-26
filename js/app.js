// Controller Mobile Robot — klien MQTT murni di browser (tanpa server perantara).
// Protokol HARUS sama persis dengan firmware ESP32 (mobile_robot_controller.ino):
//   - topic perintah : mf/<deviceId>/cmd    (browser -> publish, ESP32 -> subscribe)
//   - topic status   : mf/<deviceId>/status (ESP32 -> publish, browser -> subscribe)
//   - payload cmd    : { "cmd": "move", "dir": "F"|"B"|"L"|"R"|"S", "speed": 0-255 }
//   - payload status : teks balasan ESP32, atau JSON { "online": true|false } (Last Will)

const STORAGE_KEY = "mf-controller-broker-config";
const HOLD_REPEAT_MS = 150; // kirim ulang perintah "move" selagi tombol ditahan

/** @type {import("mqtt").MqttClient | null} */
let client = null;
let deviceId = "";
let holdInterval = null;
let activeDir = null;
let activeKey = null; // untuk mencegah keydown berulang dari auto-repeat OS

const el = {
  form: document.getElementById("connectForm"),
  host: document.getElementById("brokerHost"),
  port: document.getElementById("brokerPort"),
  deviceId: document.getElementById("deviceId"),
  username: document.getElementById("mqttUsername"),
  password: document.getElementById("mqttPassword"),
  remember: document.getElementById("rememberMe"),
  savePassword: document.getElementById("savePassword"),
  connectBtn: document.getElementById("connectBtn"),
  disconnectBtn: document.getElementById("disconnectBtn"),
  connBadge: document.getElementById("connBadge"),
  deviceBadge: document.getElementById("deviceBadge"),
  speedRange: document.getElementById("speedRange"),
  speedValue: document.getElementById("speedValue"),
  dpad: document.getElementById("dpad"),
  logBox: document.getElementById("logBox"),
  clearLogBtn: document.getElementById("clearLogBtn"),
};

// ---------------------------------------------------------------------
// Log panel
// ---------------------------------------------------------------------

function log(message, kind = "info") {
  const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
  const line = document.createElement("span");
  line.className = `log-line log-${kind}`;
  line.textContent = `[${time}] ${message}`;
  el.logBox.appendChild(line);
  document.getElementById("hudLog").textContent = line.textContent;
  while (el.logBox.childElementCount > 200) el.logBox.firstChild.remove();
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

el.clearLogBtn.addEventListener("click", () => {
  el.logBox.innerHTML = "";
});

let demo = false;
let analogSpeed = null; // diisi selagi joystick dipakai
let holdStart = 0;
let rampPwm = null; // PWM saat ini selama akselerasi
let rampTime = 0;
const DIR_LABEL = { F: "Maju", B: "Mundur", L: "Kiri", R: "Kanan" };

const buzz = () => document.getElementById("vibrate").checked && navigator.vibrate?.(15); // tidak didukung iPhone

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let calmMotion = reduced;

// Init: dijalankan setelah semua file JS termuat
document.addEventListener("DOMContentLoaded", () => {
  loadSavedConfig();
  setFormEnabled(true);
  log("Halaman siap. Isi data broker lalu klik \"Hubungkan\".", "info");
});

// Koneksi broker, status, kirim perintah, mode demo

// ---------------------------------------------------------------------
// Status UI
// ---------------------------------------------------------------------

function setConnBadge(state) {
  // state: "off" | "connecting" | "on"
  el.connBadge.className = `badge badge-${state === "on" ? "on" : state === "connecting" ? "connecting" : "off"}`;
  el.connBadge.textContent =
    state === "on" ? "● Terhubung" : state === "connecting" ? "● Menghubungkan…" : "● Terputus";
}

function setDeviceBadge(text, online) {
  el.deviceBadge.textContent = text;
  el.deviceBadge.className = `badge ${online === true ? "badge-on" : online === false ? "badge-off" : "badge-neutral"}`;
}

function setFormEnabled(enabled) {
  [el.host, el.port, el.deviceId, el.username, el.password, el.remember, el.savePassword].forEach((input) => {
    input.disabled = !enabled;
  });
  el.connectBtn.disabled = !enabled;
  el.disconnectBtn.disabled = enabled;
}

// ---------------------------------------------------------------------
// Koneksi MQTT
// ---------------------------------------------------------------------

function topicCmd(id) {
  return `mf/${id}/cmd`;
}
function topicStatus(id) {
  return `mf/${id}/status`;
}

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  connect();
});

el.disconnectBtn.addEventListener("click", () => disconnect());

function connect() {
  demo = false;
  const host = el.host.value.trim().replace(/^[a-z]+:\/\//i, "").replace(/[/:].*$/, ""); // buang wss://, port, path
  const port = el.port.value.trim();
  const username = el.username.value.trim();
  const password = el.password.value;
  deviceId = el.deviceId.value.trim();

  if (!host || !port || !deviceId || !username || !password) {
    log("Lengkapi dulu semua kolom koneksi sebelum menghubungkan.", "error");
    return;
  }

  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    log("Port harus angka 1-65535.", "error");
    return;
  }

  if (client) client.end(true); // jangan sampai ada dua koneksi
  persistConfig();
  setConnBadge("connecting");
  setFormEnabled(false);
  setDeviceBadge("Device: " + deviceId, null);

  const url = `wss://${host}:${port}/mqtt`;
  log(`Menghubungkan ke ${url} …`);

  try {
    client = mqtt.connect(url, {
      username,
      password,
      clientId: "web-controller-" + Math.random().toString(16).slice(2, 10),
      clean: true,
      reconnectPeriod: 4000,
      connectTimeout: 10000,
    });
  } catch (err) {
    log(`Gagal membuat koneksi: ${err.message}`, "error");
    setConnBadge("off");
    setFormEnabled(true);
    return;
  }

  const current = client;
  current.on("connect", () => {
    if (current !== client) return; // abaikan event koneksi lama
    setConnBadge("on");
    log("Terhubung ke broker MQTT.", "info");
    current.subscribe(topicStatus(deviceId), (err) => {
      if (err) {
        log(`Gagal subscribe topic status: ${err.message}`, "error");
      } else {
        log(`Subscribe topic: ${topicStatus(deviceId)}`, "info");
      }
    });
  });

  current.on("reconnect", () => {
    if (current !== client) return; // abaikan event koneksi lama
    setConnBadge("connecting");
    log("Mencoba menyambung ulang ke broker…", "info");
  });

  current.on("close", () => {
    if (current !== client) return; // abaikan event koneksi lama
    setConnBadge("off");
    setDeviceBadge("Device: —", null); // status lama sudah tidak berlaku
  });

  current.on("error", (err) => {
    if (current !== client) return; // abaikan event koneksi lama
    log(`Error koneksi: ${err.message}`, "error");
  });

  current.on("message", (topic, payload) => {
    if (current !== client) return; // abaikan event koneksi lama
    const text = payload.toString();
    log(`[${topic}] ${text}`, "recv");

    if (topic === topicStatus(deviceId)) {
      let online = null;
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed.online === "boolean") online = parsed.online;
      } catch {
        // bukan JSON (mis. balasan teks "OK move: ..."), anggap device online
        // karena baru saja mengirim sesuatu
        online = true;
      }
      if (online !== null) {
        setDeviceBadge(`Device: ${deviceId} (${online ? "online" : "offline"})`, online);
      }
    }
  });
}

function disconnect() {
  document.getElementById("connectionPanel").classList.remove("collapsed");
  releaseAll();
  if (client) {
    client.end(true);
    client = null;
  }
  setConnBadge("off");
  setDeviceBadge("Device: —", null);
  setFormEnabled(true);
  log("Koneksi diputus.", "info");
}

// ---------------------------------------------------------------------
// Kirim perintah
// ---------------------------------------------------------------------

function sendMove(dir) {
  const speed = dir === "S" ? 0 : currentSpeed();
  showReadout(dir, speed);
  if (demo) {
    log(`[demo] ${dir}, PWM ${speed}`, "sent");
    return;
  }
  if (!client || !client.connected) return;
  const payload = JSON.stringify({ cmd: "move", dir, speed });
  client.publish(topicCmd(deviceId), payload);
  log(`[${topicCmd(deviceId)}] ${payload}`, "sent");
}

$("demoBtn").addEventListener("click", () => {
  releaseAll();
  demo = !demo;
  el.connectBtn.disabled = demo;
  $("demoBtn").textContent = demo ? "Keluar dari mode demo" : "Coba mode demo (tanpa robot)";
  if (demo) {
    el.connBadge.className = "badge badge-connecting";
    el.connBadge.textContent = "Mode demo";
    showTab("controlPanel");
  } else setConnBadge("off");
});

// robot offline atau broker putus: hentikan dan beri tahu
let linked = false;
const checkLink = () => {
  const on = el.connBadge.classList.contains("badge-on");
  if (on) linked = true;
  if (el.disconnectBtn.disabled) linked = false; // diputus oleh pengguna
  let message = "";
  if (linked && !on) message = "Koneksi ke broker terputus";
  else if (on && el.deviceBadge.classList.contains("badge-off")) message = "Robot offline";
  if (message && $("alert").textContent !== message) releaseAll();
  $("alert").textContent = message;
  $("alert").hidden = !message;
  $("demoBtn").hidden = !el.disconnectBtn.disabled;
};
const linkWatcher = new MutationObserver(checkLink);
[el.connBadge, el.deviceBadge, el.disconnectBtn].forEach((n) => linkWatcher.observe(n, { attributes: true }));

// D-pad, keyboard, joystick, tombol Stop

// PWM mengejar target sedikit demi sedikit: naik 200/detik, turun 350/detik
function currentSpeed() {
  if (analogSpeed !== null) return analogSpeed;
  const target = Number(el.speedRange.value);
  if (!document.getElementById("smooth").checked) return target;
  const now = Date.now();
  if (rampPwm === null) rampPwm = target * 0.4;
  else {
    const dt = Math.min(0.2, (now - rampTime) / 1000);
    rampPwm = rampPwm < target ? Math.min(target, rampPwm + 200 * dt) : Math.max(target, rampPwm - 350 * dt);
  }
  rampTime = now;
  return Math.round(rampPwm);
}

function showReadout(dir, speed = 0) {
  stopBoot(); // data asli selalu menang atas animasi
  document.getElementById("hudSpeed").textContent = speed;
  document.getElementById("hudDir").textContent = DIR_LABEL[dir] ?? "Berhenti";
  document.getElementById("hud").style.setProperty("--v", speed / 255);
  const gas = dir && dir !== "S" && (dir === "F" || [...held.values()].some((b) => b.dataset.race === "F"));
  engineSound(gas ? speed / 255 : 0);
  // cahaya tepi layar mengikuti PWM
  document.body.style.setProperty("--power", speed / 255);
  document.getElementById("readout").textContent =
    dir && dir !== "S" ? `${DIR_LABEL[dir]}, PWM ${speed}` : "Berhenti";
}

el.speedRange.addEventListener("input", () => {
  el.speedValue.textContent = el.speedRange.value;
});

// ---------------------------------------------------------------------
// D-Pad: tekan & tahan untuk bergerak, lepas untuk berhenti
// ---------------------------------------------------------------------

function startHold(dir, buttonEl) {
  if (activeDir === dir) return;
  stopHold();
  activeDir = dir;
  holdStart = Date.now();
  buttonEl?.classList.add("pressed");
  sendMove(dir);
  if (dir !== "S") {
    holdInterval = setInterval(() => sendMove(dir), HOLD_REPEAT_MS);
  }
}

function stopHold() {
  if (holdInterval) {
    clearInterval(holdInterval);
    holdInterval = null;
  }
  if (activeDir && activeDir !== "S") {
    sendMove("S");
  }
  activeDir = null;
  rampPwm = null;
  showReadout(null);
  document.querySelectorAll(".dpad-btn.pressed").forEach((b) => b.classList.remove("pressed"));
}

el.dpad.querySelectorAll(".dpad-btn").forEach((btn) => {
  const dir = btn.dataset.dir;

  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    startHold(dir, btn);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((type) =>
    btn.addEventListener(type, () => {
      if (activeDir === dir) stopHold();
    })
  );
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
});

// ---------------------------------------------------------------------
// Dukungan keyboard: panah arah + Spasi untuk berhenti
// ---------------------------------------------------------------------

const KEY_TO_DIR = {
  ArrowUp: "F",
  ArrowDown: "B",
  ArrowLeft: "L",
  ArrowRight: "R",
};

window.addEventListener("keydown", (e) => {
  // jangan cegat tombol saat mengetik di form
  if (e.target.matches("input:not([type=range])")) return;
  if (e.repeat) return;
  // tombol yang difokuskan lewat keyboard tetap bisa diaktifkan dengan Spasi
  if (e.code === "Space" && e.target.matches("summary, button:focus-visible:not(.dpad-btn)")) return;
  if (e.code === "Space") {
    e.preventDefault();
    releaseAll();
    startHold("S", document.querySelector(".dpad-stop"));
    return;
  }
  const dir = KEY_TO_DIR[e.key];
  if (!dir || document.body.dataset.tab !== "controlPanel") return;
  e.preventDefault();
  activeKey = e.key;
  const selector = { F: ".dpad-up", B: ".dpad-down", L: ".dpad-left", R: ".dpad-right" }[dir];
  startHold(dir, document.querySelector(selector));
});

window.addEventListener("keyup", (e) => {
  if (e.key === activeKey || e.code === "Space") {
    stopHold();
    activeKey = null;
  }
});

// ---------------------------------------------------------------------
// Joystick analog: sumbu dominan menentukan arah, jarak menentukan PWM
// ---------------------------------------------------------------------

const joystick = document.getElementById("joystick");
const knob = document.getElementById("knob");
let joyId = null;

function moveJoy(e) {
  const r = joystick.getBoundingClientRect();
  const radius = r.width / 2 - knob.offsetWidth / 2;
  let x = e.clientX - (r.left + r.width / 2);
  let y = e.clientY - (r.top + r.height / 2);
  const scale = Math.min(1, radius / (Math.hypot(x, y) || 1));
  x *= scale;
  y *= scale;
  knob.style.transform = `translate(${x}px, ${y}px)`;

  const mag = Math.hypot(x, y) / radius;
  if (mag < 0.2) {
    analogSpeed = null;
    stopHold();
    return;
  }
  const dir = Math.abs(y) >= Math.abs(x) ? (y < 0 ? "F" : "B") : x < 0 ? "L" : "R";
  analogSpeed = Math.round(Math.min(1, mag) * Number(el.speedRange.value));
  if (activeDir === dir) showReadout(dir, analogSpeed);
  else startHold(dir); // arah sama: interval memakai kecepatan terbaru
}

function releaseJoy() {
  joyId = null;
  analogSpeed = null;
  knob.style.transform = "";
}

function releaseAll() {
  held.clear();
  race.querySelectorAll(".held").forEach((b) => b.classList.remove("held"));
  releaseJoy();
  stopHold();
  activeKey = null;
}

joystick.addEventListener("pointerdown", (e) => {
  if (joyId !== null) return;
  e.preventDefault();
  releaseAll();
  joyId = e.pointerId;
  joystick.setPointerCapture(joyId);
  moveJoy(e);
});
joystick.addEventListener("pointermove", (e) => {
  if (e.pointerId === joyId) moveJoy(e);
});
["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
  joystick.addEventListener(type, (e) => {
    if (e.pointerId === joyId) releaseAll();
  })
);

// robot harus berhenti kalau halaman kehilangan fokus
window.addEventListener("blur", releaseAll);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) releaseAll();
});

document.querySelectorAll(".dpad-btn, [data-race]").forEach((b) => b.addEventListener("pointerdown", buzz));

const panic = document.getElementById("panicBtn");
panic.addEventListener("pointerdown", () => {
  buzz();
  releaseAll();
  sendMove("S");
});
panic.addEventListener("click", (e) => {
  if (e.detail === 0) sendMove("S"); // hanya dari keyboard, sentuhan sudah ditangani
});
new IntersectionObserver(([entry]) => { panic.hidden = entry.isIntersecting; })
  .observe(document.getElementById("readout"));

// Mode balap, gigi, layar penuh, tuas gigi

// ---------------------------------------------------------------------
// Mode balap. Prioritas: rem > belok > gas > mundur
// ---------------------------------------------------------------------

const race = document.getElementById("race");
const swap = document.getElementById("swap");
const held = new Map(); // pointerId -> tombol

function updateRace() {
  const buttons = [...held.values()];
  race.querySelectorAll("[data-race]").forEach((b) => b.classList.toggle("held", buttons.includes(b)));
  const dirs = buttons.map((b) => b.dataset.race);
  const steer = dirs.filter((d) => d === "L" || d === "R").pop();
  const dir = dirs.includes("S") ? "S" : steer || ["F", "B"].find((d) => dirs.includes(d));
  if (!dir) stopHold();
  else startHold(dir);
}

race.querySelectorAll("[data-race]").forEach((btn) => {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    held.set(e.pointerId, btn);
    updateRace();
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
    btn.addEventListener(type, (e) => {
      if (held.delete(e.pointerId)) updateRace();
    })
  );
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
});

function setSwap(on) {
  releaseAll();
  swap.checked = on;
  race.classList.toggle("swap", on);
  try { localStorage.setItem("mf-swap", on ? "1" : ""); } catch {}
}
swap.addEventListener("change", () => setSwap(swap.checked));

let savedSwap = false;
try { savedSwap = localStorage.getItem("mf-swap") === "1"; } catch {}
setSwap(savedSwap);

// ---------------------------------------------------------------------
// Gigi, getaran, layar penuh, form ringkas, Stop darurat
// ---------------------------------------------------------------------

const gears = document.querySelectorAll("[data-gear]");
const markGear = () =>
  gears.forEach((g) => g.setAttribute("aria-pressed", g.dataset.gear === el.speedRange.value));
gears.forEach((g) => {
  const shift = () => {
    // naik gigi saat jalan: PWM turun sebentar lalu naik lagi
    if (rampPwm !== null && Number(g.dataset.gear) > Number(el.speedRange.value)) rampPwm *= 0.6;
    el.speedRange.value = g.dataset.gear;
    el.speedRange.dispatchEvent(new Event("input"));
  };
  // pointerdown: tetap bisa pindah gigi sambil menahan gas
  g.addEventListener("pointerdown", () => { buzz(); shift(); });
  g.addEventListener("click", shift);
});
el.speedRange.addEventListener("input", markGear);
markGear();

const fullBtn = document.getElementById("fullBtn");
async function setFull(on) {
  releaseAll();
  document.body.classList.toggle("full", on);
  fullBtn.textContent = on ? "Keluar" : "Layar penuh (mode Balap)";
  try {
    if (on) {
      await document.documentElement.requestFullscreen();
      await screen.orientation.lock("landscape");
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // browser tidak mendukung (mis. iPhone): tampilan penuh tetap lewat CSS
  }
}
fullBtn.addEventListener("click", () => {
  const on = !document.body.classList.contains("full");
  if (on) document.querySelector('[data-mode="race"]').click();
  setFull(on);
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && document.body.classList.contains("full")) setFull(false);
});

const shiftBtn = document.getElementById("shiftBtn");
const shiftPop = document.getElementById("shiftPop");
let shiftTimer;

// jalur H: 1 kiri atas, 2 kiri bawah, 3 kanan atas, netral di tengah
const shiftKnob = document.getElementById("shiftKnob");
const SLOT = { 100: [35, 35], 175: [35, 115], 255: [115, 35] };
const MID = 75;
let knobPos = [35, MID];
let drag = null;

function moveKnob(x, y) {
  knobPos = [x, y];
  shiftKnob.style.translate = `${x}px ${y}px`;
}
// posisi istirahat: di gigi aktif, atau netral kalau PWM diatur lewat slider
const restKnob = () => moveKnob(...(SLOT[el.speedRange.value] ?? [MID, MID]));

function openShift(on) {
  clearTimeout(shiftTimer);
  shiftPop.hidden = !on;
  shiftBtn.setAttribute("aria-expanded", on);
  if (on) {
    restKnob();
    shiftTimer = setTimeout(() => openShift(false), 3000);
  } else drag = null;
}

function startDrag(e) {
  clearTimeout(shiftTimer);
  e.target.setPointerCapture(e.pointerId);
  shiftKnob.classList.add("grab");
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: knobPos, moved: false };
}

// knob mengikuti jari, tetapi hanya di sepanjang jalur
function dragKnob(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 6) drag.moved = true;
  let x = drag.from[0] + dx;
  let y = drag.from[1] + dy;
  const column = x < MID ? 35 : 115;
  const inSlot = Math.abs(knobPos[1] - MID) > 10;
  if (inSlot && Math.abs(y - MID) > 10 && Math.sign(y - MID) === Math.sign(knobPos[1] - MID)) {
    x = knobPos[0]; // di dalam slot: hanya naik turun
  } else if (Math.abs(x - column) < 24 && Math.abs(y - MID) > 10) {
    x = column; // masuk slot
  } else {
    y = MID; // jalur netral
    x = Math.max(35, Math.min(115, x));
  }
  y = Math.max(35, Math.min(x === 115 ? MID : 115, y));
  moveKnob(x, y);
}

function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { moved } = drag;
  drag = null;
  shiftKnob.classList.remove("grab");
  // tap saja: biarkan panel terbuka
  if (!moved) {
    shiftTimer = setTimeout(() => openShift(false), 3000);
    return;
  }
  const near = Object.entries(SLOT).find(
    ([, [x, y]]) => Math.hypot(x - knobPos[0], y - knobPos[1]) < 24
  );
  if (near && e.type === "pointerup") {
    document.querySelector(`[data-gear="${near[0]}"]`).click();
    buzz();
  }
  restKnob(); // pegas: masuk ke gigi terdekat atau kembali
  shiftTimer = setTimeout(() => openShift(false), 500);
}

const markShift = () => {
  const i = Object.keys(SLOT).indexOf(el.speedRange.value);
  document.getElementById("shiftLabel").textContent = i < 0 ? "Manual" : "Gigi " + (i + 1);
};
el.speedRange.addEventListener("input", markShift);
markShift();

// tahan ikon lalu geser, atau tap ikon lalu geser knobnya
shiftBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  if (!shiftPop.hidden) return openShift(false);
  openShift(true);
  startDrag(e);
});
shiftPop.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  startDrag(e);
});
[shiftBtn, shiftPop].forEach((n) => {
  n.addEventListener("pointermove", dragKnob);
  n.addEventListener("pointerup", endDrag);
  n.addEventListener("pointercancel", endDrag);
});
document.addEventListener("fullscreenchange", () => openShift(false));
fullBtn.addEventListener("click", () => openShift(false));

// Simpan data, tema, mode, opsi, password, tutorial

// ---------------------------------------------------------------------
// Simpan/ambil konfigurasi dari localStorage (opsional, atas persetujuan user)
// ---------------------------------------------------------------------

function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const cfg = JSON.parse(raw);
    el.host.value = cfg.host ?? "";
    el.port.value = cfg.port ?? "8084";
    el.deviceId.value = cfg.deviceId ?? "";
    el.username.value = cfg.username ?? "";
    el.remember.checked = true;
    el.savePassword.checked = cfg.savePassword === true;
    if (el.savePassword.checked) {
      el.password.value = cfg.password ?? "";
    } else if ("password" in cfg) {
      // password dari versi lama: hapus dari penyimpanan
      delete cfg.password;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // data korup / bukan JSON valid — abaikan saja
  }
}

function writeConfig() {
  if (!el.remember.checked) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      host: el.host.value.trim(),
      port: el.port.value.trim(),
      deviceId: el.deviceId.value.trim(),
      username: el.username.value.trim(),
      savePassword: el.savePassword.checked,
      ...(el.savePassword.checked && { password: el.password.value }),
    })
  );
}

function persistConfig() {
  try { writeConfig(); } catch { log("Browser menolak menyimpan data.", "error"); }
}

// ---------------------------------------------------------------------
// Pilihan mode dan tema (disimpan di browser)
// ---------------------------------------------------------------------

function setupChoice(attr, key, fallback, apply) {
  const buttons = document.querySelectorAll(`[${attr}]`);
  const select = (value) => {
    apply(value);
    buttons.forEach((b) => b.setAttribute("aria-pressed", b.getAttribute(attr) === value));
    try { localStorage.setItem(key, value); } catch {}
  };
  buttons.forEach((b) => b.addEventListener("click", () => select(b.getAttribute(attr))));
  let saved = null;
  try { saved = localStorage.getItem(key); } catch {}
  const valid = [...buttons].some((b) => b.getAttribute(attr) === saved);
  select(valid ? saved : fallback);
}

let shown = null;

// mode lama mengerut jadi tetesan, mode baru mekar
setupChoice("data-mode", "mf-mode", "dpad", (mode) => {
  releaseAll();
  const views = { dpad: el.dpad, analog: joystick, race };
  const next = views[mode];
  const old = shown;
  if (old === next) return;
  shown = next;
  const swapView = () => Object.values(views).forEach((v) => (v.hidden = v !== shown));
  if (!old || calmMotion) return swapView();
  const drop = { scale: "0.15", opacity: 0, filter: "blur(10px)", borderRadius: "50%" };
  const full = { scale: "1", opacity: 1, filter: "blur(0px)" };
  old.animate([full, drop], 180).finished.then(() => {
    releaseAll();
    swapView();
    shown.animate([drop, { ...full, scale: "1.08", offset: 0.65 }, full], { duration: 480, easing: "ease-out" });
  });
});

// tema baru menyebar sebagai gumpalan cair dari tombol yang dipilih
function blob(x, y, radius, phase) {
  const points = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const r = radius * (1 + 0.16 * Math.sin(3 * a + phase) + 0.09 * Math.sin(5 * a - phase * 1.7));
    return `${x + r * Math.cos(a)}px ${y + r * Math.sin(a)}px`;
  });
  return `polygon(${points.join(",")})`;
}

setupChoice("data-theme-set", "mf-theme", "liquid", (theme) => {
  const change = () => (document.body.dataset.theme = theme);
  if (!document.startViewTransition || calmMotion || document.body.dataset.theme === theme) return change();
  const r = document.querySelector(`[data-theme-set="${theme}"]`).getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  // cukup besar agar lekukan terdalam tetap menutup sudut terjauh
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 1.4;
  document.startViewTransition(change).ready.then(() => {
    const frames = [0, 0.12, 0.28, 0.5, 0.75, 1].map((t, i) => blob(x, y, 10 + end * t, i * 1.1));
    document.documentElement.animate(
      { clipPath: frames },
      { duration: 900, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" }
    );
  });
});

// ---------------------------------------------------------------------
// Pengaturan, password, demo, peringatan, tutorial
// ---------------------------------------------------------------------

["smooth", "vibrate", "calm", "sound"].forEach((id) => {
  const box = $(id);
  const saved = store.get("mf-" + id);
  if (saved !== null) box.checked = saved === "1";
  box.addEventListener("change", () => store.set("mf-" + id, box.checked ? "1" : "0"));
});
const applyCalm = () => {
  calmMotion = reduced || $("calm").checked;
  document.body.classList.toggle("calm", $("calm").checked);
};
$("calm").addEventListener("change", applyCalm);
applyCalm();

// "Simpan password" hanya berlaku kalau data diingat
el.savePassword.addEventListener("change", () => {
  if (el.savePassword.checked) el.remember.checked = true;
});
el.remember.addEventListener("change", () => {
  if (!el.remember.checked) el.savePassword.checked = false;
});

// hapus data tersimpan, isian form, dan log
document.getElementById("forgetBtn").addEventListener("click", () => {
  if (!confirm("Hapus semua data koneksi dari browser ini?")) return;
  if (!el.disconnectBtn.disabled) disconnect();
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  el.form.reset();
  el.password.type = "password";
  document.getElementById("peekBtn").setAttribute("aria-pressed", "false");
  el.logBox.textContent = "";
  log("Konfigurasi koneksi sudah dihapus.");
});

// tombol mata: fokus dan posisi kursor tetap di tempat
$("peekBtn").addEventListener("pointerdown", (e) => e.preventDefault());
$("peekBtn").addEventListener("click", () => {
  const input = el.password;
  if (input.disabled) return;
  const { selectionStart, selectionEnd } = input;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  $("peekBtn").setAttribute("aria-pressed", show);
  $("peekBtn").setAttribute("aria-label", show ? "Sembunyikan password" : "Lihat password");
  input.focus();
  requestAnimationFrame(() => input.setSelectionRange(selectionStart, selectionEnd));
});

$("tourBtn").addEventListener("click", () => $("tour").showModal());
if (!store.get("mf-tour")) {
  setTimeout(() => $("tour").showModal(), 1400);
  store.set("mf-tour", "1");
}

// Lensa kaca, status layar penuh, tab navigasi

// ---------------------------------------------------------------------
// Efek kaca cair: lensa geser pada pilihan, dan isian slider
// ---------------------------------------------------------------------

document.querySelectorAll(".seg").forEach((seg) => {
  const lens = document.createElement("i");
  lens.className = "lens";
  seg.prepend(lens);
  const place = () => {
    const b = seg.querySelector('[aria-pressed="true"]');
    if (!b || !b.offsetWidth) return;
    lens.style.width = b.offsetWidth + "px";
    lens.style.height = b.offsetHeight + "px";
    lens.style.translate = `${b.offsetLeft}px ${b.offsetTop}px`;
  };
  new MutationObserver(() => {
    place();
    lens.animate([{ scale: "1 1" }, { scale: "1.25 .82" }, { scale: ".95 1.06" }, { scale: "1 1" }], 450);
  }).observe(seg, { subtree: true, attributeFilter: ["aria-pressed"] });
  new ResizeObserver(place).observe(seg);

  // lensa menempel di jari; pilihan baru berlaku saat dilepas
  let pointer = null;
  let lastX = 0;
  let settle;
  let target = null;

  const follow = (e) => {
    const box = seg.getBoundingClientRect();
    const x = e.clientX - box.left - seg.clientLeft;
    const y = e.clientY - box.top - seg.clientTop;
    const buttons = [...seg.querySelectorAll("button")];
    const dist = (b) =>
      Math.hypot(b.offsetLeft + b.offsetWidth / 2 - x, (b.offsetTop + b.offsetHeight / 2 - y) * 3);
    target = buttons.reduce((best, b) => (dist(b) < dist(best) ? b : best));
    const row = buttons.filter((b) => b.offsetTop === target.offsetTop);
    const min = row[0].offsetLeft;
    const max = row.at(-1).offsetLeft + row.at(-1).offsetWidth - target.offsetWidth;
    const left = Math.max(min, Math.min(max, x - target.offsetWidth / 2));
    lens.style.width = target.offsetWidth + "px";
    lens.style.translate = `${left}px ${target.offsetTop}px`;
    buttons.forEach((b) => b.classList.toggle("under", b === target));

    // makin cepat digeser makin melar, saat diam membulat lagi
    const v = Math.min(0.35, Math.abs(e.clientX - lastX) / 50);
    lastX = e.clientX;
    lens.style.scale = `${1 + v} ${1 - v / 2}`;
    clearTimeout(settle);
    settle = setTimeout(() => (lens.style.scale = ""), 90);
  };

  const release = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    seg.classList.remove("dragging");
    seg.querySelectorAll(".under").forEach((b) => b.classList.remove("under"));
    lens.style.scale = "";
    if (e.type === "pointerup" && target) target.click();
    place();
  };

  seg.addEventListener("pointerdown", (e) => {
    if (pointer !== null) return;
    pointer = e.pointerId;
    lastX = e.clientX;
    seg.setPointerCapture(pointer);
    seg.classList.add("dragging");
    follow(e);
  });
  seg.addEventListener("pointermove", (e) => {
    if (e.pointerId === pointer) follow(e);
  });
  seg.addEventListener("pointerup", release);
  seg.addEventListener("pointercancel", release);
});

// status koneksi juga tampil di layar penuh
const fullStatus = document.getElementById("fullStatus");
const syncStatus = () => {
  fullStatus.replaceChildren(el.connBadge.cloneNode(true), el.deviceBadge.cloneNode(true));
  fullStatus.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
};
[el.connBadge, el.deviceBadge].forEach((badge) =>
  new MutationObserver(syncStatus).observe(badge, { attributes: true, childList: true })
);
syncStatus();

const fillRange = () => el.speedRange.style.setProperty("--p", (el.speedRange.value / 255) * 100 + "%");
el.speedRange.addEventListener("input", fillRange);
fillRange();

new MutationObserver(() => {
  if (el.connBadge.classList.contains("badge-on")) {
    document.getElementById("connectionPanel").classList.add("collapsed");
  }
}).observe(el.connBadge, { attributes: true });

// ---------------------------------------------------------------------
// Tab (HP) dan tuas gigi manual (layar penuh)
// ---------------------------------------------------------------------

const tabs = document.querySelectorAll(".dock [data-panel]");
function showTab(id) {
  releaseAll();
  document.body.dataset.tab = id;
  tabs.forEach((t) => t.setAttribute("aria-pressed", t.dataset.panel === id));
  window.scrollTo(0, 0);
}
tabs.forEach((t) => t.addEventListener("click", () => showTab(t.dataset.panel)));

// riak air di tempat lensa mendarat (hanya transform dan opacity, ringan)
document.querySelectorAll(".seg").forEach((seg) =>
  seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || calmMotion) return;
    const ripple = document.createElement("i");
    ripple.className = "ripple";
    ripple.style.left = b.offsetLeft + b.offsetWidth / 2 + "px";
    ripple.style.top = b.offsetTop + b.offsetHeight / 2 + "px";
    seg.append(ripple);
    ripple.animate([{ scale: 0.3, opacity: 0.9 }, { scale: 2.6, opacity: 0 }], { duration: 500, easing: "ease-out" })
      .finished.then(() => ripple.remove());
  })
);
showTab("connectionPanel");
// setelah tersambung, langsung ke kendali
let wasOn = false;
new MutationObserver(() => {
  const on = el.connBadge.classList.contains("badge-on");
  if (on && !wasOn && document.body.dataset.tab === "connectionPanel") showTab("controlPanel");
  wasOn = on;
}).observe(el.connBadge, { attributes: true });

// ---------------------------------------------------------------------
// HUD layar penuh dan pilihan efek kaca
// ---------------------------------------------------------------------
function updateHud() {
  const has = (node, name) => node.classList.contains(name);
  let link = "red", text = "Terputus";
  if (demo) [link, text] = ["yellow", "Mode demo"];
  else if (has(el.connBadge, "badge-connecting")) [link, text] = ["yellow", "Menghubungkan"];
  else if (has(el.connBadge, "badge-on")) {
    if (has(el.deviceBadge, "badge-on")) [link, text] = ["green", "Terhubung"];
    else if (has(el.deviceBadge, "badge-off")) [link, text] = ["red", "Robot offline"];
    else [link, text] = ["yellow", "Menunggu robot"];
  }
  document.getElementById("hud").dataset.link = link;
  document.getElementById("hudStatus").textContent = text;
}
[el.connBadge, el.deviceBadge].forEach((n) =>
  new MutationObserver(updateHud).observe(n, { attributes: true, childList: true })
);
updateHud();

function updateHudGear() {
  const i = ["100", "175", "255"].indexOf(el.speedRange.value);
  document.getElementById("hudGear").textContent = i < 0 ? "M" : i + 1;
  document.getElementById("hud").dataset.gear = i < 0 ? "M" : i + 1;
}
el.speedRange.addEventListener("input", updateHudGear);
updateHudGear();

setupChoice("data-fx", "mf-fx", "liquid", (fx) => (document.body.dataset.fx = fx));

fullBtn.addEventListener("click", () => {
  if (!document.body.classList.contains("full")) return engineSound(0);
  engineSound(1, 1.3); // "brooom" saat boot
});

// ---------------------------------------------------------------------
// Suara mesin sintetis (Web Audio), tanpa file audio
// ---------------------------------------------------------------------
var engine = null; // var: dipakai sebelum baris ini saat halaman dimuat
function engineSound(power, seconds) {
  const on = document.getElementById("sound").checked;
  if (!engine) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!on || !power || !Ctx) return;
    const ac = new Ctx();
    const gain = ac.createGain();
    const filter = ac.createBiquadFilter();
    gain.gain.value = 0;
    filter.type = "lowpass";
    filter.connect(gain).connect(ac.destination);
    const oscs = [["sawtooth", 1], ["square", 0.5]].map(([type, ratio]) => {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = 45 * ratio;
      o.connect(filter);
      o.start();
      return [o, ratio];
    });
    engine = { ac, gain, filter, oscs };
  }
  const { ac, gain, filter, oscs } = engine;
  if (ac.state !== "running") ac.resume();
  const t = ac.currentTime;
  const level = on && power ? 0.14 : 0;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(level, t, level ? 0.05 : 0.12);
  oscs.forEach(([o, ratio]) => {
    o.frequency.cancelScheduledValues(t);
    o.frequency.setTargetAtTime((45 + power * 95) * ratio, t, 0.25);
  });
  filter.frequency.setTargetAtTime(250 + power * 900, t, 0.2);
  if (seconds) {
    // bunyi sekali: naik, lalu turun dan diam
    gain.gain.setTargetAtTime(0, t + seconds, 0.15);
    oscs.forEach(([o, ratio]) => o.frequency.setTargetAtTime(45 * ratio, t + seconds * 0.6, 0.25));
  }
}

// ---------------------------------------------------------------------
// Animasi boot HUD: 0 -> 255 -> 0 (hanya tampilan, tidak mengirim perintah)
// ---------------------------------------------------------------------
var bootFrame = 0; // var: stopBoot sudah dipanggil sebelum baris ini

function drawBoot(v) {
  document.getElementById("hud").style.setProperty("--v", v);
  document.getElementById("hudSpeed").textContent = Math.round(v * 255);
}
function stopBoot() {
  if (!bootFrame) return;
  cancelAnimationFrame(bootFrame);
  bootFrame = 0;
  drawBoot(0);
}
function bootHud() {
  stopBoot();
  if (calmMotion || activeDir || !document.body.classList.contains("full") || !matchMedia("(orientation: landscape)").matches) return;
  let start;
  const step = (now) => {
    start ??= now;
    const t = Math.min(1, (now - start) / 1600);
    drawBoot(Math.sin(Math.PI * t) ** 2);
    bootFrame = t < 1 ? requestAnimationFrame(step) : 0;
  };
  bootFrame = requestAnimationFrame(step);
}
// jeda sebentar agar rotasi layar selesai dulu
let bootDelay;
const queueBoot = () => {
  clearTimeout(bootDelay);
  bootDelay = setTimeout(bootHud, 400);
};
fullBtn.addEventListener("click", queueBoot);
matchMedia("(orientation: landscape)").addEventListener("change", queueBoot);
