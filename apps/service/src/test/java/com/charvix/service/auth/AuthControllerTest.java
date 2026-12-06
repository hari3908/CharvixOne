package com.charvix.service.auth;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class AuthControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Test
    void registrationIssuesOpaqueCookieAndSessionCanBeRevoked() throws Exception {
        MvcResult registration = mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"New.User@example.com","password":"correct-horse-battery"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.id").isNotEmpty())
                .andExpect(jsonPath("$.user.email").value("new.user@example.com"))
                .andReturn();

        String setCookie = registration.getResponse().getHeader("Set-Cookie");
        assertTrue(setCookie.contains("HttpOnly"));
        assertTrue(registration.getResponse().getHeaders("Set-Cookie").stream()
                .anyMatch(header -> header.contains("Path=/v1;")));
        assertTrue(registration.getResponse().getHeaders("Set-Cookie").stream()
                .anyMatch(header -> header.contains("Path=/v1/auth;") && header.contains("Max-Age=0")));
        String token = setCookie.substring("CHARVIX_SESSION=".length(), setCookie.indexOf(';'));
        Cookie sessionCookie = new Cookie("CHARVIX_SESSION", token);
        mockMvc.perform(get("/v1/auth/session").cookie(sessionCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value("new.user@example.com"));

        MvcResult logout = mockMvc.perform(post("/v1/auth/logout").cookie(sessionCookie))
                .andExpect(status().isNoContent())
                .andReturn();
        assertTrue(logout.getResponse().getHeader("Set-Cookie").contains("Max-Age=0"));
        assertTrue(logout.getResponse().getHeaders("Set-Cookie").stream()
                .anyMatch(header -> header.contains("Path=/v1;") && header.contains("Max-Age=0")));
        assertTrue(logout.getResponse().getHeaders("Set-Cookie").stream()
                .anyMatch(header -> header.contains("Path=/v1/auth;") && header.contains("Max-Age=0")));

        mockMvc.perform(get("/v1/auth/session").cookie(sessionCookie))
                .andExpect(status().isUnauthorized());
        assertNotEquals("new.user@example.com", token);
    }

    @Test
    void registeredUserCanSignInWithNormalizedEmail() throws Exception {
        mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"Sign.In@example.com","password":"correct-horse-battery"}
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"SIGN.IN@EXAMPLE.COM","password":"correct-horse-battery"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value("sign.in@example.com"));
    }

    @Test
    void loginUsesGenericErrorsForUnknownEmailAndWrongPassword() throws Exception {
        String unknownEmailResponse = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"missing@example.com","password":"wrong-password-value"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid email or password"))
                .andReturn().getResponse().getContentAsString();

        String shortPasswordResponse = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"missing@example.com","password":"short"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid email or password"))
                .andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertEquals(unknownEmailResponse, shortPasswordResponse);

        mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"known@example.com","password":"correct-horse-battery"}
                                """))
                .andExpect(status().isCreated());

        String wrongPasswordResponse = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"known@example.com","password":"wrong-password-value"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Invalid email or password"))
                .andReturn().getResponse().getContentAsString();

        org.junit.jupiter.api.Assertions.assertEquals(unknownEmailResponse, wrongPasswordResponse);
    }

    @Test
    void duplicateRegistrationAndInvalidInputAreRejectedWithoutLeakingDetails() throws Exception {
        mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"duplicate@example.com","password":"correct-horse-battery"}
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"duplicate@example.com","password":"another-password-value"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Unable to register"));

        mockMvc.perform(post("/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"not-an-email","password":"short"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request"));
    }
}
