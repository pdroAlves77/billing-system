-- As cobranças anteriores à V5 não receberam chave e mantêm NULL.
ALTER TABLE charges
    ADD COLUMN idempotency_key varchar(255),
    ADD CONSTRAINT charges_idempotency_key_unique UNIQUE (idempotency_key);
