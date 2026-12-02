#!/usr/bin/env python3
"""경우의 수 — 배포 전 점검.

검사 스크립트 자체가 개인정보를 담지 않도록, 이름·학교 같은 고유 낱말은
파일 안에 적지 않고 환경변수로만 받습니다.

    BANNED_TERMS="낱말1,낱말2" python3 tools/verify.py

기본 검사: 필요한 파일, PWA 구성, Code.gs 가드, 일반 개인정보 패턴
(전화번호·이메일·주민번호·실제 배포 주소·실제 시트 ID).
"""
import json
import os
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems = []
notes = []


def check(name, cond, detail=""):
    if cond:
        notes.append("ok   " + name)
    else:
        problems.append(name + ((" — " + detail) if detail else ""))


def read(p):
    return (ROOT / p).read_text(encoding="utf-8")


# 1. 파일
required = ["index.html", "manifest.webmanifest", "sw.js", "Code.gs", "icon-192.png", "icon-512.png"]
for f in required:
    check("파일 " + f, (ROOT / f).is_file())

# 2. 아이콘 크기
def png_size(p):
    raw = (ROOT / p).read_bytes()[:24]
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", raw[16:24])

for f, want in [("icon-192.png", (192, 192)), ("icon-512.png", (512, 512))]:
    if (ROOT / f).is_file():
        check(f + " 크기 " + str(want), png_size(f) == want, str(png_size(f)))

# 3. PWA
try:
    mf = json.loads(read("manifest.webmanifest"))
    check("manifest 이름", mf.get("name") == "경우의 수", str(mf.get("name")))
    check("manifest 짧은 이름", mf.get("short_name") == "경우의 수", str(mf.get("short_name")))
    check("manifest 표시 방식", mf.get("display") == "standalone")
    sizes = sorted(i.get("sizes") for i in mf.get("icons", []))
    check("manifest 아이콘 192/512", sizes == ["192x192", "512x512"], str(sizes))
    check("manifest start_url", bool(mf.get("start_url")))
except Exception as e:
    problems.append("manifest를 읽지 못함 — " + str(e))

html = read("index.html")
check("manifest 링크", 'rel="manifest" href="manifest.webmanifest"' in html)
check("192 아이콘 링크", 'href="icon-192.png"' in html)
check("SUITE 글꼴", "SUITE-Medium.woff2" in html and "font-family:'SUITE'" in html)
check("앱 제목", "<title>경우의 수</title>" in html)
check("뷰포트", 'name="viewport"' in html and "viewport-fit=cover" in html)
check("테마 색", 'name="theme-color"' in html)

for el in ["stats", "cats", "q", "list", "btnAdd", "btnImport", "btnSet", "btnCopyFiltered",
           "sheet", "toast", "boot", "fileImport"]:
    check("요소 #" + el, ('id="' + el + '"') in html)

check("서비스워커 등록", "serviceWorker.register('sw.js')" in html)

sw = read("sw.js")
for f in ["index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"]:
    check("sw 캐시 " + f, "./" + f in sw or "'./" + f + "'" in sw)
check("sw 버전", re.search(r"VERSION\s*=\s*'[^']+'", sw) is not None)

# 4. Code.gs
gs = read("Code.gs")
HEADERS = ["id", "createdAt", "updatedAt", "category", "title", "situation", "optionsJson",
           "chosenOption", "reason", "outcome", "outcomeDate", "tags", "status"]
m = re.search(r"var HEADERS = \[(.*?)\];", gs, re.S)
if m:
    got = re.findall(r"'([^']+)'", m.group(1))
    check("Code.gs 머리말 13열·순서", got == HEADERS, str(got))
else:
    problems.append("Code.gs HEADERS를 찾지 못함")
check("빈 요청 가드", "저장할 기록이 없습니다" in gs)
check("제목 없는 기록 거부", "제목(title)이 없습니다" in gs)
check("통째로 덮는 요청 없음", not re.search(r"action\s*===?\s*'(replace|reset|clear|overwrite)'", gs))
check("시트 ID 비움", re.search(r"var SHEET_ID = '';", gs) is not None)
check("탭 이름 고민기록", "고민기록" in gs)

# 5. 개인정보 패턴
targets = [p for p in ROOT.rglob("*") if p.is_file() and p.suffix.lower() in
           {".html", ".js", ".gs", ".json", ".md", ".webmanifest", ".py", ".css"}]
patterns = [
    ("휴대전화번호", re.compile(r"01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}")),
    ("이메일", re.compile(r"[\w.+-]+@[\w-]+\.[A-Za-z]{2,}")),
    ("주민번호", re.compile(r"\b\d{6}[-]\d{7}\b")),
    ("실제 배포 주소", re.compile(r"script\.google\.com/macros/s/[A-Za-z0-9_\-]{15,}")),
    ("실제 시트 ID", re.compile(r"docs\.google\.com/spreadsheets/d/[A-Za-z0-9_\-]{20,}")),
]
for p in targets:
    try:
        text = p.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        continue
    for label, rx in patterns:
        for hit in rx.finditer(text):
            problems.append(f"{label} 의심 — {p.relative_to(ROOT)} :: {hit.group(0)[:40]}")

banned = [t.strip() for t in os.environ.get("BANNED_TERMS", "").split(",") if t.strip()]
if banned:
    for p in targets:
        text = p.read_text(encoding="utf-8", errors="ignore")
        for term in banned:
            if term in text:
                problems.append(f"금지어({term[:1]}…) — {p.relative_to(ROOT)}")
else:
    notes.append("note BANNED_TERMS가 없어 고유 낱말 검사는 건너뜀")

# 결과
for n in notes:
    print(n)
if problems:
    print("\n문제 " + str(len(problems)) + "건")
    for p in problems:
        print(" - " + p)
    sys.exit(1)
print("\n모두 통과 (" + str(len(notes)) + "개 확인)")
