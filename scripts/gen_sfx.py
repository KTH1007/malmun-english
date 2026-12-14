# 말문 효과음 만들기: 직접 합성한 짧은 소리 (외부 소리 파일 없음)
import numpy as np, wave, subprocess, os, sys
SR = 44100
OUT = sys.argv[1]
def tone(f, dur, vol=0.5, kind="bell", attack=0.005):
    t = np.arange(int(SR*dur))/SR
    if kind == "bell":   # 맑은 종소리: 기본음 + 배음 몇 개, 빠르게 사라짐
        w = np.sin(2*np.pi*f*t) + 0.35*np.sin(2*np.pi*2*f*t) + 0.12*np.sin(2*np.pi*3.01*f*t)
        env = np.exp(-t*7)
    elif kind == "soft":  # 둥근 낮은 소리: 삼각파 비슷하게, 천천히 사라짐
        w = np.sin(2*np.pi*f*t) + 0.2*np.sin(2*np.pi*3*f*t)/3
        env = np.exp(-t*5)
    else:
        w = np.sin(2*np.pi*f*t); env = np.exp(-t*6)
    a = np.minimum(1, t/attack)
    return vol*w*env*a/1.5
def seq(notes, gap):
    total = int(SR*(gap*(len(notes)-1) + max(d for _,d,*_ in notes) + 0.05))
    out = np.zeros(total)
    for k,(f,d,*rest) in enumerate(notes):
        s = tone(f, d, *(rest or []))
        i = int(SR*gap*k); out[i:i+len(s)] += s
    return out
def save(name, x):
    x = x/ max(1e-9, np.max(np.abs(x))) * 0.8
    x = np.int16(x*32767)
    wav = f"/tmp/{name}.wav"
    with wave.open(wav, "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(x.tobytes())
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",wav,"-ac","1","-ar","44100","-b:a","64k",os.path.join(OUT,name+".mp3")], check=True)
N = lambda m: 440*2**((m-69)/12)
save("right", seq([(N(76),0.35,0.5,"bell"),(N(83),0.5,0.55,"bell")], 0.09))           # 미 -> 시, 위로 올라가는 두 음
save("wrong", seq([(N(55),0.28,0.5,"soft"),(N(50),0.4,0.45,"soft")], 0.12))          # 낮은 두 음이 부드럽게 내려감
save("combo", seq([(N(76),0.3,0.45,"bell"),(N(80),0.3,0.5,"bell"),(N(83),0.3,0.5,"bell"),(N(88),0.6,0.55,"bell")], 0.07))
save("complete", seq([(N(72),0.4,0.45,"bell"),(N(76),0.4,0.45,"bell"),(N(79),0.4,0.5,"bell"),(N(84),0.9,0.6,"bell"),(N(88),0.9,0.35,"bell")], 0.11))
save("tap", seq([(N(88),0.08,0.3,"bell")], 0.0))
print("ok")
