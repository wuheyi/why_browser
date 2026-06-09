/**
 * DeepAgents Browser Control - Background Service Worker
 *
 * The implementation is split into reviewable modules under plugins/chrome/src.
 * This file remains the MV3 service worker entrypoint.
 */

importScripts(
  'src/state.js',
  'src/connection.js',
  'src/messageRouter.js',
  'src/targeting.js',
  'src/debuggerScreenshot.js',
  'src/click.js',
  'src/fillAndText.js',
  'src/legacyEval.js',
  'src/tabsInfoScroll.js',
  'src/snapshot.js',
  'src/advancedInput.js',
  'src/formControls.js',
  'src/keyboardScrollDrag.js',
  'src/screenshotsAndFiles.js',
  'src/elementState.js',
  'src/downloadsEval.js',
  'src/navigationWait.js',
  'src/lifecycle.js'
);
