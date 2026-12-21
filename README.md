# usokiro – Uso do Kiro (Novas Apurações)

Apps Script da planilha **Novas Apurações Uso KIRO – TIMES**.

## O que faz
- **Importa** o relatório do Looker Studio *KIRO (AI Credit)* para a aba do mês (Setembro, Outubro, Novembro…), criando a aba se precisar e atualizando quem já está lá, sem duplicar.
- **Painel** (menu *Ações KPI > Painel de uso e incentivos*): KPIs, ranking com variação contra o mês anterior e a lista de quem ficou **abaixo da referência** (padrão 600 créditos/mês).
- **Mensagem de avaliação** para quem ficou abaixo da referência, com tom de incentivo para aumentar o uso dentro das possibilidades de cada um. Modos: *Enviar teste* (tudo para você), *Criar rascunhos* ou *Enviar e-mails*. Cada pessoa recebe no máximo uma por mês (controle na aba `Log_Incentivos`).

## Como importar
1. No relatório, filtre o mês e a coordenação.
2. Na tabela **Consumo por usuário** (ou **Consumo por usuário – por dia**), use **⋮ > Exportar > CSV**.
3. Na planilha: **Ações KPI > Importar relatório do Looker (CSV)**.

## Estrutura
```
src/Code.gs          lógica (importação, painel, incentivos)
src/Painel.html      painel com KPIs, ranking e envio
src/Importar.html    barra lateral de importação
src/appsscript.json  manifesto
.github/workflows/deploy.yml   deploy automático com clasp a cada push na main
```

## Deploy
Push na `main` roda o workflow, que faz `clasp push --force` no projeto `SCRIPT_ID` e atualiza a implantação `DEPLOYMENT_ID`.
Secrets: `CLASPRC_JSON`, `SCRIPT_ID`, `DEPLOYMENT_ID`.

> `clasp push --force` substitui **todos** os arquivos do projeto Apps Script pelo conteúdo de `src/`.

## Ajustes
Constantes no topo de `src/Code.gs` (`CFG`): referência padrão, coordenador, assinatura, links.
