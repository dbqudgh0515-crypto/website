// 공개 자가진단 첫 화면: 예시 2주의 밤을 가로 막대로 그리고, anime.js로 한 번 펼친다.
// - 막대 하나 = 하룻밤. 왼쪽 끝이 잠든 시각, 오른쪽 끝이 일어난 시각(가로축 18:00 ~ 다음 날 12:00).
// - "매일 같은 시각이라면"을 누르면 막대가 평일·주말 평균 자리로 모이고, 취침 편차 숫자가 0으로 줄어든다.
// - 숫자는 calc.js와 같은 계산(평일·주말 평균을 뺀 표준편차)이라 결과 화면의 "취침 시각 편차"와 같다.
// - 움직임 줄이기 설정이면 움직이지 않고 끝 상태를 바로 보여 준다.
// 색은 landing.css의 클래스로만 정한다(여기에 색 값을 적지 않는다).
import { animate, stagger, createTimeline, utils } from "./vendor/anime/anime.esm.min.js";
import { cleanRecords, residSd } from "./calc.js";

// selfcheck.js의 "예시 기록 넣기"와 같은 기록 (2026-09-14 월 ~ 09-27 일)
const BEDS = ["23:40", "00:10", "23:55", "00:30", "23:50", "01:20", "01:40", "23:30", "00:05", "23:45", "00:20", "00:00", "01:10", "01:30"];
const WAKES = ["06:50", "06:55", "06:45", "07:00", "06:50", "09:10", "09:40", "06:40", "06:55", "06:50", "07:05", "06:45", "08:50", "09:20"];
const DAYS = "월화수목금토일";

const SVG = "http://www.w3.org/2000/svg";
const W = 320;            // viewBox 가로 (18:00 ~ 12:00 = 1080분)
const LEFT = 22;          // 요일 글자 자리
const ROW = 15, BAR = 8, TOP = 8;
const X = (min18) => LEFT + (min18 / 1080) * (W - LEFT - 4);

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function demoRecords() {
  const out = [];
  const d = new Date("2026-09-14T00:00:00Z");
  for (let i = 0; i < BEDS.length; i++) {
    out.push({ date: d.toISOString().slice(0, 10), bed: BEDS[i], wake: WAKES[i] });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

function el(name, attrs, parent) {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}

function build(svg, rows) {
  const h = TOP + rows.length * ROW + 18;
  svg.setAttribute("viewBox", `0 0 ${W} ${h}`);
  // 시간 눈금: 18시, 0시, 6시, 12시
  const ticks = [[0, "18시"], [360, "0시"], [720, "6시"], [1080, "12시"]];
  const grid = el("g", { class: "lp-grid" }, svg);
  for (const [m, label] of ticks) {
    el("line", { x1: X(m), x2: X(m), y1: TOP - 4, y2: h - 16, class: "lp-tick" }, grid);
    el("text", { x: X(m), y: h - 4, class: "lp-tlabel", "text-anchor": m === 0 ? "start" : m === 1080 ? "end" : "middle" }, grid).textContent = label;
  }
  const bars = [];
  rows.forEach((r, i) => {
    const y = TOP + i * ROW;
    const lab = el("text", { x: 0, y: y + BAR - 0.5, class: "lp-day" + (r.weekend ? " we" : "") }, svg);
    lab.textContent = DAYS[r.wd];
    bars.push(el("rect", { x: X(r.bed18), y, width: 0, height: BAR, rx: BAR / 2, class: "lp-bar" + (r.weekend ? " we" : "") }, svg));
  });
  return bars;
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
  const svg = document.getElementById("lp-chart");
  const sdEl = document.getElementById("lp-sd");
  const head = document.getElementById("lp-head");
  if (!svg || !sdEl || !head) return;

  const rows = cleanRecords(demoRecords()).filter((r) => Number.isFinite(r.bed18));
  const bars = build(svg, rows);
  const realSd = residSd(rows, "bed18");

  // "매일 같은 시각이라면": 평일은 평일 평균, 주말은 주말 평균 자리 (편차 계산에서 빼는 평균과 같다)
  const avg = {};
  for (const we of [false, true]) {
    const g = rows.filter((r) => r.weekend === we);
    avg[we] = { bed: mean(g.map((r) => r.bed18)), sleep: mean(g.map((r) => r.sleep)) };
  }
  const real = rows.map((r) => ({ x: X(r.bed18), w: X(r.bed18 + r.sleep) - X(r.bed18) }));
  const even = rows.map((r) => { const a = avg[r.weekend]; return { x: X(a.bed), w: X(a.bed + a.sleep) - X(a.bed) }; });

  const sd = { v: 0 };
  const showSd = () => { sdEl.textContent = `±${Math.round(sd.v)}분`; };
  const chars = splitChars(head);

  if (reduced()) {
    bars.forEach((b, i) => { b.setAttribute("x", real[i].x); b.setAttribute("width", real[i].w); });
    sd.v = realSd; showSd();
  } else {
    utils.set(chars, { opacity: 0, translateY: "0.6em" });
    utils.set(".lp-grid", { opacity: 0 });
    createTimeline({ defaults: { ease: "outExpo" } })
      .add(chars, { opacity: 1, translateY: 0, duration: 700, delay: stagger(28) })
      .add(".lp-grid", { opacity: 1, duration: 500 }, "-=450")
      // 막대: 잠든 시각에서 일어난 시각까지 자란다. 위에서부터 차례로, 주말은 조금 튀게.
      .add(bars, {
        width: (_, i) => real[i].w,
        duration: 900, ease: (_, i) => (rows[i].weekend ? "outBack(1.6)" : "outExpo"),
        delay: stagger(55),
      }, "-=300")
      .add(sd, { v: realSd, duration: 1200, ease: "outQuart", onUpdate: showSd }, "<<+=200");
  }

  // 토글: 누르면 상태가 바뀐 것을 막대와 숫자로 보여 준다
  const btns = [...document.querySelectorAll("[data-lp-mode]")];
  let mode = "real";
  const NOTE_REAL = (document.getElementById("lp-note") || {}).textContent;
  for (const b of btns) {
    b.addEventListener("click", () => {
      const next = b.dataset.lpMode;
      if (next === mode) return;
      mode = next;
      btns.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.lpMode === mode)));
      const note = document.getElementById("lp-note");
      if (note) note.textContent = mode === "even"
        ? "평일은 평일끼리, 주말은 주말끼리 같은 시각에 잤다면 편차는 0이에요. 주말에 늦게 자고 늦게 일어나는 차이는 결과 화면의 사회적 시차에서 따로 보여 줘요."
        : NOTE_REAL;
      const to = mode === "even" ? even : real;
      const toSd = mode === "even" ? 0 : realSd;
      if (reduced()) {
        bars.forEach((r, i) => { r.setAttribute("x", to[i].x); r.setAttribute("width", to[i].w); });
        sd.v = toSd; showSd(); return;
      }
      animate(bars, { x: (_, i) => to[i].x, width: (_, i) => to[i].w, duration: 750, ease: "inOutQuart", delay: stagger(30, { from: "center" }) });
      animate(sd, { v: toSd, duration: 900, ease: "inOutQuart", onUpdate: showSd });
    });
  }

  // "내 기록 넣기": 기록 칸으로 내려가 첫 칸에 초점
  const go = document.getElementById("lp-start");
  if (go) go.addEventListener("click", () => {
    const form = document.getElementById("form");
    form.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    const first = form.querySelector("#rows input[type=text]");
    if (first) setTimeout(() => first.focus({ preventScroll: true }), reduced() ? 0 : 500);
  });
}
main();
