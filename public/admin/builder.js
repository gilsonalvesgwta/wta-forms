/* WTA Forms — painel: área de edição (perguntas, lógica, qualificação, telas finais) */
(function () {
  'use strict';
  const A = window.A, E = window.FormEngine, BR = window.BR;
  const { h, api, uid, clone } = A;
  const W = (A.W = { form: null, cfg: null, tab: 'build', sel: 'welcome', endSel: null, dirty: false, frame: null, focus: 'welcome', device: 'desktop' });

  const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  const qIndex = (id) => W.cfg.questions.findIndex((q) => q.id === id);
  const qTitle = (q, i) => `${(i != null ? i : qIndex(q.id)) + 1}. ${(q.title || 'Sem título').replace(/\*\*/g, '').slice(0, 70)}`;

  /* ---------- salvar / pré-visualizar ---------- */
  let saveTimer, prevTimer, saveEl, pubBtn;
  function setSave(state, text) {
    if (!saveEl) return;
    saveEl.className = 'save-state ' + state;
    saveEl.innerHTML = `<i></i>${text || (state === 'saving' ? 'Salvando...' : state === 'error' ? 'Erro ao salvar' : 'Salvo')}`;
  }
  async function save() {
    clearTimeout(saveTimer);
    if (!W.dirty || !W.form) return;
    W.dirty = false;
    try {
      const r = await api('PUT', `/api/forms/${W.form.id}`, { config: W.cfg, name: W.form.name });
      W.form.hasDraft = r.hasDraft; setSave('saved'); paintPublish();
    } catch (e) { W.dirty = true; setSave('error'); A.toast(e.message, 'bad'); }
  }
  A.saveNow = save;
  function scheduleSave() { if (!W.form) return; W.dirty = true; setSave('saving'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 700); }
  function sendPreview(focus) {
    if (focus !== undefined) W.focus = focus;
    const f = W.frame;
    if (!f || !f.contentWindow) return;
    f.contentWindow.postMessage({ type: 'wtaf:config', config: W.cfg, focus }, location.origin);
  }
  A.sendPreview = sendPreview;
  A.changed = (refresh) => {
    if (!W.form) return;
    scheduleSave();
    clearTimeout(prevTimer); prevTimer = setTimeout(() => sendPreview(), 140);
    if (refresh && W.onRefresh) W.onRefresh(refresh);
  };
  window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.type === 'wtaf:ready') sendPreview(W.focus); });
  window.addEventListener('beforeunload', (e) => { if (W.dirty) { save(); e.preventDefault(); e.returnValue = ''; } });
  A.beforeLeave = () => { if (W.dirty) save(); return true; };

  function previewPane() {
    const stage = h('div', { class: 'prev-stage' + (W.device === 'mobile' ? ' mobile' : '') });
    const frame = h('iframe', { class: 'prev-frame', src: `/preview/${W.form.id}`, title: 'Pré-visualização' });
    W.frame = frame;
    stage.append(frame);
    return h('div', { class: 'col col-prev' },
      h('div', { class: 'prev-bar' }, h('span', { class: 'small', style: { fontWeight: 600 } }, 'Pré-visualização ao vivo'), h('div', { class: 'spacer' }),
        A.seg([['desktop', '', 'desktop'], ['mobile', '', 'mobile']], W.device, (v) => { W.device = v; stage.classList.toggle('mobile', v === 'mobile'); }),
        h('button', { class: 'btn sm ghost icon', title: 'Recarregar', onclick: () => { frame.src = frame.src; } }, A.icon('refresh')),
        h('button', { class: 'btn sm ghost icon', title: 'Abrir em nova aba', onclick: () => window.open(`/preview/${W.form.id}`, '_blank') }, A.icon('ext'))),
      stage);
  }
  A.previewPane = previewPane;

  /* ---------- espaço de trabalho ---------- */
  const TABS = [
    ['build', 'Perguntas', 'build'], ['qualify', 'Qualificação', 'target'], ['endings', 'Telas finais', 'flag'], ['design', 'Design', 'palette'],
    ['tracking', 'Rastreamento', 'pixel'], ['integrations', 'Integrações', 'plug'], ['share', 'Compartilhar', 'share'], '|',
    ['responses', 'Respostas', 'inbox'], ['analytics', 'Análise', 'chart']
  ];
  A.openWorkspace = async (id, tab) => {
    if (!W.form || W.form.id !== id) {
      if (W.dirty) await save();
      try { W.form = await api('GET', `/api/forms/${id}`); } catch (e) { A.toast(e.message, 'bad'); return A.go('#/'); }
      W.cfg = W.form.config; W.sel = 'welcome'; W.endSel = (W.cfg.endings[0] || {}).id; W.focus = 'welcome'; W.shell = null;
      migrate(W.cfg);
    }
    W.tab = TABS.find((t) => t[0] === tab) ? tab : 'build';
    renderWorkspace();
  };
  A.closeWorkspace = () => { if (W.dirty) save(); W.form = null; W.shell = null; W.frame = null; };

  function migrate(c) {
    c.settings = c.settings || {}; c.theme = c.theme || {}; c.welcome = c.welcome || { enabled: false, proof: {} }; c.welcome.proof = c.welcome.proof || {};
    c.questions = c.questions || []; c.endings = c.endings || []; c.scoring = c.scoring || { enabled: false, classes: [] };
    c.qualification = c.qualification || { enabled: false, rule: { op: 'and', items: [] } }; if (!c.qualification.rule) c.qualification.rule = { op: 'and', items: [] };
    c.tracking = c.tracking || {}; c.tracking.events = c.tracking.events || {}; c.integrations = c.integrations || { webhooks: [] }; c.integrations.webhooks = c.integrations.webhooks || [];
    c.seo = c.seo || {};
    for (const q of c.questions) { q.logic = q.logic || { showIf: null, jumps: [] }; q.logic.jumps = q.logic.jumps || []; }
    for (const e of c.endings) { e.notices = e.notices || []; e.buttons = e.buttons || []; e.redirect = e.redirect || {}; e.calendar = e.calendar || { provider: 'calendly' }; e.confirmation = e.confirmation || {}; e.confirmation.buttons = e.confirmation.buttons || []; }
  }

  function paintPublish() {
    if (!pubBtn) return;
    pubBtn.innerHTML = '';
    const live = W.form.isPublished;
    if (!live) pubBtn.append(A.icon('send'), 'Publicar');
    else if (W.form.hasDraft) pubBtn.append(h('span', { class: 'dot' }), 'Publicar alterações');
    else pubBtn.append(A.icon('check'), 'Publicado');
    pubBtn.className = 'btn ' + (!live || W.form.hasDraft ? 'gold' : '');
  }

  async function publish() {
    await save();
    try {
      const r = await api('POST', `/api/forms/${W.form.id}/publish`);
      W.form.isPublished = true; W.form.hasDraft = false; W.form.status = 'published'; paintPublish();
      if (r.warnings && r.warnings.length) A.modal({ title: 'Publicado — mas atenção', body: h('div', null, r.warnings.map((w) => A.callout(A.esc(w), 'warn'))), foot: (c) => [h('button', { class: 'btn primary', onclick: c }, 'Entendi')] });
      else A.modal({ title: 'Formulário no ar! 🎉', body: h('div', null, h('p', { style: { marginTop: 0 } }, 'As alterações já estão valendo no link abaixo:'),
        h('div', { class: 'copy-box' }, h('code', null, A.publicUrl(W.form.slug)), h('button', { class: 'btn sm', onclick: () => A.copy(A.publicUrl(W.form.slug), 'Link copiado') }, A.icon('copy'), 'Copiar'))),
        foot: (c) => [h('button', { class: 'btn', onclick: () => { c(); A.go(`#/form/${W.form.id}/share`); } }, 'Gerar links com UTM'), h('button', { class: 'btn primary', onclick: () => { window.open(A.publicUrl(W.form.slug), '_blank'); c(); } }, A.icon('ext'), 'Abrir formulário')] });
    } catch (e) { A.toast(e.message, 'bad'); }
  }

  function renderWorkspace() {
    const f = W.form;
    const name = h('input', { class: 'name', value: f.name, oninput: (e) => { f.name = e.target.value; scheduleSave(); } });
    saveEl = h('span', { class: 'save-state' }); setSave(W.dirty ? 'saving' : 'saved');
    pubBtn = h('button', { class: 'btn', onclick: publish }); paintPublish();
    const more = h('button', { class: 'btn icon', title: 'Mais opções' }, A.icon('dots'));
    more.onclick = () => A.menu(more, [
      { label: 'Abrir pré-visualização em nova aba', icon: 'eye', onClick: () => window.open(`/preview/${f.id}`, '_blank') },
      { label: 'Exportar configuração (JSON)', icon: 'download', onClick: async () => {
        await save();
        const cfg = clone(W.cfg);
        if (cfg.tracking) { delete cfg.tracking.metaCapiToken; delete cfg.tracking.metaTestCode; }
        if (cfg.integrations) { cfg.integrations.webhooks = []; delete cfg.integrations.calendlyToken; }
        const data = { source: 'wta-forms', version: 1, exported_at: new Date().toISOString(), form: { name: f.name, slug: f.slug }, config: cfg };
        const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `wta-forms-${f.slug}.json` });
        document.body.append(a); a.click(); a.remove();
        A.toast('Configuração exportada (sem tokens e webhooks)');
      } },
      { label: 'Duplicar formulário', icon: 'dup', onClick: async () => { await save(); const r = await api('POST', `/api/forms/${f.id}/duplicate`); A.toast('Cópia criada'); A.go(`#/form/${r.id}/build`); } },
      f.isPublished ? { label: 'Descartar alterações não publicadas', icon: 'refresh', onClick: async () => {
        if (await A.confirm('Descartar alterações?', 'O rascunho volta a ficar igual à versão publicada.', 'Descartar', true)) { await api('POST', `/api/forms/${f.id}/discard`); W.form = null; A.openWorkspace(f.id, W.tab); }
      } } : null,
      f.isPublished ? { label: 'Tirar do ar (despublicar)', icon: 'archive', danger: true, onClick: async () => {
        if (await A.confirm('Tirar do ar?', 'O link deixará de funcionar até você publicar de novo. As respostas são mantidas.', 'Despublicar', true)) { await api('POST', `/api/forms/${f.id}/unpublish`); f.isPublished = false; f.hasDraft = true; paintPublish(); A.toast('Formulário fora do ar'); }
      } } : null
    ].filter(Boolean));
    const tabs = h('nav', { class: 'tabs' }, TABS.map((t) => t === '|' ? h('span', { class: 'sep' }) : h('a', { href: `#/form/${f.id}/${t[0]}`, class: W.tab === t[0] ? 'on' : '' }, A.icon(t[2]), t[1])));
    const body = h('div', { class: 'ws-body' });
    A.root.innerHTML = '';
    A.root.append(h('div', { class: 'ws' },
      h('header', { class: 'ws-head' }, h('a', { class: 'btn icon ghost', href: '#/', title: 'Voltar' }, A.icon('back')), name,
        f.isPublished ? h('span', { class: 'badge ok dot' }, 'No ar') : h('span', { class: 'badge warn dot' }, 'Rascunho'), saveEl, h('div', { class: 'spacer' }),
        h('a', { class: 'btn', href: A.publicUrl(f.slug), target: '_blank', title: f.isPublished ? 'Abrir o formulário publicado' : 'Publique para o link funcionar' }, A.icon('ext'), 'Abrir link'), pubBtn, more),
      tabs, body));
    W.frame = null; W.onRefresh = null;
    const r = A.TABS[W.tab];
    if (r) r(body);
  }
  A.TABS = {};
  A.rerender = renderWorkspace;

  /* ---------- tipos de pergunta ---------- */
  const TYPE_GROUPS = [
    ['Escolha (avança sozinho ao clicar)', ['single', 'yesno', 'dropdown', 'state', 'multiple']],
    ['Contato e identificação', ['contact', 'name', 'phone', 'email', 'cpf', 'cep']],
    ['Texto e números', ['text', 'textarea', 'number', 'money', 'date']],
    ['Outros', ['rating', 'nps', 'statement']]
  ];
  function pickType(onPick, title) {
    let close;
    const body = h('div', null, TYPE_GROUPS.map(([g, types]) => [h('div', { class: 'type-group-title' }, g),
      h('div', { class: 'type-grid' }, types.map((t) => h('button', { class: 'type-opt', onclick: () => { close(); onPick(t); } }, A.typeIcon(t), E.TYPES[t].label)))]));
    close = A.modal({ title: title || 'Adicionar pergunta', body, wide: true });
  }
  const opt = (label, points) => ({ id: uid('o_'), label, points: points || 0, value: '' });
  function newQuestion(type) {
    const q = { id: uid('q_'), key: '', type, title: '', description: '', required: type !== 'statement', logic: { showIf: null, jumps: [] } };
    const titles = { single: 'Qual opção combina mais com você?', multiple: 'Quais opções se aplicam a você?', yesno: 'Você já ...?', dropdown: 'Selecione uma opção', state: 'Em qual estado você mora?',
      contact: 'Para onde enviamos sua estratégia?', name: 'Qual é o seu nome completo?', phone: 'Qual é o seu WhatsApp?', email: 'Qual é o seu melhor e-mail?', text: 'Sua pergunta aqui',
      textarea: 'Conte um pouco mais', number: 'Quantos ...?', money: 'Qual valor você tem disponível?', rating: 'Como você avalia ...?', nps: 'De 0 a 10, quanto você recomendaria ...?',
      date: 'Qual a data ...?', cpf: 'Qual é o seu CPF?', cep: 'Qual é o seu CEP?', statement: 'Uma mensagem para quem está respondendo' };
    q.title = titles[type] || 'Nova pergunta';
    if (['single', 'multiple', 'dropdown'].includes(type)) q.options = [opt('Opção 1'), opt('Opção 2'), opt('Opção 3')];
    if (type === 'yesno') q.options = [opt('Sim'), opt('Não')];
    if (type === 'contact') q.fields = [
      { key: 'nome', type: 'name', label: 'Nome completo', placeholder: 'Seu nome e sobrenome', required: true },
      { key: 'whatsapp', type: 'phone', label: 'WhatsApp com DDD', placeholder: '(00) 00000-0000', required: true },
      { key: 'email', type: 'email', label: 'E-mail', placeholder: 'voce@email.com', required: false }];
    if (type === 'statement') q.buttonLabel = 'Continuar';
    q.key = uniqueKey(slug(q.title));
    return q;
  }
  function uniqueKey(base) {
    base = base || 'pergunta'; let k = base, n = 1;
    while (W.cfg.questions.some((q) => q.key === k)) k = `${base}_${++n}`;
    return k;
  }
  function changeType(q, type) {
    const was = E.hasOptions(q);
    q.type = type;
    if (E.hasOptions(q) && !was) q.options = type === 'yesno' ? [opt('Sim'), opt('Não')] : [opt('Opção 1'), opt('Opção 2')];
    if (!E.hasOptions(q)) delete q.options;
    if (type === 'contact' && !q.fields) q.fields = newQuestion('contact').fields;
    if (type !== 'contact') delete q.fields;
    if (!E.TYPES[type].auto && q.extra) q.extra.enabled = q.extra.enabled && E.hasOptions(q);
  }

  /* remove referências a uma pergunta apagada */
  function cleanRefs(id) {
    const cleanGroup = (g) => { if (!g || !g.items) return g; g.items = g.items.filter((it) => it.items ? (cleanGroup(it), true) : it.q !== id); return g; };
    for (const q of W.cfg.questions) {
      cleanGroup(q.logic.showIf);
      q.logic.jumps = q.logic.jumps.filter((j) => j.to !== id).map((j) => (cleanGroup(j.when), j));
      if (q.logic.defaultTo === id) delete q.logic.defaultTo;
    }
    cleanGroup(W.cfg.qualification.rule);
    for (const e of W.cfg.endings) { cleanGroup(e.when); for (const n of e.notices || []) cleanGroup(n.when); }
  }
  function refCount(id) { return JSON.stringify(W.cfg).split(`"${id}"`).length - 2; }

  /* ---------- construtor de condições ---------- */
  A.condBuilder = function condBuilder(group, opts) {
    const box = h('div', { class: 'cond' });
    const fields = opts.fields || [];
    const paint = () => {
      box.innerHTML = '';
      const opSel = h('select', { class: 'in sm', style: { width: 'auto' } }, h('option', { value: 'and', selected: group.op !== 'or' }, 'TODAS'), h('option', { value: 'or', selected: group.op === 'or' }, 'QUALQUER UMA'));
      opSel.onchange = () => { group.op = opSel.value; A.changed(); paint(); };
      box.append(h('div', { class: 'cond-head' }, opts.nested ? 'Grupo:' : 'Quando', opSel, 'destas condições forem verdadeiras', h('div', { class: 'spacer' }),
        opts.onRemove ? h('button', { class: 'btn xs ghost icon', title: 'Remover grupo', onclick: opts.onRemove }, A.icon('x')) : null));
      group.items = group.items || [];
      if (!group.items.length) box.append(h('div', { class: 'small muted', style: { margin: '2px 4px 8px' } }, 'Nenhuma condição ainda.'));
      group.items.forEach((it, i) => {
        if (i > 0) box.append(h('div', { class: 'cond-join' }, group.op === 'or' ? 'ou' : 'e'));
        if (it.items) box.append(condBuilder(it, Object.assign({}, opts, { nested: true, onRemove: () => { group.items.splice(i, 1); A.changed(); paint(); } })));
        else box.append(condRow(it, () => { group.items.splice(i, 1); A.changed(); paint(); }, paint));
      });
      box.append(h('div', { class: 'cond-actions' },
        h('button', { class: 'btn xs', type: 'button', onclick: () => { group.items.push(defaultCond()); A.changed(); paint(); } }, A.icon('plus'), 'Condição'),
        !opts.nested ? h('button', { class: 'btn xs ghost', type: 'button', onclick: () => { group.items.push({ op: group.op === 'or' ? 'and' : 'or', items: [defaultCond()] }); A.changed(); paint(); } }, A.icon('plus'), 'Grupo (' + (group.op === 'or' ? 'E' : 'OU') + ')') : null));
    };
    const defaultCond = () => {
      const q = fields[fields.length - 1];
      if (!q) return opts.score ? { q: '@score', cmp: 'gte', value: 50 } : { q: '@qualified', cmp: 'eq', value: true };
      return { q: q.id, cmp: E.operatorsFor(q)[0], value: E.hasOptions(q) || q.type === 'state' ? [] : '' };
    };
    function condRow(c, remove, repaint) {
      const qSel = h('select', { class: 'in' },
        fields.map((q) => h('option', { value: q.id, selected: c.q === q.id }, qTitle(q))),
        opts.score ? h('option', { value: '@score', selected: c.q === '@score' }, '★ Pontuação total') : null,
        opts.qualified ? h('option', { value: '@qualified', selected: c.q === '@qualified' }, '✓ Lead qualificado') : null);
      if (!qSel.value && qSel.options.length) { c.q = qSel.options[0].value; }
      qSel.onchange = () => {
        c.q = qSel.value; const q = fields.find((x) => x.id === c.q);
        const ops = E.operatorsFor(c.q.startsWith('@') ? c.q : q);
        c.cmp = ops[0]; c.value = c.q === '@qualified' ? true : (q && (E.hasOptions(q) || q.type === 'state')) ? [] : ''; delete c.field;
        A.changed(); repaint();
      };
      const q = fields.find((x) => x.id === c.q);
      const ops = E.operatorsFor(c.q && c.q.startsWith('@') ? c.q : q);
      if (!ops.includes(c.cmp)) c.cmp = ops[0];
      const opSel = h('select', { class: 'in' }, ops.map((o) => h('option', { value: o, selected: c.cmp === o }, c.q === '@qualified' ? 'é' : E.OPERATOR_LABELS[o])));
      opSel.onchange = () => {
        const wasList = ['in', 'not_in'].includes(c.cmp); c.cmp = opSel.value; const isList = ['in', 'not_in'].includes(c.cmp);
        if (wasList !== isList) c.value = isList ? [] : '';
        A.changed(); repaint();
      };
      let val = h('div');
      if (c.cmp === 'answered' || c.cmp === 'not_answered') val = h('div');
      else if (c.q === '@qualified') { val = h('select', { class: 'in' }, h('option', { value: 'true', selected: c.value === true }, 'Sim'), h('option', { value: 'false', selected: c.value === false }, 'Não')); val.onchange = () => { c.value = val.value === 'true'; A.changed(); }; }
      else if (q && E.hasOptions(q) && ['in', 'not_in'].includes(c.cmp)) val = chips((q.options || []).map((o) => [o.id, o.label]), c);
      else if (q && q.type === 'state' && ['in', 'not_in'].includes(c.cmp)) val = chips(BR.STATES.map((s) => [s.uf, s.uf]).concat([['EX', 'Exterior']]), c);
      else if (q && q.type === 'contact') {
        const fsel = h('select', { class: 'in', style: { marginBottom: '4px' } }, (q.fields || []).map((f) => h('option', { value: f.key, selected: c.field === f.key }, f.label)));
        if (!c.field && q.fields && q.fields[0]) c.field = q.fields[0].key;
        fsel.onchange = () => { c.field = fsel.value; A.changed(); };
        const stateField = (q.fields || []).find((f) => f.key === c.field && f.type === 'state');
        val = h('div', null, fsel, ['in', 'not_in'].includes(c.cmp) && stateField ? chips(BR.STATES.map((s) => [s.uf, s.uf]).concat([['EX', 'Exterior']]), c) : A.input(c, 'value', { placeholder: 'valor' }));
      } else if (q && E.hasOptions(q)) val = h('div', null, A.input(c, 'value', { type: 'number', placeholder: 'valor numérico' }), h('div', { class: 'help' }, 'Compara com o campo "valor" das opções.'));
      else val = A.input(c, 'value', { type: ['gt', 'gte', 'lt', 'lte'].includes(c.cmp) ? 'number' : 'text', placeholder: 'valor' });
      return h('div', { class: 'cond-row' }, qSel, opSel, val, h('button', { class: 'btn sm ghost icon', type: 'button', title: 'Remover', onclick: remove }, A.icon('x')));
    }
    function chips(list, c) {
      if (!Array.isArray(c.value)) c.value = c.value ? [c.value] : [];
      return h('div', { class: 'chips' }, list.map(([v, l]) => {
        const b = h('button', { type: 'button', class: 'chip' + (c.value.includes(v) ? ' on' : ''), title: l }, l.length > 34 ? l.slice(0, 32) + '…' : l);
        b.onclick = () => { const i = c.value.indexOf(v); if (i >= 0) c.value.splice(i, 1); else c.value.push(v); b.classList.toggle('on'); A.changed(); };
        return b;
      }));
    }
    paint();
    return box;
  };

  /* ---------- aba: perguntas ---------- */
  A.TABS.build = (body) => {
    const list = h('div', { class: 'col col-list' });
    const edit = h('div', { class: 'col col-edit' });
    body.append(h('div', { class: 'builder' }, list, edit, previewPane()));
    const paintList = () => {
      list.innerHTML = '';
      list.append(h('div', { class: 'qlist-label' }, 'Abertura'),
        h('div', { class: 'qitem' + (W.sel === 'welcome' ? ' on' : ''), onclick: () => select('welcome') }, h('span', { class: 'ico', style: { background: '#111' } }, A.icon('welcome')),
          h('div', { class: 't' }, W.cfg.welcome.enabled ? (W.cfg.welcome.title || 'Tela de boas-vindas') : h('span', { class: 'muted' }, 'Boas-vindas desativada'))));
      list.append(h('div', { class: 'qlist-label', style: { marginTop: '10px' } }, `Perguntas (${W.cfg.questions.length})`));
      W.cfg.questions.forEach((q, i) => {
        const hasLogic = (q.logic.jumps || []).length || (q.logic.showIf && q.logic.showIf.items && q.logic.showIf.items.length) || q.logic.defaultTo;
        const hasPts = (q.options || []).some((o) => Number(o.points));
        const it = h('div', { class: 'qitem' + (W.sel === q.id ? ' on' : ''), draggable: 'true', 'data-id': q.id, onclick: () => select(q.id) },
          A.typeIcon(q.type), h('div', { class: 'grow' }, h('div', { class: 't' }, h('span', { class: 'num' }, i + 1 + '.'), (q.title || 'Sem título').replace(/\*\*/g, '')),
            hasLogic || hasPts || !q.required ? h('div', { class: 'flags' }, hasLogic ? h('span', null, 'Lógica') : null, hasPts ? h('span', { class: 'gold' }, 'Pontos') : null) : null));
        dnd(it, list);
        list.append(it);
      });
      list.append(h('button', { class: 'btn add-q', onclick: () => pickType((t) => {
        const q = newQuestion(t);
        const at = qIndex(W.sel);
        W.cfg.questions.splice(at >= 0 ? at + 1 : W.cfg.questions.length, 0, q);
        A.changed(); select(q.id);
      }) }, A.icon('plus'), 'Adicionar pergunta'));
      list.append(h('div', { class: 'qlist-label', style: { marginTop: '18px' } }, 'Telas finais'));
      W.cfg.endings.forEach((e) => list.append(h('div', { class: 'qitem', onclick: () => { W.endSel = e.id; A.go(`#/form/${W.form.id}/endings`); } },
        h('span', { class: 'ico', style: { background: e.type === 'calendar' ? '#0EA5E9' : e.type === 'redirect' ? '#64748B' : '#12A150' } }, A.icon(e.type === 'calendar' ? 'calendar' : e.type === 'redirect' ? 'ext' : 'flag')),
        h('div', { class: 't' }, e.name || e.title))));
    };
    let dragId = null;
    function dnd(it) {
      it.addEventListener('dragstart', (e) => { dragId = it.dataset.id; it.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
      it.addEventListener('dragend', () => { it.classList.remove('dragging'); list.querySelectorAll('.qitem').forEach((x) => x.classList.remove('drop-above', 'drop-below')); });
      it.addEventListener('dragover', (e) => { e.preventDefault(); const r = it.getBoundingClientRect(); const below = e.clientY > r.top + r.height / 2; it.classList.toggle('drop-below', below); it.classList.toggle('drop-above', !below); });
      it.addEventListener('dragleave', () => it.classList.remove('drop-above', 'drop-below'));
      it.addEventListener('drop', (e) => {
        e.preventDefault(); const target = it.dataset.id; if (!dragId || dragId === target) return;
        const below = it.classList.contains('drop-below');
        const from = qIndex(dragId); const [moved] = W.cfg.questions.splice(from, 1);
        let to = qIndex(target) + (below ? 1 : 0);
        W.cfg.questions.splice(to, 0, moved); A.changed(); paintList(); paintEdit();
      });
    }
    const select = (id) => {
      W.sel = id; paintList(); paintEdit();
      sendPreview(id === 'welcome' ? 'welcome' : id);
    };
    const paintEdit = () => {
      edit.innerHTML = '';
      if (W.sel === 'welcome') return edit.append(welcomeEditor());
      const q = W.cfg.questions.find((x) => x.id === W.sel);
      if (!q) { W.sel = 'welcome'; return paintEdit(); }
      edit.append(questionEditor(q, { paintList, paintEdit, select }));
    };
    W.onRefresh = (what) => { if (what === 'list' || what === true) paintList(); if (what === 'edit') paintEdit(); };
    paintList(); paintEdit();
    W.focus = W.sel === 'welcome' ? 'welcome' : W.sel;
  };

  function welcomeEditor() {
    const w = W.cfg.welcome;
    w.proof = w.proof || {};
    const box = h('div');
    const paint = () => {
      box.innerHTML = '';
      box.append(h('div', { class: 'ed-head' }, h('h3', { style: { fontSize: '17px' } }, 'Tela de abertura'), h('div', { class: 'spacer' }),
        A.toggle(w, 'enabled', 'Mostrar abertura', null, { onChange: () => { A.changed('list'); paint(); sendPreview('welcome'); } })));
      if (!w.enabled) return box.append(A.callout('Sem abertura, o visitante já cai direto na primeira pergunta. Recomendado manter ativa para anúncios: ela explica a promessa e filtra quem não é o público.', 'gold'));
      box.append(
        A.field('Selo acima do título', A.input(w, 'eyebrow', { placeholder: 'Ex.: Consultoria individual gratuita' })),
        A.field('Título', A.area(w, 'title', { rows: 2, cls: 'in-title', onChange: () => A.changed('list') })),
        A.field('Texto de explicação', A.area(w, 'text', { rows: 4 }), 'Use <b>**negrito**</b> para destacar trechos.'),
        A.field('Aviso / filtro de público', A.area(w, 'note', { rows: 2, placeholder: 'Ex.: Destinado a quem pode investir a partir de R$1.000 por mês' }), 'Aparece numa caixa discreta. Ótimo para afastar curiosos.'),
        A.field('Foto em destaque (lado direito)', A.upload(w, 'image'), 'Opcional. No celular aparece em cima. Use uma foto vertical (ex.: 1200×1500).'),
        h('div', { class: 'section-title' }, 'Prova / autoridade'),
        A.toggle(w.proof, 'enabled', 'Mostrar bloco de autoridade', 'Foto redonda + título + texto curto', { onChange: () => { A.changed(); paint(); } }));
      if (w.proof.enabled) box.append(h('div', { style: { marginTop: '12px' } },
        A.field('Foto (rosto)', A.upload(w.proof, 'image')),
        A.field('Título', A.input(w.proof, 'title', { placeholder: 'Ex.: 36 anos de mercado' })),
        A.field('Texto', A.area(w.proof, 'text', { rows: 3 }))));
      box.append(h('div', { class: 'section-title' }, 'Botão'),
        h('div', { class: 'grid2' }, A.field('Texto do botão', A.input(w, 'buttonLabel')), A.field('Tempo estimado', A.input(w, 'timeEstimate', { placeholder: 'Ex.: Leva 2 minutos' }))));
    };
    paint();
    return box;
  }

  function questionEditor(q, ctx) {
    const box = h('div');
    const i = qIndex(q.id);
    const typePill = h('button', { class: 'type-pill', title: 'Trocar tipo', onclick: () => pickType((t) => { changeType(q, t); A.changed('list'); ctx.paintEdit(); }, 'Trocar tipo da pergunta') }, A.typeIcon(q.type), E.TYPES[q.type].label, A.icon('down'));
    typePill.lastChild.style.width = '13px';
    const more = h('button', { class: 'btn sm icon ghost' }, A.icon('dots'));
    more.onclick = () => A.menu(more, [
      { label: 'Duplicar pergunta', icon: 'dup', onClick: () => { const c = clone(q); c.id = uid('q_'); c.key = uniqueKey(q.key); (c.options || []).forEach((o) => { o.id = uid('o_'); }); c.logic = { showIf: null, jumps: [] }; W.cfg.questions.splice(i + 1, 0, c); A.changed(); ctx.select(c.id); } },
      { label: 'Mover para cima', icon: 'up', onClick: () => { if (i > 0) { W.cfg.questions.splice(i - 1, 0, W.cfg.questions.splice(i, 1)[0]); A.changed(); ctx.paintList(); ctx.paintEdit(); } } },
      { label: 'Mover para baixo', icon: 'down', onClick: () => { if (i < W.cfg.questions.length - 1) { W.cfg.questions.splice(i + 1, 0, W.cfg.questions.splice(i, 1)[0]); A.changed(); ctx.paintList(); ctx.paintEdit(); } } },
      '-',
      { label: 'Excluir pergunta', icon: 'trash', danger: true, onClick: async () => {
        const refs = refCount(q.id);
        if (!(await A.confirm('Excluir pergunta?', refs > 0 ? 'Esta pergunta é usada em regras de lógica/qualificação. Essas condições também serão removidas.' : 'Esta ação pode ser desfeita apenas recriando a pergunta.', 'Excluir', true))) return;
        cleanRefs(q.id); W.cfg.questions.splice(i, 1); A.changed();
        ctx.select(W.cfg.questions[Math.max(0, i - 1)] ? W.cfg.questions[Math.max(0, i - 1)].id : 'welcome');
      } }
    ]);
    box.append(h('div', { class: 'ed-head' }, h('span', { class: 'badge' }, `Pergunta ${i + 1}`), typePill, h('div', { class: 'spacer' }), more));
    let lastAuto = slug(q.title);
    box.append(
      A.field(null, A.area(q, 'title', { rows: 2, cls: 'in-title', placeholder: 'Digite a pergunta', onChange: () => {
        if (!q.key || q.key === lastAuto || q.key.startsWith(lastAuto)) { const nk = uniqueKeyExcept(slug(q.title), q.id); keyIn.value = nk; q.key = nk; }
        lastAuto = slug(q.title); A.changed('list');
      } })),
      A.field('Texto de apoio (opcional)', A.area(q, 'description', { rows: 2, placeholder: 'Explicação curta abaixo da pergunta' })));
    const keyIn = A.input(q, 'key', { mono: true, trim: true, cls: 'sm' });

    // específicos do tipo
    if (E.hasOptions(q)) box.append(optionsEditor(q, ctx));
    if (q.type === 'contact') box.append(contactEditor(q));
    if (q.type === 'state') box.append(A.toggle(q, 'abroad', 'Incluir opção "Moro fora do Brasil"', null));
    if (q.type === 'multiple') box.append(h('div', { class: 'grid2', style: { marginTop: '12px' } }, A.field('Mínimo de escolhas', A.input(q, 'minChoices', { type: 'number', min: 0 })), A.field('Máximo de escolhas', A.input(q, 'maxChoices', { type: 'number', min: 0 }))));
    if (q.type === 'number') box.append(h('div', { class: 'grid2' }, A.field('Valor mínimo', A.input(q, 'min', { type: 'number' })), A.field('Valor máximo', A.input(q, 'max', { type: 'number' }))));
    if (q.type === 'rating') box.append(A.field('Quantidade de estrelas', A.select(q, 'max', [[5, '5 estrelas'], [3, '3 estrelas'], [10, '10 estrelas']], { number: true })));
    if (q.type === 'nps') box.append(h('div', { class: 'grid2' }, A.field('Legenda do 0', A.input(q, 'minLabel', { placeholder: 'Nada provável' })), A.field('Legenda do 10', A.input(q, 'maxLabel', { placeholder: 'Muito provável' }))));
    if (['text', 'textarea', 'name', 'email', 'phone', 'number', 'money', 'cpf', 'cep', 'dropdown'].includes(q.type)) box.append(A.field('Texto de exemplo no campo', A.input(q, 'placeholder')));
    if (!E.hasOptions(q) && q.type !== 'contact' && q.type !== 'statement') box.append(A.field('Pontos por responder', A.input(q, 'answerPoints', { type: 'number', cls: 'sm' }), 'Soma na pontuação quando a pessoa responde esta pergunta.'));

    box.append(h('div', { class: 'section-title' }, 'Configurações'));
    if (q.type !== 'statement') box.append(h('div', { style: { marginBottom: '12px' } }, A.toggle(q, 'required', 'Resposta obrigatória', null, { onChange: () => A.changed('list') })));
    if (E.hasOptions(q) && q.type !== 'multiple') {
      q.extra = q.extra || { enabled: false, label: '', placeholder: '', required: false };
      const extraBox = h('div');
      const paintExtra = () => {
        extraBox.innerHTML = '';
        extraBox.append(A.toggle(q.extra, 'enabled', 'Campo de texto extra na mesma tela', 'Ex.: "Em uma frase, o que você quer conquistar?" — com ele ativo, a pergunta pede clique em Continuar', { onChange: () => { A.changed(); paintExtra(); } }));
        if (q.extra.enabled) extraBox.append(h('div', { style: { margin: '12px 0 0 44px' } }, A.field('Pergunta do campo', A.input(q.extra, 'label')), A.field('Texto de exemplo', A.input(q.extra, 'placeholder')), A.toggle(q.extra, 'required', 'Obrigatório')));
      };
      paintExtra(); box.append(h('div', { style: { marginBottom: '12px' } }, extraBox));
    }
    if (!(E.TYPES[q.type] || {}).auto || (q.extra && q.extra.enabled) || q.type === 'multiple') box.append(A.field('Texto do botão', A.input(q, 'buttonLabel', { placeholder: 'Continuar', cls: 'sm' })));
    box.append(A.field('Nome do campo no CRM / webhook', keyIn, 'É assim que a resposta chega no CRM/n8n (em <span class="mono">answers.' + A.esc(q.key || 'chave') + '</span>). Use só letras, números e _.'));

    box.append(h('div', { class: 'section-title' }, A.icon('branch'), 'Lógica condicional'));
    box.append(logicEditor(q, ctx));
    return box;
  }
  function uniqueKeyExcept(base, id) {
    base = base || 'pergunta'; let k = base, n = 1;
    while (W.cfg.questions.some((q) => q.key === k && q.id !== id)) k = `${base}_${++n}`;
    return k;
  }

  function optionsEditor(q, ctx) {
    const box = h('div', { class: 'f' });
    const paint = () => {
      box.innerHTML = '';
      const table = h('div', { class: 'opts-table' }, h('div', { class: 'opt-row head' }, h('span'), h('span'), h('span', null, 'Opções de resposta'), h('span', { class: 'pts' }, 'Pontos'), h('span', { title: 'Número usado em regras do tipo "maior que"' }, 'Valor'), h('span')));
      let dragFrom = null;
      q.options.forEach((o, i) => {
        const row = h('div', { class: 'opt-row', draggable: 'true' },
          h('span', { class: 'drag', title: 'Arraste para reordenar' }, A.icon('drag')), h('span', { class: 'k' }, String.fromCharCode(65 + i)),
          A.input(o, 'label', { placeholder: `Opção ${i + 1}` }), A.input(o, 'points', { type: 'number', cls: 'pts' }), A.input(o, 'value', { placeholder: '—' }),
          h('button', { class: 'btn sm ghost icon', title: 'Remover', onclick: () => { if (q.options.length <= 1) return; q.options.splice(i, 1); A.changed(); paint(); } }, A.icon('x')));
        row.addEventListener('dragstart', (e) => { if (e.target.tagName === 'INPUT') return e.preventDefault(); dragFrom = i; });
        row.addEventListener('dragover', (e) => e.preventDefault());
        row.addEventListener('drop', () => { if (dragFrom == null || dragFrom === i) return; q.options.splice(i, 0, q.options.splice(dragFrom, 1)[0]); A.changed(); paint(); });
        row.querySelector('input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { q.options.splice(i + 1, 0, opt('')); A.changed(); paint(); box.querySelectorAll('.opt-row:not(.head) input')[(i + 1) * 3]?.focus(); } });
        table.append(row);
      });
      box.append(table, h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn sm', onclick: () => { q.options.push(opt(`Opção ${q.options.length + 1}`)); A.changed(); paint(); } }, A.icon('plus'), 'Adicionar opção'),
        h('button', { class: 'btn sm ghost', onclick: () => bulk() }, 'Colar várias de uma vez'),
        h('div', { class: 'spacer' }), h('span', { class: 'small muted' }, 'Enter cria nova opção')));
    };
    function bulk() {
      const st = { text: q.options.map((o) => o.label).join('\n') };
      A.modal({ title: 'Editar opções em lote', body: h('div', null, h('p', { class: 'muted', style: { marginTop: 0 } }, 'Uma opção por linha. As opções que já existem mantêm pontos e lógica.'), A.area(st, 'text', { rows: 10 })),
        foot: (c) => [h('button', { class: 'btn', onclick: c }, 'Cancelar'), h('button', { class: 'btn primary', onclick: () => {
          const lines = st.text.split('\n').map((l) => l.trim()).filter(Boolean);
          q.options = lines.map((l, i) => { const ex = q.options.find((o) => o.label === l) || q.options[i]; return ex ? Object.assign(ex, { label: l }) : opt(l); });
          A.changed(); paint(); c(); ctx.paintEdit();
        } }, 'Aplicar')] });
    }
    paint();
    return box;
  }

  function contactEditor(q) {
    const box = h('div', { class: 'f' });
    const FT = [['name', 'Nome'], ['phone', 'WhatsApp / telefone'], ['email', 'E-mail'], ['state', 'Estado (lista)'], ['text', 'Texto'], ['cpf', 'CPF'], ['number', 'Número'], ['select', 'Lista de opções'], ['textarea', 'Texto longo']];
    const paint = () => {
      box.innerHTML = '';
      box.append(h('div', { class: 'lbl' }, 'Campos desta tela'));
      q.fields.forEach((f, i) => {
        const card = h('div', { class: 'rule' },
          h('div', { class: 'row', style: { marginBottom: '8px' } }, A.typeIcon(f.type === 'select' ? 'dropdown' : f.type, 'ico'), h('b', { class: 'grow' }, f.label || 'Campo'),
            h('button', { class: 'btn xs ghost icon', title: 'Subir', onclick: () => { if (i) { q.fields.splice(i - 1, 0, q.fields.splice(i, 1)[0]); A.changed(); paint(); } } }, A.icon('up')),
            h('button', { class: 'btn xs ghost icon', title: 'Remover', onclick: () => { q.fields.splice(i, 1); A.changed(); paint(); } }, A.icon('trash'))),
          h('div', { class: 'grid2' }, A.field('Tipo', A.select(f, 'type', FT, { onChange: paint })), A.field('Rótulo', A.input(f, 'label'))),
          h('div', { class: 'grid2' }, A.field('Texto de exemplo', A.input(f, 'placeholder')), A.field('Nome no CRM', A.input(f, 'key', { mono: true, trim: true }))),
          f.type === 'select' ? A.field('Opções (uma por linha)', A.area(f, 'choices', { rows: 3 })) : null,
          h('div', { class: 'row wrap', style: { gap: '18px' } }, A.toggle(f, 'required', 'Obrigatório'), f.type === 'state' ? A.toggle(f, 'abroad', 'Opção "Moro fora do Brasil"') : null,
            f.type === 'name' ? A.toggle(f, 'requireFull', 'Exigir nome e sobrenome', null, { invert: false }) : null));
        if (f.type === 'name' && f.requireFull === undefined) f.requireFull = true;
        box.append(card);
      });
      box.append(h('button', { class: 'btn sm', onclick: () => { q.fields.push({ key: uid('campo_').slice(0, 12), type: 'text', label: 'Novo campo', placeholder: '', required: false }); A.changed(); paint(); } }, A.icon('plus'), 'Adicionar campo'));
      const hasLead = q.fields.some((f) => ['phone', 'email'].includes(f.type));
      box.append(A.callout(hasLead ? '<b>Evento de Lead:</b> dispara assim que a pessoa preencher um WhatsApp ou e-mail válido e avançar. Se ela já estiver qualificada nesse momento, dispara também o evento de <b>Lead Qualificado</b>.' : 'Adicione um campo de WhatsApp ou e-mail para que esta tela identifique o lead.', hasLead ? 'ok' : 'warn'));
    };
    paint();
    return box;
  }

  function targetOptions(q) {
    const idx = qIndex(q.id);
    return [['', '— Próxima pergunta (padrão) —']]
      .concat(W.cfg.questions.map((x, i) => [x.id, qTitle(x, i)]).filter((_, i) => i !== idx))
      .concat(W.cfg.endings.map((e) => ['end:' + e.id, '🏁 Tela final: ' + (e.name || e.title)]))
      .concat([['end', '🏁 Encerrar (tela final automática pelas regras)']]);
  }

  function logicEditor(q, ctx) {
    const box = h('div', { class: 'stack' });
    const idx = qIndex(q.id);
    const before = W.cfg.questions.slice(0, idx).filter((x) => x.type !== 'statement');
    const upToMe = W.cfg.questions.slice(0, idx + 1).filter((x) => x.type !== 'statement');
    const L = q.logic;

    // 1) lógica rápida por resposta
    if (['single', 'yesno', 'dropdown'].includes(q.type)) {
      const quick = h('div', { class: 'logic-box' }, h('div', { class: 'logic-title' }, A.icon('branch'), 'Próxima pergunta conforme a resposta'),
        h('div', { class: 'help', style: { marginBottom: '10px' } }, 'Escolha para onde cada resposta leva. Deixe "Próxima pergunta" para seguir a ordem normal.'));
      for (const o of q.options || []) {
        const j = L.jumps.find((x) => x.quick && x.when && x.when.items[0] && x.when.items[0].value && x.when.items[0].value[0] === o.id && x.when.items.length === 1);
        const sel = h('select', { class: 'in sm' }, targetOptions(q).map(([v, l]) => h('option', { value: v, selected: (j ? j.to : '') === v }, l)));
        sel.onchange = () => {
          L.jumps = L.jumps.filter((x) => x !== j);
          if (sel.value) L.jumps.unshift({ quick: true, when: { op: 'and', items: [{ q: q.id, cmp: 'in', value: [o.id] }] }, to: sel.value });
          A.changed('list'); ctx.paintEdit();
        };
        quick.append(h('div', { class: 'row', style: { marginBottom: '6px' } }, h('span', { class: 'grow small', style: { fontWeight: 600 } }, '→ ', o.label), h('div', { style: { width: '55%' } }, sel)));
      }
      box.append(quick);
    }

    // 2) regras avançadas
    const adv = L.jumps.filter((j) => !j.quick);
    const rules = h('div', { class: 'logic-box' }, h('div', { class: 'logic-title' }, A.icon('bolt'), 'Regras avançadas de salto'),
      h('div', { class: 'help', style: { marginBottom: '10px' } }, 'Combine respostas de várias perguntas. As regras são testadas de cima para baixo — a primeira verdadeira decide para onde ir.'));
    adv.forEach((j, n) => {
      const sel = h('select', { class: 'in' }, targetOptions(q).slice(1).map(([v, l]) => h('option', { value: v, selected: j.to === v }, l)));
      if (!j.to) j.to = sel.value;
      sel.onchange = () => { j.to = sel.value; A.changed(); };
      rules.append(h('div', { class: 'rule' }, h('div', { class: 'rule-head' }, `Regra ${n + 1}`, h('div', { class: 'spacer' }),
        h('button', { class: 'btn xs ghost icon', onclick: () => { L.jumps.splice(L.jumps.indexOf(j), 1); A.changed('list'); ctx.paintEdit(); } }, A.icon('trash'))),
        A.condBuilder(j.when, { fields: upToMe, score: true, qualified: true }), h('div', { class: 'rule-then' }, 'então ir para', sel)));
    });
    rules.append(h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { L.jumps.push({ when: { op: 'and', items: [] }, to: '' }); A.changed('list'); ctx.paintEdit(); } }, A.icon('plus'), 'Nova regra'),
      h('div', { class: 'spacer' }), h('span', { class: 'small muted', style: { whiteSpace: 'nowrap' } }, 'Caso nenhuma valha:'),
      (() => { const s = h('select', { class: 'in sm', style: { width: '210px' } }, targetOptions(q).map(([v, l]) => h('option', { value: v, selected: (L.defaultTo || '') === v }, l))); s.onchange = () => { if (s.value) L.defaultTo = s.value; else delete L.defaultTo; A.changed('list'); }; return s; })()));
    box.append(rules);

    // 3) exibição condicional
    const showBox = h('div', { class: 'logic-box' });
    const paintShow = () => {
      showBox.innerHTML = '';
      const on = !!(L.showIf && L.showIf.items);
      const t = { on };
      showBox.append(h('div', { class: 'logic-title' }, A.icon('eye'), 'Exibir esta pergunta somente se...'),
        h('div', { class: 'help', style: { marginBottom: '10px' } }, 'Se a condição não for atendida, a pergunta é pulada automaticamente (suprimida).'),
        before.length ? A.toggle(t, 'on', 'Ativar exibição condicional', null, { onChange: () => { L.showIf = t.on ? { op: 'and', items: [] } : null; A.changed('list'); paintShow(); } }) : h('div', { class: 'small muted' }, 'Disponível a partir da 2ª pergunta.'));
      if (on) showBox.append(h('div', { style: { marginTop: '10px' } }, A.condBuilder(L.showIf, { fields: before, score: true })));
    };
    paintShow();
    box.append(showBox);
    return box;
  }

  /* ---------- aba: qualificação ---------- */
  A.TABS.qualify = (body) => {
    const scroll = h('div', { class: 'ws-scroll' });
    const page = h('div', { class: 'page', style: { maxWidth: '1280px' } });
    scroll.append(page); body.append(scroll);
    const c = W.cfg;
    const choiceQs = c.questions.filter((q) => E.hasOptions(q));
    const left = h('div', { class: 'stack' });
    const sim = h('div', { class: 'sim-result' });
    const answers = {};
    page.append(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Qualificação'), h('p', null, 'Defina quem é lead qualificado, a pontuação de cada resposta e teste no simulador.'))),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0,1.5fr) minmax(320px,1fr)', gap: '18px', alignItems: 'start' } }, left, sim));

    // regra
    const ruleCard = h('div', { class: 'card' });
    const paintRule = () => {
      ruleCard.innerHTML = '';
      ruleCard.append(h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'Regra de lead qualificado'), h('p', null, 'Quando verdadeira, o lead recebe status "qualificado", dispara o evento e pode ir para a tela de agendamento.')),
        A.toggle(c.qualification, 'enabled', '', null, { onChange: () => { A.changed(); paintRule(); runSim(); } })));
      if (c.qualification.enabled) ruleCard.append(h('div', { class: 'card-pad' },
        A.field('Quando disparar o evento de Lead Qualificado', A.select(c.qualification, 'timing', [['complete', 'Só quando terminar o formulário (recomendado)'], ['asap', 'Assim que a regra for atendida, mesmo no meio']]),
          'O evento de <b>Lead</b> sempre dispara assim que a pessoa informa nome e WhatsApp. O de <b>Lead Qualificado</b> só vai para quem se enquadrar na regra abaixo.'),
        A.condBuilder(c.qualification.rule, { fields: c.questions.filter((q) => q.type !== 'statement'), score: true, onChange: runSim }),
        h('div', { class: 'help', style: { marginTop: '10px' }, html: 'Dica: misture respostas e pontuação. Ex.: <b>parcela a partir de R$1.000 OU reserva a partir de R$50 mil</b>, E prazo diferente de "apenas pesquisando".' })));
    };
    paintRule();

    // pontuação
    const scoreCard = h('div', { class: 'card' });
    const paintScore = () => {
      scoreCard.innerHTML = '';
      const max = choiceQs.reduce((s, q) => s + (q.type === 'multiple' ? (q.options || []).reduce((a, o) => a + Math.max(0, Number(o.points) || 0), 0) : Math.max(0, ...(q.options || []).map((o) => Number(o.points) || 0))), 0);
      scoreCard.append(h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'Pontuação das respostas'), h('p', null, `Pontuação máxima possível: ${max} pontos`)),
        A.toggle(c.scoring, 'enabled', '', null, { onChange: () => { A.changed(); paintScore(); runSim(); } })));
      if (!c.scoring.enabled) return;
      const pad = h('div', { class: 'card-pad' });
      for (const q of choiceQs) {
        pad.append(h('div', { style: { marginBottom: '14px' } }, h('div', { class: 'lbl' }, qTitle(q)),
          h('div', { class: 'opts-table' }, (q.options || []).map((o) => h('div', { class: 'opt-row', style: { gridTemplateColumns: '1fr 90px' } }, h('span', { class: 'small' }, o.label), A.input(o, 'points', { type: 'number', cls: 'pts sm', onChange: runSim }))))));
      }
      pad.append(h('div', { class: 'section-title' }, 'Classificação por faixa de pontos'));
      c.scoring.classes = c.scoring.classes || [];
      const cls = h('div');
      const paintCls = () => {
        cls.innerHTML = '';
        c.scoring.classes.forEach((k, i) => cls.append(h('div', { class: 'row', style: { marginBottom: '6px' } }, A.color(k, 'color'), A.input(k, 'label', { placeholder: 'Ex.: Quente', cls: 'sm' }),
          h('span', { class: 'small muted', style: { whiteSpace: 'nowrap' } }, 'a partir de'), h('div', { style: { width: '90px' } }, A.input(k, 'min', { type: 'number', cls: 'sm', onChange: runSim })), h('span', { class: 'small muted' }, 'pts'),
          h('button', { class: 'btn sm ghost icon', onclick: () => { c.scoring.classes.splice(i, 1); A.changed(); paintCls(); } }, A.icon('x')))));
        cls.append(h('button', { class: 'btn sm', onclick: () => { c.scoring.classes.push({ label: '', min: 0, color: '#6D5EF5' }); A.changed(); paintCls(); } }, A.icon('plus'), 'Adicionar faixa'));
      };
      paintCls();
      pad.append(cls, h('div', { class: 'help', style: { marginTop: '10px' } }, 'A classificação vai para o CRM no campo <span class="mono">classification</span> e aparece nas respostas.'));
      scoreCard.append(pad);
    };
    paintScore();
    left.append(ruleCard, scoreCard);

    // simulador
    function runSim() {
      sim.innerHTML = '';
      const ev = E.evaluate(c, answers);
      const ctx = E.makeCtx(c, answers);
      const ending = E.selectEnding(c, Object.assign(ctx, { qualified: ev.qualified }), null);
      const card = h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', null, 'Simulador'), h('div', { class: 'spacer' }), h('button', { class: 'btn xs ghost', onclick: () => { for (const k in answers) delete answers[k]; runSim(); } }, 'Limpar')));
      const pad = h('div', { class: 'card-pad' });
      pad.append(h('div', { class: 'row', style: { marginBottom: '14px', alignItems: 'flex-end' } },
        h('div', null, h('div', { class: 'small muted' }, 'Pontuação'), h('div', { class: 'score-big' }, ev.score)),
        h('div', { class: 'spacer' }),
        h('div', { style: { textAlign: 'right' } }, ev.classification ? h('span', { class: 'badge accent' }, ev.classification) : null, ' ',
          c.qualification.enabled ? (ev.qualified ? h('span', { class: 'badge ok' }, '✓ Qualificado') : h('span', { class: 'badge bad' }, '✗ Não qualificado')) : h('span', { class: 'badge' }, 'Regra desativada'),
          h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Tela final: ', h('b', null, ending ? ending.name || ending.title : '—')))));
      const path = new Set(E.computePath(c, answers).path);
      for (const q of c.questions) {
        if (q.type === 'statement') continue;
        const on = path.has(q.id);
        let ctl;
        if (E.hasOptions(q) || q.type === 'state') {
          const opts = E.hasOptions(q) ? q.options.map((o) => [o.id, `${o.label}${Number(o.points) ? ` (${o.points} pts)` : ''}`]) : BR.STATES.map((s) => [s.uf, s.name]);
          ctl = h('select', { class: 'in sm' }, h('option', { value: '' }, '—'), opts.map(([v, l]) => h('option', { value: v, selected: (Array.isArray(answers[q.id]) ? answers[q.id][0] : answers[q.id]) === v }, l)));
          ctl.onchange = () => { if (ctl.value) answers[q.id] = q.type === 'multiple' ? [ctl.value] : ctl.value; else delete answers[q.id]; runSim(); };
        } else if (q.type === 'contact') {
          const filled = !!answers[q.id];
          ctl = h('button', { class: 'btn sm' + (filled ? ' accent' : '') }, filled ? '✓ Preenchido' : 'Preencher teste');
          ctl.onclick = () => { if (filled) delete answers[q.id]; else { answers[q.id] = {}; for (const f of q.fields || []) answers[q.id][f.key] = { name: 'Maria Teste', phone: '(48) 99999-0000', email: 'maria@teste.com', state: 'SC' }[f.type] || 'teste'; } runSim(); };
        } else {
          ctl = h('input', { class: 'in sm', value: answers[q.id] == null ? '' : answers[q.id], placeholder: 'resposta' });
          ctl.onchange = () => { if (ctl.value) answers[q.id] = ['number', 'money', 'rating', 'nps'].includes(q.type) ? Number(ctl.value) : ctl.value; else delete answers[q.id]; runSim(); };
        }
        pad.append(h('div', { class: 'sim-q', style: { opacity: on ? 1 : 0.4 } }, h('span', { title: on ? '' : 'Esta pergunta não aparece com as respostas atuais' }, qTitle(q)), ctl));
      }
      card.append(pad); sim.append(card);
    }
    runSim();
    // recalcula o simulador quando regras/pontos mudam
    let last = JSON.stringify([c.qualification, c.scoring, c.questions.map((q) => q.options)]);
    const timer = setInterval(() => {
      if (!sim.isConnected) return clearInterval(timer);
      const now = JSON.stringify([c.qualification, c.scoring, c.questions.map((q) => q.options)]);
      if (now !== last) { last = now; runSim(); }
    }, 400);
  };

  /* ---------- aba: telas finais ---------- */
  A.TABS.endings = (body) => {
    const list = h('div', { class: 'col col-list' });
    const edit = h('div', { class: 'col col-edit' });
    body.append(h('div', { class: 'builder' }, list, edit, previewPane()));
    const c = W.cfg;
    if (!c.endings.find((e) => e.id === W.endSel)) W.endSel = (c.endings[0] || {}).id;
    const paintList = () => {
      list.innerHTML = '';
      list.append(h('div', { class: 'qlist-label' }, 'Ordem de prioridade'));
      c.endings.forEach((e, i) => list.append(h('div', { class: 'qitem' + (W.endSel === e.id ? ' on' : ''), onclick: () => { W.endSel = e.id; paintList(); paintEdit(); sendPreview('end:' + e.id); } },
        h('span', { class: 'ico', style: { background: e.type === 'calendar' ? '#0EA5E9' : e.type === 'redirect' ? '#64748B' : '#12A150' } }, A.icon(e.type === 'calendar' ? 'calendar' : e.type === 'redirect' ? 'ext' : 'flag')),
        h('div', { class: 'grow' }, h('div', { class: 't' }, h('span', { class: 'num' }, i + 1 + '.'), e.name || e.title || 'Tela final'),
          h('div', { class: 'flags' }, e.when && e.when.items && e.when.items.length ? h('span', null, 'Condição') : h('span', { class: 'gold' }, 'Padrão'))))));
      list.append(h('button', { class: 'btn add-q', onclick: () => {
        const e = { id: uid('e_'), name: 'Nova tela final', type: 'message', when: { op: 'and', items: [] }, title: 'Obrigado, {{primeiro_nome}}!', text: '', buttons: [], notices: [], redirect: { url: '', delay: 0, passParams: true }, calendar: { provider: 'calendly', url: '', height: 700 }, confirmation: { title: 'Reunião confirmada!', text: '', videoUrl: '', notice: '', buttons: [] } };
        const def = c.endings.findIndex((x) => !x.when || !x.when.items || !x.when.items.length);
        c.endings.splice(def >= 0 ? def : c.endings.length, 0, e); W.endSel = e.id; A.changed(); paintList(); paintEdit(); sendPreview('end:' + e.id);
      } }, A.icon('plus'), 'Nova tela final'));
      list.append(A.callout('A primeira tela cuja condição for verdadeira é exibida. A tela <b>Padrão</b> (sem condição) aparece quando nenhuma outra se aplica.', '', 'info'));
    };
    const paintEdit = () => {
      edit.innerHTML = '';
      const e = c.endings.find((x) => x.id === W.endSel);
      if (!e) return edit.append(h('div', { class: 'empty' }, h('h3', null, 'Nenhuma tela final'), 'Crie uma tela final para encerrar o formulário.'));
      edit.append(endingEditor(e, { paintList, paintEdit }));
    };
    W.onRefresh = (w) => { if (w === 'list' || w === true) paintList(); };
    paintList(); paintEdit();
    W.focus = W.endSel ? 'end:' + W.endSel : 'welcome';
  };

  function buttonsEditor(arr, label) {
    const box = h('div', { class: 'f' });
    const paint = () => {
      box.innerHTML = '';
      box.append(h('div', { class: 'lbl' }, label || 'Botões'));
      arr.forEach((b, i) => box.append(h('div', { class: 'rule' },
        h('div', { class: 'grid2' }, A.field('Texto', A.input(b, 'label')), A.field('Link (URL)', A.input(b, 'url', { placeholder: 'https://...', mono: true }))),
        h('div', { class: 'row wrap', style: { gap: '18px' } }, A.toggle(b, 'newTab', 'Abrir em nova aba'), A.toggle(b, 'passParams', 'Enviar nome/e-mail/telefone e UTMs no link'), h('div', { class: 'spacer' }),
          h('button', { class: 'btn xs ghost danger', onclick: () => { arr.splice(i, 1); A.changed(); paint(); } }, 'Remover')))));
      box.append(h('button', { class: 'btn sm', onclick: () => { arr.push({ label: 'Saiba mais', url: '', newTab: false, passParams: false }); A.changed(); paint(); } }, A.icon('plus'), 'Adicionar botão'));
    };
    paint();
    return box;
  }

  function noticesEditor(arr, fields) {
    const box = h('div', { class: 'f' });
    const paint = () => {
      box.innerHTML = '';
      box.append(h('div', { class: 'lbl' }, 'Avisos condicionais'), h('div', { class: 'help', style: { marginTop: '-2px', marginBottom: '8px' } }, 'Ex.: se a pessoa decide com o cônjuge, mostrar "Traga quem decide com você para a reunião".'));
      arr.forEach((n, i) => {
        n.when = n.when || { op: 'and', items: [] };
        box.append(h('div', { class: 'rule' }, A.field('Texto do aviso', A.input(n, 'text')), A.condBuilder(n.when, { fields, score: true, qualified: true }),
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('div', { class: 'spacer' }), h('button', { class: 'btn xs ghost danger', onclick: () => { arr.splice(i, 1); A.changed(); paint(); } }, 'Remover aviso'))));
      });
      box.append(h('button', { class: 'btn sm', onclick: () => { arr.push({ text: '', when: { op: 'and', items: [] } }); A.changed(); paint(); } }, A.icon('plus'), 'Adicionar aviso'));
    };
    paint();
    return box;
  }

  function endingEditor(e, ctx) {
    const c = W.cfg;
    const box = h('div');
    const fields = c.questions.filter((q) => q.type !== 'statement');
    const i = c.endings.indexOf(e);
    const more = h('button', { class: 'btn sm icon ghost' }, A.icon('dots'));
    more.onclick = () => A.menu(more, [
      { label: 'Subir prioridade', icon: 'up', onClick: () => { if (i > 0) { c.endings.splice(i - 1, 0, c.endings.splice(i, 1)[0]); A.changed(); ctx.paintList(); ctx.paintEdit(); } } },
      { label: 'Descer prioridade', icon: 'down', onClick: () => { if (i < c.endings.length - 1) { c.endings.splice(i + 1, 0, c.endings.splice(i, 1)[0]); A.changed(); ctx.paintList(); ctx.paintEdit(); } } },
      { label: 'Duplicar', icon: 'dup', onClick: () => { const x = clone(e); x.id = uid('e_'); x.name += ' (cópia)'; c.endings.splice(i + 1, 0, x); W.endSel = x.id; A.changed(); ctx.paintList(); ctx.paintEdit(); } },
      '-', { label: 'Excluir', icon: 'trash', danger: true, onClick: async () => {
        if (c.endings.length <= 1) return A.toast('O formulário precisa de pelo menos uma tela final', 'bad');
        if (await A.confirm('Excluir tela final?', `"${e.name}" será removida.`, 'Excluir', true)) { c.endings.splice(i, 1); W.endSel = c.endings[0].id; A.changed(); ctx.paintList(); ctx.paintEdit(); }
      } }
    ]);
    box.append(h('div', { class: 'ed-head' }, h('span', { class: 'badge' }, `Tela final ${i + 1}`), h('div', { class: 'spacer' }), more));
    box.append(A.field('Nome interno', A.input(e, 'name', { onChange: () => A.changed('list') })),
      A.field('Tipo', A.seg([['message', 'Mensagem', 'flag'], ['calendar', 'Agendamento', 'calendar'], ['redirect', 'Redirecionar', 'ext']], e.type, (v) => { e.type = v; A.changed('list'); ctx.paintEdit(); sendPreview('end:' + e.id); })));

    // condição
    const isDefault = !e.when || !e.when.items || !e.when.items.length;
    const whenBox = h('div', { class: 'logic-box', style: { marginBottom: '16px' } }, h('div', { class: 'logic-title' }, A.icon('branch'), 'Quando mostrar esta tela'));
    const mode = { custom: !isDefault || (e.when && e.when.custom) };
    const paintWhen = () => {
      whenBox.querySelectorAll('.wb').forEach((x) => x.remove());
      const wrap = h('div', { class: 'wb' });
      wrap.append(A.seg([['default', 'Padrão (quando nenhuma outra valer)'], ['custom', 'Somente quando...']], mode.custom ? 'custom' : 'default', (v) => {
        mode.custom = v === 'custom';
        if (!mode.custom) e.when = null; else e.when = e.when || { op: 'and', items: [{ q: '@qualified', cmp: 'eq', value: true }] };
        A.changed('list'); paintWhen();
      }));
      if (mode.custom) { e.when = e.when || { op: 'and', items: [] }; wrap.append(h('div', { style: { marginTop: '10px' } }, A.condBuilder(e.when, { fields, score: true, qualified: true }))); }
      whenBox.append(wrap);
    };
    paintWhen();
    box.append(whenBox);

    box.append(A.field('Título', A.area(e, 'title', { rows: 2, cls: 'in-title' }), 'Use <span class="mono">{{primeiro_nome}}</span> para personalizar com o nome do lead.'),
      A.field('Texto', A.area(e, 'text', { rows: 3 })));

    if (e.type === 'message') {
      box.append(A.field('Imagem (opcional)', A.upload(e, 'image')), A.field('Vídeo (YouTube, Vimeo ou MP4)', A.input(e, 'videoUrl', { placeholder: 'https://youtu.be/...', mono: true })),
        buttonsEditor(e.buttons, 'Botões de próximo passo'),
        h('div', { class: 'section-title' }, 'Redirecionamento automático (opcional)'),
        h('div', { class: 'grid2' }, A.field('Redirecionar para', A.input(e.redirect, 'url', { placeholder: 'https://... (deixe vazio para não redirecionar)', mono: true })), A.field('Depois de (segundos)', A.input(e.redirect, 'delay', { type: 'number', min: 1 }))),
        A.toggle(e.redirect, 'passParams', 'Repassar nome, e-mail, telefone e UTMs na URL'));
    }
    if (e.type === 'redirect') {
      box.append(A.callout('O visitante é levado para outra página assim que termina (ex.: página de obrigado com pixel, WhatsApp, checkout). Os eventos são disparados antes do redirecionamento.', '', 'info'),
        A.field('URL de destino', A.input(e.redirect, 'url', { placeholder: 'https://wa.me/55489... ou https://seusite.com/obrigado', mono: true })),
        h('div', { class: 'grid2' }, A.field('Esperar (segundos)', A.input(e.redirect, 'delay', { type: 'number', min: 0 }), '0 = imediato'), h('div')),
        A.toggle(e.redirect, 'passParams', 'Repassar nome, e-mail, telefone e UTMs na URL'));
    }
    if (e.type === 'calendar') {
      const cal = e.calendar;
      box.append(h('div', { class: 'section-title' }, 'Agenda'),
        A.field('Ferramenta', A.select(cal, 'provider', [['calendly', 'Calendly (recomendado — detecta o agendamento sozinho)'], ['google', 'Google Agenda (página de agendamento)'], ['iframe', 'Outra (Cal.com, TidyCal, etc. via link)']], { onChange: () => ctx.paintEdit() })),
        A.field('Link da agenda', A.input(cal, 'url', { mono: true, placeholder: cal.provider === 'calendly' ? 'https://calendly.com/seu-usuario/consultoria' : cal.provider === 'google' ? 'https://calendar.app.google/...' : 'https://...' }),
          cal.provider === 'calendly' ? 'Nome, e-mail, WhatsApp (pergunta 1 personalizada do Calendly) e UTMs são preenchidos automaticamente.' : cal.provider === 'google' ? 'No Google Agenda: crie uma <b>Página de agendamento</b> → Compartilhar → copie o link. Como o Google não avisa quando a pessoa agenda, mostramos um botão "Já escolhi meu horário".' : 'Mostramos o link dentro da página e um botão para a pessoa confirmar que agendou.'),
        h('div', { class: 'grid2' }, A.field('Altura da agenda (px)', A.input(cal, 'height', { type: 'number' })), A.field('Texto do botão de confirmação', A.input(cal, 'doneLabel', { placeholder: 'Já escolhi meu horário' }))),
        cal.provider === 'calendly' ? A.toggle(cal, 'showDoneButton', 'Mostrar também o botão "Já escolhi meu horário"', 'Normalmente não precisa: o Calendly avisa sozinho.') : null);
      box.append(h('div', { class: 'section-title' }, 'Avisos'), noticesEditor(e.notices, fields));
      const cf = e.confirmation;
      box.append(h('div', { class: 'section-title' }, 'Tela de confirmação (depois de agendar)', h('div', { class: 'spacer' }), h('button', { class: 'btn xs', onclick: () => sendPreview('confirm:' + e.id) }, A.icon('eye'), 'Ver na pré-visualização')),
        A.field('Título', A.input(cf, 'title', { onChange: () => sendPreview('confirm:' + e.id) })),
        A.field('Texto', A.area(cf, 'text', { rows: 3 })),
        A.field('Vídeo curto (YouTube, Vimeo ou MP4)', A.input(cf, 'videoUrl', { placeholder: 'https://youtu.be/... ou envie um MP4 abaixo', mono: true })),
        A.field('…ou envie o vídeo (MP4 até 12 MB)', A.upload(cf, 'videoUrl', { accept: 'video/mp4' })),
        A.field('Aviso final', A.input(cf, 'notice', { placeholder: 'Você vai receber uma confirmação no WhatsApp.' })),
        buttonsEditor(cf.buttons, 'Botões'),
        A.callout('Com o token do Calendly (aba Integrações), a tela mostra dia e horário marcados e o botão "Adicionar ao Google Agenda". Cada agendamento dispara o evento <b>Schedule</b> no pixel e o webhook <b>meeting.scheduled</b> para o CRM.', 'gold', 'calendar'));
    }
    if (e.type !== 'calendar') box.append(h('div', { class: 'section-title' }, 'Avisos'), noticesEditor(e.notices, fields));
    return box;
  }
})();
