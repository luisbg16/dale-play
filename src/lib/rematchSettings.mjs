export const ROUND_OPTIONS = [5, 10, 15, 20]
export const ANSWER_TIME_OPTIONS = [10, 15, 20, 30]
export const GENRE_OPTIONS = [
  'Urbano / Reggaetón',
  'Rock / Alternativo',
  'Pop',
  'Salsa / Tropical',
  'Balada / Romántica',
  'Regional / Ranchera',
  'Bachata'
]

export function settingsFromRoom(room) {
  return {
    total_rounds: Number(room.total_rounds),
    genres: Array.isArray(room.genres) ? [...room.genres] : [],
    allow_retries: room.allow_retries !== false,
    one_note_answer_seconds: Number(room.one_note_answer_seconds || 10)
  }
}

export function toggleGenre(genres, genre) {
  return genres.includes(genre)
    ? genres.filter(current => current !== genre)
    : [...genres, genre]
}

export function isValidRematch(settings, oneNote) {
  return ROUND_OPTIONS.includes(settings.total_rounds)
    && Array.isArray(settings.genres)
    && settings.genres.every(genre => GENRE_OPTIONS.includes(genre))
    && new Set(settings.genres).size === settings.genres.length
    && (!oneNote || (ANSWER_TIME_OPTIONS.includes(settings.one_note_answer_seconds)
      && typeof settings.allow_retries === 'boolean'))
}

export function didStartRematch(previousStatus, currentStatus) {
  return previousStatus === 'finished' && currentStatus === 'playing'
}
