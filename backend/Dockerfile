# Render가 서버에서 이 파일로 빌드·실행한다. 로컬에 Docker를 설치할 필요는 없다.

# 1) 빌드 단계: Gradle로 실행용 jar 생성
FROM eclipse-temurin:25-jdk AS build
WORKDIR /app

# 의존성 레이어를 먼저 캐시해서 코드만 바뀐 배포를 빠르게 한다
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN chmod +x gradlew && ./gradlew dependencies --no-daemon > /dev/null 2>&1 || true

COPY src src
# Spring Boot는 실행용 jar와 -plain.jar 두 개를 만들므로 실행용만 고른다
RUN ./gradlew bootJar --no-daemon -x test \
 && cp "$(ls build/libs/*.jar | grep -v -- '-plain.jar')" app.jar

# 2) 실행 단계: JRE만 담은 가벼운 이미지
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app/app.jar app.jar

# 무료 인스턴스(메모리 512MB 수준)에서 JVM이 메모리 한도를 넘지 않도록 제한
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC -XX:TieredStopAtLevel=1"
ENV SPRING_PROFILES_ACTIVE=prod

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
