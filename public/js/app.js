/* ECO novo: abas inferiores (Início, Artistas, Histórico, Chat). */
(function () {
  'use strict';
  const botoes = [...document.querySelectorAll('[data-aba-btn]')];
  if (!botoes.length) return;
  const secoes = [...document.querySelectorAll('[data-aba]')].filter((s) => s.id !== 'entrada' && s.id !== 'conectar');

  function mostrar(nome) {
    if (!secoes.some((s) => s.dataset.aba === nome)) nome = 'inicio';
    for (const s of secoes) s.hidden = s.dataset.aba !== nome;
    for (const b of botoes) b.setAttribute('aria-selected', String(b.dataset.abaBtn === nome));
    if (location.hash !== '#' + nome) history.replaceState(null, '', '#' + nome);
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent('eco:aba', { detail: nome }));
  }

  for (const b of botoes) b.addEventListener('click', () => mostrar(b.dataset.abaBtn));
  window.EcoApp = { mostrar };
  mostrar((location.hash || '#inicio').slice(1));
})();
