package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.NativeQuery;
import org.springframework.data.jpa.repository.Query;

interface ChargeRepository extends JpaRepository<ChargeEntity, UUID> {

    @NativeQuery("""
            INSERT INTO charges (idempotency_key, customer_id, amount, due_date, created_at)
            SELECT :key, id, :amount, :dueDate, :createdAt FROM customers WHERE id = :customerId
            ON CONFLICT (idempotency_key) DO NOTHING
            RETURNING *
            """)
    Optional<ChargeEntity> insert(String key, String customerId, BigDecimal amount, LocalDate dueDate, Instant createdAt);

    @NativeQuery("SELECT * FROM charges WHERE idempotency_key = :key")
    Optional<ChargeEntity> findByIdempotencyKey(String key);

    @Query("""
            select c from ChargeEntity c
            where :filter = 'ALL'
               or (:filter = 'PAID' and c.receivedAt is not null)
               or (:filter = 'PENDING' and c.receivedAt is null and c.dueDate >= :today)
               or (:filter = 'OVERDUE' and c.receivedAt is null and c.dueDate < :today)
            order by c.createdAt desc nulls last, c.id desc
            """)
    Page<ChargeEntity> list(String filter, LocalDate today, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from ChargeEntity c where c.id = :id")
    Optional<ChargeEntity> findForConfirmation(UUID id);
}
