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
