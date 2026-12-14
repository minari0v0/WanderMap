package com.wandermap.wandermap;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/**
 * schema.sql 과 JPA 엔티티가 일치하는지 검증한다.
 *
 * <p>CI의 schema 작업이 빈 PostgreSQL에 schema.sql 을 적용한 뒤 이 테스트만 실행한다.
 * 운영과 같은 {@code ddl-auto=validate} 로 컨텍스트를 띄우므로, schema.sql 에 엔티티의
 * 테이블이나 컬럼이 빠져 있으면 컨텍스트 로딩 단계에서 실패한다.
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
