// One utterance per gesture. Do not fall back to browser/network transcription.
interface Recognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  onresult: (e: { results: SpeechRecognitionResultList }) => void;
  onend: () => void;
  onerror: () => void;
  start(): void;
  abort(): void;
}

type Recognizer = new () => Recognition;

export function localTableVoice(
  current: () => boolean,
  send: (text: string) => void,
  status: (text: string) => void,
) {
  const browser = window as Window & {
    SpeechRecognition?: Recognizer;
    webkitSpeechRecognition?: Recognizer;
  };
  const Recognize = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const output = window.speechSynthesis;
  const queue: { from: string; text: string }[] = [];
  const voices = new Map<string, number>();
  let mic: Recognition | undefined;
  let speaking: SpeechSynthesisUtterance | undefined;
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  const live = () => !closed && current();

  function play() {
    if (!live() || mic || speaking || !queue.length) return;
    const line = queue.shift()!;
    const local = output?.getVoices().filter((v) => v.localService && /^de(-|$)/i.test(v.lang));
    if (!local?.length) {
      status("Keine lokale deutsche Stimme. Textchat bleibt aktiv.");
      return;
    }
    const index = voices.get(line.from) ?? voices.size;
    voices.set(line.from, index);
    const utterance = new SpeechSynthesisUtterance(line.from + " sagt: " + line.text);
    utterance.voice = local[index % local.length];
    utterance.lang = utterance.voice.lang;
    utterance.pitch = index % 2 ? 0.85 : 1.15;
    speaking = utterance;
    utterance.onend = utterance.onerror = () => {
      if (speaking !== utterance) return;
      speaking = undefined;
      play();
    };
    try {
      output.speak(utterance);
    } catch {
      speaking = undefined;
      status("Keine lokale Sprachausgabe");
    }
  }

  function cancelMic() {
    clearTimeout(timer);
    const active = mic;
    mic = undefined;
    active?.abort();
  }

  return {
    say(from: string, text: string) {
      if (!live()) return;
      if (queue.length === 4) queue.shift();
      queue.push({ from, text });
      play();
    },
    listen(target: string) {
      if (!live()) return;
      if (mic) {
        cancelMic();
        status("Mikrofon aus");
        play();
        return;
      }
      if (!Recognize || !("processLocally" in Recognize.prototype)) {
        status("Lokale Spracherkennung fehlt. Bitte tippen.");
        return;
      }
      if (speaking) {
        speaking = undefined;
        output.cancel();
      }
      try {
        const session = new Recognize();
        session.processLocally = true;
        if (session.processLocally !== true) throw new Error();
        session.lang = "de-DE";
        session.continuous = false;
        mic = session;
        function finish(message: string) {
          if (mic !== session) return;
          cancelMic();
          status(message);
          play();
        }
        session.onresult = (e) => {
          if (mic !== session || !live() || !e.results[0]?.isFinal) return;
          const sentence = e.results[0][0].transcript.trim();
          const text = (target ? "@" + target + " " : "") + sentence;
          finish("Mikrofon aus");
          if (live() && sentence && [...text].length <= 500) send(text);
          else status("Nicht gesendet");
        };
        session.onend = () => finish("Mikrofon aus");
        session.onerror = () => finish("Keine lokale Aufnahme. Bitte tippen.");
        timer = setTimeout(() => finish("Mikrofon aus"), 12000);
        status("Mikrofon an · zum Abbrechen erneut drücken");
        session.start();
      } catch {
        cancelMic();
        status("Lokale Spracherkennung nicht verfügbar");
      }
    },
    close() {
      closed = true;
      queue.length = 0;
      cancelMic();
      if (speaking) output.cancel();
    },
  };
}
