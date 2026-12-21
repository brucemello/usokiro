/**
 * Novas Apurações – Uso KIRO (TIMES)
 * ------------------------------------------------------------------
 * Planilha com uma aba por mês (Setembro, Outubro, Novembro...), colunas:
 *   Nome | E-mail | Coordenador | Plano Kiro | Total do plano Kiro |
 *   Total de créditos utilizados | % do plano utilizado
 *
 * O que este script faz:
 *  1. Importa o relatório do Looker Studio "KIRO (AI Credit)" (CSV exportado
 *     da tabela "Consumo por usuário" ou "Consumo por usuário – por dia")
 *     para a aba do mês correspondente, sem duplicar.
 *  2. Painel com KPIs, ranking e a lista de quem ficou abaixo da referência
 *     de uso (padrão: 600 créditos no mês).
 *  3. Envia (ou deixa como rascunho) uma mensagem de avaliação para quem ficou
 *     abaixo da referência, incentivando a aumentar o uso dentro das
 *     possibilidades de cada um. Cada pessoa recebe no máximo uma por mês.
 */

const CFG = {
  LIMITE_PADRAO: 600,
  COORDENADOR_PADRAO: 'BRUCE EGNOR MAGALHAES DE MELLO',
  ASSINATURA: 'Abraço,\nBruce',
  DIAS_UTEIS_MES: 21,
  RELATORIO_URL: 'https://datastudio.google.com/reporting/b43da3d9-c03f-4a9e-a5f5-f2b402b35720/page/p_3izbp2xq4d',
  LINK_TREINAMENTOS: 'https://tdn.totvs.com/display/EC/Kiro#001-1919017274',
  LINK_AWS: 'https://catalog.us-east-1.prod.workshops.aws/workshops/c485498c-eb35-4d8f-9412-26f9717ad365/pt-BR',
  ABA_LOG: 'Log_Incentivos'
};

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const CABECALHO = ['Nome', 'E-mail', 'Coordenador', 'Plano Kiro', 'Total do plano Kiro',
  'Total de créditos utilizados', '% do plano utilizado'];

/* ============================ MENU ============================ */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Ações KPI')
    .addItem('Painel de uso e incentivos', 'abrirPainel')
    .addItem('Importar relatório do Looker (CSV)', 'abrirImportacao')
    .addSeparator()
    .addItem('Abrir relatório oficial', 'abrirRelatorioOficial')
    .addToUi();
}

function abrirPainel() {
  const html = HtmlService.createHtmlOutputFromFile('Painel').setWidth(1100).setHeight(760);
  SpreadsheetApp.getUi().showModalDialog(html, 'Kiro – uso do time e incentivos');
}

function abrirImportacao() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('Importar').setTitle('Importar relatório Kiro'));
}

function abrirRelatorioOficial() {
  const html = HtmlService.createHtmlOutput(
    '<script>window.open(' + JSON.stringify(CFG.RELATORIO_URL) + ');google.script.host.close();</script>');
  SpreadsheetApp.getUi().showModalDialog(html, 'Abrindo relatório…');
}

/* ========================== IMPORTAÇÃO ========================== */

/**
 * Importa o CSV exportado do Looker Studio.
 * @param {string} texto  conteúdo do CSV
 * @param {string} mesForcado  nome da aba (ex.: "Novembro"); vazio = usa a coluna MÊS do arquivo
 * @return {string} resumo
 */
function importarRelatorio(texto, mesForcado) {
  const registros = interpretarCsv_(texto);
  let mes = mesForcado;
  if (!mes) {
    const nums = registros.map(r => r.mes).filter(Boolean);
    if (!nums.length) throw new Error('O arquivo não tem a coluna MÊS. Escolha o mês na lista antes de importar.');
    const freq = {};
    nums.forEach(n => { freq[n] = (freq[n] || 0) + 1; });
    const n = Number(Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0]);
    mes = MESES[n - 1];
  }
  return gravarMes_(mes, registros);
}

/** Converte o CSV (resumo por usuário ou detalhe por dia) em uma linha por e-mail. */
function interpretarCsv_(texto) {
  if (!texto || !String(texto).trim()) throw new Error('Nenhum conteúdo recebido.');
  const limpo = String(texto).replace(/^\uFEFF/, '');
  let linhas = Utilities.parseCsv(limpo);
  if (linhas.length && linhas[0].length === 1 && limpo.indexOf(';') >= 0) linhas = Utilities.parseCsv(limpo, ';');
  if (linhas.length < 2) throw new Error('O arquivo precisa ter cabeçalho e ao menos uma linha.');

  const cab = linhas[0].map(normalizar_);
  const col = nomes => { for (const n of nomes) { const i = cab.indexOf(n); if (i >= 0) return i; } return -1; };
  const iEmail = col(['EMAIL', 'E_MAIL']);
  const iCred = col(['IA_CREDITS', 'TOTAL_DE_CREDITOS_UTILIZADOS', 'CREDITOS']);
  const iNome = col(['USUARIO', 'NOME']);
  const iCoord = col(['COORDENADOR']);
  const iSeat = col(['SEAT', 'PLANO_KIRO', 'PLANO']);
  const iCota = col(['CREDI_DISP', 'CREDITOS_DISPONIVEIS', 'TOTAL_DO_PLANO_KIRO']);
  const iMes = col(['MES', 'MONTH']);
  if (iEmail < 0 || iCred < 0) {
    throw new Error('Não reconheci as colunas. Preciso de EMAIL e IA CREDITS. Cabeçalho lido: ' + linhas[0].join(', '));
  }

  const porEmail = new Map();
  for (let r = 1; r < linhas.length; r++) {
    const l = linhas[r];
    if (!l || l.every(c => String(c).trim() === '')) continue;
    const primeira = normalizar_(l[0]);
    if (primeira.indexOf('GRAND_TOTAL') === 0 || primeira.indexOf('TOTAL_GERAL') === 0) continue;
    const email = String(l[iEmail] || '').trim().toLowerCase();
    if (email.indexOf('@') < 0) continue;
    const atual = porEmail.get(email) || { email: email, creditos: 0, nome: '', coordenador: '', plano: '', cota: 0, mes: 0 };
    atual.creditos += numero_(l[iCred]); // por dia: soma; resumo: uma linha só
    if (iNome >= 0 && l[iNome]) atual.nome = String(l[iNome]).trim();
    if (iCoord >= 0 && l[iCoord]) atual.coordenador = String(l[iCoord]).trim();
    if (iSeat >= 0 && l[iSeat]) atual.plano = String(l[iSeat]).trim().toUpperCase();
    if (iCota >= 0 && l[iCota]) atual.cota = numero_(l[iCota]);
    if (iMes >= 0 && l[iMes]) atual.mes = parseInt(numero_(l[iMes]), 10) || 0;
    porEmail.set(email, atual);
  }
  if (!porEmail.size) throw new Error('Nenhuma linha válida encontrada.');
  return [...porEmail.values()];
}

/** Grava (mescla) os registros na aba do mês. */
function gravarMes_(mes, registros) {
  if (MESES.indexOf(mes) < 0) throw new Error('Mês inválido: ' + mes);
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(mes);
  const criada = !sh;
  if (!sh) sh = criarAbaMes_(ss, mes);

  const existentes = lerAbaMes_(sh);
  const cadastro = cadastroGeral_(ss); // nomes/coordenador de outras abas
  const porEmail = new Map(existentes.map(p => [p.email, p]));
  const porNome = new Map(existentes.filter(p => p.nome).map(p => [p.nome.toUpperCase(), p]));

  let novos = 0, atualizados = 0;
  const avisos = [];
  registros.forEach(r => {
    let p = porEmail.get(r.email);
    if (!p && r.nome && porNome.has(r.nome.toUpperCase())) {
      p = porNome.get(r.nome.toUpperCase());
      avisos.push(`${p.nome}: e-mail atualizado de ${p.email} para ${r.email}`);
      porEmail.delete(p.email);
      p.email = r.email;
    }
    const base = cadastro.get(r.email) || {};
    if (!p) { p = { email: r.email }; novos++; } else { atualizados++; }
    p.nome = r.nome || p.nome || base.nome || nomeDoEmail_(r.email);
    p.coordenador = r.coordenador || p.coordenador || base.coordenador || CFG.COORDENADOR_PADRAO;
    p.plano = r.plano || p.plano || base.plano || 'PRO';
    p.cota = r.cota || p.cota || (p.plano === 'PRO_PLUS' ? 2000 : 1000);
    p.creditos = Math.round(r.creditos * 100) / 100;
    porEmail.set(p.email, p);
  });

  const linhas = [...porEmail.values()]
    .sort((a, b) => b.creditos - a.creditos)
    .map(p => [p.nome, p.email, p.coordenador, p.plano, p.cota, p.creditos, p.cota ? p.creditos / p.cota : 0]);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, CABECALHO.length).clearContent();
  if (linhas.length) {
    sh.getRange(2, 1, linhas.length, CABECALHO.length).setValues(linhas);
    sh.getRange(2, 5, linhas.length, 1).setNumberFormat('#,##0');
    sh.getRange(2, 6, linhas.length, 1).setNumberFormat('#,##0.00');
    sh.getRange(2, 7, linhas.length, 1).setNumberFormat('0.0%');
  }
  return `${mes}${criada ? ' (aba criada)' : ''}: ${novos} analista(s) novo(s), ${atualizados} atualizado(s).` +
    (avisos.length ? ' Avisos: ' + avisos.join('; ') + '.' : '');
}

function criarAbaMes_(ss, mes) {
  const idx = MESES.indexOf(mes);
  // posiciona depois da última aba de mês anterior
  let pos = ss.getSheets().length;
  ss.getSheets().forEach((s, i) => { const k = MESES.indexOf(s.getName()); if (k >= 0 && k < idx) pos = i + 1; });
  const sh = ss.insertSheet(mes, pos);
  sh.getRange(1, 1, 1, CABECALHO.length).setValues([CABECALHO]).setFontWeight('bold').setBackground('#b7e1cd');
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, CABECALHO.length).createFilter();
  return sh;
}

/* ============================ LEITURA ============================ */

function lerAbaMes_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, CABECALHO.length).getValues()
    .filter(r => String(r[1]).indexOf('@') >= 0)
    .map(r => ({
      nome: String(r[0]).trim(),
      email: String(r[1]).trim().toLowerCase(),
      coordenador: String(r[2]).trim(),
      plano: String(r[3]).trim().toUpperCase() || 'PRO',
      cota: numero_(r[4]) || 1000,
      creditos: numero_(r[5])
    }));
}

function cadastroGeral_(ss) {
  const m = new Map();
  ss.getSheets().filter(s => MESES.indexOf(s.getName()) >= 0).forEach(s => {
    lerAbaMes_(s).forEach(p => { if (!m.has(p.email)) m.set(p.email, p); });
  });
  return m;
}

/** Abas de mês existentes, na ordem do calendário. */
function listarMeses() {
  return SpreadsheetApp.getActive().getSheets().map(s => s.getName())
    .filter(n => MESES.indexOf(n) >= 0)
    .sort((a, b) => MESES.indexOf(a) - MESES.indexOf(b));
}

/** Dados do painel para um mês. */
function getDadosMes(mes, limite) {
  limite = Number(limite) || CFG.LIMITE_PADRAO;
  const ss = SpreadsheetApp.getActive();
  const meses = listarMeses();
  if (!mes) mes = meses[meses.length - 1];
  const pessoas = lerAbaMes_(ss.getSheetByName(mes));
  const idx = meses.indexOf(mes);
  const anterior = idx > 0 ? lerAbaMes_(ss.getSheetByName(meses[idx - 1])) : [];
  const enviados = enviadosNoMes_(mes);
  return calcularPainel_(mes, pessoas, anterior, limite, enviados, meses);
}

/** Lógica pura (testável fora do Apps Script). */
function calcularPainel_(mes, pessoas, anterior, limite, enviados, meses) {
  const antPorEmail = new Map(anterior.map(p => [p.email, p.creditos]));
  const lista = pessoas.map(p => {
    const ant = antPorEmail.has(p.email) ? antPorEmail.get(p.email) : null;
    return Object.assign({}, p, {
      percentual: p.cota ? p.creditos / p.cota : 0,
      anterior: ant,
      variacao: ant ? (p.creditos - ant) / ant : null,
      abaixo: p.creditos < limite,
      faixa: faixaUso_(p.creditos, limite),
      ja_enviado: enviados.indexOf(p.email) >= 0
    });
  }).sort((a, b) => b.creditos - a.creditos);
  const total = lista.reduce((s, p) => s + p.creditos, 0);
  const cota = lista.reduce((s, p) => s + p.cota, 0);
  return {
    mes: mes, meses: meses || [], limite: limite, pessoas: lista,
    kpis: {
      analistas: lista.length,
      total: total,
      cota: cota,
      uso: cota ? total / cota : 0,
      media: lista.length ? total / lista.length : 0,
      abaixo: lista.filter(p => p.abaixo).length,
      top: lista.length ? lista[0].nome : ''
    }
  };
}

function faixaUso_(creditos, limite) {
  if (creditos >= limite) return 'Na referência';
  if (creditos >= limite * 0.7) return 'Perto da referência';
  if (creditos >= limite * 0.4) return 'Uso moderado';
  if (creditos >= limite * 0.1) return 'Uso leve';
  return 'Uso inicial';
}

/* ======================== INCENTIVOS ======================== */

/** Pré-visualização da mensagem de uma pessoa (para o painel). */
function previsualizar(mes, email, limite) {
  const d = getDadosMes(mes, limite);
  const p = d.pessoas.find(x => x.email === email);
  if (!p) throw new Error('Analista não encontrado em ' + mes);
  return montarMensagem_(p, mes, d.limite);
}

/**
 * Gera as mensagens de avaliação.
 * @param {string} mes
 * @param {string[]} emails  destinatários escolhidos no painel
 * @param {string} modo  'TESTE' (tudo para o e-mail de teste), 'RASCUNHO' ou 'ENVIAR'
 * @param {number} limite
 * @param {string} emailTeste  para o modo TESTE; vazio = seu próprio e-mail
 */
function processarIncentivos(mes, emails, modo, limite, emailTeste) {
  modo = String(modo || 'RASCUNHO').toUpperCase();
  const d = getDadosMes(mes, limite);
  const alvo = d.pessoas.filter(p => emails.indexOf(p.email) >= 0 && p.abaixo);
  if (!alvo.length) return 'Ninguém selecionado abaixo da referência.';
  const eu = Session.getActiveUser().getEmail();
  const teste = String(emailTeste || '').trim() || eu;
  const log = abaLog_();
  const feitos = [], pulados = [];
  alvo.forEach(p => {
    if (modo !== 'TESTE' && p.ja_enviado) { pulados.push(primeiroNome_(p.nome)); return; }
    const m = montarMensagem_(p, mes, d.limite);
    if (modo === 'TESTE') {
      GmailApp.sendEmail(teste, '[TESTE → ' + p.email + '] ' + m.assunto, m.texto, { htmlBody: m.html });
    } else if (modo === 'ENVIAR') {
      GmailApp.sendEmail(p.email, m.assunto, m.texto, { htmlBody: m.html });
    } else {
      GmailApp.createDraft(p.email, m.assunto, m.texto, { htmlBody: m.html });
    }
    if (modo !== 'TESTE') {
      log.appendRow([new Date(), mes, p.email, p.nome, p.creditos, d.limite, modo === 'ENVIAR' ? 'ENVIADO' : 'RASCUNHO']);
    }
    feitos.push(primeiroNome_(p.nome));
  });
  const verbo = modo === 'TESTE' ? `Testes enviados para ${teste}` : modo === 'ENVIAR' ? 'E-mails enviados' : 'Rascunhos criados no Gmail';
  return `${verbo}: ${feitos.join(', ') || 'nenhum'}.` + (pulados.length ? ` Já receberam neste mês: ${pulados.join(', ')}.` : '');
}

function montarMensagem_(p, mes, limite) {
  const nf = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  const pc = n => (n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const nome = primeiroNome_(p.nome);
  const falta = Math.max(0, Math.ceil(limite - p.creditos));
  const porDia = Math.ceil(limite / CFG.DIAS_UTEIS_MES);
  const proximo = MESES[(MESES.indexOf(mes) + 1) % 12];

  let avaliacao;
  if (p.faixa === 'Perto da referência') {
    avaliacao = `Você ficou perto da nossa referência de ${nf(limite)} créditos — faltaram cerca de ${nf(falta)}. Com um pequeno ajuste na rotina já dá para chegar lá.`;
  } else if (p.faixa === 'Uso moderado') {
    avaliacao = `Você já tem o Kiro na rotina, e a meta agora é chegar à nossa referência de ${nf(limite)} créditos — faltaram cerca de ${nf(falta)}. Usar em mais algumas tarefas da semana já faz essa diferença.`;
  } else if (p.faixa === 'Uso leve') {
    avaliacao = `É um uso leve em relação à nossa referência de ${nf(limite)} créditos por mês, e há bastante espaço para aproveitar mais a ferramenta.`;
  } else {
    avaliacao = `Seu uso ainda está no começo em relação à nossa referência de ${nf(limite)} créditos por mês. Quero entender como posso te ajudar a incorporar o Kiro no dia a dia.`;
  }
  let evolucao = '';
  if (p.anterior != null && p.anterior > 0) {
    const v = (p.creditos - p.anterior) / p.anterior;
    evolucao = v >= 0.05
      ? ` Comparado ao mês anterior (${nf(p.anterior)} créditos), seu uso cresceu ${pc(v)} — ótimo sinal!`
      : v <= -0.05 ? ` No mês anterior foram ${nf(p.anterior)} créditos.` : '';
  }

  const paragrafos = [
    `Oi, ${nome}! Tudo bem?`,
    `Fiz a avaliação de uso do Kiro de <b>${mes}</b>: você utilizou <b>${nf(p.creditos)} créditos</b>, ${pc(p.percentual)} da sua cota de ${nf(p.cota)}.${evolucao}`,
    avaliacao,
    `Sei que cada um tem sua demanda e nem todo dia cabe um uso maior — a ideia é aumentar <b>dentro das suas possibilidades</b>. Como referência, cerca de <b>${nf(porDia)} créditos por dia útil</b> já levam aos ${nf(limite)} no mês. O uso ajuda o time a colaborar com o desenvolvimento e com os testes, e gera aprendizado para todos.`,
    'Algumas ideias para ' + proximo + ': gerar ou revisar testes, analisar e refatorar código, documentar rotinas, investigar um chamado ou prototipar uma solução que está na sua fila.',
    `Se algo estiver dificultando (acesso, tempo, dúvida sobre como usar), me conta que a gente resolve junto. Materiais: <a href="${CFG.LINK_TREINAMENTOS}">treinamentos e eventos</a> e o <a href="${CFG.LINK_AWS}">treinamento oficial da AWS</a>.`
  ];
  const assunto = `Kiro: sua avaliação de uso em ${mes}`;
  const html = '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#202124">' +
    paragrafos.map(t => `<p>${t}</p>`).join('') + `<p>${CFG.ASSINATURA.replace(/\n/g, '<br>')}</p></div>`;
  const texto = paragrafos.map(t => t.replace(/<a href="([^"]+)">([^<]+)<\/a>/g, '$2 ($1)').replace(/<[^>]+>/g, ''))
    .join('\n\n') + '\n\n' + CFG.ASSINATURA;
  return { assunto: assunto, html: html, texto: texto, para: p.email };
}

function abaLog_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(CFG.ABA_LOG);
  if (!sh) {
    sh = ss.insertSheet(CFG.ABA_LOG);
    sh.getRange(1, 1, 1, 7).setValues([['Data', 'Mês', 'E-mail', 'Nome', 'Créditos', 'Referência', 'Ação']]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function enviadosNoMes_(mes) {
  const sh = SpreadsheetApp.getActive().getSheetByName(CFG.ABA_LOG);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 2, sh.getLastRow() - 1, 2).getValues()
    .filter(r => r[0] === mes).map(r => String(r[1]).toLowerCase());
}

/* ============================ UTIL ============================ */

function normalizar_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
}

/** Aceita 1,839 | 1.839 | 1.007,06 | 713,8 | 8.66 | 42,6% */
function numero_(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).trim().replace(/[%\s]/g, '');
  if (!s) return 0;
  const temV = s.indexOf(',') >= 0, temP = s.indexOf('.') >= 0;
  if (temV && temP) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (temV) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (temP && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

function primeiroNome_(nome) {
  const p = String(nome || '').trim().split(/\s+/)[0] || '';
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}

function nomeDoEmail_(email) {
  return String(email).split('@')[0].split('.').map(s => s.toUpperCase()).join(' ');
}
