// Ambiance selon l'heure réelle (option « dayCycle ») : aube, jour, crépuscule, nuit.
// Module pur : il ne modifie jamais les réglages enregistrés, seulement ceux envoyés au moteur.

/** Moment du jour à partir de l'heure locale (journée d'hiver : lever vers 8 h, coucher vers 17 h). */
export function dayPhase(date) {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 6.5 && hour < 9) return 'dawn';
  if (hour >= 9 && hour < 16) return 'day';
  if (hour >= 16 && hour < 18.5) return 'dusk';
  return 'night';
}

// La nuit ne change rien : la boucle précalculée des réglages reste utilisée.
const LOOKS = {
  dawn: { skyMood: 'dawn', exposure: 1.02, roomLight: 1.2, moonLight: 1 },
  day: { skyMood: 'day', exposure: .96, roomLight: 1.65, moonLight: 1.25 },
  dusk: { skyMood: 'dusk', exposure: 1.04, roomLight: .9, moonLight: 1 }
};
const clamp = value => Math.max(0, Math.min(2, value));

export function applyDayCycle(settings, date = new Date()) {
  const look = settings.dayCycle ? LOOKS[dayPhase(date)] : null;
  if (!look) return settings;
  return { ...settings, skyMood: look.skyMood,
    exposure: Math.max(.3, Math.min(2.5, settings.exposure * look.exposure)),
    roomLight: clamp(settings.roomLight * look.roomLight), moonLight: clamp(settings.moonLight * look.moonLight) };
}
