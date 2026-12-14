# 수업 문장과 단어를 미리 음성 파일(mp3)로 만든다. 아이폰 무음 모드에서도 들리게 하려고.
# 사용: python3 scripts/build-audio.py <piper 음성 모델 .onnx 경로>
# 이미 있는 파일은 건너뛰고, 콘텐츠에서 빠진 문장의 파일은 지운다. audio/index.json에 목록을 쓴다.
import sys, os, io, wave, json, subprocess, warnings
from concurrent.futures import ProcessPoolExecutor
warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(__file__))
import audio_texts as A

OUT = "audio"
MODEL = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PIPER_MODEL", "")
_voice = None
def make(job):
    global _voice
    name, text = job
    if _voice is None:
        from piper import PiperVoice
        _voice = PiperVoice.load(MODEL)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        _voice.synthesize_wav(text, w)
    mp3 = subprocess.run(["ffmpeg", "-v", "error", "-f", "wav", "-i", "pipe:0", "-ac", "1", "-ar", "22050", "-b:a", "40k", "-f", "mp3", "pipe:1"],
                         input=buf.getvalue(), stdout=subprocess.PIPE, check=True).stdout
    with open(f"{OUT}/{name}.mp3", "wb") as f: f.write(mp3)
    return name

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    texts = A.collect()
    want = {A.file_of(t): t for t in texts.values()}
    have = {f[:-4] for f in os.listdir(OUT) if f.endswith(".mp3")}
    for old in have - set(want): os.remove(f"{OUT}/{old}.mp3")
    jobs = [(n, t) for n, t in want.items() if n not in have]
    if jobs:
        if not MODEL: sys.exit("음성 모델 경로가 필요해요")
        with ProcessPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
            for i, _ in enumerate(ex.map(make, jobs, chunksize=8), 1):
                if i % 200 == 0: print(i, "/", len(jobs), flush=True)
    files = sorted(want)
    json.dump({"voice": "piper en-us lessac medium", "files": files}, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
    size = sum(os.path.getsize(f"{OUT}/{n}.mp3") for n in files)
    print(f"{len(files)} files, {size/1e6:.1f} MB, new {len(jobs)}")
