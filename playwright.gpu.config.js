// Passage local rapide : mêmes tests, rendu par la carte graphique. La CI garde le rendu logiciel.
import base from './playwright.config.js';
export default { ...base, use: { ...base.use, launchOptions: { ...base.use.launchOptions, args: ['--use-angle=metal', '--enable-gpu'] } } };
