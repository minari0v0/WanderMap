package com.wandermap.wandermap.domain.auth;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Area;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

@Slf4j
@Service
public class MailNotificationService {

    private static final String LOGO_CID = "wandermap-logo";
    private static final byte[] LOGO_PNG_BYTES = renderWanderMapLogoPng();

    private final JavaMailSender mailSender;
    private final boolean localProfile;
    private final String mailUsername;
    private final String mailFrom;
    private final String mailFromName;
    private final String mailReplyTo;

    public MailNotificationService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            Environment environment,
            @Value("${spring.mail.username:}") String mailUsername,
            @Value("${app.mail.from:${spring.mail.username:no-reply@wandermap.com}}") String mailFrom,
            @Value("${app.mail.from-name:WanderMap}") String mailFromName,
            @Value("${app.mail.reply-to:no-reply@wandermap.com}") String mailReplyTo
    ) {
        this.mailSender = mailSenderProvider != null ? mailSenderProvider.getIfAvailable() : null;
        this.localProfile = environment != null
                && Arrays.stream(environment.getActiveProfiles()).anyMatch("local"::equalsIgnoreCase);
        this.mailUsername = mailUsername != null ? mailUsername.trim() : "";
        this.mailFrom = (mailFrom != null && !mailFrom.isBlank()) ? mailFrom.trim() : this.mailUsername;
        this.mailFromName = (mailFromName != null && !mailFromName.isBlank()) ? mailFromName.trim() : "WanderMap";
        this.mailReplyTo = (mailReplyTo != null && !mailReplyTo.isBlank()) ? mailReplyTo.trim() : "";
    }

    public boolean isSmtpConfigured() {
        return mailSender != null && !mailUsername.isBlank();
    }

    @Async("mailTaskExecutor")
    public void sendPasswordResetEmail(String toEmail, String resetUrl) {
        try {
            String subject = "[WanderMap] 비밀번호 재설정 링크 안내";
            String bodyContent = """
                <p style="margin: 0 0 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.02em; color: #1A9E7A;">
                  비밀번호 초기화
                </p>
                <h1 style="margin: 0 0 14px; font-size: 24px; font-weight: 900; letter-spacing: -0.02em; line-height: 1.3; color: #18181B;">
                  새 비밀번호를 설정해 주세요
                </h1>
                <p style="margin: 0 0 26px; font-size: 14px; line-height: 1.7; color: #52525B;">
                  안녕하세요, 여행자님!<br/>
                  WanderMap 계정의 비밀번호 초기화 요청이 접수되었습니다.<br/>
                  아래 버튼을 눌러 안전한 새 비밀번호로 변경해 주세요.
                </p>

                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 26px;">
                  <tr>
                    <td align="center" style="border-radius: 14px; background-color: #1A9E7A;">
                      <a href="%s" target="_blank" style="display: inline-block; padding: 15px 30px; font-size: 15px; font-weight: 800; color: #FFFFFF; text-decoration: none; border-radius: 14px;">
                        비밀번호 재설정하기 &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 22px; background-color: #F7F7F2; border-radius: 14px; border: 1px solid #EAEAE2;">
                  <tr>
                    <td style="padding: 14px 18px; font-size: 12px; line-height: 1.65; color: #52525B;">
                      <strong style="color: #18181B;">보안 안내</strong><br/>
                      &bull; 이 링크는 발송 시점으로부터 <strong style="color: #1A9E7A;">15분 동안만 유효</strong>합니다.<br/>
                      &bull; 비밀번호 변경이 완료되면 링크는 즉시 만료되며, 보안을 위해 기존 로그인 세션이 해제됩니다.
                    </td>
                  </tr>
                </table>

                <p style="margin: 0 0 6px; font-size: 12px; color: #8A8A93;">
                  버튼이 작동하지 않으면 아래 주소를 복사해 브라우저에 붙여넣어 주세요.
                </p>
                <p style="margin: 0; font-size: 11px; line-height: 1.6; word-break: break-all; color: #71717A; background-color: #FAFAFA; border: 1px solid #ECECE6; border-radius: 10px; padding: 10px 12px;">
                  %s
                </p>
                """.formatted(resetUrl, resetUrl);

            String html = wrapBrandTemplate(bodyContent);

            if (!isSmtpConfigured()) {
                if (localProfile) {
                    log.info("\n==========================================\n[WanderMap 비밀번호 재설정 링크 (local 콘솔)]\nTo: {}\nLink: {}\n==========================================",
                            toEmail, resetUrl);
                } else {
                    log.warn("[Mail] SMTP 미설정 - 비밀번호 재설정 메일 미발송 (to={})", toEmail);
                }
                return;
            }

            sendHtml(toEmail, subject, html);
            log.info("[Mail] Sent password reset email to {}", toEmail);
        } catch (Exception e) {
            log.error("[Mail] Failed to send password reset email. to={}, cause={}", toEmail, e.getMessage(), e);
        }
    }

    public void sendEmailVerificationCode(String toEmail, String code) {
        String subject = "[WanderMap] 이메일 인증 코드 안내";
        String bodyContent = """
                <p style="margin: 0 0 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.02em; color: #1A9E7A;">
                  이메일 인증
                </p>
                <h1 style="margin: 0 0 14px; font-size: 24px; font-weight: 900; letter-spacing: -0.02em; line-height: 1.3; color: #18181B;">
                  이메일 인증 코드를 입력해 주세요
                </h1>
                <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.7; color: #52525B;">
                  WanderMap 이메일 인증을 완료하려면 아래 6자리 인증 코드를 입력해 주세요.<br/>
                  인증 코드는 <strong style="color: #1A9E7A;">5분 동안 유효</strong>합니다.
                </p>

                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 24px; background-color: #EDFAF4; border: 1px solid #BDEBDC; border-radius: 16px;">
                  <tr>
                    <td align="center" style="padding: 20px 16px; font-size: 32px; font-weight: 900; letter-spacing: 10px; color: #1A9E7A; font-family: 'Courier New', monospace;">
                      %s
                    </td>
                  </tr>
                </table>

                <p style="margin: 0; font-size: 12px; line-height: 1.6; color: #8A8A93;">
                  본인이 요청하지 않으셨다면 이 메일을 무시하셔도 안전합니다.
                </p>
                """.formatted(code);

        String html = wrapBrandTemplate(bodyContent);

        if (!isSmtpConfigured()) {
            if (localProfile) {
                log.info("[Email Verification (local 콘솔)] To: {}, Code: {} (유효시간 5분)", toEmail, code);
            } else {
                log.warn("[Mail] SMTP 미설정 - 이메일 인증 코드 메일 미발송 (to={})", toEmail);
            }
            return;
        }

        try {
            sendHtml(toEmail, subject, html);
            log.info("[Mail] Sent verification OTP email to {}", toEmail);
        } catch (Exception e) {
            log.error("[Mail] Failed to send OTP email via SMTP. to={}, cause={}", toEmail, e.getMessage(), e);
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요."
            );
        }
    }

    private String wrapBrandTemplate(String innerHtml) {
        String logoCell = LOGO_PNG_BYTES != null
                ? "<img src=\"cid:" + LOGO_CID + "\" width=\"36\" height=\"36\" alt=\"WanderMap\" style=\"display: block; width: 36px; height: 36px; border: 0;\" />"
                : "<div style=\"width: 36px; height: 36px; background-color: #1A9E7A; border-radius: 50% 50% 50% 5px; text-align: center; color: #FFFFFF; font-size: 18px; font-weight: 900; line-height: 36px;\">W</div>";

        return """
                <!DOCTYPE html>
                <html lang="ko">
                <head>
                  <meta charset="UTF-8" />
                  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                </head>
                <body style="margin: 0; padding: 0; background-color: #F4F6F3; font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="background-color: #F4F6F3; padding: 36px 16px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="max-width: 540px; background-color: #FFFFFF; border-radius: 24px; border: 1px solid #E2E6E0; overflow: hidden; box-shadow: 0 12px 32px rgba(24, 24, 27, 0.06);">
                          <!-- 상단 브랜드 악센트 바 -->
                          <tr>
                            <td style="height: 5px; background: linear-gradient(90deg, #1A9E7A 0%%, #34D399 100%%); font-size: 0; line-height: 0;">&nbsp;</td>
                          </tr>

                          <!-- 로고 헤더 -->
                          <tr>
                            <td style="padding: 28px 32px 20px; border-bottom: 1px solid #F0F2EE;">
                              <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                  <td style="vertical-align: middle;">
                                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                      <tr>
                                        <td style="vertical-align: middle;">
                                          %s
                                        </td>
                                        <td style="padding-left: 10px; font-size: 20px; font-weight: 900; letter-spacing: -0.03em; color: #18181B;">
                                          WanderMap
                                        </td>
                                      </tr>
                                    </table>
                                  </td>
                                  <td align="right" style="vertical-align: middle; font-size: 11px; font-weight: 700; color: #8A8A93;">
                                    여행의 모든 순간을 지도로
                                  </td>
                                </tr>
                              </table>
                            </td>
                          </tr>

                          <!-- 본문 -->
                          <tr>
                            <td style="padding: 30px 32px 32px;">
                              %s
                            </td>
                          </tr>

                          <!-- 푸터 -->
                          <tr>
                            <td style="padding: 18px 32px 24px; background-color: #FAFAF8; border-top: 1px solid #F0F2EE; font-size: 11px; line-height: 1.6; color: #9CA3AF;">
                              본 메일은 발신 전용입니다. 궁금한 점은 WanderMap 고객지원을 이용해 주세요.<br/>
                              &copy; WanderMap. All rights reserved.
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(logoCell, innerHtml);
    }

    private void sendHtml(String toEmail, String subject, String htmlContent) throws Exception {
        MimeMessage message = mailSender.createMimeMessage();
        boolean multipart = LOGO_PNG_BYTES != null;
        MimeMessageHelper helper = new MimeMessageHelper(message, multipart, StandardCharsets.UTF_8.name());
        if (!mailFrom.isBlank()) {
            helper.setFrom(mailFrom, mailFromName);
        }
        if (!mailReplyTo.isBlank()) {
            helper.setReplyTo(mailReplyTo);
        }
        helper.setTo(toEmail);
        helper.setSubject(subject);
        helper.setText(htmlContent, true);
        if (LOGO_PNG_BYTES != null) {
            helper.addInline(LOGO_CID, new ByteArrayResource(LOGO_PNG_BYTES), "image/png");
        }
        mailSender.send(message);
    }

    /**
     * 홈페이지 로고(에메랄드 핀 배지 rounded-[50%_50%_50%_4px] + 화이트 Lucide Compass 아이콘)를
     * 72x72(@2x) PNG로 렌더링해 모든 메일 클라이언트에서 깨지지 않게 인라인 첨부합니다.
     */
    private static byte[] renderWanderMapLogoPng() {
        try {
            int size = 72;
            BufferedImage img = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
            Graphics2D g = img.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);

            // 1. 에메랄드 핀 배경 (원형 + 좌하단 라운드 코너 8px)
            Area pinShape = new Area(new Ellipse2D.Double(2, 2, size - 4, size - 4));
            pinShape.add(new Area(new RoundRectangle2D.Double(2, size / 2.0, size / 2.0 - 2, size / 2.0 - 2, 10, 10)));
            g.setColor(new Color(0x1A, 0x9E, 0x7A));
            g.fill(pinShape);

            // 2. 화이트 Lucide Compass 아이콘 (24x24 뷰박스 -> 중앙 36x36 스케일)
            double iconSize = 36.0;
            double offset = (size - iconSize) / 2.0;
            double scale = iconSize / 24.0;

            g.setColor(Color.WHITE);
            g.setStroke(new BasicStroke((float) (2.1 * scale), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

            // 바깥 원: cx=12, cy=12, r=10
            double r = 10.0 * scale;
            g.draw(new Ellipse2D.Double(offset + 12.0 * scale - r, offset + 12.0 * scale - r, r * 2, r * 2));

            // 나침반 다이아몬드 바늘: polygon (16.24,7.76) (14.12,14.12) (7.76,16.24) (9.88,9.88)
            Path2D.Double needle = new Path2D.Double();
            needle.moveTo(offset + 16.24 * scale, offset + 7.76 * scale);
            needle.lineTo(offset + 14.12 * scale, offset + 14.12 * scale);
            needle.lineTo(offset + 7.76 * scale, offset + 16.24 * scale);
            needle.lineTo(offset + 9.88 * scale, offset + 9.88 * scale);
            needle.closePath();
            g.draw(needle);

            g.dispose();
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(img, "png", baos);
            return baos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }
}
