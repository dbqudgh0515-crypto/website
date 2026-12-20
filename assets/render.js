// 결과 화면 그리기. 개인 결과 페이지와 공개 자가진단이 같이 쓴다.
// 좁은 단 하나에 섹션을 얇은 가로줄로 나눈다. 섹션 제목은 그 섹션이 말하는 내용을 문장으로 쓴다.
// 색: 평일 막대는 흐린 회갈색, 토·일요일 막대는 아이보리, 나는 포인트 색 하나. 움직임은 motion.js.
import {
  computeMetrics, compareToClass, templateText, goalOptions, cleanRecords, residSd,
  bed18ToHhmm, minToHhmm, RULES,
} from "./calc.js";
import { animateResults } from "./motion.js";
import { PLAN_EXAMPLES, TIPS, SOURCES } from "./goals.js";
import { OECD_SLEEP, KR_TEEN_WEEKDAY, WORLD_SOURCES } from "./world.js";
import { submitNetlifyForm } from "./netlify-form.js";

const WD = ["월", "화", "수", "목", "금", "토", "일"];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fin = Number.isFinite;
const hours1 = (min) => (Math.round(min / 6) / 10).toFixed(1);
const card = (title, body, cls = "") => `<section class="rc${cls ? " " + cls : ""}"><h2 class="rc-title">${title}</h2>${body}</section>`;
const more = (label, html) => html ? `<details class="more"><summary>${label}</summary>${html}</details>` : "";
const num = (v, dec, text) => `<span class="countup" data-to="${v}" data-dec="${dec}">${text ?? v}</span>`;

// "7시간 51분"처럼. 1시간이 안 되면 "17분", 딱 떨어지면 "8시간"
function hm(min) {
  const t = Math.round(min), h = Math.floor(t / 60), mi = t % 60;
  if (!h) return `${mi}분`;
  return mi ? `${h}시간 ${mi}분` : `${h}시간`;
}

// ---------------------------------------------------------------- 시간 막대 (18:00 ~ 다음 날 12:00)
// 막대 하나 = 하룻밤. 왼쪽 끝 잠든 시각, 오른쪽 끝 일어난 시각. 위치는 % 로 넣고 motion.js가 자라게 한다.
const AX = 1080;
const pct = (m18) => Math.min(100, Math.max(0, (m18 / AX) * 100)).toFixed(2);
const axis = `<div class="tl-axis" aria-hidden="true"><span>18시</span><span>0시</span><span>6시</span><span>12시</span></div>`;
function tlRow(label, bed18, sleep, kind, extra = "") {
  if (!fin(bed18) || !fin(sleep)) return `<div class="tl-row"><span class="tl-lab ${kind}">${label}</span><span class="tl-track"></span></div>`;
  return `<div class="tl-row"><span class="tl-lab ${kind}">${label}</span><span class="tl-track">
    <i class="tl-bar ${kind}" data-x="${pct(bed18)}" data-w="${(pct(bed18 + sleep) - pct(bed18)).toFixed(2)}"${extra}></i></span></div>`;
}

// ---------------------------------------------------------------- 1. 밤 카드: 내 기록 전체
function nightCard(m, rows, feedbackDate) {
  const valid = rows.filter((r) => fin(r.bed18) && fin(r.sleep));
  const list = valid.slice(-21);                         // 너무 길면 최근 3주만
  const bars = list.map((r) => tlRow(WD[r.wd], r.bed18, r.sleep, r.weekend ? "we" : "wd")
    + (feedbackDate && r.date === feedbackDate ? `<div class="tl-mark"><span>${Number(feedbackDate.slice(5, 7))}/${Number(feedbackDate.slice(8))} 결과 받음</span></div>` : "")).join("");
  const more = valid.length > list.length ? `<p class="aside">최근 ${list.length}일</p>` : "";
    return `<section class="rc rn">
    <h2 class="rc-title">날마다 잠든 시간</h2>
    <p class="aside">${m.nValid}일 · 막대는 잠든 시각부터 일어난 시각까지</p>
    <div class="tl" role="img" aria-label="날짜별 잠든 시각과 일어난 시각 막대">${bars}${axis}</div>${more}
    <dl class="stats">
      <div><dt>평균 잠든 시각</dt><dd>${bed18ToHhmm(m.bedMean18)}</dd></div>
      <div><dt>평균 일어난 시각</dt><dd>${minToHhmm(m.wakeMean)}</dd></div>
      ${fin(m.bedResidSd) ? `<div><dt>취침 시각 편차</dt><dd>±${num(Math.round(m.bedResidSd), 0)}분</dd></div>` : ""}
    </dl>
  </section>`;
}

// ---------------------------------------------------------------- 2. 평일과 주말
function weekCard(m, rows) {
  const g = (we) => rows.filter((r) => r.weekend === we && fin(r.bed18) && fin(r.sleep));
  const wd = g(false), we = g(true);
  const avg = (a, k) => a.reduce((s, r) => s + r[k], 0) / a.length;
  let head, body = "";
  if (wd.length >= RULES.minWeekday && we.length >= RULES.minWeekend) {
    const bWd = avg(wd, "bed18"), sWd = avg(wd, "sleep"), bWe = avg(we, "bed18"), sWe = avg(we, "sleep");
    const sj = m.socialJetlagSigned;
    head = "평일과 토·일요일";
    // 주말 막대는 평일 자리에서 출발해 주말 자리로 옮겨 간다(motion.js: data-from)
    body += `<div class="tl tl-week">
      ${tlRow("평일", bWd, sWd, "wd")}
      ${tlRow("토·일", bWe, sWe, "we", ` data-from="${pct(bWd)}"`)}${axis}</div>
      <div class="wk-nums">
        <div><span class="wk-k"><span class="wk-l wd">평일</span><span class="wk-s">${hm(sWd)}</span></span><span class="wk-v">${bed18ToHhmm(bWd)} – ${minToHhmm(bWd + sWd - 360)}</span></div>
        <div><span class="wk-k"><span class="wk-l we">토·일요일</span><span class="wk-s">${hm(sWe)}</span></span><span class="wk-v">${bed18ToHhmm(bWe)} – ${minToHhmm(bWe + sWe - 360)}</span></div>
      </div>`;
  } else {
    head = "평일과 주말 비교";
    body += `<p class="rc-empty">평일 ${RULES.minWeekday}일, 주말 ${RULES.minWeekend}일 이상 기록하면 보여 줘요.</p>`;
  }
  const days = m.byWeekday.map((w) => `<tr class="${w.weekday >= 5 ? "we" : "wd"}"><th scope="row">${WD[w.weekday]}</th>
    <td>${fin(w.bed18) ? bed18ToHhmm(w.bed18) : "–"}</td><td>${fin(w.wake) ? minToHhmm(w.wake) : "–"}</td></tr>`).join("");
  if (m.byWeekday.some((w) => fin(w.bed18) || fin(w.wake))) {
    body += more("요일별 평균 보기", `<table class="days"><thead><tr><th></th><th scope="col">그날 밤 잠든 시각</th><th scope="col">그날 아침 일어난 시각</th></tr></thead><tbody>${days}</tbody></table>`);
  }
  return card(head, body);
}

// ---------------------------------------------------------------- 3. 다른 참가자 사이에서 내 자리
// 회색 띠: 참가자 가운데 80%(10~90%), 진한 회색: 가운데 50%(25~75%), 세로줄: 가운데값, 점: 나.
// 막대 양 끝은 참가자 10% 값과 90% 값보다 조금 넓게 잡는다. (참가자 값은 분위수뿐, 개인 값 없음)
function classCard(m, cls, ref) {
  if (!ref || !cls) return "";
  const q = ref.quantiles || {};
  const rowsDef = [
    ["수면 시간", "sleepMean", m.sleepMean, (v) => `${hours1(v)}시간`, "짧음", "김"],
    ["취침 시각 편차", "bedResidSd", m.bedResidSd, (v) => `±${Math.round(v)}분`, "작음", "큼"],
    ["기상 시각 편차", "wakeResidSd", m.wakeResidSd, (v) => `±${Math.round(v)}분`, "작음", "큼"],
    ["수면 중간 시각", "midMean18", m.midMean18, (v) => bed18ToHhmm(v), "이름", "늦음"],
    ["평일·주말 차이", "socialJetlag", m.socialJetlag, (v) => `${hours1(v)}시간`, "작음", "큼"],
  ];
  const one = ([label, key, v, fmt, lo, hi]) => {
    const qq = q[key];
    if (!qq || !fin(v)) return "";
    const pad = (qq.p90 - qq.p10) * 0.35 || 1;
    const min = Math.min(qq.p10 - pad, v), max = Math.max(qq.p90 + pad, v);
    const p = (x) => (((x - min) / (max - min)) * 100).toFixed(2);
    return `<div class="cp">
      <div class="cp-top"><span class="cp-l">${label}</span><span class="cp-v">${fmt(v)}</span></div>
      <div class="cp-bar" role="img" aria-label="${label}: 나 ${fmt(v)}, 참가자 가운데값 ${fmt(qq.p50)}">
        <i class="cp-80" data-x="${p(qq.p10)}" data-w="${(p(qq.p90) - p(qq.p10)).toFixed(2)}"></i>
        <i class="cp-50" data-x="${p(qq.p25)}" data-w="${(p(qq.p75) - p(qq.p25)).toFixed(2)}"></i>
        <i class="cp-mid" data-x="${p(qq.p50)}"></i>
        <i class="cp-me" data-x="${p(v)}"></i>
      </div>
      <div class="cp-ends"><span>${lo}</span><span>참가자 가운데 ${fmt(qq.p50)}</span><span>${hi}</span></div>
    </div>`;
  };
  const main = one(rowsDef[1]), rest = [0, 2, 3, 4].map((i) => one(rowsDef[i])).join("");
  if (!main && !rest) return "";
  const s = cls.similar;
  const sim = s && s.count !== null && s.count >= RULES.minSimilarCount
    ? `<p class="cp-sim">나와 리듬이 비슷한 참가자 <b>${num(s.count, 0)}명</b> / ${s.n}명</p>`
    : "";
  return card(`다른 참가자 ${ref.n}명과 나란히`, `<div class="cp-legend" aria-hidden="true"><span><i class="lg-me"></i>나</span><span><i class="lg-50"></i>참가자 가운데 절반</span><span><i class="lg-80"></i>참가자 80%</span></div>
    ${main}${sim}${more("다른 항목도 보기", rest)}`);
}

// ---------------------------------------------------------------- 4. 내 생각과 기록
function selfCard(m, cls, survey) {
  if (!survey) return "";
  let body = "";
  const s = Number(survey.selfRegularity);
  if (s >= 1 && s <= 5 && cls && fin(cls.bedSdPct)) {
    const think = ((s - 1) / 4) * 100, real = 100 - cls.bedSdPct;
    const c = (x) => Math.min(97, Math.max(3, x)).toFixed(1);
    body += `<div class="sv"><p class="sv-l">생활 규칙성</p>
      <div class="sv-bar" role="img" aria-label="내 생각 ${s}점, 기록으로 본 위치 ${Math.round(real)}">
        <i class="sv-think" data-x="${c(think)}"><span>생각</span></i><i class="sv-real" data-x="${c(real)}"><span>기록</span></i></div>
      <div class="cp-ends"><span>덜 규칙적</span><span>더 규칙적</span></div></div>`;
  }
  const e = Number(survey.expectedWeekendDelayH);
  if (survey.expectedWeekendDelayH !== null && survey.expectedWeekendDelayH !== undefined && survey.expectedWeekendDelayH !== "" && fin(e) && fin(m.wakeGap)) {
    body += `<div class="sv"><p class="sv-l">주말에 늦게 일어나는 시간</p>
      <div class="sv-two"><div><span class="sv-k">생각</span><b>${e.toFixed(1)}시간</b></div><div><span class="sv-k">기록</span><b>${num((m.wakeGap / 60).toFixed(1), 1)}시간</b></div></div></div>`;
  }
  if (!body) return "";
  const head = "생각과 기록";
  return card(head, body);
}

// ---------------------------------------------------------------- 5. 취침 시각 추세
function trendCard(m) {
  const pts = m.trend;
  const ys = pts.flatMap((p) => [p.bed18, p.avg7]).filter(fin);
  if (pts.length < RULES.trendWindow || !ys.length) return card("취침 시각 추세", `<p class="rc-empty">${RULES.trendWindow}일 이상 기록하면 보여 줘요.</p>`);
  const W = 320, H = 180, L = 46, R = 6, T = 8, B = 26;
  const lo = Math.floor((Math.min(...ys) - 15) / 60) * 60, hi = Math.ceil((Math.max(...ys) + 15) / 60) * 60;
  const x = (i) => L + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - L - R));
  const y = (v) => T + ((v - lo) / (hi - lo)) * (H - T - B);           // 아래로 갈수록 늦게 잠
  let g = "";
  const step = hi - lo > 360 ? 120 : 60;
  for (let v = lo; v <= hi; v += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${bed18ToHhmm(v)}</text>`;
  const ticks = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  ticks.forEach((i, j) => { g += `<text x="${x(i)}" y="${H - 2}" text-anchor="${["start", "middle", "end"][j]}">${pts[i].date.slice(5).replace("-", "/")}</text>`; });
  const wdOf = (iso) => { const d = new Date(iso + "T00:00:00Z").getUTCDay(); return d === 0 || d === 6; };
  const dots = pts.map((p, i) => (fin(p.bed18) ? `<circle class="dot${wdOf(p.date) ? " we" : ""}" cx="${x(i).toFixed(1)}" cy="${y(p.bed18).toFixed(1)}" r="4"/>` : "")).join("");
  const segs = [];
  let seg = null;
  pts.forEach((p, i) => {
    if (!fin(p.avg7)) { seg = null; return; }
    if (!seg) { seg = { d: "" }; segs.push(seg); }
    seg.d += `${seg.d ? "L" : "M"}${x(i).toFixed(1)},${y(p.avg7).toFixed(1)}`;
  });
  const lines = segs.map((s) => `<path class="trend" d="${s.d}"/>`).join("");
  const head = "날짜별 잠든 시각";
  return card(head, `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="날짜별 취침 시각과 7일 평균">${g}${lines}${dots}</svg>
    <div class="legend"><span><i class="ld"></i>평일</span><span><i class="ld we"></i>토·일요일</span><span><i class="ll"></i>7일 평균</span></div>`);
}

// ---------------------------------------------------------------- 5-1. 결과를 받은 뒤 (결과 받은 날을 알 때만)
// 받은 날(k일차) 기록까지가 받기 전, 다음 날부터가 받은 뒤(사전등록 3장: 후 구간은 k+1일차부터).
// 각 구간 5일 이상일 때만 보여 준다(사전등록 6장 최소 기록 수).
function changeOf(rows, feedbackDate) {
  if (!feedbackDate) return null;
  const pre = rows.filter((r) => r.date <= feedbackDate && fin(r.bed18)), post = rows.filter((r) => r.date > feedbackDate && fin(r.bed18));
  if (pre.length < 5 || post.length < 5) return null;
  const sj = (rs) => {
    const wd = rs.filter((r) => !r.weekend && fin(r.sleep)), we = rs.filter((r) => r.weekend && fin(r.sleep));
    if (!wd.length || !we.length) return NaN;
    const mid = (a) => a.reduce((s, r) => s + r.bed18 + r.sleep / 2, 0) / a.length;
    return Math.abs(mid(we) - mid(wd));
  };
  const avg = (rs, k) => { const v = rs.filter((r) => fin(r[k])).map((r) => r[k]); return v.reduce((s, x) => s + x, 0) / v.length; };
  return { pre: { n: pre.length, sd: residSd(pre, "bed18"), sleep: avg(pre, "sleep"), sj: sj(pre) },
    post: { n: post.length, sd: residSd(post, "bed18"), sleep: avg(post, "sleep"), sj: sj(post) } };
}
function changeCard(c) {
  if (!c) return "";
  const row = (label, a, b, fmt, max) => {
    if (!fin(a) || !fin(b)) return "";
    const w = (v) => Math.max(2, Math.min(100, (v / max) * 100)).toFixed(1);
    return `<div class="ch">
      <p class="ch-l">${label}</p>
      <div class="ch-row"><span class="ch-k">받기 전</span><span class="ch-track"><i class="ch-bar before" data-x="0" data-w="${w(a)}"></i></span><span class="ch-v">${fmt(a)}</span></div>
      <div class="ch-row"><span class="ch-k">받은 뒤</span><span class="ch-track"><i class="ch-bar after" data-x="0" data-w="${w(b)}"></i></span><span class="ch-v">${fmt(b)}</span></div>
    </div>`;
  };
  return card("결과를 받기 전과 뒤", `<p class="aside">받기 전 ${c.pre.n}일 · 받은 뒤 ${c.post.n}일</p>
    ${row("잠드는 시각 편차", c.pre.sd, c.post.sd, (v) => `±${Math.round(v)}분`, Math.max(c.pre.sd, c.post.sd) * 1.15)}
    ${row("평일·주말 차이", c.pre.sj, c.post.sj, (v) => `${hours1(v)}시간`, Math.max(c.pre.sj, c.post.sj) * 1.15)}
    ${row("하루 평균 수면", c.pre.sleep, c.post.sleep, (v) => `${hours1(v)}시간`, 600)}`);
}

// ---------------------------------------------------------------- 6. 목표
function goalHelp(g) {
  const tips = TIPS[g.id] || [];
  const tip = (t) => {
    const s = SOURCES[t.src];
    if (!s) return "";
    return `<li>${esc(t.text)}<span class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"
      aria-label="출처: ${esc(s.name)}, ${esc(s.lang)} 페이지, 새 탭에서 열려요">출처: ${esc(s.name)}</a><span class="lang">${esc(s.lang)}</span></span></li>`;
  };
  const list = tips.length ? `<p class="help-title">도움이 되는 방법</p><ul class="tips">${tips.map(tip).join("")}</ul>` : "";
  return `<div class="goal-help" data-goal="${g.id}" hidden>
    <p class="help-title">실천 계획 예시</p><p class="plan-line">${esc(PLAN_EXAMPLES[g.id] || "")}</p>${list}</div>`;
}

// withForm이면(개인 결과 페이지) 이 페이지 안에서 목표와 실천 계획 한 줄을 제출한다(Netlify Forms "goal-submit").
// goalUntil(예: "12월 6일")이 있으면 목표 기간을 조사 끝날까지로 적는다.
function goalCard(storageKey, withForm, goalUntil) {
  const goals = goalOptions();
  let saved = null;
  try { saved = storageKey ? localStorage.getItem(storageKey) : null; } catch (e) { saved = null; }
  const radios = goals.map((g) => `<label><input type="radio" name="goal" value="${g.id}" ${saved === g.id ? "checked" : ""}><span>${esc(g.text)}</span></label>`).join("");
  const submit = withForm
    ? `<form class="goal-form" novalidate>
      <label class="field-label" for="goal-plan">실천 계획 한 줄 <span class="req">필수</span></label>
      <input id="goal-plan" name="plan" type="text" maxlength="200" autocomplete="off" placeholder="만약 ~하면, ~한다." required>
      <p class="hp" aria-hidden="true"><label>비워 두세요 <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
      <button type="submit" class="primary goal-submit" disabled>목표와 계획 제출하기</button>
      <p class="form-msg" role="status" aria-live="polite"></p>
    </form>`
    : "";
  const title = goalUntil ? `${esc(goalUntil)}까지 해 볼 것 하나` : "이번 주에 해 볼 것 하나";
  return card(title, `<div class="goals">${radios}</div>${goals.map(goalHelp).join("")}${submit}`, "goal");
}

// ---------------------------------------------------------------- 7. 세계와 비교
function srcLink(s) {
  return `<span class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"
    aria-label="출처: ${esc(s.name)}, ${esc(s.lang)} 자료, 새 탭에서 열려요">출처: ${esc(s.name)}</a><span class="lang">${esc(s.lang)}</span></span>`;
}
function worldCard(m, rows) {
  if (!fin(m.sleepMean)) return "";
  const list = OECD_SLEEP, mine = m.sleepMean;
  const all = list.map((c) => ({ ...c })).concat({ name: "나", min: mine, me: true }).sort((a, b) => b.min - a.min);
  const kr = list.find((c) => c.name === "한국");
  const top = list[0];
  const lo = 360, hi = Math.max(top.min, mine);
  const w = (v) => Math.min(100, Math.max(3, ((v - lo) / (hi - lo)) * 100)).toFixed(1);
  const li = (r, i) => `<li class="lb-row${r.me ? " me" : ""}${r.name === "한국" ? " kr" : ""}"><span class="lb-rank">${i + 1}</span>`
    + `<span class="lb-name">${esc(r.name)}</span><span class="lb-time">${hm(r.min)}</span><span class="lb-bar"><i data-w="${w(r.min)}"></i></span></li>`;
  const wd = rows.filter((r) => !r.weekend && fin(r.sleep)).map((r) => r.sleep);
  const myWd = wd.length >= RULES.minWeekday ? wd.reduce((s, x) => s + x, 0) / wd.length : NaN;
  const t = KR_TEEN_WEEKDAY;
  const teen = `<div class="teen"><p class="aside">평일 평균 수면 · 청소년건강행태조사 ${t.year}</p>
    <div class="teen-row">${fin(myWd) ? `<div class="me"><span>나</span><b>${(myWd / 60).toFixed(1)}시간</b></div>` : ""}
    <div><span>남학생</span><b>${t.boys.toFixed(1)}시간</b></div><div><span>여학생</span><b>${t.girls.toFixed(1)}시간</b></div></div></div>`;
  return card("한국 중고등학생과 비교", `
    ${teen}
    ${more("나라 순위 보기", `<ol class="lb" aria-label="하루 평균 수면이 긴 순서, 나를 넣은 표">${all.map(li).join("")}</ol>
    <p class="rc-foot">나라별: 15~64세, 1998~2019년 조사(한국 ${kr.year}년)</p>`)}
    <div class="srcs">${srcLink(WORLD_SOURCES.oecd)}${srcLink(WORLD_SOURCES.kdca)}</div>`, "world");
}

// ---------------------------------------------------------------- 쉬어 가는 질문
// 중요한 내용 앞에서 한 번 멈춘다. 화면 대부분을 질문 한 줄만 차지하고, 스크롤하면 답(다음 섹션)이 나온다.
const ask = (q) => `<section class="ask"><p>${q}</p></section>`;

// 한 화면에 질문, 큰 숫자, 문장 하나 (화면 전체, 밝은 바탕). 질문이 먼저 보이고 숫자가 0부터 올라온 뒤 문장이 뜬다.
// 자세한 그래프는 그다음 섹션에 둔다. value는 숫자(글자), dec은 소수 자리, unit은 숫자 뒤 단위.
const hit = (q, value, dec, unit, line, sub = "") => `<section class="hit">
  <p class="hit-q">${q}</p>
  <p class="hit-n"><span class="countup" data-to="${value}" data-dec="${dec}">${value}</span><small>${unit}</small></p>
  <p class="hit-t">${line}</p>${sub ? `<p class="hit-s">${sub}</p>` : ""}</section>`;

// 섹션마다 한 화면에 쓸 질문·숫자·문장. 계산할 수 없으면 없음(그 섹션은 질문 화면 + 자세히).
// 숫자의 뜻은 건강 기준이 아니라 다른 참가자와의 비교로 붙인다(진단하지 않는다).
function hits(m, cls, survey, ref, rows, change) {
  const out = {};
  const q = ref && ref.quantiles ? ref.quantiles : {};
  if (fin(m.sleepMean)) {
    const mid = q.sleepMean ? ` · 다른 참가자 가운데 ${hours1(q.sleepMean.p50)}시간` : "";
    out.night = hit(`지난 ${m.nValid}일, 하루에 몇 시간이나 잤을까요?`, hours1(m.sleepMean), 1, "시간", "하루 평균 잔 시간이에요.",
      `보통 ${bed18ToHhmm(m.bedMean18)}에 자고 ${minToHhmm(m.wakeMean)}에 일어났어요${mid}`);
  }
  const sj = m.socialJetlagSigned;
  if (fin(sj)) {
    const qq = "평일과 주말, 잠드는 시간이 얼마나 달랐을까요?";
    const mid = q.socialJetlag ? `다른 참가자 가운데 ${hours1(q.socialJetlag.p50)}시간` : "";
    out.week = Math.abs(sj) < 30
      ? hit(qq, Math.round(Math.abs(sj)), 0, "분", "평일과 주말이 거의 같았어요.", mid)
      : hit(qq, hours1(Math.abs(sj)), 1, "시간", `주말엔 ${sj > 0 ? "늦게 자고 늦게" : "일찍 자고 일찍"} 일어났어요.`, mid);
  }
  if (cls && ref && fin(cls.bedSdPct)) {
    const n = Math.max(1, Math.min(9, Math.round((100 - cls.bedSdPct) / 10)));   // 분위수 보간이라 양 끝(0명, 10명)은 쓰지 않는다
    out.cls = hit("다른 참가자들 사이에서 나는 어디쯤일까요?", n, 0, "명",
      "다른 참가자 10명 중, 나보다 잠드는 시각이 들쭉날쭉한 사람이에요.", fin(m.bedResidSd) ? `내 취침 시각 편차 ±${Math.round(m.bedResidSd)}분` : "");
  }
  const e = survey ? Number(survey.expectedWeekendDelayH) : NaN;
  const hasE = survey && survey.expectedWeekendDelayH !== "" && survey.expectedWeekendDelayH !== null && survey.expectedWeekendDelayH !== undefined;
  if (hasE && fin(e) && fin(m.wakeGap)) {
    const d = m.wakeGap / 60 - e;
    if (Math.abs(d) >= 0.3) out.self = hit("내가 생각한 나와 기록 속 나는 같았을까요?", Math.abs(d).toFixed(1), 1, "시간",
      `주말 늦잠, 생각보다 ${d > 0 ? "길었어요" : "짧았어요"}.`, `생각 ${e.toFixed(1)}시간 → 기록 ${(m.wakeGap / 60).toFixed(1)}시간`);
  }
  const pts = m.trend.filter((p) => fin(p.avg7));
  if (pts.length >= 2) {
    const d = pts[pts.length - 1].avg7 - pts[0].avg7;
    const qq = "잠드는 시각은 날이 갈수록 어떻게 움직였을까요?";
    out.trend = Math.abs(d) < 10
      ? hit(qq, Math.round(Math.abs(d)), 0, "분", "처음 일주일과 마지막 일주일이 거의 같았어요.")
      : hit(qq, Math.round(Math.abs(d)), 0, "분", `처음 일주일보다 마지막 일주일에 ${d > 0 ? "늦게" : "일찍"} 잠들었어요.`, "7일 평균으로 본 차이");
  }
  if (change && fin(change.pre.sd) && fin(change.post.sd)) {
    const d = change.post.sd - change.pre.sd;
    out.change = hit("결과를 받은 뒤, 달라졌을까요?", Math.round(Math.abs(d)), 0, "분",
      Math.abs(d) < 5 ? "잠드는 시각 편차가 거의 그대로였어요." : `잠드는 시각 편차가 ${d < 0 ? "줄었어요" : "늘었어요"}.`,
      `받기 전 ±${Math.round(change.pre.sd)}분 → 받은 뒤 ±${Math.round(change.post.sd)}분`);
  }
  if (fin(m.sleepMean)) {
    const rank = OECD_SLEEP.filter((c) => c.min > m.sleepMean).length + 1;
    const kr = OECD_SLEEP.findIndex((c) => c.name === "한국") + 1;
    out.world = hit("다른 나라 사람들과 비교하면 어떨까요?", rank, 0, "번째",
      `OECD ${OECD_SLEEP.length}개 나라 사이에 넣고 오래 자는 순서로 센 자리예요.`, `한국은 ${OECD_SLEEP.length}개 나라 중 ${kr}번째`);
  }
  return out;
}

// ---------------------------------------------------------------- 8. 정리: 핵심 문장을 한 줄씩
function closingCard(text) {
  const lines = String(text || "").split(/(?<=\.)\s+/).map((x) => x.trim()).filter(Boolean);
  if (!lines.length) return "";
  return `<section class="rc closing"><h2 class="visually-hidden">정리</h2>${lines.map((l) => `<p class="line">${esc(l)}</p>`).join("")}</section>`;
}

// ---------------------------------------------------------------- 그리기
// feedbackDate("YYYY-MM-DD", 결과를 받은 날)를 주면 기록 그래프에 그날을 표시하고 "결과를 받기 전과 뒤" 섹션을 더한다.
export function renderResults(el, { records, survey, classRef, feedbackText, storageKey, checkCode, goalUntil, feedbackDate }) {
  const m = computeMetrics(records);
  if (m.nValid < 3) {
    el.innerHTML = card("기록이 더 필요해요", `<p>쓸 수 있는 기록이 ${m.nValid}일이에요. 3일 이상 넣어 주세요.</p>
      <p class="rc-foot">18:00~06:00 밖에 잠들었거나 3시간 미만·14시간 넘게 잔 날은 빠져요.</p>`);
    return m;
  }
  const rows = cleanRecords(records);
  const cls = compareToClass(m, classRef);
  const text = feedbackText || templateText(m, cls);
  const goals = goalOptions();
  const formOk = /^[0-9a-f]{8}$/.test(checkCode || "");      // 개인 결과 페이지에서만 확인 코드가 있다
  const days = m.nValid;
  const change = changeOf(rows, feedbackDate);
  const h = hits(m, cls, survey, classRef, rows, change);
  // [질문, 한 화면(질문+숫자), 자세히]. 숫자 화면이 있으면 질문은 그 안에 들어가고, 없으면 질문 화면을 따로 둔다.
  const parts = [
    [`지난 ${days}일,<br>하루에 몇 시간이나 잤을까요?`, h.night, nightCard(m, rows, feedbackDate)],
    ["평일과 주말,<br>잠드는 시간이 얼마나 달랐을까요?", h.week, weekCard(m, rows)],
    ["다른 참가자들 사이에서<br>나는 어디쯤일까요?", h.cls, classCard(m, cls, classRef)],
    ["내가 생각한 나와<br>기록 속 나는 같았을까요?", h.self, selfCard(m, cls, survey)],
    ["잠드는 시각은<br>날이 갈수록 어떻게 움직였을까요?", h.trend, trendCard(m)],
    ["결과를 받은 뒤,<br>달라졌을까요?", h.change, changeCard(change)],
    ["다른 나라 사람들과 비교하면<br>어떨까요?", h.world, worldCard(m, rows)],
    ["그럼, 딱 하나만 바꿔 본다면<br>무엇이 좋을까요?", "", goalCard(storageKey, formOk, goalUntil)],
    ["정리해 볼게요.", "", closingCard(text)],
  ].filter(([, , html]) => html);
  el.innerHTML = parts.map(([q, big, html]) => (big ? `${big}${html}` : `<hr>${ask(q)}${html}`)).join("") + `<div class="progress" aria-hidden="true"><i></i></div>`;
  animateResults(el);
  const form = el.querySelector(".goal-form");
  const chosen = () => el.querySelector('input[name="goal"]:checked');
  const ready = () => { if (form) form.querySelector(".goal-submit").disabled = !(chosen() && form.plan.value.trim()); };
  const choose = (id) => {
    el.querySelectorAll(".goal-help").forEach((h) => { h.hidden = h.dataset.goal !== id; });
    ready();
  };
  if (chosen()) choose(chosen().value);
  el.querySelectorAll('input[name="goal"]').forEach((r) => r.addEventListener("change", () => {
    choose(r.value);
    try { if (storageKey) localStorage.setItem(storageKey, r.value); } catch (e) { /* 저장 못 해도 화면은 그대로 */ }
  }));
  if (form) setupGoalForm(form, { goals, chosen, ready, checkCode, draftKey: storageKey ? `${storageKey}-plan` : null });
  return m;
}

// 목표 제출: 같은 사이트로 POST. 성공·실패를 알려 주고, 실패해도 쓴 글은 그대로 둔다(이 기기에도 임시 저장).
function setupGoalForm(form, { goals, chosen, ready, checkCode, draftKey }) {
  const msg = form.querySelector(".form-msg"), btn = form.querySelector(".goal-submit");
  try { const d = draftKey && localStorage.getItem(draftKey); if (d) form.plan.value = d; } catch (e) { /* 없으면 빈칸 */ }
  form.plan.addEventListener("input", () => {
    ready();
    try { if (draftKey) localStorage.setItem(draftKey, form.plan.value); } catch (e) { /* 저장 못 해도 진행 */ }
  });
  ready();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const c = chosen(), plan = form.plan.value.trim();
    if (!c || !plan) { msg.className = "form-msg err"; msg.textContent = "목표를 고르고 실천 계획 한 줄을 써 주세요."; return; }
    const goal = goals.find((x) => x.id === c.value);
    btn.disabled = true; msg.className = "form-msg"; msg.textContent = "보내는 중…";
    const ok = await submitNetlifyForm("goal-submit", { code: checkCode, goal: goal ? goal.text : c.value, plan,
      "bot-field": form.elements["bot-field"].value });
    msg.className = ok ? "form-msg ok" : "form-msg err";
    msg.textContent = ok ? "제출했어요. 다시 제출하면 마지막 것으로 바뀌어요."
      : "제출하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
    ready();
  });
}
