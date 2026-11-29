// 결과 화면의 움직임 (anime.js). 계산과 문구는 건드리지 않고, 카드가 화면에 들어올 때 그 카드의 데이터를 그린다.
// - 시간 막대: 잠든 시각에서 일어난 시각까지 자란다. 주말 막대(data-from)는 평일 자리에서 주말 자리로 옮겨 간다.
// - 학급 막대: 회색 띠가 펼쳐진 뒤 노란 "나" 점이 왼쪽에서 제자리로 간다.
// - 숫자(.countup)는 0부터 올라간다. 끝나면 원래 글자와 같다.
// - 추세 그래프: 점이 차례로 찍히고 7일 평균선이 그려진다.
// 움직임 줄이기 설정이면 처음부터 끝 상태를 보여 준다.
// 보안 정책(CSP)이 HTML의 style 속성을 막으므로 위치·길이는 여기서 JS로 넣는다(CSSOM은 허용).
import { animate, stagger, svg, utils } from "./vendor/anime/anime.esm.min.js";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function place(root) {
  root.querySelectorAll("[data-x]").forEach((e) => { e.style.left = `${e.dataset.x}%`; });
  root.querySelectorAll("[data-w]").forEach((e) => { e.style.width = `${e.dataset.w}%`; });
}

function countUp(el, delay = 0) {
  const to = Number(el.dataset.to), dec = Number(el.dataset.dec || 0), final = el.textContent;
  if (!Number.isFinite(to)) return;
  const o = { v: 0 };
  el.textContent = (0).toFixed(dec);
  animate(o, { v: to, duration: 1100, delay, ease: "outExpo",
    onUpdate: () => { el.textContent = o.v.toFixed(dec); }, onComplete: () => { el.textContent = final; } });
}

// 카드 하나를 그린다. 카드 안 요소만 찾으므로 카드 종류와 상관없이 같은 함수를 쓴다.
function play(card) {
  const dm = card.querySelector(".dm");
  if (dm) {
    const dots = [...dm.querySelectorAll(".dm-d")], cols = Number(dm.dataset.cols) || 36;
    const lit = dots.filter((d) => d.classList.contains("wd") || d.classList.contains("we"));
    lit.forEach((d) => d.classList.add("off"));                          // 켜지기 전엔 꺼진 색
    animate(dots, { scale: [0, 1], duration: 450, delay: stagger(7, { grid: [cols, dots.length / cols], from: "first" }), ease: "outExpo" });
    animate(lit, { scale: [0.2, 1.35, 1], duration: 500, ease: "outQuad",
      delay: (el) => { const i = dots.indexOf(el); return 450 + Math.floor(i / cols) * 55 + (i % cols) * 12; },
    });
    lit.forEach((d) => { const i = dots.indexOf(d); setTimeout(() => d.classList.remove("off"), 450 + Math.floor(i / cols) * 55 + (i % cols) * 12); });
  }
  const bars = [...card.querySelectorAll(".tl-bar")];
  if (bars.length) {
    const moving = bars.filter((b) => b.dataset.from !== undefined);
    const growing = bars.filter((b) => b.dataset.from === undefined);
    animate(growing, {
      width: (b) => ["0%", `${b.dataset.w}%`],
      duration: 900, delay: stagger(bars.length > 8 ? 35 : 120, { start: 150 }),
      ease: (b) => (b.classList.contains("we") ? "outBack(1.4)" : "outExpo"),
    });
    animate(moving, {
      left: (b) => [`${b.dataset.from}%`, `${b.dataset.x}%`],
      width: (b) => ["0%", `${b.dataset.w}%`],
      duration: 1300, delay: 450, ease: "inOutQuart",
    });
  }
  const bands = card.querySelectorAll(".cp-80, .cp-50");
  if (bands.length) {
    animate(bands, { scaleX: [0, 1], duration: 700, delay: stagger(90, { start: 100 }), ease: "outExpo" });
    animate(card.querySelectorAll(".cp-mid"), { opacity: [0, 1], duration: 400, delay: stagger(90, { start: 450 }) });
    animate(card.querySelectorAll(".cp-me"), {
      left: (e) => ["0%", `${e.dataset.x}%`], scale: [0, 1],
      duration: 1100, delay: stagger(180, { start: 500 }), ease: "outBack(1.3)",
    });
  }
  const sv = card.querySelectorAll(".sv-think, .sv-real");
  if (sv.length) animate(sv, { left: (e) => ["50%", `${e.dataset.x}%`], opacity: [0, 1], duration: 1000, delay: stagger(250, { start: 200 }), ease: "outBack(1.2)" });
  const dots = card.querySelectorAll("svg.chart .dot");
  if (dots.length) animate(dots, { scale: [0, 1], opacity: [0, 1], duration: 450, delay: stagger(30, { start: 150 }), ease: "outBack(2)" });
  const lines = card.querySelectorAll("svg.chart .trend");
  if (lines.length) animate(svg.createDrawable(lines), { draw: ["0 0", "0 1"], duration: 1400, delay: 350, ease: "inOutQuad" });
  const lb = card.querySelectorAll(".lb-bar i");
  if (lb.length) animate(lb, { width: (e) => ["0%", `${e.dataset.w}%`], duration: 800, delay: stagger(50, { start: 150 }), ease: "outExpo" });
  card.querySelectorAll(".countup").forEach((el) => countUp(el, 200));
  const me = card.querySelector(".lb-row.me");
  if (me) animate(me, { scale: [0.94, 1], duration: 700, delay: 600, ease: "outElastic(1, .6)" });
}

export function animateResults(root) {
  place(root);
  if (reduced() || typeof IntersectionObserver !== "function") return;
  const cards = [...root.querySelectorAll(":scope > .card")];
  // 그리기 전 상태: 자랄 막대는 길이 0, 점은 숨김
  root.querySelectorAll(".tl-bar, .lb-bar i").forEach((e) => { e.style.width = "0%"; });
  utils.set(root.querySelectorAll(".cp-80, .cp-50"), { scaleX: 0 });
  utils.set(root.querySelectorAll(".dm-d"), { scale: 0 });
  utils.set(root.querySelectorAll(".cp-me, .cp-mid, .sv-think, .sv-real, svg.chart .dot"), { opacity: 0 });
  root.querySelectorAll("svg.chart .trend").forEach((p) => { p.style.opacity = "0"; });
  root.querySelectorAll(".countup").forEach((el) => { el.dataset.final = el.textContent; });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      e.target.querySelectorAll(".cp-me, svg.chart .trend").forEach((x) => { x.style.opacity = "1"; });
      play(e.target);
    }
  }, { threshold: 0.25 });
  cards.forEach((c) => io.observe(c));
}
