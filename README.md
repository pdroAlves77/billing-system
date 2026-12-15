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

No primeiro terminal, abra a raiz do projeto. O PostgreSQL e a API exigem `BILLING_DB_PASSWORD`. O PowerShell mascara a entrada e mantém o valor na sessão até a API encerrar.

Para um volume novo, escolha uma senha exclusiva. Se o volume `payments-data` já existe, informe a senha atual do usuário `payments`. Mudar a variável não troca a senha gravada no banco. Para trocar uma senha exposta, use `\password payments` em uma sessão autorizada do psql e reinicie a API com a nova senha. Preserve o volume.

```powershell
$senha = Read-Host 'Senha do PostgreSQL local' -AsSecureString
try {
    if ($senha.Length -eq 0) { throw 'Informe a senha do PostgreSQL.' }
    $env:BILLING_DB_PASSWORD = [System.Net.NetworkCredential]::new('', $senha).Password
    docker compose up -d --wait postgres
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar o PostgreSQL.' }
    .\mvnw.cmd spring-boot:run
} finally {
    Remove-Item Env:BILLING_DB_PASSWORD -ErrorAction SilentlyContinue
    $senha.Dispose()
}
```

Em outro terminal, também a partir da raiz:

```powershell
cd frontend
npm ci
npm run dev
```

Abra o endereço mostrado pelo Vite. Nesse modo, as cobranças são salvas no PostgreSQL, mas a confirmação de pagamento ainda é simulada.
