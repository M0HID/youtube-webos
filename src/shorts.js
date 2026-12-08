/* eslint no-redeclare: 0 */
/* global fetch:writable */
import { configRead } from './config';

const SHELF_SHORTS = 'TVHTML5_SHELF_RENDERER_TYPE_SHORTS';

// Renderer keys that only ever contain Shorts content.
const SHORTS_RENDERER_KEYS = [
  'reelItemRenderer',
  'reelShelfRenderer',
  'shortsLockupViewModel'
];

// Properties on a renderer that may hold the command run when it is selected.
const COMMAND_KEYS = ['onSelectCommand', 'navigationEndpoint', 'command'];

const origParse = JSON.parse;
JSON.parse = function () {
  const r = origParse.apply(this, arguments);
  if (r === null || typeof r !== 'object' || !configRead('removeShorts')) {
    return r;
  }

  // Covers every response: home, search, subscriptions (first page and
  // gridContinuation pagination), sidebar/guide, watch-next, etc.
  stripShorts(r, new WeakSet());

  return r;
};

/**
 * Whether a command (e.g. `onSelectCommand`) opens the Shorts player.
 * @param {any} cmd
 * @returns {boolean}
 */
function isReelCommand(cmd) {
  if (!cmd || typeof cmd !== 'object') return false;
  if (cmd.reelWatchEndpoint != null) return true;
  // Sidebar / guide "Shorts" entry
  if (cmd.browseEndpoint?.browseId === 'FEshorts') return true;

  const cmds = cmd.commandExecutorCommand?.commands;
  if (Array.isArray(cmds)) {
    return cmds.some((c) => c?.reelWatchEndpoint != null);
  }
  return false;
}

/**
 * Whether an array element (a `{ fooRenderer: {...} }` wrapper) is a Short
 * tile, or a shelf that only shows Shorts.
 * @param {any} elm
 * @param {WeakSet<any[]>} emptied Arrays that became empty due to filtering
 * @returns {boolean}
 */
function isShortsElement(elm, emptied) {
  if (!elm || typeof elm !== 'object' || Array.isArray(elm)) return false;

  for (const key in elm) {
    const renderer = elm[key];
    if (!renderer || typeof renderer !== 'object') continue;

    if (SHORTS_RENDERER_KEYS.indexOf(key) !== -1) return true;

    // Shorts shelf (as in the original subscriptions-only filter)
    if (renderer.tvhtml5ShelfRendererType === SHELF_SHORTS) return true;

    // Short tile (tileRenderer etc.) that opens the Shorts player
    for (const ck of COMMAND_KEYS) {
      if (isReelCommand(renderer[ck])) return true;
    }

    // Shelf whose item list consisted solely of Shorts and is now empty
    const listItems = renderer.content?.horizontalListRenderer?.items;
    if (Array.isArray(listItems) && emptied.has(listItems)) return true;
  }

  return false;
}

/**
 * Recursively remove Shorts tiles and Shorts shelves from every array in the
 * parsed object, in place.
 * @param {any} node
 * @param {WeakSet<any[]>} emptied
 */
function stripShorts(node, emptied) {
  if (Array.isArray(node)) {
    // Recurse first so shelves emptied by filtering can be removed afterwards.
    for (let i = 0; i < node.length; i++) {
      const child = node[i];
      if (child !== null && typeof child === 'object') {
        stripShorts(child, emptied);
      }
    }

    const before = node.length;
    for (let i = node.length - 1; i >= 0; i--) {
      if (isShortsElement(node[i], emptied)) {
        node.splice(i, 1);
      }
    }
    if (before > 0 && node.length === 0) {
      emptied.add(node);
    }
    return;
  }

  for (const key in node) {
    const child = node[key];
    if (child !== null && typeof child === 'object') {
      stripShorts(child, emptied);
    }
  }
}
