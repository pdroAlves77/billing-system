package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ChargeService {

    private final ChargeRepository repository;
    private final Clock clock;
    private final boolean simulationEnabled;

    ChargeService(ChargeRepository repository, Clock clock,
                  @Value("${payments.simulation.enabled:false}") boolean simulationEnabled) {
        this.repository = repository;
        this.clock = clock;
        this.simulationEnabled = simulationEnabled;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    Charge create(String key, CreateChargeRequest request) {
        if (key.isBlank() || key.length() > 255) {
            throw new InvalidChargeException("Informe uma Idempotency-Key não vazia de até 255 caracteres.");
        }
        if (request.currency() != null && !"BRL".equals(request.currency())) {
            if (repository.findByIdempotencyKey(key).isPresent()) {
                throw new IdempotencyConflictException();
            }
            throw new InvalidChargeException("A única moeda aceita em currency é BRL.");
        }
        BigDecimal amount = request.amountInReais();
        LocalDate dueDate = request.parsedDueDate();
        boolean expired = dueDate.isBefore(LocalDate.now(clock));
        if (!expired) {
            var inserted = repository.insert(key, request.customerId(), amount, dueDate, clock.instant());
            if (inserted.isPresent()) {
                return inserted.get().toCharge();
            }
        }

        // Em READ COMMITTED, um novo SELECT enxerga a transação concorrente que venceu o INSERT.
        // O vencimento limita apenas novas cobranças, inclusive se o reenvio ocorrer no dia seguinte.
        Charge existing = repository.findByIdempotencyKey(key)
                .map(ChargeEntity::toCharge)
                .orElseThrow(() -> new InvalidChargeException(expired
                        ? "O vencimento (dueDate) deve ser hoje ou depois em " + clock.getZone() + "."
                        : "Cliente não encontrado para o customerId informado."));
        if (!existing.customerId().equals(request.customerId())
                || existing.amount().compareTo(amount) != 0 || !existing.dueDate().equals(dueDate)) {
            throw new IdempotencyConflictException();
        }
        return existing;
    }

    @Transactional(readOnly = true)
    ChargePage list(ChargeFilter filter, int page, int size) {
        if (page < 0 || size < 1 || size > 100 || (long) page * size > Integer.MAX_VALUE) {
            throw new InvalidChargeException("Informe uma página a partir de 0 e um tamanho entre 1 e 100.");
        }
        LocalDate today = LocalDate.now(clock);
        var result = repository.list(filter.name(), today, PageRequest.of(page, size)).map(ChargeEntity::toCharge);
        return new ChargePage(result.getContent(), result.getTotalElements(), page, size, today, simulationEnabled);
    }

    @Transactional(readOnly = true)
    Optional<Charge> findById(UUID id) {
        return repository.findById(id).map(ChargeEntity::toCharge);
    }

    @Transactional
    Optional<Charge> simulateReceipt(UUID id) {
        if (!simulationEnabled) {
            return Optional.empty();
        }
        return repository.findForConfirmation(id).map(entity -> {
            entity.confirmReceipt(clock.instant().truncatedTo(ChronoUnit.MICROS));
            return entity.toCharge();
        });
    }
}
