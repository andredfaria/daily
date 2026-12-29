import { ErroExtrato, lerData, lerExtrato, lerTabela, lerValor } from '../extrato'
import { chaveDaDescricao, limparDescricao, montarPrevia, refDoLancamento, type Conhecidos } from '../importacaoExtrato'

const HOJE = '2026-12-26'

const OFX_CONTA = `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0260<ACCTID>1234567-8<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261201<DTEND>20261226
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261203120000[-3:BRT]
<TRNAMT>-145.90
<FITID>abc-1
<MEMO>Compra no débito - MERCADO EXTRA &amp; CIA
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261205000000[-3:BRT]
<TRNAMT>6800.00
<FITID>abc-2
<MEMO>Transferência recebida pelo Pix - EMPRESA LTDA - 12.345.678/0001-00 - BANCO X
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`

describe('lerValor', () => {
  it.each([
    ['1.234,56', 1234.56], ['1,234.56', 1234.56], ['-45.90', -45.9], ['R$ 45,90', 45.9], ['(45,90)', -45.9],
    ['45,90-', -45.9], ['45,90 D', -45.9], ['45,90 C', 45.9], ['1.234', 1234], ['12,5', 12.5], ['−10,00', -10], ['-R$ 1.000,00', -1000],
  ])('%s', (texto, valor) => expect(lerValor(texto)).toBe(valor))
  it('sem número é nulo', () => expect(lerValor('Valor')).toBeNull())
})

describe('lerData', () => {
  it.each([
    ['03/12/2026', '2026-12-03'], ['3/12/26', '2026-12-03'], ['2026-12-03', '2026-12-03'], ['20261203', '2026-12-03'],
    ['03/12/2026 14:22', '2026-12-03'], ['03-12-2026', '2026-12-03'],
  ])('%s', (texto, data) => expect(lerData(texto, HOJE)).toBe(data))
  it('sem ano usa a última vez que o dia passou', () => {
    expect(lerData('20/12', HOJE)).toBe('2026-12-20')
    expect(lerData('28/12', HOJE)).toBe('2025-12-28')
  })
  it('recusa dia que não existe', () => {
    expect(lerData('31/02/2026', HOJE)).toBeNull()
    expect(lerData('2026-13-01', HOJE)).toBeNull()
  })
})

describe('OFX', () => {
  it('lê valores sem tag de fechamento e desfaz as entidades', () => {
    const e = lerExtrato(OFX_CONTA, HOJE)
    expect(e).toMatchObject({ formato: 'ofx', conta: '1234567-8', cartao: false, positivoEhGasto: null, ignoradas: 0 })
    expect(e.lancamentos).toEqual([
      { data: '2026-12-03', valor: -145.9, descricao: 'Compra no débito - MERCADO EXTRA & CIA' },
      { data: '2026-12-05', valor: 6800, descricao: 'Transferência recebida pelo Pix - EMPRESA LTDA - 12.345.678/0001-00 - BANCO X' },
    ])
  })
  it('XML do OFX 2, em uma linha só, e fatura de cartão', () => {
    const e = lerExtrato('<?xml version="1.0"?><OFX><CREDITCARDMSGSRSV1><CCSTMTRS><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261210</DTPOSTED><TRNAMT>-39,90</TRNAMT><NAME>Netflix</NAME><MEMO>Netflix.com</MEMO></STMTTRN></BANKTRANLIST></CCSTMTRS></CREDITCARDMSGSRSV1></OFX>', HOJE)
    expect(e.cartao).toBe(true)
    expect(e.lancamentos).toEqual([{ data: '2026-12-10', valor: -39.9, descricao: 'Netflix.com' }])
  })
  it('banco que manda débito sem sinal: vale o tipo', () => {
    const e = lerExtrato('<OFX><STMTTRN><TRNTYPE>DEBIT\n<DTPOSTED>20261210\n<TRNAMT>10.00\n<MEMO>Taxa\n</STMTTRN><STMTTRN><TRNTYPE>CREDIT\n<DTPOSTED>20261211\n<TRNAMT>20.00\n<MEMO>Dep\n</STMTTRN></OFX>', HOJE)
    expect(e.lancamentos.map((l) => l.valor)).toEqual([-10, 20])
  })
})

describe('CSV', () => {
  it('Nubank conta: vírgula, ponto decimal e saída negativa', () => {
    const e = lerExtrato('Data,Valor,Identificador,Descrição\n03/12/2026,-45.90,65a1,Compra no débito - PADARIA DO ZE\n04/12/2026,-12.00,65a2,"Transferência enviada pelo Pix - MARIA, LTDA - •••"\n05/12/2026,100.00,65a3,Transferência recebida pelo Pix - JOAO\n', HOJE)
    expect(e.positivoEhGasto).toBe(false)
    expect(e.lancamentos.map((l) => l.valor)).toEqual([-45.9, -12, 100])
    expect(e.lancamentos[1].descricao).toBe('Transferência enviada pelo Pix - MARIA, LTDA - •••')
  })
  it('Nubank cartão: compra positiva vira saída', () => {
    const e = lerExtrato('date,title,amount\n2026-12-01,Uber *Trip,24.90\n2026-12-02,Pagamento recebido,-900.00\n', HOJE)
    expect(e).toMatchObject({ cartao: true, positivoEhGasto: true })
    expect(e.lancamentos.map((l) => l.valor)).toEqual([-24.9, 900])
  })
  it('Inter: linhas de título antes do cabeçalho, saldo ignorado como coluna', () => {
    const e = lerExtrato('\ufeff Extrato Conta Corrente \nConta ;123456\nPeríodo ;01/12/2026 a 26/12/2026\nSaldo: ;1.000,00\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n24/12/2026;Compra no débito;Posto Shell;-180,00;820,00\n23/12/2026;Pix enviado ;;-1.250,50;1.000,00\n', HOJE)
    expect(e.lancamentos).toEqual([
      { data: '2026-12-24', valor: -180, descricao: 'Posto Shell' },
      { data: '2026-12-23', valor: -1250.5, descricao: 'Pix enviado' },
    ])
  })
  it('Bradesco: crédito e débito em colunas separadas, saldo anterior fora', () => {
    const e = lerExtrato('Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)\n01/12/2026;SALDO ANTERIOR;;;;500,00\n02/12/2026;CONTA DE LUZ;123;;187,40;312,60\n03/12/2026;DEPOSITO;124;300,00;;612,60\n', HOJE)
    expect(e.positivoEhGasto).toBeNull()
    expect(e.lancamentos.map((l) => l.valor)).toEqual([-187.4, 300])
  })
  it('Caixa: valor com coluna D/C e data colada', () => {
    const e = lerExtrato('"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"\n"001";"20261202";"1";"COMPRA ELO";"55.10";"D"\n"001";"20261203";"2";"CRED PIX";"80.00";"C"\n', HOJE)
    expect(e.lancamentos.map((l) => [l.data, l.valor])).toEqual([['2026-12-02', -55.1], ['2026-12-03', 80]])
  })
  it('Itaú: sem cabeçalho', () => {
    const e = lerExtrato('02/12/2026;PAG BOLETO CLARO;-109,90\n03/12/2026;PIX TRANSF ANA02/12;-50,00\n04/12/2026;REMUNERACAO;4.200,00\n', HOJE)
    expect(e.lancamentos[0]).toEqual({ data: '2026-12-02', valor: -109.9, descricao: 'PAG BOLETO CLARO' })
    expect(e.lancamentos.map((l) => l.valor)).toEqual([-109.9, -50, 4200])
  })
  it('C6: usa o valor em reais, não o em dólar', () => {
    const e = lerExtrato('Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n10/12/2026;FULANO;1234;Serviços;OPENAI;Única;20,00;5,50;110,00\n', HOJE)
    expect(e.lancamentos).toEqual([{ data: '2026-12-10', valor: -110, descricao: 'OPENAI' }])
  })
  it('a pessoa pode trocar o sinal', () => {
    const csv = 'Data;Descrição;Valor\n10/12/2026;Venda;50,00\n11/12/2026;Venda;60,00\n'
    expect(lerExtrato(csv, HOJE).lancamentos[0].valor).toBe(-50)
    expect(lerExtrato(csv, HOJE, false).lancamentos[0].valor).toBe(50)
  })
  it('conta linha ilegível em vez de sumir com ela', () => {
    expect(lerExtrato('Data;Descrição;Valor\n10/12/2026;Ok;-5,00\n11/12/2026;Sem valor;\n', HOJE).ignoradas).toBe(1)
  })
  it('explica quando não é extrato', () => {
    expect(() => lerExtrato('nome;idade\nAna;30\n', HOJE)).toThrow(ErroExtrato)
    expect(() => lerExtrato('Data;Descrição;Valor\n', HOJE)).toThrow('Nenhum lançamento')
  })
  it('aspas com separador, quebra de linha e aspas duplas dentro', () => {
    expect(lerTabela('a;"b;c\nd";"e ""f"""\n', ';')).toEqual([['a', 'b;c\nd', 'e "f"']])
  })
})

describe('limparDescricao', () => {
  it.each([
    ['Compra no débito - PADARIA DO ZE', 'Padaria do Ze'],
    ['Pagamento de boleto efetuado - CLARO S.A.', 'Claro S.A.'],
    ['Transferência enviada pelo Pix - JOAO DA SILVA - •••.111.222-•• - NU PAGAMENTOS', 'Pix para Joao da Silva'],
    ['Transferência recebida pelo Pix - Maria - BANCO X', 'Pix de Maria'],
    ['Pix enviado: "Cp :60701190-CARLOS SOUZA"', 'Pix para Carlos Souza'],
    ['Uber *Trip', 'Uber *Trip'],
    ['Compra no débito - UBER *TRIP', 'Uber *Trip'],
    ['   ', 'Sem descrição'],
  ])('%s', (bruta, limpa) => expect(limparDescricao(bruta)).toBe(limpa))
})

describe('montarPrevia', () => {
  const nada: Conhecidos = { refs: new Set(), gastos: [], contas: [], receitas: [], historico: new Map(), ocultas: new Set() }
  const csv = (linhas: string) => lerExtrato(`Data;Descrição;Valor\n${linhas}`, HOJE, false)

  it('sugere categoria pelo que a pessoa já usou, depois pelo nome', () => {
    const e = csv('10/12/2026;MERCADO EXTRA;-80,00\n11/12/2026;LOJA DO BAIRRO;-20,00\n12/12/2026;XPTO;-5,00')
    const { linhas } = montarPrevia(e, { ...nada, historico: new Map([[chaveDaDescricao('Loja do Bairro'), 'casa']]) })
    expect(linhas.map((l) => [l.descricao, l.categoria, l.marcada])).toEqual([
      ['Xpto', 'outro', true], ['Loja do Bairro', 'casa', true], ['Mercado Extra', 'alimentação', true],
    ])
  })

  it('não marca o que já foi anotado, e um registro explica um lançamento só', () => {
    const e = csv('10/12/2026;Mercado;-80,00\n10/12/2026;Mercado;-80,00')
    const { linhas } = montarPrevia(e, { ...nada, gastos: [{ datas: ['2026-12-09'], valor: 80, nome: 'feira' }] })
    expect(linhas.map((l) => l.marcada)).toEqual([false, true])
    expect(linhas[0].aviso).toBe('Já anotado: feira em 09/12')
  })

  it('reconhece conta pelo valor ou pelo nome', () => {
    const e = csv('12/12/2026;DEB AUT 123;-109,90\n14/12/2026;CEMIG ENERGIA SA;-201,33')
    const { linhas } = montarPrevia(e, { ...nada, contas: [{ datas: ['2026-12-20', '2026-12-13'], valor: 109.9, nome: 'Internet' }, { datas: ['2026-12-12'], valor: 180, nome: 'Energia' }] })
    expect(linhas.map((l) => l.aviso)).toEqual(['Parece a conta Energia (12/12)', 'Parece a conta Internet (20/12)'])
  })

  it('separa fatura, aplicação e entradas', () => {
    const e = csv('10/12/2026;Pagamento de fatura;-900,00\n10/12/2026;Aplicação RDB;-500,00\n10/12/2026;Pix recebido - ANA;30,00')
    const { linhas } = montarPrevia(e, nada)
    expect(linhas.map((l) => [l.tipo, l.marcada])).toEqual([['gasto', false], ['gasto', false], ['receita', false]])
    expect(linhas[0].aviso).toMatch(/fatura/)
    expect(linhas[1].aviso).toMatch(/aplicação/)
    expect(linhas[2].aviso).toBeNull()
  })

  it('importar de novo não traz o que já entrou, mesmo com lançamentos iguais no dia', () => {
    const e = csv('10/12/2026;Ônibus;-4,40\n10/12/2026;Ônibus;-4,40')
    const primeira = montarPrevia(e, nada)
    expect(new Set(primeira.linhas.map((l) => l.ref)).size).toBe(2)
    expect(montarPrevia(e, { ...nada, refs: new Set([primeira.linhas[0].ref]) })).toMatchObject({ jaImportadas: 1, linhas: [{ ref: primeira.linhas[1].ref }] })
  })

  it('gasto importado de outro arquivo só explica lançamento do mesmo dia', () => {
    const importado = { datas: ['2026-12-10'], valor: 4.4, nome: 'Metrô', ref: 'de-outro-arquivo' }
    expect(montarPrevia(csv('11/12/2026;Ônibus;-4,40'), { ...nada, gastos: [importado] }).linhas[0].aviso).toBeNull()
    expect(montarPrevia(csv('10/12/2026;Ônibus;-4,40'), { ...nada, gastos: [importado] }).linhas[0].aviso).toBe('Já anotado: Metrô em 10/12')
  })

  it('a identidade não depende de caixa, acento ou espaços', () => {
    const l = { data: '2026-12-10', valor: -4.4 }
    expect(refDoLancamento('', { ...l, descricao: 'Ônibus  SP' }, 0)).toBe(refDoLancamento('', { ...l, descricao: 'onibus sp' }, 0))
    expect(refDoLancamento('1', { ...l, descricao: 'x' }, 0)).not.toBe(refDoLancamento('2', { ...l, descricao: 'x' }, 0))
  })
})
