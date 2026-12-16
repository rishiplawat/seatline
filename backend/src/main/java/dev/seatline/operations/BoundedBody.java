package dev.seatline.operations;

import dev.seatline.api.Models;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.*;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
public class BoundedBody extends OncePerRequestFilter {
  private static final int MAX = 16 * 1024;
  private final ObjectMapper json;

  public BoundedBody(ObjectMapper json) {
    this.json = json;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest r, HttpServletResponse s, FilterChain chain)
      throws IOException, ServletException {
    if (!r.getMethod().equals("POST")) {
      chain.doFilter(r, s);
      return;
    }
    byte[] bytes = r.getContentLengthLong() > MAX ? null : r.getInputStream().readNBytes(MAX + 1);
    if (bytes == null || bytes.length > MAX) {
      r.setAttribute("errorCode", "REQUEST_TOO_LARGE");
      s.setStatus(413);
      s.setContentType("application/json");
      s.getWriter()
          .write(
              json.writeValueAsString(
                  new Models.Error(
                      "REQUEST_TOO_LARGE",
                      "Request body exceeds 16 KiB",
                      (String) r.getAttribute("requestId"))));
      return;
    }
    var stream = new ByteArrayInputStream(bytes);
    chain.doFilter(
        new HttpServletRequestWrapper(r) {
          @Override
          public ServletInputStream getInputStream() {
            return new ServletInputStream() {
              @Override
              public int read() {
                return stream.read();
              }

              @Override
              public int read(byte[] b, int off, int len) {
                return stream.read(b, off, len);
              }

              @Override
              public boolean isFinished() {
                return stream.available() == 0;
              }

              @Override
              public boolean isReady() {
                return true;
              }

              @Override
              public void setReadListener(ReadListener listener) {
                throw new UnsupportedOperationException("Synchronous JSON requests only");
              }
            };
          }

          @Override
          public BufferedReader getReader() {
            return new BufferedReader(
                new InputStreamReader(getInputStream(), java.nio.charset.StandardCharsets.UTF_8));
          }
        },
        s);
  }
}
