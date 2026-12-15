package br.com.portfolio.payments.charge;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.springframework.stereotype.Component;

@Component
class DemoChargeStatusProvider implements ChargeStatusProvider {

    private static final Duration DELAY = Duration.ofSeconds(10);

    private final Clock clock;

    DemoChargeStatusProvider(Clock clock) {
        this.clock = clock;
    }

    @Override
    public ChargeStatus getStatus(UUID reference, Instant createdAt) {
        return clock.instant().isBefore(createdAt.plus(DELAY))
                ? ChargeStatus.PENDENTE
                : ChargeStatus.RECEBIDA;
    }
}
