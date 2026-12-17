# Organização do layout de Configurações

**Data:** 2026-12-16
**Status:** Concluído

## Contexto

A tela de Configurações separa os cards em duas pilhas de alturas diferentes. Em telas largas, isso deixa áreas vazias ao lado da coluna mais curta; em larguras intermediárias, os cards perdem espaço útil.

## Objetivo

Reorganizar os cards para preencher o espaço disponível em celulares, tablets e desktops, preservando todos os controles, ações e comportamentos existentes.

## Solução

- Manter uma coluna em telas menores e usar colunas equilibradas a partir de `lg`.
- Distribuir cada card separadamente em layout masonry, sem dividir um card entre colunas.
- Incluir Atalho do iPhone, dispositivos e saída no mesmo fluxo responsivo.

## Checklist

- [x] Reorganizar a composição responsiva sem remover funcionalidades.
- [x] Validar build, testes e formatação do diff.

## Arquivos

- `src/pages/Configuracoes.tsx` — reflow dos cards em colunas responsivas.
- `docs/stories/2026-12-16-configuracoes-layout-sem-lacunas.md` — registrar contexto, solução e validação.
