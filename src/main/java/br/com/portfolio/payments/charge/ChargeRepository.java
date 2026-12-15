package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.NativeQuery;

interface ChargeRepository extends JpaRepository<ChargeEntity, UUID> {

    // O PostgreSQL só insere se encontrar o cliente e devolve a linha com os valores gerados.
    @NativeQuery("""
            INSERT INTO charges (customer_id, amount, due_date, created_at)
            SELECT id, :amount, :dueDate, :createdAt FROM customers WHERE id = :customerId
            RETURNING *
            """)
    Optional<ChargeEntity> insert(String customerId, BigDecimal amount, LocalDate dueDate, Instant createdAt);

    // Duas consultas simultâneas da mesma cobrança precisam observar uma única confirmação.
    @Override
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ChargeEntity> findById(UUID id);
}
