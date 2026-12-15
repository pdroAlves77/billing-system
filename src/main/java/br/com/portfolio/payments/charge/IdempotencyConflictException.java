package br.com.portfolio.payments.charge;

class IdempotencyConflictException extends RuntimeException {

    IdempotencyConflictException() {
        super("Idempotency-Key já usada em uma cobrança com dados diferentes.");
    }
}
