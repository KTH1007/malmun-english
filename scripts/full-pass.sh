#!/bin/sh
# 전체 기능 점검을 5번 연속 돌린다. 회차(PASS)마다 무작위 순서와 입력이 바뀐다.
# 한 번이라도 실패하면 그 자리에서 멈춘다. 고친 뒤에는 1회차부터 다시 돌린다.
set -e
cd "$(dirname "$0")/.."
for k in 1 2 3 4 5; do
  echo "===== $k회차 ====="
  PASS=$k node --test tests/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"
  for f in tests/e2e/t*.mjs; do
    PASS=$k node "$f" > /tmp/fullpass-$k.log 2>&1 || { cat /tmp/fullpass-$k.log | tail -20; echo "실패: $k회차 $f"; exit 1; }
    tail -1 /tmp/fullpass-$k.log
  done
done
echo "5회 연속 통과"
