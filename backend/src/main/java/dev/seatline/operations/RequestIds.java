package dev.seatline.operations;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIds extends OncePerRequestFilter {
  @Override
  protected void doFilterInternal(HttpServletRequest r, HttpServletResponse s, FilterChain chain)
      throws ServletException, IOException {
    String supplied = r.getHeader("X-Request-ID");
    String id =
        supplied != null && supplied.matches("[A-Za-z0-9_-]{1,64}")
            ? supplied
            : UUID.randomUUID().toString();
    r.setAttribute("requestId", id);
    s.setHeader("X-Request-ID", id);
    long start = System.nanoTime();
    try (var ignored = MDC.putCloseable("requestId", id)) {
      try {
        chain.doFilter(r, s);
      } finally {
        LoggerFactory.getLogger(RequestIds.class)
            .atInfo()
            .addKeyValue("method", r.getMethod())
            .addKeyValue("route", r.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE))
            .addKeyValue("status", s.getStatus())
            .addKeyValue("errorCode", r.getAttribute("errorCode"))
            .addKeyValue("durationMs", (System.nanoTime() - start) / 1_000_000)
            .log("http_request");
      }
    }
  }
}
