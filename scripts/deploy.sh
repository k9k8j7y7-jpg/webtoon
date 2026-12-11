#!/usr/bin/env bash
# EziToon 배포: scp → systemctl restart → health JSON 확인 (--reload 사용 안 함)
#
# 사용 (저장소 루트, Git Bash):
#   scripts/deploy.sh backend/app/main.py backend/app/images/service.py   # 백엔드 파일들
#   scripts/deploy.sh --frontend                                          # vite build + dist 업로드
#   scripts/deploy.sh --frontend backend/app/x.py                         # 둘 다
#   scripts/deploy.sh --restart-only                                      # 업로드 없이 재시작·health
#   scripts/deploy.sh --check-only                                        # 대기 검사만(배포·재시작 없음)
#   scripts/deploy.sh --allow-dirty backend/app/x.py                      # 더티 트리 허용
#
# 규칙: 커밋 안 된 변경이 있으면 중단(--allow-dirty 로 무시).
#       서버 안에 살아 있는 job(생성·모션·릴스·리포트)이 있으면 중단. FORCE=1 로 무시.
#       health는 -f 만이 아니라 JSON "status":"ok" 까지 확인(SPA fallback이 200 HTML을 주기 때문).
set -euo pipefail

KEY="${KEY:-$USERPROFILE/.ssh/DONGHAESSHKEy.pem}"
HOST="bitnami@52.79.94.122"
REMOTE="/home/bitnami/project-t"
INTERNAL_HEALTH="http://127.0.0.1:8000/health"
EXTERNAL_HEALTH="https://ssagda.com/WEBTOON/health"

cd "$(git rev-parse --show-toplevel)"
SSH=(ssh -i "$KEY" -o ConnectTimeout=15 "$HOST")
SCP=(scp -q -i "$KEY")

FRONTEND=0; RESTART_ONLY=0; ALLOW_DIRTY=0; CHECK_ONLY=0; FILES=()
for a in "$@"; do
  case "$a" in
    --frontend) FRONTEND=1 ;;
    --restart-only) RESTART_ONLY=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    --check-only) CHECK_ONLY=1 ;;
    *) FILES+=("$a") ;;
  esac
done
if [ "$FRONTEND" = 0 ] && [ "$RESTART_ONLY" = 0 ] && [ "$CHECK_ONLY" = 0 ] && [ ${#FILES[@]} = 0 ]; then
  sed -n '2,11p' "$0"; exit 1
fi

# 0) 더티 트리 차단 — 커밋 안 된 변경이 있으면 중단
if [ -n "$(git status --porcelain)" ] && [ "$ALLOW_DIRTY" != "1" ] && [ "$CHECK_ONLY" != "1" ]; then
  echo "ABORT: 커밋 안 된 변경이 있습니다. 먼저 커밋하세요 (무시하려면 --allow-dirty)"
  git status --short
  exit 1
fi

for f in "${FILES[@]}"; do
  case "$f" in
    backend/.env|*/.env) echo "ABORT: .env 통째 scp 금지 ($f)"; exit 1 ;;
    backend/*) [ -f "$f" ] || { echo "ABORT: 파일 없음 $f"; exit 1; } ;;
    *) echo "ABORT: backend/ 아래 파일만 ($f)"; exit 1 ;;
  esac
done

# 1) 진행 중 작업 확인 (210) — 기준 = "서버 프로세스 안에 살아 있는 job이 있나"
#    · /internal/active-jobs(인메모리 job: 이미지·모션·릴스·시리즈·캐릭터·빠른 컷·리포트) — 10분 내 갱신 또는 30분 내 생성 = BUSY
#    · marketing_reports queued/running(10분 내 갱신, DB 읽기 전용) = BUSY
#    · 외부 443 연결 수는 참고 로그만(Anthropic·Google keep-alive 잔류로 오탐 — 12-10·12-11)
#    · 서버가 구버전이라 /internal/active-jobs가 없으면: Anthropic·Google 제외 443 연결 수로 대신 판정
GUARD=$("${SSH[@]}" 'bash -s' <<'EOS'
J=$(curl -s -m 5 http://127.0.0.1:8000/internal/active-jobs 2>/dev/null)
if printf '%s' "$J" | grep -q '"busy":'; then
  echo "JOBS $(printf '%s' "$J" | sed -E 's/.*"busy":([0-9]+).*/\1/') $(printf '%s' "$J" | sed -E 's/.*"stale":([0-9]+).*/\1/')"
else
  echo "JOBS_NA"
fi
cd /home/bitnami/project-t/backend && venv/bin/python3 - <<'PY' 2>/dev/null | grep '^MKT '
from sqlalchemy import text
from app.database import SessionLocal
db = SessionLocal()
try:
    n = db.execute(text("SELECT COUNT(*) FROM marketing_reports WHERE status IN ('queued','running') "
                        "AND updated_at > NOW() - INTERVAL 10 MINUTE")).scalar()
    print("MKT", int(n or 0))
finally:
    db.close()
PY
P=$(systemctl show -p MainPID --value ezitoon-api)
AIPS=$(getent ahosts api.anthropic.com 2>/dev/null | awk '{print $1}' | sort -u)
GIPS=$(for h in generativelanguage.googleapis.com aiplatform.googleapis.com; do getent ahosts $h 2>/dev/null | awk '{print $1}'; done | sort -u)
ss -tnp state established 2>/dev/null | grep "pid=$P," | awk '{print $4}' | grep ':443$' | while read -r peer; do
  ip=${peer%:*}; ip=${ip#[}; ip=${ip%]}; ip=${ip#::ffff:}
  case "$ip" in
    160.79.104.*|160.79.105.*|2607:6bc0:*) echo "CONN anthropic $ip"; continue ;;
    2001:4860:*|2404:6800:*|142.250.*|142.251.*|172.217.*|172.253.*|216.58.*|74.125.*|64.233.*|108.177.*|209.85.*) echo "CONN google $ip"; continue ;;
  esac
  if [ -n "$AIPS" ] && printf '%s\n' "$AIPS" | grep -qxF "$ip"; then echo "CONN anthropic $ip"
  elif [ -n "$GIPS" ] && printf '%s\n' "$GIPS" | grep -qxF "$ip"; then echo "CONN google $ip"
  else echo "CONN other $ip"; fi
done
EOS
)
JLINE=$(printf '%s\n' "$GUARD" | grep -E '^JOBS' || echo "JOBS_NA")
MKT=$(printf '%s\n' "$GUARD" | sed -n 's/^MKT //p'); MKT=${MKT:-?}
C_ANTH=$(printf '%s\n' "$GUARD" | grep -c '^CONN anthropic' || true)
C_GOOG=$(printf '%s\n' "$GUARD" | grep -c '^CONN google' || true)
C_OTHER=$(printf '%s\n' "$GUARD" | grep -c '^CONN other' || true)
echo "참고 — 외부 443 연결: Anthropic $C_ANTH · Google $C_GOOG · 기타 $C_OTHER"
REASON=""; BLOCK=0
if [ "$JLINE" = "JOBS_NA" ]; then
  JB="?"; JS="?"
  if [ "$C_OTHER" != "0" ]; then BLOCK=1; REASON="job 조회 불가(구버전 서버) · Anthropic·Google 외 연결 $C_OTHER개"
  else REASON="job 조회 불가(구버전 서버) → 대체 판정: Anthropic·Google 외 연결 0"; fi
else
  read -r _ JB JS <<<"$JLINE"
  if [ "$JB" != "0" ]; then BLOCK=1; REASON="살아 있는 job $JB개"
  else REASON="살아 있는 job 0 (멈춘 job $JS개는 무시)"; fi
fi
if [ "$MKT" != "0" ] && [ "$MKT" != "?" ]; then BLOCK=1; REASON="$REASON · 마케팅 리포트 분석 중 $MKT건"
else REASON="$REASON · 마케팅 리포트 분석 중 $MKT"; fi
if [ "$BLOCK" = "1" ]; then
  echo "대기 검사 막힘: $REASON"
  printf '%s\n' "$GUARD" | grep '^CONN other' || true
  if [ "${FORCE:-0}" != "1" ]; then
    echo "ABORT: 생성 작업 진행 중으로 보임. 끝난 뒤 다시 실행(무시하려면 FORCE=1)"; exit 2
  fi
  echo "FORCE=1 — 막힘 무시하고 진행"
else
  echo "대기 검사 통과: $REASON"
fi
if [ "$CHECK_ONLY" = "1" ]; then echo "(--check-only: 여기서 끝)"; exit 0; fi

# 2) 업로드
for f in "${FILES[@]}"; do
  "${SCP[@]}" "$f" "$HOST:$REMOTE/$f"; echo "scp $f"
done
if [ "$FRONTEND" = 1 ]; then
  (cd frontend && npx vite build)
  "${SCP[@]}" -r frontend/dist/. "$HOST:$REMOTE/backend/frontend/dist/"; echo "scp frontend/dist"
fi
VER=$(git rev-parse --short HEAD)
"${SSH[@]}" "echo '$VER' > $REMOTE/backend/VERSION"; echo "VERSION=$VER"

# 3) 배포 마커 기록 + 재시작 + health
"${SSH[@]}" "date -u +%Y-%m-%dT%H:%M:%S >> ~/deploy.log && sudo systemctl restart ezitoon-api && for i in \$(seq 1 30); do curl -fsS -m 2 $INTERNAL_HEALTH 2>/dev/null | grep -q '\"status\":\"ok\"' && exit 0; sleep 1; done; echo 'FAIL: 내부 health'; sudo journalctl -u ezitoon-api --no-pager -n 40; exit 3"
echo "내부 health: $("${SSH[@]}" "curl -fsS $INTERNAL_HEALTH")"
EXT=$(curl -fsS -m 10 "$EXTERNAL_HEALTH" || true)
echo "외부 health: $EXT"
echo "$EXT" | grep -q '"status":"ok"' || { echo "FAIL: 외부 health"; exit 4; }
echo "$EXT" | grep -q "\"version\":\"$VER\"" || { echo "WARN: 외부 version 불일치"; }
echo "배포 완료"
