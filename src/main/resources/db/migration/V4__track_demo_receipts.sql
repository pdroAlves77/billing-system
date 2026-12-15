-- As cobranças da etapa 1 não têm instante de criação e ficam fora da simulação.
ALTER TABLE charges
    ADD COLUMN created_at timestamptz,
    ADD COLUMN received_at timestamptz,
    DROP CONSTRAINT charges_status_check,
    ADD CONSTRAINT charges_status_check CHECK (
        (status = 'PENDENTE' AND received_at IS NULL)
        OR (status = 'RECEBIDA' AND received_at IS NOT NULL)
    );
