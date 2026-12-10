const test = require('node:test');
const assert = require('node:assert');
const E = require('../shared/engine');
const BR = require('../shared/br');
const T = require('../server/templates');

const base = { q_objetivo: 'o_casa', q_prazo: 'p_agora', q_patrimonio: 'v_500', q_parcela: 'pa_2', q_reserva: 'r_nao' };
const contato = { nome: 'João Silva', whatsapp: '(48) 99999-1234' };

test('contato é a primeira pergunta e vira lead só com nome + WhatsApp', () => {
  const c = T.consorcio();
  assert.equal(c.questions[0].id, 'q_contato');
  assert.deepEqual(c.questions[0].fields.map((f) => f.type), ['name', 'phone']);
  const r = E.evaluate(c, { q_contato: contato });
  assert.equal(r.isLead, true);
  assert.equal(r.qualified, false, 'sem respostas ainda não qualifica');
  assert.equal(E.qualifyTiming(c), 'complete');
});

test('migração move o contato para o início em formulários antigos', () => {
  const old = T.consorcio();
  const [ct] = old.questions.splice(0, 1);
  ct.title = 'Coloque seus dados para agendar a consultoria';
  ct.fields.push({ key: 'estado', type: 'state', label: 'Estado' }, { key: 'email', type: 'email', label: 'E-mail' });
  old.questions.splice(5, 0, ct);
  old.integrations.webhooks = [{ events: ['lead.created', 'lead.qualified'] }];
  delete old.qualification.timing;
  const m = T.migrateConfig(old, 'f_consorcio');
  assert.equal(m.questions[0].id, 'q_contato');
  assert.equal(m.questions[0].fields.length, 2);
  assert.ok(m.integrations.webhooks[0].events.includes('lead.updated'));
  const old2 = JSON.parse(JSON.stringify(m)); old2.questions = old2.questions.filter((q) => q.id !== 'q_estado');
  const m2 = T.migrateConfigState(old2, 'f_consorcio');
  const ids = m2.questions.map((q) => q.id);
  assert.equal(ids[ids.length - 2], 'q_estado', 'estado entra antes de "Quem decide"');
  assert.equal(T.migrateConfigState(m2, 'f_consorcio').questions.filter((q) => q.type === 'state').length, 1, 'não duplica');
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
  const full = { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_sozinho' };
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
  const qi = (id) => c.questions.find((q) => q.id === id);
  qi('q_reserva').logic.jumps = [{ when: { op: 'and', items: [{ q: 'q_reserva', cmp: 'in', value: ['r_nao'] }] }, to: 'q_decisor' }];
  qi('q_consorcio').logic.showIf = { op: 'and', items: [{ q: 'q_objetivo', cmp: 'in', value: ['o_multiplicar'] }] };
  assert.equal(E.nextStep(c, { q_reserva: 'r_nao' }, 'q_reserva').question.id, 'q_decisor');
  assert.equal(E.nextStep(c, { q_reserva: 'r_50', q_objetivo: 'o_casa' }, 'q_reserva').question.id, 'q_estado');
  assert.equal(E.nextStep(c, { q_reserva: 'r_50', q_objetivo: 'o_multiplicar' }, 'q_reserva').question.id, 'q_consorcio');
  // respostas de perguntas fora do caminho são descartadas
  const r = E.evaluate(c, { ...base, q_objetivo: 'o_casa', q_reserva: 'r_50', q_contato: contato, q_consorcio: 'c_desisti', q_estado: 'SC', q_decisor: 'd_sozinho' });
  assert.equal(r.answers.q_consorcio, undefined);
  assert.equal(r.ended, true);
});

test('pontuação e classificação', () => {
  const c = T.consorcio();
  const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_ativas', q_estado: 'SC', q_decisor: 'd_sozinho' });
  assert.equal(r.score, 10 + 30 + 10 + 10 + 0 + 10 + 10);
  assert.equal(r.classification, 'Morno');
});

test('WhatsApp colado em qualquer formato', () => {
  const n = (s) => BR.parsePhoneInput(s, '+55');
  assert.equal(n('+55 (48) 99999-1234').national, '48999991234');
  assert.equal(n('5548999991234').national, '48999991234');
  assert.equal(n('048 99999-1234').national, '48999991234');
  assert.equal(n('015 48 99999 1234').national, '48999991234');
  assert.equal(n('55 99999-1234').national, '55999991234', 'DDD 55 (RS) não é confundido com o código do país');
  assert.deepEqual(n('+351 912 345 678'), { dial: '+351', national: '912345678' });
  assert.equal(BR.normalizePhone('+55 48 99999-1234').valid, true);
  assert.equal(BR.normalizePhone('048999991234').e164, '+5548999991234');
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
  const r = E.evaluate(c, { ...base, q_contato: contato, q_consorcio: 'c_nunca', q_estado: 'SC', q_decisor: 'd_conjuge', 'q_decisor:extra': 'Ter 3 imóveis' });
  const p = E.buildPayload(c, { id: 'f', name: 'F', slug: 'f' }, { id: 'r1', answers: r.answers, contact: r.contact, tracking: { utm_content: 'P2-A' }, is_lead: 1, is_qualified: 1 }, { event: 'lead.created' });
  assert.equal(p.answers.parcela, 'R$1.000 a R$2.000');
  assert.equal(p.answers.quem_decide_complemento, 'Ter 3 imóveis');
  assert.equal(p.whatsapp, '5548999991234');
  assert.equal(p.utm_content, 'P2-A');
  assert.equal(p.qualification_status, 'qualificado');
});
