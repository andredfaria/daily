# Estado do ícone de conexão na Home

**Data:** 2026-12-16
**Status:** Concluído

## Contexto

O indicador da Home tratava `connected === null` como desconectado, exibindo ícone vermelho enquanto o status ainda estava sendo carregado.

## Objetivo

Mostrar um estado visual de carregamento durante a verificação e reservar o ícone vermelho para uma desconexão confirmada.

## Solução

- Ao iniciar a carga/atualização, limpar o status conhecido para o estado pendente.
- Exibir um ícone neutro animado enquanto a conexão está sendo verificada.
- Manter o ícone Wi-Fi verde para conectado e vermelho para desconectado.

## Checklist

- [x] Ajustar o estado visual do ícone sem alterar os rótulos existentes.
- [x] Validar build, testes e formatação.

## Arquivos

- `src/pages/Home.tsx` — atualizar o ícone conforme o estado pendente/conectado/desconectado.
- `docs/stories/2026-12-16-home-status-icone-conexao.md` — registrar contexto, solução e validação.
