// Enregistrements facultatifs (option « soundSource ») : voir src/assets/audio/CREDITS.md.
// Les fichiers ne sont chargés qu'à l'activation d'une piste ; sans fichier, le son reste synthétique.
export const TRACKS = [['silentNight', 'Douce nuit'], ['jingleBells', 'Vive le vent'], ['carol', 'Nous vous souhaitons un joyeux Noël']];
export const RECORDINGS = {
  fire: new URL('./assets/audio/fire.mp3', import.meta.url).href,
  forest: new URL('./assets/audio/forest.mp3', import.meta.url).href,
  clock: new URL('./assets/audio/clock.mp3', import.meta.url).href
};
export const MUSIC = {
  silentNight: new URL('./assets/audio/silent-night.mp3', import.meta.url).href,
  jingleBells: new URL('./assets/audio/jingle-bells.mp3', import.meta.url).href,
  carol: new URL('./assets/audio/merry-christmas.mp3', import.meta.url).href
};

export function recordingsFor(settings) {
  // La musique est toujours un enregistrement ; les ambiances seulement sur demande.
  return { ...(settings.soundSource === 'recorded' ? RECORDINGS : {}), music: MUSIC[settings.musicTrack] };
}
