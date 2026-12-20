// 움직임. 은은하게: 화면에 들어온 문단과 섹션이 서서히 나타나고, 그 섹션의 그래프가 천천히 그려진다.
// - 시간 막대: 잠든 시각에서 일어난 시각까지 자란다. 주말 막대(data-from)는 평일 자리에서 주말 자리로 옮겨 간다.
// - 학급 막대: 띠가 펼쳐진 뒤 "나" 점이 제자리로 간다. 숫자(.countup)는 0부터 올라간다.
// - 맨 끝 "정리"의 문장은 한 줄씩 차례로 나타난다.
// - 움직임 줄이기 설정이면 아무것도 움직이지 않고 처음부터 다 보인다.
// 보안 정책(CSP)이 HTML의 style 속성을 막으므로 위치·길이는 여기서 JS로 넣는다(CSSOM은 허용).
import { animate, stagger, svg, utils } from "./vendor/anime/anime.esm.min.js";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "outCubic";

function place(root) {
  root.querySelectorAll("[data-x]").forEach((e) => { e.style.left = `${e.dataset.x}%`; });
  root.querySelectorAll("[data-w]").forEach((e) => { e.style.width = `${e.dataset.w}%`; });
}

// 문단·섹션이 화면에 들어오면 .in을 붙여 서서히 나타나게 한다(quiet.css). 들어올 때 한 번만.
export function reveal(nodes, onIn) {
  const list = [...nodes];
  if (reduced() || typeof IntersectionObserver !== "function") { list.forEach((n) => n.classList.add("in")); return; }
  list.forEach((n) => n.classList.add("pre"));
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      e.target.classList.add("in");
      if (onIn) onIn(e.target);
    }
  }, { threshold: 0.15, rootMargin: "0px 0px -8% 0px" });
  list.forEach((n) => io.observe(n));
}

function countUp(el, delay = 0) {
  const to = Number(el.dataset.to), dec = Number(el.dataset.dec || 0), final = el.dataset.final || el.textContent;
  if (!Number.isFinite(to)) return;
  const o = { v: 0 };
  animate(o, { v: to, duration: 1400, delay, ease: EASE,
    onUpdate: () => { el.textContent = o.v.toFixed(dec); }, onComplete: () => { el.textContent = final; } });
}

// 섹션 하나의 그래프를 그린다.
function play(sec) {
  const bars = [...sec.querySelectorAll(".tl-bar")];
  if (bars.length) {
    const moving = bars.filter((b) => b.dataset.from !== undefined);
    animate(bars.filter((b) => b.dataset.from === undefined), {
      width: (b) => ["0%", `${b.dataset.w}%`], duration: 1100, ease: EASE, delay: stagger(bars.length > 8 ? 45 : 140, { start: 250 }),
    });
    if (moving.length) animate(moving, { left: (b) => [`${b.dataset.from}%`, `${b.dataset.x}%`], width: (b) => ["0%", `${b.dataset.w}%`], duration: 1500, delay: 500, ease: "inOutCubic" });
  }
  const bands = sec.querySelectorAll(".cp-80, .cp-50");
  if (bands.length) {
    animate(bands, { scaleX: [0, 1], duration: 900, delay: stagger(80, { start: 200 }), ease: EASE });
    animate(sec.querySelectorAll(".cp-me"), { left: (e) => ["0%", `${e.dataset.x}%`], opacity: [0, 1], duration: 1200, delay: stagger(120, { start: 600 }), ease: EASE });
  }
  const sv = sec.querySelectorAll(".sv-think, .sv-real");
  if (sv.length) animate(sv, { left: (e) => ["50%", `${e.dataset.x}%`], opacity: [0, 1], duration: 1100, delay: stagger(200, { start: 300 }), ease: EASE });
  const dots = sec.querySelectorAll("svg.chart .dot");
  if (dots.length) animate(dots, { opacity: [0, 1], duration: 500, delay: stagger(35, { start: 200 }), ease: EASE });
  const lines = sec.querySelectorAll("svg.chart .trend");
  if (lines.length) { lines.forEach((l) => { l.style.opacity = "1"; }); animate(svg.createDrawable(lines), { draw: ["0 0", "0 1"], duration: 1600, delay: 500, ease: "inOutQuad" }); }
  const ch = sec.querySelectorAll(".ch-bar");
  if (ch.length) animate(ch, { width: (e) => ["0%", `${e.dataset.w}%`], duration: 1200, delay: stagger(220, { start: 300 }), ease: EASE });
  const lb = sec.querySelectorAll(".lb-bar i");
  if (lb.length) animate(lb, { width: (e) => ["0%", `${e.dataset.w}%`], duration: 900, delay: stagger(50, { start: 200 }), ease: EASE });
  sec.querySelectorAll(".countup").forEach((el) => countUp(el, el.closest(".hit") ? 750 : 250));
  // 정리: 한 줄씩
  sec.querySelectorAll(".line").forEach((l, i) => setTimeout(() => l.classList.add("in"), 500 + i * 650));
}

export function animateResults(root) {
  place(root);
  const secs = root.querySelectorAll(":scope > section");
  if (reduced() || typeof IntersectionObserver !== "function") {
    secs.forEach((s) => s.classList.add("in"));
    root.querySelectorAll(".line").forEach((l) => l.classList.add("in"));
    return;
  }
  // 그리기 전 상태
  root.querySelectorAll(".tl-bar, .lb-bar i, .ch-bar").forEach((e) => { e.style.width = "0%"; });
  utils.set(root.querySelectorAll(".cp-80, .cp-50"), { scaleX: 0 });
  utils.set(root.querySelectorAll(".cp-me, .sv-think, .sv-real, svg.chart .dot"), { opacity: 0 });
  root.querySelectorAll("svg.chart .trend").forEach((p) => { p.style.opacity = "0"; });
  root.querySelectorAll(".countup").forEach((el) => { el.dataset.final = el.textContent; el.textContent = (0).toFixed(Number(el.dataset.dec || 0)); });
  root.querySelectorAll(".line").forEach((l) => l.classList.add("pre"));
  reveal(secs, play);
  // 맨 위 진행 선: 결과 영역을 얼마나 내려왔는지
  const bar = root.querySelector(".progress i");
  if (bar) {
    const upd = () => {
      const r = root.getBoundingClientRect(), total = r.height - innerHeight;
      const k = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      bar.style.transform = `scaleX(${k})`;
      bar.parentElement.style.opacity = r.top < innerHeight * 0.5 && r.bottom > 0 ? "1" : "0";
    };
    addEventListener("scroll", upd, { passive: true }); upd();
  }
}
