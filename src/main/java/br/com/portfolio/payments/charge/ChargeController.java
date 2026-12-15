package br.com.portfolio.payments.charge;

import java.net.URI;
import java.util.UUID;
import java.util.stream.Collectors;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;

@RestController
@RequestMapping("/charges")
class ChargeController {

    private final ChargeService service;

    ChargeController(ChargeService service) {
        this.service = service;
    }

    @PostMapping
    ResponseEntity<Charge> create(@RequestHeader("Idempotency-Key") String key,
                                  @Valid @RequestBody CreateChargeRequest request) {
        Charge charge = service.create(key, request);
        return ResponseEntity.created(URI.create("/charges/" + charge.id())).body(charge);
    }

    @ExceptionHandler(IdempotencyConflictException.class)
    ProblemDetail conflict(IdempotencyConflictException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
    }

    @GetMapping
    ChargePage list(@RequestParam(defaultValue = "ALL") ChargeFilter filter,
                    @RequestParam(defaultValue = "0") int page,
                    @RequestParam(defaultValue = "10") int size) {
        return service.list(filter, page, size);
    }

    @PostMapping("/{id}/simulate-receipt")
    ResponseEntity<Charge> simulateReceipt(@PathVariable UUID id) {
        return ResponseEntity.of(service.simulateReceipt(id));
    }

    @GetMapping("/{id}")
    ResponseEntity<Charge> findById(@PathVariable UUID id) {
        return ResponseEntity.of(service.findById(id));
    }

    @ExceptionHandler(InvalidChargeException.class)
    ProblemDetail invalidCharge(InvalidChargeException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalidFields(MethodArgumentNotValidException ex) {
        String detail = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getField() + " " + error.getDefaultMessage())
                .collect(Collectors.joining(" "));
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ProblemDetail invalidBody(HttpMessageNotReadableException ex) {
        if (ex.getCause() instanceof JacksonException json && !json.getPath().isEmpty()) {
            String field = json.getPath().getFirst().getPropertyName();
            return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                    "Campo desconhecido ou tipo inválido em " + field + ".");
        }
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "JSON inválido. Informe customerId, amount e dueDate como texto.");
    }
}
