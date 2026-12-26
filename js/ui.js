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
