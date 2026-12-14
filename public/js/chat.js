/* Chat do ECO: conversa sobre a personalidade musical a partir dos dados
   já carregados (histórico completo ou últimos 12 meses). Sem IA externa:
   as respostas são montadas no navegador com os números reais do usuário. */
(function () {
  'use strict';
  const caixa = document.getElementById('chat-mensagens');
  if (!caixa) return;
  const { el, num } = window.F || { el: null, num: (n) => String(Math.round(n)) };
  let dados = window.EcoDados || null;
  let abriu = false;

  const PERGUNTAS = [
    'O que meu gosto diz de mim?',
    'Qual foi minha fase mais estranha?',
    'Me tira da bolha',
    'Qual meu gênero de verdade?',
  ];

  function bolha(quem, texto) {
    const d = document.createElement('div');
    d.className = 'chat-msg ' + quem;
    d.textContent = texto;
    caixa.append(d);
    d.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }

  function top(n) { return (dados.topArtistas || []).slice(0, n).map((a) => a.nome); }
  function lista(nomes) {
    if (nomes.length < 2) return nomes.join('');
    return nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1];
  }
  function generoTop() { return dados.generos && dados.generos[0] ? dados.generos[0].nome : null; }

  function tracoHorario() {
    const h = dados.horaFavorita;
    if (h == null) return null;
    if (h < 5) return 'coruja assumida: seu horário de pico é de madrugada, quando o mundo dorme e a playlist vira confissão';
    if (h < 9) return 'pessoa de manhã com trilha sonora: você acorda e já aperta o play';
    if (h < 18) return 'ouvinte de dia útil: a música é seu fundo de trabalho e de rua';
    return 'ouvinte da noite: é quando o dia acaba que seu gosto aparece de verdade';
  }

  function personalidade() {
    const t = top(3);
    const g = generoTop();
    const partes = [];
    partes.push(`Olhei seu histórico e já saquei: você é do time que gruda. ${t[0]} não é só seu artista nº 1 — é quase um endereço.`);
    if (t[1]) partes.push(`Logo atrás vêm ${lista(t.slice(1))}, o que me diz que você tem um núcleo duro de favoritos e gira em volta dele.`);
    if (g) partes.push(`Seu centro de gravidade é ${g}, mas com escapadas suficientes pra ninguém te chamar de previsível.`);
    const horario = tracoHorario();
    if (horario) partes.push(`E tem mais: você é ${horario}.`);
    if (dados.sequencia && dados.sequencia >= 30) partes.push(`Foram ${num(dados.sequencia)} dias seguidos com música na sua maior sequência. Isso não é hobby, é ritual.`);
    return partes.join(' ');
  }

  function faseEstranha() {
    if (dados.anos && dados.anos.length > 1) {
      const anos = [...dados.anos].sort((a, b) => a.ano - b.ano);
      const atual = new Set(top(5));
      let estranho = null;
      for (const a of anos) {
        const nome = a.top && a.top[0];
        if (nome && !atual.has(nome)) { estranho = { ano: a.ano, nome }; break; }
      }
      if (estranho) {
        return `Fácil: ${estranho.ano}. Naquele ano quem mandava era ${estranho.nome} — e hoje esse nome nem aparece no seu top atual. Foi uma fase, passou, e o ECO guardou a prova. Sem julgamento: todo mundo tem um ano assim.`;
      }
      return `Sua fase mais estranha? Sendo honesto: você é consistente demais pra isso. De ${anos[0].ano} até aqui, os mesmos nomes voltam — ${lista(top(3))}. Sua estranheza é a fidelidade.`;
    }
    if (dados.esquecidas && dados.esquecidas.length) {
      const e = dados.esquecidas[0];
      return `Olha suas esquecidas: "${e.nome}", de ${e.artista}, tocou ${num(e.plays)} vezes e depois sumiu. Essa foi uma fase sua que ficou pra trás — e ela diz muito sobre quem você era na época.`;
    }
    return 'Com o que tenho carregado agora, sua fase estranha ainda não apareceu. Carregue o histórico completo (Toda a vida) que eu vou ano a ano e te conto.';
  }

  function foraDaBolha() {
    const g = generoTop();
    const t = top(1)[0];
    const sugestoes = {
      rock: 'um álbum de MPB dos anos 70 ou um jazz instrumental pra desacelerar',
      pop: 'um indie brasileiro atual ou um soul antigo, pra sair do refrão perfeito',
      'hip hop': 'um samba de raiz ou um funk carioca clássico, pra trocar o flow de sotaque',
      rap: 'um samba de raiz ou um funk carioca clássico, pra trocar o flow de sotaque',
      mpb: 'um eletrônico melódico ou um rock alternativo gringo',
      funk: 'um pagode dos anos 90 ou um R&B lento, pra baixar o BPM sem perder o balanço',
      sertanejo: 'um folk acústico ou uma MPB de viola, primo distante do que você já ama',
      indie: 'um pop bem produzido e sem vergonha, ou um clássico do rock nacional',
      metal: 'um blues elétrico antigo — a raiz de tudo que você ouve',
      jazz: 'um soul/funk dos anos 70, pra soltar o corpo',
    };
    let dica = 'um gênero vizinho do seu, mas de outra década — a distância no tempo muda tudo';
    if (g) {
      const chave = Object.keys(sugestoes).find((k) => g.toLowerCase().includes(k));
      if (chave) dica = sugestoes[chave];
    }
    return `Sua bolha tem nome e sobrenome: ${t}${g ? ' e muito ' + g : ''}. Pra sair sem trauma, tenta ${dica}. Uma playlist de 10 músicas, sem pular nenhuma. Se odiar, volta pra cá que eu finjo que não sugeri nada.`;
  }

  function generoDeVerdade() {
    const g = generoTop();
    if (g && dados.generos.length > 1) {
      return `No papel, seu gênero é ${g}. Mas olhando o conjunto — ${lista(dados.generos.slice(0, 3).map((x) => x.nome))} — seu gênero de verdade é "o que combina com o momento". Você não ouve um estilo, ouve uma função: focar, sentir, comemorar. O rótulo é só a desculpa.`;
    }
    if (g) return `Seu gênero de verdade é ${g}, sem muita discussão: é o que domina seus artistas mais ouvidos. Mas o jeito que você volta sempre pra ${top(1)[0]} mostra que, no fundo, seu gênero é apego.`;
    return `Sem os gêneros dos seus artistas nesta fonte de dados, vou pelo comportamento: quem ouve ${lista(top(3))} no topo não tem um gênero, tem um elenco fixo. Conecte o Spotify no painel de 12 meses que eu te dou o rótulo oficial.`;
  }

  function responder(pergunta) {
    if (!dados) {
      return 'Ainda não tenho seus dados aqui. Conecte o Spotify no painel de 12 meses, carregue seu histórico completo ou veja a demonstração — aí eu te conto quem você é musicalmente, sem inventar nada.';
    }
    const p = pergunta.toLowerCase();
    if (p.includes('bolha')) return foraDaBolha();
    if (p.includes('fase') || p.includes('estranha')) return faseEstranha();
    if (p.includes('gênero') || p.includes('genero')) return generoDeVerdade();
    if (p.includes('diz de mim') || p.includes('personalidade') || p.includes('quem sou')) return personalidade();
    if (p.includes('esquecida')) {
      return dados.esquecidas && dados.esquecidas.length
        ? `Sua maior esquecida é "${dados.esquecidas[0].nome}", de ${dados.esquecidas[0].artista}: ${num(dados.esquecidas[0].plays)} reproduções e depois silêncio. Dá o play nela hoje e vê o que volta.`
        : 'Nenhuma esquecida por aqui — você mantém suas favoritas vivas.';
    }
    if (p.includes('artista') || p.includes('favorito')) {
      return `Seu pódio atual: ${lista(top(3))}. ${top(1)[0]} lidera com folga de quem virou trilha da sua vida.`;
    }
    if (p.includes('hora') || p.includes('quando')) {
      const h = tracoHorario();
      return h ? `Você é ${h}.` : 'Carregue o histórico completo que eu descubro seu horário de pico.';
    }
    return `Boa pergunta. Com o que tenho de você — ${lista(top(3))} no topo${generoTop() ? ' e muito ' + generoTop() : ''} — eu responderia melhor uma destas: ${PERGUNTAS.join(' · ')}`;
  }

  function abrir() {
    if (abriu) return;
    abriu = true;
    if (dados) {
      bolha('eco', 'Oi, eu sou o ECO. ' + personalidade());
      bolha('eco', 'Quer que eu aprofunde? Toca numa pergunta aqui embaixo ou escreve a sua.');
    } else {
      bolha('eco', 'Oi, eu sou o ECO. Ainda não tenho seus dados carregados: conecte o Spotify, carregue seu histórico completo ou veja a demonstração. Aí eu te conto sua personalidade musical de verdade, sem inventar números.');
    }
  }

  const caixaPerguntas = document.getElementById('chat-perguntas');
  if (caixaPerguntas) {
    for (const q of PERGUNTAS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = q;
      b.addEventListener('click', () => { bolha('eu', q); setTimeout(() => bolha('eco', responder(q)), 350); });
      caixaPerguntas.append(b);
    }
  }
  const form = document.getElementById('chat-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const campo = document.getElementById('chat-campo');
      const texto = campo.value.trim();
      if (!texto) return;
      campo.value = '';
      bolha('eu', texto);
      setTimeout(() => bolha('eco', responder(texto)), 350);
    });
  }

  document.addEventListener('eco:dados', (e) => {
    const novo = e.detail;
    const tinha = Boolean(dados);
    dados = novo;
    if (abriu && !tinha && dados) bolha('eco', 'Agora sim, dados carregados. ' + personalidade());
  });
  document.addEventListener('eco:aba', (e) => { if (e.detail === 'chat') abrir(); });
  if ((location.hash || '') === '#chat') abrir();
  window.EcoChat = { abrir, responder: (q) => responder(q) };
})();
