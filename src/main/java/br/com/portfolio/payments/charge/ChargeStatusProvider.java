package br.com.portfolio.payments.charge;

import java.time.Instant;
import java.util.UUID;

interface ChargeStatusProvider {
    ChargeStatus getStatus(UUID reference, Instant createdAt);
}
