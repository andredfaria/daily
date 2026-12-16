# Organização visual para um único checklist

**Data:** 2026-12-16
**Status:** Concluído

## Contexto

A lista de checklists usa um grid que pode chegar a três colunas. Quando há apenas um checklist, o card fica estreito e isolado, com muito espaço vazio ao redor.

## Objetivo

Organizar melhor a tela quando existe somente um checklist, mantendo o layout atual para múltiplos checklists e a leitura em telas menores.

## Solução

- Em telas maiores, apresentar o card do checklist e o bloco “Progresso de Hoje” em duas colunas equilibradas.
- Em telas menores, manter os blocos empilhados.
- Preservar o grid atual para múltiplos checklists e durante a edição do formulário.

## Checklist

- [x] Identificar o layout atual e limitar a mudança ao cenário de um checklist.
- [x] Ajustar a composição responsiva do card e do progresso.
- [x] Validar build e testes existentes.

## Arquivos

- `src/pages/checklists/ChecklistsLista.tsx` — compor card e progresso em duas colunas para um único checklist.
- `docs/stories/2026-12-16-layout-checklist-unico.md` — registrar contexto, solução e validação.
