// Configuración pública.
// - GOOGLE_API_KEY: clave de Google Maps (Places API New). Es pública por diseño: se protege restringiéndola
//   por dominio (HTTP referrer) y a la API de Places en Google Cloud. Vacía = búsqueda básica (OpenStreetMap), sin fotos.
// - RESOLVER_URL: dirección del servicio gratuito (worker/) que abre enlaces CORTOS de Google Maps / Apple Maps.
//   Vacía = solo se leen enlaces largos, coordenadas y búsquedas por nombre.
export const GOOGLE_API_KEY = '';
export const RESOLVER_URL = 'https://ourlist-links.dialhue-228.workers.dev';

// Versión visible en Ajustes (sirve para saber qué versión está corriendo cada teléfono)
export const APP_VERSION = '0.4.0';
