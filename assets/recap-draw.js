// 결과 화면의 그림. 장면마다 { height, anchor, draw }를 돌려준다. 이야기 순서와 스크롤 처리는 recap.js.
//
// 그림의 말은 세 가지뿐이다.
//   경계: 저녁·밤·아침 색면의 경계선이 곧 내 기록이다(밤마다 잠든 시각, 일어난 시각, 잔 시간). 아래로 갈수록 늦은 시각.
//   결  : 밤에 깔린 나란한 선. 고르게 잤으면 곧고, 날마다 달랐으면 그만큼 휜다.
//   큰 값: 경계에 걸친 글자는 밤 위에서 크림색, 밤 밖에서 먹색으로 뒤집힌다(합성 모드 source-atop / destination-over).
// 색은 뜻이 정해져 있다: 파랑 = 잠, 주황 = 저녁이면서 "나", 노랑 = 아침.
import GLYPH, { CAP } from "./digits.js";
import { bed18ToHhmm, minToHhmm } from "./calc.js";

const C = { dusk: "#FF6B2C", night: "#1F3BB3", deep: "#121B57", morning: "#FFC02E", ink: "#17113A", cream: "#FFF6E0",
  strand: "#3B5AE0", strandDeep: "#2C3D9F", ribbon: "#4058D2" };
const KO = '"Wanted Sans Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const STEP = 4;                                                               // 곡선을 잇는 가로 간격(px)

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const peak = (a) => Math.max(1, ...a.map(Math.abs));

// ---------------------------------------------------------------- 큰 글자
const glyphs = new Map();
function glyph(ch, wd) {
  const key = ch + Math.round(wd);
  if (!glyphs.has(key)) {
    const g = GLYPH[ch], w = Math.round(wd), k = w < 100 ? 0 : 1, t = k ? (w - 100) / 25 : (w - 62) / 38;
    const p = g.p[k].map((v, i) => mix(v, g.p[k + 1][i], t)), xs = p.filter((_, i) => i % 2 === 0);
    glyphs.set(key, { o: g.o, p, w: mix(g.w[k], g.w[k + 1], t), l: Math.min(...xs), r: Math.max(...xs) });
  }
  return glyphs.get(key);
}
const TRACK = -.015;
const wide = (text, wd) => [...text].reduce((a, ch) => a + glyph(ch, wd).w + TRACK, -TRACK);
function trace(c, text, x, y, size, wd) {
  for (const ch of text) {
    const g = glyph(ch, wd), p = g.p; let i = 0;
    for (const o of g.o) {
      if (o === "Q") { c.quadraticCurveTo(x + p[i] * size, y - p[i + 1] * size, x + p[i + 2] * size, y - p[i + 3] * size); i += 4; }
      else if (o === "Z") c.closePath();
      else { c[o === "M" ? "moveTo" : "lineTo"](x + p[i] * size, y - p[i + 1] * size); i += 2; }
    }
    x += (g.w + TRACK) * size;
  }
  return x - TRACK * size;
}
const isNum = (t) => /^[\d:.±]/.test(t);
const koFont = (px, w = 800) => `${w} ${px}px ${KO}`;
function ko(c, text, x, y, px, color, align = "left", w = 700) {
  c.font = koFont(px, w); c.textAlign = align; c.fillStyle = color;
  if ("letterSpacing" in c) c.letterSpacing = `${(-.03 * px).toFixed(2)}px`;
  c.fillText(text, x, y);
}
const koW = (c, text, px) => { c.font = koFont(px); if ("letterSpacing" in c) c.letterSpacing = `${(-.03 * px).toFixed(2)}px`; return c.measureText(text).width; };

// 값 한 줄. parts 예: ["±34", "분"], ["1", "시간", "10", "분"]. 글자 높이(cap)는 지키고 폭(62~112)을 골라 room에 맞춘다
const UNIT = .235, GAP = .03;
function lineW(c, parts, size, wd, un = UNIT) { return parts.reduce((a, t, i) => a + (isNum(t) ? wide(t, wd) * size + (i ? size * .06 : 0) : koW(c, t, size * un) + size * GAP), 0); }
const fits = new Map();
export const forget = () => fits.clear();                                     // 글꼴을 받았거나 화면 크기가 바뀌면 다시 잰다
function fit(c, parts, room, cap) {
  const key = [...parts, room, cap].join();
  if (!fits.has(key)) {
    let size = cap / CAP, wd = 112;
    while (wd > 62 && lineW(c, parts, size, wd) > room) wd -= 2;
    size *= Math.min(1, room / lineW(c, parts, size, wd));
    fits.set(key, { size, wd });
  }
  return fits.get(key);
}
function put(c, parts, x, y, { size, wd, un = UNIT }, color) {
  c.fillStyle = color;
  parts.forEach((t, i) => {
    if (isNum(t)) { if (i) x += size * .06; else x -= glyph(t[0], wd).l * size; c.beginPath(); x = trace(c, t, x, y, size, wd); c.fill(); }
    else { x += size * GAP; ko(c, t, x, y, size * un, color, "left", 800); x += koW(c, t, size * un); }
  });
  return x;
}
// 이미 그린 밤 위에서는 크림색, 빈 곳에서는 먹색
function flip(c, paint) {
  c.globalCompositeOperation = "source-atop"; paint(C.cream);
  c.globalCompositeOperation = "destination-over"; paint(C.ink);
  c.globalCompositeOperation = "source-over";
}

// ---------------------------------------------------------------- 곡선과 결
// 밤 n개의 값을 dx 간격으로 잇는다. 각 밤의 가운데에서 그 밤의 값을 정확히 지나고, 사이는 값을 넘지 않는 곡선(단조 3차). 끝나면 처음으로 이어진다
function nights(vals, dx) {
  const n = vals.length;
  const m = vals.map((v, i) => { const a = v - vals[(i + n - 1) % n], b = vals[(i + 1) % n] - v; return a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  return (x) => {
    const q = x / dx - .5, k = Math.floor(q), t = q - k, i = ((k % n) + n) % n, j = (i + 1) % n, a = t * t * t, b = t * t;
    return (2 * a - 3 * b + 1) * vals[i] + (a - 2 * b + t) * m[i] + (3 * b - 2 * a) * vals[j] + (a - b) * m[j];
  };
}
// 한 프레임 안에서 여러 줄이 같은 곡선을 쓰므로 미리 재어 둔다
function sample(W, fn) { const a = []; for (let x = -STEP * 2; x <= W + STEP * 3; x += STEP) a.push(fn(x)); return (x) => a[Math.round(x / STEP) + 2]; }
// 점과 점의 가운데를 지나는 2차 곡선. 간격이 넓어도 꺾여 보이지 않는다
function flow(c, from, to, step, y) {
  let px = from, py = y(from); c.lineTo(px, py);
  for (let x = from + step; ; x += step) { const q = y(x); c.quadraticCurveTo(px, py, (px + x) / 2, (py + q) / 2); px = x; py = q; if (step > 0 ? x >= to : x <= to) break; }
  c.lineTo(px, py);
}
const edge = (c, W, y) => flow(c, -STEP, W + STEP, STEP, y);
// row(y)는 높이 y에 있는 줄이 x에서 얼마나 휘는지를 돌려주는 함수
function strands(c, s, { from, to, gap, width, color, row }) {
  c.lineWidth = width; c.lineJoin = "round"; c.strokeStyle = color;
  const a = -STEP * 2, b = s.W + STEP * 2;
  for (let y = from; y <= to; y += gap) {
    const bend = row(y), l = y + bend(a), r = y + bend(b);
    if (Math.max(l, r) < -20 || Math.min(l, r) > s.h + 20) continue;          // 화면 밖에 있는 줄은 그리지 않는다
    c.beginPath(); flow(c, a, b, STEP * 2, (x) => y + bend(x)); c.stroke();
  }
}
// 장면의 위아래 끝을 바탕으로 풀어 준다
function soften(c, s, px) {
  c.globalCompositeOperation = "destination-out";
  for (const [a, b] of [[0, px], [s.h, s.h - px]]) {
    const g = c.createLinearGradient(0, a, 0, b);
    g.addColorStop(0, "#000"); g.addColorStop(1, "transparent");
    c.fillStyle = g; c.fillRect(0, Math.min(a, b), s.W, px);
  }
  c.globalCompositeOperation = "source-over";
}
const go = (s, a, b) => (s.still ? 1 : ramp(a, b, s.q));                      // 스크롤로 0 -> 1
const sway = (s, x, y) => (s.still ? 0 : Math.sin(x * .017 + y * .021 + s.t * 1.1) * (1.8 + s.v * 9));   // 멈춰 있으면 잔잔하고, 빨리 내리면 출렁인다
const drift = (s, px) => (s.still ? 0 : (.5 - s.p) * px);                     // 스크롤보다 조금 다르게 움직여 깊이를 준다
const unit = (s) => Math.min(1.25, s.H / 760);                                // 화면 높이에 맞춘 배율
const tx = (s) => Math.max(.94, unit(s));                                     // 이름표 글자는 작은 휴대폰에서도 거의 줄이지 않는다
// 평일·주말 평균을 뺀 값 = 편차를 재는 바로 그 값(calc.js residSd와 같은 정의)
function residuals(rows) {
  const g = [false, true].map((w) => { const a = rows.filter((r) => r.weekend === w).map((r) => r.bed18); return a.length ? mean(a) : 0; });
  return rows.map((r) => r.bed18 - g[r.weekend ? 1 : 0]);
}

// ---------------------------------------------------------------- 1·6. 저녁과 아침: 아주 큰 시각이 경계에 걸친다
const wideScreen = (W, H) => W > H;
// 쌍점까지 한 줄로 써서 시각으로 읽히게 한다. 세로 화면에서는 좁은 글자를 위로 늘여 크게 쓴다. 쌍점은 글자 높이의 가운데에 둔다
const COLON = (() => { const y = GLYPH[":"].p[0].filter((_, i) => i % 2); return CAP / 2 - (Math.min(...y) + Math.max(...y)) / 2; })();
function timeline(W, H, pad, room) {
  const wd = wideScreen(W, H) ? 112 : 66, w = wide("00:00", wd) - glyph("0", wd).l * 2;
  const size = Math.min((W - pad * 2) / w, room / CAP), tall = wideScreen(W, H) ? 1 : clamp(room / (size * CAP), 1, 1.75);
  return { size, wd, tall, cap: size * CAP * tall };
}
function clock(c, s, { time, dev, y, z, lift, up = false }) {
  const base = up ? 0 : s.h;                                                  // 밤이 경계 위에 있는지(아침) 아래에 있는지(저녁)
  const k = Math.min(1.12 * unit(s), (z.cap * .4) / peak(dev)), curve = nights(dev, Math.max(39, s.W / 14));
  c.beginPath(); c.moveTo(-STEP, base);
  edge(c, s.W, (x) => y + lift + curve(x + s.flow + s.W * .5) * k + sway(s, x, 0) * 1.4);
  c.lineTo(s.W + STEP, base); c.closePath(); c.fillStyle = C.night; c.fill();
  const [h, m] = time.split(":"), adv = (t) => (wide(t, z.wd) + TRACK) * z.size;
  flip(c, (color) => {
    c.save(); c.translate(s.pad - glyph("0", z.wd).l * z.size, y + z.cap / 2); c.scale(1, z.tall);
    c.fillStyle = color; c.beginPath();
    trace(c, h, 0, 0, z.size, z.wd); trace(c, ":", adv(h), -COLON * z.size, z.size, z.wd); trace(c, m, adv(h + ":"), 0, z.size, z.wd);
    c.fill(); c.restore();
  });
}

export function dusk(f) {
  const dev = f.rows.map((r) => r.bed18 - f.m.bedMean18), box = { top: 0, bottom: 0 };
  return { height: (W, H) => H, anchor: (h) => h / 2, label: `보통 ${bed18ToHhmm(f.m.bedMean18)}에 잠들었어요`,
    measure(el) { const sec = el.parentElement, h1 = sec.querySelector("h1"), cue = sec.querySelector(".rc-cue"); box.top = h1.offsetTop + h1.offsetHeight; box.bottom = cue.offsetTop; },
    draw(c, s) {
      const a = s.still ? 1 : 1 - (1 - clamp(s.born / 1.5)) ** 4, room = box.bottom - box.top - 44 * unit(s);
      const z = timeline(s.W, s.H, s.pad, room * (wideScreen(s.W, s.H) ? .62 : .86)), y = box.top + 26 * unit(s) + z.cap / 2 + (room - z.cap) * .5;
      // 열릴 때: 밤이 아래에서 차오르고, 시계가 세 시간 전부터 돌아 제자리에 선다
      clock(c, s, { time: bed18ToHhmm(f.m.bedMean18 - 180 * (1 - a)), dev, y, z, lift: (1 - a) * s.H * .4 + drift(s, 90) });
    } };
}

export function dawn(f) {
  const dev = f.rows.map((r) => r.wake - f.m.wakeMean);
  const size = (W, H, pad) => timeline(W, H, pad, H * (wideScreen(W, H) ? .34 : .4));
  return { height: (W, H, pad) => size(W, H, pad).cap + H * .3, anchor: (h) => h * .5,
    label: `보통 ${minToHhmm(f.m.wakeMean)}에 일어났어요`,
    draw(c, s) {
      const a = go(s, .05, .5);
      clock(c, s, { time: minToHhmm(f.m.wakeMean - 120 * (1 - a)), dev, y: s.h * .5, z: size(s.W, s.H, s.pad), up: true, lift: drift(s, 90) });
    } };
}

// ---------------------------------------------------------------- 맨 위. 지난주의 나(파랑)와 이번 주의 나(주황). 띠의 길이가 값이다
export function weeks({ rows }) {
  const block = (H) => 232 * Math.min(1.25, H / 760), text = (r, v) => r.parts(v).join("");
  return { height: (W, H) => block(H) * rows.length, anchor: (h, W, H) => Math.min(h * .5, H * .42), label: rows.map((r) => `${r.name}: 지난주 ${text(r, r.last)}, 이번 주 ${text(r, r.now)}`).join(". "),
    draw(c, s) {
      const u = unit(s), bar = 68 * u, z = { size: (38 * u) / CAP, wd: 84, un: .4 }, px = 20 * tx(s), col = Math.max(koW(c, "지난주", px), koW(c, "이번 주", px)) + 16 * u;
      rows.forEach((r, i) => {
        const y = block(s.H) * i, grow = go(s, .02 + i * .07, .3 + i * .07), turn = go(s, .2 + i * .07, .46 + i * .07), max = Math.max(r.last, r.now, 1);
        const now = mix(r.last, r.now, turn);
        ko(c, r.name, s.pad, y + 26 * u, 25 * tx(s), C.cream, "left", 800);
        [["지난주", r.last, C.strand, C.cream], ["이번 주", now, C.dusk, C.ink]].forEach(([who, v, fill, over], j) => {
          const top = y + 44 * u + j * (bar + 6 * u), len = (s.W - s.pad) * (v / max) * grow, base = top + bar / 2 + (z.size * CAP) / 2;
          const words = (color) => { ko(c, who, s.pad, base - 4 * u, px, color, "left", 700); put(c, r.parts(v), s.pad + col, base, z, color); };
          const band = (x, w, color, paint) => { if (w <= 0) return; c.save(); c.beginPath(); c.rect(x, top, w, bar); c.clip(); if (paint) { c.fillStyle = paint; c.fillRect(x, top, w, bar); } words(color); c.restore(); };
          band(0, len, over, fill); band(len, s.W - len, C.cream);              // 글자는 제자리에 있고 띠 위에서만 색이 바뀐다
        });
      });
    } };
}

// ---------------------------------------------------------------- 2. 편차: 곧던 결이 내 밤 모양으로 휜다
const bendScale = (s, ...devs) => Math.min(1.1 * unit(s), (150 * unit(s)) / Math.max(...devs.map(peak)));
export function spread(f) {
  const dev = residuals(f.rows), sd = f.m.bedResidSd;
  return { height: (W, H) => clamp(H * .82, 480, 820), anchor: (h) => h * .47, label: `잠드는 시각 편차 ±${Math.round(sd)}분`,
    draw(c, s) {
      const g = go(s, .08, .5), k = bendScale(s, dev) * g, curve = nights(dev, Math.max(36, s.W / 14)), w = sample(s.W, (x) => curve(x + s.flow) * k), r = s.h * .4;
      strands(c, s, { from: 0, to: s.h, gap: 20, width: 8, color: C.strand, row: (y) => { const a = ramp(0, r, y) * (1 - ramp(s.h - r, s.h, y)); return (x) => w(x) * a + sway(s, x, y); } });
      soften(c, s, s.h * .16);
      const last = [`±${Math.round(sd)}`, "분"], z = fit(c, last, s.W - s.pad * 2, 134 * unit(s));
      put(c, [`±${Math.round(sd * g)}`, "분"], s.pad, s.h * .47 + (z.size * CAP) / 2, z, C.cream);
    } };
}

// ---------------------------------------------------------------- 3. 참가자 10명: 고르게 잔 순서로 물결 열 줄
export function rank(f) {
  const n = f.ten.length, gapOf = (H) => 43 * Math.min(1.25, H / 760);
  return { height: (W, H) => gapOf(H) * (n + .6) + 190 * Math.min(1.25, H / 760), anchor: (h, W, H) => gapOf(H) * n * .55, label: `10명 중 ${f.tenRank}번째`,
    draw(c, s) {
      const u = unit(s), gap = gapOf(s.H), g = go(s, .05, .46), me = go(s, .36, .54), turns = Math.max(2.5, s.W / 170);
      const wave = (x, i) => gap * (i + .9) + Math.sin((x / s.W) * Math.PI * 2 * turns + .7 + s.flow * .012) * Math.min(100, f.ten[i].v) * .42 * u * g;   // 물결 높이 = 편차
      f.ten.forEach((t, i) => {
        const line = () => { c.beginPath(); flow(c, -STEP * 2, s.W + STEP * 2, STEP * 2, (x) => wave(x, i)); c.stroke(); };
        c.lineJoin = "round"; c.lineWidth = 15 * u; c.strokeStyle = C.ribbon; line();
        if (t.me && me > 0) { c.lineWidth = mix(15, 31, me) * u; c.strokeStyle = C.dusk; c.globalAlpha = clamp(me * 3); line(); c.globalAlpha = 1; }
      });
      const i = f.tenRank - 1, x = s.W - s.pad - 12;
      if (me > .6) { c.globalAlpha = ramp(.6, 1, me); ko(c, "나", x, wave(Math.round(x / STEP) * STEP, i) + 8 * u, 22 * tx(s), C.ink, "center", 800); c.globalAlpha = 1; }
      const parts = [String(f.tenRank), "번째"], z = fit(c, parts, s.W - s.pad * 2, 128 * u);
      put(c, parts, s.pad, s.h - 8, z, C.cream);
    } };
}

// ---------------------------------------------------------------- 4. 결과를 받기 전과 뒤: 위는 받기 전 결, 아래는 받은 뒤 결
export function change(f) {
  const { pre, post } = f.change, A = residuals(f.rows.filter((r) => r.date <= f.change.date)), B = residuals(f.rows.filter((r) => r.date > f.change.date));
  return { height: (W, H) => clamp(H * .98, 600, 960), anchor: (h) => h * .74, label: `받기 전 ±${Math.round(pre)}분, 받은 뒤 ±${Math.round(post)}분`,
    draw(c, s) {
      const u = unit(s), g = go(s, .12, .52), k = bendScale(s, A, B), mid = s.h * .5, r = s.h * .2;
      const fa = nights(A, Math.max(48, s.W / 10)), fb = nights(B, Math.max(40, s.W / 12));
      const wa = sample(s.W, (x) => fa(x + s.flow * .6) * k), loud = post > 0 ? mix(pre / post, 1, g) : 1, wb = sample(s.W, (x) => fb(x + s.flow * .6) * k * loud);
      const hump = (y, a, b) => ramp(a, a + r, y) * (1 - ramp(b - r, b, y));
      strands(c, s, { from: 0, to: s.h, gap: 20, width: 8, color: C.strandDeep, row: (y) => { const a = hump(y, 0, mid), b = hump(y, mid, s.h); return (x) => wa(x) * a + wb(x) * b + sway(s, x, y); } });
      soften(c, s, s.h * .08);
      c.fillStyle = C.dusk; c.fillRect(0, mid - 5, s.W, 10);
      const z = fit(c, [`±${Math.round(Math.max(pre, post))}`, "분"], s.W - s.pad * 2, 116 * u), cap = z.size * CAP;
      const block = (y, name, v) => { ko(c, name, s.pad, y - cap / 2 - 22 * u, 25 * tx(s), C.cream, "left", 700); put(c, [`±${Math.round(v)}`, "분"], s.pad, y + cap / 2, z, C.cream); };
      block(s.h * .27, "받기 전", pre); block(s.h * .77, "받은 뒤", mix(pre, post, g));
    } };
}

// ---------------------------------------------------------------- 5. 사회적 시차: 평일 잠의 한가운데가 주말엔 미끄러져 내려간다
export const spell = (min) => { const t = Math.round(Math.abs(min)), h = Math.floor(t / 60), m = t % 60; return h ? (m ? [String(h), "시간", String(m), "분"] : [String(h), "시간"]) : [String(m), "분"]; };
export function jetlag(f) {
  const a0 = Math.round(f.m.midWeekday18), { sj } = f;
  return { height: (W, H) => clamp(H * .84, 520, 860), anchor: (h) => h * .4, label: `평일 ${bed18ToHhmm(a0)}, 주말 ${bed18ToHhmm(a0 + sj)}. 사회적 시차 ${spell(sj).join("")}`,
    draw(c, s) {
      const u = unit(s), g = go(s, .1, .52), full = sj * Math.min(2 * u, (176 * u) / Math.max(1, Math.abs(sj))), shift = full * g;
      const [from, to] = sj < 0 ? [.42, .72] : [.27, .58];                     // 올라가는 선은 평일 이름표를 지난 뒤에 꺾는다
      const slide = sample(s.W, (x) => ramp(s.W * from, s.W * to, x) * shift), y0 = 128 * u + (sj < 0 ? Math.abs(full) : 0);
      strands(c, s, { from: -Math.abs(full) - 20, to: s.h + Math.abs(full), gap: 20, width: 8, color: C.strand, row: (y) => (x) => slide(x) + sway(s, x, y) * .7 });
      soften(c, s, s.h * .15);
      c.beginPath(); c.lineWidth = 15 * u; c.strokeStyle = C.dusk; c.lineJoin = "round";
      flow(c, -STEP * 2, s.W + STEP * 2, STEP, (x) => y0 + slide(x)); c.stroke();
      const big = Math.min(54 * u, s.W * .15), z = { size: big, wd: 84 }, tag = (name, v, right, y) => {
        const text = bed18ToHhmm(v), w = (wide(text, 84) - glyph(text[0], 84).l) * big, x = right ? s.W - s.pad - w : s.pad;
        ko(c, name, right ? s.W - s.pad : s.pad, y - big * CAP - 32 * u, 25 * tx(s), C.cream, right ? "right" : "left", 700);
        put(c, [text], x, y - 21 * u, z, C.cream);
      };
      tag("평일", a0, false, y0); tag("주말", a0 + sj * g, true, y0 + shift);
      const parts = spell(sj), fz = fit(c, parts, s.W - s.pad * 2, 124 * u), base = s.h - s.h * .13;
      ko(c, "사회적 시차", s.pad, base - fz.size * CAP - 26 * u, 35 * tx(s), C.cream, "left", 800);
      put(c, spell(sj * g), s.pad, base, fz, C.cream);
    } };
}

// ---------------------------------------------------------------- 7. 잔 시간: 파랑이 하루 평균만큼 차오른다. 윗면은 밤마다 잔 시간
export function level(f) {
  const mine = f.m.sleepMean / 60, dev = f.rows.map((r) => f.m.sleepMean - r.sleep);
  const hour = (H) => clamp(H * .118, 74, 112), capOf = (H) => 142 * Math.min(1.25, H / 760);
  const topOf = (H) => capOf(H) / 2 + 44;
  return { height: (W, H) => topOf(H) + capOf(H) / 2 + 70 * Math.min(1.25, H / 760), anchor: (h, W, H) => topOf(H), label: `하루 평균 ${mine.toFixed(1)}시간`,
    draw(c, s) {
      const u = unit(s), hr = hour(s.H), y = topOf(s.H), g = go(s, .02, .5), k = Math.min(hr / 60, (capOf(s.H) * .5) / peak(dev)), curve = nights(dev, Math.max(39, s.W / 14));
      const lv = mix(s.h + 30, y, g);
      c.beginPath(); c.moveTo(-STEP, s.h); edge(c, s.W, (x) => lv + curve(x + s.flow) * k + sway(s, x, 0) * 1.4); c.lineTo(s.W + STEP, s.h); c.closePath();
      c.fillStyle = C.night; c.fill();
      const parts = [mine.toFixed(1), "시간"], z = fit(c, parts, s.W - s.pad * 2, capOf(s.H)), now = [(mine * g).toFixed(1), "시간"];
      flip(c, (color) => put(c, now, s.pad, y + (z.size * CAP) / 2, z, color));
    } };
}

// ---------------------------------------------------------------- 8. 또래: 파랑 아래로 드리운 세 폭
function banner(c, x, w, y, r) { c.beginPath(); c.moveTo(x, -2); c.lineTo(x + w, -2); c.lineTo(x + w, y - r); c.quadraticCurveTo(x + w, y, x + w - r, y); c.lineTo(x + r, y); c.quadraticCurveTo(x, y, x, y - r); c.closePath(); }
export function teens(f, t) {
  const three = [{ n: "나", v: f.wdSleep / 60, me: true }, { n: "남학생", v: t.boys }, { n: "여학생", v: t.girls }], hour = (H) => clamp(H * .072, 46, 70);
  const max = Math.max(...three.map((x) => x.v));
  return { height: (W, H) => max * hour(H) + 24, anchor: (h) => h * .72, label: three.map((x) => `${x.n} ${x.v.toFixed(1)}시간`).join(", "),
    draw(c, s) {
      const w = s.W / 3, u = unit(s), num = Math.min(w * .62 / wide("0.0", 84), 118 * u);
      three.forEach((o, i) => {
        const g = s.still ? 1 : ramp(.02 + i * .05, .42 + i * .05, s.q), y = Math.max(num * CAP + 74 * u, o.v * hour(s.H) * g), color = o.me ? C.ink : C.cream;
        banner(c, i * w + (i ? 2 : 0), w - (i ? 2 : 0), y, Math.min(34 * u, w * .28)); c.fillStyle = o.me ? C.dusk : C.night; c.fill();
        const text = (o.v * g).toFixed(1), tw = (wide(text, 84)) * num;
        put(c, [text], i * w + (w - tw) / 2 + glyph(text[0], 84).l * num, y - 54 * u, { size: num, wd: 84 }, color);
        ko(c, o.n, i * w + w / 2, y - 21 * u, 22 * tx(s), color, "center", 700);
      });
    } };
}

// ---------------------------------------------------------------- 9. 나라: 다음 장의 주황 바닥에서 자란 줄. 왼쪽이 가장 오래 자는 나라
export function world(f) {
  const list = f.world, n = list.length, k = (H) => (.62 * H) / 760, floor = (H) => 210 * Math.min(1.25, H / 760);
  const iMe = f.worldRank - 1, iKr = list.findIndex((o) => o.name === "한국");
  return { height: (W, H) => list[0].v * k(H) + 70 + floor(H), anchor: (h, W, H) => h - floor(H) - list[0].v * k(H) * .4, label: `${n}줄 가운데 ${f.worldRank}번째`,
    draw(c, s) {
      const u = unit(s), g = s.W / (n + 2), base = s.h - floor(s.H);           // 내 줄은 세 칸을 쓴다
      const at = (i) => (i + (i > iMe ? 2.5 : i === iMe ? 1.5 : .5)) * g;
      const top = (i) => base - list[i].v * k(s.H) * (s.still ? 1 : ramp(.02 + (i / n) * .2, .32 + (i / n) * .2, s.q));
      c.lineCap = "round";
      list.forEach((o, i) => {
        const w = g * (i === iMe ? 2.6 : .56);
        c.lineWidth = w; c.strokeStyle = i === iMe ? C.dusk : i === iKr ? C.ink : C.night;
        c.beginPath(); c.moveTo(at(i), base + 20); c.lineTo(at(i), Math.min(base + 20, top(i) + w / 2)); c.stroke();
      });
      c.lineCap = "butt"; c.fillStyle = C.dusk; c.fillRect(0, base, s.W, s.h - base);
      const parts = [String(f.worldRank), "번째"], z = fit(c, parts, s.W - s.pad * 2, 128 * u);
      put(c, parts, s.pad, base + 40 * u + z.size * CAP, z, C.ink);
      const a = go(s, .38, .52), size = 25 * u;
      if (!a) return;
      c.globalAlpha = a;
      const own = Math.min(size, g * 2.3);
      ko(c, "나", at(iMe), top(iMe) + g * 1.3 + own * .7, own, C.ink, "center", 800);
      if (iKr >= 0) {                                                         // 한국: 줄 위로 가는 선을 뽑아 옆 줄보다 높은 곳에 이름을 단다
        const x = at(iKr), left = x > s.W / 2, y = Math.min(...list.map((_, i) => i).filter((i) => Math.abs(at(i) - (x + (left ? -34 : 34) * u)) < 40 * u).map(top)) - 16 * u;
        c.fillStyle = C.ink; c.fillRect(x - 1.5, y - size * .72, 3, top(iKr) - y + size * .72 + 5);
        ko(c, "한국", x + (left ? -9 : 9), y, size, C.ink, left ? "right" : "left", 800);
      }
      c.globalAlpha = 1;
    } };
}

// ---------------------------------------------------------------- 10. 한 장 요약: 밤 전체가 한 화면에. 위 경계가 잠든 시각, 아래 경계가 일어난 시각
export function poster(f, { title, range, rows }) {
  const bed = f.rows.map((r) => r.bed18 - f.m.bedMean18), wake = f.rows.map((r) => r.wake - f.m.wakeMean);
  return { height: (W, H) => Math.max(H, 560), anchor: (h) => h * .5, label: rows.map((r) => `${r.name} ${r.parts.join("")}`).join(", "),
    draw(c, s) {
      const u = unit(s), g = go(s, .1, .52), dx = s.W / f.rows.length, y1 = s.h * .3, y2 = s.h * .775, k = Math.min(.52 * u, (s.h * .085) / Math.max(peak(bed), peak(wake)));
      const a = nights(bed, dx), b = nights(wake, dx);
      c.beginPath(); edge(c, s.W, (x) => y1 + a(clamp(x, 0, s.W - 1)) * k * g);
      flow(c, s.W + STEP, -STEP, -STEP, (x) => y2 + b(clamp(x, 0, s.W - 1)) * k * g);
      c.closePath(); c.fillStyle = C.night; c.fill();
      c.globalCompositeOperation = "destination-over";
      c.fillStyle = C.dusk; c.fillRect(0, 0, s.W, s.h / 2); c.fillStyle = C.morning; c.fillRect(0, s.h / 2, s.W, s.h / 2);
      c.globalCompositeOperation = "source-over";
      ko(c, title, s.pad, 48 * u, 18 * tx(s), C.ink, "left", 700); ko(c, range, s.W - s.pad, 48 * u, 18 * tx(s), C.ink, "right", 700);
      const mid = rows.filter((r) => r.zone === "night"), gap = Math.min(96 * u, (y2 - y1 - 70 * u) / Math.max(1, mid.length)), size = Math.min(76 * u, s.W * .2);
      const y0 = (y1 + y2) / 2 - (gap * (mid.length - 1)) / 2 + size * CAP * .5;
      const line = (r, y) => {
        const color = r.zone === "night" ? C.cream : C.ink, z = { size, wd: 84, un: .32 }, w = lineW(c, r.parts, size, 84, .32) - glyph(r.parts[0][0], 84).l * size;
        ko(c, r.name, s.pad, y, 22 * tx(s), color, "left", 700);
        put(c, r.parts, s.W - s.pad - w, y, z, color);
      };
      rows.forEach((r) => line(r, r.zone === "dusk" ? s.h * .185 : r.zone === "morning" ? s.h * .935 : y0 + mid.indexOf(r) * gap));
    } };
}
// 캔버스에 쓰는 한글. 조각난 글꼴에서 이 글자들이 든 조각만 먼저 받는다
export const CANVAS_TEXT = "지난주이번수면시간분번째나받기전은뒤평일주말사회적시차다른참가자남여학생한국잠든각드는편하루균어난내활리듬월0123456789–.";
