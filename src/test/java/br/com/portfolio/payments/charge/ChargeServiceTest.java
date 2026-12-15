package br.com.portfolio.payments.charge;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class ChargeServiceTest {

    private static final JsonMapper JSON = new JsonMapper();
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private static final Instant BEFORE_MIDNIGHT = Instant.parse("2030-06-01T02:59:59Z");
    private final ChargeRepository repository = mock(ChargeRepository.class);
    private final ChargeStatusProvider provider = mock(ChargeStatusProvider.class);
    private final ChargeService service = new ChargeService(repository, Clock.fixed(BEFORE_MIDNIGHT, ZONE), provider);

    private CreateChargeRequest request(String amountJson) {
        return JSON.readValue("""
                {"customerId":"cliente-demo","amount":%s,"dueDate":"2030-05-31"}
                """.formatted(amountJson), CreateChargeRequest.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"0\"", "\"0.00\"", "\"-1.00\"", "\"25.901\"", "\"25.900\"",
            "\"100000000000000000.00\"", "\"25,90\"", "\"1e2\"", "\"texto\"", "25.90", "null"})
    void rejectsInvalidAmountBeforeInsert(String amountJson) {
        assertThrows(InvalidChargeException.class, () -> service.create(request(amountJson)));
        verifyNoInteractions(repository);
    }

    @Test
    void acceptsOneCentUntilTheLastSecondOfTheDueDateInSaoPaulo() {
        BigDecimal cent = new BigDecimal("0.01");
        LocalDate dueDate = LocalDate.of(2030, 5, 31);
        Charge charge = new Charge(UUID.randomUUID(), UUID.randomUUID(), "cliente-demo",
                cent, "BRL", dueDate, ChargeStatus.PENDENTE);
        ChargeEntity entity = mock(ChargeEntity.class);
        when(entity.toCharge()).thenReturn(charge);
        when(repository.insert("cliente-demo", cent, dueDate, BEFORE_MIDNIGHT)).thenReturn(Optional.of(entity));

        assertEquals(charge, service.create(request("\"0.01\"")));
    }

    @Test
    void rejectsTheSameDueDateAtMidnightInSaoPaulo() {
        Clock midnight = Clock.fixed(BEFORE_MIDNIGHT.plusSeconds(1), ZONE);
        ChargeService nextDay = new ChargeService(repository, midnight, provider);

        assertThrows(InvalidChargeException.class, () -> nextDay.create(request("\"0.01\"")));
        verifyNoInteractions(repository);
    }

    @Test
    void reportsUnknownCustomerWhenInsertReturnsNoRow() {
        when(repository.insert("cliente-demo", new BigDecimal("25.90"), LocalDate.of(2030, 5, 31), BEFORE_MIDNIGHT))
                .thenReturn(Optional.empty());

        InvalidChargeException error = assertThrows(InvalidChargeException.class,
                () -> service.create(request("\"25.9\"")));
        assertEquals("Cliente não encontrado para o customerId informado.", error.getMessage());
    }
}
