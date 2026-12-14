package com.wandermap.wandermap.domain.auth;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmail(String email);
    boolean existsByEmail(String email);
    boolean existsByNickname(String nickname);
    Optional<User> findByProviderAndOauthId(String provider, String oauthId);

    @Query("SELECT u.nickname FROM User u WHERE u.nickname LIKE CONCAT(:prefix, '%')")
    List<String> findNicknamesStartingWith(@Param("prefix") String prefix);
}
