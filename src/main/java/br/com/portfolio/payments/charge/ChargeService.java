package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ChargeService {

    private final ChargeRepository repository;
    private final Clock clock;
    private final ChargeStatusProvider provider;

    ChargeService(ChargeRepository repository, Clock clock, ChargeStatusProvider provider) {
        this.repository = repository;
        this.clock = clock;
        this.provider = provider;
    }

    @Transactional
    Charge create(CreateChargeRequest request) {
        BigDecimal amount = request.amountInReais();
        LocalDate dueDate = request.parsedDueDate();
        if (dueDate.isBefore(LocalDate.now(clock))) {
            throw new InvalidChargeException("O vencimento (dueDate) deve ser hoje ou depois em " + clock.getZone() + ".");
        }
        return repository.insert(request.customerId(), amount, dueDate, clock.instant())
                .map(ChargeEntity::toCharge)
                .orElseThrow(() -> new InvalidChargeException("Cliente não encontrado para o customerId informado."));
    }

    @Transactional
    Optional<Charge> findById(UUID id) {
        return repository.findById(id).map(entity -> {
            Charge charge = entity.toCharge();
            if (charge.status() == ChargeStatus.RECEBIDA || entity.createdAt() == null) {
                return charge;
            }
            if (provider.getStatus(charge.reference(), entity.createdAt()) == ChargeStatus.RECEBIDA) {
                entity.confirmReceipt(clock.instant());
            }
            return entity.toCharge();
        });
    }
}
