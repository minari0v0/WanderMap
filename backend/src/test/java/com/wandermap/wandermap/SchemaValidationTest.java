package com.wandermap.wandermap;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/**
 * Flyway 마이그레이션({@code db/migration/V*.sql})과 JPA 엔티티가 일치하는지 검증한다.
 *
 * <p>CI의 schema 작업이 빈 PostgreSQL을 띄운 뒤 이 테스트만 실행한다.
 * 컨텍스트 로딩 시 Flyway가 마이그레이션을 순서대로 적용하고, 운영과 같은 {@code ddl-auto=validate}로
 * 모든 엔티티의 테이블·컬럼 일치를 검증한다.
 *
 * <p>{@code SCHEMA_CHECK_DB_URL} 환경변수가 없으면(로컬, 일반 테스트 작업) 건너뛴다.
 */
@SpringBootTest
@ActiveProfiles({"test", "schema-check"})
@EnabledIfEnvironmentVariable(named = "SCHEMA_CHECK_DB_URL", matches = ".+")
class SchemaValidationTest {

    @Test
    void schemaSqlMatchesEntities() {
        // 컨텍스트가 정상적으로 뜨면 검증 통과
    }
}
