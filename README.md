# TateMinutes

화면 녹화 영상으로 **회사·프로젝트별 양식**에 맞춘 회의록을 만드는 PWA. TateScribe의 자매 앱.

```
영상 선택 ─┬─ 화면 분석 (장면 전환 감지 → 스크린샷 후보, 이 기기에서)
           ├─ 오디오 추출 (재인코딩 없이 오디오 트랙만 복사 → 업로드 용량 1/4~1/20)
           │     └─ TateScribe 전사 (ElevenLabs Scribe v2, 화자 구분, 단어 타임스탬프)
           │           └─ AI 회의록 (Claude가 대본 + 스크린샷 후보를 같이 보고 양식대로 작성,
           │                         필요한 스크린샷만 골라 넣고 [12:34] 타임스탬프 연결)
           └─ YouTube 보관 (tate.g@tatestudio.one, 이어 올리기 지원)
```

## 파일

| 파일 | 설명 |
|---|---|
| `index.html` | 앱 전체 (한 파일). `src/`를 `./build.sh`로 합친 결과 |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA (홈 화면 설치, 오프라인 실행, 업로드 완료 알림) |
| `src/` | 소스 — 수정은 여기서 하고 `./build.sh` |
| `companion/index.html` | Claude 구독 모드용 claude.ai 페이지 (이미 게시됨, 아래 참고) |

## 배포 (TateScribe와 같은 방식)

1. GitHub에서 **Betanogo/tateminutes** 리포 생성 → 이 폴더 내용 전체 업로드 (`src/`, `companion/` 포함해도 됨)
2. Settings → Pages → Branch `main` / root → 저장
3. `https://betanogo.github.io/tateminutes/` 접속 → 폰에서는 "홈 화면에 추가"

**같은 주소(betanogo.github.io)에 올려야** TateScribe의 ElevenLabs 키·용어·수정 규칙을 그대로 쓰고, 전사 결과도 TateScribe 목록에 같이 저장돼요.

## Google 설정 (YouTube 보관 + 기기 간 동기화) — 한 번만

1. https://console.cloud.google.com → 프로젝트 하나 만들기 (예: `tateminutes`)
2. **API 및 서비스 → 라이브러리**: `YouTube Data API v3`, `Google Drive API` 사용 설정
3. **OAuth 동의 화면**: User type *External*, 앱 이름 TateMinutes, 게시 상태 *Testing* 그대로 → **테스트 사용자**에 `tate.g@tatestudio.one` 추가
4. **사용자 인증 정보 → OAuth 클라이언트 ID**: 유형 *웹 애플리케이션*,
   승인된 JavaScript 원본 `https://betanogo.github.io` (리디렉션 URI는 필요 없음)
5. ✅ 완료 — Client ID가 앱에 내장돼 있음 (Cloud 프로젝트 `tateminutes`, tatestudio.one 조직, Internal)
6. tate.g@tatestudio.one 계정에 **YouTube 채널**이 있어야 업로드돼요 (youtube.com에서 한 번 만들기)

권한: `youtube.upload`, `youtube.readonly`, `drive.file`(앱이 만든 파일만 — Backups/TateMinutes 폴더 안), `email`.

### YouTube 관련 꼭 알아둘 것
- **감사(audit) 안 받은 API 프로젝트로 올린 영상은 YouTube가 '비공개'로 잠가요.** 앱은 unlisted로 요청하지만 실제로는 private이 될 수 있고, 앱이 상태를 읽어 "비공개로 잠김"으로 표시해요. 본인 계정으로 로그인하면 시청엔 문제 없음. unlisted가 꼭 필요하면 *YouTube API Services – Audit and Quota Extension Form*으로 감사를 받으면 코드 수정 없이 바뀌어요.
- 비공개 영상은 앱 안 플레이어(embed)에서 안 나올 수 있어요 → "YouTube에서 열기"로 열리고, 타임스탬프 클릭 시 해당 시간으로 열려요. 원본을 기기에 보관 중이면 앱 안에서 바로 재생·캡처돼요.
- 하루 업로드 한도: 프로젝트당 100회 (태평양시 자정 초기화). 상단 YouTube 칩에 표시.

## AI 두 가지 방식

**Anthropic API** — 설정에 API 키 + 현재 잔액 입력. 매 생성마다 응답의 실제 토큰 수 × 공식 단가로 계산해서 상단 칩에서 바로 차감(빨간 −$ 표시). Anthropic은 일반 키로 잔액 조회가 안 돼서, 가끔 console.anthropic.com의 잔액으로 다시 맞춰 주면 정확해요.
단가(100만 토큰당 입력/출력): Sonnet 5.5 $2/$10 · Opus 5.5 $4/$20 · Haiku 5.5 $0.10/$0.50 (10만 토큰 넘는 프롬프트는 $0.50/$2.50).

**Claude 구독** — 외부 웹앱이 Claude 계정으로 로그인하는 방법은 없어서, claude.ai 안에서 도는 동반 페이지를 씀:
1. 앱에서 "Claude 구독으로 만들기" → `.tateminutes.json` 패키지 저장
2. **TateMinutes for Claude** (https://claude.ai/artifact/CvwvpdFhVvKZq5DeWcSnsz) 열기 → 파일 넣고 "회의록 만들기"
3. "결과 복사" → 앱의 "결과 붙여넣기"
API 크레딧 차감 없음, Claude 구독 사용량으로 처리.

## 회사 · 프로젝트 양식

- **회사**마다 기본 양식: 언어(한/영/불/병기), 문체, 머리말 항목, 섹션 순서와 쓰는 법, 액션 아이템 형식, 스크린샷 최대 장수, 용어집, 기본 참석자, **예전 회의록 예시**(붙여넣으면 그 형식·말투를 따라 함), 파일 이름 규칙
- **프로젝트**는 회사 양식을 그대로 쓰거나(기본) 전용 양식을 따로 가질 수 있고, 프로젝트 배경·용어·고정 참석자는 항상 추가됨
- 용어집은 회의록 맞춤법 + TateScribe 전사 키워드 둘 다에 쓰여요
- 프리셋: 기본(한국어) · Client meeting(English) · CAF Record of Discussion · 디자인 리뷰 · 한/영 병기

## 폰에서 올릴 때 (백그라운드)

웹앱은 진짜 백그라운드 업로드가 안 돼요(특히 iPhone은 앱이 뒤로 가면 자바스크립트가 멈춤). 대신:
- 업로드는 8MB 조각 단위로 올리고 위치를 저장 → 앱을 닫았다 열거나, 화면이 꺼졌다 켜지거나, 신호가 끊겨도 **끊긴 지점부터 자동으로 이어 올림**
- 원본은 업로드가 끝날 때까지 기기 저장소에 보관 (앱을 완전히 닫아도 이어 올릴 수 있게)
- 업로드 중엔 화면 꺼짐 방지(Wake Lock), 끝나면 알림
- 오디오만 따로 추출해서 전사하므로 전사용 업로드는 작음 (영상 2GB → 오디오 50~100MB 수준)
- Google 토큰은 1시간마다 만료. 이미 시작된 업로드는 토큰 없이도 계속 올라가고, 새로 시작할 때만 다시 연결 필요

## 그 외
- 회의록 모양: 표지(제목·한 줄 요약·회의 정보·녹화 링크) + 섹션마다 슬라이드 카드 (핵심 메시지 → 소주제 → 근거). PDF는 레터(8.5×11) 세로로 내용이 이어서 흐름 (제목·이미지·표만 쪼개지지 않게)
- 다시 만들기: "지금 회의록 고치기"(원하는 점만 반영) 또는 "처음부터 새로 쓰기" — 전사는 다시 안 함. 실행 전 예상 비용 표시, 이전 버전 5개 보관·되돌리기
- 자료 추가: 회의 후 받은 이미지·PDF(쪽마다)·텍스트 메모를 올리면 다시 만들 때 화면 캡처보다 선명한 자료로 넣음
- 스크린샷: 장수 제한 없음(필요한 만큼), AI가 필요한 부분만 잘라서 넣음 · 직접 "자르기"/"원본"도 가능
- 타임태그 [12:34] 보이기/숨기기 (화면·이메일·Word·MD 모두 적용)
- 내보내기: 이메일용 복사(Outlook/Gmail/Teams에 이미지째 붙여넣기) · PDF · Word(.docx, 타임스탬프가 YouTube 링크) · Markdown
- 직접 캡처: 원본이 이 기기에 있으면 "지금 화면 캡처" → 그 시간대 내용 바로 뒤에 들어감. 스크린샷 후보 탭에서 "넣기"도 가능
- 화자 이름: 대본에서 이름을 누르면 전체 변경 (AI가 대화에서 알 수 있으면 자동으로 채움)
- 동기화: 회의록·스크린샷·회사·프로젝트·API 사용 기록 (+ 켜면 API 키·잔액)이 tate.g Google Drive의 **Backups/TateMinutes** 폴더로 동기화. 권한은 drive.file — 앱이 만든 파일만 보고 고칠 수 있음 (스크린샷 후보 원본과 영상 원본은 기기에만)
- 설정 → 전체 백업/불러오기 (.json)
