# src/game 모듈 지도

예전 `initApp.js` 한 파일(약 4,900줄)을 기능별로 나눈 것입니다. 코드 내용은 그대로 옮겼고,
화면에서 부르는 `window.*` 함수 이름도 바뀌지 않았습니다.

| 파일 | 하는 일 |
| --- | --- |
| `initApp.js` | 진입점. 모듈을 모두 불러온 뒤 로그인 화면 준비 → 화면 이벤트 연결 → `initApp()` 순서로 시작 |
| `boot.js` | Firebase 연결(`db`, `auth`), `initApp()`, 실시간 구독 |
| `state.js` | `window.playerState`, `window.allPlayersData` 같은 공용 상태의 처음 값 |
| `constants.js` | 선수 명단, 능력치 이름, 포지션 가중치, 팁, 업적, 강화표, 상점 품목 |
| `utils.js` | 날짜(KST), 이스케이프, 섞기, `sleep` 같은 작은 도우미 |
| `ui.js` | 알림·확인창 큐, 기능 스위치·시즌 표시, 아바타, 축하 효과 |
| `stats.js` | 능력치·OVR·티어·레벨·성장 계산 |
| `login.js` | 이름 고르기·PIN 화면, `handleLogin`, `logout` |
| `nav.js` | 탭 이동, 하단 탭(자주 쓰는 메뉴 최대 6개, 기기·사람별 저장)·전체 메뉴 시트, 오늘의 팁 |
| `locker.js` | 라커룸, 출석 체크, 팀 분류표(최대 6팀·팀당 12명), 편성 적용(`applyTeamPlan`), 감독 포지션 변경 |
| `playerCard.js` | 선수 카드, 레이더 차트, 경험치 처리 |
| `activity.js` | 훈련·경기 기록 추가와 되돌리기 |
| `shop.js` | 상점·강화·장착 (지금은 `config/features.js`에서 꺼져 있음) |
| `gm.js` | 감독 도구: 능력치 수정, 시즌 시작·초기화, 출석 저장, 공지·쇼츠, 선수 추가·삭제 |
| `records.js` | 기록실: 전체 능력치표, 리더보드, 비교, 업적 |
| `sim/rally.js`, `sim/coverage.js` | 랠리 계산(샷 고르기·실수·위닝샷·복식 진형), 점수·서브 규칙, 결정적 순간, 전술 노트, 커버 범위 (테스트: `rally.test.js`, `coverage.test.js`) |
| `sim/engine/bdMatch.js` | 매치 엔진(화면 없음): 랠리를 이어 게임·경기·단체전으로 진행. 체력·컨디션·사기·외치기·인터벌·컴퓨터 감독. 같은 씨앗이면 같은 경기 (테스트: `bdMatch.test.js`) |
| `sim/match.js` | **관전 모드** 진행(`runSimMatch`): 엔진이 계산한 랠리를 코트에 샷마다 보여 줌. 보기 방식, 작전·외치기·인터벌 대화, 만화 한 컷 |
| `sim/playMatch.js` | **플레이 모드**(직접 뛰기) 진행(`startPlay`): 안내·미션·단추에 샷 이름·코치 말·결과. 결과는 저장하지 않음 |
| `sim/engine/liveRally.js` | 직접 뛰는 실시간 엔진: 공기 저항을 넣은 셔틀 길, 닿는 곳·칠 때 찾기, 타이밍·자세에 따른 오차, 복식 진형, 난이도 (테스트: `liveRally.test.js`) |
| `sim/playCourt.js` | 직접 뛰는 화면: 칠 자리와 누를 때 동그라미, 겨눈 곳, 서브 막대 |
| `sim/play/controls.js`, `sim/play/sfx.js`, `sim/play/playUi.js` | 조이스틱·단추·글쇠·게임패드, 그 자리에서 만드는 효과음, 안내 화면 조각. 풋살과 같은 파일 |
| `sim/matchdayShell.js`, `sim/charts.js` | 전체 화면 중계 틀과 통계 그림. 풋살 앱과 같은 파일 |
| `sim/bdCharts.js`, `sim/matchReport.js` | 셔틀이 떨어진 곳·많이 친 샷 그림과 경기 후 분석 화면 |
| `sim/assistant.js` | 조수 코치 조언, 상대 살펴보기, 추천 작전, 이길 확률 |
| `sim/play/modePick.js`, `sim/modeScenes.js` | 관전/플레이 모드 고르기 카드와 시작 단추(풋살과 같은 파일, 테스트: `modePick.test.js`), 카드 안의 움직이는 배드민턴 그림 |
| `sim/matchCenter.js` | 모의경기 첫 화면: 모드 고르기, 대진, 종목, 감독할 팀, 보는 방식, 상대 살펴보기, 출전 명단 |
| `sim/court.js` | 코트 좌표·이동·셔틀 날아가기 계산과 번호표 그림 (전술판이 그대로 씀) |
| `sim/pixelCourt.js` | 도트 경기 화면. 다음에 칠 사람을 미리 알려 주면(aim) 라켓이 닿는 때에 맞춰 스윙을 시작 |
| `sim/pixel/athleteDraw.js` | 도트 선수 그리개: 관절 자세를 100×85칸의 그림으로 (여덟 방향, 음영 4단계, 얼굴·머리·등번호). DOM 없이 돌아가 검사 가능 |
| `sim/pixel/poses.js`, `posesLife.js` | 기본 동작과 몸짓·세리머니. 풋살 앱과 같은 파일. `hit`은 닿는 때 |
| `sim/pixel/athleteSprites.js` | 라커룸 얼굴 → 도트 머리 모양, 팀 유니폼, 그린 장 모아 두기, 그림자·고리·공 |
| `sim/pixel/gym.js` | 광고판·관중석·이름표 |
| `sim/pixel/posesRacket.js` | 라켓 동작 50여 가지(클리어·점프 스매시·라운드·드롭·헤어핀 스핀·푸시·몸 날리기·다리 사이·등 뒤·헛스윙·세리머니). 이름 끝 `L`은 왼손잡이 |
| `sim/pixel/bdCourt.js` | 배드민턴 도트 바닥·네트·심판 의자·셔틀콕 |
| `sim/roster.js` | 팀 짜기 화면, 경기 대진(홈·원정), 출전 명단(복식1·단식·복식2) |
| `sim/tacticsBoard.js` | 감독용 전술판(배드민턴 코트): 선수·셔틀 끌기, 움직임/셔틀 화살표, 예시 작전, 장면 저장·재생, 전체 화면 |
| `sim/tactics.js` | 팀 전술(경기 스타일·노리는 곳·서브) 저장과 경기 반영 |
| `league.js` | 모의 리그 화면(풋살 앱과 같은 파일). 감독이 진행하고 Firestore `config/simLeague`에 저장해 모두에게 보임 |
| `leagueCore.js`, `leagueSport.js` | 리그 계산(대진·순위·기록, 풋살 앱과 같은 파일, 테스트: `leagueCore.test.js`)과 배드민턴 연결 |
| `coachReport.js`, `coachData.js` | 코치 리포트 화면(풋살 앱과 같은 파일)과 배드민턴 내용(강점·키울 점·역할·연습·작전) |
| `teamBuilder.js` | 팀 자동 편성(포지션 우선·능력치 우선·밸런스형·완전 랜덤, 고정 선수 유지)과 복식 짝·단식 선수 고르기 (테스트: `teamBuilder.test.js`) |
| `renderGate.js` | 감독이 숫자 칸에 입력하는 동안 실시간 갱신으로 화면이 다시 그려지지 않게 미룸 |
| `attendanceDates.js` | 출석부 날짜 목록 계산 (테스트: `attendanceDates.test.js`) |
| `activityUndo.js`, `seasonDate.js`, `mangaFace.js` | 원래부터 따로 있던 도우미 (테스트: `activityUndo.test.js`) |

## 고칠 때 알아 둘 것

- 다른 파일의 값을 쓰려면 `import` 하세요. `let`으로 된 값(`db`, `auth`, 로그인 상태 등)은
  **선언한 파일 안에서만 바꿀 수 있습니다.** 다른 파일에서 바꿔야 하면 그 파일에 바꾸는 함수를 만드세요.
- 파일을 불러올 때 바로 실행되는 코드는 두지 마세요. 시작할 때 할 일은 함수로 만들어 `initApp.js`에서 부릅니다.

### 풋살·배드민턴이 함께 쓰는 파일

한쪽을 고치면 다른 저장소에도 똑같이 넣어 주세요: `sim/matchdayShell.js`, `sim/charts.js`, `sim/pixel/athleteDraw.js`·`athleteSprites.js`·`poses.js`·`posesLife.js`·`gym.js`, `sim/play/*`, `src/play.css`, `league.js`, `leagueCore.js`, `coachReport.js`
