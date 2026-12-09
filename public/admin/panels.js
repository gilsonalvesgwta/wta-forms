/* WTA Forms — painel: design, rastreamento, integrações, compartilhar, respostas e análise */
(function () {
  'use strict';
  const A = window.A, E = window.FormEngine;
  const { h, api, uid, W } = A;

  const page = (body, maxW) => { const s = h('div', { class: 'ws-scroll' }); const p = h('div', { class: 'page', style: { maxWidth: maxW || '1100px' } }); s.append(p); body.append(s); return p; };
  const head = (title, sub, ...right) => h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('p', null, sub) : null), h('div', { class: 'spacer' }), ...right);
  const card = (title, sub, ...kids) => h('div', { class: 'card', style: { marginBottom: '16px' } }, title ? h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, title), sub ? h('p', null, sub) : null)) : null, h('div', { class: 'card-pad' }, ...kids));

  /* ---------- design ---------- */
  const PRESETS = {
    midnight: { name: 'Noite dourada', primary: '#C9A45C', background: '#0E1116', text: '#F4F1EA', font: 'Plus Jakarta Sans', headingFont: 'Fraunces' },
    royal: { name: 'Royal', primary: '#8B7CF6', background: '#0D0B1E', text: '#ECEAFB', font: 'Sora', headingFont: 'Sora' },
    ocean: { name: 'Oceano', primary: '#3EC1D3', background: '#07182A', text: '#EAF6FA', font: 'Manrope', headingFont: 'Manrope' },
    forest: { name: 'Floresta', primary: '#9CCB7D', background: '#0F1A14', text: '#EEF3EA', font: 'DM Sans', headingFont: 'Fraunces' },
    clean: { name: 'Claro', primary: '#1F4BFF', background: '#F7F6F2', text: '#15161A', font: 'Inter', headingFont: 'Inter' },
    rose: { name: 'Rosé', primary: '#D9536F', background: '#FFF7F5', text: '#2A1418', font: 'Outfit', headingFont: 'Playfair Display' }
  };
  const FONTS = ['Plus Jakarta Sans', 'Inter', 'Manrope', 'DM Sans', 'Outfit', 'Sora', 'Poppins', 'Montserrat', 'Lato', 'Nunito', 'Fraunces', 'Playfair Display', 'Lora', 'Cormorant Garamond', 'DM Serif Display', 'Libre Baskerville'];

  A.TABS.design = (body) => {
    const edit = h('div', { class: 'col col-edit' });
    body.append(h('div', { class: 'builder no-list' }, edit, A.previewPane()));
    const t = W.cfg.theme, s = W.cfg.settings, seo = W.cfg.seo;
    const paint = () => {
      edit.innerHTML = '';
      edit.append(h('h3', { style: { fontSize: '17px', marginBottom: '16px' } }, 'Aparência'));
      edit.append(h('div', { class: 'section-title' }, 'Estilos prontos'),
        h('div', { class: 'presets' }, Object.entries(PRESETS).map(([k, p]) => h('button', { class: 'preset' + (t.preset === k ? ' on' : ''), style: { background: p.background, color: p.text }, onclick: () => {
          Object.assign(t, { preset: k, primary: p.primary, background: p.background, text: p.text, font: p.font, headingFont: p.headingFont }); A.changed(); paint();
        } }, h('span', { style: { fontFamily: p.headingFont } }, p.name), h('span', { class: 'sw' }, h('i', { style: { background: p.primary } }), h('i', { style: { background: p.text } }))))));
      edit.append(h('div', { class: 'section-title' }, 'Cores'),
        h('div', { class: 'grid3' }, A.field('Destaque (botões)', A.color(t, 'primary')), A.field('Fundo', A.color(t, 'background')), A.field('Texto', A.color(t, 'text'))),
        h('div', { class: 'section-title' }, 'Tipografia'),
        h('div', { class: 'grid2' }, A.field('Fonte dos títulos', A.select(t, 'headingFont', FONTS.map((f) => [f, f]))), A.field('Fonte do texto', A.select(t, 'font', FONTS.map((f) => [f, f])))),
        A.field('Arredondamento dos cantos', A.range(t, 'radius', 0, 28, 1, (v) => v + 'px')),
        A.field('Alinhamento', A.seg([['left', 'Esquerda'], ['center', 'Centralizado']], t.align || 'left', (v) => { t.align = v; A.changed(); })),
        h('div', { class: 'section-title' }, 'Imagem de fundo'),
        A.field(null, A.upload(t, 'bgImage', { onChange: paint }), 'Use uma foto larga (1920×1080). Ela fica atrás de todas as telas, com uma camada escura por cima para dar leitura.'),
        t.bgImage ? h('div', { class: 'grid2' }, A.field('Escurecimento da foto', A.range(t, 'bgOverlay', 0, 1, 0.02, (v) => Math.round(v * 100) + '%')), A.field('Desfoque', A.range(t, 'bgBlur', 0, 20, 1, (v) => v + 'px'))) : null,
        A.field('Logotipo (canto superior)', A.upload(t, 'logo')),
        h('div', { class: 'section-title' }, 'Experiência'),
        A.field('Indicador de progresso', A.seg([['steps', 'Etapa X de N'], ['bar', 'Só barra'], ['none', 'Nenhum']], s.progress || 'steps', (v) => { s.progress = v; A.changed(); })),
        s.progress !== 'none' ? A.field('Texto do progresso', A.input(s, 'progressLabel', { placeholder: 'Etapa {x} de {n}' }), '<span class="mono">{x}</span> = etapa atual, <span class="mono">{n}</span> = total') : null,
        h('div', { class: 'stack', style: { margin: '6px 0 16px' } },
          A.toggle(s, 'autoAdvance', 'Avançar sozinho ao clicar na resposta', 'Nas perguntas de escolha única, estado, avaliação e NPS'),
          A.toggle(s, 'allowBack', 'Permitir voltar para a pergunta anterior'),
          A.toggle(s, 'resume', 'Continuar de onde parou', 'Se a pessoa fechar e voltar no mesmo aparelho, retoma a pergunta onde estava'),
          A.toggle(s, 'keyboardHints', 'Mostrar dica "pressione Enter" no computador')),
        h('div', { class: 'grid2' }, A.field('Botão padrão', A.input(s, 'nextLabel', { placeholder: 'Continuar' })), A.field('Mensagem de resposta obrigatória', A.input(s, 'requiredMessage'))),
        h('div', { class: 'section-title' }, 'Compartilhamento (Facebook, WhatsApp)'),
        A.field('Título da página', A.input(seo, 'title'), 'Aparece na aba do navegador e na prévia do link.'),
        A.field('Descrição', A.area(seo, 'description', { rows: 2 })),
        A.field('Imagem de prévia (1200×630)', A.upload(seo, 'image')),
        h('div', { class: 'section-title' }, 'Status'),
        A.toggle(s, 'closed', 'Pausar formulário (não aceitar respostas)', null, { onChange: paint }),
        s.closed ? A.field('Mensagem exibida', A.input(s, 'closedMessage'), null, { cls: 'f', }) : null);
      [...edit.querySelectorAll('.color, .seg')].forEach(() => {});
    };
    paint();
    W.focus = W.focus || 'welcome';
  };

  /* ---------- rastreamento ---------- */
  A.TABS.tracking = (body) => {
    const p = page(body, 900);
    const t = W.cfg.tracking; t.events = t.events || {};
    p.append(head('Rastreamento', 'Pixels e tags carregam só no formulário publicado. Os eventos usam o mesmo ID no navegador e no servidor (sem duplicar).'));
    p.append(card('Meta (Facebook / Instagram)', 'Pixel no navegador + API de Conversões no servidor',
      h('div', { class: 'grid2' }, A.field('ID do Pixel', A.input(t, 'metaPixelId', { mono: true, trim: true, placeholder: '123456789012345' })), A.field('Código de evento de teste (opcional)', A.input(t, 'metaTestCode', { mono: true, trim: true, placeholder: 'TEST12345' }), 'Use só enquanto testa no Gerenciador de Eventos.')),
      A.field('Token da API de Conversões', A.input(t, 'metaCapiToken', { mono: true, trim: true, type: 'password', placeholder: 'EAAG...' }), 'Gerenciador de Eventos → seu Pixel → Configurações → API de Conversões → Gerar token. Fica guardado só no servidor (nunca vai para o navegador).'),
      t.metaPixelId && !t.metaCapiToken ? A.callout('Sem o token, os eventos vão só pelo navegador. Com bloqueadores de anúncio e iOS, isso perde de 20% a 40% das conversões. <b>Recomendado preencher.</b>', 'warn') : null,
      t.metaPixelId && t.metaCapiToken ? A.callout('Pixel + API de Conversões ativos. Enviamos e-mail, telefone, nome, estado (criptografados), IP, navegador, fbp e fbc para melhor correspondência.', 'ok', 'check') : null));
    p.append(card('Nomes dos eventos', 'Padrão do Meta: Lead, CompleteRegistration e Schedule. Nomes diferentes viram eventos personalizados.',
      h('div', { class: 'grid2' },
        A.field('Lead identificado', A.input(t.events, 'lead', { placeholder: 'Lead' }), 'Quando informa WhatsApp/e-mail válido.'),
        A.field('Lead qualificado', A.input(t.events, 'qualified', { placeholder: 'LeadQualificado' }), 'Quando é lead E atende a regra de qualificação.'),
        A.field('Formulário concluído', A.input(t.events, 'complete', { placeholder: 'CompleteRegistration' })),
        A.field('Reunião agendada', A.input(t.events, 'schedule', { placeholder: 'Schedule' })),
        A.field('Início do formulário (opcional)', A.input(t.events, 'start', { placeholder: 'vazio = não envia' }), 'Primeira resposta dada.')),
      A.callout('Dica para campanhas: otimize a campanha pelo evento <b>LeadQualificado</b> depois de ~50 conversões/semana. Assim o Meta procura gente parecida com quem tem perfil para comprar.', 'gold', 'bolt')));
    p.append(card('Google', null,
      h('div', { class: 'grid2' }, A.field('Google Tag Manager', A.input(t, 'gtmId', { mono: true, trim: true, placeholder: 'GTM-XXXXXXX' })), A.field('Google Analytics 4', A.input(t, 'ga4Id', { mono: true, trim: true, placeholder: 'G-XXXXXXXXXX' }))),
      h('div', { class: 'grid3' }, A.field('Google Ads (ID)', A.input(t, 'googleAdsId', { mono: true, trim: true, placeholder: 'AW-123456789' })), A.field('Rótulo conversão Lead', A.input(t, 'googleAdsLeadLabel', { mono: true, trim: true })), A.field('Rótulo conversão Qualificado', A.input(t, 'googleAdsQualifiedLabel', { mono: true, trim: true }))),
      h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer', fontWeight: 600 } }, 'Eventos enviados ao dataLayer (para usar no GTM)'),
        h('pre', { class: 'json', style: { marginTop: '10px' } }, `wta_form_start      → primeira resposta
wta_step            → cada pergunta respondida (question_key, step)
wta_lead            → lead identificado (inclui user_data p/ conversões otimizadas)
wta_qualified_lead  → lead qualificado
wta_form_complete   → terminou o formulário
wta_schedule        → agendou a reunião

Campos: event_id, response_id, form_id, form_name, score, qualified,
classification, utm_source, utm_campaign, utm_content, utm_term`))));
    p.append(card('TikTok', null, A.field('ID do Pixel do TikTok', A.input(t, 'tiktokPixelId', { mono: true, trim: true }))));
    p.append(card('Código personalizado no <head>', 'Para outras ferramentas (Hotjar, Clarity, Kwai...). Cuidado: o código roda no formulário publicado.', A.area(t, 'customHead', { rows: 5, mono: true, placeholder: '<script>...</script>' })));
    p.append(card('Dados coletados automaticamente em cada resposta', null, h('div', { class: 'small', style: { lineHeight: 1.8 }, html:
      '<b>UTMs:</b> utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id (guardamos o primeiro clique por 30 dias)<br>' +
      '<b>IDs de clique:</b> fbclid, gclid, gbraid, wbraid, ttclid, msclkid e qualquer outro parâmetro da URL<br>' +
      '<b>Cookies:</b> _fbp, _fbc (criado a partir do fbclid), _ga, _ttp<br>' +
      '<b>Página:</b> URL completa, página de origem (referrer), origem inferida quando não há UTM<br>' +
      '<b>Aparelho:</b> celular/computador, sistema, navegador (inclui app do Facebook/Instagram), idioma, fuso, tela, IP' })));
  };

  /* ---------- integrações ---------- */
  const HOOK_PRESETS = [
    ['n8n', 'n8n', 'https://n8n.seudominio.com.br/webhook/...'], ['crm', 'CRM WTA', 'https://crm.seudominio.com.br/api/webhooks/...'],
    ['make', 'Make', 'https://hook.us1.make.com/...'], ['zapier', 'Zapier', 'https://hooks.zapier.com/hooks/catch/...'], ['other', 'Outro', 'https://...']
  ];
  A.TABS.integrations = (body) => {
    const p = page(body, 1000);
    const integ = W.cfg.integrations;
    const EV = W.form.events || {};
    p.append(head('Integrações', 'Cada evento envia todas as respostas, contato, pontuação, status e dados de rastreamento para o seu CRM, n8n, Make ou Zapier.'));
    const list = h('div');
    const paint = () => {
      list.innerHTML = '';
      if (!integ.webhooks.length) list.append(h('div', { class: 'card card-pad empty', style: { marginBottom: '16px' } }, A.icon('plug'), h('h3', null, 'Nenhuma integração ainda'), h('div', null, 'Adicione um webhook para mandar os leads para o CRM ou n8n em tempo real.')));
      integ.webhooks.forEach((w, i) => {
        w.events = w.events || (W.form.defaultEvents || []).slice(); w.headers = w.headers || [];
        const result = h('div');
        const hdrs = h('div');
        const paintH = () => { hdrs.innerHTML = ''; w.headers.forEach((x, j) => hdrs.append(h('div', { class: 'row', style: { marginBottom: '6px' } }, A.input(x, 'key', { placeholder: 'Nome (ex.: Authorization)', mono: true, cls: 'sm' }), A.input(x, 'value', { placeholder: 'Valor', mono: true, cls: 'sm' }), h('button', { class: 'btn sm ghost icon', onclick: () => { w.headers.splice(j, 1); A.changed(); paintH(); } }, A.icon('x'))))); hdrs.append(h('button', { class: 'btn xs', onclick: () => { w.headers.push({ key: '', value: '' }); A.changed(); paintH(); } }, A.icon('plus'), 'Cabeçalho')); };
        paintH();
        list.append(h('div', { class: 'card', style: { marginBottom: '16px' } },
          h('div', { class: 'card-head' }, h('span', { class: 'badge ' + (w.active !== false ? 'ok dot' : '') }, w.active !== false ? 'Ativo' : 'Pausado'), h('b', { class: 'grow' }, w.name || 'Webhook'),
            A.toggle(w, 'active', '', null, { onChange: paint }), h('button', { class: 'btn sm ghost danger', onclick: async () => { if (await A.confirm('Remover integração?', `"${w.name}" deixará de receber leads.`, 'Remover', true)) { integ.webhooks.splice(i, 1); A.changed(); paint(); } } }, A.icon('trash'))),
          h('div', { class: 'card-pad' },
            h('div', { class: 'grid2' }, A.field('Nome', A.input(w, 'name')), A.field('URL do webhook', A.input(w, 'url', { mono: true, trim: true, placeholder: w.placeholder || 'https://...' }))),
            A.field('Enviar quando', h('div', { class: 'grid2' }, Object.entries(EV).map(([k, label]) => {
              const st = { on: w.events.includes(k) };
              return A.toggle(st, 'on', label, h('span', { class: 'mono' }, k), { onChange: () => { w.events = w.events.filter((x) => x !== k); if (st.on) w.events.push(k); A.changed(); } });
            }))),
            h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer', fontWeight: 600, marginBottom: '8px' } }, 'Cabeçalhos HTTP (autenticação)'), hdrs),
            h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'btn sm', onclick: async () => {
              await A.saveNow(); result.innerHTML = '<span class="small muted">Enviando teste...</span>';
              try {
                const r = await api('POST', `/api/forms/${W.form.id}/webhooks/test`, { url: w.url, headers: w.headers, event: w.events[0] || 'lead.created' });
                result.innerHTML = '';
                result.append(h('div', { class: 'callout ' + (r.ok ? 'ok' : 'warn'), style: { marginTop: '12px' } }, A.icon(r.ok ? 'check' : 'info'), h('div', { class: 'grow' }, h('b', null, r.ok ? `Recebido! (HTTP ${r.status}, ${r.ms}ms)` : `Falhou: ${r.status ? 'HTTP ' + r.status : r.body}`),
                  r.body && r.ok ? h('div', { class: 'mono small' }, String(r.body).slice(0, 200)) : null)), h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer' } }, 'Ver dados enviados'), h('pre', { class: 'json' }, JSON.stringify(r.payload, null, 2))));
              } catch (e) { result.innerHTML = ''; A.toast(e.message, 'bad'); }
            } }, A.icon('send'), 'Enviar teste'), h('span', { class: 'small muted' }, 'Usa a última resposta real deste formulário (ou dados de exemplo).')),
            result)));
      });
    };
    paint();
    const addBtn = h('button', { class: 'btn primary' }, A.icon('plus'), 'Adicionar webhook');
    addBtn.onclick = () => A.menu(addBtn, HOOK_PRESETS.map(([k, name, ph]) => ({ label: name, icon: 'plug', onClick: () => { integ.webhooks.push({ id: uid('w_'), name, url: '', events: (W.form.defaultEvents || []).slice(), headers: [], active: true, placeholder: ph }); A.changed(); paint(); } })));
    p.append(list, h('div', { style: { marginBottom: '24px' } }, addBtn));

    p.append(card('Calendly', 'Para mostrar dia/horário marcados e enviar ao CRM',
      A.field('Token de acesso pessoal', A.input(integ, 'calendlyToken', { type: 'password', mono: true, trim: true, placeholder: 'eyJraWQ...' }), 'Calendly → Integrações → API e Webhooks → Gerar token. Opcional: sem ele, o agendamento é registrado mesmo assim, mas sem o horário.')));
    p.append(card('Recuperação de abandono', 'Para chamar no WhatsApp quem deixou o contato e parou no meio',
      A.field('Considerar abandono depois de (minutos)', A.input(integ, 'abandonMinutes', { type: 'number', min: 2 }), 'Dispara o evento <span class="mono">lead.abandoned</span> com tudo que a pessoa respondeu até ali e a última pergunta vista.')));

    const sample = h('pre', { class: 'json' }, 'Carregando...');
    p.append(card('Exemplo dos dados enviados', 'Formato JSON (POST). Campos principais: name, phone_e164, whatsapp, email, state, is_qualified, score, classification, answers.{chave}, utm_*, tracking.*', sample));
    api('GET', `/api/forms/${W.form.id}/payload-sample`).then((r) => { sample.textContent = JSON.stringify(r, null, 2); }).catch(() => {});

    const logBox = h('div');
    p.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'Histórico de envios'), h('p', null, 'Envios com falha são repetidos automaticamente (até 6 tentativas em ~8h).')),
      h('button', { class: 'btn sm', onclick: () => loadLogs() }, A.icon('refresh'), 'Atualizar')), logBox));
    const loadLogs = async () => {
      const r = await api('GET', `/api/forms/${W.form.id}/deliveries`);
      logBox.innerHTML = '';
      if (!r.rows.length) return logBox.append(h('div', { class: 'empty' }, 'Nenhum envio ainda.'));
      logBox.append(h('div', { class: 'table-wrap', style: { maxHeight: '460px' } }, h('table', { class: 't' },
        h('tr', null, h('th', null, 'Quando'), h('th', null, 'Destino'), h('th', null, 'Evento'), h('th', null, 'Lead'), h('th', null, 'Status'), h('th', null, '')),
        r.rows.map((d) => h('tr', null, h('td', null, A.fmtDate(d.created_at)), h('td', null, d.target_name), h('td', { class: 'mono' }, d.event), h('td', null, d.name || '—'),
          h('td', null, d.status === 'success' ? h('span', { class: 'badge ok' }, `OK ${d.last_code || ''}`) : d.status === 'failed' ? h('span', { class: 'badge bad', title: d.last_error }, 'Falhou') : h('span', { class: 'badge warn', title: d.last_error || '' }, d.attempts ? `Tentando (${d.attempts})` : 'Na fila')),
          h('td', { class: 'num' }, h('button', { class: 'btn xs', onclick: () => showDelivery(d.id) }, 'Detalhes'), ' ', d.status !== 'success' ? h('button', { class: 'btn xs', onclick: async () => { await api('POST', `/api/deliveries/${d.id}/retry`); A.toast('Reenviando...'); setTimeout(loadLogs, 1500); } }, 'Reenviar') : null))))));
    };
    loadLogs();
  };
  async function showDelivery(id) {
    const d = await api('GET', `/api/deliveries/${id}`);
    A.modal({ title: `Envio #${d.id} — ${d.event}`, wide: true, body: h('div', null,
      h('dl', { class: 'kv' }, h('dt', null, 'Destino'), h('dd', { class: 'mono' }, d.url), h('dt', null, 'Status'), h('dd', null, `${d.status} · ${d.attempts} tentativa(s) · HTTP ${d.last_code || '—'}`),
        d.last_error ? [h('dt', null, 'Erro'), h('dd', null, d.last_error)] : null, d.last_body ? [h('dt', null, 'Resposta'), h('dd', { class: 'mono' }, d.last_body.slice(0, 500))] : null),
      h('div', { class: 'lbl', style: { marginTop: '14px' } }, 'Dados enviados'), h('pre', { class: 'json' }, JSON.stringify(d.payload, null, 2))) });
  }

  /* ---------- compartilhar ---------- */
  A.TABS.share = (body) => {
    const p = page(body, 900);
    const f = W.form;
    p.append(head('Compartilhar', 'Link próprio deste formulário para usar nos anúncios.'));
    if (!f.isPublished) p.append(A.callout('Este formulário ainda é um <b>rascunho</b>. Clique em <b>Publicar</b> (canto superior direito) para o link funcionar.', 'warn'));
    const st = { slug: f.slug };
    const linkCode = h('code', null, A.publicUrl(f.slug));
    p.append(card('Link do formulário', null,
      h('div', { class: 'copy-box big-link' }, linkCode, h('button', { class: 'btn sm', onclick: () => A.copy(A.publicUrl(f.slug), 'Link copiado') }, A.icon('copy'), 'Copiar'), h('a', { class: 'btn sm', href: A.publicUrl(f.slug), target: '_blank' }, A.icon('ext'))),
      h('div', { class: 'f', style: { marginTop: '16px' } }, h('label', null, 'Personalizar o final do link'),
        h('div', { class: 'input-group' }, h('div', { class: 'prefix grow', style: { borderRadius: '9px 0 0 9px' } }, h('span', null, location.host + '/'), A.input(st, 'slug', { trim: true })),
          h('button', { class: 'btn', onclick: async () => {
            try { const r = await api('PUT', `/api/forms/${f.id}`, { slug: st.slug.toLowerCase() }); f.slug = r.slug; linkCode.textContent = A.publicUrl(f.slug); A.toast('Link atualizado'); utm(); }
            catch (e) { A.toast(e.message, 'bad'); }
          } }, 'Salvar')),
        h('div', { class: 'help' }, 'Atenção: se mudar o link de um formulário que já está em anúncios, o link antigo para de funcionar.'))));

    const fb = 'utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}&utm_id={{campaign.id}}';
    p.append(card('Parâmetros para anúncios do Facebook / Instagram', 'Cole no campo "Parâmetros de URL" do anúncio (nível do anúncio, em Rastreamento). O Meta troca as variáveis pelos nomes reais.',
      h('div', { class: 'copy-box' }, h('code', null, fb), h('button', { class: 'btn sm', onclick: () => A.copy(fb, 'Parâmetros copiados') }, A.icon('copy'), 'Copiar')),
      A.callout('Para saber qual promessa traz quem compra, dê nomes claros aos anúncios: ex. <b>P2-Renda-A</b>, <b>P2-Renda-B</b>. O nome do anúncio chega como <span class="mono">utm_content</span> e aparece na aba Análise.', 'gold', 'bolt')));

    const u = { utm_source: 'facebook', utm_medium: 'paid', utm_campaign: '', utm_content: '', utm_term: '' };
    const out = h('code');
    const utm = () => { const q = new URLSearchParams(); for (const k in u) if (u[k]) q.set(k, u[k]); out.textContent = A.publicUrl(f.slug) + (q.toString() ? '?' + q.toString() : ''); };
    const inputs = Object.keys(u).map((k) => A.field(k, A.input(u, k, { mono: true, onChange: utm })));
    utm();
    p.append(card('Gerador de link com UTM', 'Para links manuais: bio do Instagram, WhatsApp, e-mail, YouTube...',
      h('div', { class: 'grid3' }, inputs), h('div', { class: 'copy-box' }, out, h('button', { class: 'btn sm', onclick: () => A.copy(out.textContent, 'Link copiado') }, A.icon('copy'), 'Copiar'))));

    const embed = `<iframe src="${A.publicUrl(f.slug)}" style="width:100%;height:720px;border:0;border-radius:16px" allow="clipboard-write" loading="lazy"></iframe>`;
    p.append(card('Incorporar no seu site', 'Cole este código numa página (WordPress, Elementor, etc.).',
      h('pre', { class: 'json' }, embed), h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: () => A.copy(embed, 'Código copiado') }, A.icon('copy'), 'Copiar código')));
  };

  /* ---------- respostas ---------- */
  const FILTERS = [['', 'Todas', 'total'], ['lead', 'Leads', 'lead'], ['qualified', 'Qualificados', 'qualified'], ['not_qualified', 'Não qualificados', 'not_qualified'], ['scheduled', 'Agendados', 'scheduled'],
    ['partial_lead', 'Parou no meio (com contato)', 'partial_lead'], ['completed', 'Concluídas', 'completed'], ['no_contact', 'Sem contato', 'no_contact']];
  A.TABS.responses = (body) => {
    const p = page(body, 1320);
    const st = W.respFilter = W.respFilter || { status: '', q: '', from: '', to: '', utm_content: '', page: 1 };
    const filters = h('div', { class: 'filters' });
    const tableBox = h('div', { class: 'card' });
    const qs = () => { const q = new URLSearchParams(); for (const k of ['status', 'q', 'from', 'to', 'utm_content', 'page']) if (st[k]) q.set(k, st[k]); return q.toString(); };
    const search = A.input(st, 'q', { placeholder: 'Buscar por nome, WhatsApp ou e-mail', onChange: () => { clearTimeout(search.t); search.t = setTimeout(() => { st.page = 1; load(); }, 350); } });
    search.style.width = '300px';
    const from = A.input(st, 'from', { type: 'date', onChange: () => { st.page = 1; load(); } }); from.style.width = '150px';
    const to = A.input(st, 'to', { type: 'date', onChange: () => { st.page = 1; load(); } }); to.style.width = '150px';
    p.append(head('Respostas', 'Inclui respostas parciais: quem parou no meio também aparece aqui.',
      h('button', { class: 'btn', onclick: () => load() }, A.icon('refresh')),
      h('a', { class: 'btn', href: `/api/forms/${W.form.id}/export.csv?${qs()}`, onclick: (e) => { e.currentTarget.href = `/api/forms/${W.form.id}/export.csv?${qs()}`; } }, A.icon('download'), 'Exportar planilha')));
    p.append(h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, search, from, h('span', { class: 'muted' }, 'até'), to, st.utm_content ? h('span', { class: 'badge accent' }, 'Anúncio: ' + st.utm_content, h('button', { class: 'btn xs ghost icon', onclick: () => { st.utm_content = ''; A.rerender(); } }, A.icon('x'))) : null));
    p.append(filters, tableBox);
    const cfg = W.form.config;
    async function load() {
      let r;
      try { r = await api('GET', `/api/forms/${W.form.id}/responses?${qs()}`); } catch (e) { return A.toast(e.message, 'bad'); }
      filters.innerHTML = '';
      FILTERS.forEach(([v, label, key]) => filters.append(h('button', { class: 'fchip' + (st.status === v ? ' on' : ''), onclick: () => { st.status = v; st.page = 1; load(); } }, label, h('b', null, r.counts[key] || 0))));
      tableBox.innerHTML = '';
      if (!r.rows.length) return tableBox.append(h('div', { class: 'empty' }, A.icon('inbox'), h('h3', null, 'Nenhuma resposta encontrada'), h('div', null, st.status || st.q ? 'Tente outro filtro.' : 'Assim que alguém começar a responder, aparece aqui em tempo real.')));
      const clsColor = Object.fromEntries(((cfg.scoring || {}).classes || []).map((c) => [c.label, c.color]));
      tableBox.append(h('div', { class: 'table-wrap' }, h('table', { class: 't' },
        h('tr', null, h('th', null, 'Data'), h('th', null, 'Nome'), h('th', null, 'WhatsApp'), h('th', null, 'UF'), h('th', null, 'Status'), h('th', { class: 'num' }, 'Pontos'), h('th', null, 'Anúncio (utm_content)'), h('th', null, 'Progresso')),
        r.rows.map((x) => h('tr', { class: 'click', onclick: () => openResponse(x.id, load) },
          h('td', { title: A.fmtDate(x.created_at) }, A.fmtDate(x.created_at)),
          h('td', null, x.name ? h('b', null, x.name) : h('span', { class: 'muted' }, 'Sem contato'), x.email ? h('div', { class: 'small muted' }, x.email) : null),
          h('td', null, x.phone_e164 ? h('a', { class: 'wa', href: `https://wa.me/${x.phone_e164.replace(/\D/g, '')}`, target: '_blank', onclick: (e) => e.stopPropagation() }, A.svg(A.IC.whats), x.phone) : '—'),
          h('td', null, x.state || '—'),
          h('td', null, h('div', { class: 'row wrap', style: { gap: '4px' } },
            x.scheduled_at ? h('span', { class: 'badge info' }, 'Agendou') : null,
            x.is_lead ? (x.is_qualified ? h('span', { class: 'badge ok' }, 'Qualificado') : h('span', { class: 'badge' }, 'Não qualif.')) : null,
            x.status === 'completed' ? null : h('span', { class: 'badge warn', title: x.last_question ? 'Parou em: ' + x.last_question : '' }, 'Parcial'))),
          h('td', { class: 'num' }, h('b', null, x.score), x.classification ? h('div', null, h('span', { class: 'badge', style: { background: (clsColor[x.classification] || '#888') + '22', color: clsColor[x.classification] || '#555' } }, x.classification)) : null),
          h('td', { class: 'small' }, x.utm_content || h('span', { class: 'muted' }, '—'), x.utm_campaign ? h('div', { class: 'muted ellipsis', style: { maxWidth: '200px' } }, x.utm_campaign) : null),
          h('td', null, h('span', { class: 'prog' }, h('i', { style: { width: Math.min(100, x.status === 'completed' ? 100 : x.progress) + '%' } })), x.status !== 'completed' && x.last_question ? h('div', { class: 'small muted ellipsis', style: { maxWidth: '180px' } }, x.last_question) : null))))));
      const pages = Math.ceil(r.total / r.per);
      if (pages > 1) tableBox.append(h('div', { class: 'row', style: { padding: '12px 16px' } }, h('span', { class: 'small muted' }, `${r.total} respostas`), h('div', { class: 'spacer' }),
        h('button', { class: 'btn sm', disabled: st.page <= 1, onclick: () => { st.page--; load(); } }, 'Anterior'), h('span', { class: 'small' }, `${st.page} de ${pages}`),
        h('button', { class: 'btn sm', disabled: st.page >= pages, onclick: () => { st.page++; load(); } }, 'Próxima')));
    }
    load();
    const timer = setInterval(() => { if (!tableBox.isConnected) return clearInterval(timer); if (!document.querySelector('.drawer') && !document.hidden) load(); }, 30000);
  };

  async function openResponse(id, reload) {
    const d = await api('GET', `/api/responses/${id}`);
    const r = d.response;
    A.drawer((el, close) => {
      const tr = r.tracking || {}, meta = r.meta || {};
      const EVL = { 'response.started': 'Começou a responder', 'lead.created': 'Virou lead (deixou contato)', 'lead.qualified': 'Qualificado', 'response.completed': 'Concluiu o formulário', 'meeting.scheduled': 'Agendou reunião', 'lead.abandoned': 'Marcado como abandono' };
      el.append(h('div', { class: 'drawer-head' },
        h('div', { class: 'avatar', style: { width: '44px', height: '44px', fontSize: '16px', background: '#111' } }, (r.name || '?')[0].toUpperCase()),
        h('div', { class: 'grow' }, h('h3', { style: { fontSize: '18px' } }, r.name || 'Sem contato'),
          h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '6px' } },
            r.status === 'completed' ? h('span', { class: 'badge ok' }, 'Concluído') : h('span', { class: 'badge warn' }, 'Parcial'),
            r.is_lead ? (r.is_qualified ? h('span', { class: 'badge ok' }, '✓ Qualificado') : h('span', { class: 'badge' }, 'Não qualificado')) : h('span', { class: 'badge' }, 'Sem contato'),
            r.scheduled_at ? h('span', { class: 'badge info' }, 'Agendou') : null,
            h('span', { class: 'badge accent' }, `${r.score} pts${r.classification ? ' · ' + r.classification : ''}`))),
        h('button', { class: 'btn ghost icon', onclick: close }, A.icon('x'))));
      const b = h('div', { class: 'drawer-body' });
      el.append(b);
      b.append(h('div', { class: 'row wrap', style: { marginBottom: '16px' } },
        r.phone_e164 ? h('a', { class: 'btn', style: { color: '#0B7A3C' }, href: `https://wa.me/${r.phone_e164.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá ${(r.name || '').split(' ')[0]}, tudo bem?`)}`, target: '_blank' }, A.svg(A.IC.whats), 'Chamar no WhatsApp') : null,
        r.email ? h('a', { class: 'btn', href: `mailto:${r.email}` }, 'E-mail') : null,
        h('button', { class: 'btn', onclick: async () => { const x = await api('POST', `/api/responses/${r.id}/resend`, {}); A.toast(`Reenviado ao CRM (${x.event})`); } }, A.icon('send'), 'Reenviar ao CRM'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn ghost danger icon', title: 'Excluir', onclick: async () => { if (await A.confirm('Excluir resposta?', 'Esta resposta será apagada para sempre.', 'Excluir', true)) { await api('DELETE', `/api/responses/${r.id}`); close(); reload && reload(); } } }, A.icon('trash'))));
      if (r.meeting) {
        const m = r.meeting;
        b.append(A.callout(`<b>Reunião agendada</b>${m.start_time ? ' para ' + new Date(m.start_time).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''}${m.location ? '<br>' + A.esc(m.location) : ''}`, 'ok', 'calendar'));
      }
      b.append(h('div', { class: 'section-title' }, 'Respostas'));
      for (const qa of d.qa) b.append(h('div', { class: 'qa' + (qa.answered ? '' : ' skip') }, h('div', { class: 'q row' }, h('span', { class: 'grow' }, qa.title), qa.points != null ? h('span', { class: 'badge gold' }, `+${qa.points}`) : null),
        h('div', { class: 'a' }, qa.answered ? qa.answer : qa.visited ? 'Viu, mas não respondeu' : 'Não chegou nesta pergunta'), qa.extra ? h('div', { class: 'small', style: { marginTop: '4px', color: 'var(--ink2)' } }, '“' + qa.extra + '”') : null));
      b.append(h('div', { class: 'section-title' }, 'Origem e rastreamento'));
      const kv = h('dl', { class: 'kv' });
      const add = (k, v) => { if (v) kv.append(h('dt', null, k), h('dd', null, v)); };
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'gclid', 'source_inferred', 'referrer', 'page_url'].forEach((k) => add(k, tr[k]));
      add('Aparelho', [meta.device, meta.os, meta.browser].filter(Boolean).join(' · ')); add('IP', meta.ip); add('fbp', tr.fbp); add('fbc', tr.fbc);
      Object.keys(tr).filter((k) => !['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'gclid', 'source_inferred', 'referrer', 'page_url', 'fbp', 'fbc'].includes(k)).forEach((k) => add(k, tr[k]));
      b.append(kv);
      b.append(h('div', { class: 'section-title' }, 'Linha do tempo'),
        h('div', { class: 'timeline' }, h('div', null, h('b', null, 'Abriu o formulário'), h('div', { class: 'small muted' }, A.fmtDate(r.created_at))),
          d.events.filter((e) => e.type !== 'response.started').map((e) => h('div', null, h('b', null, EVL[e.type] || e.type), h('div', { class: 'small muted' }, A.fmtDate(e.created_at))))));
      if (d.deliveries.length) b.append(h('div', { class: 'section-title' }, 'Envios para integrações'),
        h('table', { class: 't' }, d.deliveries.map((x) => h('tr', null, h('td', null, x.target_name), h('td', { class: 'mono' }, x.event), h('td', null, x.status === 'success' ? h('span', { class: 'badge ok' }, 'OK') : x.status === 'failed' ? h('span', { class: 'badge bad', title: x.last_error }, 'Falhou') : h('span', { class: 'badge warn' }, 'Na fila'))))));
      b.append(h('div', { class: 'small muted', style: { marginTop: '20px' } }, 'ID: ', h('span', { class: 'mono' }, r.id)));
    });
  }

  /* ---------- análise ---------- */
  A.TABS.analytics = (body) => {
    const p = page(body, 1240);
    const st = W.anFilter = W.anFilter || { from: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10), dim: 'utm_content' };
    const box = h('div');
    const from = A.input(st, 'from', { type: 'date', onChange: () => load() }); from.style.width = '150px';
    const to = A.input(st, 'to', { type: 'date', onChange: () => load() }); to.style.width = '150px';
    const quick = A.seg([['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias']], '', (v) => { st.from = new Date(Date.now() - (Number(v) - 1) * 86400000).toISOString().slice(0, 10); st.to = new Date().toISOString().slice(0, 10); from.value = st.from; to.value = st.to; load(); });
    p.append(head('Análise', 'Funil, desistência por pergunta e qual anúncio traz lead qualificado.', quick, from, to), box);
    async function load() {
      let r;
      try { r = await api('GET', `/api/forms/${W.form.id}/analytics?from=${st.from}&to=${st.to}`); } catch (e) { return A.toast(e.message, 'bad'); }
      const t = r.totals;
      box.innerHTML = '';
      box.append(h('div', { class: 'kpis' },
        A.kpi('Visitas', t.views), A.kpi('Iniciaram', t.starts, A.pct(t.starts, t.views) + ' das visitas'), A.kpi('Leads', t.leads, A.pct(t.leads, t.starts) + ' de quem iniciou'),
        A.kpi('Qualificados', t.qualified, A.pct(t.qualified, t.leads) + ' dos leads'), A.kpi('Concluíram', t.completed, A.pct(t.completed, t.starts) + ' de quem iniciou'), A.kpi('Agendaram', t.scheduled, A.pct(t.scheduled, t.qualified) + ' dos qualificados')));
      box.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('h3', { class: 'grow' }, 'Por dia'),
        h('div', { class: 'legend' }, h('span', null, h('i', { style: { background: '#D9D8D2' } }), 'Visitas'), h('span', null, h('i', { style: { background: '#6D5EF5' } }), 'Leads'), h('span', null, h('i', { style: { background: '#B98A36' } }), 'Qualificados'))),
        h('div', { class: 'card-pad' }, chart(r.series))));

      // origem
      const DIMS = [['utm_content', 'Anúncio (utm_content)'], ['utm_campaign', 'Campanha'], ['utm_term', 'Conjunto (utm_term)'], ['utm_source', 'Origem'], ['device', 'Aparelho'], ['state', 'Estado']];
      const dimBox = h('div');
      const paintDim = () => {
        dimBox.innerHTML = '';
        const rows = r.dimensions[st.dim] || [];
        if (!rows.length) return dimBox.append(h('div', { class: 'empty' }, 'Sem dados no período.'));
        const best = rows.filter((x) => x.leads >= 3).sort((a, b) => b.qualified / b.leads - a.qualified / a.leads)[0];
        if (best && st.dim.startsWith('utm')) dimBox.append(h('div', { style: { padding: '14px 16px 0' } }, A.callout(`Melhor taxa de qualificação: <b>${A.esc(best.value)}</b> — ${A.pct(best.qualified, best.leads)} dos leads qualificados (${best.qualified} de ${best.leads}).`, 'ok', 'star')));
        dimBox.append(h('div', { class: 'table-wrap' }, h('table', { class: 't' },
          h('tr', null, h('th', null, DIMS.find((d) => d[0] === st.dim)[1]), h('th', { class: 'num' }, 'Iniciaram'), h('th', { class: 'num' }, 'Leads'), h('th', { class: 'num' }, 'Qualificados'), h('th', { class: 'num' }, '% qualif.'), h('th', { class: 'num' }, 'Agendaram'), h('th', { class: 'num' }, 'Concluíram'), h('th')),
          rows.map((x) => h('tr', null, h('td', null, h('b', null, x.value)), h('td', { class: 'num' }, x.starts), h('td', { class: 'num' }, x.leads), h('td', { class: 'num' }, h('b', null, x.qualified)),
            h('td', { class: 'num' }, x.leads ? A.pct(x.qualified, x.leads) : '—'), h('td', { class: 'num' }, x.scheduled), h('td', { class: 'num' }, x.completed),
            h('td', { class: 'num' }, st.dim === 'utm_content' && x.value !== '(sem valor)' ? h('button', { class: 'btn xs', onclick: () => { W.respFilter = { status: '', q: '', from: '', to: '', utm_content: x.value, page: 1 }; A.go(`#/form/${W.form.id}/responses`); } }, 'Ver leads') : null))))));
      };
      box.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'De onde vêm os melhores leads'), h('p', null, 'Compare promessas e anúncios pela taxa de qualificação, não só pelo volume.')),
        A.seg(DIMS.map(([k, l]) => [k, l.split(' (')[0]]), st.dim, (v) => { st.dim = v; paintDim(); })), dimBox));
      paintDim();

      // funil por pergunta
      const maxReach = Math.max(1, ...r.funnel.map((f) => f.reached), t.starts);
      const fun = h('div', { class: 'bars' });
      let prev = null;
      r.funnel.forEach((f, i) => {
        const drop = prev != null && prev > 0 ? Math.round(((prev - f.reached) / prev) * 100) : null;
        fun.append(h('div', { class: 'bar-row' }, h('div', { class: 'ellipsis', title: f.title }, h('span', { class: 'muted' }, i + 1 + '. '), f.title),
          h('div', { class: 'bar' }, h('i', { style: { width: (f.reached / maxReach) * 100 + '%' } }), h('em', null, f.reached)),
          h('div', { style: { textAlign: 'right' } }, h('b', null, A.pct(f.reached, maxReach)), drop > 0 ? h('div', { class: 'drop' }, `−${drop}% aqui`) : null)));
        prev = f.reached;
      });
      box.append(h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'Funil por pergunta'), h('p', null, 'Quantas pessoas chegaram em cada pergunta. Quedas grandes indicam perguntas para revisar.'))), h('div', { class: 'card-pad' }, fun)));

      // distribuição
      const dist = h('div', { class: 'split' });
      for (const q of r.distribution) {
        const total = q.options.reduce((s, o) => s + o.count, 0) || 1;
        dist.append(h('div', { class: 'card card-pad' }, h('h3', { style: { marginBottom: '10px', fontSize: '14px' } }, q.title),
          h('div', { class: 'bars' }, q.options.slice(0, 12).map((o) => h('div', { class: 'bar-row', style: { gridTemplateColumns: 'minmax(120px,1.4fr) 1.4fr 54px' } }, h('div', { class: 'small ellipsis', title: o.label }, o.label),
            h('div', { class: 'bar', style: { height: '18px' } }, h('i', { class: 'b2', style: { width: (o.count / total) * 100 + '%' } })), h('div', { class: 'small', style: { textAlign: 'right' } }, h('b', null, o.count), ' · ', Math.round((o.count / total) * 100) + '%'))))));
      }
      if (r.distribution.length) box.append(h('h3', { style: { margin: '24px 0 12px' } }, 'Como as pessoas responderam'), dist);
    }
    load();
  };

  function chart(series) {
    const W2 = 1000, H = 220, pad = 28;
    const max = Math.max(1, ...series.map((s) => Math.max(s.views, s.leads)));
    const bw = (W2 - pad * 2) / Math.max(series.length, 1);
    const y = (v) => H - pad - (v / max) * (H - pad * 2);
    let bars = '', l1 = '', l2 = '', labels = '';
    series.forEach((s, i) => {
      const x = pad + i * bw;
      bars += `<rect x="${x + bw * 0.18}" y="${y(s.views)}" width="${bw * 0.64}" height="${H - pad - y(s.views)}" rx="3" fill="#E4E3DD"><title>${s.day}: ${s.views} visitas</title></rect>`;
      l1 += `${i ? 'L' : 'M'}${x + bw / 2},${y(s.leads)}`; l2 += `${i ? 'L' : 'M'}${x + bw / 2},${y(s.qualified)}`;
      if (series.length <= 14 || i % Math.ceil(series.length / 10) === 0) labels += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#9A9890">${s.day.slice(8, 10)}/${s.day.slice(5, 7)}</text>`;
    });
    const dots = series.map((s, i) => `<circle cx="${pad + i * bw + bw / 2}" cy="${y(s.leads)}" r="3" fill="#6D5EF5"><title>${s.day}: ${s.leads} leads, ${s.qualified} qualificados</title></circle>`).join('');
    const el = h('div');
    el.innerHTML = `<svg class="chart" viewBox="0 0 ${W2} ${H}" preserveAspectRatio="none"><line x1="${pad}" x2="${W2 - pad}" y1="${H - pad}" y2="${H - pad}" stroke="#E7E6E1"/>${bars}<path d="${l1}" fill="none" stroke="#6D5EF5" stroke-width="2.5"/><path d="${l2}" fill="none" stroke="#B98A36" stroke-width="2.5" stroke-dasharray="5 4"/>${dots}${labels}<text x="${pad}" y="14" font-size="11" fill="#9A9890">máx. ${max}</text></svg>`;
    return el;
  }

  A.route();
})();
