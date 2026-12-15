package com.wandermap.wandermap.global.exception;

import com.wandermap.wandermap.domain.trip.DiaryConflictException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleResponseStatusException(ResponseStatusException ex) {
        String msg = ex.getReason() != null ? ex.getReason() : "요청을 처리할 수 없습니다.";
        return ResponseEntity
                .status(ex.getStatusCode())
                .body(Map.of(
                        "status", ex.getStatusCode().value(),
                        "error", msg,
                        "message", msg
                ));
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<Map<String, Object>> handleUnauthorizedException(UnauthorizedException ex) {
        String msg = ex.getMessage() != null ? ex.getMessage() : "로그인이 필요합니다.";
        return buildResponse(HttpStatus.UNAUTHORIZED, msg);
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<Map<String, Object>> handleForbiddenException(ForbiddenException ex) {
        String msg = ex.getMessage() != null ? ex.getMessage() : "접근 권한이 없습니다.";
        return buildResponse(HttpStatus.FORBIDDEN, msg);
    }

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNotFoundException(NotFoundException ex) {
        String msg = ex.getMessage() != null ? ex.getMessage() : "리소스를 찾을 수 없습니다.";
        return buildResponse(HttpStatus.NOT_FOUND, msg);
    }

    @ExceptionHandler(DiaryConflictException.class)
    public ResponseEntity<Map<String, Object>> handleDiaryConflictException(DiaryConflictException ex) {
        String msg = ex.getMessage() != null ? ex.getMessage() : "다른 멤버가 방금 여행 기록을 수정했습니다.";
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", HttpStatus.CONFLICT.value());
        body.put("code", "DIARY_CONFLICT");
        body.put("error", msg);
        body.put("message", msg);
        body.put("diaryMemo", ex.getLatestDiaryMemo());
        body.put("diaryUpdatedAt", ex.getLatestDiaryUpdatedAt());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(body);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleDataIntegrityViolationException(DataIntegrityViolationException ex) {
        return buildResponse(HttpStatus.CONFLICT, "요청이 충돌했습니다. 잠시 후 다시 시도해 주세요.");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, Object>> handleIllegalArgumentException(IllegalArgumentException ex) {
        String msg = ex.getMessage() != null ? ex.getMessage() : "잘못된 요청입니다.";
        HttpStatus status = msg.contains("로그인")
                ? HttpStatus.UNAUTHORIZED
                : msg.contains("존재하지 않는")
                    ? HttpStatus.NOT_FOUND
                    : HttpStatus.BAD_REQUEST;

        return buildResponse(status, msg);
    }

    private ResponseEntity<Map<String, Object>> buildResponse(HttpStatus status, String msg) {
        return ResponseEntity
                .status(status)
                .body(Map.of(
                        "status", status.value(),
                        "error", msg,
                        "message", msg
                ));
    }
}

