# 진행 상태 추적

## 현재: 소명 준비 묶음(docs/지시서-소명-준비.md) — 커밋 C·C-2·약관 추가 배포 완료(721cd64), 개정 공지 배너·신고 탭 폰·모션 안내 배포(7fe29a4) → 도도 확인 대기 (2026-12-17)

- 커밋 A(218, bfd8e03)·A-2(218-2, 82c0c8f) 배포·운영 검증 완료: 남의 캐릭터 쓰기·조회 차단(공개 작품은 이름·시트만), 복제본 삭제 시 공유 이미지 파일 보존
- 커밋 B(219·220·222·223·226): 전 페이지 푸터, 관리자 비공개+잠금 해제, 작품 신고, 약관 제8조, 책임 안내. project_t_test에서 step46 up/down/up + 흐름 26항목 통과
- step46 운영 적용(백업 ~/backups/project_t_before_step46b_20261216_0149.sql.gz). 롤백은 코드 먼저 → step46_down.sql
- 검증 작품 ep274(testuser1 빠른 컷, project 35, 1패킷) — 공개→신고→관리자 비공개→잠금 해제→비공개로 복구. 캡처 scripts/audit-screenshots/b-*.png(scripts/capture-b.mjs, gitignore)
- 커밋 C(221·224·225) 배포·검증 완료(04a641e):
  - 221 `prompts/safety_rules.py` — 모사·로고 금지를 컷(전 트랙·직접 쓴 프롬프트)·캐릭터 시트·상세페이지에, 생성 직전 로그 `prompt_rules`. C-2에서 장소 배경·장소 사진 변환·제품 시트·부분 수정까지 같은 문장(`cut_rules`, 제품 라벨 예외). **미적용: 모션(Veo)**
  - 224 `adapters/safety.py` — Gemini 안전 설정 4종 MEDIUM, 차단 전용 안내(`error_code=safety_blocked`), 작업 오류 원문 노출 제거(전 트랙). 모션(Veo)은 REST라 차단 구분 없음
  - 225 사진 올리기 API는 전부 `consent_given` 필수(400), 공용 `PhotoConsent.jsx`(Gate3 2곳 + 상세 준비 "실사 사진으로"). 실사 사진 **교체** API는 최초 동의 기준(새 체크 없음)
  - 검증 작품 ep281(testuser1 빠른 컷, 비공개, 1패킷). 임시 ep277~280·282 삭제. 캡처 scripts/audit-screenshots/c-22*.png
- C-2(59fd811): 모사·로고 금지 공통 문장을 장소·제품 시트·부분 수정까지. 약관(721cd64): 제8조 3번 모방 생성 금지, 제10조 4항 생성물 판매·재배포 금지
- 개정 공지(e8f11a3, 배포됨 — 날짜가 비어 배너·부칙 개정 문구는 숨김): `siteInfo.policy_effective_date` 하나로 방침 시행일·약관 부칙·상단 배너(`utils/policyNotice.js`) 연동. 비면 배너 없음, 채워 배포하면 바로 뜨고 시행일 0시(KST)에 내려감 → **시행 최소 7일 전에 채워 배포**(약관 제3조, 불리한 변경은 30일 전). `dismissed_notice_id`는 쉼표로 여러 개 기억. 배너는 로그인 화면(Layout)만
- 소명서 = docs/네이버-검수-소명서-v2.md(v1 삭제). 캡처 ①~⑩은 통신판매업 번호 채운 뒤 한 번에
- 12-17 소묶음(7fe29a4): 관리자 화면 폰 레이아웃(메뉴 위로), 모션 실패 안내 차단/일반 구분(`motion/failure.py`, 영상 API 차단 응답 형식은 문서에 없어 오류 문구로 판정 — 실제 차단 응답으로는 미검증), 검사 메모·오류 원문 응답 제거. 대본 회귀 = `scripts/verify-scripts4.mjs`(4트랙, 0패킷)
- 작가 페이지 작품 카드 신고 버튼 배포(d2d3637, 본인 페이지 숨김) — 검수자 동선 점검에서 빠진 화면 0
- 백로그: 예전 승격 캐릭터 16·18·21·30·31(u3 작품 소속)의 user_id가 1로 남음 — 데이터 미변경, 소유 판정은 작품 소유자 기준이라 동작 영향 없음
- 백로그: **검수자 계정 u7 — 재검수 시 재접속 가능성, 건드리지 말 것**(네이버 검수 담당자로 판단, 2026-12-17. 계정·패킷·주문 기록 그대로 유지)

## (이전) 보완 3 배포·검증 완료(3b01dc1) + 네이버 소명서 [확인] 6곳 코드 대조 보고 (2026-12-16)

- 보완 3: "회원 탈퇴 →" 로그인 계정 상자 안 마지막 줄, [정말 탈퇴] 테두리·[취소] 채움. 캡처 scripts/audit-screenshots/c3-*.png(375·1280, DELETE 차단 상태)
- 봇 12-16 03:30: 정상 17/주의 1/심각 0, 탈퇴 정리 첫 실행 ok(해시 0·보정 1명/1화 u8). 주의 = 관리자(u3) 푸시 구독 0건 → 도도가 다시 켬
- 소명서 초안(747ed74, v2로 대체·삭제) — 대조만, 본문·코드 미수정

## (이전) 탈퇴 커밋 ③ 배포·검증 완료(4f5342f+4f8b6e3) + ⑤ 서버 로그 설정 적용 → 도도 확인 대기 (2026-12-15)

- 215 방침 v2 화면(siteInfo 상호·대표·연락처·시행일 `policy_effective_date`), 약관 제11조 2항, 추가안 md 삭제
- 216 마케팅 기본 "all"(운영 .env 키 없음 → 전체 공개), 후기 웹툰 일 3회, 관리자 용도별 "회원" 열
- 217 로그인 동의 체크(`signup_consent` localStorage) → 가입 로그 consent=1
- 봇 ④ `purge_user_works`·`nightly_withdraw_cleanup`(test DB 리허설 통과). 첫 nightly에 u8 1화 보정 예정
- 업종 교차 확인 리포트 16·17(u1, 2패킷) 생성→삭제
- ⑤ 적용(12-15 03:52): /etc/logrotate.d/apache rotate 13(weekly, 문법 검사 오류 0, 다음 회전 12-20경 → 13주 초과분 삭제), journald.conf.d/ezitoon.conf MaxRetentionSec=90d(재시작 active, 사용 494.9M). 백업 ~/backups/logcfg_20261215/*.bak

## (이전) 탈퇴 커밋 ② 배포·검증 완료(048051f) (2026-12-15)
- 214-B /settings/withdraw + 설정 맨 아래 링크 + 랜딩 토스트(8초). u9 실제 탈퇴(not_using) → u8·u9 모두 탈퇴 행(같은 해시). 캡처 scripts/audit-screenshots/c2-214-*.png
- 211 strategies[i].episodes + 칩(제목·진행 중·단계) / 212 인라인 확인(testuser1 리포트 7, 테스트 ep270 만든 뒤 삭제) / 213 원인: 칩은 375에서도 렌더(재현 안 됨) — 12-15 00:52 ep266·267 삭제, 00:58 ep268 생성 사이 시점·옛 화면 상태로 추정 → visibilitychange·pageshow 시 다시 읽기
- ⓐ SQL_ECHO 분리(기본 끔, 운영 .env DEBUG=true는 그대로) → 재시작 후 SQL 로그 0줄
- ⓑ journald: SystemMaxUse=500M만(보관 기간 미설정), 494.9M 사용, ezitoon-api 가장 오래된 로그 11-22(약 3주). Apache access_log: logrotate weekly·rotate 150(약 2.9년), 가장 오래된 2026-04-12

## (이전) 탈퇴 커밋 ① 배포·운영 검증 완료(69e1eaf) (2026-12-15)
- step45 운영 적용(컬럼·인덱스·provider 'test'만, 백업 ~/backups/project_t_before_step45_20261215_0113.sql.gz) → 코드 배포 → WITHDRAW_SALT(.env, 도도 추가, 64자) → --restart-only
- 2차: 테스트 사용자 INSERT + admin_grant +2(원장 374, 백업 project_t_before_step45b_20261215_0143.sql.gz)
- 운영 검증: **u8 = 탈퇴 행**(deleted:8, 해시 64, reason other), **u9 = 재가입 행**(welcome 0, rejoin=1, 새작가9). 컷 1장(ep269·project 36, 원장 375 −1, 잔액 1 남음). 리포트 15 purge, 댓글 16 유지("탈퇴한 사용자"), 파일 episodes/269·avatars/8 삭제
- 테스트 DB(project_t_test) 탈퇴 행 10·12, 재가입 행 11·13 남음
- 확인 필요: 운영 로그에 SQLAlchemy SQL echo 켜져 있음(파라미터에 email 등 노출 가능, 기존 상태)

## (이전) 탈퇴 API 설계용 조사(읽기만) (2026-12-15)
- 12-14 backup_storage.sh 디스크 % 계산 수정(eedd69e, df pcent=사용률) + `--check` — 서버 ~/bin 교체·도도 확인 통과. **이후 서버 파일 교체는 백업·diff 보고 후 "실행해" 받고 진행**
- 다음: 탈퇴 API 조사 ①users 참조 테이블·soft-delete ②소셜 연결 해제 API ③회계 보존 테이블 ④푸시·알림·마케팅·/storage 처리 지점 ⑤재가입 동작

## (이전) 마케팅 보완1 — 커밋 A 배포·검증 완료(d2c30d9) → 도도 확인 대기 (2026-12-11)
- 204 AutoTextarea(4~12줄) · 205 후기 행 입력(reviews_json, 줄바꿈 보존) · 207 [다른 후기로] 버튼+돌아가기 — 캡처 scripts/audit-screenshots/mkb1-*.png (scripts/capture-mkt-b1.mjs, gitignore 대상)
- 206 보강: 예시 카페 업종·복사 금지·20자, 초과 시 제목만 재작성 1회(marketing_headline_retry) — 리포트 10 검증 후 삭제(재작성 발동 안 함)
- 208 보강: report_json SQL NULL·이름 "(삭제됨)"·사진 파일 삭제(서버는 로컬 저장소 /storage) — 리포트 10·11·12 검증 후 삭제
- 테스트 데이터 정리: 초안 13·테스트 ep261 삭제
- 12-11 마감: 삭제된 리포트 3·4·5·6·9 purge_report로 비움(백업 ~/backups/project_t_before_purge_reports_20261211_0428.sql.gz) — 이름 '(삭제됨)'·input_json purged_at만·report_json NULL, status·cost·packets·tx 보존. 리포트 5 잔여 사진 파일 삭제. 제목 재작성 함수 직접 호출 확인(40자→15~18자, api_calls 314 marketing_headline_retry 4원)
- 저장소: 운영 AWS 키 없음 → **전 트랙 로컬 /storage**(DB 이미지 주소 S3 0건). /storage 1.5G(episodes 1.5G·characters 4.7M·presets 3.3M), 디스크 40G 중 26G 여유(32%). ~/backups 2.9G
- 백업: DB 매일 19:10 UTC(15개 보관)·storage 매주 토 19:40 UTC tar.gz(2개, 최근 12-05 1.4G) — /storage 포함, 단 같은 디스크(외부 보관 없음)·backup_storage.sh 디스크 % 계산 반대(사용률 68%로 기록, 실제 32%) → 12-14 수정(eedd69e)

## (이전) 마케팅 보완1 — 커밋 B 배포·검증 완료(7b462d9) (2026-12-11)
- 206 프롬프트(제목 손님에게·15자·강요형 금지, 내용 2문장 해요체) — testuser1 리포트 9로 검증 후 삭제. 남은 문제: 카드 1이 예시 제목을 그대로 복사, 카드 3 제목 19자(공백 포함)
- 208 purge_report(삭제 시 입력·결과 비움, 분석 중 삭제 시 결과 폐기·미차감). **탈퇴 경로 없음**. report_json은 JSON null로 저장됨(SQL NULL 아님)
- 209 조사 문서 후기 인용 → 요약. 210 deploy.sh 가드 = /internal/active-jobs + 리포트 진행, `--check-only`
- testuser1 ep256 soft-delete 완료. u6 리포트·ep260 보존

## (이전) 내 마케팅 커밋 4(플래그·문서) (2026-12-11)
- 플래그 판정 `app/marketing/flags.py` 단일(관리자 + `FEATURE_MARKETING_USERS` 기본 "1,6"=testuser1·u6). 운영 .env에 키 없음(기본값 사용) 확인
- 관리자 돈 탭 "용도별" 표: 백엔드 최상위 `by_purpose` 신설(api_calls purpose별 건수·원가, 마케팅 리포트 패킷) — 기존엔 프론트가 읽는 필드가 없어 표 미표시였음
- deploy.sh 대기 검사: Anthropic 잔류 연결 제외 + 마케팅 리포트 queued/running(10분 내) DB 확인
- 문서: `docs/개인정보처리방침-추가안-마케팅.md`(미적용·도도 확인 대기), 원가-트랙별 "내 마케팅" 실측, CLAUDE.md 마케팅 규칙
- 확인 대기: 개인정보 추가안 3개 질문, ep256 보존(도도 확인 후 삭제 판단), docs/조사-마케팅리포트.md에 후기 인용 커밋돼 있음(처리 판단)

## (이전) 내 마케팅 커밋 3(손님 후기로 시작하기) 배포·검증 완료 (2026-12-10)
- 5ea99f8·f5e0ed6: prompts/review_toon.py, POST /ad/review-toon(무료·일 5회)·GET remaining, POST /marketing/reports/{id}/review-toons/{i}/start, idea_brief.origin=review·review_toon·scene_outline, note 고정(selection 저장 시 강제), 대본 beats 순서(instatoon_ad+origin=review만), 브리프 후기 카드·리포트 후기 카드·HowMadeCard "시작"
- 운영 테스트 데이터: testuser1 ep256(후기 인스타툰, 대본 4컷까지) 보존 — 커밋 4 확인 후 삭제 판단. testuser1 오늘 review_toon 5/5 소진(429 확인)
- 남은 확인: 응답 remaining_today 스냅샷 수정(f5e0ed6)은 내일 한도 초기화 후 1회 확인

## (이전) 내 마케팅 커밋 2 프론트 (2026-12-10)
- 커밋 2: /marketing 목록·새 리포트·리포트 화면, 내 작품 배너, 브리프 프리필 카드, 요금표 행. 운영 테스트 리포트 7(리뷰 5, 화면 캡처용) 보존
- 남은 판단: max_tokens 4500에서 출력 4,4xx토큰 — 1회 잘림(재시도로 157초·210원) 발생, 출력 축소 또는 상한 조정 필요

## (이전) 내 마케팅 커밋 1 백엔드 (2026-12-10)
- step44 운영 적용(백업 `~/backups/project_t_before_step44_20261210_0531.sql.gz`): marketing_reports(draft·packet_tx_id) + Sonnet text 단가
- `app/marketing/`(입력 보강·run job·목록/상세/상태/삭제·제시→새 작품), 금지어 사전, (203) /jobs 소유자 확인. 플래그 임시: 관리자 + `FEATURE_MARKETING_USERS`(기본 "1,6") — 커밋 4에서 정리
- 운영 테스트 데이터: testuser1 리포트 1(리뷰 5)·2(리뷰 없음) 보존(커밋 2 화면 확인용), 실패 테스트 3 삭제, 테스트 작품 ep253·254 삭제

## 현재: 구독·알림 3단계(웹푸시+PWA) — step32 운영 적용·백엔드/프론트 배포 완료, 실기기 확인 대기 (2026-10-11)
- 운영: step32 적용(회원 4명 notify_prefs 전부 true), 서버 venv pywebpush 2.5.0, 서버 .env VAPID 3줄(로컬과 해시 일치, 백업 .env.bak.20261011), /push/public-key enabled
- 프론트: main.jsx SW 등록, utils/push.js, 알림센터 PushToggleCard(토글·거부/미지원 안내·iOS 비-standalone 설치 안내), 설정 "알림 설정" 카드(#notify), ToggleSwitch 공용
- 헤드리스 확인: SW 활성·manifest 링크·iOS 안내 카드·설정 스위치 4개. 실제 구독(토글 ON)→푸시 수신은 실기기에서만 확인 가능

## (이전 기록) 3단계 리허설
- step32: push_subscriptions(endpoint UNIQUE, user FK CASCADE) + users.notify_prefs JSON NOT NULL DEFAULT 4종 true. 테스트 DB up→down→재-up 통과, 기존 행 기본값 채움 확인. 백업 `~/backups/project_t_before_step32_20261011_140527.sql`
- 백엔드 `app/push/`(models·service·router): GET /push/public-key, POST·DELETE /push/subscribe, GET·PUT /me/notify-prefs. notify()/notify_followers()에 `background` 인자 → 응답 후 send_push(prefs 체크, 404/410 구독 삭제). 테스트 DB 시나리오 22항목 통과
- **주의: User 모델에 notify_prefs 추가 → step32 적용 전 백엔드 배포 금지.** 서버 .env VAPID 3줄은 config.py(VAPID 필드) 없이 들어가면 재시작 시 기동 실패(extra_forbidden)
- PWA: public/manifest.json·sw.js(캐시 없음)·icons/(Sparkles 그라데이션 192·512·apple 180)·index.html 링크. SW 등록·구독 UI·설정 토글은 다음 단계
- 배포 순서: step32 운영 적용 → 서버 venv `pip install "pywebpush==2.*"` → 서버 .env VAPID 3줄 → 백엔드 파일 scp → 프론트 빌드 배포

## 현재: 구독·알림 2단계 — step31 운영 적용·백엔드+프론트 배포, 도도 확인 대기 (2026-10-09)
- 프론트: 뷰어 CommentSection(답글 펼침·작가 배지·삭제/차단/신고 모달·닉네임 모달·#comment-{id} 앵커), 설정 "차단한 사용자", /admin/reports 신고 탭

## (이전 기록) 2단계 리허설 단계
- step31: episodes.comment_count, comments(soft 삭제 visible/deleted/hidden), comment_reports, user_blocks
- 백엔드 `app/comments/` 작성·테스트 DB 시나리오 통과(미배포). **주의: Episode 모델에 comment_count가 추가돼 step31 적용 전 projects/models.py 배포 금지**
- 남은 2단계: 운영 적용 → 배포 → 프론트(뷰어 댓글 영역·관리자 신고 탭) → 도도 확인

## 이전: 구독·알림 1b 완료 (2026-10-09, 4114cae·538110d)
- 1a 커밋 599e963. 1b: 랜딩 "/" 회원도 공개 홈(대시보드는 /my), 구독 API·버튼, /subscriptions, notify()/notify_followers()(최초 공개 1회), 문의 답변 notify, /notifications·🔔 알림센터(PC 드롭다운·모바일 전체 화면)
- project_t_test에 step29·30 적용됨(1b 시나리오 검증용, 시드 정리 완료)
- 4단계 CLAUDE.md 반영 필요: "비로그인 루트=랜딩/로그인=대시보드" → "/" 상시 랜딩, 대시보드 /my

## 이전: 구독·알림 1a — step30 운영 적용·배포 완료 (2026-10-09)
- 지시서 `docs/지시서-구독알림.md`, 조사 `docs/조사-구독알림.md`
- 결정: 안 A(작가 공개 is_public + 관리자 featured 분리), 작가 페이지 `/u/:nickname`, 닉네임은 [공개하기] 시점 필수(모달)
- step30: users nickname·bio·avatar_path / episodes is_public·published_at·featured(기존 showcase 4편 이관) / author_subscriptions(기존 billing subscriptions와 충돌 회피) / notifications
- 백엔드 1a 코드 작성(미배포): PUT /me/profile, POST /me/avatar, POST /episodes/{id}/publish·unpublish, GET /authors/{nickname}, 갤러리·뷰어 author, admin featured 토글
- 남은 1a: 운영 적용 → 배포 → 프론트(설정·/u 페이지·공개 버튼+닉네임 모달·작가 링크) → 도도 확인

## 현재: B 스타일 썸네일 — 0단계 완료, 1단계(시험 2장) 승인 대기 (2026-09-27)
- 지시서 `docs/지시서-스타일썸네일.md`, 조사 `docs/조사-스타일썸네일.md`
- 0단계: 로컬 .env IMAGE_MODEL 추가, `frontend/public/styles/` 생성, `scripts/style_thumbs.py` 작성, dry-run → `docs/스타일썸네일-프롬프트.md`

## 이전: 1-4 배경효과 PNG 오버레이 완료 (2026-09-07)

### 1-4 배경효과 PNG 오버레이 — 완료 (2026-09-07)
- 카탈로그 10종 (full 6 + partial 4), 수동 배치 (위치·크기·회전·불투명도·반전)
- 내보내기 전 경로 반영 (Base64 인라인), 실서버 스팟 체크 통과 (width>100% 저장 + F5 유지 + ZIP 내보내기)
- 커밋: 3ed0c16(백엔드+카탈로그), d4bb520(편집 UI), 13e3c68(내보내기), 1ddcdf6(width 검증 완화)
- 후순위로 넘긴 것: 자동 추천(감정→효과), 관리자 PNG 업로드
- 다음: 3화(ep26) 잔여 정리 → 본 캐릭터 시트 교체(4화 직전) → 4화 제작

## 이전: 표정 시트 격자화 완료 (2026-09-04)

### 표정 시트 2×3 격자화 — 완료 (2026-09-04)
- smile/angry 2장 → expressions 1장(2×3 격자: smile, angry, sad, surprised, worried, neutral)
- step17: character_images.type ENUM에 'expressions' 추가
- 컷 생성 참조에 표정 시트 포함 (감정 88종→6패널 매핑, 미매핑→neutral+로그)
- MAX_REF_IMAGES=5 한도 관리 (front→장소→expressions 순)
- Gate3 카드: expressions 시트 가로 넓게 표시, 레거시 smile/angry도 호환 표시
- 다음: 기존 캐릭터 시트 교체 (재생성) → 4화 제작

### 1-1c 캐릭터 실사진 → 외형 추출 → 시트 생성 — 완료 (2026-09-04)
- 사진→외형 추출 프롬프트 강화: 단일 인물 강제(grid/sprite sheet 금지), 순간상태 제외(신발·소지품·자세·배경·조명·표정), 의류 포함(top/bottom/accessories+색상)
- step16: reference_photos JSON 컬럼, POST/DELETE photos API, Gate3 사진 업로드 UI

### 1-1 장소 사진 업로드 — 완료 (2026-09-03)
- 플랜 C: 사진→비전 텍스트 추출→일러스트 생성 (image-to-image 변환 불신뢰 교훈)
- step14 (reference_photo_url) + step15 (converted_photo_url) 배포
- 인물 배치 상식 (PLACEMENT_COMMON_SENSE) 4곳 배포

## 이전: 0-4 커스텀 폰트 완료 + 1-1 장소 사진 조사 (2026-09-02)

### 0-4 커스텀 폰트 — 완료 (2026-09-02)
- **1차 (효과음 5종 + 말풍선 2종 예약):**
  - woff2 서브셋 파이프라인: `scripts/build-fonts.py` + `scripts/ksx1001_chars.py` (KS X 1001 2,350자)
  - FONT_CATALOG 단일 소스 (`frontend/src/utils/fontCatalog.js`): 8종, id/label/family/file/usage/charWidth
  - SfxLayer: 폰트 선택 적용, CutEditor: SFX 편집 패널 폰트 드롭다운
  - fontEmbed.js: 커스텀 폰트 Base64 인라인 (사용된 폰트만), ensureFontsLoaded()
  - CHAR_WIDTH 0.72→0.93 버그 수정 (bubbleSpec.json 값 사용 금지)
- **2차 (말풍선 폰트 + charWidth 실측):**
  - `scripts/measure-font-width.mjs`: Playwright Canvas measureText × 1.413 안전계수
  - charWidth: pretendard 0.93, nanum-brush 0.68, nanum-bisang 0.60, nanum-nunchi 0.61, chab 1.03, jeongseon 0.80, recipekorea 1.06, bmjua 0.88
  - 폭 계산 6개소 폰트 인식: computeSingleBubbleGeo, computeOverlayLayout, SingleBubble, computeBubblePixelH, CutEditor SFX 렌더, export
  - CutEditor: 말풍선 편집 패널 폰트 드롭다운 + 미리보기
  - 배포 완료

### 캐릭터 이름 편집 — 완료 (2026-09-02)
- Gate3 캐릭터 편집 폼에 이름 입력 필드 추가 (이전엔 ⚠ 표시만)
- 백엔드 `CharacterUpdateRequest`에 `name` 필드 추가, 이름만 변경 시 appearance_en 불변
- 배포 완료

### 1-1 장소 사진 업로드 — 조사 완료 (2026-09-02)
- 백엔드 `locations/router.py`: upload_reference_image API 기존재, storage에 저장
- 프론트 Gate3Assets: 장소 카드에 사진 업로드 UI 미구현 (텍스트 설명만)
- 컷 생성 시 장소 이미지: reference_images[]에 포함 + "Setting: {desc}" 텍스트 주입
- 스타일 충돌 우려: 실사 사진 → 그림체와 충돌 가능. "spatial-only" 지시어 추가 권장
- 캐릭터 시트 reference_images: 파라미터 기존재 (service.py), 서비스에서 미전달 → 즉시 확장 가능

## 이전: 1-7 실전 피드백 수정 + AI 토큰 전수 점검 — 완료 (2026-09-01)

### 1-7 실전 피드백 수정 3건 (2026-09-01)
1. 화자/이름: rewrite-action에 시리즈 바이블 narrator 주입 (1인칭이면 '나'→화자 이름 치환)
2. 외형 표기: appearance_en 영어 → 한국어 짧은 괄호 표기 (남편(검은 안경), 아내(갈색 긴 머리))
3. 대명사 금지 강화: '나 (주인공)' 등 → 바이블 인물명(아내, 남편) 사용 규칙
- 검증: ep25_c002 3회 연속 200 OK, 한국어 지문 + '나'→아내 + 캐릭터 3명 제안 ✅

### AI 토큰 전수 점검 (2026-09-01)
- 원인: Gemini 2.5 Flash thinking 모델에서 max_output_tokens에 thinking 토큰 포함 → 1024/2048은 output 잘림
- `AI_TOKENS_SHORT`(4096)/`MEDIUM`(8192)/`LONG`(16384) 공통 상수 신설
- 6개 파일 12개 호출 전부 상수로 통일
- `parse_ai_json()` 공통 유틸: 잘린 JSON regex 복구 포함
- 커밋 849378e 배포 완료

### 1-7 — 구현 완료 (2026-09-01)
- `POST /cuts/{cut_id}/rewrite-action`: 지문 AI 재작성 (저장 안 함, 프론트가 채움)
- 입력: 현재 action, shot_type, dialogue[], 에피소드 캐릭터 전원
- 출력: `{action, suggested_characters}` — 새 지문 + 등장 캐릭터 ref_key 목록
- 프론트 (Gate5Review 콘티 수정 모달): "이렇게 바꿔줘" + 스피너 + 되돌리기 + 캐릭터 제안 칩
- 배포 완료

### 1-8 잔무 — 바이블⇔DB 캐릭터 이름 불일치 표시 (2026-09-01)
- GET /series/{sid} 응답에 character_sheets 맵 추가 (ref_key → {id, name})
- 바이블 보기 모드에서 시트 이름과 불일치 시 ⚠ + 시트 이름 표기
- 커밋 3ef3029 배포 완료

## 이전: 1-8 바이블 인라인 수정 + 화자/시점 명시 (2026-09-01)

### 1-8 — 2단계 백엔드 완료 (2026-09-01)
- narrator 필드: BIBLE_SYSTEM_INSTRUCTION에 필수 스키마 추가
- PUT /series/{sid}/bible: 필드 단위 병합 (outline 불변), ref_key 변경 불가, 대본 등장 인물 삭제 409
- build_narrator_block(): [화자] 프롬프트 블록 조립 (1인칭/3인칭)
- series_context 4곳에 narrator 주입 (generate/revise/merge/script router)
- _resolve_narrator(): 구 바이블 폴백 (characters[0] 3인칭 + narrator_missing 플래그)
- _series_to_dict에 narrator_missing 응답 포함
- **3단계 프론트 완료:**
  - 바이블 [수정] → 인라인 편집 모드 (시놉시스/세계관 textarea, 화자 라디오+1/3인칭 토글, 인물 카드 편집/추가/삭제, 저장/취소)
  - narrator_missing 경고 배너 (⚠ + 수정 링크)
  - 저장 후 episodes_with_scripts > 0 안내 배너
  - 대본 생성/수정 후 재생성 confirm에 화자 한 줄 표시
  - 보기 모드에 화자 표시 + 인물별 [ref_key] 표시
  - 모바일 375px 대응 확인
- **4단계 검증 완료 (5/5 PASS):**
  1. 도도(10): narrator_missing=True → PUT 화자=husband(1인칭)+인물 정정 → narrator_missing=False, episodes_with_scripts=3 ✅
  2. 테스트(11): 화자=hyungwoo(1인칭) 지정 → 1화 revise → 나레이션 speaker=hyungwoo, 1인칭 서술 일관 ✅
  3. ref_key 보호: 대본 등장 hyungwoo 삭제 시도 → 409 정상 ✅ (character_ids→characters[].character_id 버그 수정 포함)
  4. 신규 시리즈 바이블 → narrator={ethan_reed, first_person} 자동 생성 → 삭제 ✅
  5. 회귀: 단편 조회 + 아웃라인 무변경 ✅
- 배포 완료. 사용자 실전 확인 + 커밋 대기

## 이전: 도도 1화 실전 통과 + 유령 ref_key 정리 (2026-09-01)

### 유령 ref_key 정리 + 재발 방지 — 완료 (2026-09-01)
- ep20 컷 spec에서 char_0→me, char_1→husband 치환 + 중복 제거 (4컷: c003, c006, c009, c010)
- #6 husband 누락 추가 (아내가 안고 남편이 옆에서 보는 장면)
- Gate5 카드: 연결 캐릭터와 매칭 안 되는 ref_key에 ⚠ 표시 (툴팁에 키 이름)
- 콘티 수정 모달: 캐릭터 버튼에 이름(ref_key) 표시 + unknown 캐릭터 주황 ⚠ 버튼으로 제거 가능

## 이전: 0-2 appearance_en 완료 + P5 ref_key 버그 수정 (2026-08-31)

### 0-2 캐릭터 외형 명세 주입 — 완료 (2026-08-31)
- step13 마이그레이션: `characters.appearance_en` VARCHAR(500) 추가
- `build_appearance_en()`: 구조 필드(영어) + detail_notes(한→영 Gemini 번역) 조립
- 컷 프롬프트 주입: `prompts/service.py`에 APPEARANCE_ANCHOR 앵커 + Image N 태그
- `char_descs` 구조 변경: `dict[str, str]` → `dict[str, dict]` (name + appearance_en)
- 백필 API: `POST /characters/backfill-appearance` — 25/27 성공 (2건은 description=None)
- Gate3 UI: "고정 외형 메모" 라벨 + 힌트
- 검증: 남편 캐릭터 ep20_c001 재생성 → v3(외형 없음) vs v4(안경 명세) 비교, 안경 유지 확인

### P5 ref_key 버그 수정 — 완료 (2026-08-31)
- 근본 원인: 바이블 생성 시 characters에 ref_key 필드 없음 → char_{i} 폴백 → 대본은 임의 키 → 100% 불일치 → 참조 이미지 0건
- 수정: (1) BIBLE_SYSTEM_INSTRUCTION에 ref_key 필드 추가 (2) `_ensure_ref_keys()` 후방 호환 (3) 스크립트 프롬프트 강화
- 검증: 테스트 시리즈 4화 생성 → 바이블 ref_key 4개 정상 → 1화 대본 character_id 3/3 일치, 불일치 0건

### 게이트5 콘티 인라인 수정 — 완료 (2026-08-27)
- Gate5 컷 카드에 [콘티] 버튼 → 모달 (샷 타입/등장 캐릭터/지문)
- 저장만 (PUT /cuts/{id}) + 저장 후 재생성 (PUT → POST regenerate)
- 백엔드 수정 없음 — 기존 Gate4 API 재사용
- 검증: ep13 #1 지문 수정 → v2→v3 재생성 → Gate4 화면 반영 확인

## 연작 골격 P1~P6 완성 (2026-08-27)

### P6 — 완료 (2026-08-27, 실전 테스트 통과)

**검증 8/8 PASS + 사용자 실전 테스트 통과:**
- revise 왕복 (요약 수정 → 대본 반영), advice 배너, 이미지 잠금 (409 3종)
- 대본 병합 (ep 재사용 + soft-delete + 대본 재생성 + 캐릭터 보존)
- split 방어, 상태 뱃지 4종, 시리즈 카드 image_count, 회귀 OK

**구현 완료:**
- `POST /series/{sid}/outline/{no}/revise` — 요약·훅 수정 → 대본 재생성 (이미지 409)
- merge 확장: 대본 회차 병합 시 front ep 재사용 + back ep 소프트삭제 + 대본 재생성
- `has_images` 집계: `cuts.image_url IS NOT NULL` 기반, outline 응답 포함
- 3단계 잠금: outline=자유, script=revise만, image=완전잠금
- 상태 뱃지 4종 (아웃라인/대본/이미지/생성중) + Lock 아이콘/툴팁
- advice 배너: revise 후 다음 회차 갱신 권장
- series card `image_count` 집계

### P5 — 완료 (2026-08-27, 실전 테스트 통과)

**검증 9/9 PASS + 사용자 실전 테스트 통과:**
- 대본 생성, 훅 반영 (씬4 "앞으로 우리 삶이..." 정확히 반영), Gate 1 스킵 흐름 모두 정상
- 스킵 배너 실발화 확인 (P3 이월 항목 종결)

**실사용 요구 1건 → P6 이월:**
- 대본 생성 후 아웃라인 수정 경로 부재 → P6 1순위 [수정 후 재생성]

**구현 완료:**
- `POST /series/{sid}/episodes/{no}/generate` — 에피소드 생성 + Gate 1 자동 승인 + 대본 생성(Job)
- 바이블→기획 파생 (`_derive_planning_from_bible`)
- 직전 회차 캐릭터 자동 연결 (`_auto_link_characters`)
- 연작 컨텍스트 프롬프트 주입 (`prompt_fragments.py`)
- outline status 추적 (script_generating → script_done/script_failed)
- merge/split/PUT episode_id 방어 (409)
- list_series에 script_done/image_done 집계
- SeriesPage: 대본 생성/완료/잠금 + 비동기 진행 표시
- WorkflowPage: 시리즈 복귀 + Gate1 파생 읽기전용

### P4 — 2단계 백엔드 완료 (2026-08-25)

**구현 파일:**
- `backend/app/series/router.py` — 10개 API 엔드포인트 (전면 교체)
- `backend/app/series/service.py` — 바이블/아웃라인 생성·편집 로직 (신규)
- `backend/app/series/schemas.py` — Pydantic 스키마 (신규)

**API 엔드포인트 10개:**
1. `POST /projects/{pid}/series` — 시리즈 생성 (idea, story_options, target_episodes를 bible 메타에 저장)
2. `GET /projects/{pid}/series` — 시리즈 목록 (title, outline_count, episode_count)
3. `GET /series/{sid}` — 시리즈 상세 (bible + outline 포함)
4. `DELETE /series/{sid}` — 보수적 삭제 (에피소드 0건만)
5. `POST /series/{sid}/bible` — 바이블+아웃라인 생성 (비동기 Job, AI 1콜)
6. `POST /series/{sid}/bible/regenerate` — 전체 재생성
7. `POST /series/{sid}/outline/regenerate` — from_no 이후만 재생성 (앞 회차 컨텍스트)
8. `PUT /series/{sid}/outline` — 배열 통째 교체 (리넘버링 서버 책임)
9. `POST /series/{sid}/outline/merge` — 인접 회차 병합 (AI 1콜)
10. `POST /series/{sid}/outline/split` — 회차 분할 (AI 1콜)

**실서버 검증 결과:**
- 시리즈 생성 → 바이블 생성 (8화): 아웃라인 8개, 각 항목 title/summary/hook 존재, episode_id 전부 null ✅
- 전체 재생성: 새 아웃라인 8개 생성 ✅
- 병합 (3+4화): 8→7화, 리넘버링 정상, 훅 승계 ✅
- 분할 (3화): 7→8화, 리넘버링 정상 ✅
- 부분 재생성 (from_no=5): 1~4화 유지, 5~8화만 교체 ✅
- 비인접 병합 거부: 400 정상 ✅
- 시리즈 삭제 (에피소드 0건): 성공 ✅
- 시리즈 목록: outline_count/episode_count 정상 ✅

**기술 메모:**
- Job 패턴: `run_job_in_background` → `run_job_async`가 status 관리. 내부 except에서 `raise` 필수 (안 하면 completed로 덮어씌워짐)
- JSON 파싱: 잘린 응답 복구 시도 (_parse_json에 suffix 보완 로직)
- max_output_tokens: 바이블 생성 16384 (8화 아웃라인이 8192에서 잘릴 수 있음)
- bible 메타: idea, story_options, target_episodes를 bible JSON에 함께 저장 (재생성 시 참조)

### P4 — 1단계 조사 결과

**① P2 series 최소 API 현재 상태**
- `backend/app/series/router.py` — 2개 API만 존재 (테이블 검증용 최소 골격):
  - `POST /projects/{pid}/series` — 생성 (title, bible, outline)
  - `GET /series/{sid}` — 조회
- 모델: `projects/models.py` Series — id, project_id, title, bible(JSON), outline(JSON), created_at, updated_at
- Episode에 `series_id` FK 컬럼 이미 존재 (step11에서 추가)

**② ProjectPage 리스트 렌더 구조**
- 시리즈 관련 UI 전무. P4 3단계에서 구현 필요

**③ 단편 Gate 1 기획 프롬프트/응답 구조**
- 연작용 시스템 프롬프트 + 응답 스키마 별도 구현 완료 (service.py)

### 추가 메모
- 스킵 배너 실발화 검증은 P5로 이월 (직전 회차 캐릭터가 대본에 등장하는 케이스)

## 이전 완료
- P3 안정화 — 재생성 고아 레코드 재활용 + 피커 인라인 에러 표시 (1fd7b8a)
- P3 보완 — 스타일 뱃지/경고, 자동생성 스킵, step12 (characters.style 컬럼 + 백필)
- P3 — 캐릭터 라이브러리: 피커 2단/불러오기/승격/보수적 삭제. 8 API + Gate3 피커 모달
- P2 — DB 기반 공사: series/episode_characters 신설 + characters 프로젝트 소속 이전 + schema_migrations. 4단계 무변경 판정 ALL PASS
- P1 — 단편 아이디어 입력 UI: 커밋 완료 (0844047)

## 추후 개선 후보
- locked 게이트 탭 시인성 낮음 (opacity-50 + bg-gray-200이 흰 배경에 녹아듦)
- Gate5Review 제목/Export 버튼 모바일 375px 세로 꺾임
