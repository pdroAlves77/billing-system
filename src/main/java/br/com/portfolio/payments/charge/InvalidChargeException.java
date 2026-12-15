package br.com.portfolio.payments.charge;

class InvalidChargeException extends RuntimeException {

    InvalidChargeException(String message) {
        super(message);
    }
}
