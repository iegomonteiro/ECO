/* Últimos 12 meses — dados vindos da API do Spotify (via o servidor local). */
(function () {
  'use strict';
  const { el, cor } = F;
  const $ = (s) => document.querySelector(s);

  const PERIODOS = [
    { id: 'short_term', rotulo: '4 semanas', frase: 'nas últimas 4 semanas' },
    { id: 'medium_term', rotulo: '6 meses', frase: 'nos últimos 6 meses' },
    { id: 'long_term', rotulo: '12 meses', frase: 'no último ano' },
  ];
  let periodo = PERIODOS[2];
  let recentes = null;
  let dadosAno = null; // artistas/faixas/gêneros do período, para os cartões

  const ERROS = {
    sem_client_id: 'O servidor não achou o SPOTIFY_CLIENT_ID. Crie o arquivo .env (veja o README) e reinicie com "npm start".',
    negado: 'Você cancelou o acesso no Spotify. Quando quiser, é só conectar de novo.',
    estado: 'O login expirou antes de terminar. Tente conectar de novo.',
    token: 'O Spotify não aceitou o login. Confira se o Redirect URI do app é exatamente http://127.0.0.1:3000/callback.',
  };

  async function api(caminho) {
    const r = await fetch(caminho);
    const corpo = await r.json().catch(() => ({}));
    if (r.status === 401) throw { codigo: 'login' };
    if (r.status === 429) throw { codigo: 'limite', msg: 'O Spotify pediu para esperar um pouco. Tente de novo em alguns segundos.' };
    if (!r.ok) throw { codigo: 'api', msg: (corpo.error && (corpo.error.message || corpo.error)) || 'Erro ao falar com o Spotify.' };
    return corpo;
  }

  function aviso(texto) {
    const a = $('#aviso');
    a.textContent = texto;
    a.hidden = !texto;
  }

  function mostrar(estado) {
    $('#conectar').hidden = estado !== 'conectar';
    $('#painel').hidden = estado !== 'painel';
  }

  function foto(imagens, minimo) {
    if (!imagens || !imagens.length) return null;
    // Escolhe a menor imagem que ainda tem boa resolução.
    const ordenadas = [...imagens].sort((a, b) => a.width - b.width);
    return (ordenadas.find((i) => i.width >= minimo) || ordenadas[ordenadas.length - 1]).url;
  }

  // Todas as resoluções que o Spotify oferece (64/300/640) em srcset: a
  // lista de 52px num iPhone (3x) pega a de 300px, nítida sem baixar a
  // de 640px para cada linha; telas maiores pegam a grande.
  function atributosImagem(imagens, tamanhos) {
    if (!imagens || !imagens.length) return null;
    const ordenadas = [...imagens].filter((i) => i.url && i.width).sort((a, b) => a.width - b.width);
    if (!ordenadas.length) return { src: imagens[0].url };
    return {
      src: ordenadas[ordenadas.length - 1].url,
      srcset: ordenadas.map((i) => `${i.url} ${i.width}w`).join(', '),
      sizes: tamanhos,
    };
  }

  function linha(pos, imagens, nome, sub, nomeParaCor, aoClicar) {
    const atributos = atributosImagem(imagens, '52px');
    const capa = atributos
      ? el('img', { class: 'capa', ...atributos, alt: '', loading: 'lazy', decoding: 'async', width: 52, height: 52 })
      : el('div', { class: 'capa', style: `background:${cor(nomeParaCor)}` }, nome.charAt(0).toUpperCase());
    return el('li', { class: 'item' + (aoClicar ? ' clicavel' : ''), onclick: aoClicar || null }, el('span', { class: 'pos' }, pos), capa, el('div', { class: 'item-texto' }, el('div', { class: 'nome' }, nome), el('div', { class: 'sub' }, sub)));
  }

  function renderDestaque(artistas, usuario) {
    const topo = artistas.items[0];
    const alvo = $('#destaque');
    alvo.replaceChildren();
    if (!topo) {
      alvo.append(el('p', { class: 'lead' }, 'O Spotify ainda não tem dados suficientes deste período. Ouça mais um pouco e volte.'));
      return;
    }
    const atributos = atributosImagem(topo.images, '(max-width: 520px) 100vw, 420px');
    alvo.append(
      el('div', null, el('p', { class: 'quem' }, `${usuario ? usuario + ', seu' : 'Seu'} artista mais ouvido ${periodo.frase}:`), el('h1', null, topo.name)),
      atributos ? el('div', { class: 'foto' }, el('img', { ...atributos, alt: '', decoding: 'async' })) : null
    );
  }

  function renderArtistas(artistas) {
    const lista = $('#artistas');
    lista.replaceChildren(
      ...artistas.items.slice(0, 20).map((a, i) => linha(i + 1, a.images, a.name, (a.genres || []).slice(0, 2).join(', ') || 'Artista', a.name, () => detalheArtista(a, i + 1)))
    );
  }

  function detalheArtista(a, pos) {
    const secao = document.getElementById('artista-detalhe');
    if (!secao) return;
    const atributos = atributosImagem(a.images, '128px');
    const numero = (valor, rotulo) =>
      el('div', { class: 'artista-numero' }, el('strong', null, valor), el('span', null, rotulo));
    const numeros = [numero('nº ' + pos, periodo.frase)];
    if (a.followers && a.followers.total) numeros.push(numero(a.followers.total.toLocaleString('pt-BR'), 'seguidores'));
    if (typeof a.popularity === 'number') numeros.push(numero(a.popularity + '/100', 'popularidade'));
    secao.replaceChildren(
      el('button', { type: 'button', class: 'folha-fechar artista-fechar', 'aria-label': 'Fechar', onclick: () => { secao.hidden = true; } }, '×'),
      el('div', { class: 'artista-cabecalho' },
        atributos ? el('div', { class: 'detalhe-foto' }, el('img', { ...atributos, alt: '', decoding: 'async' })) : el('div', { class: 'detalhe-foto', style: `background:${cor(a.name)}` }, a.name.charAt(0).toUpperCase()),
        el('h2', null, a.name),
        el('div', { class: 'artista-numeros' }, numeros)
      ),
      el('ul', { class: 'artista-fatos' },
        el('li', null,
          el('span', null, 'Gêneros'),
          el('strong', null, (a.genres && a.genres.length) ? a.genres.join(', ') : 'O Spotify não lista gêneros para este artista.'))
      )
    );
    secao.hidden = false;
    secao.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderFaixas(faixas) {
    const lista = $('#faixas');
    lista.replaceChildren(
      ...faixas.items.slice(0, 20).map((t, i) => linha(i + 1, t.album && t.album.images, t.name, `${t.artists.map((a) => a.name).join(', ')} · ${t.album ? t.album.name : ''}`, t.name))
    );
  }

  function renderGeneros(artistas) {
    const alvo = $('#generos');
    const pesos = new Map();
    artistas.items.forEach((a, i) => {
      for (const g of a.genres || []) pesos.set(g, (pesos.get(g) || 0) + (artistas.items.length - i));
    });
    const lista = [...pesos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const bloco = $('#bloco-generos');
    bloco.hidden = lista.length === 0;
    if (!lista.length) return;
    const max = lista[0][1];
    alvo.replaceChildren(...lista.map(([g, v]) => el('div', { class: 'genero' }, el('span', null, g), el('i', { style: `--p:${Math.round((v / max) * 100)}%` }))));
  }

  function renderRecentes() {
    const lista = $('#recentes');
    if (!recentes) return;
    lista.replaceChildren(
      ...recentes.items.slice(0, 15).map((r) => {
        const t = r.track;
        const quando = new Date(r.played_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const atributos = atributosImagem(t.album && t.album.images, '52px');
        return el(
          'li',
          { class: 'item' },
          el('span', { class: 'pos' }, ''),
          atributos ? el('img', { class: 'capa', ...atributos, alt: '', loading: 'lazy', decoding: 'async', width: 52, height: 52 }) : el('div', { class: 'capa', style: `background:${cor(t.name)}` }, t.name.charAt(0).toUpperCase()),
          el('div', { class: 'item-texto' }, el('div', { class: 'nome' }, t.name), el('div', { class: 'sub' }, `${t.artists.map((a) => a.name).join(', ')} · ${quando}`))
        );
      })
    );
  }

  function publicarDados(artistas) {
    const pesos = new Map();
    artistas.items.forEach((a, i) => {
      for (const g of a.genres || []) pesos.set(g, (pesos.get(g) || 0) + (artistas.items.length - i));
    });
    window.EcoDados = {
      fonte: 'ano',
      topArtistas: artistas.items.slice(0, 10).map((a) => ({ nome: a.name, generos: a.genres || [] })),
      generos: [...pesos.entries()].sort((a, b) => b[1] - a[1]).map(([nome, peso]) => ({ nome, peso })),
      anos: [],
      esquecidas: [],
    };
    document.dispatchEvent(new CustomEvent('eco:dados', { detail: window.EcoDados }));
  }

  async function carregarPeriodo() {
    aviso('');
    try {
      const [artistas, faixas] = await Promise.all([api(`/api/top/artists?periodo=${periodo.id}`), api(`/api/top/tracks?periodo=${periodo.id}`)]);
      renderDestaque(artistas, carregarPeriodo.nome);
      renderArtistas(artistas);
      renderFaixas(faixas);
      renderGeneros(artistas);
      dadosAno = { artistas, faixas };
      publicarDados(artistas);
    } catch (e) {
      tratarErro(e);
    }
  }

  function tratarErro(e) {
    if (e && e.codigo === 'login') return mostrar('conectar');
    aviso((e && e.msg) || 'Algo deu errado. Tente recarregar a página.');
  }

  function montarSeletor() {
    const caixa = $('#periodos');
    caixa.replaceChildren(
      ...PERIODOS.map((p) =>
        el(
          'button',
          {
            type: 'button',
            'aria-pressed': String(p.id === periodo.id),
            onclick: () => {
              periodo = p;
              montarSeletor();
              carregarPeriodo();
            },
          },
          p.rotulo
        )
      )
    );
  }


  // ---------- cartões compartilháveis ----------
  // Sem total de horas, esquecidas e fases nesta fonte: a coleção esconde
  // os cartões sem dados e o Resumo usa foto, nome e gêneros.
  function abrirCartoes() {
    if (!dadosAno || !window.EcoCartoes) {
      aviso('Conecte o Spotify e espere os dados carregarem para montar seus cartões.');
      return;
    }
    const { artistas, faixas } = dadosAno;
    const pesos = new Map();
    artistas.items.forEach((a, i) => {
      for (const g of a.genres || []) pesos.set(g, (pesos.get(g) || 0) + (artistas.items.length - i));
    });
    const albunsVistos = new Set();
    const topAlbuns = [];
    for (const t of faixas.items) {
      if (!t.album || albunsVistos.has(t.album.name)) continue;
      albunsVistos.add(t.album.name);
      topAlbuns.push({
        nome: t.album.name,
        artista: t.artists.map((a) => a.name).join(', '),
        sub: t.artists.map((a) => a.name).join(', '),
        imagem: foto(t.album.images, 640),
      });
      if (topAlbuns.length >= 5) break;
    }
    window.EcoCartoes.abrir({
      periodo: periodo.id === 'long_term' ? 'Últimos 12 meses' : periodo.rotulo,
      totalHoras: null,
      linhaResumo: null,
      generos: [...pesos.entries()].sort((a, b) => b[1] - a[1]).map(([nome, peso]) => ({ nome, peso })),
      topArtistas: artistas.items.slice(0, 5).map((a) => ({
        nome: a.name,
        sub: (a.genres || []).slice(0, 2).join(', ') || periodo.frase,
        imagem: foto(a.images, 640),
      })),
      topMusicas: faixas.items.slice(0, 5).map((t) => ({
        nome: t.name,
        artista: t.artists.map((a) => a.name).join(', '),
        sub: `${t.artists.map((a) => a.name).join(', ')} · ${t.album ? t.album.name : ''}`,
        imagem: foto(t.album && t.album.images, 640),
      })),
      topAlbuns,
      esquecidas: [],
      fases: [],
    });
  }

  async function iniciar() {
    const btnCartao = $('#cartao');
    if (btnCartao) btnCartao.addEventListener('click', abrirCartoes);
    const erro = new URLSearchParams(location.search).get('erro');
    let status;
    try {
      const resposta = await fetch('/api/status');
      if (!resposta.ok) throw new Error('sem_servidor');
      status = await resposta.json();
    } catch {
      mostrar('conectar');
      aviso('O modo 12 meses funciona rodando o Eco no seu computador (npm start). Aqui no site, use o painel Toda a vida.');
      $('#botao-conectar').hidden = true;
      return;
    }
    if (erro) aviso(ERROS[erro] || 'Não foi possível entrar. Tente de novo.');
    if (!status.configurado) {
      mostrar('conectar');
      $('#botao-conectar').hidden = true;
      if (!erro) aviso(ERROS.sem_client_id);
      return;
    }
    if (!status.logado) return mostrar('conectar');

    mostrar('painel');
    montarSeletor();
    try {
      const eu = await api('/api/me');
      carregarPeriodo.nome = (eu.display_name || '').split(' ')[0];
    } catch (e) {
      return tratarErro(e);
    }
    await carregarPeriodo();
    try {
      recentes = await api('/api/recentes');
      renderRecentes();
    } catch (e) {
      /* a lista de recentes é opcional */
    }
  }

  iniciar();
})();
