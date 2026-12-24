import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { loadModelViewerSoon } from './modelViewer.js';
import { shareHandle } from './backend/video/captureHandle.js';
import { trackTabbing } from './focusRing.js';
import { stopFocusZoom } from './focusZoom.js';
import { rememberLiveAsk } from './backend/design/liveSwitch.js';
import './styles/fonts.css';
import './styles/studio.css';
import './styles/site.css';
// Later additions load after the styles they extend.
import './backend/workspace.css';

// `?live=on` in the address, heard before anything reads the address.
rememberLiveAsk();
// The model-viewer web component loads once the page has shown, or where a
// model first shows (modelViewer.js).
loadModelViewerSoon();
// A tab recording this one in the video editor can follow its cursor.
shareHandle();
// Focus rings only while moving with Tab (focusRing.js).
trackTabbing(document);
// iOS doesn't zoom the page in when a field takes focus (focusZoom.js).
stopFocusZoom();
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
