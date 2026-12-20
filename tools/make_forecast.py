"""21일 가상 예측 기록 만들기 (결과 화면 미리보기용). 실제 학생 기록이 아니다.

본조사 달력(1일차 2026-11-16 월 ~ 21일차 12-06 일)에 맞춰, 8일차(11/23)에 결과를 받은 학생 한 명을 가정한다.
- 결과 받기 전(1~8일차): 평일 잠드는 시각 평균 00:25, 날마다 흔들림(표준편차) 45분, 토·일요일은 85분 늦게 자고 2시간 늦게 일어남
- 결과 받은 뒤(9~21일차): 흔들림 27분(약 40% 줄어듦, 사전등록 검정력 계산의 '효과 40%'와 같은 크기), 주말 차이도 절반쯤
- 기록을 하루 빠뜨림(14일차)
시드를 고정해 늘 같은 기록이 나온다.

  python3 tools/make_forecast.py > examples/forecast_21d.csv
  python3 tools/make_forecast.py --js > examples/forecast_21d.js     # 미리보기·예시 기록 넣기가 읽는 모듈
"""
import datetime as dt
import random
import sys

SEED = 20261206
START = dt.date(2026, 11, 16)
FEEDBACK_DAY = 8
MISSING = {14}


def hhmm(m):
    m = round(m) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def noise(rnd, groups, sd):
    """구간 안 흔들림. 평일끼리·주말끼리 평균 0으로 맞추고, 합친 표준편차(자유도 n-묶음 수)가 정확히 sd가 되게 한다.
    결과 화면의 편차(calc.js residSd: 평일·주말 평균을 뺀 표준편차)가 가정한 크기 그대로 나오도록."""
    out, ss, n = {}, 0.0, 0
    for g in groups:
        if not g:
            continue
        z = [rnd.gauss(0, 1) for _ in g]
        mu = sum(z) / len(z)
        for k, x in zip(g, z):
            out[k] = x - mu
            ss += (x - mu) ** 2
        n += len(g)
    s = (ss / (n - sum(1 for g in groups if g))) ** 0.5
    return {k: v / s * sd for k, v in out.items()}


def weekend_of(k):
    return (START + dt.timedelta(days=k - 1)).weekday() >= 5


def main():
    rnd = random.Random(SEED)
    days = [k for k in range(1, 22) if k not in MISSING]
    pre = [k for k in days if k <= FEEDBACK_DAY]
    post = [k for k in days if k > FEEDBACK_DAY]
    split = lambda ks: [[k for k in ks if not weekend_of(k)], [k for k in ks if weekend_of(k)]]
    shake = noise(rnd, split(pre), 45) | noise(rnd, split(post), 27)
    rows = []
    for k in range(1, 22):
        day = START + dt.timedelta(days=k - 1)          # 일어난 날
        if k in MISSING:
            continue
        weekend = day.weekday() >= 5                      # 토·일 아침에 일어난 날
        post = k > FEEDBACK_DAY
        bed_shift = (45 if post else 85) if weekend else 0
        wake_shift = (60 if post else 120) if weekend else 0
        bed = 24 * 60 + 25 + bed_shift + shake[k]                    # 자정 넘김 = 1440 이상
        wake = 6 * 60 + 45 + wake_shift + rnd.gauss(0, 10 if not weekend else 25)
        rows.append((day.isoformat(), hhmm(bed), hhmm(wake)))
    if "--js" in sys.argv:
        print("// tools/make_forecast.py가 만든 21일 가상 예측 기록. 실제 학생 기록이 아니다. 고치지 말고 스크립트를 다시 돌린다.")
        print(f'export const FEEDBACK_DATE = "{(START + dt.timedelta(days=FEEDBACK_DAY - 1)).isoformat()}";')
        print("export default [")
        for d, b, w in rows:
            print(f'  {{ date: "{d}", bed: "{b}", wake: "{w}" }},')
        print("];")
    else:
        print("date,bed,wake")
        for d, b, w in rows:
            print(f"{d},{b},{w}")


if __name__ == "__main__":
    main()
