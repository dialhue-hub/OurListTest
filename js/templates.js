// Plantillas de listas. Para agregar un tipo nuevo (películas, recetas, libros...)
// basta con crear una lista desde la plantilla "generic" en Ajustes, o añadir otra plantilla aquí.

export const TEMPLATES = {
  places: {
    label: 'Planes y lugares',
    statuses: ['Propuesto', 'Vamos', 'Hecho'],
    place: true, date: true, tags: true, notes: true, surprise: true, map: true, rank: true,
    rankQ: '¿Qué tantas ganas tienes de ir?',
    dateLabel: 'Fecha tentativa',
    notesLabel: 'Notas',
    addLabel: 'Nuevo plan',
    emojis: ['❤️', '🙌', '🤔', '✨']
  },
  songs: {
    label: 'Música',
    statuses: ['Por escuchar', 'Escuchada'],
    song: true, notes: true, tags: true,
    notesLabel: 'Recuerdo: ¿por qué la recomiendas?',
    addLabel: 'Nueva canción',
    emojis: ['❤️', '🔥', '🥰', '🎧', '😭', '✨']
  },
  generic: {
    label: 'Lista libre',
    statuses: ['Pendiente', 'En curso', 'Hecho'],
    link: true, date: true, tags: true, notes: true, surprise: true, rank: true,
    rankQ: '¿Qué tantas ganas tienes?',
    dateLabel: 'Fecha',
    notesLabel: 'Notas',
    addLabel: 'Nuevo elemento',
    emojis: ['❤️', '🙌', '🤔', '✨']
  }
};

export const DEFAULT_LISTS = [
  { id: 'plans', name: 'Planes', icon: '🗺️', template: 'places' },
  { id: 'music', name: 'Música', icon: '🎵', template: 'songs' }
];

export const COLORS = ['#D9694A', '#4F7CAC', '#5E9C76', '#8C6BB1', '#D4A03C', '#D46A8C'];
export const NOTE_COLORS = ['#FFE58A', '#FFC9D6', '#BFEAD2', '#BFDDF5'];
export const LIST_ICONS = ['🎬', '📚', '🍝', '🛍️', '🌱', '✈️', '🎮', '🎁', '🍷', '💡'];
