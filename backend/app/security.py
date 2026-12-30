import hashlib
import hmac
import secrets

SCRYPT_COST = 2**16


def _scrypt(password: str, salt: bytes, cost: int) -> str:
    return hashlib.scrypt(
        password.encode(), salt=salt, n=cost, r=8, p=2, maxmem=256 * 1024 * 1024
    ).hex()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{SCRYPT_COST}${salt.hex()}${_scrypt(password, salt, SCRYPT_COST)}"


def verify_password(password: str, stored: str) -> bool:
    # Users migrated without a password have an empty hash and cannot sign in.
    if not stored:
        return False
    cost, salt, expected = stored.split("$")
    return hmac.compare_digest(
        _scrypt(password, bytes.fromhex(salt), int(cost)), expected
    )


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
