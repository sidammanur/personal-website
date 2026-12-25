/**
 * The six things that come apart. The words next to each one are in index.html. Its part names have to match the
 * names here, and the drawing's labels turn gold for the ones it lists as mods.
 */
import { WORLDS } from './worlds.js';

/** Made in Blender, so only the names of the parts are here. @param {string} name @param {number} yaw @param {string[]} parts @returns {Model} */
const fromBlender = (name, yaw, parts) => ({ yaw, file: `models/${name}.glb`, still: `models/${name}.webp`, parts });

/** In the order of the tabs. @type {Record<string, Model>} */
export const MODELS = {
  keyboard: fromBlender('keyboard', -0.5, ['case', 'tape mod', 'circuit board', 'foam', 'plate', 'stabilizers', 'switches', 'keycaps']),
  mouse: fromBlender('mouse', 2.3, ['top shell', 'grips', 'scroll wheel', 'switches', 'board', 'battery', 'bottom shell', 'skates']),
  guitar: fromBlender('guitar', -0.42, ['tuners and strings', 'neck and frets', 'pickups', 'bridge', 'pickguard', 'pots and wiring', 'hidden preamp', 'battery', 'body']),
  bass: fromBlender('bass', -0.42, ['tuners and strings', 'neck and frets', 'pickup', 'bridge', 'push-pull knob', 'preamp', 'battery', 'body']),
  minecraft: WORLDS['1.21'],
  'mechanical pencil': { ...fromBlender('pencil', -0.38, ['tip', 'push-point nib', 'grip', 'lead tube', 'barrel', 'clip', 'cap']), flat: true, springy: ['tip', 'push-point nib'] },
};
