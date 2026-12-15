CREATE TABLE customers (
    id text PRIMARY KEY,
    name text NOT NULL
);

CREATE TABLE charges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    customer_id text NOT NULL REFERENCES customers (id),
    -- NUMERIC sem escala fixa permite rejeitar casas extras antes de qualquer arredondamento.
    amount numeric NOT NULL CHECK (amount > 0 AND amount < 1e17 AND scale(amount) <= 2),
    currency text NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
    due_date date NOT NULL,
    status text NOT NULL DEFAULT 'PENDENTE' CHECK (status = 'PENDENTE')
);
