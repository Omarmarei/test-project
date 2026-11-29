"""Regenerates the SigV4 vectors in sigv4.test.ts (RELAY step 65a) with botocore, the AWS SDK's
own signer: an implementation independent of apps/web/src/server/sigv4.ts.

    python apps/web/test/sigv4-vectors.py

It prints the vectors as JSON. The credentials are made up and look like no real key; nothing is
sent anywhere. Made with botocore 1.43.85.
"""

import datetime
import hashlib
import json

import botocore.auth
from botocore.auth import S3SigV4Auth, S3SigV4QueryAuth
from botocore.awsrequest import AWSRequest
from botocore.credentials import Credentials

ACCESS = "lablo-test-access"
SECRET = "lablo-test-secret-not-a-real-one"
ORIGIN = "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com"
BUCKET = "lablo-test"
AT = datetime.datetime(2026, 11, 29, 12, 34, 56)

botocore.auth.get_current_datetime = lambda *args, **kwargs: AT
credentials = Credentials(ACCESS, SECRET)


def header_signed(method, key, body):
    request = AWSRequest(method=method, url=f"{ORIGIN}/{BUCKET}/{key}", data=body)
    request.context["payload_signing_enabled"] = True
    request.context["has_streaming_input"] = False
    S3SigV4Auth(credentials, "s3", "auto").add_auth(request)
    return {
        "method": method,
        "key": key,
        "body": body.hex(),
        "sha256": hashlib.sha256(body).hexdigest(),
        "amzDate": request.headers["X-Amz-Date"],
        "contentSha256": request.headers["X-Amz-Content-SHA256"],
        "authorization": request.headers["Authorization"],
    }


def presigned(method, key, expires, size=None):
    headers = {} if size is None else {"content-length": str(size)}
    request = AWSRequest(method=method, url=f"{ORIGIN}/{BUCKET}/{key}", headers=headers)
    S3SigV4QueryAuth(credentials, "s3", "auto", expires=expires).add_auth(request)
    return {"method": method, "key": key, "expires": expires, "size": size, "url": request.url}


print(
    json.dumps(
        {
            "access": ACCESS,
            "secret": SECRET,
            "origin": ORIGIN,
            "bucket": BUCKET,
            "at": int(AT.replace(tzinfo=datetime.timezone.utc).timestamp() * 1000),
            "headerSigned": [
                header_signed("PUT", "backup/Ab-_09", bytes([0, 1, 2, 250, 255]) + b"lablo"),
                header_signed("GET", "backup/Ab-_09", b""),
                header_signed("DELETE", "pair/kkkkkkkkkkkkkkkkkkkkkg/Ab-_Ab-_Ab-_Ab-_Ab-_AA", b""),
            ],
            "presigned": [
                presigned("PUT", "pair/kkkkkkkkkkkkkkkkkkkkkg/Ab-_Ab-_Ab-_Ab-_Ab-_AA", 600, 1234),
                presigned("GET", "pair/kkkkkkkkkkkkkkkkkkkkkg/Ab-_Ab-_Ab-_Ab-_Ab-_AA", 600),
                presigned("GET", "backup/x", 86400),
            ],
        },
        indent=2,
    )
)
