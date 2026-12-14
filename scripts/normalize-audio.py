# 소리 크기 맞추기: 문장 음성은 모두 -16 LUFS, 효과음은 그보다 작게 맞춘다.
# 아이폰은 <audio>의 volume 값을 무시하므로 파일 자체의 크기를 맞춰 두어야 한다.
# 사용: python3 scripts/normalize-audio.py  (이미 맞춘 파일은 건너뛴다)
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICE, SFX_T, TAP_PEAK = -16.0, -24.0, -14.0

def measure(path, pad=False):
    af = ("apad=pad_dur=1," if pad else "") + "ebur128=peak=true"
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", af, "-f", "null", "-"], capture_output=True, text=True).stderr
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", out); p = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)
    i, p = float(i[-1]), float(p[-1])
    # 0.4초보다 짧은 단어는 측정 구간이 모자라 -70으로 나온다. 뒤에 무음을 붙여 다시 잰다
    if i <= -69 and not pad: return measure(path, True)
    return i, p

def apply(path, gain, rate, br):
    tmp = path + ".tmp.mp3"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-af", f"volume={gain:.2f}dB,alimiter=limit=0.89:level=false",
                    "-ac", "1", "-ar", str(rate), "-b:a", br, tmp], check=True)
    os.replace(tmp, path)

def voice(name):
    p = os.path.join(ROOT, "audio", name + ".mp3")  # name은 "abc" 또는 "fast/abc"
    i, _ = measure(p)
    if abs(i - VOICE) <= 0.6: return name, i, i
    apply(p, VOICE - i, 22050, "40k")
    return name, i, measure(p)[0]

if __name__ == "__main__":
    idx = json.load(open(os.path.join(ROOT, "audio", "index.json")))
    names = idx["files"] + ["fast/" + n for n in idx.get("fast", [])]
    with ThreadPoolExecutor(4) as ex: res = list(ex.map(voice, names))
    after = [a for _, _, a in res]
    print(f"음성 {len(res)}개: 맞춘 뒤 {min(after):.1f} ~ {max(after):.1f} LUFS")
    for f in sorted(os.listdir(os.path.join(ROOT, "sfx"))):
        p = os.path.join(ROOT, "sfx", f); i, pk = measure(p)
        gain = (TAP_PEAK - pk) if f == "tap.mp3" else (SFX_T - i)
        if abs(gain) > 0.6: apply(p, gain, 44100, "64k")
        print(f, "->", measure(p))
