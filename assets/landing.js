// 공개 자가진단 첫 화면: 예시 2주를 점 격자로 그리고 anime.js로 켠다.
// - 한 줄 = 하룻밤, 점 하나 = 30분(18:00 ~ 다음 날 12:00, 36칸). 잠들어 있던 칸의 점이 켜진다.
// - 열릴 때: 격자 전체가 물결처럼 나타난 뒤, 잠든 칸이 밤마다 왼쪽부터 켜진다.
// - "매일 같은 시각에 잤다면"을 누르면 평일·주말 평균 자리로 칸이 바뀌고, 바뀐 점이 가운데부터 다시 켜진다.
//   취침 편차 숫자는 0으로 줄어든다(calc.js와 같은 계산: 평일·주말 평균을 뺀 표준편차).
// - 움직임 줄이기 설정이면 움직이지 않고 끝 상태를 바로 보여 준다.
// 색은 landing.css의 클래스로만 정한다.
import { animate, stagger, createTimeline, utils } from "./vendor/anime/anime.esm.min.js";
import { cleanRecords, residSd } from "./calc.js";

// selfcheck.js의 "예시 기록 넣기"와 같은 기록 (2026-09-14 월 ~ 09-27 일)
const BEDS = ["23:40", "00:10", "23:55", "00:30", "23:50", "01:20", "01:40", "23:30", "00:05", "23:45", "00:20", "00:00", "01:10", "01:30"];
const WAKES = ["06:50", "06:55", "06:45", "07:00", "06:50", "09:10", "09:40", "06:40", "06:55", "06:50", "07:05", "06:45", "08:50", "09:20"];
const DAYS = "월화수목금토일";
const COLS = 36, STEP = 30;              // 30분 칸 36개 = 18시간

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

// 칸 c의 가운데 시각이 [bed, bed+sleep) 안이면 켠다
const litCols = (bed, sleep) => Array.from({ length: COLS }, (_, c) => { const t = c * STEP + STEP / 2; return t >= bed && t < bed + sleep; });

function build(box, rows) {
  const dots = [];
  rows.forEach((r) => {
    const lab = document.createElement("span");
    lab.className = "dm-lab" + (r.weekend ? " we" : "");
    lab.textContent = DAYS[r.wd];
    box.appendChild(lab);
    for (let c = 0; c < COLS; c++) {
      const d = document.createElement("i");
      d.className = "dm-d";
      box.appendChild(d);
      dots.push(d);
    }
  });
  const axis = document.createElement("div");
  axis.className = "dm-axis";
  axis.setAttribute("aria-hidden", "true");
  axis.innerHTML = "<span>18시</span><span>0시</span><span>6시</span><span>12시</span>";
  box.appendChild(axis);
  return dots;
}

function splitChars(h) {
  const text = h.textContent;
  h.setAttribute("aria-label", text.replace(/\s+/g, " ").trim());
  h.textContent = "";
  const chars = [];
  for (const word of text.trim().split(/(\s+)/)) {
    if (/^\s+$/.test(word)) { h.append(" "); continue; }
    const w = document.createElement("span");
    w.className = "lp-word"; w.setAttribute("aria-hidden", "true");
    for (const c of word) {
      const s = document.createElement("span");
      s.className = "lp-char"; s.textContent = c;
      w.appendChild(s); chars.push(s);
    }
    h.appendChild(w);
  }
  return chars;
}

function main() {
  const box = document.getElementById("lp-chart");
  const sdEl = document.getElementById("lp-sd");
  const head = document.getElementById("lp-head");
  if (!box || !sdEl || !head) return;

  const rows = cleanRecords(demoRecords()).filter((r) => Number.isFinite(r.bed18));
  const dots = build(box, rows);
  const realSd = residSd(rows, "bed18");
  const avg = {};
  for (const we of [false, true]) {
    const g = rows.filter((r) => r.weekend === we);
    avg[we] = { bed: mean(g.map((r) => r.bed18)), sleep: mean(g.map((r) => r.sleep)) };
  }
  // 상태마다 점의 색 이름: "" (꺼짐), "wd", "we"
  const state = (even) => rows.flatMap((r) => {
    const a = even ? avg[r.weekend] : { bed: r.bed18, sleep: r.sleep };
    return litCols(a.bed, a.sleep).map((on) => (on ? (r.weekend ? "we" : "wd") : ""));
  });
  const REAL = state(false), EVEN = state(true);
  const paint = (to) => dots.forEach((d, i) => { d.classList.toggle("wd", to[i] === "wd"); d.classList.toggle("we", to[i] === "we"); });

  const sd = { v: 0 };
  const showSd = () => { sdEl.textContent = `±${Math.round(sd.v)}분`; };
  const chars = splitChars(head);
  const grid = [COLS, rows.length];

  if (reduced()) {
    paint(REAL); sd.v = realSd; showSd();
  } else {
    utils.set(chars, { opacity: 0, translateY: "0.6em" });
    utils.set(dots, { scale: 0 });
    const lit = dots.filter((_, i) => REAL[i]);
    createTimeline({ defaults: { ease: "outExpo" } })
      .add(chars, { opacity: 1, translateY: 0, duration: 700, delay: stagger(28) })
      // 격자 전체: 왼쪽 위에서 퍼지는 물결
      .add(dots, { scale: [0, 1], duration: 500, delay: stagger(9, { grid, from: "first" }) }, "-=500")
      // 잠든 칸: 밤마다 왼쪽부터 켜진다
      .call(() => paint(REAL), "-=200")
      .add(lit, { scale: [0.2, 1.35, 1], duration: 520, ease: "outQuad",
        delay: (el) => { const i = dots.indexOf(el); return Math.floor(i / COLS) * 70 + (i % COLS) * 14; } }, "<")
      .add(sd, { v: realSd, duration: 1400, ease: "outQuart", onUpdate: showSd }, "<+=300");
  }

  const btns = [...document.querySelectorAll("[data-lp-mode]")];
  let mode = "real";
  for (const b of btns) {
    b.addEventListener("click", () => {
      const next = b.dataset.lpMode;
      if (next === mode) return;
      const from = mode === "even" ? EVEN : REAL;
      mode = next;
      btns.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.lpMode === mode)));
      const to = mode === "even" ? EVEN : REAL;
      const toSd = mode === "even" ? 0 : realSd;
      paint(to);
      if (reduced()) { sd.v = toSd; showSd(); return; }
      const changed = dots.filter((_, i) => from[i] !== to[i]);
      const cr = Math.floor(rows.length / 2), cc = Math.floor(COLS / 2);
      animate(changed, { scale: [0, 1], duration: 600, ease: "outBack(2)",
        delay: (el) => { const i = dots.indexOf(el); return Math.hypot((i % COLS) - cc, (Math.floor(i / COLS) - cr) * 2) * 18; } });
      animate(sd, { v: toSd, duration: 900, ease: "inOutQuart", onUpdate: showSd });
    });
  }

  const go = document.getElementById("lp-start");
  if (go) go.addEventListener("click", () => {
    const form = document.getElementById("form");
    form.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    const first = form.querySelector("#rows input[type=text]");
    if (first) setTimeout(() => first.focus({ preventScroll: true }), reduced() ? 0 : 500);
  });
}
main();
