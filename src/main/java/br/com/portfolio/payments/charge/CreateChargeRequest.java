package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import tools.jackson.databind.JsonNode;

record CreateChargeRequest(
        @NotBlank(message = "é obrigatório.") String customerId,
        @NotNull(message = "é obrigatório.") JsonNode amount,
        String currency,
        @NotBlank(message = "é obrigatório.") String dueDate) {

    private static final Pattern DECIMAL = Pattern.compile("-?[0-9]+(\\.[0-9]{1,2})?");
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("99999999999999999.99");

    BigDecimal amountInReais() {
        if (currency != null && !"BRL".equals(currency)) {
            throw new InvalidChargeException("A única moeda aceita em currency é BRL.");
        }
        // Preserva o tipo JSON original para impedir a conversão automática de número em texto.
        if (amount == null || amount.isNull()) {
            throw new InvalidChargeException("amount é obrigatório.");
        }
        if (!amount.isString() || !DECIMAL.matcher(amount.stringValue()).matches()) {
            throw new InvalidChargeException("Envie amount como texto decimal com ponto e até duas casas decimais.");
        }
        BigDecimal value = new BigDecimal(amount.stringValue());
        if (value.signum() <= 0) {
            throw new InvalidChargeException("O valor de amount deve ser maior que zero.");
        }
        if (value.compareTo(MAX_AMOUNT) > 0) {
            throw new InvalidChargeException("O valor máximo de amount é " + MAX_AMOUNT + ".");
        }
        return value.setScale(2);
    }

    LocalDate parsedDueDate() {
        if (dueDate != null && dueDate.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
            try {
                return LocalDate.parse(dueDate);
            } catch (DateTimeParseException ex) {
                throw new InvalidChargeException("A data informada em dueDate não existe.");
            }
        }
        throw new InvalidChargeException("Informe dueDate no formato AAAA-MM-DD.");
    }
}
