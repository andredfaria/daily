# Organização do layout de Configurações

**Data:** 2026-12-16
**Status:** Concluído

## Contexto

A tela de Configurações separa os cards em duas pilhas de alturas diferentes. Em telas largas, isso deixa áreas vazias ao lado da coluna mais curta; em larguras intermediárias, os cards perdem espaço útil.

## Objetivo

Reorganizar os cards para preencher o espaço disponível em celulares, tablets e desktops, preservando todos os controles, ações e comportamentos existentes.

## Solução

- Manter uma coluna em telas menores e usar colunas equilibradas para as configurações principais a partir de `lg`.
- Colocar Atalho do iPhone e Dispositivos conectados em duas colunas iguais no desktop, empilhadas em telas menores.
- Organizar os comandos do WhatsApp em uma grade de duas colunas e completar o espaço com o link para o guia.
- Manter a saída como uma ação própria no fim da tela.

## Checklist

- [x] Reorganizar a composição responsiva sem remover funcionalidades.
- [x] Validar build, testes e formatação do diff.

## Arquivos

- `src/pages/Configuracoes.tsx` — reflow dos cards em colunas responsivas.
- `docs/stories/2026-12-16-configuracoes-layout-sem-lacunas.md` — registrar contexto, solução e validação.
