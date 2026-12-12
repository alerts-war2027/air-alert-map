const installButton = document.getElementById('install-button');
const installInstructions = document.getElementById('install');
const standalone = window.matchMedia('(display-mode: standalone)');
let installPrompt;

installButton.hidden = standalone.matches || navigator.standalone === true;
standalone.addEventListener('change', event => {
  installButton.hidden = event.matches || navigator.standalone === true;
});

window.addEventListener('beforeinstallprompt', event => {
  if (installButton.hidden) return;
  event.preventDefault();
  installPrompt = event;
  installButton.classList.add('can-install');
});

window.addEventListener('appinstalled', () => {
  installPrompt = undefined;
  installButton.hidden = true;
});

installButton.addEventListener('click', async () => {
  if (!installPrompt) {
    installInstructions.showModal();
    return;
  }
  const prompt = installPrompt;
  installPrompt = undefined;
  try {
    await prompt.prompt();
  } catch {
    installInstructions.showModal();
  }
});
