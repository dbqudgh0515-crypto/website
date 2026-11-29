// 공개 자가진단 첫 화면: 예시 2주의 밤을 가로 막대로 그린다.
// - 막대 하나 = 하룻밤. 왼쪽 끝이 잠든 시각, 오른쪽 끝이 일어난 시각(가로축 18:00 ~ 다음 날 12:00).
// - 화면에 들어오면 막대가 잠든 시각에서 일어난 시각까지 천천히 자란다.
// - "매일 같은 시각에 잤다면"을 누르면 막대가 평일·주말 평균 자리로 옮겨 가고, 취침 편차 숫자가 0으로 줄어든다.
//   숫자는 calc.js와 같은 계산(평일·주말 평균을 뺀 표준편차)이라 결과 화면의 "취침 시각 편차"와 같다.
// - 움직임 줄이기 설정이면 움직이지 않고 끝 상태를 바로 보여 준다.
// 색은 quiet.css의 클래스로만 정한다. 막대 위치는 CSSOM(style.left/width)으로 넣는다(CSP가 style 속성을 막음).
import { animate, stagger } from "./vendor/anime/anime.esm.min.js";
import { cleanRecords, residSd } from "./calc.js";
import { reveal } from "./motion.js";

// selfcheck.js의 "예시 기록 넣기"와 같은 기록 (2026-09-14 월 ~ 09-27 일)
const BEDS = ["23:40", "00:10", "23:55", "00:30", "23:50", "01:20", "01:40", "23:30", "00:05", "23:45", "00:20", "00:00", "01:10", "01:30"];
const WAKES = ["06:50", "06:55", "06:45", "07:00", "06:50", "09:10", "09:40", "06:40", "06:55", "06:50", "07:05", "06:45", "08:50", "09:20"];
const DAYS = "월화수목금토일";

const P = (min18) => Math.min(100, Math.max(0, (min18 / 1080) * 100));   // 가로축 18:00 ~ 12:00 안의 위치(%)
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

function demoRecords() {
  const out = [];
  const d = new Date("2026-09-14T00:00:00Z");
  for (let i = 0; i < BEDS.length; i++) {
    out.push({ date: d.toISOString().slice(0, 10), bed: BEDS[i], wake: WAKES[i] });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// 결과 화면의 시간 막대와 같은 HTML(.tl). 글자가 화면 글자 크기 그대로라 그림 속 글자도 크게 읽힌다.
function build(box, rows) {
  const bars = rows.map((r) => {
    const row = document.createElement("div");
    row.className = "tl-row";
    row.innerHTML = `<span class="tl-lab${r.weekend ? " we" : ""}">${DAYS[r.wd]}</span><span class="tl-track"><i class="tl-bar${r.weekend ? " we" : ""}"></i></span>`;
    box.appendChild(row);
    return row.querySelector(".tl-bar");
  });
  const axis = document.createElement("div");
  axis.className = "tl-axis";
  axis.setAttribute("aria-hidden", "true");
  axis.innerHTML = "<span>18시</span><span>0시</span><span>6시</span><span>12시</span>";
  box.appendChild(axis);
  return bars;
}

function main() {
  const box = document.getElementById("lp-chart");
  const sdEl = document.getElementById("lp-sd");
  if (!box || !sdEl) return;
  const rows = cleanRecords(demoRecords()).filter((r) => Number.isFinite(r.bed18));
  const bars = build(box, rows);
  const realSd = residSd(rows, "bed18");
  const avg = {};
  for (const we of [false, true]) {
    const g = rows.filter((r) => r.weekend === we);
    avg[we] = { bed: mean(g.map((r) => r.bed18)), sleep: mean(g.map((r) => r.sleep)) };
  }
  const real = rows.map((r) => ({ x: P(r.bed18), w: P(r.bed18 + r.sleep) - P(r.bed18) }));
  const even = rows.map((r) => { const a = avg[r.weekend]; return { x: P(a.bed), w: P(a.bed + a.sleep) - P(a.bed) }; });
  const sd = { v: 0 };
  const showSd = () => { sdEl.textContent = `±${Math.round(sd.v)}분`; };
  const set = (to) => bars.forEach((b, i) => { b.style.left = `${to[i].x}%`; b.style.width = `${to[i].w}%`; });

  if (reduced() || typeof IntersectionObserver !== "function") {
    set(real); sd.v = realSd; showSd();
  } else {
    bars.forEach((b, i) => { b.style.left = `${real[i].x}%`; b.style.width = "0%"; });
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      animate(bars, { width: (_, i) => `${real[i].w}%`, duration: 1100, ease: "outCubic", delay: stagger(60, { start: 200 }) });
      animate(sd, { v: realSd, duration: 1600, delay: 400, ease: "outCubic", onUpdate: showSd });
    }, { threshold: 0.3 });
    io.observe(box);
  }

  const btns = [...document.querySelectorAll("[data-lp-mode]")];
  let mode = "real";
  for (const b of btns) {
    b.addEventListener("click", () => {
      const next = b.dataset.lpMode;
      if (next === mode) return;
      mode = next;
      btns.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.lpMode === mode)));
      const to = mode === "even" ? even : real, toSd = mode === "even" ? 0 : realSd;
      if (reduced()) { set(to); sd.v = toSd; showSd(); return; }
      animate(bars, { left: (_, i) => `${to[i].x}%`, width: (_, i) => `${to[i].w}%`, duration: 800, ease: "inOutCubic", delay: stagger(25) });
      animate(sd, { v: toSd, duration: 900, ease: "inOutCubic", onUpdate: showSd });
    });
  }
}
main();
reveal(document.querySelectorAll(".reveal"));
