# Billing System

Sistema para criar cobranças avulsas em reais e acompanhar o status do pagamento. O frontend é feito com React e TypeScript; a API usa Java 21, Spring Boot e PostgreSQL.

## Rodar só a demo

Requer Node.js e npm. No PowerShell, a partir da raiz do projeto:

```powershell
cd frontend
npm ci
npm run build:demo
npm run preview:demo
```

Abra http://127.0.0.1:4173. A demo salva apenas cobranças fictícias no navegador. Não usa API, Docker ou pagamento real.

## Rodar com a API local

Requer Java 21, Docker com Compose e Node.js com npm.

No primeiro terminal, na raiz do projeto:

```powershell
docker compose up -d --wait postgres
.\mvnw.cmd spring-boot:run
```

Em outro terminal, também a partir da raiz:

```powershell
cd frontend
npm ci
npm run dev
```

Abra o endereço mostrado pelo Vite. Nesse modo, as cobranças são salvas no PostgreSQL, mas a confirmação de pagamento ainda é simulada.
