// Aplica o tema antes da pintura (evita piscar). Sem localStorage garantido: tudo em try/catch.
(function () {
  try {
    var t = document.documentElement.getAttribute('data-theme') || 'dark';
    var saved = null;
    try { saved = window.localStorage.getItem('fenix-theme'); } catch (e) {}
    if (saved === 'light' || saved === 'dark') t = saved;
    else if (saved === 'system') t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { if (chrome.extension.inIncognitoContext) document.documentElement.setAttribute('data-incognito', 'true'); } catch (e) {}
  } catch (e) {}
})();
