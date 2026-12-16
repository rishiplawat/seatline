package dev.seatline.identity;

import dev.seatline.api.Models;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class DemoSecurity {
  // Intentionally public simulator credentials. Only installed with the demo profile.
  private static final Map<String, Models.Identity> TOKENS =
      Map.of(
          "demo-alice-token", new Models.Identity("alice", "CUSTOMER", "demo"),
          "demo-bob-token", new Models.Identity("bob", "CUSTOMER", "demo"),
          "demo-organiser-token", new Models.Identity("organiser", "ORGANISER", "demo"));

  @Bean
  SecurityFilterChain security(
      HttpSecurity http,
      Environment environment,
      ObjectMapper json,
      @Value("${seatline.cors-origin}") String origin)
      throws Exception {
    if (!environment.acceptsProfiles(Profiles.of("demo"))) {
      throw new IllegalStateException(
          "Production authentication is not configured. For local fictional data explicitly"
              + " activate the demo profile.");
    }
    var cors = new CorsConfiguration();
    cors.setAllowedOrigins(List.of(origin));
    cors.setAllowedMethods(List.of("GET", "POST", "DELETE", "OPTIONS"));
    cors.setAllowedHeaders(
        List.of("Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"));
    cors.setExposedHeaders(List.of("X-Request-ID", "Idempotency-Replayed"));
    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", cors);
    http.csrf(c -> c.disable())
        .cors(c -> c.configurationSource(source))
        .sessionManagement(c -> c.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .requestCache(c -> c.disable())
        .httpBasic(c -> c.disable())
        .formLogin(c -> c.disable())
        .authorizeHttpRequests(a ->
            a.requestMatchers("/actuator/health/liveness", "/actuator/health/readiness")
                .permitAll()
                .requestMatchers("/api/openapi/**", "/api/openapi", "/docs", "/swagger-ui/**")
                .permitAll()
                .requestMatchers(
                    HttpMethod.GET, "/api/v1/events", "/api/v1/events/**", "/api/v1/meta")
                .permitAll()
                .requestMatchers("/api/v1/organiser/**", "/api/v1/diagnostics/**")
                .hasRole("ORGANISER")
                .requestMatchers(
                    "/api/v1/holds/**", "/api/v1/holds", "/api/v1/bookings/**", "/api/v1/bookings")
                .hasRole("CUSTOMER")
                .requestMatchers("/api/v1/me")
                .authenticated()
                .anyRequest()
                .denyAll())
        .exceptionHandling(e ->
            e.authenticationEntryPoint((r, s, x) ->
                    error(
                        json,
                        r,
                        s,
                        401,
                        "UNAUTHENTICATED",
                        "A valid demo bearer token is required"))
                .accessDeniedHandler((r, s, x) ->
                    error(json, r, s, 403, "FORBIDDEN", "This role cannot perform this operation")))
        .addFilterBefore(
            new OncePerRequestFilter() {
              @Override
              protected void doFilterInternal(
                  HttpServletRequest r, HttpServletResponse s, FilterChain chain)
                  throws ServletException, IOException {
                String header = r.getHeader("Authorization");
                if (header != null) {
                  Models.Identity identity = null;
                  if (header.startsWith("Bearer ") && header.length() < 200) {
                    for (var entry : TOKENS.entrySet()) {
                      if (MessageDigest.isEqual(
                          header.substring(7).getBytes(StandardCharsets.UTF_8),
                          entry.getKey().getBytes(StandardCharsets.UTF_8)))
                        identity = entry.getValue();
                    }
                  }
                  if (identity == null) {
                    error(json, r, s, 401, "UNAUTHENTICATED", "Invalid demo bearer token");
                    return;
                  }
                  var authentication =
                      new UsernamePasswordAuthenticationToken(
                          identity.id(),
                          null,
                          List.of(new SimpleGrantedAuthority("ROLE_" + identity.role())));
                  SecurityContextHolder.getContext().setAuthentication(authentication);
                }
                chain.doFilter(r, s);
              }
            },
            UsernamePasswordAuthenticationFilter.class);
    return http.build();
  }

  private static void error(
      ObjectMapper json,
      HttpServletRequest r,
      HttpServletResponse s,
      int status,
      String code,
      String message)
      throws IOException {
    r.setAttribute("errorCode", code);
    s.setStatus(status);
    s.setContentType("application/json");
    s.getWriter()
        .write(
            json.writeValueAsString(
                new Models.Error(code, message, (String) r.getAttribute("requestId"))));
  }
}
