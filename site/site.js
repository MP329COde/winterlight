// Bouton de téléchargement adapté au système : lit la dernière version publiée (API publique
// GitHub) et pointe vers l'installateur qui convient ; repli sur la page des versions.
(async () => {
  const button = document.getElementById('download-main'), hint = document.getElementById('download-hint');
  const ua = navigator.userAgent, platform = navigator.userAgentData?.platform || navigator.platform || '';
  const os = /Mac/i.test(platform) || /Mac OS X/.test(ua) ? 'macos' : /Win/i.test(platform) ? 'windows' : /Linux/i.test(platform) ? 'linux' : null;
  const names = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
  try {
    const response = await fetch('https://api.github.com/repos/MP329COde/winterlight-releases/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) { hint.textContent = response.status === 404 ? 'Première version en préparation : revenez très bientôt.' : hint.textContent; return; }
    const release = await response.json();
    const assets = release.assets ?? [];
    const pick = {
      macos: assets.find(a => /\.dmg$/i.test(a.name)),
      windows: assets.find(a => /setup\.exe$/i.test(a.name)) ?? assets.find(a => /\.msi$/i.test(a.name)),
      linux: assets.find(a => /\.AppImage$/i.test(a.name)) ?? assets.find(a => /\.deb$/i.test(a.name))
    };
    const asset = os && pick[os];
    if (asset) {
      button.href = asset.browser_download_url;
      button.textContent = `Télécharger pour ${names[os]}`;
      hint.innerHTML = `Version ${release.tag_name.replace(/^v/, '')} · ${(asset.size / 1048576).toFixed(0)} Mo · <a href="${release.html_url}">autres systèmes</a> · <a href="#${os}">installation</a>`;
    } else hint.textContent = `Version ${release.tag_name.replace(/^v/, '')} · macOS, Windows et Linux`;
  } catch { /* hors ligne : le lien vers la page des versions reste valable */ }
})();
