const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// Frecuencias de Do4 a La4 para los 6 puntos Braille
const braillePoints = {
  1: { note: "Do", freq: 261.63 },
  2: { note: "Re", freq: 293.66 },
  3: { note: "Mi", freq: 329.63 },
  4: { note: "Fa", freq: 349.23 },
  5: { note: "Sol", freq: 392.00 },
  6: { note: "La", freq: 440.00 }
};

// Diccionario de traducción de acordes a letras y vocales acentuadas
const brailleAlphabetMap = {
  'a': [1], 'b': [1,2], 'c': [1,4], 'd': [1,4,5], 'e': [1,5],
  'f': [1,2,4], 'g': [1,2,4,5], 'h': [1,2,5], 'i': [2,4], 'j': [2,4,5],
  'k': [1,3], 'l': [1,2,3], 'm': [1,3,4], 'n': [1,3,4,5], 'o': [1,3,5],
  'p': [1,2,3,4], 'q': [1,2,3,4,5], 'r': [1,2,3,5], 's': [2,3,4], 't': [2,3,4,5],
  'u': [1,3,6], 'v': [1,2,3,6], 'w': [2,4,5,6], 'x': [1,3,4,6], 'y': [1,3,4,5,6], 'z': [1,3,5,6],
  'á': [1,2,3,5,6],
  'é': [2,3,4,6],
  'í': [3,4],
  'ó': [3,4,6],
  'ú': [2,3,4,5,6]
};

// Orden exacto de visualización según la cartilla de referencia
const alphabetOrder = [
  { letter: 'a', points: [1] },
  { letter: 'b', points: [1,2] },
  { letter: 'c', points: [1,4] },
  { letter: 'd', points: [1,4,5] },
  { letter: 'e', points: [1,5] },
  { letter: 'f', points: [1,2,4] },
  { letter: 'g', points: [1,2,4,5] },
  { letter: 'h', points: [1,2,5] },
  { letter: 'i', points: [2,4] },
  { letter: 'j', points: [2,4,5] },
  { letter: 'k', points: [1,3] },
  { letter: 'l', points: [1,2,3] },
  { letter: 'm', points: [1,3,4] },
  { letter: 'n', points: [1,3,4,5] },
  { letter: 'o', points: [1,3,5] },
  { letter: 'p', points: [1,2,3,4] },
  { letter: 'q', points: [1,2,3,4,5] },
  { letter: 'r', points: [1,2,3,5] },
  { letter: 's', points: [2,3,4] },
  { letter: 't', points: [2,3,4,5] },
  { letter: 'u', points: [1,3,6] },
  { letter: 'v', points: [1,2,3,6] },
  { letter: 'x', points: [1,3,4,6] },
  { letter: 'y', points: [1,3,4,5,6] },
  { letter: 'z', points: [1,3,5,6] },
  { letter: 'w', points: [2,4,5,6] }
];

// Vocales acentuadas según la referencia (Á, É, Í, Ó, Ú)
const accentedVowelsOrder = [
  { letter: 'á', points: [1,2,3,5,6] },
  { letter: 'é', points: [2,3,4,6] },
  { letter: 'í', points: [3,4] },
  { letter: 'ó', points: [3,4,6] },
  { letter: 'ú', points: [2,3,4,5,6] }
];

// Mapeo exacto de las dos regiones de teclado
const keyMap = {
  // Puntos 1, 2, 3 en dos regiones distintas
  'q': 1, 'a': 2, 'z': 3,
  'y': 1, 'h': 2, 'n': 3,

  // Puntos 4, 5, 6 en dos regiones distintas
  'w': 4, 's': 5, 'x': 6,
  'u': 4, 'j': 5, 'm': 6
};

let activePointsSet = new Set();
let isPlaying = false;

// Función auxiliar para pausas rítmicas en milisegundos
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- SÍNTESIS ACÚSTICA DE PIANO REAL (Armónicos + Envolvente ADSR) ---
function playPointSound(pointNumber, duration = 1.2) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  
  const pointData = braillePoints[pointNumber];
  if (!pointData) return;

  const now = audioCtx.currentTime;
  const f0 = pointData.freq;

  const harmonics = [
    { ratio: 1,   gain: 0.35, type: 'triangle', decay: duration },
    { ratio: 2,   gain: 0.18, type: 'sine',     decay: duration * 0.75 },
    { ratio: 3,   gain: 0.08, type: 'sine',     decay: duration * 0.5 },
    { ratio: 4,   gain: 0.04, type: 'sine',     decay: duration * 0.3 },
    { ratio: 0.5, gain: 0.06, type: 'sine',     decay: duration * 0.85 }
  ];

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2200, now);
  filter.frequency.exponentialRampToValueAtTime(600, now + duration);
  filter.connect(audioCtx.destination);

  harmonics.forEach(h => {
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    osc.type = h.type;
    osc.frequency.setValueAtTime(f0 * h.ratio, now);

    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(h.gain, now + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + h.decay);

    osc.connect(gainNode);
    gainNode.connect(filter);

    osc.start(now);
    osc.stop(now + h.decay + 0.05);
  });
}

// Reproducir los puntos de una letra o vocal acentuada de forma MELÓDICA (1 segundo por punto)
async function playLetterMelody(points) {
  const sortedPoints = [...points].sort((a, b) => a - b);

  for (let pointNum of sortedPoints) {
    document.querySelectorAll('.dot').forEach(btn => btn.classList.remove('active'));

    const dotBtn = document.querySelector(`.dot[data-point="${pointNum}"]`);
    if (dotBtn) dotBtn.classList.add('active');
    
    playPointSound(pointNum, 1.1);
    await sleep(1000);
  }

  document.querySelectorAll('.dot').forEach(btn => btn.classList.remove('active'));
}

// Función reutilizable para crear tarjetas con mini matriz Braille
function createBrailleCard(item, extraClass = '') {
  const card = document.createElement('div');
  card.className = `letter-card ${extraClass}`.trim();
  card.title = `Escuchar patrón melódico de ${item.letter.toUpperCase()}`;

  const letterSpan = document.createElement('span');
  letterSpan.className = 'card-letter';
  letterSpan.textContent = item.letter.toUpperCase();
  card.appendChild(letterSpan);

  const miniBraille = document.createElement('div');
  miniBraille.className = 'mini-braille';

  const dotOrder = [1, 4, 2, 5, 3, 6];
  dotOrder.forEach(pointNum => {
    const miniDot = document.createElement('div');
    miniDot.className = 'mini-dot';
    if (item.points.includes(pointNum)) {
      miniDot.classList.add('filled');
    }
    miniBraille.appendChild(miniDot);
  });

  card.addEventListener('click', async () => {
    if (isPlaying) return;
    isPlaying = true;
    await playLetterMelody(item.points);
    isPlaying = false;
  });

  card.appendChild(miniBraille);
  return card;
}

// Renderizar panel lateral del abecedario
const grid = document.getElementById('alphabet-grid');
alphabetOrder.forEach(item => {
  grid.appendChild(createBrailleCard(item));
});

// Renderizar sección inferior de vocales acentuadas
const accentsGrid = document.getElementById('accent-vowels-grid');
accentedVowelsOrder.forEach(item => {
  accentsGrid.appendChild(createBrailleCard(item, 'accent-card'));
});

// Control del Teclado
document.addEventListener('keydown', (e) => {
  if (isPlaying) return;

  const key = e.key.toLowerCase();
  const outputArea = document.getElementById('text-output');

  if (keyMap[key] !== undefined) {
    if (e.repeat) return;

    const point = keyMap[key];
    activePointsSet.add(point);

    const dotBtn = document.querySelector(`.dot[data-point="${point}"]`);
    if (dotBtn) dotBtn.classList.add('active');
    playPointSound(point);
    return;
  }

  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    
    if (activePointsSet.size > 0) {
      translateChordToText();
    } else if (e.key === ' ') {
      outputArea.value += ' ';
    }
  }

  if (e.key === 'Backspace') {
    e.preventDefault();
    outputArea.value = outputArea.value.slice(0, -1);
    activePointsSet.clear();
  }
});

document.addEventListener('keyup', (e) => {
  if (isPlaying) return;

  const key = e.key.toLowerCase();
  if (keyMap[key] !== undefined) {
    const point = keyMap[key];
    const dotBtn = document.querySelector(`.dot[data-point="${point}"]`);
    if (dotBtn) dotBtn.classList.remove('active');
  }
});

// Traduce la combinación acumulada en el Set a una letra o vocal acentuada
function translateChordToText() {
  const currentArray = Array.from(activePointsSet).sort((a, b) => a - b);
  if (currentArray.length === 0) return;

  let foundLetter = '';
  for (let [letter, points] of Object.entries(brailleAlphabetMap)) {
    if (JSON.stringify(points) === JSON.stringify(currentArray)) {
      foundLetter = letter;
      break;
    }
  }

  const outputArea = document.getElementById('text-output');
  if (foundLetter) {
    outputArea.value += foundLetter.toUpperCase();
  } else {
    outputArea.value += '?';
  }

  activePointsSet.clear();
}

// Botón para limpiar todo el texto
document.getElementById('clear-btn').addEventListener('click', () => {
  if (isPlaying) return;
  document.getElementById('text-output').value = '';
  activePointsSet.clear();
});

// Interacción por clics en los puntos centrales
document.querySelectorAll('.dot').forEach(button => {
  button.addEventListener('click', () => {
    if (isPlaying) return;
    const point = parseInt(button.dataset.point);
    playPointSound(point);
    const dotBtn = document.querySelector(`.dot[data-point="${point}"]`);
    dotBtn.classList.add('active');
    setTimeout(() => dotBtn.classList.remove('active'), 500);
  });
});

// --- MODO REPRODUCCIÓN MELÓDICA DE PALABRA / FRASE ---
const playBtn = document.getElementById('play-btn');

playBtn.addEventListener('click', async () => {
  const text = document.getElementById('text-output').value.trim().toLowerCase();
  
  if (!text || isPlaying) return;

  isPlaying = true;
  playBtn.disabled = true;
  playBtn.textContent = '🎹 Reproduciendo...';

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === ' ') {
      await sleep(1000);
    } else if (brailleAlphabetMap[char]) {
      const points = brailleAlphabetMap[char];
      await playLetterMelody(points);
      await sleep(400);
    }
  }

  document.querySelectorAll('.dot').forEach(btn => btn.classList.remove('active'));
  
  isPlaying = false;
  playBtn.disabled = false;
  playBtn.textContent = '🔊 Reproducir frase';
});