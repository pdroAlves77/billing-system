package br.com.portfolio.payments.charge;

import java.time.LocalDate;
import java.util.List;

record ChargePage(List<Charge> items, long total, int page, int size, LocalDate today, boolean simulationEnabled) {
}
