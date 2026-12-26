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
  while (el.logBox.childElementCount > 200) el.logBox.firstChild.remove();
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

el.clearLogBtn.addEventListener("click", () => {
  el.logBox.innerHTML = "";
});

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
    el.password.value = cfg.password ?? "";
    el.remember.checked = true;
  } catch {
    // data korup / bukan JSON valid — abaikan saja
  }
}

function persistConfig() {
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
      password: el.password.value,
    })
  );
}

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
  [el.host, el.port, el.deviceId, el.username, el.password, el.remember].forEach((input) => {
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
  const host = el.host.value.trim();
  const port = el.port.value.trim();
  const username = el.username.value.trim();
  const password = el.password.value;
  deviceId = el.deviceId.value.trim();

  if (!host || !port || !deviceId || !username || !password) {
    log("Lengkapi dulu semua kolom koneksi sebelum menghubungkan.", "error");
    return;
  }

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

  client.on("connect", () => {
    setConnBadge("on");
    log("Terhubung ke broker MQTT.", "info");
    client.subscribe(topicStatus(deviceId), (err) => {
      if (err) {
        log(`Gagal subscribe topic status: ${err.message}`, "error");
      } else {
        log(`Subscribe topic: ${topicStatus(deviceId)}`, "info");
      }
    });
  });

  client.on("reconnect", () => {
    setConnBadge("connecting");
    log("Mencoba menyambung ulang ke broker…", "info");
  });

  client.on("close", () => {
    setConnBadge("off");
  });

  client.on("error", (err) => {
    log(`Error koneksi: ${err.message}`, "error");
  });

  client.on("message", (topic, payload) => {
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

let demo = false;
let analogSpeed = null; // diisi selagi joystick dipakai
let holdStart = 0;
const DIR_LABEL = { F: "Maju", B: "Mundur", L: "Kiri", R: "Kanan" };

function currentSpeed() {
  if (analogSpeed !== null) return analogSpeed;
  const max = Number(el.speedRange.value);
  if (!document.getElementById("smooth").checked) return max;
  // naik dari 40% ke 100% dalam 0,6 detik
  const t = Math.min(1, (Date.now() - holdStart) / 600);
  return Math.round(max * (0.4 + 0.6 * t));
}

function showReadout(dir) {
  // cahaya tepi layar mengikuti PWM
  document.body.style.setProperty("--power", dir && dir !== "S" ? currentSpeed() / 255 : 0);
  document.getElementById("readout").textContent =
    dir && dir !== "S" ? `${DIR_LABEL[dir]}, PWM ${currentSpeed()}` : "Berhenti";
}

function sendMove(dir) {
  showReadout(dir);
  if (demo) {
    log(`[demo] ${dir}, PWM ${dir === "S" ? 0 : currentSpeed()}`, "sent");
    return;
  }
  if (!client || !client.connected) return;
  const payload = JSON.stringify({ cmd: "move", dir, speed: dir === "S" ? 0 : currentSpeed() });
  client.publish(topicCmd(deviceId), payload);
  log(`[${topicCmd(deviceId)}] ${payload}`, "sent");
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
  showReadout(null);
  document.querySelectorAll(".dpad-btn.pressed").forEach((b) => b.classList.remove("pressed"));
}

el.dpad.querySelectorAll(".dpad-btn").forEach((btn) => {
  const dir = btn.dataset.dir;

  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    startHold(dir, btn);
  });
  btn.addEventListener("pointerup", () => stopHold());
  btn.addEventListener("pointerleave", () => {
    if (activeDir === dir) stopHold();
  });
  btn.addEventListener("pointercancel", () => stopHold());
});

// Stop tombol ditekan sekali saja (tidak perlu hold-repeat untuk berhenti)
document.querySelector(".dpad-stop").addEventListener("pointerup", (e) => {
  e.preventDefault();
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
  if (e.code === "Space" && e.target.matches("button:focus-visible:not(.dpad-btn)")) return;
  if (e.code === "Space") {
    e.preventDefault();
    releaseAll();
    startHold("S", document.querySelector(".dpad-stop"));
    return;
  }
  const dir = KEY_TO_DIR[e.key];
  if (!dir) return;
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
  startHold(dir); // arah sama: interval memakai kecepatan terbaru
  showReadout(dir);
}

function releaseJoy() {
  joyId = null;
  analogSpeed = null;
  knob.style.transform = "";
}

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

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let calmMotion = reduced;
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

let savedSwap = false;
try { savedSwap = localStorage.getItem("mf-swap") === "1"; } catch {}
setSwap(savedSwap);

// ---------------------------------------------------------------------
// Gigi, getaran, layar penuh, form ringkas, Stop darurat
// ---------------------------------------------------------------------

const buzz = () => document.getElementById("vibrate").checked && navigator.vibrate?.(15); // tidak didukung iPhone
document.querySelectorAll(".dpad-btn, [data-race]").forEach((b) => b.addEventListener("pointerdown", buzz));

const gears = document.querySelectorAll("[data-gear]");
const markGear = () =>
  gears.forEach((g) => g.setAttribute("aria-pressed", g.dataset.gear === el.speedRange.value));
gears.forEach((g) => {
  const shift = () => {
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

new MutationObserver(() => {
  if (el.connBadge.classList.contains("badge-on")) {
    document.getElementById("connectionPanel").classList.add("collapsed");
  }
}).observe(el.connBadge, { attributes: true });

const panic = document.getElementById("panicBtn");
panic.addEventListener("pointerdown", () => {
  buzz();
  releaseAll();
  sendMove("S");
});
panic.addEventListener("click", () => sendMove("S"));
new IntersectionObserver(([entry]) => { panic.hidden = entry.isIntersecting; })
  .observe(document.getElementById("readout"));

// ---------------------------------------------------------------------
// Tab (HP) dan tuas gigi manual (layar penuh)
// ---------------------------------------------------------------------

const tabs = document.querySelectorAll(".dock a");
function showTab(id) {
  releaseAll();
  document.body.dataset.tab = id;
  tabs.forEach((t) => t.setAttribute("aria-current", t.hash === "#" + id));
  window.scrollTo(0, 0);
}
tabs.forEach((t) =>
  t.addEventListener("click", (e) => {
    e.preventDefault();
    showTab(t.hash.slice(1));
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

const shiftBtn = document.getElementById("shiftBtn");
const shiftPop = document.getElementById("shiftPop");
let shiftTimer;

function openShift(on) {
  clearTimeout(shiftTimer);
  shiftPop.hidden = !on;
  shiftBtn.setAttribute("aria-expanded", on);
  if (on) shiftTimer = setTimeout(() => openShift(false), 4000);
}
function pickGear(value) {
  document.querySelector(`[data-gear="${value}"]`).click();
  buzz();
  openShift(false);
}
const gearAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-shift]");
const markShift = () => {
  const value = el.speedRange.value;
  let label = "Manual";
  shiftPop.querySelectorAll("[data-shift]").forEach((b) => {
    const on = b.dataset.shift === value;
    b.classList.toggle("on", on);
    if (on) label = "Gigi " + b.textContent;
  });
  document.getElementById("shiftLabel").textContent = label;
};
el.speedRange.addEventListener("input", markShift);
markShift();

// dua cara: tahan lalu geser ke angka, atau tap lalu tap angka
shiftBtn.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  openShift(shiftPop.hidden);
  shiftBtn.setPointerCapture(e.pointerId);
});
shiftBtn.addEventListener("pointerup", (e) => {
  const gear = gearAt(e);
  if (gear && !shiftPop.hidden) pickGear(gear.dataset.shift);
});
shiftPop.querySelectorAll("[data-shift]").forEach((b) =>
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    pickGear(b.dataset.shift);
  })
);
document.addEventListener("fullscreenchange", () => openShift(false));
fullBtn.addEventListener("click", () => openShift(false));

// ---------------------------------------------------------------------
// Pengaturan, password, demo, peringatan, tutorial
// ---------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

["smooth", "vibrate", "calm"].forEach((id) => {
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

$("peekBtn").addEventListener("click", () => {
  const show = el.password.type === "password";
  el.password.type = show ? "text" : "password";
  $("peekBtn").textContent = show ? "Sembunyikan password" : "Lihat password";
});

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

$("tourBtn").addEventListener("click", () => $("tour").showModal());
if (!store.get("mf-tour")) {
  setTimeout(() => $("tour").showModal(), 1400);
  store.set("mf-tour", "1");
}

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------

loadSavedConfig();
setFormEnabled(true);
log("Halaman siap. Isi data broker lalu klik \"Hubungkan\".", "info");
