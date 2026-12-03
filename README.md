# Vitrine Glauber

Site público para descobrir boxes e produtos do Centro Cultural Glauber Rocha, salvar favoritos e planejar uma visita. A vitrine usa Vue 3, JavaScript, Quasar 2, Vite 7, Pinia e Vue Router. A área de gestão fica em `gestao/` e o backend em `api/` (NestJS, Prisma e PostgreSQL). Tanto a vitrine pública quanto o painel de gestão (autenticação, boxes, produtos, revisões, categorias, mídias e equipe) operam integrados à API e ao PostgreSQL.

## Começar (Docker Desktop — 1 clique)

Para executar o projeto completo em um clone novo, instale **Docker Desktop** com Docker Compose (e Node.js 24 + npm caso queira rodar scripts ou testes fora do Docker). Siga o [passo a passo de instalação local](docs/GUIA-BACKEND.md#executar-o-projeto-em-uma-maquina-nova) para configurar os arquivos `.env`, aplicar as migrations e carregar o seed demonstrativo.

Na primeira vez, construa e suba todos os **4 containers** agrupados na stack `vitrine_glauber`:

```sh
docker compose up -d --build
```

Depois disso, basta abrir o **Docker Desktop** e clicar em **Play ▶** (ou **Stop ■**) na stack `vitrine_glauber` para iniciar ou parar todo o projeto com 1 clique, com atualização automática (_hot reload_ / HMR) ao editar arquivos localmente:

| Serviço    | Container                  | Porta  | Endereço local                         |
| ---------- | -------------------------- | ------ | -------------------------------------- |
| `postgres` | `vitrine-glauber-postgres` | `5432` | PostgreSQL 17 (volume `postgres_data`) |
| `api`      | `vitrine-glauber-api`      | `3000` | http://localhost:3000/api/v1/health    |
| `vitrine`  | `vitrine-glauber-vitrine`  | `4180` | http://localhost:4180                  |
| `gestao`   | `vitrine-glauber-gestao`   | `4175` | http://localhost:4175/gestao/login     |

O Vite encaminha `/api/v1` automaticamente para o container `api` na porta `3000` (e os uploads ficam persistidos em `api/storage/uploads/`). Se preferir rodar fora do Docker, inicie apenas o banco com `docker compose up -d postgres`, rode `npm run start:dev` em `api/` e `npm run dev` / `npm run dev:gestao` na raiz.

## Comandos

| Comando                           | Para que serve                                                           |
| --------------------------------- | ------------------------------------------------------------------------ |
| `docker compose up -d --build`    | Constrói e sobe os 4 containers (`postgres`, `api`, `vitrine`, `gestao`) |
| `docker compose up -d`            | Sobe os 4 containers já construídos                                      |
| `docker compose stop`             | Para os 4 containers sem apagar dados                                    |
| `docker compose logs -f`          | Acompanha os logs da stack em tempo real                                 |
| `npm run dev`                     | Vitrine fora do Docker com atualização automática (`4180`)               |
| `npm run dev:gestao`              | Gestão fora do Docker com atualização automática (`4175`)                |
| `npm test`                        | Testes unitários da vitrine                                              |
| `npx playwright install chromium` | Instala o navegador dos testes de interface                              |
| `npm run test:e2e`                | Testes de navegação e interface com Playwright                           |
| `npm run format`                  | Formata os arquivos configurados com Prettier                            |
| `npm run format:check`            | Confere a formatação sem alterar arquivos                                |
| `npm run build`                   | Gera a versão de produção da vitrine em `dist/`                          |
| `npm run preview`                 | Confere o build localmente; não publica o site                           |

## Entender e alterar

A aplicação de gestão fica separada em `gestao/` (acesso em http://localhost:4175/gestao/login). A estrutura e os comandos estão em [Gestão](gestao/README.md), com um [guia para iniciantes](gestao/docs/GUIA-GESTAO.md).

- [Guia de Vue para iniciantes](docs/GUIA-VUE.md): estrutura, conceitos e exemplos de alteração.
- [Contrato da API](docs/CONTRATO-API.md): rotas, autenticação, permissões e respostas.
- [Modelo de dados](docs/MODELO-DADOS.md): entidades, revisões, relações e regras de persistência.
- [Guia do backend](docs/GUIA-BACKEND.md): arquitetura local, Docker, ambiente, banco, seed e testes.
- [Produto](PRODUCT.md): objetivo, jornada e limites da demonstração.
- [Sistema visual](DESIGN.md): cores, tipografia, componentes e responsividade.
- [Marca](brand-spec.md), [direção aprovada](direction-approved.md) e [origem dos arquivos](docs/ASSETS.md).

Comece por `src/main.js`, `src/router/index.js` e `src/pages/HomePage.vue`. A vitrine lê os registros publicados por `src/services/catalogService.js`; `src/data/catalog.js` permanece como referência do seed e para migração dos favoritos antigos, não como fonte da vitrine em execução.

Catálogo inicial, expositores, preços e contatos do seed são demonstrativos e precisam de validação antes da publicação real. Favoritos e preferências da vitrine pública ficam no navegador; o mapa externo só carrega quando solicitado.

Para hospedar, sirva `dist/` com fallback para `index.html`: o Vue Router precisa dele ao abrir diretamente uma rota como `/boxes/barro-da-serra`. Configure também o servidor de produção para encaminhar `/api/v1` à API na mesma origem; o proxy de `vite.config.js` vale apenas para desenvolvimento.
