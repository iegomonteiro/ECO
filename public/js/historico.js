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
  // v5: capas grandes para o cartão 4K, busca ampliada (variações + Deezer)
  // e descarte dos nulls que a v4 guardou para capas que existem (ERYS, Welcome to the Party).
  const CHAVE_IMAGENS = 'eco.imagens.v5';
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

  function limparNomeBusca(s) {
    return String(s || '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/\b(feat|ft|featuring)\b.*$/i, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function variantesNome(nome) {
    const original = String(nome || '').trim();
    const limpo = limparNomeBusca(original);
    const antesDoTraco = limpo.split(/\s[-–—]\s/)[0].trim();
    return [...new Set([limpo, original, antesDoTraco].filter(Boolean))];
  }

  function variantesArtista(artista) {
    const original = String(artista || '').trim();
    const primario = limparNomeBusca(original)
      .split(/\s*(?:,|&|\bx\b|\bwith\b)\s*/i)[0]
      .trim();
    return [...new Set([primario, original].filter(Boolean))];
  }

  // Artista esperado pode vir creditado com convidados ("Diplo, French
  // Montana & Lil Pump") ou o contrário; compara também só o nome principal.
  function pontuarArtista(esperado, encontrado) {
    if (!esperado) return 3;
    let melhor = pontuarNome(esperado, encontrado);
    for (const a of variantesArtista(esperado)) {
      for (const b of variantesArtista(encontrado)) {
        melhor = Math.max(melhor, pontuarNome(a, b));
      }
    }
    return melhor;
  }

  function arteApple(url) {
    // 1200px para a capa continuar nítida no cartão 4K.
    return String(url || '').replace(/\d+x\d+bb/, '1200x1200bb').replace('100x100', '1200x1200');
  }

  // URLs guardadas no cache v5 podem ter vindo pequenas (ex.: só havia
  // picture_medium/cover_medium do Deezer, 250px). Reescreve o tamanho
  // embutido na URL para a versão grande da mesma fonte, sem precisar
  // descartar o cache nem refazer a busca com match.
  function ampliarUrlImagem(url) {
    const u = String(url || '');
    if (!u) return u;
    if (/mzstatic\.com/.test(u)) return arteApple(u);
    // Deezer: .../images/cover/<hash>/250x250-000000-80-0-0.jpg
    if (/dzcdn\.net/.test(u)) return u.replace(/\/(\d+)x(\d+)-/, '/1000x1000-');
    // Wikipedia/Wikimedia: .../thumb/.../320px-Nome.jpg
    if (/wikimedia\.org/.test(u)) return u.replace(/\/(\d+)px-/, '/800px-');
    return u;
  }

  const ampliarCandidatas = (valor) =>
    Array.isArray(valor) ? valor.map(ampliarUrlImagem) : ampliarUrlImagem(valor);

  // Variantes da mesma imagem para o navegador escolher pelo tamanho real
  // de exibição x densidade da tela (srcset): lista de 52px num iPhone
  // (3x) pega a de 320/500px, bem nítida e bem mais leve que a de 1200px;
  // a folha do artista (128px) pega a intermediária/grande.
  function srcsetImagem(url) {
    const u = ampliarUrlImagem(url);
    if (/mzstatic\.com/.test(u)) {
      return [320, 640, 1200].map((t) => `${u.replace(/\d+x\d+bb/, t + 'x' + t + 'bb')} ${t}w`).join(', ');
    }
    if (/dzcdn\.net/.test(u)) {
      return [250, 500, 1000].map((t) => `${u.replace(/\/(\d+)x(\d+)-/, '/' + t + 'x' + t + '-')} ${t}w`).join(', ');
    }
    if (/wikimedia\.org/.test(u)) {
      return [400, 800].map((t) => `${u.replace(/\/(\d+)px-/, '/' + t + 'px-')} ${t}w`).join(', ');
    }
    return null;
  }

  function buscarDeezerJsonp(caminho, consulta, limite) {
    return new Promise((resolve) => {
      const cb = 'ecoDeezer' + Math.random().toString(36).slice(2);
      const script = document.createElement('script');
      const limpar = () => { delete window[cb]; script.remove(); };
      const prazo = setTimeout(() => { limpar(); resolve([]); }, 8000);
      window[cb] = (dados) => {
        clearTimeout(prazo);
        limpar();
        resolve((dados && dados.data) || []);
      };
      script.onerror = () => { clearTimeout(prazo); limpar(); resolve([]); };
      script.src =
        'https://api.deezer.com/' + caminho + '?limit=' + (limite || 10) +
        '&output=jsonp&callback=' + cb + '&q=' + encodeURIComponent(consulta);
      document.head.append(script);
    });
  }

  async function buscarFotoDeezer(nome) {
    for (const variante of variantesArtista(nome)) {
      const lista = await buscarDeezerJsonp('search/artist', variante, 10);
      // Só foto de quem tem exatamente esse nome — pegar o primeiro resultado
      // trocava a foto quando o artista certo não era o primeiro da busca.
      const exato = lista.find((a) => pontuarNome(nome, a.name) === 3);
      if (exato) return ampliarUrlImagem(exato.picture_xl || exato.picture_big || exato.picture_medium) || null;
    }
    return null;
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
        if (fonte) return fonte.replace(/\/\d+px-/, '/800px-');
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

  function adicionarCandidata(candidatas, total, url) {
    if (!url || candidatas.some((c) => c.url === url)) return;
    candidatas.push({ total, url });
    candidatas.sort((a, b) => b.total - a.total);
  }

  function pontuarCapa(x, ehAlbum, nomeItem, artistaItem) {
    const pontosNome = pontuarNome(x.nome, nomeItem);
    let pontosArtista = pontuarArtista(x.artista, artistaItem);
    // Álbum de trilha/coletânea vem creditado a "Various Artists" na loja.
    if (ehAlbum && pontosNome === 3 && /various|soundtrack|original/.test(normalizar(artistaItem))) pontosArtista = 2;
    if (pontosNome < 2 || pontosArtista < 2) return 0;
    if (pontosNome < 3 && pontosArtista < 3) return 0; // precisa de um lado exato
    return pontosNome * 3 + pontosArtista * 2;
  }

  async function buscarCapaApple(x, ehAlbum, entidade, termo, pais, candidatas) {
    try {
      const r = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(termo)}&entity=${entidade}&limit=25&country=${pais}`
      );
      if (!r.ok) return;
      const d = await r.json();
      for (const item of d.results || []) {
        if (!item.artworkUrl100) continue;
        // Álbum buscado como música (e vice-versa): confere coleção e faixa.
        const nomes = ehAlbum
          ? [item.collectionName, item.trackName]
          : [item.trackName, item.collectionName];
        const total = Math.max(...nomes.map((nome) => pontuarCapa(x, ehAlbum, nome, item.artistName)));
        if (total) adicionarCandidata(candidatas, total + (entidade === (ehAlbum ? 'album' : 'song') ? 1 : 0), arteApple(item.artworkUrl100));
      }
    } catch {
      /* tenta a próxima busca */
    }
  }

  async function buscarCapaDeezer(x, ehAlbum, candidatas) {
    const nome = variantesNome(x.nome)[0];
    const artista = variantesArtista(x.artista)[0] || '';
    const campo = ehAlbum ? 'album' : 'track';
    const consultas = [
      artista ? `artist:"${artista}" ${campo}:"${nome}"` : `${campo}:"${nome}"`,
      `${nome} ${artista}`.trim(),
      `${artista} ${nome}`.trim(),
    ];
    for (const consulta of [...new Set(consultas)]) {
      const lista = await buscarDeezerJsonp('search/' + campo, consulta, 10);
      for (const item of lista) {
        const total = pontuarCapa(x, ehAlbum, item.title, item.artist && item.artist.name);
        if (!total) continue;
        const arte = ampliarUrlImagem(ehAlbum
          ? item.cover_xl || item.cover_big || item.cover_medium
          : item.album && (item.album.cover_xl || item.album.cover_big || item.album.cover_medium));
        adicionarCandidata(candidatas, total, arte);
      }
      if (candidatas.length && candidatas[0].total >= 13) break;
    }
  }

  // Capas de músicas e álbuns: Apple BR/US com variações do nome (sem feat.,
  // sem parênteses, artista principal), entidade cruzada (álbum x música) e
  // Deezer de reserva. Só aceita match confiável de nome+artista normalizados;
  // sem match, fica a letrinha. Devolve candidatas ordenadas para o cartão
  // poder tentar outra fonte se uma imagem falhar no canvas (CORS).
  async function buscarCapaCandidatas(x, entidadePedida, ampliada) {
    const ehAlbum = (entidadePedida || estado.entidade) === 'albuns';
    const primaria = ehAlbum ? 'album' : 'song';
    const alternativa = ehAlbum ? 'song' : 'album';
    const nomes = variantesNome(x.nome);
    const artistas = variantesArtista(x.artista);
    const termos = [...new Set([
      `${nomes[0]} ${artistas[0] || ''}`.trim(),
      `${nomes[1] || nomes[0]} ${artistas[1] || artistas[0] || ''}`.trim(),
      `${artistas[0] || ''} ${nomes[0]}`.trim(),
      nomes[0],
    ].filter(Boolean))];
    const candidatas = [];
    const exata = () => candidatas.length && candidatas[0].total >= 14;

    for (const pais of ['BR', 'US']) {
      await buscarCapaApple(x, ehAlbum, primaria, termos[0], pais, candidatas);
      if (exata() && !ampliada) return candidatas.map((c) => c.url);
    }
    for (const termo of termos.slice(1, 3)) {
      for (const pais of ['BR', 'US']) {
        await buscarCapaApple(x, ehAlbum, primaria, termo, pais, candidatas);
        if (exata() && !ampliada) return candidatas.map((c) => c.url);
      }
    }
    // Álbum que só aparece como faixa, música que só aparece pelo álbum etc.
    for (const pais of ['BR', 'US']) {
      await buscarCapaApple(x, ehAlbum, alternativa, termos[0], pais, candidatas);
      if (exata() && !ampliada) return candidatas.map((c) => c.url);
    }
    await buscarCapaDeezer(x, ehAlbum, candidatas);
    if (!candidatas.length) {
      await buscarCapaApple(x, ehAlbum, primaria, termos[termos.length - 1], 'US', candidatas);
    }
    return candidatas.map((c) => c.url);
  }

  async function buscarCapa(x, entidadePedida) {
    const candidatas = await buscarCapaCandidatas(x, entidadePedida, false);
    return candidatas[0] || null;
  }

  function aplicarImagem(chave, url) {
    const fonte = ampliarUrlImagem(Array.isArray(url) ? url[0] : url);
    if (!fonte) return;
    for (const caixa of document.querySelectorAll('[data-imagem]')) {
      if (caixa.dataset.imagem !== chave || caixa.querySelector('img')) continue;
      const img = document.createElement('img');
      const conjunto = srcsetImagem(fonte);
      if (conjunto) {
        img.srcset = conjunto;
        img.sizes = caixa.classList.contains('detalhe-foto') ? '128px' : '52px';
      }
      img.src = fonte;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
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
        // Cache antigo pode guardar a versão pequena: amplia a URL e
        // regrava, para a lista não servir imagem borrada para sempre.
        const ampliado = cache[chave] && ampliarCandidatas(cache[chave]);
        if (JSON.stringify(ampliado) !== JSON.stringify(cache[chave])) {
          cache[chave] = ampliado;
          mudou = true;
        }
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

  // ---------- cartões compartilháveis ----------
  // A coleção animada vive em cartoes.js; aqui só montamos os dados reais e
  // resolvemos as imagens com o mesmo match v4 dos Favoritos.
  async function buscarImagemCartao(item, tipo, forcar) {
    const cache = lerCacheImagens();
    const chave = chaveImagem(item, tipo);
    if (!forcar && cache[chave]) return ampliarCandidatas(cache[chave]);
    const candidatas = tipo === 'artistas'
      ? [await buscarFotoArtista(item.nome)].filter(Boolean)
      : await buscarCapaCandidatas(item, tipo, Boolean(forcar));
    if (candidatas.length) {
      cache[chave] = candidatas;
      salvarCacheImagens();
    }
    return candidatas;
  }

  function abrirCartoes() {
    if (!resultado || !window.EcoCartoes) return;
    const r = resultado;
    const porMs = (lista) => [...lista].sort((a, b) => b.ms - a.ms);
    window.EcoCartoes.abrir({
      periodo: 'Toda a vida',
      totalHoras: Math.round(r.totalMs / 3600000),
      linhaResumo: `${num(r.total)} reproduções · ${num(r.artistas.length)} artistas · ${num(r.diasComMusica)} dias com música`,
      sequencia: r.recordes.sequencia.n,
      horaFavorita: r.recordes.horaFavorita,
      generos: [],
      topArtistas: porMs(r.artistas).slice(0, 5).map((a) => ({
        nome: a.nome,
        sub: `${horas(a.ms)} · ${num(a.plays)} reproduções`,
      })),
      topMusicas: porMs(r.faixas).slice(0, 5).map((f) => ({
        nome: f.nome,
        artista: f.artista,
        sub: `${f.artista} · ${num(f.plays)} reproduções`,
      })),
      topAlbuns: porMs(r.albuns).slice(0, 5).map((a) => ({
        nome: a.nome,
        artista: a.artista,
        sub: `${a.artista} · ${horas(a.ms)}`,
      })),
      esquecidas: (window.__ecoEsquecidas || []).slice(0, 5).map((f) => ({
        nome: f.nome,
        artista: f.artista,
        sub: `${f.artista} · última vez em ${A.dataExtenso(f.ultimoDia)} · ${num(f.plays)} vezes`,
      })),
      fases: [...r.anos].sort((a, b) => a.ano - b.ano).slice(-8)
        .filter((a) => a.top && a.top[0])
        .map((a) => ({ ano: a.ano, nome: a.top[0].nome, sub: horas(a.top[0].ms) })),
      buscarImagem: buscarImagemCartao,
    });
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
    $('#cartao').addEventListener('click', abrirCartoes);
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
