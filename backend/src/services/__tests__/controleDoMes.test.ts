import { detectarAssinaturas, chaveDaAssinatura, GastoParaAnalise } from '../assinaturas'
import { diaNoMes, mesesEntre, somarMeses, ultimoDiaDoMes } from '../datas'
import { progressoDaMeta } from '../economias'
import {
  chaveDoAviso, linhaCategoriaNoGasto, montarOrcamento, nivelDoOrcamento, textoAlertaCategorias,
} from '../orcamentoCategoria'
import { Receita, dataNoMes, deveSeparar, fimAntesDe, montarSaldo, receitasDoMes } from '../receitas'
import { calcularVariacao, passouDoLimite, textoVariacao } from '../variacaoConta'

describe('datas', () => {
  it('somam meses e recuam o dia que não existe', () => {
    expect([ultimoDiaDoMes('2026-02'), ultimoDiaDoMes('2028-02'), ultimoDiaDoMes('2026-12')])
      .toEqual(['2026-02-28', '2028-02-29', '2026-12-31'])
    expect([somarMeses('2026-11', 2), somarMeses('2026-01', -1)]).toEqual(['2027-01', '2025-12'])
    expect([diaNoMes('2026-04', 31), diaNoMes('2026-04', 5)]).toEqual(['2026-04-30', '2026-04-05'])
    expect([mesesEntre('2026-11', '2027-02'), mesesEntre('2026-05', '2026-03')]).toEqual([3, -2])
  })
})

describe('orçamento por categoria', () => {
  it('sobe de nível em 80% e em 100%, sem arredondar para cima', () => {
    const nivel = (gasto: number) => nivelDoOrcamento(montarOrcamento('lazer', 300, gasto))
    expect([nivel(239.99), nivel(240), nivel(299.99), nivel(300), nivel(450)]).toEqual([0, 80, 80, 100, 100])
    // 0,29 / 1 em ponto flutuante dá 28,999…
    expect(montarOrcamento('lazer', 100, 29).pct).toBe(29)
  })

  it('texto do alerta põe a mais apertada primeiro e diz quanto resta ou passou', () => {
    const texto = textoAlertaCategorias(
      [montarOrcamento('lazer', 200, 170), montarOrcamento('casa', 100, 130), montarOrcamento('outro', 50, 50)],
      (k) => k.toUpperCase(),
    )
    const linhas = texto.split('\n').slice(2)
    expect(linhas[0]).toMatch(/^🔴 \*CASA\*.*\(130%\), R\$.30,00 acima$/)
    expect(linhas[1]).toMatch(/^🔴 \*OUTRO\*.*limite atingido$/)
    expect(linhas[2]).toMatch(/^🟡 \*LAZER\*.*restam R\$.30,00$/)
  })

  it('linha do /gasto mostra o limite só para quem definiu um', () => {
    expect(linhaCategoriaNoGasto('Lazer', 80, null)).toMatch(/^Lazer no mês: R\$.80,00$/)
    expect(linhaCategoriaNoGasto('Lazer', 80, montarOrcamento('lazer', 200, 80))).toMatch(/80,00 de R\$.200,00 \(40%\)$/)
    expect(linhaCategoriaNoGasto('Lazer', 250, montarOrcamento('lazer', 200, 250))).toMatch(/^🔴.*50,00 acima do limite$/)
  })

  it('chave do aviso cabe em ref_key (60) com o id de uma categoria criada', () => {
    expect(chaveDoAviso('2026-12', 'x'.repeat(36), 100).length).toBeLessThanOrEqual(60)
  })
})

describe('receitas', () => {
  const salario: Receita = { id: 's', name: 'Salário', amount: 5000, kind: 'monthly', received_on: '2026-01-31', ended_on: null }
  const freela: Receita = { id: 'f', name: 'Freela', amount: 800, kind: 'once', received_on: '2026-04-10', ended_on: null }

  it('mensal se repete no mesmo dia, recuando quando o mês é curto', () => {
    expect(dataNoMes(salario, '2025-12')).toBeNull()
    expect([dataNoMes(salario, '2026-01'), dataNoMes(salario, '2026-04')]).toEqual(['2026-01-31', '2026-04-30'])
    const encerrada = { ...salario, ended_on: '2026-03-31' }
    expect([dataNoMes(encerrada, '2026-03'), dataNoMes(encerrada, '2026-04')]).toEqual(['2026-03-31', null])
  })

  it('avulsa vale só no mês dela, e a lista sai por dia', () => {
    expect(receitasDoMes([salario, freela], '2026-04').map((r) => r.data)).toEqual(['2026-04-10', '2026-04-30'])
    expect(receitasDoMes([salario, freela], '2026-05')).toHaveLength(1)
  })

  it('editar mensal em mês posterior separa o histórico', () => {
    expect([deveSeparar(salario, '2026-01'), deveSeparar(salario, '2026-02'), deveSeparar(freela, '2026-05')])
      .toEqual([false, true, false])
    expect(fimAntesDe('2026-03')).toBe('2026-02-28')
  })

  it('saldo desconta contas pagas, em aberto e gastos; o guardado fica de fora', () => {
    const s = montarSaldo({
      mes: '2026-04', hoje: '2026-04-15', receitas: [salario, freela],
      contas: { pago: 1200.5, aberto: 300 }, gastos: 999.99, guardado: 400,
    })
    expect(s.receitas).toMatchObject({ total: 5800, recebido: 800 })
    expect(s.contas).toEqual({ total: 1500.5, pago: 1200.5, aberto: 300 })
    expect([s.saldo, s.guardado]).toEqual([3299.51, 400])
  })
})

describe('meta de economia', () => {
  it('divide o que falta pelos meses até a data, arredondando para cima', () => {
    expect(progressoDaMeta(1000, '2027-02-10', 0, '2026-12-26')).toMatchObject({ mesesRestantes: 3, porMes: 333.34, pct: 0 })
    expect(progressoDaMeta(1000, '2026-12-31', 250, '2026-12-26')).toMatchObject({ mesesRestantes: 1, porMes: 750, pct: 25 })
  })

  it('concluída, atrasada e sem data não têm parcela', () => {
    expect(progressoDaMeta(1000, '2026-01-01', 1200, '2026-12-26')).toMatchObject({ concluida: true, atrasada: false, pct: 100, porMes: null })
    expect(progressoDaMeta(1000, '2026-01-01', 200, '2026-12-26')).toMatchObject({ concluida: false, atrasada: true, porMes: null })
    expect(progressoDaMeta(1000, null, 999.99, '2026-12-26')).toMatchObject({ pct: 99, falta: 0.01, porMes: null })
  })
})

describe('variação de valor da conta', () => {
  it('compara com a média dos 3 últimos pagamentos e exige ao menos 2', () => {
    expect(calcularVariacao(150, [100])).toBeNull()
    expect(calcularVariacao(150, [100, 100])).toEqual({ pct: 50, media: 100, base: 2 })
    // O quarto (500) é antigo demais para entrar.
    expect(calcularVariacao(90, [100, 110, 90, 500])).toEqual({ pct: -10, media: 100, base: 3 })
  })

  it('só avisa a partir do limiar, para cima ou para baixo, e null desliga', () => {
    const v = (pct: number) => ({ pct, media: 100, base: 3 })
    expect([passouDoLimite(v(19), 20), passouDoLimite(v(20), 20), passouDoLimite(v(-25), 20), passouDoLimite(v(90), null)])
      .toEqual([false, true, true, false])
    expect(textoVariacao(v(-25))).toMatch(/^📉 25% abaixo da média dos últimos 3 pagamentos/)
  })
})

describe('assinaturas', () => {
  const g = (descricao: string, valor: number, data: string, categoria = 'outro'): GastoParaAnalise => ({ descricao, valor, data, categoria })
  const hoje = '2026-12-26'

  it('junta grafias da mesma cobrança', () => {
    expect(chaveDaAssinatura('NETFLIX.COM 12/2026')).toBe(chaveDaAssinatura('Assinatura Netflix'))
    expect(chaveDaAssinatura('Plano')).toBe('plano')
  })

  it('mensal: três cobranças no mesmo ritmo, com o reajuste marcado', () => {
    const [a, ...resto] = detectarAssinaturas([
      g('Gympass', 99, '2026-10-05'), g('gympass', 99, '2026-11-05'), g('GYMPASS', 109.9, '2026-12-05'),
    ], [], hoje)
    expect(resto).toEqual([])
    expect(a).toMatchObject({ periodicidade: 'mensal', valor: 109.9, totalAnual: 1318.8, valorAnterior: 99, ultima: '2026-12-05' })
  })

  it('nome conhecido basta com duas cobranças; desconhecido não', () => {
    expect(detectarAssinaturas([g('Netflix', 55.9, '2026-11-10'), g('Netflix', 55.9, '2026-12-10')], [], hoje)).toHaveLength(1)
    expect(detectarAssinaturas([g('Padaria', 20, '2026-11-10'), g('Padaria', 20, '2026-12-10')], [], hoje)).toHaveLength(0)
  })

  it('valor que oscila, cobrança parada e compra frequente não são assinatura', () => {
    const oscila = [g('Energia', 100, '2026-10-05'), g('Energia', 180, '2026-11-05'), g('Energia', 130, '2026-12-05')]
    const parada = [g('Spotify', 21.9, '2026-05-05'), g('Spotify', 21.9, '2026-06-05'), g('Spotify', 21.9, '2026-07-05')]
    const mercado = ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22'].map((d) => g('Mercado', 200, d))
    expect(detectarAssinaturas([...oscila, ...parada, ...mercado], [], hoje)).toEqual([])
  })

  it('anual aparece com duas cobranças separadas por um ano', () => {
    const [a] = detectarAssinaturas([g('Amazon Prime', 119, '2025-08-02'), g('Amazon Prime', 139, '2026-08-01')], [], hoje)
    expect(a).toMatchObject({ periodicidade: 'anual', totalAnual: 139 })
  })

  it('conta cadastrada como assinatura entra uma vez só', () => {
    const lista = detectarAssinaturas(
      [g('Netflix', 55.9, '2026-11-10'), g('Netflix', 55.9, '2026-12-10')],
      [
        { nome: 'Netflix', valor: 55.9, recorrencia: 'monthly', categoria: 'assinaturas' },
        { nome: 'Domínio', valor: 40, recorrencia: 'annual', categoria: 'assinaturas' },
        { nome: 'Aluguel', valor: 1500, recorrencia: 'monthly', categoria: 'casa' },
      ], hoje)
    expect(lista.map((a) => [a.nome, a.origem, a.totalAnual])).toEqual([['Netflix', 'conta', 670.8], ['Domínio', 'conta', 40]])
  })
})
