# 콘텐츠 JSON에서 소리로 들려줄 영어 문장과 단어를 모은다. build-audio.py와 테스트가 같이 쓴다.
import json, glob, re
HANGUL = re.compile(r"[ㄱ-힣]")
def norm(t): return re.sub(r"\s+", " ", str(t).strip())
def key(t): return norm(t).lower()
def is_en(s): return isinstance(s, str) and re.search(r"[A-Za-z]", s) and not HANGUL.search(s) and len(s) <= 400
def collect(root="content"):
    out = {}
    def add(t):
        if is_en(t) and "{" not in t:
            out.setdefault(key(t), norm(t))
    def walk(x, parent=None):
        if isinstance(x, dict):
            for k, v in x.items():
                if k in ("en", "q", "sample", "alt") and isinstance(v, str): add(v)
                else: walk(v, k)
        elif isinstance(x, list):
            if len(x) in (2, 3) and all(isinstance(i, str) for i in x):
                if len(x) == 2 and is_en(x[0]) and HANGUL.search(x[1] or ""): add(x[0]); return
                if len(x) == 3 and len(x[0]) <= 2 and is_en(x[1]): add(x[1]); return
            for i in x: walk(i, parent)
    for f in sorted(glob.glob(f"{root}/packs/*.json")) + [f"{root}/glossary.json"]:
        walk(json.load(open(f)))
    g = json.load(open(f"{root}/glossary.json"))
    for k in (g.get("words") or {}): add(k)
    # AI 전화 대화 주제의 첫 마디 (AI 목소리 한도와 상관없이 파일로 들리게)
    import os
    ai = os.path.join(os.path.dirname(root) or ".", "js/ui/views/ai.js") if os.path.isabs(root) else "js/ui/views/ai.js"
    if os.path.exists(ai):
        for m in re.findall(r'opener: "([^"]+)"', open(ai).read()): add(m)
    # 문장 속 낱말도 하나씩 (놓친 단어, 단어 누르기 팝업)
    for t in list(out.values()):
        for w in re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", t):
            add(w)
    return out
def collect_fast(root="content"):
    # 원어민 속도로 따로 만드는 문장: 과의 대화, 롤플레이 대본, 처음 듣는 문장
    out = {}
    def add(t):
        if is_en(t): out.setdefault(key(t), norm(t))
    for f in sorted(glob.glob(f"{root}/packs/*.json")):
        d = json.load(open(f))
        for u in d.get("units", []):
            for l in u.get("dialog", []): add(l[1])
        if d.get("id") == "roleplays":
            for r in d["items"]:
                for l in r["script"]: add(l[1])
        if d.get("id") == "listening":
            for it in d["items"]: add(it["en"])
    return out
if __name__ == "__main__":
    c = collect(); words = [v for v in c.values() if " " not in v]
    print(len(c), "total", len(words), "single words", sum(len(v) for v in c.values()), "chars")

# 파일 이름: 소문자로 바꾼 문장을 FNV-1a 32비트 두 번(시드 다름)으로 해시. js/platform/audio-key.js와 같아야 한다.
def fnv(t, seed):
    h = seed
    b = t.encode("utf-16-le")
    for i in range(0, len(b), 2):
        h ^= b[i] | (b[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h
def file_of(t):
    k = key(t)
    return f"{fnv(k, 0x811C9DC5):08x}{fnv(k, 0x050C5D1F):08x}"
