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

function showReadout(dir) {
  // cahaya tepi layar mengikuti PWM
  document.body.style.setProperty("--power", dir && dir !== "S" ? currentSpeed() / 255 : 0);
  document.getElementById("readout").textContent =
    dir && dir !== "S" ? `${DIR_LABEL[dir]}, PWM ${currentSpeed()}` : "Berhenti";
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
  startHold(dir); // arah sama: interval memakai kecepatan terbaru
  showReadout(dir);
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
panic.addEventListener("click", () => sendMove("S"));
new IntersectionObserver(([entry]) => { panic.hidden = entry.isIntersecting; })
  .observe(document.getElementById("readout"));
