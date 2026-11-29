// 결과 화면 그리기. 개인 결과 페이지와 공개 자가진단이 같이 쓴다.
// 색 약속: 파랑 = 평일, 주황 = 주말, 노랑 = 나, 회색 = 학급. 숫자는 글자색(검정)으로 크게.
// 카드 제목은 그 카드가 말하는 내용을 문장으로 쓴다. 움직임은 motion.js가 카드마다 그 데이터를 그리는 방식으로 붙인다.
import {
  computeMetrics, compareToClass, templateText, goalOptions, cleanRecords,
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
const card = (title, body, cls = "") => `<section class="card rc${cls ? " " + cls : ""}"><h2 class="rc-title">${title}</h2>${body}</section>`;
const num = (v, dec, text) => `<span class="countup" data-to="${v}" data-dec="${dec}">${text ?? v}</span>`;

// "7시간 51분"처럼. 1시간이 안 되면 "17분", 딱 떨어지면 "8시간"
function hm(min) {
  const t = Math.round(min), h = Math.floor(t / 60), mi = t % 60;
  if (!h) return `${mi}분`;
  return mi ? `${h}시간 ${mi}분` : `${h}시간`;
}
// 앞 낱말에 받침이 있으면 a, 없으면 b (예: 영국이에요, 캐나다예요)
function josa(word, a, b) {
  const c = String(word).trim().slice(-1).charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b;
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
function nightCard(m, rows) {
  const valid = rows.filter((r) => fin(r.bed18) && fin(r.sleep));
  const list = valid.slice(-21);                         // 너무 길면 최근 3주만
  // 점 격자: 한 줄 = 하룻밤, 점 하나 = 30분(18:00 ~ 12:00, 36칸). 잠든 칸이 켜진다(첫 화면과 같은 그림)
  const bars = list.map((r) => `<span class="dm-lab${r.weekend ? " we" : ""}">${WD[r.wd]}</span>` + Array.from({ length: 36 }, (_, c) => {
    const t = c * 30 + 15, on = t >= r.bed18 && t < r.bed18 + r.sleep;
    return `<i class="dm-d${on ? (r.weekend ? " we" : " wd") : ""}"></i>`;
  }).join("")).join("");
  const more = valid.length > list.length ? `<p class="rn-note">최근 ${list.length}일만 그렸어요.</p>` : "";
  const h = hours1(m.sleepMean);
  const stat = (label, value) => `<div class="rn-stat"><span class="rn-sl">${label}</span><span class="rn-sv">${value}</span></div>`;
  return `<section class="card rn">
    <p class="rn-kicker">${m.nValid}일 기록</p>
    <h2 class="rn-head">하루 평균 ${num(h, 1)}시간 잤어요</h2>
    <div class="dm" data-cols="36" role="img" aria-label="날짜별 잠든 시간. 점 하나가 30분">${bars}<div class="dm-axis" aria-hidden="true"><span>18시</span><span>0시</span><span>6시</span><span>12시</span></div></div>${more}
    <div class="rn-stats">
      ${stat("평균 잠든 시각", bed18ToHhmm(m.bedMean18))}
      ${stat("평균 일어난 시각", minToHhmm(m.wakeMean))}
      ${fin(m.bedResidSd) ? stat("취침 시각 편차", `±${num(Math.round(m.bedResidSd), 0)}분`) : ""}
    </div>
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
    head = !fin(sj) || Math.abs(sj) < 30 ? "평일과 주말의 수면 시간대가 거의 같아요"
      : `주말엔 ${hours1(Math.abs(sj))}시간 ${sj > 0 ? "늦게" : "일찍"} 자고 일어나요`;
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
    body += `<p class="rc-sub">요일별 평균</p><table class="days"><thead><tr><th></th><th scope="col">그날 밤 잠든 시각</th><th scope="col">그날 아침 일어난 시각</th></tr></thead><tbody>${days}</tbody></table>`;
  }
  return card(head, body);
}

// ---------------------------------------------------------------- 3. 학급 안에서 내 자리
// 회색 띠: 학급 가운데 80%(10~90%), 진한 회색: 가운데 50%(25~75%), 세로줄: 가운데값, 노란 점: 나.
// 막대 양 끝은 학급 10% 값과 90% 값보다 조금 넓게 잡는다.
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
  const rows = rowsDef.map(([label, key, v, fmt, lo, hi]) => {
    const qq = q[key];
    if (!qq || !fin(v)) return "";
    const pad = (qq.p90 - qq.p10) * 0.35 || 1;
    const min = Math.min(qq.p10 - pad, v), max = Math.max(qq.p90 + pad, v);
    const p = (x) => (((x - min) / (max - min)) * 100).toFixed(2);
    return `<div class="cp">
      <div class="cp-top"><span class="cp-l">${label}</span><span class="cp-v">${fmt(v)}</span></div>
      <div class="cp-bar" role="img" aria-label="${label}: 나 ${fmt(v)}, 학급 가운데값 ${fmt(qq.p50)}">
        <i class="cp-80" data-x="${p(qq.p10)}" data-w="${(p(qq.p90) - p(qq.p10)).toFixed(2)}"></i>
        <i class="cp-50" data-x="${p(qq.p25)}" data-w="${(p(qq.p75) - p(qq.p25)).toFixed(2)}"></i>
        <i class="cp-mid" data-x="${p(qq.p50)}"></i>
        <i class="cp-me" data-x="${p(v)}"></i>
      </div>
      <div class="cp-ends"><span>${lo}</span><span>학급 가운데 ${fmt(qq.p50)}</span><span>${hi}</span></div>
    </div>`;
  }).join("");
  if (!rows) return "";
  const s = cls.similar;
  const sim = s && s.count !== null && s.count >= RULES.minSimilarCount
    ? `<p class="cp-sim"><b>${num(s.count, 0)}명</b> / ${s.n}명이 나와 비슷해요. 수면 중간 시각이 학급에서 ${["이른", "가운데", "늦은"][s.midBin]} 쪽이고 평일·주말 차이가 ${s.sjBin ? "1시간 이상" : "1시간 미만"}인 학생 수예요.</p>`
    : "";
  return card(`우리 학급 ${ref.n}명 사이에서 내 자리`, `<div class="cp-legend" aria-hidden="true"><span><i class="lg-me"></i>나</span><span><i class="lg-50"></i>학급 가운데 절반</span><span><i class="lg-80"></i>학급 80%</span></div>
    ${rows}${sim}`);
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
  return card("내 생각과 기록", body);
}

// ---------------------------------------------------------------- 5. 취침 시각 추세
function trendCard(m) {
  const pts = m.trend;
  const ys = pts.flatMap((p) => [p.bed18, p.avg7]).filter(fin);
  if (pts.length < RULES.trendWindow || !ys.length) return card("취침 시각 추세", `<p class="rc-empty">${RULES.trendWindow}일 이상 기록하면 보여 줘요.</p>`);
  const W = 320, H = 170, L = 38, R = 6, T = 8, B = 22;
  const lo = Math.floor((Math.min(...ys) - 15) / 60) * 60, hi = Math.ceil((Math.max(...ys) + 15) / 60) * 60;
  const x = (i) => L + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - L - R));
  const y = (v) => T + ((v - lo) / (hi - lo)) * (H - T - B);           // 아래로 갈수록 늦게 잠
  let g = "";
  const step = hi - lo > 360 ? 120 : 60;
  for (let v = lo; v <= hi; v += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${bed18ToHhmm(v)}</text>`;
  const ticks = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  ticks.forEach((i, j) => { g += `<text x="${x(i)}" y="${H - 4}" text-anchor="${["start", "middle", "end"][j]}">${pts[i].date.slice(5).replace("-", "/")}</text>`; });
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
  const first = pts.find((p) => fin(p.avg7)), last = [...pts].reverse().find((p) => fin(p.avg7));
  let head = "취침 시각 추세";
  if (first && last && first !== last) {
    const d = last.avg7 - first.avg7;
    head = Math.abs(d) < 10 ? "취침 시각이 일정하게 이어졌어요" : `7일 평균 취침이 ${Math.round(Math.abs(d))}분 ${d > 0 ? "늦어졌어요" : "빨라졌어요"}`;
  }
  return card(head, `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="날짜별 취침 시각과 7일 평균">${g}${lines}${dots}</svg>
    <div class="legend"><span><i class="ld"></i>평일</span><span><i class="ld we"></i>토·일요일</span><span><i class="ll"></i>7일 평균</span></div>`);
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
function goalCard(text, storageKey, withForm, goalUntil) {
  const goals = goalOptions();
  let saved = null;
  try { saved = storageKey ? localStorage.getItem(storageKey) : null; } catch (e) { saved = null; }
  const radios = goals.map((g, i) => `<label><input type="radio" name="goal" value="${g.id}" ${saved === g.id ? "checked" : ""}><span class="g-n">${i + 1}</span><span>${esc(g.text)}</span></label>`).join("");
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
  return card(title, `<p class="g-text">${esc(text)}</p><div class="goals">${radios}</div>${goals.map(goalHelp).join("")}${submit}`, "goal");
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
  const meI = all.findIndex((r) => r.me), krI = all.findIndex((r) => r.name === "한국");
  const kr = list.find((c) => c.name === "한국");
  const top = list[0], last = list[list.length - 1];
  const lo = 360, hi = Math.max(top.min, mine);
  const w = (v) => Math.min(100, Math.max(3, ((v - lo) / (hi - lo)) * 100)).toFixed(1);
  const li = (r, i) => `<li class="lb-row${r.me ? " me" : ""}${r.name === "한국" ? " kr" : ""}"><span class="lb-rank">${i + 1}</span>`
    + `<span class="lb-name">${esc(r.name)}</span><span class="lb-time">${hm(r.min)}</span><span class="lb-bar"><i data-w="${w(r.min)}"></i></span></li>`;
  const show = [...new Set([0, 1, 2, meI - 1, meI, meI + 1, krI, all.length - 1])].filter((i) => i >= 0 && i < all.length).sort((a, b) => a - b);
  let short = "", prev = -1;
  for (const i of show) {
    if (i > prev + 1) short += `<li class="lb-gap" aria-hidden="true">⋯</li>`;
    short += li(all[i], i);
    prev = i;
  }
  const wd = rows.filter((r) => !r.weekend && fin(r.sleep)).map((r) => r.sleep);
  const myWd = wd.length >= RULES.minWeekday ? wd.reduce((s, x) => s + x, 0) / wd.length : NaN;
  const t = KR_TEEN_WEEKDAY;
  const teen = `<div class="teen"><p class="rc-sub">한국 중고등학생 평일 평균 (${t.year}년)</p>
    <div class="teen-row">${fin(myWd) ? `<div class="me"><span>나</span><b>${(myWd / 60).toFixed(1)}시간</b></div>` : ""}
    <div><span>남학생</span><b>${t.boys.toFixed(1)}시간</b></div><div><span>여학생</span><b>${t.girls.toFixed(1)}시간</b></div></div></div>`;
  return card(`${all.length}개 자리 중 ${num(meI + 1, 0)}번째로 오래 자요`, `
    <p class="g-text">OECD ${list.length}개 나라의 하루 평균 수면 사이에 내 평균을 넣었어요. 가장 긴 나라는 ${top.name}(${hm(top.min)}), 가장 짧은 나라는 ${last.name}(${hm(last.min)})${josa(last.name, "이에요", "예요")}. 한국은 ${hm(kr.min)}이에요.</p>
    <ol class="lb" aria-label="하루 평균 수면이 긴 순서, 나를 넣은 표">${short}</ol>
    <details class="lb-more"><summary>전체 보기</summary><ol class="lb">${all.map(li).join("")}</ol></details>
    ${teen}
    <p class="rc-foot">나라별 값은 15~64세, 평일과 주말을 합친 평균이고 조사 연도는 1998~2019년이에요(한국 ${kr.year}년).</p>
    <div class="srcs">${srcLink(WORLD_SOURCES.oecd)}${srcLink(WORLD_SOURCES.kdca)}</div>`, "world");
}

// ---------------------------------------------------------------- 그리기
export function renderResults(el, { records, survey, classRef, feedbackText, storageKey, checkCode, goalUntil }) {
  const m = computeMetrics(records);
  if (m.nValid < 3) {
    el.innerHTML = card("기록이 더 필요해요", `<p>쓸 수 있는 기록이 ${m.nValid}일이에요. 3일 이상 넣어 주세요.</p>
      <p class="rc-foot">잠든 시각이 18:00~06:00 밖이거나 수면이 3시간 미만·14시간 초과인 날은 빠져요.</p>`);
    return m;
  }
  const rows = cleanRecords(records);
  const cls = compareToClass(m, classRef);
  const text = feedbackText || templateText(m, cls);
  const goals = goalOptions();
  const formOk = /^[0-9a-f]{8}$/.test(checkCode || "");      // 개인 결과 페이지에서만 확인 코드가 있다
  el.innerHTML = [nightCard(m, rows), weekCard(m, rows), classCard(m, cls, classRef), selfCard(m, cls, survey),
    trendCard(m), goalCard(text, storageKey, formOk, goalUntil), worldCard(m, rows)].join("");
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
