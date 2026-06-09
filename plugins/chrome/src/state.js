// Shared service worker state for the browser control extension.
var CLICK_ID_ATTR = 'data-deepagents_click_id';
var REF_PREFIX = 'e';
var WS_URL = 'ws://127.0.0.1:19222';
var RECONNECT_INTERVAL = 3000;
var ws = null;
var reconnectTimer = null;
