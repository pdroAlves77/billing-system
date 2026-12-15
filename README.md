# Sistema de Pagamentos e Assinaturas — etapa 2

Uma tela em React, TypeScript e Vite para criar e consultar cobranças avulsas em reais para **`cliente-demo`**. Os dois modos usam dados fictícios. Nenhum pagamento real é processado.

A demo pública simula o fluxo de cobranças e guarda apenas dados fictícios no `localStorage`. Assim, qualquer pessoa pode testar a interface sem que os endpoints de escrita precisem ficar expostos na internet. Para testar a criação e a persistência reais, rode a API Spring Boot com PostgreSQL seguindo as instruções deste repositório.

## Sistema completo no PowerShell

Use JDK 21, Docker com Compose e contêineres Linux e Node.js 24 com npm. Abra dois terminais na raiz. No primeiro, confira se o Wrapper mostra Java 21. Se necessário, defina `$env:JAVA_HOME` para a pasta do JDK 21 apenas nesse terminal.

```powershell
.\mvnw.cmd -v
docker compose up -d --wait postgres
.\mvnw.cmd spring-boot:run
```

O PostgreSQL 17 usa `127.0.0.1:5433` e o volume `payments-data`. O Spring Boot inicia em `127.0.0.1:8080`. O Flyway cadastra o cliente na primeira inicialização.

No segundo terminal, inicie o Vite e abra [a tela local](http://127.0.0.1:5173).

```powershell
Set-Location .\frontend
npm ci
npm run dev
```

## Demo pública estática

Só é necessário Node.js 24 com npm para gerar e visualizar o build. Em um terminal na raiz, execute os comandos abaixo e abra [a prévia local](http://127.0.0.1:4173).

```powershell
Set-Location .\frontend
npm ci
npm run build:demo
npm run preview:demo
```

O resultado fica em **`frontend/dist-demo/`**, com fontes e ilustrações locais. O build dispensa API, banco, credenciais e Asaas. O Vite ignora arquivos `.env` e não injeta variáveis do ambiente no código da aplicação. `npm run build` gera separadamente a versão do modo local em `frontend/dist/`.

## Reproduzir a cobrança de R$ 25,90

1. Digite **25,90**, use hoje ou uma data futura em São Paulo e clique em **Criar cobrança**. Confira o valor, a referência e o status `PENDENTE`.
2. Clique em **Atualizar status** antes de 10 segundos. A cobrança continua pendente. Repita após 10 segundos desde a criação. O status muda para `RECEBIDA` com o mesmo ID e referência. Não há atualização automática na tela.
3. Na demo pública, recarregue a página para recuperar a última cobrança nesse navegador e origem. **Nova cobrança** remove apenas a chave `payments.demo.charge.v1`. No modo local, o botão limpa o formulário e preserva o registro no PostgreSQL.

A [tela](frontend/src/App.tsx) usa uma única interface [ChargeClient](frontend/src/charges.ts). O valor é normalizado como texto, de `25,90` para `"25.90"`. O formulário bloqueia um segundo envio durante a criação. Uma falha na consulta mantém os dados e permite tentar de novo.

- **Local** — [localClient](frontend/src/localClient.ts) envia um POST pelo proxy do Vite e usa somente GET no mesmo ID para consultar. O [provedor simulado](src/main/java/br/com/portfolio/payments/charge/DemoChargeStatusProvider.java) compara o `Clock` com a criação. A primeira consulta após o intervalo grava a confirmação. A transação bloqueia a linha até concluir e preserva a data de confirmação nas próximas consultas. Cobranças anteriores à migração V4 continuam consultáveis e ficam fora da simulação porque não tinham horário de criação.
- **Público** — [demoClient](frontend/src/demoClient.ts) cria os identificadores e consulta o relógio do navegador ao atualizar. Se o armazenamento falhar, a demo não tenta acessar a API. Abra **DevTools → Network**, filtre por `/charges` e repita o fluxo. A lista deve ficar vazia.

## Contrato da API local

Em outro PowerShell, envie um valor positivo **entre aspas**, com até 17 dígitos inteiros e duas casas decimais. O vencimento deve ser hoje ou depois em `America/Sao_Paulo`.

```powershell
$api = 'http://127.0.0.1:8080'
$corpo = '{"customerId":"cliente-demo","amount":"25.90","dueDate":"2099-01-01"}'
$resposta = $corpo | curl.exe -sS -i -H 'Content-Type: application/json' --data-binary '@-' "$api/charges"
$resposta
$location = ($resposta -match '^Location:') -replace '^Location:\s*', ''
```

O POST retorna `201`, `Location`, uma referência única, `"amount":"25.90"`, `BRL` e `PENDENTE`. Consulte a rota salva em `$location` no mesmo terminal.

```powershell
curl.exe -sS -i "$api$location"
```

Espere `200` com a mesma cobrança. Um ID inexistente retorna `404`. Dados inválidos no POST retornam `400` com o campo e o motivo em `detail`.

Para verificar a persistência, pressione Ctrl+C no terminal do backend e execute `.\mvnw.cmd spring-boot:run` novamente. Repita só o GET no outro terminal. Mantenha o PostgreSQL e o volume.

<details>
<summary>Exemplo de resposta e comparação entre Express e Spring</summary>

O servidor gera o ID e a referência a cada criação. Estes valores vieram de uma execução de teste com dados sintéticos.

```json
{
  "id": "8a53ddeb-8155-4745-b6c7-aaa2404d3d70",
  "reference": "4c21edce-5e89-40b6-8746-2e014d555540",
  "customerId": "cliente-demo",
  "amount": "25.90",
  "currency": "BRL",
  "dueDate": "2099-01-01",
  "status": "PENDENTE"
}
```

O campo `currency` é opcional no POST e aceita apenas `BRL`. O valor `"25.9"` volta como `"25.90"`. A API recusa `"25.901"`, `"25.900"` e o número JSON `25.90` sem aspas antes de gravar.

### Da rota Express ao Spring

Em Node com Express, o caminho de criação teria esta forma simplificada.

```ts
app.post("/charges", async (req, res) => {
  const charge = await chargeService.create(req.body)
  res.location(`/charges/${charge.id}`).status(201).json(charge)
})
```

1. [ChargeController](src/main/java/br/com/portfolio/payments/charge/ChargeController.java) recebe a requisição. `@PostMapping` registra a rota e `@RequestBody` transforma o JSON em `CreateChargeRequest`. O `@Valid` verifica os campos obrigatórios. `ResponseEntity.created(...)` define o status e o cabeçalho `Location`.
2. [ChargeService](src/main/java/br/com/portfolio/payments/charge/ChargeService.java) faz o papel de `chargeService.create`. A requisição valida o texto antes de convertê-lo em `BigDecimal`. O serviço compara o vencimento com a data de hoje pelo relógio de São Paulo. A injeção de `Clock` permite testar a meia-noite sem depender da hora de execução.
3. [ChargeRepository](src/main/java/br/com/portfolio/payments/charge/ChargeRepository.java) concentra o acesso ao PostgreSQL, como um módulo que usa `pg.query`. O `INSERT ... SELECT ... RETURNING` só insere quando encontra o cliente. Se nenhuma linha voltar, o serviço informa o erro e o controller responde com `400`.

No GET, `@PathVariable UUID id` corresponde a `req.params.id`. O serviço chama `findById` do Spring Data JPA, verifica se a cobrança pendente pode ser confirmada e converte a entidade em `Charge`. O controller responde com `200` quando há resultado e `404` quando a busca volta vazia.

</details>

## Testes

Com o Docker ativo, execute na raiz do projeto.

```powershell
.\mvnw.cmd test
```

Os testes de integração usam Testcontainers com um PostgreSQL separado, as migrações reais e uma porta HTTP aleatória. Para rodar só os testes do serviço sem Docker, use `.\mvnw.cmd "-Dtest=ChargeServiceTest" test`.

Para testar a demo isolada, encerre com Ctrl+C os terminais do Spring e da prévia. A partir da raiz, pare o banco do projeto sem remover o volume. O teste do Chromium gera o build e usa temporariamente a porta 4173.

```powershell
docker compose stop postgres
Set-Location .\frontend
npm ci
npm test
npx playwright install chromium
npm run test:demo
npm audit
```

### Verificações da etapa 2

- Backend com Java 21 — 37 testes passaram, incluindo os 36 originais. O relógio fixo cobre 9, 10 e 60 segundos e o reinício da aplicação. A confirmação permanece única. Um marcador fictício definido no ambiente do `.\mvnw.cmd verify` não apareceu no log do Maven.
- Frontend — 29 testes passaram. Na demo, `npm run test:demo` também verifica no Chromium que um ano de cinco dígitos e o vencimento de ontem não geram registros. O teste cria uma cobrança para hoje e recarrega a página após a meia-noite simulada em São Paulo para confirmar que a cobrança vencida continua visível.
- Modo local — o Chromium registrou um POST e dois GETs para o mesmo ID. O PostgreSQL persistiu `RECEBIDA`.
- [Teste do build público](frontend/scripts/verify-demo.mjs) — com Spring Boot e PostgreSQL do projeto parados, o Chromium confirmou R$ 25,90, a mesma referência após recarregar, a mudança de status e zero chamadas à API, inclusive ao falhar o armazenamento. O marcador fictício de teste não apareceu nos arquivos gerados, no log de build nem no console do navegador.
- Dependências — `npm audit` não reportou vulnerabilidades. A consulta das 125 dependências resolvidas por `.\mvnw.cmd dependency:list` à base OSV não retornou avisos nesta execução. A pasta não contém repositório Git, por isso a verificação do histórico está pendente.

## Roadmap — segurança obrigatória antes de expor a API

**A API permanece local.** A demo estática independe da publicação do backend. Não há integração com o Asaas nesta etapa. Para autorizar uma futura publicação da API, concluir e registrar as verificações abaixo.

- [ ] **Isolar segredos.** Em uma futura integração, guardar a chave do Asaas somente no gerenciador de segredos do ambiente, com acesso exclusivo pelo backend. Separar sandbox e produção e usar um segredo diferente para o webhook. Proibir segredos no Git, frontend, imagens Docker, logs e respostas de erro. Em `.env.example`, usar apenas nomes e exemplos fictícios.
- [ ] **Validar entradas e autorizar no servidor.** Associar cada cobrança à sessão que a criou. Testar com duas sessões que a segunda não consegue ler os dados da primeira mesmo conhecendo o ID.
- [ ] **Limitar requisições e gravações.** Aplicar limites na entrada e cotas por sessão e globais no servidor, inclusive na criação de sessões. Verificar e consumir a cota de gravação de forma atômica com a operação. Disputar a última vaga com duas requisições simultâneas e comprovar que só uma grava. Com a cota esgotada, conferir que a contagem de registros não muda.
- [ ] **Testar vazamentos.** Repetir o teste do build com marcadores fictícios e ampliar a verificação para logs de execução, erros da API, imagens e pipeline. Nenhum marcador pode aparecer nas saídas públicas ou nos logs.
- [ ] **Revisar dependências e histórico.** Repetir as auditorias no artefato candidato e examinar o histórico Git completo, incluindo branches e tags. Se uma chave real tiver sido exposta, revogá-la e substituí-la. Apagar a chave do último commit é insuficiente.
