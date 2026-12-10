# WTA Forms — formulários de qualificação de leads

Sistema próprio de formulários (no estilo Respondi / Yay Forms), feito para o público brasileiro.
Endereço: **https://forms.wtatech.com.br** · VPS **147.15.59.177**

- Uma pergunta por tela, avança sozinho ao clicar, máscara de WhatsApp com DDD, lista de estados, CPF, CEP com busca de endereço, sugestão de e-mail digitado errado ("gmial.com → gmail.com").
- Lógica condicional: cada resposta pode levar a outra pergunta, pular perguntas ou ir direto para uma tela final.
- Pontuação por resposta, faixas (Quente / Morno / Frio) e regra de **lead qualificado**.
- Eventos: **Lead** ao informar contato válido e **Lead Qualificado** na mesma hora, se já for qualificado. Pixel do Meta + API de Conversões (sem duplicar), GTM, GA4, Google Ads, TikTok.
- Respostas parciais salvas a cada pergunta. Quem deixa o contato e para no meio vira o evento `lead.abandoned`, para você chamar no WhatsApp.
- Telas finais por condição: agenda (Calendly / Google Agenda), mensagem com botões ou redirecionamento.
- Webhooks para CRM, n8n, Make e Zapier com todas as respostas, UTMs e dados de rastreamento. Se o envio falhar, o sistema tenta de novo sozinho.
- Painel com editor visual e pré-visualização ao vivo, respostas, exportação para planilha e análise por anúncio (`utm_content`).
- Formulários ilimitados, cada um com link, design e configurações próprios.

Não precisa instalar nada além do Docker: o sistema usa só o Node 22 e um banco SQLite embutido.

---

## 1. Antes de instalar

No painel do seu domínio (Registro.br, Cloudflare etc.), crie o registro DNS:

| Tipo | Nome | Valor |
|---|---|---|
| A | `forms` | `147.15.59.177` |

Se usar Cloudflare, deixe a nuvem **cinza** (somente DNS) até o certificado ser gerado.

## 2. Colocar o código no GitHub (igual ao YTB Conversor)

1. Em github.com, crie um repositório chamado **wta-forms** (pode ser privado).
2. Envie todos os arquivos desta pasta para ele, na branch `main`. Pelo site: **Add file → Upload files** → arraste o conteúdo da pasta, incluindo a pasta `.github`.
3. Na aba **Actions** do repositório, aguarde o "Testes e imagem" ficar verde (leva uns 5 minutos). Ele roda os testes e gera a imagem `ghcr.io/gilsonalvesgwta/wta-forms:latest`.
4. Só na primeira vez: abra `github.com/users/gilsonalvesgwta/packages/container/wta-forms/settings` → **Change visibility → Public**, para a VPS conseguir baixar a imagem sem login.

## 3. Criar a stack no Portainer

1. Portainer → **Stacks → Add stack** → nome **wtaforms**.
2. Cole o conteúdo de `deploy/stack-portainer.yml`. A rede **Wtatechor3Net** e o **letsencryptresolver** já estão preenchidos, iguais aos da stack do YTB Conversor.
3. Em **Environment variables**, adicione:

| Nome | Valor |
|---|---|
| `SEGREDO_APP` | uma senha longa e aleatória (na VPS: `openssl rand -hex 32`) |
| `ADMIN_EMAIL` | seu e-mail de login no painel |
| `ADMIN_SENHA` | sua senha do painel (mínimo 8 caracteres) |

4. Clique em **Deploy the stack** e aguarde 1 minuto.

> Sem Portainer? Também funciona com `docker compose up -d --build` + Nginx (`docker-compose.yml` e `deploy/nginx-forms.wtatech.com.br.conf`).

## 4. Primeiro acesso

Abra **https://forms.wtatech.com.br/admin** e entre com o `ADMIN_EMAIL` e a `ADMIN_SENHA` da stack.
Esquecer a senha não é problema: troque `ADMIN_SENHA` na stack e clique em **Update the stack**. A senha do administrador principal é sempre a da stack.
O formulário **"Consultoria de Consórcio — Servocar"** já vem criado (como rascunho), seguindo o documento.

### Para colocar o formulário da Servocar no ar

1. **Telas finais → Agendamento (qualificado)** → cole o link do Calendly (ou da página de agendamento do Google Agenda).
2. **Telas finais → Não qualificado** → coloque os links dos botões (webinário, Riqueza a Dois, conteúdo gratuito).
3. **Telas finais → Agendamento → Tela de confirmação** → cole o link do vídeo de 30 a 60 segundos.
4. **Perguntas → Abertura** → envie a foto do Rhus no bloco de autoridade.
5. **Design** → envie a imagem de fundo e a logo, se quiser.
6. **Rastreamento** → ID do Pixel + token da API de Conversões.
7. **Integrações** → adicione o webhook do n8n ou do CRM e clique em **Enviar teste**.
8. **Integrações → Calendly** → token pessoal (assim a confirmação mostra dia e horário).
9. Clique em **Publicar** (botão dourado no canto superior direito).
10. **Compartilhar** → copie os **parâmetros de URL do Facebook** e cole em cada anúncio.

Link do formulário: `https://forms.wtatech.com.br/consultoria-consorcio`. O final do link pode ser trocado na aba Compartilhar.

## 5. O que chega no CRM / n8n

Cada evento faz um `POST` em JSON. Os eventos são:

| Evento | Quando |
|---|---|
| `lead.created` | informou nome e WhatsApp (ou e-mail) válidos |
| `lead.updated` | o lead respondeu mais uma pergunta (chega a cada resposta, com tudo até ali) |
| `lead.qualified` | terminou o formulário **e** atende a regra de qualificação (dá para mudar para "assim que atender" na aba Qualificação) |
| `response.completed` | terminou o formulário |
| `meeting.scheduled` | agendou (com dia e horário, se tiver o token do Calendly) |
| `lead.abandoned` | deixou o contato e parou no meio (tempo configurável) |
| `response.started` | primeira resposta (desligado por padrão) |

Campos principais: `name`, `first_name`, `phone`, `phone_e164`, `whatsapp` (só números, pronto para a API do WhatsApp), `email`, `state`, `is_lead`, `is_qualified`, `qualification_status`, `score`, `classification`, `answers.{chave}` (ex.: `answers.parcela`), `answers_text` (todas as respostas em texto), `answers_list`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`, `gclid`, `tracking.*` (fbp, fbc, página, origem e todos os parâmetros da URL), `device`, `os`, `browser`, `meeting`, `ending`, `last_question` e `event_id`.

No n8n, use um nó **Webhook** (método POST) e filtre por `{{$json.body.event}}`. Use `response_id` para atualizar o mesmo contato no CRM a cada evento (criar no `lead.created`, atualizar nos demais).

O **PageView** do pixel dispara assim que a página abre, e também vai pela API de Conversões com o mesmo ID (sem duplicar).

## 6. Atualizar o sistema

Envie os arquivos novos para o GitHub (branch `main`) e espere o Actions ficar verde.
Depois: **Portainer → Stacks → wtaforms → Pull and redeploy**. Os dados ficam no volume `wtaforms_dados` e não se perdem.

## 7. Backup

Todo dia é gerada uma cópia do banco em `data/backups` (são mantidos os últimos 14 dias).
Para copiar tudo, faça backup do volume `wtaforms_dados`. As imagens enviadas ficam em `data/uploads`.

## 8. Testes (para desenvolvedores)

```bash
npm test     # 11 testes: lógica, qualificação, telefones, webhooks, abandono, exportação
npm run dev  # roda local em http://localhost:3000/admin
```

Estrutura: `server/` (API, banco, integrações), `shared/` (motor de lógica usado no navegador e no servidor), `public/form` (formulário público), `public/admin` (painel).
