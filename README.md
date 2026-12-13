# kid — 아들 공부 앱 모음

주소: https://minini18.github.io/kid/

## 구조

```
kid/
├── index.html      런처 (apps.json을 읽어 앱 아이콘을 보여줌)
├── apps.json       앱 목록
├── manifest.json   홈 화면에 앱처럼 추가
├── icon.svg
├── shared/         모든 앱이 함께 쓰는 코드
│   ├── style.css   기본 디자인, 🏠 처음으로 버튼
│   ├── tts.js      음성 읽기  → KidTTS.speak("apple")
│   └── storage.js  기록 저장  → KidStorage("앱id").get / set
├── engword/        영어 단어 시험
└── listentest/     듣기 시험
```

## 새 앱 추가하기

1. 새 폴더를 만들고 `index.html`을 넣는다. (예: `mathquiz/index.html`)
2. `apps.json`에 한 줄 추가한다.
   ```json
   { "id": "mathquiz", "name": "수학 퀴즈", "desc": "덧셈 뺄셈", "icon": "➕", "path": "mathquiz/", "color": "#2bb673" }
   ```
   아직 준비 중이면 `"soon": true`를 넣는다.
3. 앱 `index.html`에서 공통 파일을 불러와 쓴다.
   ```html
   <link rel="stylesheet" href="../shared/style.css" />
   <script src="../shared/tts.js"></script>
   <script src="../shared/storage.js"></script>
   <a class="home-link" href="../">🏠</a>
   ```

## 규칙

- 기록을 저장할 때는 반드시 `KidStorage("앱id")`를 쓴다.
  모든 앱이 같은 주소를 쓰기 때문에 저장 이름이 섞이지 않게 하기 위함이다.
- 이미 있는 앱(engword)의 저장 방식은 기록이 사라지지 않도록 바꾸지 않는다.
- 폴더 이름은 영어 소문자로 짓는다. 폴더 이름이 그대로 주소가 된다.
