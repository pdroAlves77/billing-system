-- A restrição da V1 já limita os valores existentes a 17 inteiros e duas casas.
ALTER TABLE charges ALTER COLUMN amount TYPE NUMERIC(19, 2);
