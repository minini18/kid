// 음성 읽기 도우미 (브라우저 내장 음성 사용, 인터넷 서비스 불필요)
//
// 사용 예:
//   KidTTS.speak("apple");                 // 영어 (기본)
//   KidTTS.speak("사과", { lang: "ko-KR" });
//   KidTTS.speak("banana", { rate: 0.7 }); // 천천히
(function () {
  const synth = window.speechSynthesis;
  let voices = [];

  function loadVoices() {
    voices = synth ? synth.getVoices() : [];
  }
  if (synth) {
    loadVoices();
    synth.onvoiceschanged = loadVoices;
  }

  function pickVoice(lang) {
    const exact = voices.filter((v) => v.lang === lang);
    const same = exact.length ? exact : voices.filter((v) => v.lang.startsWith(lang.slice(0, 2)));
    // 품질이 좋은 음성을 우선 선택
    return (
      same.find((v) => /Google|Samantha|Natural|Premium|Enhanced/i.test(v.name)) || same[0] || null
    );
  }

  function speak(text, opts = {}) {
    if (!synth) return Promise.resolve();
    const { lang = "en-US", rate = 0.9, pitch = 1 } = opts;
    synth.cancel();
    return new Promise((resolve) => {
      // 기기에 따라 끝났다는 신호가 안 올 때가 있어서, 충분한 시간이 지나면 끝난 것으로 본다
      const timer = setTimeout(resolve, Math.max(3000, (text.length * 300) / rate));
      const done = () => { clearTimeout(timer); resolve(); };
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = rate;
      u.pitch = pitch;
      const v = pickVoice(lang);
      if (v) u.voice = v;
      u.onend = done;
      u.onerror = done;
      synth.speak(u);
    });
  }

  window.KidTTS = { speak, stop: () => synth && synth.cancel(), supported: !!synth };
})();
