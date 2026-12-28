// Transcripción (Web Speech API) y grabación temporal para escucharte. El audio no se guarda.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
// En el móvil el micrófono no admite transcribir y grabar a la vez, y el modo continuo repite frases:
// ahí se transcribe frase a frase y sin grabación.
const MOBILE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canRecordAudio = () => !(MOBILE && Recognition);
export const speechSupported = () => !!Recognition;

const MESSAGES = {
  'not-allowed': 'Chrome no tiene permiso para usar el micrófono. Actívalo en el icono junto a la dirección de la página.',
  'service-not-allowed': 'El navegador ha bloqueado el servicio de voz.',
  'audio-capture': 'No se detecta ningún micrófono.',
  network: 'La transcripción de Chrome necesita conexión a internet.',
  'language-not-supported': 'El navegador no admite este idioma para transcribir.',
};

/** Reconocimiento continuo: Chrome lo corta en los silencios, así que se reinicia hasta llamar a stop(). */
export function createTranscriber({ lang, onText, onProblem }) {
  let rec = null, active = false, finalText = '', interim = '', onEnded = null;
  const emit = () => onText(finalText, interim);
  const commit = () => {
    if (interim.trim()) finalText = `${finalText} ${interim.trim()}`.trim();
    interim = '';
  };
  function begin() {
    rec = new Recognition();
    rec.lang = lang;
    rec.continuous = !MOBILE;
    rec.interimResults = true;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        if (e.results[i].isFinal) finalText = `${finalText} ${t}`.trim();
        else interim = `${interim} ${t}`.trim();
      }
      emit();
    };
    rec.onerror = (e) => {
      if (MESSAGES[e.error]) { active = false; onProblem(MESSAGES[e.error]); }
    };
    rec.onend = () => {
      commit(); emit();
      if (active) setTimeout(() => { if (active) begin(); }, 200);
      else if (onEnded) onEnded();
    };
    try { rec.start(); } catch { active = false; onProblem('No se ha podido iniciar la transcripción.'); }
  }
  return {
    start() {
      if (!Recognition) return;
      active = true;
      begin();
    },
    stop() {
      active = false;
      return new Promise((resolve) => {
        let finished = false;
        const end = () => { if (!finished) { finished = true; commit(); resolve(finalText); } };
        if (!rec) return end();
        onEnded = end;
        setTimeout(end, 1500); // por si el navegador no avisa del final
        try { rec.stop(); } catch { end(); }
      });
    },
  };
}

/** Pide el micrófono una vez. Devuelve null si no se puede grabar audio. */
export async function openMic() {
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return null; }
}
export function createRecorder(stream) {
  if (!stream || !window.MediaRecorder) return null;
  try {
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    return {
      start: () => rec.start(1000),
      stop: () => new Promise((resolve) => {
        const end = () => resolve(chunks.length ? URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })) : null);
        if (rec.state === 'inactive') return end();
        rec.onstop = end;
        rec.stop();
      }),
    };
  } catch { return null; }
}
export const closeMic = (stream) => stream?.getTracks().forEach((t) => t.stop());

export function speak(text, lang) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === lang);
  if (voice) u.voice = voice;
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
