# SID 메모

윈도우 스티커 메모처럼 바탕화면에 메모 창을 띄우고, 구글 Keep처럼 라벨·색상·체크리스트·보관함으로 관리하는 Electron 앱입니다.
메모는 SID PMS와 같은 Supabase 프로젝트에 저장되어 어느 PC에서든 같은 계정으로 똑같이 보입니다.

## 설치
[Releases](../../releases)에서 `SIDMemo-Setup-x.y.z.exe`를 받아 실행하세요.
서명되지 않은 앱이라 처음 실행할 때 Windows SmartScreen이 경고하면 **추가 정보 → 실행**을 누르세요.

## 사용법
- **로그인**: SID PMS와 같은 Google 계정 또는 이메일/비밀번호
- **바탕화면 메모**: `Ctrl+Shift+N` (어디서든) / 카드의 모니터 아이콘 / 카드 더블클릭
- **메모 목록 열기**: `Ctrl+Shift+M` 또는 트레이 아이콘 클릭
- 메모 창 위쪽 색 띠를 끌어서 이동, 가장자리를 끌어서 크기 조절 (위치는 기억됨)
- 메모 창 `…` 메뉴: 색상, 체크리스트 전환, 항상 위, 목록 열기, 삭제 / `Ctrl+W` 메모 창 닫기
- **이미지**: 메모(바탕화면 메모·편집기)에서 `Ctrl+V`로 스크린샷·복사한 이미지를 붙이거나 파일을 끌어다 놓기. 목록 화면에서 `Ctrl+V`하면 이미지가 든 새 메모가 만들어짐. 자동으로 줄여서(긴 변 1280px 이하 WebP) 메모당 최대 5장까지
- **자동 백업**: 설정 → 자동 백업. 앱을 켠 20초 뒤·3시간마다·종료할 때 바뀐 내용이 있으면 JSON으로 저장(최근 3개 + 하루 1개씩 14일). 저장 위치 변경, 백업에서 복원 가능
- 관리 창 왼쪽 아래: **메모 항상 위**, **윈도우 시작 시 실행** 켜기/끄기
- 관리 창을 닫아도 트레이에 남아 있고, 완전히 끄려면 트레이 메뉴의 **종료**

## 개발
```bash
npm install
npm start        # 개발 실행
npm run dist     # 윈도우 설치 파일 (Windows에서)
```
`package.json`의 `version`을 올려 main에 푸시하면 GitHub Actions가 설치 파일을 빌드해 Releases에 `v버전` 으로 올립니다.

## 구조
| 파일 | 역할 |
|---|---|
| `src/main.js` | 트레이, 메모별 창, 관리 창, 전역 단축키, 자동 실행, 구글 로그인 창 |
| `src/store.js` | 로컬 캐시(오프라인 동작) + Supabase 동기화(실시간) |
| `src/backup.js` | 자동 백업·보관 정리·복원 |
| `src/shared/model.js` | 메모 데이터 구조 (`sid-memo/1`) |
| `src/renderer/manager.*` | 관리 창 (목록·검색·라벨·프로젝트·보관함·휴지통) |
| `src/renderer/sticky.*` | 바탕화면 메모 창 |

## 데이터 (Supabase)
- `memo_notes(id, user_id, data jsonb, updated_at)`: 메모 하나가 한 줄, `data`가 메모 내용. RLS로 **본인 메모만** 읽고 쓸 수 있음
- `memo_prefs(user_id, data)`: 라벨 목록
- `data.projectId`는 SID PMS의 `pms_docs`(col=`projects`) id. PMS에서 `memo_notes`를 `data->>'projectId'`로 조회하면 프로젝트별 메모를 보여줄 수 있음
