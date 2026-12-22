"""큰 값에 쓰는 글자(0-9 : . ±)의 윤곽을 Archivo 가변 글꼴에서 뽑아 assets/digits.js로 만든다.

캔버스에 글자를 그릴 때 글꼴 폭(wdth)을 마음대로 조절하려는 것이다. 브라우저마다 캔버스의
폭 조절 지원이 달라서, 폭 62·100·125의 윤곽을 저장해 두고 그 사이를 직선으로 섞는다.
Archivo는 SIL OFL 1.1 (assets/fonts/archivo/LICENSE.txt).

    python3 tools/make_digits.py
"""
import json
import os

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "assets", "fonts", "archivo", "archivo-latin-wdth-normal.woff2")
OUT = os.path.join(HERE, "..", "assets", "digits.js")
CHARS = "0123456789:.±"
WGHT, WDTHS = 800, (62, 100, 125)


def outline(wdth):
    font = instancer.instantiateVariableFont(TTFont(SRC), {"wght": WGHT, "wdth": wdth})
    glyphs, cmap, upm = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
    out = {}
    for ch in CHARS:
        pen = DecomposingRecordingPen(glyphs)
        glyphs[cmap[ord(ch)]].draw(pen)
        ops, pts = "", []
        for op, args in pen.value:
            if op == "moveTo":
                ops += "M"; pts += args[0]
            elif op == "lineTo":
                ops += "L"; pts += args[0]
            elif op == "qCurveTo":            # 이어진 2차 곡선을 하나씩 푼다
                for i in range(len(args) - 1):
                    a = args[i]
                    b = args[i + 1] if i == len(args) - 2 else ((a[0] + args[i + 1][0]) / 2, (a[1] + args[i + 1][1]) / 2)
                    ops += "Q"; pts += [*a, *b]
            elif op == "closePath":
                ops += "Z"
            else:
                raise SystemExit(f"모르는 명령: {op}")
        out[ch] = (ops, [round(v / upm, 4) for v in pts], round(glyphs[cmap[ord(ch)]].width / upm, 4))
    return out, font["OS/2"].sCapHeight / upm


def main():
    got = [outline(w) for w in WDTHS]
    cap, sets = got[0][1], [g[0] for g in got]
    glyphs, worst = {}, 0
    for ch in CHARS:
        assert len({g[ch][0] for g in sets}) == 1, f"{ch}: 폭마다 윤곽 구조가 다르다"
        glyphs[ch] = {"o": sets[0][ch][0], "p": [g[ch][1] for g in sets], "w": [g[ch][2] for g in sets]}
    for lo, hi, k in ((62, 100, 0), (100, 125, 1)):          # 섞은 윤곽이 글꼴의 실제 윤곽과 같은지
        real, _ = outline((lo + hi) / 2)
        for ch in CHARS:
            p, q = glyphs[ch]["p"][k], glyphs[ch]["p"][k + 1]
            worst = max(worst, max(abs((x + y) / 2 - z) for x, y, z in zip(p, q, real[ch][1])))
    head = ("// tools/make_digits.py가 만든 파일. 고치지 말고 스크립트를 다시 돌린다.\n"
            "// 글꼴 Archivo(SIL OFL 1.1, assets/fonts/archivo/LICENSE.txt)의 글자 윤곽. 단위 em, y는 위쪽이 +. p·w는 폭 62·100·125 순서.\n")
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(head + "export const CAP = " + str(round(cap, 4)) + ";\nexport default "
                 + json.dumps(glyphs, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"{len(glyphs)}자, {os.path.getsize(OUT) / 1024:.1f} KB, 사이 폭에서 실제 윤곽과 최대 차이 {worst * 1000:.1f}/1000 em")


if __name__ == "__main__":
    main()
