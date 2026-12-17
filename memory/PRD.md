# Shift Match — PRD

## Overview
B2B marketplace mobile app (Expo React Native) connecting companies with freelancers for temporary shifts (garçom, recepcionista, motoboy, atendente, orador). Portuguese (pt-BR) UI.

## Stack
- Frontend: Expo SDK 54 + expo-router + expo-image + expo-linear-gradient + expo-secure-store
- Backend: FastAPI + Motor (MongoDB) with UUID ids, bcrypt + PyJWT for auth
- Design: Petroleum blue (#0a3740) + olive green (#9dad42), Enjoei-style gig cards, tier 2 soft shadows, `lg` radius

## MVP Features Implemented
- Landing page with rotating job carousel (Garçom, Recepcionista, Motoboy, Atendente, Orador)
- JWT email/password auth (signup, login) with profile_type selection (company/freelancer)
- Tab navigation: Discover, Board (Kanban), New (company only), Profile
- Discover feed (freelancers see open gigs; companies see their own gigs) with category chips
- Gig details page with sticky Apply CTA, requirements, benefits, dress code
- Freelancer application flow with optional message
- Company can approve/reject applicants inline on gig detail
- Kanban board: company columns (Aberta → Candidatos → Confirmada → Concluída → Histórico); freelancer columns (Candidatei → Aprovado → Rejeitado → Histórico)
- Move gig/application status via inline buttons
- Create new gig (title, description, location, address, date, hours, pay, tags, cover image URL from preset, requirements, benefits, dress code)
- Profile page with edit (name, category, city, phone, bio) + logout
- Seed data: 2 demo users + 3 demo gigs

## Data Model (MongoDB)
- `users`: id, email, password_hash, full_name, profile_type, category, city, phone, bio, avatar_base64, company_name, created_at
- `gigs`: id, company_id, company_name, company_logo, title, description, location, address, gig_date, hours, pay, tags, cover_url, cover_base64, requirements, benefits, dress_code, contact_name, status, created_at
- `applications`: id, gig_id, gig_title, gig_date, gig_pay, company_name, freelancer_id, freelancer_name, freelancer_avatar, message, status, created_at

## API (all under /api)
- Auth: POST /auth/signup, POST /auth/login, GET /auth/me
- Profile: PUT /profile
- Gigs: GET /gigs, GET /gigs/:id, POST /gigs, PATCH /gigs/:id/status
- Applications: POST /gigs/:id/apply, GET /applications/mine, GET /applications/company, GET /gigs/:id/applications, PATCH /applications/:id/status

## Not implemented (future)
- Push notifications
- Filtros avançados de busca
- Avatar image upload via camera

## Iteration 2 — Chat + Avaliações (Feb 2026)
- Chat 1:1 empresa↔freelancer com polling 3s; liberado somente após candidatura `approved`
- Modelos: `messages` (id, application_id, sender_id, receiver_id, content, created_at, read_at)
- Avaliações mútuas 1–5 estrelas + comentário, disponíveis quando application.status = `history`; uma por (application_id, reviewer_id)
- Nova tab **Mensagens** com badge de não lidas
- **Logo da plataforma** integrado em landing, auth, discover, messages, profile e app icon

## Iteration 3 — Cards de vaga + PayPal (Jun 2026) — PayPal substituído pelo Asaas na Iteration 4
- Cards de vaga: capa compacta (128px) + placeholder com gradiente da marca e ícone da categoria quando não há foto
- Pagamento PayPal (checkout in-app via WebView, compatível com Expo Go)
  - Fluxo: empresa paga o valor do turno ao freelancer APROVADO (pagamento único, moeda BRL)
  - Backend: POST /api/payments/paypal/create-order, POST /api/payments/paypal/capture, GET /api/payments/application/:id
  - Frontend: botão "Pagar" em candidato aprovado (gig/[id]) → tela /pay/[appId] (WebView) → status "Pago"
  - `payments` collection: id, provider, application_id, gig_id, company_id, freelancer_id, amount, currency, paypal_order_id, capture_id, status
  - application.payment_status = "paid" após captura
  - Config em backend/.env: PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_MODE (sandbox), PAYPAL_CURRENCY=BRL
  - Credenciais LIVE configuradas (PAYPAL_MODE=live, out/2026)
  - Webhook: POST /api/payments/paypal/webhook (assinatura validada via PAYPAL_WEBHOOK_ID)
    - CHECKOUT.ORDER.APPROVED / PAYMENT.CAPTURE.COMPLETED / DENIED → captura/registra o pagamento mesmo se o app fechar
    - PAYMENT.CAPTURE.REFUNDED / REVERSED → payment.status e application.payment_status = refunded/reversed
  - Dinheiro entra na conta PayPal da plataforma; o financeiro repassa aos freelancers manualmente
- Assinatura/recorrência PayPal: NÃO implementada (aguardando caso de uso do usuário)

## Iteration 4 — Asaas + revisão manual da CAC (Out 2026)
- **Pagamentos: Asaas** (substitui o PayPal; PayPal e Abacate Pay NÃO são mais usados — não reintroduzir)
  - Cobrança com billingType UNDEFINED (Pix, boleto ou cartão na fatura do Asaas)
  - Backend: POST /api/payments/asaas/create-charge, GET /api/payments/asaas/:payment_id/status, POST /api/payments/asaas/webhook, GET /api/payments/application/:id
  - App: tela /pay/[appId] abre a fatura (WebView no celular; nova aba na web, pois o Asaas bloqueia iframe) e consulta o status a cada 5s
  - CPF/CNPJ do pagador pedido no 1º pagamento (HTTP 428) → cliente Asaas salvo em users.asaas_customer_id
  - Uma cobrança aberta por candidatura; pago só se o valor recebido = valor do turno
  - Webhook validado pelo header asaas-access-token = ASAAS_WEBHOOK_TOKEN
  - Config em backend/.env: ASAAS_API_KEY, ASAAS_ENV (sandbox|production), ASAAS_WEBHOOK_TOKEN
- **CAC: IA + revisão manual**
  - IA aprova os casos claros; falha ou dúvida → cac_status "pending_review" e o PDF fica no GridFS (bucket cac_files)
  - Admins (ADMIN_EMAILS no .env) revisam em Perfil → "Revisar CACs" (/admin-cac): /api/admin/cac/pending, /file-link (link de 10 min), /decision
  - Recusa exige motivo (users.cac_review_note); o PDF é apagado após a decisão
- Olhinho para mostrar/ocultar a senha no login/cadastro

## Iteration 5 — Painel de vagas + contas fixas (Nov 2026)
- Aba "Kanban" virou **Painel** (app/(tabs)/board.tsx): feed estilo rede social com resumo, filtros por status e posts com Ver / Editar / Excluir
- Backend: PUT /api/gigs/:id (editar; valor travado se já pago) e DELETE /api/gigs/:id (apaga candidaturas e conversas; cobrança Asaas aberta é cancelada; vaga paga não pode ser excluída). Dono da vaga ou admin.
- Formulário de vaga compartilhado em src/components/GigForm.tsx (Nova vaga e /gig/edit/[id])
- Contas fixas garantidas ao iniciar o backend (cada deploy tem banco próprio): DEMO_ACCOUNT_EMAIL/DEMO_ACCOUNT_PASSWORD (conta de teste da Apple) e ADMIN_ACCOUNT_PASSWORD (contas em ADMIN_EMAILS). A senha dessas contas é sempre a do .env.

## Iteration 6 — Saída da Emergent: VPS + Supabase (Dez 2026)
- **Banco: Postgres do Supabase** (substitui o MongoDB). Esquema em `supabase/schema.sql` (rodar no SQL Editor; idempotente). RLS ligado sem políticas: só o servidor acessa, via `DATABASE_URL` (Session pooler). Começou do zero, sem migrar dados da Emergent.
- **PDFs de CAC: Storage do Supabase**, bucket privado `cac-files` (criado pelo servidor ao iniciar). Sem `SUPABASE_URL` (dev/testes) ficam em `CAC_LOCAL_DIR`.
- **IA da CAC: Claude** (`claude-opus-5-5`, saída estruturada, esforço low) no lugar do Gemini via chave Emergent. Sem `ANTHROPIC_API_KEY`, ou se a IA falhar/recusar, a CAC vai para revisão manual.
- Login continua próprio (bcrypt + JWT); `JWT_SECRET` agora é obrigatório. Token do link de PDF da CAC não serve mais como login.
- **Hospedagem: VPS** com Docker (`infra/docker-compose.yml`: só a API) no VPS do Spartacus (Hostinger), em `api.shiftmatch.tech`; o HTTPS é do Caddy do Spartacus. Segredos em `/opt/shift-match/.env` (modelo `backend/.env.example`). Publicar: `VPS=root@IP bash infra/publicar.sh`.
- App: `EXPO_PUBLIC_BACKEND_URL=https://api.shiftmatch.tech` no build; pagamentos pela InfinitePay (ver Iteration 7).
- Testes: `backend/tests` rodam contra um servidor local (`TEST_BACKEND_URL`, padrão http://127.0.0.1:8001) e o mesmo `DATABASE_URL`.

## Iteration 7 — InfinitePay no lugar do Asaas (Dez 2026)
- **Pagamentos: InfinitePay, Checkout Integrado** (substitui o Asaas; Asaas, PayPal e Abacate Pay NÃO são mais usados).
  - Só Pix e cartão (até 12x); não tem boleto. Não pede CPF/CNPJ do pagador.
  - Backend: POST /api/payments/infinitepay/create-charge (cria link: valor em centavos, `order_nsu` = id do pagamento, pagamento único, vence em 72 h), GET /api/payments/infinitepay/:payment_id/status, POST /api/payments/infinitepay/webhook, GET /api/payments/infinitepay/return/:payment_id (página para onde o pagador volta).
  - O webhook da InfinitePay não é assinado: webhook e retorno só dizem onde olhar; o pagamento só vira `paid` depois do `POST /payment_check` com a nossa chave confirmar (e o valor bater). paid_amount pode ser maior (parcelamento com juros repassados).
  - A API não cancela link nem estorna: links vencem sozinhos; estorno pelo app da InfinitePay. Status possíveis: pending, paid, expired, cancelled, failed.
  - App: tela /pay/[appId] abre o link (WebView no celular; nova aba na web) e consulta o status a cada 5 s.
  - Config: INFINITEPAY_API_KEY (e PUBLIC_API_URL, padrão https://api.shiftmatch.tech). Banco: colunas do Asaas removidas (`supabase/schema.sql` faz a troca).
