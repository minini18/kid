// 음성 읽기 도우미 (브라우저 내장 음성 사용, 인터넷 서비스 불필요)
//
// 사용 예:
//   KidTTS.speak("apple");                 // 영어 (기본)
//   KidTTS.speak("사과", { lang: "ko-KR" });
//   KidTTS.speak("banana", { rate: 0.7 }); // 천천히
(function () {
  const synth = window.speechSynthesis;
  let voices = [];
  let finishCurrent = null; // 지금 읽는 문장을 '끝남'으로 처리하는 함수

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
    stop();
    return new Promise((resolve) => {
      // 기기에 따라 끝났다는 신호가 안 올 때가 있어서, 충분한 시간이 지나면 끝난 것으로 본다
      let timer;
      const done = () => { clearTimeout(timer); if (finishCurrent === done) finishCurrent = null; resolve(); };
      timer = setTimeout(done, Math.max(3000, (text.length * 300) / rate));
      finishCurrent = done;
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

  // 멈추면 기다리던 쪽도 바로 끝난 것으로 처리한다 (기기에 따라 취소 신호가 안 오기도 함)
  function stop() {
    if (synth) synth.cancel();
    if (finishCurrent) finishCurrent();
  }

  window.KidTTS = { speak, stop, supported: !!synth };
})();
