const test = require('node:test');
const assert = require('node:assert');
const E = require('../shared/engine');
const BR = require('../shared/br');
const T = require('../server/templates');

const base = { q_objetivo: 'o_casa', q_prazo: 'p_agora', q_patrimonio: 'v_500', q_parcela: 'pa_2', q_reserva: 'r_nao' };
const contato = { nome: 'João Silva', whatsapp: '(48) 99999-1234', estado: 'SC' };

test('não é lead antes do contato, mesmo qualificado', () => {
  const r = E.evaluate(T.consorcio(), base);
  assert.equal(r.isLead, false);
  assert.equal(r.qualified, true);
  assert.equal(r.ended, false);
});

test('vira lead e qualificado ao informar WhatsApp válido', () => {
  const r = E.evaluate(T.consorcio(), { ...base, q_contato: contato });
  assert.equal(r.isLead, true);
  assert.equal(r.qualified, true);
  assert.equal(r.contact.phone_e164, '+5548999991234');
});

test('telefone inválido não gera lead', () => {
  const r = E.evaluate(T.consorcio(), { ...base, q_contato: { ...contato, whatsapp: '(00) 1234' } });
  assert.equal(r.isLead, false);
});

test('regra do documento: parcela >= 1000 OU reserva >= 50 mil, E não "apenas pesquisando"', () => {
  const c = T.consorcio();
  const ev = (a) => E.evaluate(c, { ...base, q_contato: contato, ...a }).qualified;
  assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_nao' }), false);
  assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_50' }), false);
  assert.equal(ev({ q_parcela: 'pa_1', q_reserva: 'r_100' }), true);
  assert.equal(ev({ q_parcela: 'pa_mais', q_reserva: 'r_nao' }), true);
  assert.equal(ev({ q_parcela: 'pa_mais', q_prazo: 'p_pesquisando' }), false);
});

test('tela final: qualificado → agenda, não qualificado → obrigado', () => {
  const c = T.consorcio();
  const full = { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_decisor: 'd_sozinho' };
  assert.equal(E.evaluate(c, full).ending.id, 'e_agenda');
  assert.equal(E.evaluate(c, { ...full, q_prazo: 'p_pesquisando' }).ending.id, 'e_obrigado');
});

test('aviso condicional do cônjuge', () => {
  const c = T.consorcio();
  const notice = c.endings[0].notices[0];
  assert.equal(E.evalCondition(notice.when, E.makeCtx(c, { q_decisor: 'd_conjuge' })), true);
  assert.equal(E.evalCondition(notice.when, E.makeCtx(c, { q_decisor: 'd_sozinho' })), false);
});

test('salto condicional e pergunta suprimida', () => {
  const c = T.consorcio();
  c.questions[4].logic.jumps = [{ when: { op: 'and', items: [{ q: 'q_reserva', cmp: 'in', value: ['r_nao'] }] }, to: 'q_contato' }];
  c.questions[6].logic.showIf = { op: 'and', items: [{ q: 'q_objetivo', cmp: 'in', value: ['o_multiplicar'] }] };
  assert.equal(E.nextStep(c, { q_reserva: 'r_nao' }, 'q_reserva').question.id, 'q_contato');
  assert.equal(E.nextStep(c, { q_objetivo: 'o_casa' }, 'q_contato').question.id, 'q_decisor');
  assert.equal(E.nextStep(c, { q_objetivo: 'o_multiplicar' }, 'q_contato').question.id, 'q_consorcio');
  // respostas de perguntas fora do caminho são descartadas
  const r = E.evaluate(c, { ...base, q_objetivo: 'o_casa', q_contato: contato, q_consorcio: 'c_desisti', q_decisor: 'd_sozinho' });
  assert.equal(r.answers.q_consorcio, undefined);
  assert.equal(r.ended, true);
});

test('pontuação e classificação', () => {
  const c = T.consorcio();
  const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_ativas', q_decisor: 'd_sozinho' });
  assert.equal(r.score, 10 + 30 + 10 + 10 + 0 + 10 + 10);
  assert.equal(r.classification, 'Morno');
});

test('telefones brasileiros e internacionais', () => {
  assert.equal(BR.normalizePhone('48999991234').valid, true);
  assert.equal(BR.normalizePhone('4833334444').valid, true);
  assert.equal(BR.normalizePhone('20999991234').valid, false); // DDD 20 não existe
  assert.equal(BR.normalizePhone({ country: '+351', number: '912345678' }).e164, '+351912345678');
  assert.equal(BR.suggestEmail('ana@gmial.com'), 'ana@gmail.com');
  assert.equal(BR.validCPF('529.982.247-25'), true);
  assert.equal(BR.validCPF('111.111.111-11'), false);
});

test('payload para CRM traz respostas por chave, contato e UTMs', () => {
  const c = T.consorcio();
  const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_decisor: 'd_conjuge', 'q_decisor:extra': 'Ter 3 imóveis' });
  const p = E.buildPayload(c, { id: 'f', name: 'F', slug: 'f' }, { id: 'r1', answers: r.answers, contact: r.contact, tracking: { utm_content: 'P2-A' }, is_lead: 1, is_qualified: 1 }, { event: 'lead.created' });
  assert.equal(p.answers.parcela, 'R$1.000 a R$2.000');
  assert.equal(p.answers.quem_decide_complemento, 'Ter 3 imóveis');
  assert.equal(p.whatsapp, '5548999991234');
  assert.equal(p.utm_content, 'P2-A');
  assert.equal(p.qualification_status, 'qualificado');
});
