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

const localGerman = (output?: SpeechSynthesis) =>
  output?.getVoices().filter((v) => v.localService && /^de(-|$)/i.test(v.lang)) ?? [];

// iPadOS drops every utterance without an event until one was started inside a tap.
export function unlockTableVoice() {
  if (!window.speechSynthesis) return;
  const [voice] = localGerman(window.speechSynthesis);
  const utterance = new SpeechSynthesisUtterance("Tischstimmen an");
  utterance.lang = "de-DE";
  if (voice) utterance.voice = voice;
  else utterance.volume = 0;
  window.speechSynthesis.speak(utterance);
}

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
  let awaitingVoices = false;
  let timer: ReturnType<typeof setTimeout>;
  const live = () => !closed && current();

  function play() {
    if (!live() || mic || speaking || !queue.length) return;
    const local = localGerman(output);
    if (!local.length) {
      // Chrome may fill its local voice list asynchronously. Keep the line
      // in the bounded queue until voiceschanged (or a later explicit play).
      if (!awaitingVoices) status("Waiting for a local German voice. You can still type.");
      awaitingVoices = true;
      return;
    }
    if (awaitingVoices) {
      awaitingVoices = false;
      status("");
    }
    const line = queue.shift()!;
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
      output.resume?.();
      output.speak(utterance);
    } catch {
      speaking = undefined;
      status("Local playback unavailable");
    }
  }

  output?.addEventListener?.("voiceschanged", play);

  function cancelMic() {
    clearTimeout(timer);
    const active = mic;
    mic = undefined;
    active?.abort();
  }

  function dropMic() {
    if (!mic) return;
    cancelMic();
    status("Microphone off");
  }

  function pause() {
    queue.length = 0;
    dropMic();
    speaking = undefined;
    output?.cancel();
  }

  return {
    pause,
    stopListening() {
      dropMic();
      play();
    },
    say(from: string, text: string) {
      if (!live()) return;
      if (queue.length === 4) queue.shift();
      queue.push({ from, text });
      play();
    },
    listen(target: string) {
      if (!live()) return;
      if (mic) {
        dropMic();
        play();
        return;
      }
      if (!Recognize || !("processLocally" in Recognize.prototype)) {
        status("No on-device recognition. Please type.");
        return;
      }
      speaking = undefined;
      output?.cancel();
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
          finish("Microphone off");
          if (live() && sentence && [...text].length <= 500) send(text);
          else status("Message not sent");
        };
        session.onend = () => finish("Microphone off");
        session.onerror = () => finish("Local recording failed. Please type.");
        timer = setTimeout(() => finish("Microphone off"), 12000);
        status("Microphone on. Press again to cancel.");
        session.start();
      } catch {
        cancelMic();
        status("On-device recognition unavailable");
      }
    },
    close() {
      closed = true;
      output?.removeEventListener?.("voiceschanged", play);
      pause();
    },
  };
}
