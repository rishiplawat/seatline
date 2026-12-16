package dev.seatline.api;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.media.BooleanSchema;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.ObjectSchema;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import java.util.LinkedHashSet;
import java.util.List;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@OpenAPIDefinition(
    info =
        @Info(
            title = "Seatline — booking simulator",
            version = "v1",
            description =
                "Fictional events and deterministic simulated payments. All timestamps UTC, amounts"
                    + " integer minor units. Demo tokens only; see frontend handoff."))
@SecurityScheme(
    name = "demoBearer",
    type = SecuritySchemeType.HTTP,
    scheme = "bearer",
    bearerFormat = "demo token")
public class OpenApiConfiguration {
  @Bean
  OpenApiCustomizer errorSchemas() {
    return api -> {
      api.getComponents()
          .addSchemas(
              "ApiError",
              new ObjectSchema()
                  .required(List.of("code", "message", "requestId"))
                  .addProperty("code", new StringSchema())
                  .addProperty("message", new StringSchema())
                  .addProperty("requestId", new StringSchema()));
      api.getPaths()
          .forEach((route, path) ->
              path.readOperationsMap()
                  .forEach((method, op) -> {
                    boolean post = method == PathItem.HttpMethod.POST;
                    boolean checkout = route.endsWith("/simulated-checkout");
                    boolean creation = route.equals("/api/v1/holds") && post;
                    boolean mutation =
                        route.startsWith("/api/v1/holds/{")
                            && (post || method == PathItem.HttpMethod.DELETE);
                    var codes = new LinkedHashSet<>(List.of("400", "401", "406", "500"));
                    if (!route.equals("/api/v1/meta") && !route.equals("/api/v1/me"))
                      codes.add("503");
                    if (!route.startsWith("/api/v1/events") && !route.equals("/api/v1/meta"))
                      codes.add("403");
                    if (route.contains("{") || creation) codes.add("404");
                    if (creation || mutation) codes.add("409");
                    if (mutation) codes.add("410");
                    if (checkout) codes.add("402");
                    if (post) {
                      codes.add("413");
                      codes.add("415");
                    }
                    for (String code : codes) {
                      op.getResponses()
                          .addApiResponse(
                              code,
                              new ApiResponse()
                                  .description(
                                      switch (code) {
                                        case "400" -> "Invalid input";
                                        case "401" -> "Missing/invalid demo token";
                                        case "403" -> "Role denied";
                                        case "404" -> "Missing or unowned resource";
                                        case "409" -> "Seat/hold state or idempotency conflict";
                                        case "410" -> "Hold expired";
                                        case "402" -> "Simulated decline; hold remains active";
                                        case "413" -> "Body exceeds 16 KiB";
                                        case "406" -> "API returns JSON";
                                        case "415" -> "JSON request body required";
                                        case "503" -> "Database unavailable/busy; retry same key";
                                        default -> "Unexpected server error";
                                      })
                                  .content(
                                      new Content()
                                          .addMediaType(
                                              "application/json",
                                              new MediaType()
                                                  .schema(
                                                      new Schema<>()
                                                          .$ref(
                                                              "#/components/schemas/ApiError")))));
                    }
                    op.getResponses()
                        .values()
                        .forEach(response -> {
                          response.addHeaderObject(
                              "X-Request-ID",
                              new Header()
                                  .description("Current request correlation ID")
                                  .schema(new StringSchema()));
                          if (creation || checkout)
                            response.addHeaderObject(
                                "Idempotency-Replayed",
                                new Header()
                                    .description(
                                        "Present on durable outcomes; true means original"
                                            + " historical response")
                                    .schema(new BooleanSchema()));
                        });
                  }));
    };
  }
}
