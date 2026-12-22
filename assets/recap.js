// 결과 화면 "하룻밤". 개인 결과 페이지와 미리보기가 쓴다. 계산은 calc.js, 여기서는 그리기만 한다.
//
// 구조: 고정 무대(.rc-stage) 하나 + 스크롤 길이(.rc-track). 스크롤이 한 걸음씩 넘어가며
//   질문(막대가 가는 선으로 잦아듦) -> 답(값이 올라오고 막대가 그 값을 보여 주는 모양으로 바뀜)
// 을 되풀이한다. 막대는 처음부터 끝까지 같은 요소라, 무엇이 무엇으로 바뀌었는지 눈으로 따라갈 수 있다.
// 띠(.rc-band)는 언제나 그 장의 값 크기다. 위치·길이는 CSSOM으로 넣는다(CSP가 style 속성을 막음).
import { computeMetrics, compareToClass, cleanRecords, residSd, goalOptions, bed18ToHhmm, minToHhmm, RULES } from "./calc.js";
import { PLAN_EXAMPLES, TIPS, SOURCES } from "./goals.js";
import { OECD_SLEEP, KR_TEEN_WEEKDAY, WORLD_SOURCES } from "./world.js";
import { submitNetlifyForm } from "./netlify-form.js";

const WD = ["월", "화", "수", "목", "금", "토", "일"];
const fin = Number.isFinite;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const h1 = (min) => (Math.round(min / 6) / 10).toFixed(1);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const hm = (min) => { const t = Math.round(min), h = Math.floor(t / 60), m = t % 60; return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`; };
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;
const DAY = 86400000;
let stop = null;

// ---------------------------------------------------------------- 이야기에 쓸 값
function facts(records, survey, ref, feedbackDate) {
  const m = computeMetrics(records);
  const all = cleanRecords(records).filter((r) => fin(r.bed18) && fin(r.sleep));
  const rows = all.slice(-21);
  const wd = rows.filter((r) => !r.weekend), we = rows.filter((r) => r.weekend);
  const f = { m, rows, all, ref, q: (ref && ref.quantiles) || {}, cls: compareToClass(m, ref) };
  f.hasWeek = wd.length >= RULES.minWeekday && we.length >= RULES.minWeekend && fin(m.socialJetlagSigned);
  f.wdSleep = wd.length >= RULES.minWeekday ? mean(all.filter((r) => !r.weekend).map((r) => r.sleep)) : NaN;
  const e = survey && survey.expectedWeekendDelayH;
  if (e !== null && e !== undefined && e !== "" && fin(Number(e)) && fin(m.wakeGap)) f.expect = Number(e);

  // 결과를 받기 전과 뒤: 받은 날 기록까지가 전, 다음 날부터가 뒤. 각각 5일 이상일 때만
  if (feedbackDate) {
    const pre = all.filter((r) => r.date <= feedbackDate), post = all.filter((r) => r.date > feedbackDate);
    if (pre.length >= 5 && post.length >= 5) {
      const a = residSd(pre, "bed18"), b = residSd(post, "bed18");
      if (fin(a) && fin(b)) f.change = { date: feedbackDate, pre: a, post: b };
    }
  }
  // 참가자 9명(10%, 20% … 90% 자리의 값) + 나 = 10명. 자리 사이는 분위수를 직선으로 잇는다(percentileOf와 같은 방식)
  const q = f.q.bedResidSd;
  if (q && fin(m.bedResidSd)) {
    const P = [10, 25, 50, 75, 90];
    const at = (p) => { let i = 0; while (i < 3 && p > P[i + 1]) i++; const t = (p - P[i]) / (P[i + 1] - P[i]); return q[`p${P[i]}`] + t * (q[`p${P[i + 1]}`] - q[`p${P[i]}`]); };
    f.ten = [10, 20, 30, 40, 50, 60, 70, 80, 90].map((p) => ({ v: at(p) })).concat({ v: m.bedResidSd, me: true }).sort((a, b) => a.v - b.v);
    f.tenRank = f.ten.findIndex((x) => x.me) + 1;
  }
  f.world = OECD_SLEEP.map((c) => ({ name: c.name, v: c.min })).concat({ name: "나", v: m.sleepMean, me: true }).sort((a, b) => b.v - a.v);
  f.worldRank = f.world.findIndex((x) => x.me) + 1;
  f.krRank = OECD_SLEEP.findIndex((c) => c.name === "한국") + 1;
  // 평일·주말 평균에서 벗어난 정도(분): 편차를 그릴 때 쓴다
  const resid = (rs) => { const g = [false, true].map((w) => mean(rs.filter((r) => r.weekend === w).map((r) => r.bed18))); return new Map(rs.map((r) => [r, r.bed18 - g[r.weekend ? 1 : 0]])); };
  f.resid = resid(rows);
  if (f.change) f.resid2 = new Map([...resid(rows.filter((r) => r.date <= feedbackDate)), ...resid(rows.filter((r) => r.date > feedbackDate))]);
  return f;
}

// ---------------------------------------------------------------- 장면 (글)
// phase: q 질문, a 답. state: 막대 모양. field: 바탕색
function scenes(f) {
  const { m, q } = f, out = [];
  const add = (o) => { out.push(o); return o; };
  const first = f.rows[0].date, last = f.rows[f.rows.length - 1].date;
  add({ kind: "open", field: 0, steps: [["a", "time"]],
    html: `<h1>${md(first)}부터<br>${md(last)}까지<br>이렇게 잤어요</h1><p>보통 ${bed18ToHhmm(m.bedMean18)}에 자고<br>${minToHhmm(m.wakeMean)}에 일어났어요.</p>` });

  add({ field: 1, steps: [["q", "thin"], ["a", "length"]], q: "하루에 몇 시간이나<br>잤을까요?", num: h1(m.sleepMean), unit: "시간",
    line: q.sleepMean ? `다른 참가자는 보통 ${h1(q.sleepMean.p50)}시간이었어요.` : "하루 평균이에요." });

  if (f.hasWeek) {
    const sj = m.socialJetlagSigned, near = Math.abs(sj) < 30;
    add({ field: 1, steps: [["q", "thin"], ["a", "week"]], q: "주말엔 얼마나<br>늦어졌을까요?",
      num: near ? String(Math.round(Math.abs(sj))) : h1(Math.abs(sj)), unit: near ? "분" : "시간",
      line: near ? "평일과 주말이 거의 같았어요." : sj > 0 ? "늦게 자고, 늦게 일어났어요." : "오히려 일찍 자고 일찍 일어났어요.",
      sub: fin(f.expect) ? `늦잠은 ${f.expect.toFixed(1).replace(".0", "")}시간쯤일 거라고 했는데, 실제로는 ${(m.wakeGap / 60).toFixed(1)}시간이었어요.` : "" });
  }
  if (fin(m.bedResidSd)) {
    add({ field: 2, steps: [["q", "thin"], ["a", "spread"]], q: "잠드는 시각은<br>매일 비슷했을까요?", num: `±${Math.round(m.bedResidSd)}`, unit: "분",
      line: "날마다 이 정도씩 달랐어요." });
    if (f.ten) add({ field: 2, noq: true, steps: [["a", "ten"]], num: String(f.tenRank), unit: "번째",
      line: "참가자 10명을 고르게 자는 순서로 세우면 여기예요." });
  }
  if (f.change) {
    const d = f.change.post - f.change.pre;
    add({ field: 3, steps: [["q", "thin"], ["a", "change"]], q: "결과를 받은 뒤로<br>달라졌을까요?", num: String(Math.round(Math.abs(d))), unit: "분",
      line: Math.abs(d) < 5 ? "거의 그대로였어요." : d < 0 ? "그만큼 더 고르게 잤어요." : "그만큼 더 들쭉날쭉해졌어요." });
  }
  if (fin(f.wdSleep)) add({ field: 4, steps: [["q", "thin"], ["a", "teen"]], q: "또래는<br>얼마나 잘까요?", num: h1(f.wdSleep), unit: "시간",
    line: f.wdSleep / 60 >= KR_TEEN_WEEKDAY.boys ? "평일에 또래보다 더 잤어요." : f.wdSleep / 60 <= KR_TEEN_WEEKDAY.girls ? "평일에 또래보다 덜 잤어요." : "평일엔 또래와 비슷하게 잤어요." });
  if (fin(m.sleepMean)) add({ field: 4, noq: true, steps: [["a", "world"]], num: String(f.worldRank), unit: "번째",
    line: `${OECD_SLEEP.length}개 나라 평균 옆에 놓으면 여기예요. 한국은 ${f.krRank}번째예요.` });

  const li = (label, v, u) => `<li>${label}<b>${v}<small>${u}</small></b></li>`;
  add({ kind: "sum", field: 5, steps: [["a", "time"]], html: `<ul class="rc-sum">
    ${li("하루 평균", h1(m.sleepMean), "시간")}
    ${f.hasWeek ? li("주말에 늦어진 시간", h1(Math.abs(m.socialJetlagSigned)), "시간") : ""}
    ${f.change ? li("결과 받기 전 편차", `±${Math.round(f.change.pre)}`, "분") + li("결과 받은 뒤 편차", `±${Math.round(f.change.post)}`, "분") : fin(m.bedResidSd) ? li("잠드는 시각 편차", `±${Math.round(m.bedResidSd)}`, "분") : ""}</ul>` });
  return out;
}

const sceneHtml = (s) => {
  if (s.html) return `<div class="rc-scene rc-open" data-phase="a">${s.html}</div>`;
  const glyphs = [...s.num].map((c) => `<i><b>${c}</b></i>`).join("");
  return `<section class="rc-scene${s.noq ? " noq" : ""}" data-phase="${s.steps[0][0]}">${s.q ? `<h2 class="rc-q">${s.q}</h2>` : ""}
    <div class="rc-ans"><p class="rc-num" aria-label="${esc(s.num)}${esc(s.unit)}"><span aria-hidden="true">${glyphs}</span><small aria-hidden="true">${s.unit}</small></p>
    <p class="rc-line">${s.line}</p>${s.sub ? `<p class="rc-sub">${s.sub}</p>` : ""}</div></section>`;
};

// ---------------------------------------------------------------- 막대 모양
// 각 모양은 { bars: [{x,y,w,h,c,o}], ann: html[], bands: [{x,y,w,h}] }. 좌표는 그림 칸 안의 px.
function shapes(f, W, H, pad) {
  const { rows, m } = f, n = rows.length;
  const day0 = Date.parse(rows[0].date), slots = Math.round((Date.parse(rows[n - 1].date) - day0) / DAY) + 1;
  const slotOf = (r) => Math.round((Date.parse(r.date) - day0) / DAY);
  const lo = Math.floor((Math.min(...rows.map((r) => r.bed18)) - 40) / 60) * 60, hi = Math.ceil((Math.max(...rows.map((r) => r.bed18 + r.sleep)) + 40) / 60) * 60;
  const X = (v) => ((v - lo) / (hi - lo)) * W;
  const g = (k) => Math.max(1.5, Math.min(3, H / k / 6));                      // 막대 사이 틈
  const px = (v) => `${v.toFixed(1)}px`;
  const text = (x, y, t, c = "") => ({ k: "t", x, y, t, c });
  const rule = (x, y, h, c = "") => ({ k: "u", x, y, h, c });
  const rh = H / slots;
  const timeAxis = () => { const a = []; for (let v = Math.ceil(lo / 180) * 180; v <= hi; v += 180) { const x = X(v); if (x < pad * .6 || x > W - pad * .6) continue; a.push(rule(x, 0, H, "tick"), text(x, H + 11, `${((v / 60) + 18) % 24}시`, "c")); } return a; };
  const base = (r) => ({ x: X(r.bed18), w: X(r.bed18 + r.sleep) - X(r.bed18), y: slotOf(r) * rh + g(slots) / 2, h: rh - g(slots), c: r.weekend ? "b" : "a" });
  const S = {};

  S.time = () => ({ bars: rows.map(base), ann: timeAxis() });
  S.thin = () => ({ bars: rows.map((r) => { const b = base(r); return { ...b, y: b.y + b.h / 2 - 1, h: 2 }; }), ann: [] });

  S.length = () => {
    const max = Math.max(600, ...rows.map((r) => r.sleep)), L = (v) => (v / max) * (W - pad);
    const ord = [...rows].sort((a, b) => b.sleep - a.sleep), h = H / n;
    const mine = L(m.sleepMean), o = f.q.sleepMean ? L(f.q.sleepMean.p50) : NaN;
    const ann = [rule(mine, -8, H + 8), text(mine - 8, H + 11, `나 ${h1(m.sleepMean)}`, "r")];
    if (fin(o)) { const right = o >= mine; ann.push(rule(o, -8, H + 8, "dash"), text(o + (right ? 8 : -8), H + 11, `다른 참가자 ${h1(f.q.sleepMean.p50)}`, right ? "" : "r")); if (!right) ann[1] = text(mine + 8, H + 11, `나 ${h1(m.sleepMean)}`); }
    return { bars: rows.map((r) => ({ x: 0, w: L(r.sleep), y: ord.indexOf(r) * h + g(n) / 2, h: h - g(n), c: r.weekend ? "b" : "a" })), ann };
  };

  S.week = () => {
    const A = rows.filter((r) => !r.weekend), B = rows.filter((r) => r.weekend), lab = 26, h = (H - lab * 2) / n;
    const mid = (a) => mean(a.map((r) => r.bed18 + r.sleep / 2)), x1 = X(mid(A)), x2 = X(mid(B)), yB = lab * 2 + A.length * h;
    const place = (r) => (r.weekend ? yB + B.indexOf(r) * h : lab + A.indexOf(r) * h);
    return { bars: rows.map((r) => ({ ...base(r), y: place(r) + g(n) / 2, h: h - g(n) })),
      bands: [{ x: Math.min(x1, x2), w: Math.abs(x2 - x1), y: 0, h: H }],
      ann: [text(pad, 3, "평일"), text(pad, yB - lab + 3, "토·일요일", "hl"), rule(x1, lab, A.length * h), rule(x2, yB, B.length * h),
        text(x1 - 6, H + 11, `평일 ${bed18ToHhmm(mid(A))}`, "r"), text(x2 + 6, H + 11, `주말 ${bed18ToHhmm(mid(B))}`, "")] };
  };

  // 편차: 왼쪽 끝(잠든 시각)만 보이게 확대. 가운데 세로선이 평소, 띠가 ±편차
  const residX = (map) => { const max = Math.max(60, Math.ceil((Math.max(...[...map.values()].map(Math.abs)) + 8) / 30) * 30), c = W * .44; return { c, k: (c - pad * .5) / max, max }; };
  S.spread = () => {
    const { c, k } = residX(f.resid), sd = m.bedResidSd * k;
    return { bars: rows.map((r) => ({ ...base(r), x: c + f.resid.get(r) * k, w: W + 60 - (c + f.resid.get(r) * k) })),
      bands: [{ x: c - sd, w: sd * 2, y: -10, h: H + 10, top: true }], ann: [rule(c, -10, H + 10), text(c, H + 11, "평소 잠드는 시각", "c"), text(pad, H + 11, "일찍"), text(W - pad, H + 11, "늦게", "r")] };
  };

  S.ten = () => {
    const max = Math.max(...f.ten.map((x) => x.v)), h = H / 10, L = (v) => (v / max) * (W - pad - 96);
    const meI = f.tenRank - 1;
    return { bars: rows.map((r, i) => { const j = Math.min(9, Math.floor((i / n) * 10)); return { x: 0, w: L(f.ten[j].v), y: j * h + 2, h: h - 4, c: j === meI ? "b" : "a" }; }), fill: f.ten.map((t, j) => ({ x: 0, w: L(t.v), y: j * h + 2, h: h - 4, c: t.me ? "b" : "a" })),
      ann: [text(L(m.bedResidSd) + 12, meI * h + h / 2, `나 ±${Math.round(m.bedResidSd)}분`, "mid hl big"), text(L(f.ten[9].v) + 12, 9 * h + h / 2, `±${Math.round(f.ten[9].v)}분`, "mid"), text(L(f.ten[0].v) + 12, h / 2, `±${Math.round(f.ten[0].v)}분`, "mid")] };
  };

  S.change = () => {
    const { c, k } = residX(f.resid2), A = rows.filter((r) => r.date <= f.change.date), B = rows.filter((r) => r.date > f.change.date);
    const lab = 32, h = (H - lab * 2) / n, yB = lab * 2 + A.length * h, a = f.change.pre * k, b = f.change.post * k;
    return { bars: rows.map((r) => { const v = f.resid2.get(r) * k, late = r.date > f.change.date; return { x: c + v, w: W + 60 - c - v, y: (late ? yB + B.indexOf(r) * h : lab + A.indexOf(r) * h) + g(n) / 2, h: h - g(n), c: late ? "a" : "m" }; }),
      bands: [{ x: c - a, w: a * 2, y: lab, h: A.length * h, top: true }, { x: c - b, w: b * 2, y: yB, h: B.length * h, top: true }],
      ann: [text(pad, 5, `받기 전 ±${Math.round(f.change.pre)}분`, "big"), text(pad, yB - lab + 5, `받은 뒤 ±${Math.round(f.change.post)}분`, "big"), rule(c, lab, A.length * h), rule(c, yB, B.length * h), text(c, H + 11, "평소 잠드는 시각", "c"), text(pad, H + 11, "일찍"), text(W - pad, H + 11, "늦게", "r")] };
  };

  S.teen = () => {
    const t = KR_TEEN_WEEKDAY, three = [{ n: "나", v: f.wdSleep / 60, me: true }, { n: "남학생", v: t.boys }, { n: "여학생", v: t.girls }];
    const h = H / 3, L = (v) => (v / Math.max(8, ...three.map((x) => x.v))) * W;
    return { fill: three.map((x, j) => ({ x: 0, w: L(x.v), y: j * h + 3, h: h - 6, c: x.me ? "b" : "a" })),
      bars: rows.map((r, i) => { const j = Math.min(2, Math.floor((i / n) * 3)); return { x: 0, w: L(three[j].v), y: j * h + 3, h: h - 6, c: three[j].me ? "b" : "a" }; }),
      ann: three.flatMap((x, j) => [text(pad, j * h + h / 2, x.n, `mid big lite`), text(L(x.v) - 16, j * h + h / 2, `${x.v.toFixed(1)}시간`, "mid big r lite")]).concat(text(pad, H + 11, `한국 중고등학생 평일 평균, ${t.year}년`)) };
  };

  S.world = () => {
    const w = f.world, h = H / w.length, L = (v) => (v / w[0].v) * Math.min(W * .56, W - pad - 190);
    const lab = (x, i, c) => text(L(x.v) + 10, i * h + h / 2, `${esc(x.name)} ${hm(x.v)}`, `mid ${c}`);
    const kr = w.findIndex((x) => x.name === "한국"), me = f.worldRank - 1;
    const ann = [lab(w[0], 0, ""), lab(w[me], me, "hl")];
    if (kr > 0 && Math.abs(kr - me) * h > 15) ann.push(lab(w[kr], kr, ""));
    return { fill: w.map((x, i) => ({ x: 0, w: L(x.v), y: i * h + .75, h: h - 1.5, c: x.me ? "b" : x.name === "한국" ? "a" : "m" })), ann };
  };
  return { S, px };
}

// ---------------------------------------------------------------- 무대
function mount(root, f, sc) {
  const el = (s) => root.querySelector(s);
  const track = el(".rc-track"), stage = el(".rc-stage"), fig = el(".rc-fig"), plot = el(".rc-plot"), annEl = el(".rc-ann"), clock = el(".rc-clock"), picked = el(".rc-picked");
  const sceneEls = [...root.querySelectorAll(".rc-scene")], html = document.documentElement;
  const POOL = Math.max(f.rows.length, f.world.length);
  const bars = Array.from({ length: POOL }, () => { const d = document.createElement("div"); d.className = "rc-b"; plot.insertBefore(d, annEl); return d; });
  const bands = [0, 1].map(() => { const d = document.createElement("div"); d.className = "rc-band"; plot.insertBefore(d, annEl); return d; });
  const steps = sc.flatMap((s, i) => s.steps.map(([phase, state]) => ({ i, phase, state, field: s.field })));
  const STEP = 82;                                                            // 한 걸음 = 화면 높이의 82%
  track.style.height = `calc(${(steps.length - 1) * STEP}vh + 100vh)`;
  let cur = -1, geo = null, annTimer = 0, hinted = false;

  const put = (d, b) => { d.style.transform = `translate(${b.x}px,${b.y}px) scale(${Math.max(0, b.w) / 100},${Math.max(0, b.h) / 100})`; };
  function draw(state) {
    const s = geo.S[state](), n = f.rows.length;
    // 모양에 채울 막대(fill)가 따로 있으면 그 수만큼, 나머지는 같은 자리에 겹쳐 숨긴다. 밤 막대는 순서대로 모인다
    const main = s.fill || s.bars;
    bars.forEach((d, i) => {
      let b = main[i], hide = false;
      if (!b) { b = s.fill ? s.fill[i % s.fill.length] : { ...s.bars[i % n], h: 0 }; hide = true; }
      d.style.setProperty("--d", `${Math.round((b.y / Math.max(1, plot.clientHeight)) * 260)}ms`);
      d.className = `rc-b ${b.c}`; d.style.opacity = hide ? 0 : 1; put(d, b);
    });
    bands.forEach((d, i) => {
      const b = (s.bands || [])[i];
      if (b) { d.style.transform = `translate(${b.x}px,${b.y}px)`; d.style.width = `${b.w}px`; d.style.height = `${b.h}px`; d.style.opacity = 1; } else d.style.opacity = 0;
    });
    annEl.classList.remove("on");
    clearTimeout(annTimer);
    annTimer = setTimeout(() => {
      annEl.innerHTML = s.ann.map((a) => (a.k === "t" ? `<span class="${a.c}">${a.t}</span>` : `<u class="${a.c}"></u>`)).join("");
      [...annEl.children].forEach((e, i) => { const a = s.ann[i]; e.style.left = `${a.x}px`; e.style.top = `${a.y}px`; if (a.h) e.style.height = `${a.h}px`; });
      annEl.classList.add("on");
    }, cur < 0 ? 0 : 200);
  }
  function measure() {
    const pad = parseFloat(getComputedStyle(el(".rc-top")).paddingLeft) || 24;
    geo = shapes(f, plot.clientWidth, plot.clientHeight, pad);
    root.querySelectorAll(".rc-q").forEach((q) => q.parentElement.style.setProperty("--qlines", Math.max(1, Math.round(q.offsetHeight / (parseFloat(getComputedStyle(q).fontSize) * 1.26)))));
    fitNum();
  }
  // 큰 값의 높이는 모든 장에서 같고, 글자 폭(62~125%)만 달라져 단 폭에 맞는다
  function fitNum() {
    const box = el(".rc-text"), wide = innerWidth >= 900, size = wide ? Math.min(280, box.clientHeight * .36, box.clientWidth * .4) : Math.min(188, box.clientHeight * .43, stage.clientWidth * .42);
    root.querySelectorAll(".rc-num").forEach((n) => {
      n.style.setProperty("--num", `${size}px`);
      const room = n.parentElement.clientWidth;
      for (let w = 125; w >= 62; w -= 3) { n.style.fontStretch = `${w}%`; if (n.firstElementChild.offsetWidth + n.lastElementChild.offsetWidth + 10 <= room + size * .04) break; }
    });
  }
  // 글자 왼쪽 빈틈(글자 폭 비율)만큼 당겨, 큰 값의 왼쪽 끝을 아래 글줄과 맞춘다
  const LSB = { "1": .07, "±": .081, "3": .038, "2": .042, "4": .03 };
  root.querySelectorAll(".rc-num").forEach((n) => n.style.setProperty("--lsb", LSB[n.querySelector("b").textContent] || .046));
  function go(k) {
    if (k === cur) return;
    const s = steps[k];
    unpick();
    draw(s.state);
    sceneEls.forEach((e, i) => { e.classList.toggle("on", i === s.i); if (i === s.i) e.dataset.phase = s.phase; else if (i > s.i) e.dataset.phase = sc[i].steps[0][0]; });
    html.dataset.field = s.field;
    fig.classList.toggle("hint", k === 0 && !hinted);
    cur = k;
  }
  const t0 = f.m.bedMean18, t1 = f.m.wakeMean + 360;
  function onScroll() {
    const r = track.getBoundingClientRect(), vh = innerHeight, p = -r.top / (vh * STEP / 100);
    const total = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
    clock.textContent = bed18ToHhmm(t0 + (t1 - t0) * total);
    go(Math.min(steps.length - 1, Math.max(0, Math.floor(p + .45))));
  }
  // 막대를 누르면 그날이 보인다 (시간대로 늘어놓은 화면에서만)
  function unpick() { fig.classList.remove("pick"); bars.forEach((b) => b.classList.remove("sel")); }
  fig.addEventListener("click", (ev) => {
    if (steps[cur].state !== "time") return;
    const y = ev.clientY - plot.getBoundingClientRect().top, list = geo.S.time().bars;
    let best = 0; list.forEach((b, i) => { if (Math.abs(b.y + b.h / 2 - y) < Math.abs(list[best].y + list[best].h / 2 - y)) best = i; });
    if (bars[best].classList.contains("sel")) return unpick();
    unpick(); hinted = true; fig.classList.remove("hint"); bars[best].classList.add("sel"); fig.classList.add("pick");
    const d = f.rows[best];
    picked.textContent = `${md(d.date)} ${WD[d.wd]}  ${bed18ToHhmm(d.bed18)}–${minToHhmm(d.wake)}  ${hm(d.sleep)}`;
  });
  let raf = 0;
  if (stop) stop.abort();                                                     // 다시 그릴 때 앞 화면의 스크롤 처리를 끊는다
  stop = new AbortController();
  const { signal } = stop;
  addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; onScroll(); }); }, { passive: true, signal });
  let w0 = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== w0 || innerWidth > 900) { w0 = innerWidth; measure(); draw(steps[Math.max(0, cur)].state); } }, { signal });
  measure(); onScroll();
  if (document.fonts) Promise.all([document.fonts.load('600 100px "Archivo Wide"', "0123456789.±"), document.fonts.ready]).then(() => { if (!signal.aborted) { measure(); draw(steps[cur].state); } });
}

// ---------------------------------------------------------------- 무대 다음: 목표, 모든 기록
function goalsHtml(withForm, goalUntil) {
  const src = (k) => (SOURCES[k] ? `<a href="${esc(SOURCES[k].url)}" target="_blank" rel="noopener noreferrer">${esc(SOURCES[k].name)}</a>` : "");
  const goals = goalOptions();
  return `<section><h2>이제 하나만<br>바꿔 볼까요?</h2>
    <div class="rc-goals" role="radiogroup" aria-label="${goalUntil ? `${esc(goalUntil)}까지 해 볼 목표` : "해 볼 목표"}">${goals.map((g) => `<label><input type="radio" name="goal" value="${g.id}">${esc(g.text)}</label>`).join("")}</div>
    ${goals.map((g) => `<div class="rc-help" data-goal="${g.id}" hidden><h3>이렇게 시작해 보세요</h3><p class="plan">${esc(PLAN_EXAMPLES[g.id] || "")}</p>
      <ul>${(TIPS[g.id] || []).map((t) => `<li>${esc(t.text)}<br>${src(t.src)}</li>`).join("")}</ul></div>`).join("")}
    ${withForm ? `<form class="rc-form" novalidate><label for="goal-plan">나의 계획 한 줄</label>
      <input id="goal-plan" name="plan" type="text" maxlength="200" autocomplete="off" placeholder="만약 ~하면, ~한다." required>
      <p class="hp" aria-hidden="true"><label>비워 두세요 <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
      <button type="submit" disabled>제출하기</button><p class="form-msg" role="status" aria-live="polite"></p></form>` : ""}</section>`;
}
function tableHtml(f, note) {
  const { m, q } = f, o = (k, fmt) => (q[k] ? fmt(q[k].p50) : "");
  const row = (label, v, other) => (v ? `<tr><th scope="row">${label}</th><td class="me">${v}</td><td>${other || ""}</td></tr>` : "");
  const hr = (v) => `${h1(v)}시간`, mi = (v) => `±${Math.round(v)}분`;
  const t = m.trend.filter((p) => fin(p.avg7)), d = t.length > 1 ? t[t.length - 1].avg7 - t[0].avg7 : NaN;
  return `<details class="rc-all"><summary>모든 기록</summary>
    <table><thead><tr><th></th><th scope="col">나</th><th scope="col">다른 참가자</th></tr></thead><tbody>
      ${row("하루 평균 수면", fin(m.sleepMean) && hr(m.sleepMean), o("sleepMean", hr))}
      ${row("평균 잠든 시각", bed18ToHhmm(m.bedMean18))}${row("평균 일어난 시각", minToHhmm(m.wakeMean))}
      ${row("수면 중간 시각", bed18ToHhmm(m.midMean18), o("midMean18", bed18ToHhmm))}
      ${row("평일과 주말 차이", fin(m.socialJetlag) && hr(m.socialJetlag), o("socialJetlag", hr))}
      ${row("잠드는 시각 편차", fin(m.bedResidSd) && mi(m.bedResidSd), o("bedResidSd", mi))}
      ${row("일어나는 시각 편차", fin(m.wakeResidSd) && mi(m.wakeResidSd), o("wakeResidSd", mi))}
      ${row("마지막 주 잠든 시각", fin(d) && (Math.abs(d) < 1 ? "그대로" : `${Math.round(Math.abs(d))}분 ${d > 0 ? "늦어짐" : "빨라짐"}`))}
    </tbody></table>
    <table><thead><tr><th>요일 평균</th><th scope="col">잠든 시각</th><th scope="col">일어난 시각</th></tr></thead><tbody>
      ${m.byWeekday.map((w) => `<tr${w.weekday >= 5 ? ' class="we"' : ""}><th scope="row">${WD[w.weekday]}</th><td>${fin(w.bed18) ? bed18ToHhmm(w.bed18) : "–"}</td><td>${fin(w.wake) ? minToHhmm(w.wake) : "–"}</td></tr>`).join("")}</tbody></table>
    <p class="rc-src">${[WORLD_SOURCES.oecd, WORLD_SOURCES.kdca].map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>`).join("<br>")}</p></details>${note ? `<p class="rc-note">${esc(note)}</p>` : ""}`;
}

// 목표 제출: 같은 사이트로 POST(Netlify Forms "goal-submit"). 실패해도 쓴 글은 그대로 둔다
function wireGoals(root, { storageKey, checkCode }) {
  const form = root.querySelector(".rc-form"), btn = form && form.querySelector("button"), msg = form && form.querySelector(".form-msg");
  const get = (k) => { try { return storageKey && localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { if (storageKey) localStorage.setItem(k, v); } catch (e) { /* 저장 못 해도 진행 */ } };
  const chosen = () => root.querySelector('input[name="goal"]:checked');
  const ready = () => { if (form) btn.disabled = !(chosen() && form.plan.value.trim()); };
  const show = (id) => { root.querySelectorAll(".rc-help").forEach((h) => { h.hidden = h.dataset.goal !== id; }); ready(); };
  root.querySelectorAll('input[name="goal"]').forEach((r) => { if (get(storageKey) === r.value) { r.checked = true; show(r.value); } r.addEventListener("change", () => { show(r.value); set(storageKey, r.value); }); });
  if (!form) return;
  form.plan.value = get(`${storageKey}-plan`) || "";
  form.plan.addEventListener("input", () => { ready(); set(`${storageKey}-plan`, form.plan.value); });
  ready();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const c = chosen(), plan = form.plan.value.trim();
    if (!c || !plan) { msg.textContent = "목표를 고르고 계획 한 줄을 써 주세요."; return; }
    btn.disabled = true; msg.textContent = "보내는 중…";
    const g = goalOptions().find((x) => x.id === c.value);
    const ok = await submitNetlifyForm("goal-submit", { code: checkCode, goal: g ? g.text : c.value, plan, "bot-field": form.elements["bot-field"].value });
    msg.textContent = ok ? "제출했어요. 다시 내면 마지막 것으로 바뀌어요." : "보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
    ready();
  });
}

export function renderResults(el, { records, survey, classRef, storageKey, checkCode, goalUntil, feedbackDate, title = "내 생활리듬", note = "" }) {
  document.documentElement.dataset.field ||= "0";
  const f = facts(records, survey, classRef, feedbackDate);
  if (f.m.nValid < 3) {
    el.innerHTML = `<div class="rc-after"><h2>기록이<br>더 필요해요</h2><p>지금은 ${f.m.nValid}일이에요. 3일 이상 있으면 보여 줄 수 있어요.</p></div>`;
    return f.m;
  }
  const sc = scenes(f);
  el.innerHTML = `<div class="rc-track"><div class="rc-stage">
      <header class="rc-top"><span>${esc(title)}</span><span class="rc-clock" aria-hidden="true"></span></header>
      <div class="rc-text">${sc.map(sceneHtml).join("")}</div>
      <figure class="rc-fig" aria-label="날마다 잠든 시각부터 일어난 시각까지를 나타낸 막대 ${f.rows.length}개"><div class="rc-plot"><div class="rc-ann"></div></div><span class="rc-hint">막대를 눌러 보세요</span><div class="rc-picked" aria-live="polite"></div></figure>
    </div></div>
    <div class="rc-after">${goalsHtml(/^[0-9a-f]{8}$/.test(checkCode || ""), goalUntil)}${tableHtml(f, note)}</div>`;
  el.querySelectorAll(".rc-num").forEach((n) => [...n.querySelectorAll("i")].forEach((g, i) => g.style.setProperty("--i", i)));
  mount(el, f, sc);
  wireGoals(el, { storageKey, checkCode });
  return f.m;
}
