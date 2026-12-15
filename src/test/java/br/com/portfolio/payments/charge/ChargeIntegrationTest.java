package br.com.portfolio.payments.charge;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import br.com.portfolio.payments.PaymentsApplication;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.spy;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ChargeIntegrationTest {

    private static final Instant START = Instant.parse("2030-05-31T12:00:00Z");
    private static final String BODY = """
            {"customerId":"cliente-demo","amount":"25.90","dueDate":"2030-05-31"}
            """;

    @TestConfiguration(proxyBeanMethods = false)
    static class FixedTime {
        @Bean
        @Primary
        Clock testClock(@Qualifier("chargeClock") Clock systemClock) {
            return spy(Clock.fixed(START, systemClock.getZone()));
        }
    }

    private final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");
    private final HttpClient http = HttpClient.newHttpClient();
    private final JsonMapper json = new JsonMapper();
    private ConfigurableApplicationContext backend;
    private URI charges;

    @BeforeAll
    void start() {
        postgres.start();
        startBackend();
    }

    private void startBackend() {
        startBackend(true);
    }

    private void startBackend(boolean simulationEnabled) {
        backend = new SpringApplication(PaymentsApplication.class, FixedTime.class).run(
                "--server.address=127.0.0.1", "--server.port=0",
                "--payments.simulation.enabled=" + simulationEnabled,
                "--spring.datasource.url=" + postgres.getJdbcUrl(),
                "--spring.datasource.username=" + postgres.getUsername(),
                "--spring.datasource.password=" + postgres.getPassword());
        String port = backend.getEnvironment().getRequiredProperty("local.server.port");
        charges = URI.create("http://127.0.0.1:" + port + "/charges");
    }

    @AfterAll
    void stop() {
        if (backend != null) {
            backend.close();
        }
        http.close();
        postgres.stop();
    }

    @Test
    void retriesWithEquivalentDataWithoutCreatingAnotherCharge() throws Exception {
        long before = chargeCount();
        String key = UUID.randomUUID().toString();
        var first = post(key, BODY);
        var retry = post(key, """
                {"dueDate":"2030-05-31","amount":"25.9","customerId":"cliente-demo","currency":"BRL"}
                """);
        assertSameCreation(first, retry);
        assertEquals(before + 1, chargeCount());
    }

    @Test
    void retriesPendingChargeAcrossMidnightInSaoPauloWithoutDuplicatingIt() throws Exception {
        Clock clock = backend.getBean(Clock.class);
        Instant midnight = Instant.parse("2030-06-01T03:00:00Z");
        String key = UUID.randomUUID().toString();
        long before = chargeCount();
        try {
            doReturn(midnight.minusSeconds(1)).when(clock).instant();
            var first = post(key, BODY);
            assertEquals(201, first.statusCode(), first.body());
            var charge = json.readTree(first.body());
            assertEquals("PENDENTE", charge.get("status").stringValue());

            doReturn(midnight).when(clock).instant();
            assertSameCreation(first, post(key, BODY));
            assertTrue(list("OVERDUE").contains(charge.get("id").stringValue()));
            assertEquals(409, post(key, BODY.replace("25.90", "25.91")).statusCode());
            assertEquals(400, post(UUID.randomUUID().toString(), BODY).statusCode());
            assertEquals(before + 1, chargeCount());
        } finally {
            doReturn(START).when(clock).instant();
        }
    }

    @Test
    void concurrentPostsReturnOneCharge() throws Exception {
        long before = chargeCount();
        String key = UUID.randomUUID().toString();
        var start = new CyclicBarrier(2);
        Callable<HttpResponse<String>> send = () -> {
            start.await(5, TimeUnit.SECONDS);
            return post(key, BODY);
        };
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(send);
            var second = executor.submit(send);
            assertSameCreation(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
        }
        assertEquals(before + 1, chargeCount());
    }

    private void assertSameCreation(HttpResponse<String> first, HttpResponse<String> retry) {
        assertEquals(201, first.statusCode(), first.body());
        assertEquals(201, retry.statusCode(), retry.body());
        assertEquals(first.headers().firstValue("Location").orElseThrow(),
                retry.headers().firstValue("Location").orElseThrow());
        assertEquals(json.readTree(first.body()), json.readTree(retry.body()));
    }

    @Test
    void conflictingDataReturns409AndPreservesOriginal() throws Exception {
        long before = chargeCount();
        String key = UUID.randomUUID().toString();
        var first = post(key, BODY);
        assertEquals(201, first.statusCode(), first.body());
        assertEquals(409, post(key, BODY.replace("25.90", "25.91")).statusCode());
        assertEquals(409, post(key, BODY.replace("2030-05-31", "2030-06-01")).statusCode());
        assertEquals(409, post(key, BODY.replace("cliente-demo", "outro")).statusCode());
        assertEquals(409, post(key, BODY.replace("}", ",\"currency\":\"USD\"}")).statusCode());
        assertSameCreation(first, post(key, BODY));
        assertEquals(before + 1, chargeCount());
    }

    @Test
    void databaseRejectsDuplicateIdempotencyKeysEvenForDirectInserts() throws Exception {
        String key = UUID.randomUUID().toString();
        assertEquals(201, post(key, BODY).statusCode());
        var jdbc = backend.getBean(JdbcClient.class);
        assertThrows(DuplicateKeyException.class, () -> jdbc.sql("""
                INSERT INTO charges (customer_id, amount, due_date, idempotency_key)
                VALUES ('cliente-demo', 1.00, DATE '2099-01-01', :key)
                """).param("key", key).update());
    }

    @Test
    void differentKeysCreateDistinctCharges() throws Exception {
        long before = chargeCount();
        var first = post("operation-A", BODY);
        var second = post("operation-B", BODY);
        assertEquals(201, first.statusCode(), first.body());
        assertEquals(201, second.statusCode(), second.body());
        var a = json.readTree(first.body());
        var b = json.readTree(second.body());
        assertNotEquals(a.get("id"), b.get("id"));
        assertNotEquals(a.get("reference"), b.get("reference"));
        assertEquals(before + 2, chargeCount());
    }

    @Test
    void missingBlankOrOversizedKeyReturns400WithoutWriting() throws Exception {
        long before = chargeCount();
        assertEquals(400, post(null, BODY).statusCode());
        assertEquals(400, post("  ", BODY).statusCode());
        assertEquals(400, post("x".repeat(256), BODY).statusCode());
        assertEquals(before, chargeCount());
    }

    @Test
    void readsTheSameChargeAfterRestartingTheBackend() throws Exception {
        LocalDate dueDate = LocalDate.now(backend.getBean(Clock.class)).plusDays(1);
        HttpResponse<String> created = post("""
                {"customerId":"cliente-demo","amount":"25.90","dueDate":"%s"}
                """.formatted(dueDate));

        assertEquals(201, created.statusCode(), created.body());
        JsonNode charge = json.readTree(created.body());
        UUID id = UUID.fromString(charge.get("id").stringValue());
        String location = created.headers().firstValue("Location").orElseThrow();
        assertEquals("/charges/" + id, location);
        assertFalse(charge.get("reference").stringValue().isBlank());
        assertEquals("cliente-demo", charge.get("customerId").stringValue());
        assertEquals("PENDENTE", charge.get("status").stringValue());
        assertEquals("BRL", charge.get("currency").stringValue());
        assertEquals("25.90", charge.get("amount").stringValue());
        assertEquals(dueDate.toString(), charge.get("dueDate").stringValue());

        HttpResponse<String> initial = get(location);
        assertEquals(200, initial.statusCode());
        assertEquals(charge, json.readTree(initial.body()));

        backend.close();
        startBackend();

        HttpResponse<String> fetched = get(location);
        assertEquals(200, fetched.statusCode());
        assertEquals(charge, json.readTree(fetched.body()));

        HttpResponse<String> second = post("cliente-demo", "\"0.01\"", "BRL", dueDate.toString());
        assertEquals(201, second.statusCode(), second.body());
        JsonNode cent = json.readTree(second.body());
        assertEquals("0.01", cent.get("amount").stringValue());
        assertNotEquals(charge.get("reference"), cent.get("reference"));
    }

    @Test
    void onlyExplicitSimulationConfirmsOnceAndSurvivesRestartAndReplay() throws Exception {
        Clock clock = backend.getBean(Clock.class);
        String key = UUID.randomUUID().toString();
        HttpResponse<String> created = post(key, BODY);
        assertEquals(201, created.statusCode(), created.body());
        String location = created.headers().firstValue("Location").orElseThrow();
        var original = json.readTree(created.body()).asObject();
        assertEquals("PENDENTE", original.get("status").stringValue());
        UUID id = UUID.fromString(original.get("id").stringValue());

        doReturn(START.plusSeconds(10)).when(clock).instant();
        assertEquals(original, json.readTree(get(location).body()));

        var received = original.deepCopy().put("status", "RECEBIDA").put("receivedAt", START.plusSeconds(10).toString());
        assertEquals(received, json.readTree(simulate(location).body()));
        assertEquals(received, json.readTree(get(location).body()));
        assertEquals(START.plusSeconds(10), receivedAt(id));

        doReturn(START.plusSeconds(60)).when(clock).instant();
        assertEquals(received, json.readTree(simulate(location).body()));
        assertEquals(received, json.readTree(get(location).body()));
        assertEquals(START.plusSeconds(10), receivedAt(id));

        doReturn(START.plusSeconds(86400)).when(clock).instant();
        assertEquals(received, json.readTree(post(key, BODY).body()));

        // O relógio volta ao início no novo contexto. O estado persistido prevalece.
        backend.close();
        startBackend(false);
        try {
            assertFalse(json.readTree(get("/charges").body()).get("simulationEnabled").booleanValue());
            assertEquals(404, simulate(location).statusCode());
            assertEquals(received, json.readTree(get(location).body()));
            assertEquals(received, json.readTree(post(key, BODY).body()));
            assertEquals(START.plusSeconds(10), receivedAt(id));
        } finally {
            backend.close();
            startBackend();
        }
    }

    private HttpResponse<String> simulate(String location) throws IOException, InterruptedException {
        var request = HttpRequest.newBuilder(charges.resolve(location + "/simulate-receipt"))
                .POST(HttpRequest.BodyPublishers.noBody()).build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void filtersBeforePagingAndNeverConfirmsOnRead() throws Exception {
        Clock clock = backend.getBean(Clock.class);
        var unpaid = post(BODY);
        var paid = post(BODY);
        var pending = post(BODY.replace("2030-05-31", "2030-06-01"));
        var unpaidPath = unpaid.headers().firstValue("Location").orElseThrow();
        assertEquals(200, simulate(paid.headers().firstValue("Location").orElseThrow()).statusCode());
        doReturn(START.plusSeconds(86400)).when(clock).instant();
        try {
            var overdueList = list("OVERDUE");
            var paidList = list("PAID");
            var pendingList = list("PENDING");
            String unpaidId = json.readTree(unpaid.body()).get("id").stringValue();
            String paidId = json.readTree(paid.body()).get("id").stringValue();
            assertTrue(overdueList.contains(unpaidId));
            assertFalse(overdueList.contains(paidId));
            assertFalse(pendingList.contains(unpaidId));
            assertTrue(pendingList.contains(json.readTree(pending.body()).get("id").stringValue()));
            assertTrue(paidList.contains(paidId));
            assertFalse(paidList.contains(unpaidId));
            assertEquals(json.readTree(unpaid.body()), json.readTree(get(unpaidPath).body()));
            assertTrue(json.readTree(get(unpaidPath).body()).get("receivedAt").isNull());

            var first = json.readTree(get("/charges?size=1").body());
            var second = json.readTree(get("/charges?size=1&page=1").body());
            assertTrue(first.get("simulationEnabled").booleanValue());
            assertEquals(chargeCount(), first.get("total").longValue());
            assertEquals(1, first.get("items").size());
            assertNotEquals(first.get("items").get(0).get("id"), second.get("items").get(0).get("id"));
            assertEquals(400, get("/charges?size=101").statusCode());
            assertEquals(400, get("/charges?page=-1").statusCode());
        } finally {
            doReturn(START).when(clock).instant();
        }
    }

    private List<String> list(String filter) throws Exception {
        var response = get("/charges?filter=" + filter + "&size=100");
        assertEquals(200, response.statusCode(), response.body());
        var result = json.readTree(response.body());
        var ids = result.get("items").valueStream().map(item -> item.get("id").stringValue()).toList();
        assertEquals(ids.size(), result.get("total").intValue());
        return ids;
    }

    private Instant receivedAt(UUID id) {
        return backend.getBean(JdbcClient.class)
                .sql("SELECT received_at FROM charges WHERE id = :id")
                .param("id", id)
                .query(OffsetDateTime.class).single().toInstant();
    }

    @Test
    void missingIdReturns404() throws Exception {
        assertEquals(404, get("/charges/" + UUID.randomUUID()).statusCode());
    }

    @ParameterizedTest
    @CsvSource({"25, 25.00", "0.1, 0.10", "99999999999999999.99, 99999999999999999.99"})
    void normalizesAmountsOnBothEndpoints(String input, String expected) throws Exception {
        HttpResponse<String> created = post("""
                {"customerId":"cliente-demo","amount":"%s","dueDate":"2099-01-01"}
                """.formatted(input));
        assertEquals(201, created.statusCode(), created.body());
        assertEquals(expected, json.readTree(created.body()).get("amount").stringValue());

        HttpResponse<String> fetched = get(created.headers().firstValue("Location").orElseThrow());
        assertEquals(200, fetched.statusCode());
        assertEquals(expected, json.readTree(fetched.body()).get("amount").stringValue());
    }

    @Test
    void databaseEnforcesUniqueReference() throws Exception {
        HttpResponse<String> created = post("cliente-demo", "\"25\"", "BRL", "2099-01-01");
        assertEquals(201, created.statusCode(), created.body());
        UUID reference = UUID.fromString(json.readTree(created.body()).get("reference").stringValue());
        JdbcClient jdbc = backend.getBean(JdbcClient.class);
        assertThrows(DuplicateKeyException.class, () -> jdbc.sql("""
                INSERT INTO charges (reference, customer_id, amount, due_date)
                VALUES (:reference, 'cliente-demo', 1.00, DATE '2099-01-01')
                """).param("reference", reference).update());
    }

    @ParameterizedTest
    @CsvSource({
            "customerId, '{\"amount\":\"25\",\"dueDate\":\"2099-01-01\"}'",
            "amount, '{\"customerId\":\"cliente-demo\",\"dueDate\":\"2099-01-01\"}'",
            "dueDate, '{\"customerId\":\"cliente-demo\",\"amount\":\"25\"}'"
    })
    void missingFieldReturns400WithoutWriting(String field, String body) throws Exception {
        long before = chargeCount();
        HttpResponse<String> response = post(body);
        assertEquals(400, response.statusCode(), response.body());
        String detail = json.readTree(response.body()).get("detail").stringValue();
        assertTrue(detail.contains(field) && detail.contains("obrigatório"), detail);
        assertEquals(before, chargeCount());
    }

    @ParameterizedTest
    @CsvSource({
            "cliente-demo, '\"0\"',      BRL, 2099-01-01, amount",
            "cliente-demo, '\"0.00\"',   BRL, 2099-01-01, amount",
            "cliente-demo, '\"-1.00\"',  BRL, 2099-01-01, amount",
            "cliente-demo, '\"-7\"',     BRL, 2099-01-01, amount",
            "cliente-demo, '\"25.901\"', BRL, 2099-01-01, amount",
            "cliente-demo, '\"100000000000000000.00\"', BRL, 2099-01-01, amount",
            "cliente-demo, '\"25,90\"',  BRL, 2099-01-01, amount",
            "cliente-demo, 25.90,        BRL, 2099-01-01, amount",
            "cliente-demo, '\"25.90\"',  USD, 2099-01-01, currency",
            "cliente-demo, '\"25.90\"',  BRL, 2000-01-01, dueDate",
            "cliente-demo, '\"25.90\"',  BRL, 2099-02-29, dueDate",
            "cliente-demo, '\"25.90\"',  BRL, 31/12/2099, dueDate",
            "desconhecido, '\"25.90\"',  BRL, 2099-01-01, customerId"
    })
    void badInputReturns400WithoutWriting(String customer, String amountJson, String currency,
                                         String dueDate, String field) throws Exception {
        long before = chargeCount();
        HttpResponse<String> response = post(customer, amountJson, currency, dueDate);

        assertEquals(400, response.statusCode(), response.body());
        assertTrue(json.readTree(response.body()).get("detail").stringValue().contains(field), response.body());
        assertEquals(before, chargeCount());
    }

    private long chargeCount() {
        return backend.getBean(JdbcClient.class).sql("SELECT count(*) FROM charges").query(Long.class).single();
    }

    private HttpResponse<String> post(String customer, String amountJson, String currency, String dueDate)
            throws IOException, InterruptedException {
        String body = """
                {"customerId":"%s","amount":%s,"currency":"%s","dueDate":"%s"}
                """.formatted(customer, amountJson, currency, dueDate);
        return post(body);
    }

    private HttpResponse<String> post(String body) throws IOException, InterruptedException {
        return post(UUID.randomUUID().toString(), body);
    }

    private HttpResponse<String> post(String key, String body) throws IOException, InterruptedException {
        var builder = HttpRequest.newBuilder(charges);
        if (key != null) {
            builder.header("Idempotency-Key", key);
        }
        HttpRequest request = builder
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> get(String location) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(charges.resolve(location)).GET().build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }
}
