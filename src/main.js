import { installHints } from './design/hints.js';
import '@fontsource-variable/manrope/index.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { createApp } from 'vue';
import { isTerminal } from './routes.js';
import './design/tokens.css';
import './design/shared.css';
import './design/controls.css';

const developerPage = /^\/(developers|explorer)\/?$/.exec(location.pathname)?.[1];
if (isTerminal && !developerPage) document.title = 'Solana Intelligence · Terminal';
async function mount() {
  if (developerPage) {
    const { default: Portal } = await import('./landing/Developers.vue');
    document.title = 'Solana Intelligence · ' + (developerPage === 'explorer' ? 'Explorer' : 'Developers');
    createApp(Portal, { explorer: developerPage === 'explorer' }).mount('#app');
    return;
  }
  if (isTerminal) {
    const { default: Terminal } = await import('./terminal.js');
    createApp(Terminal).mount('#app');
    return;
  }
  const { default: Landing } = await import('./landing/Landing.vue');
  createApp(Landing).mount('#app');
}
installHints();
mount().catch((err) => {
  console.error(err);
  document.querySelector('#app').textContent = 'Unable to load Solana Intelligence. Refresh to try again.';
});
