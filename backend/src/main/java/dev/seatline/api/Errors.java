package dev.seatline.api;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class Errors {
  @ExceptionHandler(ApiException.class)
  ResponseEntity<Models.Error> business(ApiException e, HttpServletRequest r) {
    return response(e.status(), e.code(), e.getMessage(), r);
  }

  @ExceptionHandler({
    MethodArgumentNotValidException.class,
    HttpMessageNotReadableException.class,
    ConstraintViolationException.class,
    HandlerMethodValidationException.class,
    MethodArgumentTypeMismatchException.class,
    MissingRequestHeaderException.class
  })
  ResponseEntity<Models.Error> invalid(Exception e, HttpServletRequest r) {
    return response(400, "INVALID_REQUEST", "Invalid or missing request input", r);
  }

  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Models.Error> database(DataAccessException e, HttpServletRequest r) {
    LoggerFactory.getLogger(Errors.class)
        .warn("database_request_failed type={}", e.getClass().getSimpleName());
    return response(
        503,
        "DATABASE_UNAVAILABLE",
        "Database unavailable or busy; retry with the same idempotency key",
        r);
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<Models.Error> missing(Exception e, HttpServletRequest r) {
    return response(404, "NOT_FOUND", "Resource not found", r);
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<Models.Error> method(Exception e, HttpServletRequest r) {
    return response(405, "METHOD_NOT_ALLOWED", "Method not allowed", r);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Models.Error> unexpected(Exception e, HttpServletRequest r) {
    LoggerFactory.getLogger(Errors.class)
        .error("unexpected_request_failure type={}", e.getClass().getSimpleName());
    return response(500, "INTERNAL_ERROR", "Unexpected server error", r);
  }

  @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
  ResponseEntity<Models.Error> unsupported(Exception e, HttpServletRequest r) {
    return response(415, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body", r);
  }

  @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
  ResponseEntity<Models.Error> unacceptable(Exception e, HttpServletRequest r) {
    return response(406, "NOT_ACCEPTABLE", "This API returns JSON", r);
  }

  private ResponseEntity<Models.Error> response(
      int status, String code, String message, HttpServletRequest r) {
    r.setAttribute("errorCode", code);
    return ResponseEntity.status(status)
        .contentType(MediaType.APPLICATION_JSON)
        .body(new Models.Error(code, message, (String) r.getAttribute("requestId")));
  }
}
