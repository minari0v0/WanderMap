package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.global.exception.ForbiddenException;
import com.wandermap.wandermap.global.exception.NotFoundException;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class TripAccessGuard {

    private final TripRepository tripRepository;
    private final TripMemberRepository tripMemberRepository;

    public Trip requireMember(Long tripId, Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 여행 방입니다."));
        if (!tripMemberRepository.existsByTripIdAndUserId(tripId, userId)) {
            throw new ForbiddenException("이 여행 방의 멤버가 아닙니다.");
        }
        return trip;
    }

    public void requireMemberExists(Long tripId, Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        if (!tripMemberRepository.existsByTripIdAndUserId(tripId, userId)) {
            throw new ForbiddenException("이 여행 방의 멤버가 아닙니다.");
        }
    }

    public Trip requireOwner(Long tripId, Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        Trip trip = tripRepository.findById(tripId)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 여행 방입니다."));
        TripMember member = tripMemberRepository.findByTripIdAndUserId(tripId, userId)
                .orElseThrow(() -> new ForbiddenException("이 여행 방의 멤버가 아닙니다."));
        if (member.getRole() != TripRole.OWNER) {
            throw new ForbiddenException("방장 권한이 필요합니다.");
        }
        return trip;
    }
}
