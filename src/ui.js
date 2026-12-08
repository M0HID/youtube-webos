/*global __YTAF_VERSION__*/
import './spatial-navigation-polyfill.js';
import {
  configAddChangeListener,
  configRead,
  configWrite,
  configGetDesc
} from './config.js';
import './ui.css';
import { requireElement } from './player_api/helpers';
import sha256 from 'tiny-sha256';

// We handle key events ourselves.
window.__spatialNavigation__.keyMode = 'NONE';

const ARROW_KEY_CODE = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const OK_KEY_CODE = 13;
/** webOS remote Back (461), Escape (27). */
const BACK_KEY_CODES = [461, 27];

const colorCodeMap = new Map([
  [403, 'red'],

  [404, 'green'],
  [172, 'green'],

  [405, 'yellow'],
  [170, 'yellow'],

  [406, 'blue'],
  [167, 'blue'],
  [191, 'blue']
]);

/**
 * Returns the name of the color button associated with a code or null if not a color button.
 * @param {number} charCode KeyboardEvent.charCode property from event
 * @returns {string | null} Color name or null
 */
function getKeyColor(charCode) {
  if (colorCodeMap.has(charCode)) {
    return colorCodeMap.get(charCode);
  }

  return null;
}

function createConfigCheckbox(key) {
  const elmInput = document.createElement('input');
  elmInput.type = 'checkbox';
  elmInput.checked = configRead(key);

  /** @type {(evt: Event) => void} */
  const changeHandler = (evt) => {
    configWrite(key, evt.target.checked);
  };

  elmInput.addEventListener('change', changeHandler);

  configAddChangeListener(key, (evt) => {
    elmInput.checked = evt.detail.newValue;
  });

  const elmLabel = document.createElement('label');
  elmLabel.appendChild(elmInput);
  // Use non-breaking space (U+00A0)
  elmLabel.appendChild(document.createTextNode('\u00A0' + configGetDesc(key)));

  return elmLabel;
}

function createOptionsPanel() {
  const elmContainer = document.createElement('div');

  elmContainer.classList.add('ytaf-ui-container');
  elmContainer.style['display'] = 'none';
  elmContainer.setAttribute('tabindex', 0);

  elmContainer.addEventListener(
    'focus',
    () => console.debug('Options panel focused!'),
    true
  );
  elmContainer.addEventListener(
    'blur',
    () => console.debug('Options panel blurred!'),
    true
  );

  const elmHeading = document.createElement('h1');
  elmHeading.textContent = 'YouTube Settings';
  elmContainer.appendChild(elmHeading);

  elmContainer.appendChild(createConfigCheckbox('enableAdBlock'));
  elmContainer.appendChild(createConfigCheckbox('upgradeThumbnails'));
  elmContainer.appendChild(createConfigCheckbox('hideLogo'));
  elmContainer.appendChild(createConfigCheckbox('showWatch'));
  elmContainer.appendChild(createConfigCheckbox('removeShorts'));
  elmContainer.appendChild(createConfigCheckbox('forceHighResVideo'));
  elmContainer.appendChild(createConfigCheckbox('removeEndscreen'));
  elmContainer.appendChild(createConfigCheckbox('autoAccountSelect'));
  elmContainer.appendChild(createConfigCheckbox('enableSponsorBlock'));

  const elmBlock = document.createElement('blockquote');

  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockSponsor'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockIntro'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockOutro'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockInteraction'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockSelfPromo'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockMusicOfftopic'));
  elmBlock.appendChild(createConfigCheckbox('enableSponsorBlockPreview'));

  elmContainer.appendChild(elmBlock);

  const elmSponsorLink = document.createElement('small');
  elmSponsorLink.className = 'ytaf-ui-sponsor';
  elmSponsorLink.textContent =
    'Sponsor segments skipping - https://sponsor.ajay.app';
  elmContainer.appendChild(elmSponsorLink);

  const version = document.createElement('div');
  version.className = 'ytaf-ui-version';
  version.textContent = `v${__YTAF_VERSION__}`;

  elmContainer.appendChild(version);

  return elmContainer;
}

const optionsPanel = createOptionsPanel();
document.body.appendChild(optionsPanel);

let optionsPanelVisible = false;

/**
 * Show or hide the options panel.
 * @param {boolean} [visible=true] Whether to show the options panel.
 */
function showOptionsPanel(visible) {
  visible ??= true;

  if (visible && !optionsPanelVisible) {
    console.debug('Showing and focusing options panel!');
    optionsPanel.style.display = 'block';
    optionsPanelVisible = true;
    // Focus the first checkbox, not just the container, so OK toggles
    // something right away and arrow keys start from a real item.
    focusPanelItem(0);
  } else if (!visible && optionsPanelVisible) {
    console.debug('Hiding options panel!');
    optionsPanel.style.display = 'none';
    optionsPanelVisible = false;
    if (optionsPanel.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }
}

/** @returns {HTMLInputElement[]} focusable checkboxes in panel (DOM order) */
function getPanelItems() {
  return Array.prototype.slice.call(
    optionsPanel.querySelectorAll('input[type="checkbox"]')
  );
}

/** @param {number} index clamped to the list of checkboxes */
function focusPanelItem(index) {
  const items = getPanelItems();
  if (items.length === 0) {
    optionsPanel.focus();
    return;
  }
  const i = Math.max(0, Math.min(items.length - 1, index));
  items[i].focus();
  if (items[i].scrollIntoView) items[i].scrollIntoView(false);
}

/** Put focus back into the panel if it is anywhere else. */
function ensurePanelFocus() {
  if (!optionsPanelVisible) return;
  const items = getPanelItems();
  if (items.indexOf(document.activeElement) === -1) {
    console.debug('Options panel lost focus, re-focusing');
    focusPanelItem(0);
  }
}

/**
 * Handle a remote key while the options panel is visible. Called from the
 * document-level capture handler, so it runs regardless of where focus is,
 * before YouTube sees the event.
 *
 * The panel is a single column, so Up/Left go to the previous checkbox and
 * Down/Right to the next one (clamped, no wrap). This deliberately does not
 * use the spatial-navigation polyfill: the panel is not a spatnav container,
 * so navigate() searches the whole document and can land on YouTube elements
 * behind the panel.
 * @param {KeyboardEvent} evt keydown event
 */
function handleOptionsPanelKey(evt) {
  if (evt.keyCode in ARROW_KEY_CODE) {
    const items = getPanelItems();
    const cur = items.indexOf(document.activeElement);
    const dir = ARROW_KEY_CODE[evt.keyCode];
    if (cur === -1) {
      focusPanelItem(0);
    } else if (dir === 'up' || dir === 'left') {
      focusPanelItem(cur - 1);
    } else {
      focusPanelItem(cur + 1);
    }
  } else if (evt.keyCode === OK_KEY_CODE) {
    /**
     * The YouTube app generates these "OK" events from clicks (including
     * with the Magic Remote), and we don't want to send a duplicate click
     * event for those. Youtube uses the `Event` class instead of
     * `KeyboardEvent` so we check for that.
     * See issue #143 and #200 for context.
     */
    if (evt instanceof KeyboardEvent) {
      if (getPanelItems().indexOf(document.activeElement) !== -1) {
        document.activeElement.click();
      } else {
        ensurePanelFocus();
      }
    }
  } else if (BACK_KEY_CODES.indexOf(evt.keyCode) !== -1) {
    showOptionsPanel(false);
  }
}

/** @param {KeyboardEvent} evt */
function isOptionsPanelKey(evt) {
  return (
    evt.keyCode in ARROW_KEY_CODE ||
    evt.keyCode === OK_KEY_CODE ||
    BACK_KEY_CODES.indexOf(evt.keyCode) !== -1
  );
}

// If YouTube (or anything else) grabs focus while the panel is open, take it
// back. Deferred so we don't fight inside another focus handler.
document.addEventListener(
  'focusin',
  (evt) => {
    if (optionsPanelVisible && !optionsPanel.contains(evt.target)) {
      setTimeout(ensurePanelFocus, 0);
    }
  },
  true
);

window.ytaf_showOptionsPanel = showOptionsPanel;

/*
 * ---------------------------------------------------------------------------
 * PIN lock for the settings screen
 *
 * Only a salted SHA-256 hash of the PIN is stored, in its own localStorage key
 * (format: "<salt>:<hex hash>"). The plain PIN is never persisted.
 * ---------------------------------------------------------------------------
 */

const PIN_STORAGE_KEY = 'ytaf-settings-pin-hash';
const PIN_LENGTH = 4;
const PIN_MESSAGE_MS = 1500;

const PIN_CANCEL_KEY_CODES = BACK_KEY_CODES;
/** Backspace deletes the last digit (handy on keyboards / magic remote). */
const PIN_DELETE_KEY_CODE = 8;

function digitFromKeyCode(keyCode) {
  if (keyCode >= 48 && keyCode <= 57) return String(keyCode - 48); // 0-9
  if (keyCode >= 96 && keyCode <= 105) return String(keyCode - 96); // numpad
  return null;
}

function makeSalt() {
  const bytes = new Uint8Array(16);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += ('0' + bytes[i].toString(16)).slice(-2);
  }
  return out;
}

function hashPin(salt, pin) {
  return sha256(salt + ':' + pin);
}

function loadPinRecord() {
  const stored = window.localStorage.getItem(PIN_STORAGE_KEY);
  if (!stored) return null;
  const idx = stored.indexOf(':');
  if (idx <= 0) return null;
  return { salt: stored.slice(0, idx), hash: stored.slice(idx + 1) };
}

function storePin(pin) {
  const salt = makeSalt();
  window.localStorage.setItem(PIN_STORAGE_KEY, salt + ':' + hashPin(salt, pin));
}

function verifyPin(pin) {
  const rec = loadPinRecord();
  return rec !== null && hashPin(rec.salt, pin) === rec.hash;
}

function createPinOverlay() {
  const elm = document.createElement('div');
  elm.classList.add('ytaf-pin-container');
  elm.style.display = 'none';
  elm.setAttribute('tabindex', 0);

  const title = document.createElement('h1');
  elm.appendChild(title);

  const dots = document.createElement('div');
  dots.className = 'ytaf-pin-dots';
  const dotElms = [];
  for (let i = 0; i < PIN_LENGTH; i++) {
    const d = document.createElement('span');
    d.className = 'ytaf-pin-dot';
    dots.appendChild(d);
    dotElms.push(d);
  }
  elm.appendChild(dots);

  const message = document.createElement('div');
  message.className = 'ytaf-pin-message';
  elm.appendChild(message);

  const hint = document.createElement('div');
  hint.className = 'ytaf-pin-hint';
  hint.textContent = 'Use the number keys 0-9. Press BACK to cancel.';
  elm.appendChild(hint);

  return { elm, title, dotElms, message };
}

const pinOverlay = createPinOverlay();
document.body.appendChild(pinOverlay.elm);

/**
 * @type {null | {
 *   mode: 'set' | 'confirm' | 'verify',
 *   digits: string,
 *   firstPin: string | null,
 *   locked: boolean
 * }}
 */
let pinState = null;
let pinCloseTimer = null;

function pinPromptActive() {
  return pinState !== null;
}

function renderPinOverlay(messageText, isError) {
  const titles = {
    set: 'Create a 4-digit PIN for settings',
    confirm: 'Enter the same PIN again to confirm',
    verify: 'Enter PIN to open YouTube Settings'
  };
  pinOverlay.title.textContent = titles[pinState.mode];
  pinOverlay.dotElms.forEach((d, i) => {
    d.classList.toggle('filled', i < pinState.digits.length);
  });
  pinOverlay.message.textContent = messageText || '';
  pinOverlay.message.classList.toggle('error', !!isError);
}

function openPinPrompt() {
  if (pinCloseTimer !== null) {
    clearTimeout(pinCloseTimer);
    pinCloseTimer = null;
  }
  const hasPin = loadPinRecord() !== null;
  pinState = {
    mode: hasPin ? 'verify' : 'set',
    digits: '',
    firstPin: null,
    locked: false
  };
  renderPinOverlay(hasPin ? '' : 'No PIN is set yet. Choose one now.', false);
  pinOverlay.elm.style.display = 'block';
  pinOverlay.elm.focus();
}

function closePinPrompt() {
  if (pinCloseTimer !== null) {
    clearTimeout(pinCloseTimer);
    pinCloseTimer = null;
  }
  pinState = null;
  pinOverlay.elm.style.display = 'none';
  pinOverlay.elm.blur();
}

/** Show an error briefly, then close without opening settings. */
function failPinPrompt(text) {
  pinState.locked = true;
  renderPinOverlay(text, true);
  pinCloseTimer = setTimeout(closePinPrompt, PIN_MESSAGE_MS);
}

function onPinComplete() {
  const entered = pinState.digits;

  if (pinState.mode === 'set') {
    pinState.firstPin = entered;
    pinState.mode = 'confirm';
    pinState.digits = '';
    renderPinOverlay('', false);
  } else if (pinState.mode === 'confirm') {
    if (entered !== pinState.firstPin) {
      pinState.firstPin = null;
      failPinPrompt('PINs did not match. No PIN was saved.');
      return;
    }
    storePin(entered);
    pinState.firstPin = null;
    closePinPrompt();
    showNotification('Settings PIN saved', 2000, 'green');
    showOptionsPanel(true);
  } else if (verifyPin(entered)) {
    closePinPrompt();
    showOptionsPanel(true);
  } else {
    failPinPrompt('Incorrect PIN');
  }
}

/** @param {KeyboardEvent} evt keydown event while the PIN prompt is open */
function handlePinKey(evt) {
  if (PIN_CANCEL_KEY_CODES.indexOf(evt.keyCode) !== -1) {
    closePinPrompt();
    return;
  }
  if (pinState.locked) return;

  if (evt.keyCode === PIN_DELETE_KEY_CODE) {
    pinState.digits = pinState.digits.slice(0, -1);
    renderPinOverlay('', false);
    return;
  }

  const digit = digitFromKeyCode(evt.keyCode);
  if (digit === null) return;

  pinState.digits += digit;
  renderPinOverlay('', false);
  if (pinState.digits.length >= PIN_LENGTH) {
    onPinComplete();
  }
}

const eventHandler = (evt) => {
  console.debug(
    'Key event:',
    evt.type,
    evt.charCode,
    evt.keyCode,
    evt.defaultPrevented
  );

  if (pinPromptActive() && getKeyColor(evt.charCode) !== 'green') {
    // PIN overlay is modal: swallow every key so YouTube doesn't react.
    evt.preventDefault();
    evt.stopPropagation();
    if (evt.type === 'keydown') handlePinKey(evt);
    return false;
  }

  if (optionsPanelVisible && isOptionsPanelKey(evt)) {
    // Settings panel is modal for navigation keys: route them to the panel
    // no matter where focus is, and keep them away from YouTube.
    evt.preventDefault();
    evt.stopPropagation();
    if (evt.stopImmediatePropagation) evt.stopImmediatePropagation();
    if (evt.type === 'keydown') handleOptionsPanelKey(evt);
    return false;
  }

  if (getKeyColor(evt.charCode) === 'green') {
    console.debug('Taking over!');

    evt.preventDefault();
    evt.stopPropagation();

    if (evt.type === 'keydown') {
      if (optionsPanelVisible) {
        // Closing settings never needs the PIN.
        showOptionsPanel(false);
      } else if (pinPromptActive()) {
        closePinPrompt();
      } else {
        // Opening settings is PIN-protected.
        openPinPrompt();
      }
    }
    return false;
  } else if (getKeyColor(evt.charCode) === 'blue') {
    evt.preventDefault();
    evt.stopPropagation();

    if (evt.type === 'keydown') {
      // Toggle Audio-Only mode.
      initAudioOnlyToggle();
    }
    return false;
  }
  return true;
};

document.addEventListener('keydown', eventHandler, true);
document.addEventListener('keypress', eventHandler, true);
document.addEventListener('keyup', eventHandler, true);

const COLOR_MAP = {
  red: 'rgba(255, 0, 0, 0.9)',
  green: 'rgba(0, 162, 0, 0.9)',
  yellow: 'rgba(255, 255, 0, 0.9)',
  blue: 'rgba(0, 128, 255, 0.9)',
  grey: 'rgba(255, 255, 255, 0.5)',
  none: 'rgba(0, 0, 0, 0)'
};

export function showNotification(text, time = 3000, color = 'grey') {
  if (!document.querySelector('.ytaf-notification-container')) {
    console.debug('Adding notification container');
    const c = document.createElement('div');
    c.classList.add('ytaf-notification-container');
    document.body.appendChild(c);
  }

  const elm = document.createElement('div');
  const elmInner = document.createElement('div');
  elmInner.innerText = text;
  elmInner.classList.add('message');
  elmInner.classList.add('message-hidden');
  elm.appendChild(elmInner);
  document.querySelector('.ytaf-notification-container').appendChild(elm);
  elmInner.style.borderColor = COLOR_MAP[color] || color;

  setTimeout(() => {
    elmInner.classList.remove('message-hidden');
  }, 100);
  setTimeout(() => {
    elmInner.classList.add('message-hidden');
    setTimeout(() => {
      elm.remove();
    }, 1000);
  }, time);
}

/**
 * Initialize ability to hide YouTube logo in top right corner.
 */
function initHideLogo() {
  const style = document.createElement('style');
  document.head.appendChild(style);

  /** @type {(hide: boolean) => void} */
  const setHidden = (hide) => {
    const visibility = hide ? 'hidden' : 'visible';
    style.textContent = `ytlr-redux-connect-ytlr-logo-entity { visibility: ${visibility}; }`;
  };

  setHidden(configRead('hideLogo'));

  configAddChangeListener('hideLogo', (evt) => {
    setHidden(evt.detail.newValue);
  });
}

function applyUIFixes() {
  try {
    const bodyClasses = document.body.classList;

    const observer = new MutationObserver(function bodyClassCallback(
      _records,
      _observer
    ) {
      try {
        if (bodyClasses.contains('app-quality-root')) {
          bodyClasses.remove('app-quality-root');
        }
      } catch (e) {
        console.error('error in <body> class observer callback:', e);
      }
    });

    observer.observe(document.body, {
      subtree: false,
      childList: false,
      attributes: true,
      attributeFilter: ['class'],
      characterData: false
    });
  } catch (e) {
    console.error('error setting up <body> class observer:', e);
  }
}

let audioOnlyEnabled = false;
let overlayObserver = null;

async function initAudioOnlyToggle() {
  const elVideo = await requireElement('video', HTMLVideoElement);

  audioOnlyEnabled = !audioOnlyEnabled;
  elVideo.style.visibility = audioOnlyEnabled ? 'hidden' : '';

  const AUDIO_OVERLAY_SELECTOR = '.ytLrAudioPlayerOverlayAudioMode';
  const YTAF_OVERLAY_CLASS = 'ytaf-ui-watchControl-overlayMessage';

  const applyAudioOverlayFilter = () => {
    const node = document.querySelector(AUDIO_OVERLAY_SELECTOR);
    if (!node) return;
    if (audioOnlyEnabled) {
      node.style.setProperty('filter', 'brightness(0)', 'important');
    } else {
      node.style.removeProperty('filter');
    }
  };
  applyAudioOverlayFilter();

  showNotification(
    `Audio-Only mode: ${audioOnlyEnabled ? 'Enabled' : 'Disabled'}`,
    2000,
    'blue'
  );

  const controlsContainer = await requireElement(
    '[idomkey="controls"]',
    HTMLElement
  );

  const updateOverlay = (root = controlsContainer) => {
    let overlay = root.querySelector(`.${YTAF_OVERLAY_CLASS}`);

    if (!audioOnlyEnabled) {
      overlay?.remove();
      return;
    }

    if (overlay) return;

    overlay = Object.assign(document.createElement('div'), {
      textContent: 'Audio-Only Mode Enabled - Press [BLUE] to toggle',
      className: YTAF_OVERLAY_CLASS
    });
    root.prepend(overlay);
  };
  updateOverlay();

  if (overlayObserver) overlayObserver.disconnect();
  overlayObserver = new MutationObserver(() => {
    updateOverlay();
    applyAudioOverlayFilter();
  });

  overlayObserver.observe(controlsContainer, {
    childList: true,
    subtree: true
  });
}

applyUIFixes();
initHideLogo();
