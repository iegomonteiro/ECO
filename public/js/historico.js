/* Toda a vida — lê o histórico estendido de streaming direto no navegador. */
(function () {
  'use strict';
  const { el, num, horas, cor, dica, esconderDica } = F;
  const A = window.Analise;
  const $ = (s) => document.querySelector(s);

  const CHAVE_EXCLUIDOS = 'frequencia.excluidos';
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const DIAS_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados'];

  let plays = [];
  let resultado = null;
  const estado = { entidade: 'artistas', metrica: 'ms' };

  // ---------- leitura dos arquivos ----------
  function lerExcluidos() {
    try {
      const v = localStorage.getItem(CHAVE_EXCLUIDOS);
      if (v !== null) return v;
    } catch {
      /* sem armazenamento: usa o padrão */
    }
    return '';
  }

  function salvarExcluidos(v) {
    try {
      localStorage.setItem(CHAVE_EXCLUIDOS, v);
    } catch {
      /* tudo bem */
    }
  }

  function avisar(texto) {
    const a = $('#aviso');
    a.textContent = texto || '';
    a.hidden = !texto;
  }

  function lerJson(texto, nome) {
    try {
      const dados = JSON.parse(texto);
      return Array.isArray(dados) ? dados : [];
    } catch {
      throw new Error(`Não consegui ler ${nome}: o arquivo não é um JSON válido.`);
    }
  }

  function carregarJSZip() {
    if (window.JSZip) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      s.onload = ok;
      s.onerror = () => falha(new Error('Não consegui carregar o leitor de .zip. Descompacte o arquivo e escolha os .json de dentro.'));
      document.head.append(s);
    });
  }

  async function lerZip(arquivo) {
    await carregarJSZip();
    const zip = await window.JSZip.loadAsync(arquivo);
    const saida = [];
    for (const nome of Object.keys(zip.files)) {
      if (!/(Streaming_?History_?Audio|StreamingHistory)[^/]*\.json$/i.test(nome)) continue;
      for (const item of lerJson(await zip.files[nome].async('string'), nome)) saida.push(item);
    }
    return saida;
  }

  async function lerArquivos(arquivos) {
    avisar('');
    const entradas = [];
    try {
      let i = 0;
      for (const f of arquivos) {
        i += 1;
        $('#estado-leitura').textContent = `Lendo ${i} de ${arquivos.length}: ${f.name}`;
        if (/\.zip$/i.test(f.name)) for (const x of await lerZip(f)) entradas.push(x);
        else if (/\.json$/i.test(f.name)) for (const x of lerJson(await f.text(), f.name)) entradas.push(x);
      }
    } catch (e) {
      $('#estado-leitura').textContent = '';
      return avisar(e.message);
    }
    $('#estado-leitura').textContent = '';
    abrir(entradas);
  }

  function abrir(entradas, demo, guardado) {
    plays = guardado ? entradas : A.normalizarTudo(entradas);
    if (!plays.length) {
      return avisar('Não encontrei músicas nesses arquivos. Procure os que começam com "Streaming_History_Audio" e escolha todos de uma vez.');
    }
    $('#entrada').hidden = true;
    $('#painel').hidden = false;
    $('#excluidos').value = demo ? 'White Noise Radiance' : lerExcluidos();
    $('#apagar').hidden = Boolean(demo);
    if (!demo && !guardado) guardarHistorico(plays);
    recalcular();
    window.scrollTo(0, 0);
  }

  function recalcular() {
    const lista = $('#excluidos').value.split(',');
    resultado = A.analisar(plays, lista);
    if (!resultado) {
      avisar('Com esses filtros não sobrou nenhuma música. Tire alguém da lista de exclusão.');
      return;
    }
    avisar('');
    renderResumo();
    desenharCodigo();
    renderTop();
    renderAnos();
    renderMeses();
    renderCalor();
    renderRecordes();
    renderEsquecidas();
    publicarDados();
  }

  // ---------- resumo ----------
  function renderResumo() {
    const r = resultado;
    const h = r.totalMs / 3600000;
    const anos = r.spanDias / 365.25;
    const periodo = anos >= 1.5 ? `${anos.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} anos` : `${num(r.spanDias)} dias`;
    $('#resumo').replaceChildren(
      document.createTextNode(num(h) + ' horas'),
      el('small', null, `de música em ${periodo} · ${num(h / 24)} dias inteiros de som`)
    );
    $('#resumo-sub').textContent = `${num(r.total)} reproduções · ${num(r.artistas.length)} artistas · ${num(r.faixas.length)} músicas`;
  }

  // ---------- código de barras ----------
  let colunas = [];

  function desenharCodigo() {
    const canvas = $('#codigo');
    const larg = canvas.clientWidth;
    const alt = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(larg * dpr);
    canvas.height = Math.round(alt * dpr);
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, larg, alt);

    const serie = resultado.serie;
    const passo = Math.max(1, Math.ceil(serie.length / larg));
    colunas = [];
    for (let i = 0; i < serie.length; i += passo) {
      let melhor = serie[i];
      for (let j = i; j < Math.min(i + passo, serie.length); j++) if (serie[j].ms > melhor.ms) melhor = serie[j];
      colunas.push(melhor);
    }
    const ordenados = colunas.map((c) => c.ms).sort((a, b) => a - b);
    const teto = ordenados[Math.floor(ordenados.length * 0.97)] || 1;
    const lc = larg / colunas.length;

    colunas.forEach((c, i) => {
      const h = Math.max(c.ms > 0 ? 3 : 1, Math.min(1, c.ms / teto) * alt);
      g.fillStyle = c.ms > 0 ? cor(c.artista, 60) : 'rgba(143,152,171,0.25)';
      g.fillRect(i * lc, alt - h, Math.max(lc - (lc > 3 ? 1 : 0), 0.8), h);
    });

    const eixo = $('#codigo-eixo');
    if (eixo && serie.length) {
      const anoDe = (dia) => new Date(dia * 864e5).getUTCFullYear();
      const primeiro = anoDe(serie[0].dia);
      const ultimo = anoDe(serie[serie.length - 1].dia);
      const anos = [];
      for (let a = primeiro; a <= ultimo; a++) anos.push(a);
      const passoAnos = Math.max(1, Math.ceil(anos.length / Math.max(2, Math.floor(larg / 72))));
      eixo.replaceChildren(...anos.filter((a, i) => i % passoAnos === 0 || a === ultimo)
        .map((a) => el('span', null, a === ultimo && ultimo > primeiro ? 'hoje' : String(a))));
    }
  }

  function ligarDicaDoCodigo() {
    const canvas = $('#codigo');
    canvas.addEventListener('pointermove', (ev) => {
      if (!colunas.length) return;
      const caixa = canvas.getBoundingClientRect();
      const i = Math.min(colunas.length - 1, Math.max(0, Math.floor(((ev.clientX - caixa.left) / caixa.width) * colunas.length)));
      const c = colunas[i];
      const minutos = Math.round(c.ms / 60000);
      dica(ev, [A.dataExtenso(c.dia), c.ms ? `${minutos >= 60 ? (minutos / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' h' : minutos + ' min'} de música` : 'Nenhuma música', c.artista ? `Mais ouvido: ${c.artista}` : '']);
    });
    canvas.addEventListener('pointerleave', esconderDica);
    let espera;
    window.addEventListener('resize', () => {
      clearTimeout(espera);
      espera = setTimeout(() => resultado && desenharCodigo(), 150);
    });
  }

  // ---------- favoritos ----------
  function renderTop() {
    const r = resultado;
    const fonte = { artistas: r.artistas, faixas: r.faixas, albuns: r.albuns }[estado.entidade];
    const chave = estado.metrica === 'ms' ? 'ms' : 'plays';
    const topo = [...fonte].sort((a, b) => b[chave] - a[chave]).slice(0, 25);
    $('#top-lista').replaceChildren(
      ...topo.map((x, i) => {
        const numeros = `${num(x.plays)} reproduções · ${horas(x.ms)}`;
        const sub = estado.entidade === 'artistas' ? numeros : `${x.artista} · ${numeros}`;
        return el(
          'li',
          {
            class: 'item' + (estado.entidade === 'artistas' ? ' clicavel' : ''),
            title: estado.entidade === 'artistas' ? 'Explorar ' + x.nome : '',
            onclick: estado.entidade === 'artistas' ? () => explorarArtista(x.nome) : null,
          },
          el('span', { class: 'pos' }, i + 1),
          el('div', { class: 'capa', style: `background:${cor(x.artista || x.nome)}`, 'data-imagem': chaveImagem(x) }, (x.nome || '?').charAt(0).toUpperCase()),
          el('div', { class: 'item-texto' }, el('div', { class: 'nome' }, x.nome), el('div', { class: 'sub' }, sub))
        );
      })
    );
    carregarImagens(topo);
    for (const b of document.querySelectorAll('[data-entidade]')) b.setAttribute('aria-pressed', String(b.dataset.entidade === estado.entidade));
    for (const b of document.querySelectorAll('[data-metrica]')) b.setAttribute('aria-pressed', String(b.dataset.metrica === estado.metrica));
  }


  // ---------- imagens dos favoritos ----------
  // Fotos de artistas vêm do Deezer (quadradas, padronizadas), com a Wikipedia de reserva;
  // capas de músicas e álbuns, da loja da Apple.
  // Só o nome é consultado — o histórico continua no navegador. Resultados ficam em cache local.
  // v4: descarta capas/fotos trocadas que a busca antiga (primeiro resultado, sem conferir) guardou.
  const CHAVE_IMAGENS = 'eco.imagens.v4';
  let cacheImagens = null;

  function chaveImagem(x, entidade) {
    return (entidade || estado.entidade) + ':' + (x.artista ? x.artista + '|' : '') + x.nome;
  }

  function lerCacheImagens() {
    if (cacheImagens) return cacheImagens;
    try {
      cacheImagens = JSON.parse(localStorage.getItem(CHAVE_IMAGENS) || '{}');
    } catch {
      cacheImagens = {};
    }
    return cacheImagens;
  }

  function salvarCacheImagens() {
    try {
      localStorage.setItem(CHAVE_IMAGENS, JSON.stringify(cacheImagens));
    } catch {
      /* sem armazenamento: busca de novo na próxima visita */
    }
  }


  // Compara nomes sem acento, pontuação ou caixa: "You See Big Girl / T:T" e
  // "YouSeeBIGGIRL/T:T" viram a mesma coisa; "Charlie Brown Jr." idem.
  function normalizar(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\b(feat|ft|featuring)\b.*$/, '')
      .replace(/\s-\s(remaster.*|live.*|single version|radio edit|explicit|clean)$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }
  const compacto = (s) => normalizar(s).replace(/ /g, '');
  const semThe = (s) => normalizar(s).replace(/^the /, '');

  // 3 = mesmo nome, 2 = um contém o outro (ex.: "Kanye" em "Kanye West"), 0 = outra pessoa/coisa.
  function pontuarNome(esperado, encontrado) {
    if (!esperado || !encontrado) return 0;
    const a = normalizar(esperado);
    const b = normalizar(encontrado);
    if (!a || !b) return 0;
    if (a === b || compacto(a) === compacto(b) || semThe(a) === semThe(b)) return 3;
    if ((' ' + b + ' ').includes(' ' + a + ' ') || (' ' + a + ' ').includes(' ' + b + ' ')) return 2;
    return 0;
  }

  function buscarFotoDeezer(nome) {
    return new Promise((resolve) => {
      const cb = 'ecoDeezer' + Math.random().toString(36).slice(2);
      const script = document.createElement('script');
      const limpar = () => { delete window[cb]; script.remove(); };
      const prazo = setTimeout(() => { limpar(); resolve(null); }, 8000);
      window[cb] = (dados) => {
        clearTimeout(prazo);
        limpar();
        const lista = (dados && dados.data) || [];
        // Só foto de quem tem exatamente esse nome — pegar o primeiro resultado
        // trocava a foto quando o artista certo não era o primeiro da busca.
        const exato = lista.find((a) => pontuarNome(nome, a.name) === 3);
        resolve(exato ? exato.picture_medium || exato.picture_big || null : null);
      };
      script.onerror = () => { clearTimeout(prazo); limpar(); resolve(null); };
      script.src =
        'https://api.deezer.com/search/artist?limit=5&output=jsonp&callback=' + cb + '&q=' + encodeURIComponent(nome);
      document.head.append(script);
    });
  }

  async function buscarFotoArtista(nome) {
    const deezer = await buscarFotoDeezer(nome);
    if (deezer) return deezer;
    for (const titulo of [nome, nome + ' (musician)', nome + ' (band)', nome + ' (singer)']) {
      try {
        const r = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(titulo.replace(/ /g, '_')));
        if (!r.ok) continue;
        const d = await r.json();
        if (d.type === 'disambiguation') continue;
        // Página de homônimo (jogador, político...) não serve: precisa parecer músico.
        const quem = ((d.description || '') + ' ' + (d.extract || '')).toLowerCase();
        if (quem && !/singer|musician|band|rapper|composer|songwriter|vocalist|guitarist|producer|\bdj\b|artist|duo|group/.test(quem)) continue;
        const fonte = d.thumbnail && d.thumbnail.source;
        if (fonte) return fonte;
      } catch {
        return null;
      }
    }
    // Nome ambíguo (ex.: "Jaden"): procura a página do músico.
    try {
      const busca = await fetch(
        'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=1&srsearch=' +
          encodeURIComponent(nome + ' musician')
      );
      if (busca.ok) {
        const dados = await busca.json();
        const titulo = dados.query && dados.query.search[0] && dados.query.search[0].title;
        if (titulo && pontuarNome(nome, titulo) >= 2 && normalizar(titulo) !== normalizar(nome)) return buscarFotoArtista(titulo);
      }
    } catch {
      /* fica a letrinha */
    }
    return null;
  }

  async function buscarCapa(x, entidadePedida) {
    const ehAlbum = (entidadePedida || estado.entidade) === 'albuns';
    const entidade = ehAlbum ? 'album' : 'song';
    const termo = encodeURIComponent((x.nome + ' ' + (x.artista || '')).trim());
    // Antes pegava o primeiro resultado sem conferir: vinha capa de outra música,
    // de cover ou de outro artista. Agora só aceita resultado cujo nome E artista
    // batem com o esperado; sem match, fica a letrinha. Tenta BR e depois US,
    // porque trilha sonora e lançamento japonês costumam só existir na loja de lá.
    let melhor = null;
    for (const pais of ['BR', 'US']) {
      try {
        const r = await fetch(`https://itunes.apple.com/search?term=${termo}&entity=${entidade}&limit=10&country=${pais}`);
        if (!r.ok) continue;
        const d = await r.json();
        for (const item of d.results || []) {
          if (!item.artworkUrl100) continue;
          const nomeItem = ehAlbum ? item.collectionName : item.trackName;
          const pontosNome = pontuarNome(x.nome, nomeItem);
          let pontosArtista = x.artista ? pontuarNome(x.artista, item.artistName) : 3;
          // Álbum de trilha/coletânea vem creditado a "Various Artists" na loja.
          if (ehAlbum && pontosNome === 3 && /various|soundtrack|original/.test(normalizar(item.artistName))) pontosArtista = 2;
          if (pontosNome < 2 || pontosArtista < 2) continue;
          const total = pontosNome * 2 + pontosArtista;
          if (!melhor || total > melhor.total) melhor = { total, arte: item.artworkUrl100 };
        }
        if (melhor && melhor.total >= 9) break; // nome e artista exatos: não precisa da outra loja
      } catch {
        /* tenta a próxima loja */
      }
    }
    return melhor ? melhor.arte.replace('100x100', '200x200') : null;
  }

  function aplicarImagem(chave, url) {
    if (!url) return;
    for (const caixa of document.querySelectorAll('[data-imagem]')) {
      if (caixa.dataset.imagem !== chave || caixa.querySelector('img')) continue;
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.loading = 'lazy';
      const letra = caixa.textContent;
      img.onerror = () => caixa.replaceChildren(letra);
      caixa.replaceChildren(img);
    }
  }

  async function carregarImagens(topo, entidadePedida) {
    const entidade = entidadePedida || estado.entidade;
    const cache = lerCacheImagens();
    let mudou = false;
    for (const x of topo) {
      const chave = chaveImagem(x, entidade);
      if (chave in cache) {
        aplicarImagem(chave, cache[chave]);
        continue;
      }
      const url = entidade === 'artistas' ? await buscarFotoArtista(x.nome) : await buscarCapa(x, entidade);
      cache[chave] = url;
      mudou = true;
      aplicarImagem(chave, url);
    }
    if (mudou) salvarCacheImagens();
  }

  // ---------- ano a ano ----------
  function renderAnos() {
    const max = Math.max(...resultado.anos.map((a) => a.ms)) || 1;
    $('#anos-lista').replaceChildren(
      ...resultado.anos.map((a) =>
        el('div', { class: 'ano' },
          el('div', { class: 'y' }, a.ano),
          el('div', { class: 'ano-meio' },
            el('div', { class: 'tops' }, a.top.map((t) => t.nome).join(' · ')),
            el('span', { class: 'barra' }, el('i', { style: `width:${Math.round((a.ms / max) * 100)}%` }))),
          el('div', { class: 'h' }, horas(a.ms)))
      )
    );
  }

  // ---------- mês a mês ----------
  function renderMeses() {
    const meses = resultado.meses;
    const max = Math.max(...meses.map((m) => m.ms)) || 1;
    const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    $('#meses-barras').replaceChildren(
      ...meses.map((m) => el('i', { style: `height:${Math.max(1, Math.round((m.ms / max) * 100))}%`, title: `${nomes[m.mes]} de ${m.ano}: ${horas(m.ms)}` }))
    );
    const eixo = $('#meses-eixo');
    eixo.replaceChildren(
      ...meses
        .map((m, i) => (m.mes === 0 || i === 0 ? el('span', { style: `left:${(i / meses.length) * 100}%` }, m.ano) : null))
        .filter(Boolean)
    );
  }

  // ---------- horários ----------
  function renderCalor() {
    const calor = resultado.calor;
    const max = Math.max(...calor.flat()) || 1;
    const celulas = [el('span', null)];
    for (let h = 0; h < 24; h++) celulas.push(el('span', { class: 'rot' }, h % 6 === 0 ? h + 'h' : ''));
    calor.forEach((linha, d) => {
      celulas.push(el('span', { class: 'rot' }, DIAS[d]));
      linha.forEach((v, h) => {
        const a = 0.06 + 0.94 * Math.pow(v / max, 0.6);
        celulas.push(el('span', { class: 'c', style: `--a:${a.toFixed(2)}`, title: `${DIAS_PLURAL[d]}, ${h}h: ${horas(v)} no total` }));
      });
    });
    $('#calor').replaceChildren(...celulas);
  }

  // ---------- recordes ----------
  function renderRecordes() {
    const r = resultado.recordes;
    const min = Math.round(r.diaCheio.ms / 60000);
    $('#recordes').replaceChildren(
      item('Dia mais cheio', `${(min / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} horas`, `${A.dataExtenso(r.diaCheio.dia)}${r.diaCheio.artista ? ' · mais ouvido: ' + r.diaCheio.artista : ''}`),
      item('Música mais repetida', r.repetida.nome, `${r.repetida.artista} · ${num(r.repetida.plays)} vezes`),
      item('Maior sequência', `${num(r.sequencia.n)} dias seguidos`, `${A.dataExtenso(r.sequencia.ini)} até ${A.dataExtenso(r.sequencia.fim)}`),
      item('Hora favorita', `${r.horaFavorita}h`, `E, no geral, você ouve mais às ${DIAS_PLURAL[r.semanaFavorita]}.`)
    );
  }

  function item(titulo, valor, sub) {
    return el('div', null, el('dt', null, titulo), el('dd', null, valor, el('small', null, sub)));
  }



  // ---------- histórico guardado no navegador ----------
  function banco() {
    return new Promise((resolve, reject) => {
      const pedido = indexedDB.open('eco', 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore('dados');
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
  }

  async function guardarHistorico(lista) {
    try {
      const db = await banco();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('dados', 'readwrite');
        tx.objectStore('dados').put(lista, 'historico');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* sem armazenamento: continua funcionando sem lembrar */
    }
  }

  async function carregarGuardado() {
    try {
      const db = await banco();
      const lista = await new Promise((resolve, reject) => {
        const pedido = db.transaction('dados').objectStore('dados').get('historico');
        pedido.onsuccess = () => resolve(pedido.result);
        pedido.onerror = () => reject(pedido.error);
      });
      if (Array.isArray(lista) && lista.length) abrir(lista, false, true);
    } catch {
      /* nada guardado */
    }
  }

  async function apagarGuardado() {
    if (!confirm('Apagar o histórico guardado neste navegador?')) return;
    try {
      const db = await banco();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('dados', 'readwrite');
        tx.objectStore('dados').delete('historico');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      /* segue para a tela inicial mesmo assim */
    }
    $('#painel').hidden = true;
    $('#entrada').hidden = false;
    plays = [];
    resultado = null;
  }

  // ---------- explorar um artista ----------
  function explorarArtista(nome) {
    const dele = plays.filter((p) => p.artist === nome);
    if (!dele.length) return;
    const totalMs = dele.reduce((s, p) => s + p.ms, 0);
    const primeiro = dele[0];
    const ultimo = dele[dele.length - 1];
    const porAno = new Map();
    const faixas = new Map();
    const dias = new Set();
    for (const p of dele) {
      const ano = new Date(p.t).getFullYear();
      porAno.set(ano, (porAno.get(ano) || 0) + p.ms);
      const f = faixas.get(p.track) || { nome: p.track, artista: nome, ms: 0, plays: 0 };
      f.ms += p.ms;
      f.plays += 1;
      faixas.set(p.track, f);
      dias.add(A.numeroDoDia(p.t));
    }
    const anos = [...porAno.entries()].sort((a, b) => a[0] - b[0]);
    const auge = anos.reduce((a, b) => (b[1] > a[1] ? b : a), anos[0]);
    const maxAno = Math.max(...anos.map((a) => a[1])) || 1;
    const topoFaixas = [...faixas.values()].sort((a, b) => b.ms - a.ms).slice(0, 5);
    const data = (t) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

    const secao = $('#artista-detalhe');
    const numero = (valor, rotulo) =>
      el('div', { class: 'artista-numero' }, el('strong', null, valor), el('span', null, rotulo));
    const fato = (rotulo, valor) =>
      el('li', null, el('span', null, rotulo), el('strong', null, valor));
    secao.replaceChildren(
      el('button', { type: 'button', class: 'folha-fechar artista-fechar', 'aria-label': 'Fechar', onclick: () => { secao.hidden = true; } }, '×'),
      el('div', { class: 'artista-cabecalho' },
        el('div', { class: 'detalhe-foto', style: `background:${cor(nome)}`, 'data-imagem': chaveImagem({ nome }, 'artistas') }, nome.charAt(0).toUpperCase()),
        el('h2', null, nome),
        el('div', { class: 'artista-numeros' },
          numero(horas(totalMs), 'ouvidas'),
          numero(num(dele.length), 'reproduções'),
          numero(num(dias.size), 'dias')
        )
      ),
      el('ul', { class: 'artista-fatos' },
        fato('Primeira vez', `${data(primeiro.t)} · ${primeiro.track}`),
        fato('Última vez', data(ultimo.t)),
        fato('Auge', String(auge[0]))
      ),
      el('div', { class: 'cartao-anos' },
        el('h3', null, 'Por ano'),
        el('div', { class: 'detalhe-anos' },
          anos.map(([ano, ms]) =>
            el('div', { class: 'detalhe-ano' },
              el('span', null, ano),
              el('span', { class: 'barra' }, el('i', { style: `width:${Math.round((ms / maxAno) * 100)}%` })),
              el('span', { class: 'detalhe-ano-valor' }, horas(ms))
            )
          )
        )
      ),
      el('h3', { class: 'artista-musicas-titulo' }, 'Suas músicas dele'),
      el('ol', { class: 'lista artista-musicas' },
        topoFaixas.map((f, i) =>
          el('li', { class: 'item' },
            el('span', { class: 'pos' }, i + 1),
            el('div', { class: 'capa', style: `background:${cor(nome)}`, 'data-imagem': chaveImagem(f, 'faixas') }, f.nome.charAt(0).toUpperCase()),
            el('div', { class: 'item-texto' },
              el('div', { class: 'nome' }, f.nome),
              el('div', { class: 'sub' }, `${num(f.plays)} reproduções · ${horas(f.ms)}`))
          )
        )
      )
    );
    secao.hidden = false;
    carregarImagens([{ nome }], 'artistas');
    carregarImagens(topoFaixas, 'faixas');
    secao.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- esquecidas ----------
  function renderEsquecidas() {
    const limite = resultado.ultimoDia - 730;
    const mapa = new Map();
    const excluidos = new Set($('#excluidos').value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const p of plays) {
      if (excluidos.has(p.artist.toLowerCase())) continue;
      const chave = p.artist + '\u0001' + p.track;
      const f = mapa.get(chave) || { nome: p.track, artista: p.artist, ms: 0, plays: 0, ultimoDia: 0 };
      f.ms += p.ms;
      f.plays += 1;
      f.ultimoDia = Math.max(f.ultimoDia, A.numeroDoDia(p.t));
      mapa.set(chave, f);
    }
    const esquecidas = [...mapa.values()]
      .filter((f) => f.plays >= 20 && f.ultimoDia < limite)
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 10);
    window.__ecoEsquecidas = esquecidas;
    const lista = $('#esquecidas-lista');
    if (!esquecidas.length) {
      lista.replaceChildren(el('li', { class: 'nota' }, 'Nenhuma esquecida por aqui — você mantém suas favoritas vivas.'));
      return;
    }
    lista.replaceChildren(
      ...esquecidas.map((f, i) =>
        el('li', { class: 'item' },
          el('span', { class: 'pos' }, i + 1),
          el('div', { class: 'capa', style: `background:${cor(f.artista)}`, 'data-imagem': chaveImagem(f, 'faixas') }, f.nome.charAt(0).toUpperCase()),
          el('div', { class: 'item-texto' },
            el('div', { class: 'nome' }, f.nome),
            el('div', { class: 'sub' }, `${f.artista} · última vez em ${A.dataExtenso(f.ultimoDia)} · ${num(f.plays)} vezes`)
          )
        )
      )
    );
    carregarImagens(esquecidas, 'faixas');
  }

  // ---------- cartão compartilhável ----------
  function baixarCartao() {
    if (!resultado) return;
    const r = resultado;
    const W = 1080;
    const H = 1920;
    const tela = document.createElement('canvas');
    tela.width = W;
    tela.height = H;
    const g = tela.getContext('2d');

    const fundo = g.createLinearGradient(0, 0, 0, H);
    fundo.addColorStop(0, '#10251a');
    fundo.addColorStop(0.55, '#080a09');
    fundo.addColorStop(1, '#080a09');
    g.fillStyle = fundo;
    g.fillRect(0, 0, W, H);

    const margem = 80;
    const largura = W - margem * 2;
    const cortar = (texto, max) => {
      let s = String(texto || '');
      while (s.length > 1 && g.measureText(s).width > max) s = s.slice(0, -1);
      return s === String(texto || '') ? s : s.trimEnd() + '…';
    };

    g.fillStyle = '#b5ff70';
    g.font = '800 44px Inter, system-ui, sans-serif';
    g.fillText('E C O', margem, 150);
    g.fillStyle = '#9fa6a1';
    g.font = '500 30px Inter, system-ui, sans-serif';
    g.fillText('seu gosto musical, em eco', margem, 205);

    const horasTotal = Math.round(r.totalMs / 3600000);
    g.fillStyle = '#d7d5df';
    g.font = '800 190px Inter, system-ui, sans-serif';
    g.fillText(num(horasTotal), margem, 470);
    g.font = '600 52px Inter, system-ui, sans-serif';
    g.fillText('horas de música', margem, 545);
    g.fillStyle = '#9fa6a1';
    g.font = '400 36px Inter, system-ui, sans-serif';
    g.fillText(`${A.dataExtenso(r.primeiroDia)} — ${A.dataExtenso(r.ultimoDia)}`, margem, 610);

    // Código de barras: uma linha por dia.
    const topoCodigo = 700;
    const alturaCodigo = 480;
    const serie = r.serie;
    const passo = Math.max(1, Math.ceil(serie.length / largura));
    const cols = [];
    for (let i = 0; i < serie.length; i += passo) {
      let melhor = serie[i];
      for (let j = i; j < Math.min(i + passo, serie.length); j++) if (serie[j].ms > melhor.ms) melhor = serie[j];
      cols.push(melhor);
    }
    const ordenados = cols.map((c) => c.ms).sort((a, b) => a - b);
    const teto = ordenados[Math.floor(ordenados.length * 0.97)] || 1;
    const lc = largura / cols.length;
    cols.forEach((c, i) => {
      const h = Math.max(c.ms > 0 ? 6 : 2, Math.min(1, c.ms / teto) * alturaCodigo);
      g.fillStyle = c.ms > 0 ? cor(c.artista, 60) : 'rgba(143,152,171,0.25)';
      g.fillRect(margem + i * lc, topoCodigo + alturaCodigo - h, Math.max(lc - (lc > 3 ? 1 : 0), 1), h);
    });
    g.fillStyle = '#9fa6a1';
    g.font = '400 30px Inter, system-ui, sans-serif';
    g.fillText('Cada linha é um dia da minha vida.', margem, topoCodigo + alturaCodigo + 55);

    const topArtista = [...r.artistas].sort((a, b) => b.ms - a.ms)[0];
    let y = topoCodigo + alturaCodigo + 170;
    g.fillStyle = '#b5ff70';
    g.font = '600 30px Inter, system-ui, sans-serif';
    g.fillText('ARTISTA Nº 1', margem, y);
    g.fillStyle = '#d7d5df';
    g.font = '800 76px Inter, system-ui, sans-serif';
    g.fillText(cortar(topArtista ? topArtista.nome : '', largura), margem, y + 90);
    if (topArtista) {
      g.fillStyle = '#9fa6a1';
      g.font = '400 36px Inter, system-ui, sans-serif';
      g.fillText(`${horas(topArtista.ms)} ouvindo`, margem, y + 150);
    }

    y += 270;
    g.fillStyle = '#b5ff70';
    g.font = '600 30px Inter, system-ui, sans-serif';
    g.fillText('MÚSICA MAIS REPETIDA', margem, y);
    g.fillStyle = '#d7d5df';
    g.font = '800 58px Inter, system-ui, sans-serif';
    g.fillText(cortar(r.recordes.repetida.nome, largura), margem, y + 78);
    g.fillStyle = '#9fa6a1';
    g.font = '400 36px Inter, system-ui, sans-serif';
    g.fillText(cortar(`${r.recordes.repetida.artista} · ${num(r.recordes.repetida.plays)} vezes`, largura), margem, y + 135);

    g.fillStyle = '#9fa6a1';
    g.font = '400 32px Inter, system-ui, sans-serif';
    g.fillText(cortar(`${num(r.total)} reproduções · ${num(r.artistas.length)} artistas · ${num(r.diasComMusica)} dias com música`, largura), margem, H - 130);
    g.fillStyle = '#b5ff70';
    g.font = '600 32px Inter, system-ui, sans-serif';
    g.fillText(cortar('Feito com o Eco · meu histórico ficou no meu navegador.', largura), margem, H - 75);

    tela.toBlob((blob) => {
      if (!blob) return avisar('Não consegui gerar o cartão neste navegador.');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'eco-meu-cartao.png';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
  }

  // ---------- dados para o resumo e o chat ----------
  function publicarDados() {
    if (!resultado) return;
    const r = resultado;
    const topArtistas = [...r.artistas].sort((a, b) => b.ms - a.ms).slice(0, 10)
      .map((a) => ({ nome: a.nome, ms: a.ms, plays: a.plays }));
    window.EcoDados = {
      fonte: 'historico',
      totalMs: r.totalMs,
      totalPlays: r.total,
      totalArtistas: r.artistas.length,
      topArtistas,
      generos: [],
      anos: r.anos.map((a) => ({ ano: a.ano, top: a.top.map((t) => t.nome) })),
      esquecidas: window.__ecoEsquecidas || [],
      horaFavorita: r.recordes.horaFavorita,
      sequencia: r.recordes.sequencia.n,
      repetida: r.recordes.repetida,
    };
    document.dispatchEvent(new CustomEvent('eco:dados', { detail: window.EcoDados }));
    const alvo = document.getElementById('inicio-resumo');
    if (alvo) {
      const minutos = Math.round(r.totalMs / 60000);
      alvo.replaceChildren(
        el('div', { class: 'numero-grande' }, num(minutos), el('small', null, 'minutos de música na sua vida')),
        el('p', { class: 'nota', style: 'margin-top:14px' },
          `Artista do momento da sua história: ${topArtistas[0] ? topArtistas[0].nome : '—'} · ${num(r.total)} reproduções · ${num(r.artistas.length)} artistas.`)
      );
    }
  }

  // ---------- eventos ----------
  function iniciar() {
    const entrada = $('#entrada .solta');
    const seletor = $('#arquivos');

    $('#escolher').addEventListener('click', () => seletor.click());
    seletor.addEventListener('change', () => seletor.files.length && lerArquivos([...seletor.files]));
    $('#demo').addEventListener('click', () => abrir(window.gerarDemo(), true));
    $('#cartao').addEventListener('click', baixarCartao);
    $('#apagar').addEventListener('click', () => { fecharAjustes(); apagarGuardado(); });

    const folha = $('#folha-ajustes');
    const fundo = $('#ajustes-fundo');
    function abrirAjustes() { folha.hidden = false; fundo.hidden = false; }
    function fecharAjustes() { folha.hidden = true; fundo.hidden = true; }
    $('#abrir-ajustes').addEventListener('click', abrirAjustes);
    $('#fechar-ajustes').addEventListener('click', fecharAjustes);
    fundo.addEventListener('click', fecharAjustes);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharAjustes(); });

    entrada.addEventListener('dragover', (e) => {
      e.preventDefault();
      entrada.classList.add('sobre');
    });
    entrada.addEventListener('dragleave', () => entrada.classList.remove('sobre'));
    entrada.addEventListener('drop', (e) => {
      e.preventDefault();
      entrada.classList.remove('sobre');
      if (e.dataTransfer.files.length) lerArquivos([...e.dataTransfer.files]);
    });

    $('#aplicar').addEventListener('click', () => {
      salvarExcluidos($('#excluidos').value);
      recalcular();
      fecharAjustes();
    });
    $('#excluidos').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#aplicar').click();
    });
    $('#trocar').addEventListener('click', () => {
      fecharAjustes();
      $('#painel').hidden = true;
      $('#entrada').hidden = false;
      $('#arquivos').value = '';
      plays = [];
      resultado = null;
    });

    for (const b of document.querySelectorAll('[data-entidade]')) {
      b.addEventListener('click', () => {
        estado.entidade = b.dataset.entidade;
        renderTop();
      });
    }
    for (const b of document.querySelectorAll('[data-metrica]')) {
      b.addEventListener('click', () => {
        estado.metrica = b.dataset.metrica;
        renderTop();
      });
    }
    ligarDicaDoCodigo();
    if (new URLSearchParams(location.search).has('demo')) abrir(window.gerarDemo(), true);
    else carregarGuardado();
  }

  iniciar();
})();
