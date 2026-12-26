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
