// 결과 화면. 개인 결과 페이지, 공개 자가진단, 미리보기가 쓴다. 계산은 calc.js, 그림은 recap-draw.js, 여기는 이야기 순서와 스크롤.
//
// 화면을 붙잡지 않는다. 글과 그림은 모두 제자리에 놓여 브라우저 스크롤 그대로 흐르고, 그림만 제 위치에 맞춰 모양이 바뀐다.
// 바탕색은 하룻밤이다: 저녁(주황) -> 밤(파랑) -> 깊은 밤(남색) -> 밤 -> 아침(노랑).
import { computeMetrics, cleanRecords, residSd, isoOf, dayNumber, goalOptions, bed18ToHhmm, minToHhmm, RULES } from "./calc.js";
import { PLAN_EXAMPLES, TIPS, SOURCES } from "./goals.js";
import { OECD_SLEEP, KR_TEEN_WEEKDAY, WORLD_SOURCES } from "./world.js";
import { submitNetlifyForm } from "./netlify-form.js";
import * as draw from "./recap-draw.js";

const WD = ["월", "화", "수", "목", "금", "토", "일"];
const fin = Number.isFinite;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const h1 = (min) => (Math.round(min / 6) / 10).toFixed(1);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const hm = (min) => { const t = Math.round(min), h = Math.floor(t / 60), m = t % 60; return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`; };
const md = (iso) => `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8))}일`;
const clamp = (x) => Math.min(1, Math.max(0, x));
let stop = null;

// ---------------------------------------------------------------- 이야기에 쓸 값
function facts(records, survey, ref, feedbackDate) {
  const m = computeMetrics(records);
  const all = cleanRecords(records).filter((r) => fin(r.bed18) && fin(r.sleep));
  const rows = all.slice(-21);                                                // 그림에는 마지막 21밤까지
  const f = { m, rows, q: (ref && ref.quantiles) || {} };
  const wd = all.filter((r) => !r.weekend);
  f.wdSleep = wd.length >= RULES.minWeekday ? mean(wd.map((r) => r.sleep)) : NaN;
  f.sj = Math.round(m.midWeekend18) - Math.round(m.midWeekday18);               // 화면에 나온 두 시각을 빼면 그대로 나오는 값
  const e = survey && survey.expectedWeekendDelayH;
  if (e !== null && e !== undefined && e !== "" && fin(Number(e)) && fin(m.wakeGap)) f.expect = Number(e);

  // 결과를 받기 전과 뒤: 받은 날 기록까지가 전, 다음 날부터가 뒤. 각각 5일 이상일 때만
  if (feedbackDate) {
    const pre = residSd(all.filter((r) => r.date <= feedbackDate), "bed18"), post = residSd(all.filter((r) => r.date > feedbackDate), "bed18");
    if (fin(pre) && fin(post)) f.change = { date: feedbackDate, pre, post };
  }
  // 지난주와 이번 주: 마지막 기록 날짜까지의 7일이 이번 주, 그 앞 7일이 지난주. 값은 calc.js로 한 주씩 따로 낸다(최소 기록 수도 그대로)
  if (all.length) {
    const end = all[all.length - 1].dn, week = (to) => {
      const w = computeMetrics(records.filter((r) => { const dn = dayNumber(String(r.date || "").trim()); return dn > to - 7 && dn <= to; }));
      return { sd: w.bedResidSd, sleep: w.nValid >= RULES.trendMinValues ? w.sleepMean : NaN, sj: Math.abs(Math.round(w.midWeekend18) - Math.round(w.midWeekday18)), from: isoOf(to - 6), to: isoOf(to) };
    };
    const last = week(end - 7), now = week(end);
    const rows = [["잠드는 시각 편차", "sd", (v) => [`±${Math.round(v)}`, "분"]], ["하루 평균 수면", "sleep", (v) => [h1(v), "시간"]], ["사회적 시차", "sj", draw.spell]]
      .filter(([, k]) => fin(last[k]) && fin(now[k])).map(([name, k, parts]) => ({ name, parts, last: last[k], now: now[k] }));
    if (rows.length) f.weeks = { last, now, rows };
  }
  // 21일 전체의 편차가 참가자 평균보다 작으면 "유지" 문구를 보여 준다
  const avg = ref && ref.means && ref.means.bedResidSd;
  if (fin(avg) && fin(m.bedResidSd) && m.bedResidSd < avg) f.keep = f.weeks && f.weeks.now.sd >= avg ? "back" : "on";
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
  f.krRank = f.world.findIndex((x) => x.name === "한국") + 1;
  f.range = `${md(all[0] ? all[0].date : "2000-01-01")}–${md(all.length ? all[all.length - 1].date : "2000-01-01")}`;
  return f;
}

// ---------------------------------------------------------------- 이야기
// ask 질문(아래를 넓게 비워 한 박자 쉰다), lead 그림에 바로 붙는 말, art 그림, say 답 한마디
function story(f, title) {
  const { m, q } = f, arts = [], out = [];
  let on = "night";
  const spans = (t) => t.map((x) => `<span>${x}</span>`).join("");
  const head = (cls) => (t, to = on) => { out.push(`<section class="${cls}" data-on="${on}" data-to="${to}"><h2>${spans(t)}</h2></section>`); on = to; };
  const ask = head("rc-ask"), lead = head("rc-lead");
  const say = (t, ...subs) => out.push(`<section class="rc-say" data-on="${on}">${t ? `<p class="rc-big">${spans(t)}</p>` : ""}${subs.filter(Boolean).map((x) => `<p>${x}</p>`).join("")}</section>`);
  const canvas = (a) => { arts.push(a); return `<canvas role="img" aria-label="${esc(a.label)}"></canvas>`; };
  const art = (a, over = on, next = over) => { out.push(`<figure class="rc-art" data-on="${over}">${canvas(a)}</figure>`); on = next; };

  out.push(`<section class="rc-cover" data-on="dusk"><figure class="rc-art">${canvas(draw.dusk(f))}</figure>
    <p class="rc-top"><span>${esc(title)}</span><span>${f.range}</span></p><h1>${spans(["보통 이 시각에", "잠들었어요"])}</h1>
    <p class="rc-cue"><span>아래로 내려 보세요</span><svg viewBox="0 0 40 56" aria-hidden="true"><path d="M20 3v48M4 35l16 16 16-16"/></svg></p></section>`);

  // 맨 위: 지난주의 나와 이번 주의 나
  const sd = f.weeks && fin(f.weeks.last.sd) && fin(f.weeks.now.sd) ? Math.round(f.weeks.now.sd) - Math.round(f.weeks.last.sd) : NaN;
  const than = !fin(sd) ? null : Math.abs(sd) < 5 ? ["잠드는 시각 편차는", "지난주와 비슷했어요."] : ["지난주보다", `${Math.abs(sd)}분만큼 더 ${sd < 0 ? "고르게 잤어요." : "들쭉날쭉했어요."}`];
  if (f.weeks) {
    const w = f.weeks, span = (x) => `${md(x.from)}–${md(x.to)}`;
    lead(["지난주의 나,", "이번 주의 나"], "night");
    art(draw.weeks(w));
    say(f.keep ? null : than, `지난주 ${span(w.last)}<br>이번 주 ${span(w.now)}`);
  }
  if (f.keep) say(f.keep === "on" ? ["지금 리듬을", "잘 지키고 있어요."] : ["전체로 보면", "고르게 잤어요."], f.keep === "on" ? "이대로 이어 가 보세요." : "이번 주에는 잠드는 시각이 더 달랐어요. 다음 주에는 원래 리듬으로 이어 가 보세요.");

  if (fin(m.bedResidSd)) {
    ask(["잠드는 시각은", "매일 비슷했을까요?"]);
    art(draw.spread(f));
    say(m.bedResidSd < 15 ? ["거의 같은 시각에", "잠들었어요."] : ["잠드는 시각이", "날마다 이만큼 달랐어요."]);
  }
  if (f.change) {
    const d = Math.round(f.change.post) - Math.round(f.change.pre), n = `${Math.abs(d)}분만큼 더`;
    ask(["결과를 받은 뒤로", "달라졌을까요?"], "deep");
    art(draw.change(f));
    say(Math.abs(d) < 5 ? ["거의 그대로였어요."] : [n, d < 0 ? "고르게 잤어요." : "들쭉날쭉해졌어요."]);
  }
  if (fin(f.sj)) {
    const { sj } = f;
    ask(["주말에는 시차가", "얼마나 났을까요?"], "night");
    art(draw.jetlag(f));
    say(Math.abs(sj) < 15 ? ["평일과 주말이", "거의 같았어요."] : ["주말엔 잠의 한가운데가", `이만큼 ${sj > 0 ? "늦어졌어요." : "빨라졌어요."}`],
      fin(f.expect) && m.wakeGap >= 1 && `늦잠은 ${hm(f.expect * 60)}쯤일 거라고 했는데, 실제로는 ${hm(m.wakeGap)}이었어요.`);
  }
  lead(["아침엔 이 시각에", "일어났어요"], "night");
  art(draw.dawn(f), "morning");

  ask(["하루에 얼마나", "잤을까요?"]);
  art(draw.level(f), "morning", "night");
  // 다른 참가자와의 비교는 여기 한 곳에 모아 접어 둔다. 눌러야 보인다
  if (f.ten || q.sleepMean || (fin(f.sj) && q.socialJetlag)) {
    out.push(`<details class="rc-fold" data-on="night"><summary>다른 참가자와 비교</summary>`);
    if (f.ten) {
      lead(["참가자 10명 중에", "몇 번째일까요?"], "deep");
      art(draw.rank(f));
      say(null, `고르게 잔 순서예요.<br>맨 위는 ±${Math.round(f.ten[0].v)}분, 맨 아래는 ±${Math.round(f.ten[9].v)}분.`);
    }
    const row = (name, me, o) => `<tr><th scope="row">${name}</th><td class="me">${me}</td><td>${o}</td></tr>`;
    const rows = [q.sleepMean && row("하루 평균 수면", `${h1(m.sleepMean)}시간`, `${h1(q.sleepMean.p50)}시간`),
      fin(f.sj) && q.socialJetlag && row("사회적 시차", hm(Math.abs(f.sj)), hm(q.socialJetlag.p50))].filter(Boolean);
    if (rows.length) out.push(`<section class="rc-say" data-on="${on}" data-to="night"><table><thead><tr><th></th><th scope="col">나</th><th scope="col">다른 참가자</th></tr></thead><tbody>${rows.join("")}</tbody></table></section>`);
    out.push("</details>");
    on = "night";
  }
  if (fin(f.wdSleep)) {
    const t = KR_TEEN_WEEKDAY, v = f.wdSleep / 60;
    ask(["또래는", "얼마나 잘까요?"]);
    art(draw.teens(f, t), "morning");
    say(v >= t.boys ? ["평일에 또래보다", "더 잤어요."] : v <= t.girls ? ["평일에 또래보다", "덜 잤어요."] : ["평일엔 또래와", "비슷하게 잤어요."], `한국 중고등학생 평일 평균, ${t.year}년`);
  }
  on = "morning";
  lead([`${OECD_SLEEP.length}개 나라와`, "나란히 세우면"]);
  art(draw.world(f), "morning", "dusk");
  say([`한국은 ${f.krRank}번째예요.`], "나라마다 하루 평균 수면, OECD 2021년");
  art(draw.poster(f, { title, range: f.range, rows: [
    { zone: "dusk", name: "잠든 시각", parts: [bed18ToHhmm(m.bedMean18)] },
    fin(m.bedResidSd) && { zone: "night", name: "편차", parts: [`±${Math.round(m.bedResidSd)}`, "분"] },
    fin(f.sj) && { zone: "night", name: "사회적 시차", parts: draw.spell(f.sj) },
    { zone: "night", name: "하루 평균", parts: [h1(m.sleepMean), "시간"] },
    { zone: "morning", name: "일어난 시각", parts: [minToHhmm(m.wakeMean)] },
  ].filter(Boolean) }), "dusk", "morning");
  return { html: out.join(""), arts };
}

// ---------------------------------------------------------------- 스크롤
// q: 그림이 드러난 정도. 화면 아래 끝에 닿으면 0, 가운데에 오면 다 드러난다. 내릴 때만 늘고, 멈추면 남은 만큼 스스로 채운다.
//    (멈춘 화면의 값은 언제나 진짜 값이다)
// p: 그림의 지금 위치(0 아래 ~ 1 위). 물결이 옆으로 흐르는 데 쓴다.
function mount(root, arts) {
  const { signal } = stop, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cover = root.querySelector(".rc-cover"), fields = [...document.querySelectorAll("[data-on]")], theme = document.querySelector('meta[name="theme-color"]');
  const figs = [...root.querySelectorAll(".rc-art")].map((el, i) => ({ el, cv: el.firstElementChild, c: el.firstElementChild.getContext("2d"), art: arts[i], q: 0, p: 0, seen: 0, on: false, born: 0 }));
  let W = 0, H = 0, pad = 0, dpr = Math.min(2, devicePixelRatio || 1), raf = 0, last = 0, y0 = scrollY, v = 0, rest = 0, odd = false, tick = 0, usual = 0, gaps = [], coarse = false;

  function paint(g, now) {
    g.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.c.clearRect(0, 0, W, g.h);
    g.art.draw(g.c, { W, H, h: g.h, pad, q: g.q, p: g.p, v, t: now / 1000, born: g.born ? (now - g.born) / 1000 : 0, flow: still ? 0 : (g.p - .5) * W * .4 + now * .004, still });
  }
  function measure() {
    draw.forget();
    W = root.clientWidth; H = cover.offsetHeight; pad = parseFloat(getComputedStyle(cover).paddingLeft);
    for (const g of figs) {
      g.h = Math.round(g.art.height(W, H, pad)); g.a = g.art.anchor(g.h, W, H);
      g.el.style.height = `${g.h}px`; g.cv.width = Math.round(W * dpr); g.cv.height = Math.round(g.h * dpr);
      if (g.art.measure) g.art.measure(g.el);
      paint(g, performance.now());
    }
  }
  // 느린 휴대폰: 내리는 동안의 갱신 간격이 가만히 있을 때(usual)보다 뚜렷이 길면, 멈춘 틈에 그림의 촘촘함을 한 단계 낮춘다
  function pace(gap) {
    if (gap < 250) gaps.push(gap);
    if (gaps.length < 30) return;
    const mid = gaps.sort((a, b) => a - b)[15];
    gaps = []; coarse = usual > 0 && mid > 20 && mid > usual * 1.6 && dpr > 1.2;
  }
  function frame(now) {
    raf = 0;
    const gap = now - tick, dt = Math.min(50, now - last || 16), y = scrollY, dy = Math.abs(y - y0);
    tick = now;
    if (dy > 2) pace(gap);
    if (rest > 500 && dy < 1) {                                               // 멈춰 있을 땐 절반만 그린다
      if (coarse) { coarse = false; dpr = dpr > 1.5 ? 1.5 : 1.2; measure(); }
      if ((odd = !odd)) { raf = requestAnimationFrame(frame); return; }
      if (gap < 60) usual += (gap - usual) * (usual ? .1 : 1);                // 바로 앞 갱신에서 아무것도 그리지 않았으니 이 기기의 원래 간격이다
    }
    last = now; y0 = y; rest = dy < 1 ? rest + dt : 0;
    v += (Math.min(1, dy / dt / 2.5) - v) * (1 - Math.exp(-dt / 180));
    let any = false;
    for (const g of figs) {
      if (!g.on) continue;
      any = true;
      if (!g.born) g.born = now;
      const r = g.el.getBoundingClientRect(), at = clamp((innerHeight - r.top - g.a) / innerHeight), auto = rest > 160 && at > .03;
      g.seen = Math.max(g.seen, auto ? 1 : at);
      g.q += (g.seen - g.q) * (1 - Math.exp(-dt / (g.seen > at + .1 ? 700 : 70)));
      g.p += (at - g.p) * (1 - Math.exp(-dt / 70));
      if (r.top < innerHeight + 40 && r.bottom > -40) paint(g, now);
    }
    if (any) raf = requestAnimationFrame(frame);
  }
  measure();
  const near = new IntersectionObserver((es) => { for (const e of es) figs.find((g) => g.el === e.target).on = e.isIntersecting; if (!raf && !still) raf = requestAnimationFrame(frame); }, { rootMargin: "20% 0px" });
  figs.forEach((g) => near.observe(g.el));
  // 화면 맨 위에 닿은 색면을 브라우저 테두리 색으로
  let tinted = 0;
  const tint = () => {
    tinted = 0;
    const x = fields.find((e) => { const r = e.getBoundingClientRect(); return r.top <= 1 && r.bottom > 1; });
    if (!x || document.documentElement.dataset.field === x.dataset.on) return;
    document.documentElement.dataset.field = x.dataset.on;
    if (theme) theme.content = getComputedStyle(document.body).backgroundColor;
  };
  addEventListener("scroll", () => { if (!tinted) tinted = setTimeout(tint, 120); }, { passive: true, signal });
  let w0 = innerWidth, late = 0;
  addEventListener("resize", () => { if (innerWidth === w0 && innerWidth < 900) return; w0 = innerWidth; clearTimeout(late); late = setTimeout(measure, 80); }, { signal });
  if (document.fonts) Promise.all([document.fonts.load('800 40px "Wanted Sans Variable"', draw.CANVAS_TEXT), document.fonts.ready]).then(() => { if (!signal.aborted) measure(); });

  // 첫 화면: 내릴 때까지 화면이 스스로 살짝 올라갔다 내려와 아래가 있음을 보여 준다
  let timer = 0, nudge = null;
  const hint = () => {
    if (signal.aborted || scrollY > 10) return;
    if (!document.hidden) nudge = root.animate({ transform: ["none", `translateY(${-Math.round(H * .17)}px)`, "none"], easing: ["cubic-bezier(.5,0,.2,1)", "cubic-bezier(.5,0,.3,1)", "linear"], offset: [0, .45, 1] }, 1700);
    timer = setTimeout(hint, 4800);
  };
  // 올라가 있는 동안 손이 닿으면 그 높이가 그대로 스크롤 위치가 된다. 화면이 되돌아오며 손가락과 다투지 않는다
  const grab = () => {
    if (!nudge || nudge.playState !== "running") return;
    const up = Math.round(-new DOMMatrix(getComputedStyle(root).transform).m42);
    nudge.cancel(); nudge = null;
    if (up > 0) scrollBy(0, up);
  };
  for (const e of ["touchstart", "wheel", "keydown"]) addEventListener(e, grab, { passive: true, signal });
  if (!still) timer = setTimeout(hint, 3200);
  signal.addEventListener("abort", () => { near.disconnect(); cancelAnimationFrame(raf); [timer, late, tinted].forEach(clearTimeout); });
}

// ---------------------------------------------------------------- 이야기 다음: 목표, 모든 기록
function goalsHtml(withForm, goalUntil) {
  const src = (k) => (SOURCES[k] ? `<a href="${esc(SOURCES[k].url)}" target="_blank" rel="noopener noreferrer">${esc(SOURCES[k].name)}</a>` : "");
  const goals = goalOptions();
  return `<section><h2><span>이제 하나만</span><span>바꿔 볼까요?</span></h2>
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
      ${row("사회적 시차", fin(f.sj) && hm(Math.abs(f.sj)), o("socialJetlag", hm))}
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
  if (stop) stop.abort();                                                     // 다시 그릴 때 앞 화면의 스크롤 처리를 끊는다
  stop = new AbortController();
  document.documentElement.dataset.field = "dusk";
  const f = facts(records, survey, classRef, feedbackDate);
  if (f.m.nValid < 3) {
    el.innerHTML = `<div class="rc-after" data-on="dusk"><h2><span>기록이</span><span>더 필요해요</span></h2><p>지금은 ${f.m.nValid}일이에요. 3일 이상 있으면 보여 줄 수 있어요.</p></div>`;
    return f.m;
  }
  const { html, arts } = story(f, title);
  el.innerHTML = `<div class="rc-flow">${html}</div>
    <div class="rc-after" data-on="morning">${goalsHtml(/^[0-9a-f]{8}$/.test(checkCode || ""), goalUntil)}${tableHtml(f, note)}</div>`;
  mount(el.firstElementChild, arts);
  wireGoals(el, { storageKey, checkCode });
  return f.m;
}
