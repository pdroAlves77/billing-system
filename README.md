# Billing System

Painel para criar e acompanhar cobranças avulsas em reais. Dá pra filtrar cobranças pendentes, pagas e vencidas, e abrir cada uma pra ver os detalhes e o histórico.

Se a conexão cair depois de criar uma cobrança, tentar novamente recupera a original em vez de duplicar o registro.

**Frontend:** React e TypeScript · **Backend local:** Java 21, Spring Boot, PostgreSQL e Docker.

## Rodar a demo

Na raiz do projeto, com Node.js e npm:

```powershell
cd frontend
npm.cmd ci
npm.cmd run build:demo
npm.cmd run preview:demo
```

Abra [localhost:4173](http://localhost:4173). Em **Nova cobrança**, marque **Simular perda de conexão** e tente novamente: a referência deve continuar a mesma. A demo salva os dados no navegador, sem chamar a API nem movimentar dinheiro real.

## Rodar com a API local

Com Java 21 e Docker em execução, rode na raiz do projeto:

```powershell
$env:BILLING_DB_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Senha do PostgreSQL' -AsSecureString)).Password
docker compose up -d --wait postgres
.\mvnw.cmd spring-boot:run
```

Se o banco já existe, informe a senha atual. Em outro terminal, a partir da raiz:

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Abra [localhost:5173](http://localhost:5173). Nesse modo, as cobranças ficam no PostgreSQL. Nenhum pagamento real é processado.
