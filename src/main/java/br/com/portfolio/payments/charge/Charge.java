package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonFormat;

record Charge(
        UUID id,
        UUID reference,
        String customerId,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount,
        String currency,
        LocalDate dueDate,
        ChargeStatus status,
        Instant createdAt,
        Instant receivedAt) {
}
