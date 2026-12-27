package org.museswitcher.android.data

import org.museswitcher.android.ui.AppLang
import org.museswitcher.android.ui.UiLocale
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * 100% wire-compatible AES-256-GCM + PBKDF2-HMAC-SHA256 implementation for
 * `.musebackup` files shared across macOS (Swift CryptoKit), Windows (Rust aes-gcm),
 * and Android (javax.crypto).
 */
object BackupCrypto {
    const val BACKUP_FORMAT = "muse-switcher-backup-v1"
    const val PBKDF2_ITERATIONS = 150_000
    const val MIN_ITERATIONS = 10_000
    const val MAX_ITERATIONS = 1_000_000

    private const val SALT_LEN = 16
    private const val IV_LEN = 12
    private const val TAG_LEN = 16
    private const val KEY_BITS = 256

    private val secureRandom = SecureRandom()

    fun encryptPayload(payload: BackupPayload, passphrase: String, locale: UiLocale = AppLang.resolve("system")): BackupEnvelope {
        val cleanPass = passphrase.trim()
        require(cleanPass.length >= 4) { AppLang.tr(locale, "加密口令至少需要 4 位字符", "Encryption passphrase must contain at least 4 characters", "암호화 암호는 최소 4자여야 합니다", "Пароль шифрования должен содержать минимум 4 символа") }

        val plainBytes = MuseJson.encodeToString(BackupPayload.serializer(), payload)
            .toByteArray(Charsets.UTF_8)

        val salt = ByteArray(SALT_LEN).also { secureRandom.nextBytes(it) }
        val iv = ByteArray(IV_LEN).also { secureRandom.nextBytes(it) }

        val keyBytes = deriveKey(cleanPass, salt, PBKDF2_ITERATIONS)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(TAG_LEN * 8, iv))
        val sealed = cipher.doFinal(plainBytes)
        require(sealed.size >= TAG_LEN) { AppLang.tr(locale, "密文异常", "Invalid ciphertext", "암호화된 데이터가 올바르지 않습니다", "Некорректный шифротекст") }

        val ct = sealed.copyOfRange(0, sealed.size - TAG_LEN)
        val tag = sealed.copyOfRange(sealed.size - TAG_LEN, sealed.size)

        val enc = Base64.getEncoder()
        val cookieAccCount = payload.accountCookies.values.count { it.isNotEmpty() }

        return BackupEnvelope(
            format = BACKUP_FORMAT,
            version = 1,
            kdf = "pbkdf2-sha256",
            iterations = PBKDF2_ITERATIONS,
            cipher = "AES-256-GCM",
            salt = enc.encodeToString(salt),
            iv = enc.encodeToString(iv),
            tag = enc.encodeToString(tag),
            ciphertext = enc.encodeToString(ct),
            exportedAtMs = if (payload.exportedAtMs > 0L) payload.exportedAtMs else System.currentTimeMillis(),
            summary = BackupSummary(
                accountCount = payload.accounts.size,
                cookieAccountCount = cookieAccCount,
                groupCount = payload.groupChats.size,
                skillCount = payload.skills.size,
                pluginCount = payload.plugins.size,
            ),
        )
    }

    fun encryptToJson(payload: BackupPayload, passphrase: String, locale: UiLocale = AppLang.resolve("system")): String {
        val env = encryptPayload(payload, passphrase, locale)
        return MuseJson.encodeToString(BackupEnvelope.serializer(), env)
    }

    fun decryptEnvelopeBytes(raw: ByteArray, passphrase: String, locale: UiLocale = AppLang.resolve("system")): BackupPayload {
        val cleanPass = passphrase.trim()
        require(cleanPass.length >= 4) { AppLang.tr(locale, "请输入至少 4 位解密口令", "Enter a decryption passphrase of at least 4 characters", "최소 4자의 복호화 암호를 입력하세요", "Введите пароль расшифровки длиной минимум 4 символа") }

        val stripped = if (raw.size >= 3 && raw[0] == 0xEF.toByte() && raw[1] == 0xBB.toByte() && raw[2] == 0xBF.toByte()) {
            raw.copyOfRange(3, raw.size)
        } else {
            raw
        }

        val env = try {
            MuseJson.decodeFromString(BackupEnvelope.serializer(), stripped.toString(Charsets.UTF_8))
        } catch (e: Exception) {
            throw IllegalArgumentException(AppLang.tr(locale, "备份文件格式无效", "Invalid backup file format", "백업 파일 형식이 올바르지 않습니다", "Неверный формат файла резервной копии"), e)
        }

        require(env.format == BACKUP_FORMAT) { AppLang.tr(locale, "不支持的备份文件格式：${env.format}", "Unsupported backup file format: ${env.format}", "지원하지 않는 백업 파일 형식: ${env.format}", "Неподдерживаемый формат резервной копии: ${env.format}") }
        require(env.iterations in MIN_ITERATIONS..MAX_ITERATIONS) {
            AppLang.tr(locale, "备份加密迭代次数超出安全允许范围（10,000 ~ 1,000,000）", "Backup encryption iterations outside allowed range (10,000–1,000,000)", "백업 암호화 반복 횟수가 허용 범위(10,000~1,000,000)를 벗어났습니다", "Число итераций шифрования вне допустимого диапазона (10 000–1 000 000)")
        }

        val dec = Base64.getDecoder()
        val salt = dec.decode(env.salt)
        val iv = dec.decode(env.iv)
        val tag = dec.decode(env.tag)
        val ct = dec.decode(env.ciphertext)
        require(iv.size == IV_LEN && tag.size == TAG_LEN) { AppLang.tr(locale, "备份加密头无效", "Invalid backup encryption header", "백업 암호화 헤더가 올바르지 않습니다", "Некорректный заголовок шифрования резервной копии") }

        val combined = ByteArray(ct.size + tag.size)
        System.arraycopy(ct, 0, combined, 0, ct.size)
        System.arraycopy(tag, 0, combined, ct.size, tag.size)

        val plainBytes = tryDecrypt(cleanPass, salt, env.iterations, iv, combined)
            ?: if (cleanPass != passphrase) {
                tryDecrypt(passphrase, salt, env.iterations, iv, combined)
            } else {
                null
            }
            ?: throw IllegalArgumentException(AppLang.tr(locale, "口令错误或备份文件已损坏", "Incorrect passphrase or corrupted backup", "암호가 틀렸거나 백업 파일이 손상되었습니다", "Неверный пароль или повреждённый файл резервной копии"))

        return try {
            MuseJson.decodeFromString(BackupPayload.serializer(), plainBytes.toString(Charsets.UTF_8))
        } catch (e: Exception) {
            throw IllegalArgumentException(AppLang.tr(locale, "解密后内容解析失败：${e.message}", "Failed to parse decrypted contents: ${e.message}", "복호화된 내용 분석 실패: ${e.message}", "Не удалось разобрать расшифрованные данные: ${e.message}"), e)
        }
    }

    private fun tryDecrypt(
        password: String,
        salt: ByteArray,
        iterations: Int,
        iv: ByteArray,
        combinedCipherAndTag: ByteArray,
    ): ByteArray? {
        return try {
            val keyBytes = deriveKey(password, salt, iterations)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(TAG_LEN * 8, iv))
            cipher.doFinal(combinedCipherAndTag)
        } catch (_: Exception) {
            null
        }
    }

    private fun deriveKey(password: String, salt: ByteArray, iterations: Int): ByteArray {
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val spec = PBEKeySpec(password.toCharArray(), salt, iterations, KEY_BITS)
        return try {
            factory.generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
    }
}
