export function attendanceScope(account, requestedNis) {
 if (!account?.active) return null;
 if (account.role === 'admin') return {nis: requestedNis || null};
 if (account.role === 'student' && account.nis && (!requestedNis || requestedNis === account.nis)) return {nis: account.nis};
 return null;
}
