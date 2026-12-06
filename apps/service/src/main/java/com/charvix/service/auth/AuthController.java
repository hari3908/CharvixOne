package com.charvix.service.auth;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/v1/auth")
public class AuthController {
    static final String COOKIE_NAME = "CHARVIX_SESSION";
    private final AuthService authService;
    private final boolean secureCookie;

    public AuthController(
            AuthService authService,
            @Value("${app.auth.cookie-secure:true}") boolean secureCookie
    ) {
        this.authService = authService;
        this.secureCookie = secureCookie;
    }

    @PostMapping("/register")
    public ResponseEntity<UserResponse> register(
            @Valid @RequestBody RegistrationCredentials credentials,
            HttpServletResponse response
    ) {
        try {
            return success(authService.register(credentials.email(), credentials.password()), response, HttpStatus.CREATED);
        } catch (AuthService.RegistrationRejectedException | DataIntegrityViolationException rejected) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to register");
        }
    }

    @PostMapping("/login")
    public ResponseEntity<UserResponse> login(
            @Valid @RequestBody Credentials credentials,
            HttpServletResponse response
    ) {
        try {
            return success(authService.login(credentials.email(), credentials.password()), response, HttpStatus.OK);
        } catch (AuthService.InvalidCredentialsException rejected) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = COOKIE_NAME, required = false) String token,
            HttpServletResponse response
    ) {
        authService.logout(token);
        clearCookies(response);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/session")
    public UserResponse session(@CookieValue(name = COOKIE_NAME, required = false) String token) {
        AuthUser user = authService.findSessionUser(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required"));
        return new UserResponse(new UserDto(user.getId(), user.getEmail()));
    }

    private ResponseEntity<UserResponse> success(
            AuthService.IssuedSession issuedSession,
            HttpServletResponse response,
            HttpStatus status
    ) {
        Duration maxAge = Duration.between(java.time.Instant.now(), issuedSession.expiresAt());
        response.addHeader("Set-Cookie", cookie(issuedSession.token(), maxAge, "/v1").toString());
        response.addHeader("Set-Cookie", cookie("", Duration.ZERO, "/v1/auth").toString());
        return ResponseEntity.status(status)
                .body(new UserResponse(new UserDto(issuedSession.user().getId(), issuedSession.user().getEmail())));
    }

    private void clearCookies(HttpServletResponse response) {
        response.addHeader("Set-Cookie", cookie("", Duration.ZERO, "/v1").toString());
        response.addHeader("Set-Cookie", cookie("", Duration.ZERO, "/v1/auth").toString());
    }

    private ResponseCookie cookie(String value, Duration maxAge, String path) {
        return ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(secureCookie)
                .sameSite("Lax")
                .path(path)
                .maxAge(maxAge)
                .build();
    }

    public record Credentials(
            @NotBlank @Email @Size(max = 320) String email,
            @NotBlank @Size(max = 128) String password
    ) {
    }

    public record RegistrationCredentials(
            @NotBlank @Email @Size(max = 320) String email,
            @NotBlank @Size(min = 12, max = 128) String password
    ) {
    }

    public record UserDto(String id, String email) {
    }

    public record UserResponse(UserDto user) {
    }
}

@RestControllerAdvice
class AuthExceptionHandler {
    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> invalidRequest() {
        return ResponseEntity.badRequest().body(Map.of("error", "Invalid request"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> statusError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
                .body(Map.of("error", exception.getReason() == null ? "Request failed" : exception.getReason()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<Map<String, String>> registrationRace() {
        return ResponseEntity.badRequest().body(Map.of("error", "Unable to register"));
    }
}
