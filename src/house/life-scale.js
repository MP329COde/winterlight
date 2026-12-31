// Le catalogue est dessiné environ une fois et demie trop grand (voir real-scale.js) : dans une maison à
// taille réelle, chaque meuble reprend sa vraie taille. Les maisons miniatures gardent le catalogue tel quel.
import { insertScale } from '../real-scale.js';

const OUTDOORS = { base: 'empty', elements: [] };
export const lifeScale = (block, item) => block.height / block.floors < 2.3 ? 1 : insertScale(OUTDOORS, item.type, item.params ?? {});
