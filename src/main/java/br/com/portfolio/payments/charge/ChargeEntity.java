package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "charges")
class ChargeEntity {

    @Id
    private UUID id;

    @Column(nullable = false, unique = true)
    private UUID reference;

    @Column(name = "customer_id", nullable = false)
    private String customerId;

    @Column(nullable = false, precision = 19, scale = 2)
    private BigDecimal amount;

    private String currency;

    @Column(name = "due_date", nullable = false)
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    private ChargeStatus status;

    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @Column(name = "received_at")
    private Instant receivedAt;

    protected ChargeEntity() {
    }

    Instant createdAt() {
        return createdAt;
    }

    void confirmReceipt(Instant now) {
        if (status == ChargeStatus.PENDENTE) {
            status = ChargeStatus.RECEBIDA;
            receivedAt = now;
        }
    }

    Charge toCharge() {
        return new Charge(id, reference, customerId, amount, currency, dueDate, status);
    }
}
