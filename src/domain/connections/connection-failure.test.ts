import { describe, expect, it } from 'vitest';
import { classifyAmqpError, classifyManagementStatus } from './connection-failure';

describe('classifyAmqpError', () => {
  it.each([
    [{ code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 127.0.0.1:5672' }, 'unreachable'],
    [{ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND mq' }, 'unreachable'],
    [{ code: 'EHOSTUNREACH', message: 'x' }, 'unreachable'],
    [{ code: 'ECONNRESET', message: 'socket hang up' }, 'unreachable'],
    [{ code: 'ETIMEDOUT', message: 'connect ETIMEDOUT' }, 'timeout'],
    [{ message: 'Connection timeout' }, 'timeout'],
    [{ message: 'Handshake terminated by server: 403 (ACCESS-REFUSED) with message "ACCESS_REFUSED - Login was refused"' }, 'authFailed'],
    [{ code: 403, message: 'refused' }, 'authFailed'],
    [{ message: 'Handshake terminated by server: 530 (NOT-ALLOWED) with message "NOT_ALLOWED - vhost x not found"' }, 'vhostNotFound'],
    [{ message: 'Expected ConnectionOpenOk; got <ConnectionClose channel:0>' }, 'vhostNotFound'],
    [{ code: 'DEPTH_ZERO_SELF_SIGNED_CERT', message: 'self-signed certificate' }, 'tlsError'],
    [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID', message: "Hostname/IP does not match certificate's altnames" }, 'tlsError'],
    [{ code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', message: 'unable to verify the first certificate' }, 'tlsError'],
    [{ message: 'Unexpected close' }, 'unknown'],
  ] as const)('%o → %s', (error, expected) => {
    expect(classifyAmqpError(error)).toBe(expected);
  });
});

describe('classifyManagementStatus', () => {
  it('mapeia status HTTP', () => {
    expect(classifyManagementStatus(200, 'OK')).toBeNull();
    expect(classifyManagementStatus(401, 'Unauthorized')).toBe('authFailed');
    expect(classifyManagementStatus(403, 'Forbidden')).toBe('authFailed');
    expect(classifyManagementStatus(404, 'Object Not Found')).toBe('vhostNotFound');
    expect(classifyManagementStatus(504, 'Gateway Timeout')).toBe('timeout');
    expect(classifyManagementStatus(503, 'Service Unavailable')).toBe('unreachable');
    expect(classifyManagementStatus(500, 'boom')).toBe('unknown');
  });
});
