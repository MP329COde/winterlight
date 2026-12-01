// Point d'entrée du worker de génération des textures (voir workerPool dans textures.js).
// Le worker charge textures.js en premier : son ordre d'évaluation est alors celui du fil principal.
// Entrer directement par textures.js provoquait un cycle (wall-textures.js, floor-textures-*.js
// importent textures.js) qui laissait les générateurs non initialisés : le worker échouait et la
// génération redevenait synchrone sur le fil principal.
import './textures.js';
