# podcast-notifier-cron

Notificador serverless de novos episódios de podcast usando **Cloudflare Workers**, **Cron Triggers**, **Workers KV** e **Telegram Bot API**.

Substitui workflows baseados em GitHub Actions por uma solução leve, de baixo custo e fácil de manter.

## Arquitetura

```
Cron Trigger (*/5 * * * *)
        │
        ▼
   index.ts (entrypoint)
        │
        ▼
   notifier.ts (orquestração)
        │
   ┌────┴────┬──────────┬───────────┐
   ▼         ▼          ▼           ▼
config.ts  rss.ts   storage.ts  telegram.ts
           (fetch)   (KV)        (notify)
```

### Camadas

| Camada | Arquivos | Responsabilidade |
|--------|----------|------------------|
| Infraestrutura | `index.ts`, `wrangler.jsonc` | Cron, HTTP, bindings |
| Serviços | `rss.ts`, `storage.ts`, `telegram.ts` | RSS, KV, Telegram |
| Domínio | `notifier.ts`, `utils.ts` | Regras de negócio |
| Configuração | `config.ts`, `models.ts` | Podcasts e tipos |

### Fluxo

1. O Cron Trigger executa a cada 5 minutos
2. Para cada podcast habilitado em `config.ts`:
   - Baixa e faz parse do RSS
   - Identifica o episódio mais recente (prioridade: `guid` → `link` → `pubDate` → `title`)
   - Consulta o estado no Workers KV (`podcast:<id>`)
   - Se for a primeira execução: salva baseline **sem notificar**
   - Se o GUID mudou: envia mensagem no Telegram e atualiza o KV
   - Se não mudou: ignora

Erros em um podcast **não interrompem** os demais.

## Pré-requisitos

- [Node.js](https://nodejs.org/) 18+
- Conta [Cloudflare](https://dash.cloudflare.com/)
- Bot do Telegram ([BotFather](https://t.me/BotFather))
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)

## Configuração

### 1. Instalar dependências

```bash
npm install
```

### 2. Criar namespace KV

```bash
npx wrangler kv namespace create PODCAST_KV
npx wrangler kv namespace create PODCAST_KV --preview
```

Copie os IDs retornados para `wrangler.jsonc`:

```jsonc
"kv_namespaces": [
  {
    "binding": "PODCAST_KV",
    "id": "<production-id>",
    "preview_id": "<preview-id>"
  }
]
```

### 3. Configurar podcasts

Edite `src/config.ts` — apenas metadados públicos (sem URLs ou chat IDs):

```typescript
export const podcastDefinitions = [
  {
    id: "bunker",
    name: "The Bunker",
    enabled: true,
  },
];
```

Para adicionar um novo podcast, inclua um objeto na lista e configure os secrets correspondentes.

### 4. Configurar secrets

Cada podcast usa secrets nomeados pelo `id` em maiúsculas:

| Podcast `id` | Secret RSS | Secret chat ID |
|--------------|------------|----------------|
| `bunker` | `BUNKER_RSS_URL` | `BUNKER_TELEGRAM_CHAT_IDS` |
| `meu-podcast` | `MEU_PODCAST_RSS_URL` | `MEU_PODCAST_TELEGRAM_CHAT_IDS` |

Múltiplos chats no mesmo podcast: separe os IDs por vírgula no secret.

```
BUNKER_TELEGRAM_CHAT_IDS=123456789,-1009876543210
```

**Produção:**

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put BUNKER_RSS_URL
npx wrangler secret put BUNKER_TELEGRAM_CHAT_IDS
```

**Desenvolvimento local** — copie o exemplo e preencha:

```bash
cp .dev.vars.example .dev.vars
```

## Desenvolvimento local

```bash
npm run dev
```

O Wrangler sobe um servidor local com KV emulado e recarrega ao salvar arquivos.

### Endpoints úteis (dev)

| Método | Rota | Descrição |
|--------|------|-----------|
| `GET` | `/health` | Health check |
| `POST` | `/run` | Dispara o notifier manualmente |

Exemplo de execução manual:

```bash
curl -X POST http://localhost:8787/run
```

### Simular o Cron localmente

Com o dev server rodando, pressione **`c`** no terminal do Wrangler para disparar o evento agendado.

### Ver logs em produção

```bash
npm run tail
```

## Deploy

### Manual

```bash
npm run deploy
```

Após o deploy, o Cron Trigger (`*/5 * * * *`) passa a executar automaticamente na Cloudflare.

### Integração GitHub (Cloudflare Workers Builds)

Repositório: [victormlourenco/podcast-notifier-cron](https://github.com/victormlourenco/podcast-notifier-cron)

Deploy automático a cada push no `main` via [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/).

**1. Instalar o GitHub App da Cloudflare** (conta `victormlourenco`):

https://github.com/apps/cloudflare-workers-and-pages/installations/new

Selecione o repositório `podcast-notifier-cron`.

**2. Conectar o Worker ao repositório:**

https://dash.cloudflare.com/ee6567c3ff181c2a53f6412f9380325f/workers/services/view/podcast-notifier-cron/production/settings/builds

- **Connect** → GitHub → `victormlourenco/podcast-notifier-cron`
- **Production branch:** `main`
- **Build command:** *(vazio)*
- **Deploy command:** `npx wrangler deploy`

> Os secrets do Worker (`TELEGRAM_BOT_TOKEN`, `BUNKER_RSS_URL`, etc.) já configurados na Cloudflare **não** são sobrescritos pelo deploy via Git.

### GitHub Actions (alternativa)

O workflow `.github/workflows/deploy.yml` faz deploy via [wrangler-action](https://github.com/cloudflare/wrangler-action).

Configure os secrets no repositório GitHub (**Settings → Secrets → Actions**):

| Secret | Valor |
|--------|-------|
| `CLOUDFLARE_ACCOUNT_ID` | `ee6567c3ff181c2a53f6412f9380325f` |
| `CLOUDFLARE_API_TOKEN` | Token em [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) com permissão **Workers Scripts → Edit** |

```bash
gh secret set CLOUDFLARE_ACCOUNT_ID --body "ee6567c3ff181c2a53f6412f9380325f"
gh secret set CLOUDFLARE_API_TOKEN
```

Use **Cloudflare Builds** ou **GitHub Actions** — não os dois ao mesmo tempo, para evitar deploy duplicado.

## Workers KV

Cada podcast usa a chave `podcast:<id>` com o valor:

```json
{
  "lastGuid": "...",
  "lastPublished": "2025-07-24T12:00:00.000Z",
  "updatedAt": "2025-07-24T12:05:00.000Z"
}
```

A camada `storage.ts` abstrai o acesso ao KV — o restante do código não interage com o binding diretamente.

## Mensagem no Telegram

```
🎙️The Bunker

Sun Your Balls #192

Bolas no auxílio.
```

## Variáveis de ambiente

| Variável | Onde | Descrição |
|----------|------|-----------|
| `TELEGRAM_BOT_TOKEN` | Secret / `.dev.vars` | Token do bot Telegram |
| `{ID}_RSS_URL` | Secret / `.dev.vars` | URL do feed RSS do podcast |
| `{ID}_TELEGRAM_CHAT_IDS` | Secret / `.dev.vars` | Chat IDs de destino (separados por vírgula) |
| `PODCAST_KV` | Binding Wrangler | Namespace KV (automático) |

## Stack

- Cloudflare Workers + Cron Triggers + Workers KV
- TypeScript + Wrangler
- [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) — parse RSS/Atom sem dependências Node.js

## Custo

Compatível com o plano gratuito da Cloudflare:

- Workers: 100.000 requests/dia
- Cron Triggers: inclusos
- Workers KV: 100.000 leituras/dia, 1.000 escritas/dia

Com checks a cada 5 minutos e poucos podcasts, o uso fica bem abaixo dos limites.

## Extensões futuras

O código foi estruturado para facilitar:

- Múltiplos canais Telegram por podcast
- Discord, Slack, webhooks
- RSS autenticado
- Filtros por episódio
- Templates de notificação customizados

Sugestão: criar uma interface `NotifierChannel` em `models.ts` e implementar adaptadores em arquivos separados (`discord.ts`, `slack.ts`, etc.).

## Scripts

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Servidor local com Wrangler |
| `npm run deploy` | Deploy para Cloudflare |
| `npm run tail` | Logs em tempo real |
| `npm run typecheck` | Verificação TypeScript |
| `npm run cf-typegen` | Gera tipos do Wrangler |

## Licença

MIT
