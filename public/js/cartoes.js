/* Meus cartões — coleção de cartões verticais animados (9:16).
   A prévia é leve; a exportação redesenha o mesmo cartão em 2160x3840 (4K),
   com queda elegante para 1080x1920 quando o aparelho não aguenta.
   Com música própria, o vídeo dura o tempo real do arquivo
   (buffer.duration), mas a animação monta o cartão em velocidade normal,
   nos primeiros segundos; depois a música segue ao fundo com o quadro
   final e movimento ambiente discreto. Sem música própria, a musiquinha
   sintetizada usa a duração-base. */
(function () {
  'use strict';
  const { el, num, cor } = window.F;
  const W = 1080;
  const H = 1920;
  const DUR_BASE = 6.5; // segundos quando não há música própria
  const EXPORT_W = 2160; // 4K vertical
  const EXPORT_H = 3840;
  const FALLBACK_W = 1080;
  const FALLBACK_H = 1920;
  const MARGEM = 88;
  const TINTA = '#d7d5df';
  const APAGADO = '#9fa6a1';
  const MENTA = '#7dffc4';
  const REDUZIDO = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------- dados e estado ----------------
  let dados = null;
  let disponiveis = [];
  let atual = null; // id do cartão aberto
  let climaEscolhido = null; // null = clima padrão de cada cartão
  let somLigado = true;
  let gravando = false;
  let pendente = null; // arquivo pronto aguardando o toque que abre a folha do sistema
  let raf = 0;
  let inicioAnim = 0;
  let duracaoAtual = DUR_BASE; // acompanha a música própria embutida
  let pedidoAnimacao = 0; // evita corridas ao trocar de cartão/carregar a música
  const imagens = new Map(); // chave -> { img: HTMLImageElement|null, pronto: bool }

  // Músicas produzidas pelo Iego, uma por cartão. Para plugar as próximas,
  // basta salvar o arquivo em public/audio/ e acrescentar a linha aqui:
  // artistas: 'audio/artistas.mp3', musicas: 'audio/musicas.mp3', etc.
  const MUSICAS_PROPRIAS = {
    resumo: 'audio/resumo.mp3', // "The Quiet Inventory", produzida pelo Iego
    artistas: 'audio/resumo.mp3',
    musicas: 'audio/resumo.mp3',
    albuns: 'audio/resumo.mp3',
    esquecidas: 'audio/resumo.mp3',
    fases: 'audio/resumo.mp3',
  };

  const DEFINICOES = [
    { id: 'resumo', rotulo: 'Resumo', clima: 'calmo' },
    { id: 'artistas', rotulo: 'Artistas', clima: 'animado' },
    { id: 'musicas', rotulo: 'Músicas', clima: 'animado' },
    { id: 'albuns', rotulo: 'Álbuns', clima: 'calmo' },
    { id: 'esquecidas', rotulo: 'Esquecidas', clima: 'calmo' },
    { id: 'fases', rotulo: 'Fases', clima: 'calmo' },
  ];

  function itensDe(id) {
    if (!dados) return [];
    return {
      artistas: dados.topArtistas || [],
      musicas: dados.topMusicas || [],
      albuns: dados.topAlbuns || [],
      esquecidas: dados.esquecidas || [],
      fases: dados.fases || [],
    }[id] || [];
  }

  function tipoDe(id) {
    return { artistas: 'artistas', musicas: 'faixas', albuns: 'albuns', esquecidas: 'faixas', fases: 'artistas', resumo: 'artistas' }[id];
  }

  function frasePersonalidade() {
    if (dados.frase) return dados.frase;
    const top1 = (dados.topArtistas || [])[0];
    if (!top1) return 'Seu gosto musical, em eco.';
    if (dados.sequencia && dados.sequencia >= 30) {
      return `${top1.nome} não é só seu artista nº 1 — é quase um endereço. E ${num(dados.sequencia)} dias seguidos de música não é hobby, é ritual.`;
    }
    const genero = dados.generos && dados.generos[0] ? dados.generos[0].nome : null;
    if (genero) return `Seu centro de gravidade é ${genero}, mas quem manda no seu coração é ${top1.nome}.`;
    return `${top1.nome} não é só seu artista nº 1 — é quase um endereço. Você gruda no que ama.`;
  }

  // ---------------- imagens (foto/capa com match v4, ou letra colorida) ----------------
  function chaveItem(tipo, item) {
    return tipo + '|' + (item.artista || '') + '|' + item.nome;
  }

  function carregarImagemUrl(url) {
    return new Promise((resolve) => {
      const i = new Image();
      i.crossOrigin = 'anonymous'; // sem CORS a imagem mancharia o canvas e travaria a exportação
      i.decoding = 'async';
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = url;
    });
  }

  function prepararImagem(tipo, item) {
    const chave = chaveItem(tipo, item);
    if (imagens.has(chave)) return imagens.get(chave).promessa;
    const registro = { img: null, pronto: false, promessa: null };
    imagens.set(chave, registro);
    registro.promessa = (async () => {
      const tentadas = new Set();
      const tentar = async (candidatas) => {
        const lista = Array.isArray(candidatas) ? candidatas : [candidatas];
        for (const url of lista) {
          if (!url || tentadas.has(url)) continue;
          tentadas.add(url);
          const img = await carregarImagemUrl(url);
          if (img) return img;
        }
        return null;
      };

      // Primeiro a imagem já conhecida; se ela falhar (ex.: CORS), pede as
      // candidatas alternativas da busca ampliada em vez de cair na letra.
      let img = await tentar(item.imagem || null);
      if (!img && dados.buscarImagem) {
        try { img = await tentar(await dados.buscarImagem(item, tipo)); } catch { img = null; }
      }
      if (!img && dados.buscarImagem) {
        try { img = await tentar(await dados.buscarImagem(item, tipo, true)); } catch { img = null; }
      }
      registro.img = img;
      registro.pronto = true;
      if (!img) imagens.delete(chave); // não eterniza a letra: próxima abertura tenta de novo
      if (img && !raf && !gravando) desenharPrevia(duracaoAtual);
      return img;
    })();
    return registro.promessa;
  }

  function prepararImagensDoCartao(id) {
    const tipo = tipoDe(id);
    const itens = id === 'resumo' ? (dados.topArtistas || []).slice(0, 1) : itensDe(id).slice(0, id === 'fases' ? 8 : 5);
    return Promise.all(itens.map((item) => prepararImagem(tipo, item)));
  }

  function imagemDe(tipo, item) {
    const registro = imagens.get(chaveItem(tipo, item));
    return registro && registro.img ? registro.img : null;
  }

  // ---------------- desenho ----------------
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (v) => 1 - Math.pow(1 - clamp01(v), 3);
  // A animação monta o cartão em velocidade normal, nos primeiros
  // segundos, independente da duração da música. Depois disso o quadro
  // final segura com movimento ambiente (zoom respirando e brilho ao
  // fundo) enquanto a música continua tocando pelo tempo dela.
  const inicioEm = (ini) => ini;
  function progresso(t, ini, dur) {
    return ease((t - ini) / (dur || 0.7));
  }
  const zoomAmbiente = (t) => 1.15 - 0.11 * ease(t / 8) + 0.008 * Math.sin(t * 0.45);
  // Entrada suave: devolve opacidade e deslocamento vertical.
  function surge(t, ini, dur) {
    const e = progresso(t, ini, dur || 0.7);
    return { a: e, dy: (1 - e) * 36 };
  }
  function fonte(peso, tamanho) {
    return `${peso} ${tamanho}px Inter, system-ui, sans-serif`;
  }
  function cortar(g, texto, max) {
    let s = String(texto || '');
    if (g.measureText(s).width <= max) return s;
    while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }
  function quebrar(g, texto, max, maxLinhas) {
    const palavras = String(texto || '').split(/\s+/).filter(Boolean);
    const linhas = [];
    let linha = '';
    for (const p of palavras) {
      const tentativa = linha ? linha + ' ' + p : p;
      if (g.measureText(tentativa).width <= max || !linha) linha = tentativa;
      else { linhas.push(linha); linha = p; }
    }
    if (linha) linhas.push(linha);
    if (linhas.length > maxLinhas) {
      linhas.length = maxLinhas;
      linhas[maxLinhas - 1] = cortar(g, linhas[maxLinhas - 1] + '…', max);
    }
    return linhas;
  }
  function caminhoRedondo(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // Foto/capa recortada (cover) com cantos arredondados, zoom lento e desbote opcional.
  // Sem imagem confiante, cai para a letra colorida, como no resto do ECO.
  function foto(g, img, nome, x, y, w, h, r, op) {
    const o = op || {};
    g.save();
    g.globalAlpha = o.alpha == null ? 1 : o.alpha;
    caminhoRedondo(g, x, y, w, h, r);
    g.clip();
    if (img) {
      const zoom = o.zoom || 1;
      const escala = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
      const dw = img.naturalWidth * escala;
      const dh = img.naturalHeight * escala;
      if (o.cinza && 'filter' in g) g.filter = `grayscale(${Math.round(o.cinza * 100)}%)`;
      g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      g.filter = 'none';
      if (o.cinza) {
        g.fillStyle = `rgba(8,10,9,${(o.cinza * 0.35).toFixed(3)})`;
        g.fillRect(x, y, w, h);
      }
    } else {
      g.fillStyle = cor(nome || '?');
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(6,19,12,.85)';
      g.font = fonte(800, Math.round(h * 0.42));
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText((nome || '?').charAt(0).toUpperCase(), x + w / 2, y + h / 2 + 4);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }
    g.restore();
    g.save();
    g.globalAlpha = (o.alpha == null ? 1 : o.alpha) * 0.9;
    caminhoRedondo(g, x, y, w, h, r);
    g.strokeStyle = 'rgba(255,255,255,.09)';
    g.lineWidth = 2;
    g.stroke();
    g.restore();
  }

  // Logo Equaliza: E de equalizador + CO., nas mesmas proporcoes da home
  // (.marca 44px em ~390 de largura; simbolo com .74em de altura, gap de
  // .015em e CO com letter-spacing de -.045em). No cartao de 1080 de
  // largura isso da fonte de 116px: simbolo de ~86x83 e logo total de
  // ~255px de largura. A escala e igual em x/y; a previa (720x1280) e a
  // exportacao 4K (2160x3840) so multiplicam o mesmo desenho logico.
  function desenharLogo(g, x, base) {
    const tamFonte = 116;
    const altSimbolo = tamFonte * 0.74;
    const esc = altSimbolo / 64;
    const cap = tamFonte * 0.716; // altura das maiusculas da Inter
    const y = base - cap - (altSimbolo - cap) / 2;
    const barra = (bx, by, bw, bh, cor) => {
      g.fillStyle = cor;
      // Raio = metade do lado MENOR, como o rx=5.5 do SVG da home. Usar
      // bh/2 deformava a barra vertical (11x64) num swoosh, pois o raio
      // (32) passava da largura e o arcTo curvava a barra inteira.
      caminhoRedondo(g, x + bx * esc, y + by * esc, bw * esc, bh * esc, (Math.min(bw, bh) / 2) * esc);
      g.fill();
    };
    const ponto = (cx, cy, r, cor) => {
      g.fillStyle = cor;
      g.beginPath();
      g.arc(x + cx * esc, y + cy * esc, r * esc, 0, Math.PI * 2);
      g.fill();
    };
    barra(0, 0, 11, 64, '#ffffff');
    barra(17, 1, 20, 11, '#ffffff');
    barra(41, 1, 12, 11, '#6f7a72');
    ponto(58, 6.5, 4, MENTA);
    barra(17, 26.5, 17, 11, '#ffffff');
    ponto(41, 32, 4.5, MENTA);
    barra(17, 52, 20, 11, '#ffffff');
    barra(41, 52, 12, 11, '#6f7a72');
    ponto(58, 57.5, 4, MENTA);
    g.font = fonte(800, tamFonte);
    g.fillStyle = '#ffffff';
    if ('letterSpacing' in g) g.letterSpacing = `${(-0.045 * tamFonte).toFixed(1)}px`;
    const tx = x + 62 * esc + tamFonte * 0.015;
    g.fillText('CO', tx, base);
    const larguraCO = g.measureText('CO').width;
    g.fillStyle = MENTA;
    g.fillText('.', tx + larguraCO + 2, base);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  function fundoEChrome(g, t, kicker) {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#10251a');
    grad.addColorStop(0.5, '#080a09');
    grad.addColorStop(1, '#080a09');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const deriva = Math.sin(t * 0.11) * 130;
    const pulso = 0.12 + Math.sin(t * 0.23) * 0.025;
    const brilho = g.createRadialGradient(W / 2 + deriva, -120, 60, W / 2 + deriva, -120, 820);
    brilho.addColorStop(0, `rgba(125,255,196,${pulso.toFixed(3)})`);
    brilho.addColorStop(1, 'rgba(125,255,196,0)');
    g.fillStyle = brilho;
    g.fillRect(0, 0, W, 760);

    const s = surge(t, 0, 0.6);
    g.save();
    g.globalAlpha = s.a;
    desenharLogo(g, MARGEM, 182 + s.dy);
    g.fillStyle = APAGADO;
    g.font = fonte(500, 30);
    g.textAlign = 'right';
    g.fillText(dados.periodo || '', W - MARGEM, 182 + s.dy);
    g.textAlign = 'left';
    if (kicker) {
      g.fillStyle = MENTA;
      g.font = fonte(600, 30);
      if ('letterSpacing' in g) g.letterSpacing = '6px';
      g.fillText(kicker.toUpperCase(), MARGEM, 296 + s.dy);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
    }
    g.restore();
  }

  function rodape(g, t) {
    const s = surge(t, 2.2, 0.8);
    g.save();
    g.globalAlpha = s.a;
    g.strokeStyle = 'rgba(215,213,223,.14)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(MARGEM, 1762);
    g.lineTo(W - MARGEM, 1762);
    g.stroke();
    g.font = fonte(500, 30);
    g.fillStyle = APAGADO;
    g.fillText('eco-jnou.onrender.com', MARGEM, 1828);
    const credito = 'Desenvolvido por ';
    const nome = 'Iego';
    const larguraNome = g.measureText(nome).width;
    g.textAlign = 'right';
    g.fillText(credito, W - MARGEM - larguraNome, 1828);
    g.fillStyle = TINTA;
    g.font = fonte(600, 30);
    g.fillText(nome, W - MARGEM, 1828);
    g.textAlign = 'left';
    g.restore();
    // Linha discreta do tempo da música: mostra que o cartão está vivo
    // durante toda a duração, sem poluir o quadro final.
    g.save();
    g.fillStyle = 'rgba(125,255,196,.55)';
    g.fillRect(0, H - 8, W * clamp01(t / Math.max(1, duracaoAtual)), 8);
    g.restore();
  }

  function titulo(g, t, texto, y) {
    const s = surge(t, 0.15, 0.7);
    g.save();
    g.globalAlpha = s.a;
    g.fillStyle = TINTA;
    g.font = fonte(800, 76);
    g.fillText(cortar(g, texto, W - MARGEM * 2), MARGEM, y + s.dy);
    g.restore();
  }

  function desenharResumo(g, t) {
    fundoEChrome(g, t, 'Resumo');
    const top1 = (dados.topArtistas || [])[0] || { nome: '—', sub: '' };
    const img = imagemDe('artistas', top1);
    const largura = W - MARGEM * 2;
    let fotoY;
    let fotoH;

    if (dados.totalHoras != null) {
      const sNum = surge(t, 0.35, 0.7);
      const contagem = Math.round(dados.totalHoras * progresso(t, 0.35, 2, true));
      g.save();
      g.globalAlpha = sNum.a;
      g.fillStyle = TINTA;
      g.font = fonte(800, 215);
      g.fillText(num(contagem), MARGEM, 545 + sNum.dy);
      g.font = fonte(600, 56);
      g.fillText('horas de música', MARGEM, 628 + sNum.dy);
      if (dados.linhaResumo) {
        g.fillStyle = APAGADO;
        g.font = fonte(500, 36);
        g.fillText(cortar(g, dados.linhaResumo, largura), MARGEM, 688 + sNum.dy);
      }
      g.restore();
      fotoY = 748;
      fotoH = 462;
    } else {
      fotoY = 340;
      fotoH = 680;
    }

    const sFoto = surge(t, 0.9, 0.9);
    const zoom = zoomAmbiente(t);
    foto(g, img, top1.nome, MARGEM, fotoY + sFoto.dy, largura, fotoH, 36, { alpha: sFoto.a, zoom });

    let y = fotoY + fotoH + 102;
    const sNome = surge(t, 1.5, 0.7);
    g.save();
    g.globalAlpha = sNome.a;
    g.fillStyle = TINTA;
    g.font = fonte(800, 70);
    g.fillText(cortar(g, top1.nome, largura), MARGEM, y + sNome.dy);
    g.fillStyle = APAGADO;
    g.font = fonte(500, 38);
    g.fillText(cortar(g, 'artista nº 1' + (top1.sub ? ' · ' + top1.sub : ''), largura), MARGEM, y + 58 + sNome.dy);
    g.restore();
    y += 140;

    const sFrase = surge(t, 2, 0.8);
    g.save();
    g.globalAlpha = sFrase.a;
    g.fillStyle = APAGADO;
    g.font = fonte(500, 42);
    quebrar(g, frasePersonalidade(), largura, 3).forEach((linha, i) => {
      g.fillText(linha, MARGEM, y + 44 + i * 58 + sFrase.dy);
    });
    g.restore();

    // Sem total de horas (12 meses), os gêneros ocupam o respiro com barras crescendo.
    if (dados.totalHoras == null && dados.generos && dados.generos.length) {
      const generos = dados.generos.slice(0, 3);
      const max = generos[0].peso || 1;
      let gy = y + 44 + 3 * 58 + 36;
      generos.forEach((genero, i) => {
        const s = surge(t, 2.4 + i * 0.25, 0.6);
        g.save();
        g.globalAlpha = s.a;
        g.fillStyle = TINTA;
        g.font = fonte(600, 36);
        g.fillText(cortar(g, genero.nome, 360), MARGEM, gy + s.dy);
        const barraX = MARGEM + 392;
        const barraW = largura - 392;
        g.fillStyle = 'rgba(255,255,255,.07)';
        caminhoRedondo(g, barraX, gy - 26 + s.dy, barraW, 16, 8);
        g.fill();
        g.fillStyle = MENTA;
        const cheia = barraW * (genero.peso / max) * progresso(t, 2.4 + i * 0.25, 1.1, true);
        if (cheia > 4) {
          caminhoRedondo(g, barraX, gy - 26 + s.dy, cheia, 16, 8);
          g.fill();
        }
        g.restore();
        gy += 66;
      });
    }
    rodape(g, t);
  }

  function desenharPodio(g, t, id, kicker, tituloTexto) {
    fundoEChrome(g, t, kicker);
    titulo(g, t, tituloTexto, 372);
    const itens = itensDe(id).slice(0, 5);
    const tipo = tipoDe(id);
    const heroi = itens[0];
    const resto = itens.slice(1);

    // Linhas revelam do 5º ao 2º; o nº 1 entra por último, em destaque.
    resto.forEach((item, i) => {
      const posicao = i + 2;
      const ini = 0.5 + (resto.length - 1 - i) * 0.45;
      const s = surge(t, ini, 0.65);
      const y = 1086 + i * 152;
      g.save();
      g.globalAlpha = s.a;
      g.fillStyle = APAGADO;
      g.font = fonte(700, 42);
      g.fillText(String(posicao), MARGEM, y + 72 + s.dy);
      foto(g, imagemDe(tipo, item), item.nome, MARGEM + 72, y + s.dy, 108, 108, 20, { alpha: s.a });
      g.fillStyle = TINTA;
      g.font = fonte(600, 46);
      g.fillText(cortar(g, item.nome, W - MARGEM - 336), MARGEM + 216, y + 52 + s.dy);
      g.fillStyle = APAGADO;
      g.font = fonte(500, 36);
      g.fillText(cortar(g, item.sub || '', W - MARGEM - 336), MARGEM + 216, y + 102 + s.dy);
      if (i < resto.length - 1) {
        g.strokeStyle = 'rgba(215,213,223,.1)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(MARGEM, y + 136 + s.dy);
        g.lineTo(W - MARGEM, y + 136 + s.dy);
        g.stroke();
      }
      g.restore();
    });

    if (heroi) {
      const s = surge(t, 2.5, 0.9);
      const zoom = zoomAmbiente(t);
      foto(g, imagemDe(tipo, heroi), heroi.nome, (W - 372) / 2, 452 + s.dy, 372, 372, 36, { alpha: s.a, zoom });
      const sNome = surge(t, 2.9, 0.7);
      g.save();
      g.globalAlpha = sNome.a;
      g.textAlign = 'center';
      g.fillStyle = MENTA;
      g.font = fonte(700, 34);
      g.fillText('Nº 1', W / 2, 896 + sNome.dy);
      g.fillStyle = TINTA;
      g.font = fonte(800, 64);
      g.fillText(cortar(g, heroi.nome, W - MARGEM * 2), W / 2, 968 + sNome.dy);
      g.fillStyle = APAGADO;
      g.font = fonte(500, 38);
      g.fillText(cortar(g, heroi.sub || '', W - MARGEM * 2), W / 2, 1026 + sNome.dy);
      g.textAlign = 'left';
      g.restore();
    }
    rodape(g, t);
  }

  function desenharEsquecidas(g, t) {
    fundoEChrome(g, t, 'Esquecidas');
    titulo(g, t, 'Esquecidas', 372);
    const sNota = surge(t, 0.3, 0.7);
    g.save();
    g.globalAlpha = sNota.a;
    g.fillStyle = APAGADO;
    g.font = fonte(500, 38);
    g.fillText('Você ouvia muito. Não toca há mais de dois anos.', MARGEM, 436 + sNota.dy);
    g.restore();

    itensDe('esquecidas').slice(0, 5).forEach((item, i) => {
      const ini = 0.55 + i * 0.45;
      const s = surge(t, ini, 0.65);
      const desbote = progresso(t, ini + 0.7, 1.8, true);
      const y = 540 + i * 222;
      foto(g, imagemDe('faixas', item), item.nome, MARGEM, y + s.dy, 164, 164, 24, {
        alpha: s.a * (1 - desbote * 0.25),
        cinza: desbote * 0.9,
      });
      g.save();
      g.globalAlpha = s.a;
      g.fillStyle = TINTA;
      g.font = fonte(600, 48);
      g.fillText(cortar(g, item.nome, W - MARGEM - 296), MARGEM + 208, y + 66 + s.dy);
      g.fillStyle = APAGADO;
      g.font = fonte(500, 37);
      quebrar(g, item.sub || '', W - MARGEM - 296, 2).forEach((linha, j) => {
        g.fillText(linha, MARGEM + 208, y + 122 + j * 50 + s.dy);
      });
      g.restore();
    });
    rodape(g, t);
  }

  function desenharFases(g, t) {
    fundoEChrome(g, t, 'Fases');
    titulo(g, t, 'Fases', 372);
    const sNota = surge(t, 0.3, 0.7);
    g.save();
    g.globalAlpha = sNota.a;
    g.fillStyle = APAGADO;
    g.font = fonte(500, 38);
    g.fillText('O artista de cada ano.', MARGEM, 436 + sNota.dy);
    g.restore();

    const fases = itensDe('fases').slice(-8);
    const y0 = 620;
    const passo = 140;
    const yFim = y0 + Math.max(0, fases.length - 1) * passo;
    const progressoLinha = ease((t - inicioEm(0.5)) / 3.6);
    g.save();
    g.strokeStyle = 'rgba(125,255,196,.35)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(172, y0);
    g.lineTo(172, y0 + (yFim - y0) * progressoLinha);
    g.stroke();
    g.restore();

    fases.forEach((fase, i) => {
      const ini = 0.5 + i * 0.45;
      const s = surge(t, ini, 0.6);
      const y = y0 + i * passo;
      g.save();
      g.globalAlpha = s.a;
      g.fillStyle = MENTA;
      g.beginPath();
      g.arc(172, y, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = TINTA;
      g.font = fonte(800, 46);
      g.fillText(String(fase.ano), 224, y + 16 + s.dy);
      g.font = fonte(600, 48);
      g.fillText(cortar(g, fase.nome, 452), 392, y + 16 + s.dy);
      g.restore();
      foto(g, imagemDe('artistas', fase), fase.nome, W - MARGEM - 96, y - 48 + s.dy, 96, 96, 20, { alpha: s.a });
    });
    rodape(g, t);
  }

  function desenhar(g, id, t) {
    g.save();
    g.clearRect(0, 0, W, H);
    if (id === 'resumo') desenharResumo(g, t);
    else if (id === 'artistas') desenharPodio(g, t, id, 'Top 5', 'Artistas mais ouvidos');
    else if (id === 'musicas') desenharPodio(g, t, id, 'Top 5', 'Músicas mais ouvidas');
    else if (id === 'albuns') desenharPodio(g, t, id, 'Top 5', 'Álbuns mais ouvidos');
    else if (id === 'esquecidas') desenharEsquecidas(g, t);
    else if (id === 'fases') desenharFases(g, t);
    g.restore();
  }

  // ---------------- musiquinha sintetizada (WebAudio, sem arquivos) ----------------
  // Progressões e melodias geradas por código: nenhum direito autoral envolvido.
  const Musica = (() => {
    let ctx = null;
    let master = null;
    let timer = 0;
    let tocando = false;
    let passoAtual = 0;
    let proximoTempo = 0;
    let climaAtual = 'calmo';
    let destinoExtra = null;
    let saida = null; // compressor, ponto de saída comum
    let fonteArquivo = null; // BufferSource da música própria tocando
    let ganhoArquivo = null;
    let pedidoArquivo = 0; // token contra corridas ao trocar de cartão
    const buffers = new Map(); // url -> Promise<AudioBuffer>

    const NOTA = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
    // Acordes em MIDI: [raiz, terça, quinta]
    const PROGRESSOES = {
      calmo: { bpm: 72, acordes: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] }, // Am F C G
      animado: { bpm: 112, acordes: [[48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60]] }, // C G Am F
    };
    const ESCALA = [0, 2, 4, 7, 9, 12, 14, 16]; // pentatônica maior
    const MELODIA = [4, 5, 4, 2, 3, 4, -1, 2, 1, 2, 3, -1, 4, 3, 2, 1]; // -1 = pausa

    function garantirCtx() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const compressor = ctx.createDynamicsCompressor();
      compressor.connect(ctx.destination);
      saida = compressor;
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(compressor);
      // Eco suave para dar espaço, sem exagerar.
      const atraso = ctx.createDelay(1);
      atraso.delayTime.value = 0.34;
      const realimentacao = ctx.createGain();
      realimentacao.gain.value = 0.32;
      const molhado = ctx.createGain();
      molhado.gain.value = 0.22;
      master.connect(atraso);
      atraso.connect(realimentacao);
      realimentacao.connect(atraso);
      atraso.connect(molhado);
      molhado.connect(compressor);
      return ctx;
    }

    function tom(freq, quando, duracao, tipo, volume, ataque) {
      const osc = ctx.createOscillator();
      const ganho = ctx.createGain();
      osc.type = tipo;
      osc.frequency.value = freq;
      ganho.gain.setValueAtTime(0, quando);
      ganho.gain.linearRampToValueAtTime(volume, quando + (ataque || 0.02));
      ganho.gain.exponentialRampToValueAtTime(0.0001, quando + duracao);
      osc.connect(ganho);
      ganho.connect(master);
      osc.start(quando);
      osc.stop(quando + duracao + 0.1);
    }

    function ruido(quando, volume) {
      const tamanho = Math.floor(ctx.sampleRate * 0.05);
      const buffer = ctx.createBuffer(1, tamanho, ctx.sampleRate);
      const canal = buffer.getChannelData(0);
      for (let i = 0; i < tamanho; i++) canal[i] = (Math.random() * 2 - 1) * (1 - i / tamanho);
      const fonte = ctx.createBufferSource();
      fonte.buffer = buffer;
      const filtro = ctx.createBiquadFilter();
      filtro.type = 'highpass';
      filtro.frequency.value = 7000;
      const ganho = ctx.createGain();
      ganho.gain.value = volume;
      fonte.connect(filtro);
      filtro.connect(ganho);
      ganho.connect(master);
      fonte.start(quando);
    }

    function agendarPasso(passo, quando) {
      const prog = PROGRESSOES[climaAtual];
      const compasso = Math.floor(passo / 8) % prog.acordes.length;
      const acorde = prog.acordes[compasso];
      const dentro = passo % 8;
      const durPasso = 60 / prog.bpm / 2;

      if (climaAtual === 'calmo') {
        if (dentro === 0) {
          // Pad macio do acorde inteiro, ataque lento.
          for (const nota of acorde) tom(NOTA(nota + 12), quando, durPasso * 9, 'triangle', 0.05, 0.8);
          tom(NOTA(acorde[0]), quando, durPasso * 9, 'sine', 0.09, 0.5);
        }
        const grau = MELODIA[passo % MELODIA.length];
        if (grau >= 0 && dentro % 2 === 0) {
          tom(NOTA(acorde[0] + 24 + ESCALA[grau]), quando, durPasso * 3.4, 'sine', 0.11, 0.03);
        }
      } else {
        if (dentro === 0 || dentro === 4) tom(NOTA(acorde[0]), quando, durPasso * 1.8, 'sine', 0.16, 0.01);
        if (dentro % 2 === 1) ruido(quando, 0.035);
        const grau = MELODIA[(passo * 1) % MELODIA.length];
        if (grau >= 0) tom(NOTA(acorde[0] + 24 + ESCALA[grau]), quando, durPasso * 1.5, 'triangle', 0.09, 0.01);
        if (dentro === 0) for (const nota of acorde) tom(NOTA(nota + 12), quando, durPasso * 4, 'triangle', 0.03, 0.05);
      }
    }

    function iniciar(clima, destino) {
      if (!garantirCtx()) return null;
      parar(true);
      climaAtual = clima;
      destinoExtra = destino || null;
      if (destinoExtra) master.connect(destinoExtra);
      if (ctx.state === 'suspended') ctx.resume();
      const agora = ctx.currentTime;
      master.gain.cancelScheduledValues(agora);
      master.gain.setValueAtTime(master.gain.value, agora);
      master.gain.linearRampToValueAtTime(0.55, agora + 0.5);
      passoAtual = 0;
      proximoTempo = agora + 0.08;
      tocando = true;
      const durPasso = 60 / PROGRESSOES[climaAtual].bpm / 2;
      timer = setInterval(() => {
        while (proximoTempo < ctx.currentTime + 0.18) {
          agendarPasso(passoAtual, proximoTempo);
          passoAtual += 1;
          proximoTempo += durPasso;
        }
      }, 40);
      return ctx;
    }

    function parar(imediato) {
      if (timer) clearInterval(timer);
      timer = 0;
      tocando = false;
      pedidoArquivo += 1;
      if (fonteArquivo) {
        const fonte = fonteArquivo;
        const ganho = ganhoArquivo;
        fonteArquivo = null;
        // ganhoArquivo fica para o parar() desconectar do destino da gravação.
        if (ctx && ganho) {
          const agora = ctx.currentTime;
          ganho.gain.cancelScheduledValues(agora);
          ganho.gain.setValueAtTime(ganho.gain.value, agora);
          ganho.gain.linearRampToValueAtTime(0, agora + (imediato ? 0.08 : 0.45));
          setTimeout(() => { try { fonte.stop(); } catch { /* já parou */ } }, imediato ? 120 : 550);
        } else {
          try { fonte.stop(); } catch { /* já parou */ }
        }
      }
      if (!ctx || !master) return;
      const agora = ctx.currentTime;
      master.gain.cancelScheduledValues(agora);
      master.gain.setValueAtTime(master.gain.value, agora);
      master.gain.linearRampToValueAtTime(0, agora + (imediato ? 0.08 : 0.45));
      if (destinoExtra) {
        const destino = destinoExtra;
        destinoExtra = null;
        setTimeout(() => {
          try { master.disconnect(destino); } catch { /* já desconectado */ }
          if (ganhoArquivo) try { ganhoArquivo.disconnect(destino); } catch { /* já desconectado */ }
        }, 600);
      }
    }

    function carregarBuffer(url) {
      if (!buffers.has(url)) {
        buffers.set(url, (async () => {
          let dados;
          if (url === 'audio/resumo.mp3' && window.ECO_MUSICA_RESUMO) {
            const bin = atob(window.ECO_MUSICA_RESUMO);
            dados = new ArrayBuffer(bin.length);
            const bytes = new Uint8Array(dados);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          } else {
            const resposta = await fetch(url);
            if (!resposta.ok) throw new Error('audio ' + resposta.status);
            dados = await resposta.arrayBuffer();
          }
          return ctx.decodeAudioData(dados);
        })());
        // Falha não fica em cache: próxima tentativa pode dar certo.
        buffers.get(url).catch(() => buffers.delete(url));
      }
      return buffers.get(url);
    }

    // Duração real da música própria: é ela que manda no vídeo.
    async function duracaoArquivo(url) {
      if (!garantirCtx()) return null;
      try {
        const buffer = await carregarBuffer(url);
        return buffer && Number.isFinite(buffer.duration) && buffer.duration > 0 ? buffer.duration : null;
      } catch {
        return null;
      }
    }

    // Pré-carrega sem tocar, para a prévia começar junto com a animação.
    function prepararArquivo(url) {
      if (!garantirCtx()) return;
      carregarBuffer(url).catch(() => { /* fallback é a sintetizada */ });
    }

    // Toca a música própria; devolve false se não der (aí entra a sintetizada).
    async function iniciarArquivo(url, destino) {
      if (!garantirCtx()) return false;
      parar(true);
      const pedido = pedidoArquivo;
      destinoExtra = destino || null;
      if (ctx.state === 'suspended') ctx.resume();
      let buffer;
      try {
        buffer = await carregarBuffer(url);
      } catch {
        return false;
      }
      if (pedido !== pedidoArquivo) return false; // trocaram de cartão no meio
      const fonte = ctx.createBufferSource();
      fonte.buffer = buffer;
      const ganho = ctx.createGain();
      const agora = ctx.currentTime;
      ganho.gain.setValueAtTime(0, agora);
      ganho.gain.linearRampToValueAtTime(0.9, agora + 0.4);
      fonte.connect(ganho);
      ganho.connect(saida);
      if (destinoExtra) ganho.connect(destinoExtra);
      fonte.onended = () => {
        if (fonteArquivo === fonte) { fonteArquivo = null; ganhoArquivo = null; tocando = false; }
      };
      fonteArquivo = fonte;
      ganhoArquivo = ganho;
      tocando = true;
      fonte.start();
      return true;
    }

    return {
      iniciar,
      iniciarArquivo,
      duracaoArquivo,
      prepararArquivo,
      parar,
      criarDestinoStream() {
        if (!garantirCtx()) return null;
        return ctx.createMediaStreamDestination();
      },
      get tocando() { return tocando; },
    };
  })();

  // ---------------- folha "Meus cartões" ----------------
  let fundo = null;
  let folha = null;
  let tela = null;
  let chipsCaixa = null;
  let statusEl = null;
  let btnVideo = null;
  let btnImagem = null;
  let btnRepetir = null;
  let btnSom = null;
  let segClima = null;
  let notaEl = null;

  function musicaPropria(id) {
    return MUSICAS_PROPRIAS[id] || null;
  }

  function climaAtual() {
    if (climaEscolhido) return climaEscolhido;
    const def = DEFINICOES.find((d) => d.id === atual);
    return def ? def.clima : 'calmo';
  }

  function montarFolha() {
    if (folha) return;
    fundo = el('div', { class: 'folha-fundo', id: 'cartoes-fundo', hidden: true, onclick: fechar });
    chipsCaixa = el('div', { class: 'cartoes-chips', role: 'group', 'aria-label': 'Escolher cartão' });
    tela = el('canvas', { class: 'cartoes-tela', id: 'cartoes-tela', width: 720, height: 1280, role: 'img', 'aria-label': 'Prévia animada do cartão' });
    statusEl = el('p', { class: 'cartoes-status', role: 'status' });
    btnRepetir = el('button', { type: 'button', class: 'btn sec cartoes-btn-pequeno', onclick: () => tocar(true) }, 'Tocar de novo');
    segClima = el('div', { class: 'seg seg-discreto', role: 'group', 'aria-label': 'Clima da musiquinha' },
      ['calmo', 'animado'].map((clima) =>
        el('button', {
          type: 'button',
          'data-clima': clima,
          'aria-pressed': 'false',
          onclick: () => { climaEscolhido = clima; limparPendente(); atualizarControles(); tocar(true); },
        }, clima === 'calmo' ? 'Calmo' : 'Animado')
      )
    );
    btnSom = el('button', {
      type: 'button',
      class: 'btn sec cartoes-btn-pequeno',
      'aria-pressed': 'true',
      onclick: () => {
        somLigado = !somLigado;
        limparPendente();
        atualizarControles();
        if (somLigado) tocar(true);
        else Musica.parar();
      },
    }, 'Som ligado');
    btnVideo = el('button', { type: 'button', class: 'btn cartoes-btn-insta', onclick: () => compartilharVideo() });
    btnVideo.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg><span>Compartilhar no Instagram</span>';
    btnImagem = el('button', { type: 'button', class: 'btn sec', onclick: compartilharImagem }, 'Compartilhar imagem');

    folha = el('section', {
      class: 'folha-cartoes',
      id: 'folha-cartoes',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'cartoes-titulo',
      hidden: true,
    },
      el('div', { class: 'folha-topo' },
        el('h2', { id: 'cartoes-titulo' }, 'Meus cartões'),
        el('button', { type: 'button', class: 'folha-fechar', 'aria-label': 'Fechar cartões', onclick: fechar }, '×')
      ),
      chipsCaixa,
      el('div', { class: 'cartoes-palco' }, tela),
      el('div', { class: 'cartoes-controles' }, btnRepetir, segClima, btnSom),
      el('div', { class: 'cartoes-acoes' }, btnVideo, btnImagem),
      statusEl,
      (notaEl = el('p', { class: 'cartoes-nota' }, 'Vídeo vertical com musiquinha gerada no navegador, sem direitos autorais. Toque em compartilhar e escolha o Instagram.'))
    );
    document.body.append(fundo, folha);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && folha && !folha.hidden) fechar();
    });
  }

  function atualizarControles() {
    for (const b of segClima.querySelectorAll('[data-clima]')) {
      b.setAttribute('aria-pressed', String(b.dataset.clima === climaAtual()));
    }
    btnSom.textContent = somLigado ? 'Som ligado' : 'Som desligado';
    btnSom.setAttribute('aria-pressed', String(somLigado));
    for (const b of chipsCaixa.querySelectorAll('[data-cartao]')) {
      b.setAttribute('aria-pressed', String(b.dataset.cartao === atual));
    }
    const propria = musicaPropria(atual);
    if (segClima) segClima.style.display = propria ? 'none' : '';
    if (notaEl) {
      const segundos = Math.round(duracaoAtual);
      notaEl.textContent = propria
        ? `Vídeo 4K com a música produzida pelo Iego, na duração dela (${segundos}s). Toque em compartilhar e escolha o Instagram.`
        : 'Vídeo 4K com musiquinha gerada no navegador, sem direitos autorais. Toque em compartilhar e escolha o Instagram.';
    }
    btnVideo.disabled = gravando;
    btnImagem.disabled = gravando;
    btnRepetir.disabled = gravando;
    btnSom.disabled = gravando;
    for (const b of chipsCaixa.querySelectorAll('[data-cartao]')) b.disabled = gravando;
    for (const b of segClima.querySelectorAll('[data-clima]')) b.disabled = gravando;
  }

  function desenharPrevia(t) {
    if (!tela || !atual) return;
    const g = tela.getContext('2d');
    g.setTransform(tela.width / W, 0, 0, tela.height / H, 0, 0);
    desenhar(g, atual, t);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function pararAnimacao() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  async function definirDuracaoDoCartao(id) {
    const propria = musicaPropria(id);
    if (!propria) {
      duracaoAtual = DUR_BASE;
      return duracaoAtual;
    }
    const duracao = await Musica.duracaoArquivo(propria);
    if (atual === id) duracaoAtual = duracao || DUR_BASE;
    return duracaoAtual;
  }

  async function tocar(manual) {
    if (!atual || gravando) return;
    const pedido = ++pedidoAnimacao;
    const cartao = atual;
    pararAnimacao();
    prepararImagensDoCartao(cartao);
    await definirDuracaoDoCartao(cartao);
    if (pedido !== pedidoAnimacao || atual !== cartao || gravando) return;
    atualizarControles();
    if (REDUZIDO && !manual) {
      Musica.parar();
      desenharPrevia(duracaoAtual);
      return;
    }
    if (somLigado) {
      const propria = musicaPropria(cartao);
      if (propria) {
        const ok = await Musica.iniciarArquivo(propria);
        if (pedido !== pedidoAnimacao || atual !== cartao || gravando) return;
        if (!ok && somLigado) Musica.iniciar(climaAtual());
      } else {
        Musica.iniciar(climaAtual());
      }
    } else Musica.parar();
    inicioAnim = performance.now();
    let ultimoDesenho = 0;
    const passo = (agora) => {
      if (pedido !== pedidoAnimacao) return;
      const t = (agora - inicioAnim) / 1000;
      // Cartão montado (depois da duração-base), só o movimento ambiente
      // continua: redesenhar ~15x/s basta e poupa o aparelho.
      if (t <= DUR_BASE || agora - ultimoDesenho >= 66 || t >= duracaoAtual) {
        ultimoDesenho = agora;
        desenharPrevia(Math.min(t, duracaoAtual));
      }
      if (t < duracaoAtual) raf = requestAnimationFrame(passo);
      else raf = 0;
    };
    raf = requestAnimationFrame(passo);
  }

  function selecionar(id) {
    atual = id;
    Musica.parar();
    const propria = musicaPropria(id);
    if (propria) Musica.prepararArquivo(propria);
    limparPendente();
    statusEl.textContent = '';
    atualizarControles();
    tocar(false);
  }

  function abrir(novosDados) {
    dados = novosDados || {};
    montarFolha();
    disponiveis = DEFINICOES.filter((def) => {
      if (def.id === 'resumo') return (dados.topArtistas || []).length > 0;
      if (def.id === 'fases') return (dados.fases || []).length >= 2;
      return itensDe(def.id).length > 0;
    });
    chipsCaixa.replaceChildren(
      ...disponiveis.map((def) =>
        el('button', {
          type: 'button',
          'data-cartao': def.id,
          'aria-pressed': 'false',
          onclick: () => selecionar(def.id),
        }, def.rotulo)
      )
    );
    fundo.hidden = false;
    folha.hidden = false;
    document.body.style.overflow = 'hidden';
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (!raf && !gravando) desenharPrevia(duracaoAtual); });
    }
    if (disponiveis.length) selecionar(disponiveis[0].id);
    else statusEl.textContent = 'Ainda não há dados suficientes para montar os cartões.';
  }

  function fechar() {
    if (gravando) return;
    pedidoAnimacao += 1;
    pararAnimacao();
    Musica.parar();
    if (fundo) fundo.hidden = true;
    if (folha) folha.hidden = true;
    document.body.style.overflow = '';
  }

  // ---------------- exportação ----------------
  function baixarBlob(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }

  function ehCelular() {
    if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') return navigator.userAgentData.mobile;
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  }

  function limparPendente() {
    pendente = null;
    if (btnVideo) btnVideo.querySelector('span').textContent = 'Compartilhar no Instagram';
    if (btnImagem) btnImagem.textContent = 'Compartilhar imagem';
  }

  async function compartilharArquivo(blob, nome, rotulo, aviso) {
    const tipo = blob.type || (nome.endsWith('.mp4') ? 'video/mp4' : nome.endsWith('.png') ? 'image/png' : 'video/webm');
    const arquivo = new File([blob], nome, { type: tipo });
    if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo] });
        limparPendente();
        statusEl.textContent = (aviso ? aviso + ' ' : '') + rotulo + ' pronto. Escolha o Instagram na folha que abriu e ele vai pro story.';
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') { statusEl.textContent = ''; return; }
        // O iPhone só abre a folha logo após um toque; como a gravação demora,
        // guardamos o arquivo pronto e o próximo toque abre a folha na hora.
        pendente = { blob, nome, rotulo };
        if (rotulo === 'Vídeo') btnVideo.querySelector('span').textContent = 'Abrir no Instagram';
        else btnImagem.textContent = 'Abrir imagem no Instagram';
        statusEl.textContent = (aviso ? aviso + ' ' : '') + rotulo + ' pronto. Toque em abrir e escolha o Instagram: ele vai direto pro story.';
        return;
      }
    }
    baixarBlob(blob, nome);
    if (ehCelular()) {
      statusEl.textContent = (aviso ? aviso + ' ' : '') + 'Arquivo salvo. Abrindo o Instagram: escolha o ' + rotulo.toLowerCase() + ' salvo na galeria para o story.';
      setTimeout(() => { window.location.href = 'instagram://story-camera'; }, 700);
    } else {
      statusEl.textContent = (aviso ? aviso + ' ' : '') + 'Arquivo salvo no computador. Envie para o celular e poste no story do Instagram.';
    }
  }

  function criarCanvasExportacao(escala) {
    const telaExport = document.createElement('canvas');
    telaExport.width = W * escala;
    telaExport.height = H * escala;
    const g = telaExport.getContext('2d');
    if (!g || telaExport.width !== W * escala || telaExport.height !== H * escala) return null;
    g.setTransform(escala, 0, 0, escala, 0, 0);
    g.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
    return { telaExport, g, escala };
  }

  function gerarPng(escala) {
    return new Promise((resolve) => {
      try {
        const exportacao = criarCanvasExportacao(escala);
        if (!exportacao) return resolve(null);
        desenhar(exportacao.g, atual, duracaoAtual);
        exportacao.telaExport.toBlob((blob) => resolve(blob && blob.size ? blob : null), 'image/png');
      } catch {
        resolve(null);
      }
    });
  }

  async function compartilharImagem() {
    if (!atual || gravando) return;
    if (pendente && pendente.rotulo === 'Imagem') return compartilharArquivo(pendente.blob, pendente.nome, pendente.rotulo);
    statusEl.textContent = 'Gerando a imagem em 4K…';
    await definirDuracaoDoCartao(atual);
    await prepararImagensDoCartao(atual);
    let blob = await gerarPng(EXPORT_W / W);
    let aviso = '';
    let sufixo = '-4k';
    if (!blob) {
      blob = await gerarPng(FALLBACK_W / W);
      aviso = 'Este aparelho não aguentou a imagem em 4K, então gerei em 1080x1920.';
      sufixo = '';
    }
    if (!blob) {
      statusEl.textContent = 'Não consegui gerar a imagem neste navegador.';
      return;
    }
    compartilharArquivo(blob, `eco-cartao-${atual}${sufixo}.png`, 'Imagem', aviso);
  }

  function tipoVideoSuportado(escala) {
    if (typeof MediaRecorder === 'undefined') return null;
    const candidatos = escala > 1
      ? [
          'video/mp4;codecs=avc1.640034,mp4a.40.2', // H.264 nível 5.2 (4K)
          'video/mp4;codecs=avc1.640033,mp4a.40.2', // H.264 nível 5.1 (4K)
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : [
          'video/mp4;codecs=avc1.640028,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];
    return candidatos.find((tipo) => {
      try { return MediaRecorder.isTypeSupported(tipo); } catch { return false; }
    }) || null;
  }

  function prepararGravacao(escala) {
    const mime = tipoVideoSuportado(escala);
    if (!mime) return null;
    if (escala > 1 && navigator.deviceMemory && navigator.deviceMemory <= 2) return null;
    const exportacao = criarCanvasExportacao(escala);
    if (!exportacao || typeof exportacao.telaExport.captureStream !== 'function') return null;
    try {
      // Teste rápido de memória/área: alguns aparelhos aceitam criar o canvas
      // 4K, mas falham ao desenhar ou capturar.
      exportacao.g.fillRect(0, 0, 2, 2);
      const streamVideo = exportacao.telaExport.captureStream(30);
      const faixas = [...streamVideo.getVideoTracks()];
      let destinoAudio = null;
      if (somLigado) {
        destinoAudio = Musica.criarDestinoStream();
        if (destinoAudio) faixas.push(...destinoAudio.stream.getAudioTracks());
      }
      const gravador = new MediaRecorder(new MediaStream(faixas), {
        mimeType: mime,
        videoBitsPerSecond: escala > 1 ? 32000000 : 16000000,
        audioBitsPerSecond: 192000,
      });
      return { ...exportacao, mime, gravador, destinoAudio };
    } catch {
      return null;
    }
  }

  async function compartilharVideo(forcar1080, avisoPrevio) {
    if (!atual || gravando) return;
    if (!forcar1080 && pendente && pendente.rotulo === 'Vídeo') {
      return compartilharArquivo(pendente.blob, pendente.nome, pendente.rotulo);
    }
    const cartao = atual;
    gravando = true;
    pedidoAnimacao += 1;
    pararAnimacao();
    Musica.parar();
    atualizarControles();
    statusEl.textContent = 'Preparando o vídeo…';
    await definirDuracaoDoCartao(cartao);
    await prepararImagensDoCartao(cartao);
    if (atual !== cartao) {
      gravando = false;
      atualizarControles();
      return;
    }

    let aviso = avisoPrevio || '';
    let gravacao = forcar1080 ? null : prepararGravacao(EXPORT_W / W);
    if (!gravacao) {
      if (!forcar1080) aviso = 'Este aparelho não aguentou gravar em 4K, então gerei em 1080x1920.';
      gravacao = prepararGravacao(FALLBACK_W / W);
    }
    if (!gravacao) {
      gravando = false;
      atualizarControles();
      statusEl.textContent = 'Este navegador não grava vídeo do cartão. Compartilhe a imagem, que sai igualzinha no quadro final.';
      return;
    }

    const { g, mime, gravador, destinoAudio, escala } = gravacao;
    const rotuloQualidade = escala > 1 ? '4K' : '1080x1920';
    const pedacos = [];
    let erroGravacao = null;
    gravador.ondataavailable = (e) => { if (e.data && e.data.size) pedacos.push(e.data); };
    gravador.onerror = (e) => { erroGravacao = e.error || new Error('gravacao'); };
    const terminou = new Promise((resolve) => { gravador.onstop = resolve; });

    desenhar(g, cartao, 0);
    desenharPrevia(0);
    statusEl.textContent = `Gerando vídeo em ${rotuloQualidade}… 0%`;
    gravador.start(1000);
    const comeco = performance.now();
    if (somLigado) {
      const propria = musicaPropria(cartao);
      let tocou = false;
      if (propria) tocou = await Musica.iniciarArquivo(propria, destinoAudio);
      if (!tocou) Musica.iniciar(climaAtual(), destinoAudio);
    }

    let quadros = 0;
    let ultimoStatus = 0;
    const resultado = await new Promise((resolve) => {
      const passo = (agora) => {
        const t = (agora - comeco) / 1000;
        quadros += 1;
        desenhar(g, cartao, Math.min(t, duracaoAtual));
        if (quadros % 3 === 0 || t >= duracaoAtual) desenharPrevia(Math.min(t, duracaoAtual));
        if (agora - ultimoStatus >= 200 || t >= duracaoAtual) {
          ultimoStatus = agora;
          const pct = Math.min(100, Math.round((t / duracaoAtual) * 100));
          const fase = t > DUR_BASE && duracaoAtual > DUR_BASE ? 'Cartão pronto · finalizando com a música' : `Gerando vídeo em ${rotuloQualidade}`;
          statusEl.textContent = `${fase}… ${pct}% · ${Math.min(Math.round(t), Math.round(duracaoAtual))}s de ${Math.round(duracaoAtual)}s`;
        }
        if (erroGravacao) return resolve('erro');
        // Se o 4K estiver engasgando de verdade, aborta cedo e refaz em
        // 1080x1920 em vez de entregar um vídeo travado depois de 59s.
        if (escala > 1 && t >= 4 && quadros / t < 10) return resolve('lento');
        if (t < duracaoAtual) requestAnimationFrame(passo);
        else resolve('ok');
      };
      requestAnimationFrame(passo);
    });

    Musica.parar();
    try { gravador.stop(); } catch { /* já parou */ }
    await terminou;
    gravando = false;
    atualizarControles();

    if (resultado === 'lento') {
      statusEl.textContent = 'O 4K ficou pesado neste aparelho; gerando em 1080x1920…';
      return compartilharVideo(true, 'Este aparelho não aguentou gravar em 4K, então gerei em 1080x1920.');
    }
    const extensao = mime.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(pedacos, { type: mime.split(';')[0] });
    if (resultado === 'erro' || !blob.size) {
      if (escala > 1) {
        statusEl.textContent = 'A gravação em 4K falhou neste aparelho; gerando em 1080x1920…';
        return compartilharVideo(true, 'Este aparelho não aguentou gravar em 4K, então gerei em 1080x1920.');
      }
      statusEl.textContent = 'A gravação saiu vazia neste navegador. Compartilhe a imagem, que sai igualzinha no quadro final.';
      return;
    }
    const sufixo = escala > 1 ? '-4k' : '';
    await compartilharArquivo(blob, `eco-cartao-${cartao}${sufixo}.${extensao}`, 'Vídeo', aviso);
  }

  window.EcoCartoes = { abrir, fechar };
})();
