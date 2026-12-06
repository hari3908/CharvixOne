package com.charvix.service.auth;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Service
public class AuthService {
    public static final Duration SESSION_TTL = Duration.ofDays(30);

    private final AuthUserRepository users;
    private final AuthSessionRepository sessions;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom secureRandom = new SecureRandom();
    private final String dummyPasswordHash;

    public AuthService(
            AuthUserRepository users,
            AuthSessionRepository sessions,
            PasswordEncoder passwordEncoder
    ) {
        this.users = users;
        this.sessions = sessions;
        this.passwordEncoder = passwordEncoder;
        this.dummyPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    @Transactional
    public IssuedSession register(String email, String password) {
        String normalizedEmail = normalizeEmail(email);
        if (users.findByEmail(normalizedEmail).isPresent()) {
            throw new RegistrationRejectedException();
        }

        AuthUser user = users.save(new AuthUser(
                UUID.randomUUID().toString(),
                normalizedEmail,
                passwordEncoder.encode(password),
                Instant.now()
        ));
        return issueSession(user);
    }

    @Transactional
    public IssuedSession login(String email, String password) {
        Optional<AuthUser> candidate = users.findByEmail(normalizeEmail(email));
        AuthUser user = candidate.orElse(null);
        String passwordHash = user == null ? dummyPasswordHash : user.getPasswordHash();
        boolean passwordMatches = passwordEncoder.matches(password, passwordHash);
        if (user == null || !passwordMatches) {
            throw new InvalidCredentialsException();
        }
        return issueSession(user);
    }

    @Transactional(readOnly = true)
    public Optional<AuthUser> findSessionUser(String opaqueToken) {
        if (opaqueToken == null || opaqueToken.isBlank()) {
            return Optional.empty();
        }
        return sessions.findByTokenHashAndExpiresAtAfter(hashToken(opaqueToken), Instant.now())
                .flatMap(session -> users.findById(session.getUserId()));
    }

    @Transactional
    public void logout(String opaqueToken) {
        if (opaqueToken != null && !opaqueToken.isBlank()) {
            sessions.deleteById(hashToken(opaqueToken));
        }
    }

    private IssuedSession issueSession(AuthUser user) {
        byte[] tokenBytes = new byte[32];
        secureRandom.nextBytes(tokenBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        Instant expiresAt = Instant.now().plus(SESSION_TTL);
        sessions.save(new AuthSession(hashToken(token), user.getId(), expiresAt));
        return new IssuedSession(user, token, expiresAt);
    }

    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String hashToken(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is unavailable", impossible);
        }
    }

    public record IssuedSession(AuthUser user, String token, Instant expiresAt) {
    }

    public static class InvalidCredentialsException extends RuntimeException {
    }

    public static class RegistrationRejectedException extends RuntimeException {
    }
}
