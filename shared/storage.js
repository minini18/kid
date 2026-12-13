// 앱별 기록 저장 도우미
// 모든 앱이 같은 주소(minini18.github.io)를 쓰므로 저장 이름 앞에 앱 id를 붙여 섞이지 않게 한다.
//
// 사용 예:
//   const store = KidStorage("listentest");
//   store.set("records", [...]);
//   const records = store.get("records", []);
(function () {
  function KidStorage(appId) {
    const prefix = appId + ":";
    return {
      get(key, fallback = null) {
        try {
          const raw = localStorage.getItem(prefix + key);
          return raw === null ? fallback : JSON.parse(raw);
        } catch (e) {
          return fallback;
        }
      },
      set(key, value) {
        localStorage.setItem(prefix + key, JSON.stringify(value));
      },
      remove(key) {
        localStorage.removeItem(prefix + key);
      },
      // 이 앱이 저장한 것만 모두 꺼내기 (백업용)
      exportAll() {
        const out = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k.startsWith(prefix)) out[k.slice(prefix.length)] = JSON.parse(localStorage.getItem(k));
        }
        return out;
      },
    };
  }
  window.KidStorage = KidStorage;
})();
