# Billing System

O Billing System é um painel para registrar cobranças avulsas em reais e acompanhar o que ainda precisa ser pago. A lista separa cobranças pendentes, pagas e vencidas. Nos detalhes, dá pra consultar o histórico sem perder de vista a referência da cobrança.

[**Abrir a demo**](https://billing-system-demo-xi.vercel.app/) · A demo usa dados fictícios e guarda as alterações no navegador. Nenhum pagamento real é processado.

## Como funciona

A interface foi feita em React e TypeScript. No modo local, ela usa uma API em Java 21 e Spring Boot. O PostgreSQL roda via Docker Compose, e o Flyway aplica as migrações do banco.

Um caso que o projeto trata é quando a cobrança é gravada, mas a conexão cai antes de o usuário receber a confirmação. Se o mesmo pedido for reenviado com a mesma chave de idempotência, a API devolve a cobrança original. Se os dados mudarem, ela rejeita o pedido com `409 Conflict`. Uma restrição no PostgreSQL impede que duas requisições com a mesma chave criem duas cobranças.

Dá pra ver esse fluxo na demo: em **Nova cobrança**, marque **Simular perda de conexão** e clique em **Tentar novamente**. A lista deve mostrar uma única cobrança, com a referência original.

## O que quero acrescentar

Quero que o Billing System gere um QR Code Pix para cada cobrança e atualize o painel quando o pagamento for confirmado. Vou testar primeiro no sandbox do Asaas, incluindo o caso em que a mesma confirmação chega duas vezes. A ideia é oferecer pagamentos reais num ambiente separado e manter a demo do portfólio livre pra testar sem movimentar dinheiro.

