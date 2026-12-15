# Billing System

Painel de cobranças avulsas em reais, com React, TypeScript, Java 21, Spring Boot e PostgreSQL. A tela inicial lista referência, valor, vencimento, status e data de confirmação. Abra uma linha para ver os detalhes e o histórico. O idioma PT-BR ou ENG e o tema claro ou escuro ficam salvos no navegador.

**Todas** inclui as três categorias abaixo. O vencimento segue a data de São Paulo.

- **Pendentes** ainda não têm confirmação e vencem hoje ou depois.
- **Vencidas** continuam em aberto depois do vencimento. O vencimento não indica rejeição.
- **Pagas** já têm confirmação, mesmo quando o vencimento passou.

## Demo estática

Com Node.js e npm, execute no PowerShell a partir da raiz do projeto.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run build:demo
npm.cmd run preview:demo
```

Abra http://127.0.0.1:4173. Os cinco exemplos iniciais e as cobranças criadas pelo visitante ficam no `localStorage` desse navegador. Os dados e as confirmações são fictícios. A demo faz zero chamadas à API.

1. Escolha **Nova cobrança**, informe `25,90` e mantenha o vencimento de hoje.
2. Marque **Simular perda de conexão** ou **Simulate a dropped connection** e clique em **Criar cobrança**. O navegador salva uma cobrança e simula a perda da resposta. Anote a referência exibida.
3. Clique em **Tentar novamente**. Confira a mesma referência e apenas uma nova cobrança na lista.
4. No detalhe, clique em **Simular confirmação**. Volte à lista, selecione **Pagas**, recarregue com F5 e abra **Pagas** novamente. A referência e a confirmação permanecem disponíveis.

## API e painel locais

Requer Java 21, Docker com Compose e Node.js com npm.

No primeiro terminal, na raiz do projeto, inicie o PostgreSQL e a API com a simulação de teste habilitada. Ambos exigem `BILLING_DB_PASSWORD`. O PowerShell mascara a entrada e mantém o valor na sessão até a API encerrar.

Para um volume novo, escolha uma senha exclusiva. Se o volume `payments-data` já existe, informe a senha atual do usuário `payments`. Mudar a variável não troca a senha gravada no banco. Para trocar uma senha exposta, use `\password payments` em uma sessão autorizada do psql e reinicie a API com a nova senha. Preserve o volume.

```powershell
$senha = Read-Host 'Senha do PostgreSQL local' -AsSecureString
try {
    if ($senha.Length -eq 0) { throw 'Informe a senha do PostgreSQL.' }
    $env:BILLING_DB_PASSWORD = [System.Net.NetworkCredential]::new('', $senha).Password
    docker compose up -d --wait postgres
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar o PostgreSQL.' }
    .\mvnw.cmd spring-boot:run "-Dspring-boot.run.arguments=--payments.simulation.enabled=true"
} finally {
    Remove-Item Env:BILLING_DB_PASSWORD -ErrorAction SilentlyContinue
    $senha.Dispose()
}
```

Em outro terminal, a partir da raiz, inicie o frontend.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Abra http://127.0.0.1:5173. O Vite encaminha as requisições para a API em `127.0.0.1:8080`. O Flyway aplica as migrações ao iniciar a API.

- `GET /charges?filter=ALL&page=0&size=8` filtra no PostgreSQL antes de paginar. Os filtros são `ALL`, `PENDING`, `PAID` e `OVERDUE`. A primeira página é 0. O tamanho padrão é 10 e o máximo é 100.
- A lista e `GET /charges/{id}` apenas consultam. O histórico usa os horários registrados de criação e confirmação.
- `POST /charges/{id}/simulate-receipt` confirma a cobrança uma vez e preserva o primeiro horário. Sem `payments.simulation.enabled=true`, a ação fica oculta e o endpoint retorna 404. Não há movimentação de dinheiro.

## Reenvio de uma criação

`POST /charges` exige o cabeçalho `Idempotency-Key` não vazio, com até 255 caracteres. O frontend mantém a chave ao tentar novamente no mesmo formulário após uma falha de rede. Iniciar outra cobrança ou enviar dados alterados gera outra chave.

A migração V5 cria uma restrição única no PostgreSQL. A transação usa `INSERT ... ON CONFLICT DO NOTHING` e, em caso de conflito, lê a linha vencedora. Com o mesmo cliente, valor em centavos, moeda e vencimento, o reenvio devolve 201 com o mesmo ID, referência e estado atual. A moeda padrão é BRL. Reutilizar a chave com dados diferentes gera 409. Cobranças anteriores à migração permanecem sem chave.

Para reproduzir com a API local, descarte a primeira resposta e repita o POST no PowerShell.

```powershell
$url = 'http://127.0.0.1:8080/charges'
$headers = @{ 'Idempotency-Key' = [guid]::NewGuid().ToString() }
$body = '{"customerId":"cliente-demo","amount":"25.90","dueDate":"2099-01-01"}'
$post = @{ Uri = $url; Method = 'Post'; ContentType = 'application/json'; Headers = $headers; Body = $body }
Invoke-RestMethod @post | Out-Null
Invoke-RestMethod @post
Invoke-RestMethod @post
```

Os dois resultados visíveis devem ter o mesmo ID e a mesma referência. Para conferir o conflito, execute `$post.Body = $body.Replace('25.90', '25.91')` e depois `Invoke-RestMethod @post`. O PowerShell exibirá o erro HTTP 409.

## Testes

A partir da raiz, com Docker em execução, rode os testes Java. O Testcontainers inicia um PostgreSQL 17 isolado para verificar concorrência, repetição, conflitos, contagem de linhas, paginação, filtros e persistência após reiniciar a API.

```powershell
.\mvnw.cmd test
```

Com a porta 4173 livre, execute os testes do frontend. O verificador recompila a demo e usa Chromium em desktop e celular para conferir o fluxo visível, a persistência, os idiomas, os temas e as requisições de rede.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:demo
```
