# 말문 영어

영어를 거의 못 하는 상태에서 시작해 오픽 목표 등급(IM1, IM2, IM3, IH, AL)까지 순서대로 말하기를 연습하는 웹 앱이에요. 폰 홈 화면에 앱처럼 설치해서 쓸 수 있어요(PWA).

## 설치

- 안드로이드(크롬): 주소를 열고 메뉴 -> 홈 화면에 추가 또는 앱 설치
- 아이폰(사파리): 주소를 열고 공유 버튼 -> 홈 화면에 추가

## 주요 기능

- 목표 등급 선택과 배치 시험, 목표는 중간에 바꿔도 진도가 남아요
- 과마다 단어 -> 문장 -> 쉐도잉 -> 롤플레이 -> 퀴즈 -> 내 답변 6단계
- 발음 체크: 음성 인식으로 단어 단위로 맞았는지 확인 (음소 단위 채점은 아님)
- 틀린 문장만 다시 내는 간격 반복 복습
- 오픽 모의고사 15문항과 예상 등급(연습용 추정치). 실제 시험처럼 사전 설문으로 주제를 고르고, 자기 평가로 난이도를 정해요
- 듣기 훈련, 상황 롤플레이, 한국어 -> 영어, 오늘의 표현, 나만의 답변 만들기
- 영어 단어를 누르면 뜻과 발음
- 경험치, 레벨, 하루 목표, 연속 학습과 보호권, 배지, 이번 주 기록
- 모르는 문제는 찍지 않고 모르겠어요로 넘기기
- 내 녹음 전후 비교 (녹음은 기기에만 저장)

내 정보(나만의 답변에 넣는 이름, 사는 곳 등)와 녹음은 기기 밖으로 나가지 않아요.

## 콘텐츠 추가하기

코드를 고치지 않고 JSON만 추가하면 돼요.

1. `content/packs/`에 새 묶음 파일을 만들고 과(`units`)를 넣어요. 과 id는 한 번 정하면 바꾸지 않아요. 진도가 과 id로 저장돼서, id만 그대로면 새 과를 넣어도 기존 진도가 남아요.
2. `content/tracks/`의 코스 파일 `stages`에 새 단계를 이어 붙여요. 새 코스(예: 다른 시험)는 코스 파일을 새로 만들고 `content/index.json`의 `tracks`에 추가해요.
3. `content/index.json`의 `contentVersion`을 올려요.
4. 새 단어 뜻은 `content/glossary.json`에 넣어요.
5. `npm test`로 콘텐츠 검사와 핵심 로직 테스트를 돌려요.
6. `npm run build:sw`로 오프라인 캐시 목록을 다시 만들어요. 설치된 앱에 업데이트 알림이 떠요.

## 테스트

```
npm test          # 핵심 로직, 콘텐츠 검사
npm install       # 처음 한 번 (jsdom, fake-indexeddb)
npm run test:e2e  # 처음 실행부터 모든 화면을 끝까지 눌러 보는 시나리오 6개
```

## 예상 등급 기준

공개 자료를 우리말로 요약해 만든 연습용 추정치예요. 공식 점수가 아니에요.

- ACTFL Proficiency Guidelines 2024: https://www.isbe.net/Documents/ACTFL-Proficiency-Guidelines-2024.pdf
- ACTFL 등급별 설명 (미네소타대): https://cla.umn.edu/language-center/students/language-testing/actfl-testing/actfl-level-descriptions
- 오픽 등급표 정리: https://speakshark.com/blog/opic-levels-grades-explained
