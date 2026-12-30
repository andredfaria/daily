# Compras e vendas, proventos, renda fixa, meta de alocação e imposto

**Data:** 2026-12-26
**Status:** Concluída

## Contexto

A carteira guardava só quantidade e preço médio de ações, FIIs e cripto. O roadmap pedia proventos com rentabilidade total, renda fixa, rebalanceamento por alocação-alvo e relatório de IR.

## Objetivo

Mostrar o patrimônio inteiro, o retorno de verdade e o que a declaração de imposto precisa, a partir do que a pessoa anota.

## Solução

- **Operações** (`asset_operations`): "Comprar ou vender" no card do ativo. Quantidade e preço médio passam a sair do histórico; corrigir uma compra antiga refaz tudo o que veio depois.
- **Proventos** (`asset_dividends`): dividendo, JCP e rendimento por ativo, com o ano mês a mês. Entram no retorno total.
- **Renda fixa** (`fixed_incomes`): CDB, LCI/LCA, Tesouro, CRI/CRA e debênture, em % do CDI, Selic +, IPCA + ou prefixado. Mostra bruto, IR, IOF e líquido de hoje; resgate total ou parcial. As séries vêm do Banco Central e ficam em `index_rates`.
- **Meta de alocação** (`allocation_targets`): percentual por classe e sugestão de como dividir o próximo aporte, sem vender nada.
- **Imposto**: vendas mês a mês com isenção e prejuízo a abater, bens em 31/12 pelo custo, proventos e renda fixa, na tela e em CSV.

## Decisões

- Proventos são digitados: o plano gratuito da brapi não traz dividendos.
- O valor do provento é o líquido que caiu na conta. O JCP já vem com 17,5% retidos (LC 224/2025).
- Quem já tinha ativos ganhou uma "posição informada" na data do cadastro, uma por ativo. Editar quantidade ou preço no cadastro cria ou corrige essa posição.
- Remover um ativo mantém as vendas e os proventos no relatório, a menos que se marque o contrário.
- O relatório é uma estimativa e não sugere código de ficha da Receita: as fontes consultadas divergem. Não desconta o "dedo-duro" de até 0,005% e não separa ETF e BDR cadastrados como ação, que não têm a isenção de R$ 20 mil.
- O Tesouro aparece pela taxa contratada, não pelo preço de mercado do dia.
- Mês de IPCA ainda não divulgado repete o último. Banco Central fora do ar: vale o que já está guardado e, sem nada, o valor aplicado, com aviso.
- O comparativo com CDI e IBOV continua só com ações, FIIs e cripto.

## Checklist

- [x] Migration `049_investimentos`, com preenchimento da posição inicial
- [x] Preço médio, day trade, IR e IOF com testes
- [x] Isolamento entre usuários nos testes de integração
- [x] `/carteira`, Home e análise com renda fixa
- [x] Telas conferidas a 375px e no desktop

## Arquivos

- `backend/src/services/{operacoes,operacoesStore,rendaFixa,rendaFixaStore,indices,relatorioIr,relatorioIrStore}.ts`
- `backend/src/routes/{investimentos,assets}.ts`
- `src/pages/ativos/`, `src/components/ativos/`, `src/utils/{rebalanceamento,rendaFixa,assetAnalytics}.ts`
